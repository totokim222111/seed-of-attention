import { createKinematicBody, stepBodyFixed, TUNING_V2, FIXED_DT } from '../engine/physics';
import { SeedJepaBrain } from './jepaModel';
import { SeedMpcPlanner } from './mpcPlanner';
import { extractObservation } from './observation';
import { packBrainWeights, unpackBrainWeights } from './brainFile';

// This course is independent of stage seeds, combat, local route memory and online adaptation.
export const banks = [
  { x: 0, y: 720, w: 340, h: 180 },
  { x: 480, y: 735, w: 260, h: 165 },
  { x: 858, y: 668, w: 300, h: 232 },
  { x: 1306, y: 712, w: 296, h: 188 },
  { x: 1760, y: 652, w: 430, h: 248 },
];
export interface Run {
  steps: number;
  // Fixed 20 Hz samples in world pixels. No samples from actual player routes.
  points: [number,number][];
  landed: number;
  distance: number;
}
export interface PaceRecord { version: 1; seconds: number; first?: Run; legacy: boolean }

export async function measureRun(source: SeedJepaBrain, steps: number): Promise<Run> {
  // Freeze before yielding. The worker can publish new weights mid-race.
  const brain = new SeedJepaBrain(42, 1);
  unpackBrainWeights(brain, packBrainWeights(source).flat);
  const planner = new SeedMpcPlanner();
  const body = createKinematicBody(120,718);
  const run: Run = {steps,points:[[120,718]],landed:0,distance:0};
  let prevAction: Float32Array | undefined, held = false;
  let cmd: ReturnType<SeedMpcPlanner['plan']>;
  let nextYield = performance.now() + 6;
  for (let i=0; i<600; i++) {
    const decision = i%13 === 0;
    if (decision) {
      const obs = extractObservation({
        body, solids:banks, hazards:[], waterY:776, roomWidth:2190, roomHeight:900,
        goalDirX:1, goalDirY:(652-body.y)/300, goalDistNorm:Math.min(1,Math.abs(1960-body.x)/2190),
        hpFrac:1, attackCd:0, canDash:true, canDoubleJump:true, canWallJump:true, prevAction,
      });
      cmd = planner.plan(brain, obs, 'D_jepa_bc_mpc', {horizon:4, curiosityWeight:.08, goalDirX:1});
      prevAction = cmd.actionVec;
      if (typeof requestAnimationFrame === 'function' && performance.now() >= nextYield) {
        await new Promise<void>(done => requestAnimationFrame(() => done()));
        nextYield = performance.now()+6;
      }
    }
    const a = cmd!.action;
    stepBodyFixed(body, {
      moveX:a.moveX, moveY:0, jumpHeld:a.jumpHeld, jumpReleased:held && !a.jumpHeld,
      jumpPressed:decision && a.jumpPressed, dashPressed:decision && a.dashPressed,
      canDash:true, canWallJump:true, canDoubleJump:true, canGlide:true, canResidualWall:true,
      phaseShiftActive:body.dashT>0, updraftForce:0,
    }, banks, TUNING_V2, FIXED_DT);
    held = a.jumpHeld;
    const x = Math.round(body.x), y = Math.round(body.y);
    run.distance = Math.max(run.distance, x-120);
    if (body.onGround) {
      const bank = banks.findIndex(b=>x>=b.x && x<=b.x+b.w && Math.abs(b.y-y)<2);
      run.landed = Math.max(run.landed,bank);
    }
    const end = body.y>=810 || body.x<0 || run.landed===4;
    if (i%6===5 || end) run.points.push([x,y]);
    if (end) break;
  }
  return run;
}

function valid(r?: Run): r is Run {
  return !!r && Number.isSafeInteger(r.steps) && r.steps >= 0 && Number.isInteger(r.landed)
    && r.landed>=0 && r.landed<=4 && Number.isInteger(r.distance) && r.distance>=0 && r.distance<2600
    && Array.isArray(r.points) && r.points.length>1 && r.points.length<=101
    && r.points.every(p=>Array.isArray(p) && p.length===2 && p.every(n=>Number.isInteger(n) && Math.abs(n)<3000));
}

export class PaceBook {
  private first?: Run;
  private pending?: Promise<Run>;
  private legacy = false;
  private seconds = 0;
  private idle = 0;
  public get time() { return Math.floor(this.seconds+1e-7); }
  public get label() { return this.legacy ? '첫 측정' : this.first || this.pending ? '첫 1분' : '훈련 전'; }
  public save(): PaceRecord {
    return {version:1, seconds:Math.round(this.seconds*1000)/1000, legacy:this.legacy, first:this.first};
  }
  public restore(record: PaceRecord|undefined, trained: boolean) {
    this.first = record?.version===1 && valid(record.first) ? record.first : undefined;
    this.seconds = record?.version===1 && Number.isFinite(record.seconds) && record.seconds>=0 && record.seconds<1e8 ? record.seconds : 0;
    this.legacy = record?.version===1 ? !!record.legacy || (this.seconds>=60 && !this.first) : trained;
    this.idle = 0;
    this.pending = undefined;
  }
  private mark(net: SeedJepaBrain, steps: number) {
    if (this.first || this.pending) return;
    const task = this.pending = measureRun(net,steps);
    void task.then(run=>{
      if (this.pending===task) { this.first=run; this.pending=undefined; }
    }, ()=>{
      if (this.pending===task) { this.pending=undefined; this.legacy=true; }
    });
  }
  public observe(dt:number, active:boolean, net:SeedJepaBrain, steps:number) {
    this.idle = active ? 0 : this.idle+dt;
    if (this.idle>1) return false;
    this.seconds+=dt;
    if (this.seconds+1e-7 >= 60 && !this.legacy) this.mark(net,steps);
    return true;
  }
  public async compare(net:SeedJepaBrain, steps:number) {
    if (this.legacy) this.mark(net,steps);
    const label = this.label;
    const [before, now] = await Promise.all([this.first ?? this.pending ?? measureRun(new SeedJepaBrain(42,1),0),measureRun(net,steps)]);
    return {before,now,label};
  }
}
