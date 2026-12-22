import type { GoalExample } from './demonstratedGoals';
import type { DecodedAction, ObservableWorldSnapshot } from './observation';
import { createKinematicBody, FIXED_DT, stepBodyFixed, TUNING_V2 } from '../engine/physics';
import { SeededRng } from './tensorOps';

interface Sample {
  height: number;
  run: number;
  hold: number;
  range: number;
}
export interface Crossing {
  launch: boolean;
  hold: boolean;
  confidence: number;
}

// Practice only on an isolated virtual ledge. Each demonstrated crossing supplies
// its height, span and clearance. Vary speed, release and elevation independently.
// Cache successful landings, including how far the cat actually travelled.
// Neither a trial seed nor a level layout is used to train this local regressor.
export class JumpPractice {
  private samples: Sample[] = [];
  private variant = 0;
  private counts: number[] = [];
  private readonly variants = Array.from(
    { length: 240 },
    (() => {
      const rng = new SeededRng(325);
      return () => ({
        rise: rng.next() * 2 - 1,
        run: rng.next() < 0.25 ? rng.int(300) : TUNING_V2.maxRunSpeed,
        hold: 2 + rng.int(10),
      });
    })(),
  );
  private plan?: { remaining: number; age: number; confidence: number };
  private last?: { x: number; y: number; run: number; grounded: boolean };
  private flight?: { x: number; y: number; run: number; hold: number; ticks: number; summit: number };
  // [travel, change in height, rise at apex, launch speed, held steps, variant].
  // Each history item owns its measured sample and at most one simulated
  // variation. Evict both together so reload reproduces the same neighborhood.
  private history: number[][] = [];
  public reset() {
    this.plan = undefined;
    this.last = undefined;
    this.flight = undefined;
  }
  public snapshot() {
    return this.history.map((row) => row.slice());
  }

  // Measure relative displacement and duration at the same cadence as control.
  // Discard interrupted flights and mixed moves. The bridge resets on damage.
  public observe(s: ObservableWorldSnapshot, a: DecodedAction) {
    const b = s.body,
      last = this.last;
    this.last = { x: b.x, y: b.y, run: b.vx, grounded: b.onGround };
    if (a.dashPressed || a.bashEcho || a.jumpPressed) this.flight = undefined;
    if (!a.dashPressed && !a.bashEcho && a.jumpPressed && last?.grounded && !b.onGround)
      this.flight = { ...last, hold: 0, ticks: 0, summit: last.y };
    const f = this.flight;
    if (!f) return;
    f.ticks++;
    f.summit = Math.min(f.summit, b.y);
    if (a.jumpHeld) f.hold++;
    if (f.ticks > 18 || b.wallDir || !last || Math.abs(b.x - last.x) > 100) {
      this.flight = undefined;
      return;
    }
    if (!b.onGround) return;
    this.flight = undefined;
    const dx = Math.round(Math.abs(b.x - f.x)),
      dy = Math.round(b.y - f.y);
    const peak = Math.round(f.y - f.summit);
    if (dx >= 140 && dx <= 750 && peak >= 50 && Math.abs(dy) <= 180 && f.hold)
      this.add([dx, dy, peak, Math.round(Math.abs(f.run)), f.hold]);
  }
  private add(row: number[]) {
    const id = row[5] ?? this.variant;
    this.variant = (id + 1) % this.variants.length;
    this.history.push([...row.slice(0, 5), id]);
    if (this.history.length > 240) {
      this.history.shift();
      this.samples.splice(0, this.counts.shift()!);
    }
    const start = this.samples.length;
    const [dx, dy, peak, run, hold] = row;
    if (hold > 0) this.samples.push({ height: dy, run, hold, range: dx });
    this.learn(dx, dy, peak, id);
    this.counts.push(this.samples.length - start);
  }
  public restore(records: GoalExample[], history?: number[][]) {
    this.history = [];
    this.samples = [];
    this.variant = 0;
    this.counts = [];
    this.reset();
    if (Array.isArray(history)) {
      for (const row of history.slice(-240)) {
        if (
          !Array.isArray(row) ||
          (row.length !== 5 && row.length !== 6) ||
          !row.every(Number.isSafeInteger) ||
          (row.length === 6 && (row[5] < 0 || row[5] >= 240))
        )
          continue;
        const [dx, dy, peak, run, hold] = row;
        if (
          dx >= 140 &&
          dx <= 900 &&
          Math.abs(dy) <= 900 &&
          peak >= 50 &&
          peak <= 1300 &&
          run >= 0 &&
          run <= 1100 &&
          hold >= 0 &&
          hold <= 18
        )
          this.add(row.slice());
      }
      return;
    }
    // Older saves retain only aggregate human demonstrations. Bound rebuild work.
    let budget = 240;
    for (const r of records.slice().reverse()) {
      if (!this.valid(r)) continue;
      const n = Math.min(budget, r.count);
      for (let i = 0; i < n; i++) this.add([Math.abs(r.dx), r.dy, r.clearance + Math.max(0, -r.dy), 0, 0]);
      budget -= n;
      if (!budget) break;
    }
  }
  private valid(r: GoalExample) {
    return Math.abs(r.dx) >= 140 && r.clearance >= 12 && r.clearance + Math.max(0, -r.dy) >= 50;
  }
  private learn(dx: number, dy: number, peak: number, id: number) {
    const { rise, run, hold } = this.variants[id];
    const height = Math.round(rise * Math.min(135, peak) + dy * 0.35);
    const body = createKinematicBody(0, 0);
    body.vx = run;
    body.onGround = true;
    const next = { x: Math.min(180, dx * 0.35), y: height, w: 700, h: 260, oneway: true };
    for (let t = 0; t < 180; t++) {
      stepBodyFixed(
        body,
        {
          moveX: 1,
          moveY: 0,
          jumpHeld: t < hold * 13,
          jumpPressed: t === 0,
          jumpReleased: t === hold * 13,
          dashPressed: false,
          canDoubleJump: true,
          canDash: true,
          canGlide: true,
          canWallJump: true,
          canResidualWall: true,
          phaseShiftActive: false,
          updraftForce: 0,
        },
        [next],
        TUNING_V2,
        FIXED_DT,
      );
      if (!body.onGround) continue;
      this.samples.push({ height, run, hold, range: body.x });
      return;
    }
  }

  public suggest(s: ObservableWorldSnapshot): Crossing | undefined {
    const b = s.body;
    // Don't continue a suggested flight if the first action did not take off.
    if (this.plan && !b.onGround && this.plan.age === 0 && b.vy > -150) this.reset();
    if (this.plan && !b.onGround && ++this.plan.age < 16 && !b.wallDir)
      return { launch: false, hold: --this.plan.remaining > 0, confidence: this.plan.confidence };
    this.reset();
    if (!this.samples.length || !b.onGround || b.vx < 0 || b.dashT > 0) return;
    // Only visible adjacent horizontal surfaces, within the forward probe range.
    const under = s.solids.find(
      (p) => !p.passThrough && Math.abs(p.y - b.y) < 3 && p.x <= b.x + 10 && p.x + p.w >= b.x - 10,
    );
    if (!under) return;
    const end = under.x + under.w,
      edge = end - b.x;
    if (edge > 155) return;
    let next;
    for (const p of s.solids) {
      if (p.passThrough || p.x <= end + 12 || p.x - b.x > 340 || p.w < 72 || Math.abs(p.y - b.y) > 155) continue;
      if (!next || p.x < next.x) next = p;
    }
    if (!next) return;
    const dy = next.y - b.y,
      dist = next.x - b.x;
    const target = dist + Math.min(132, next.w * 0.46);
    // Nearest landing in height, run-up speed and range. Distances are in
    // units of roughly a body height, half run speed and half a small ledge.
    // Sparse matches only nudge the planner. No clock or saved train step is used.
    let cost = Infinity,
      best: Sample | undefined,
      support = 0;
    for (const p of this.samples) {
      const miss = Math.hypot((p.height - dy) / 34, (p.run - b.vx) / 230, (p.range - target) / 78);
      support += Math.exp(-0.5 * miss * miss);
      if (miss < cost) {
        best = p;
        cost = miss;
      }
    }
    if (!best || cost > 2.6) return;
    const confidence = support / (support + 2);
    const launch = edge <= 72 && dist + 32 < best.range;
    if (launch) this.plan = { remaining: best.hold, age: 0, confidence };
    return { launch, hold: launch, confidence };
  }
}
