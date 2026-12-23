import type { Net } from '../ai/net';
import { BOSS_NAME, bossArena } from '../core/arena';
import { GATE_NAME, makeCourse, passed, type Course, type GateKind } from '../core/course';
import type { Ability, Biome, BossKind } from '../core/level';
import { Rng } from '../core/math';
import { newActor, noInput, Sim } from '../core/sim';
import { Runner, veil, type Ctx, type Scene } from './loop';
import { Futures, Pilot } from './solo';

const ALL: Ability[] = ['double', 'wall', 'bash', 'dash'];
const BASIC: GateKind[] = ['hop', 'double', 'wall', 'bash', 'dash', 'fight'];
const ORDER: { biome: Biome; boss: BossKind }[] = [
  { biome: 'pond', boss: 'husk' }, { biome: 'sluice', boss: 'leviathan' }, { biome: 'canopy', boss: 'archon' }, { biome: 'foundry', boss: 'heart' }, { biome: 'spire', boss: 'oracle' },
];
export interface RunResult {
  sectors: number;
  bosses: number;
  distance: number;
  time: number;
  ms: number;
  where: string;
}
export interface Road {
  kinds: GateKind[];
  loves: GateKind;
}
/** Each stretch offers two roads. Knowing what your cat is good at is the whole game. */
export function roads(seed: number, sector: number): [Road, Road] {
  const r = new Rng(seed * 131 + sector * 7919);
  const a = r.pick(BASIC),
    b = r.pick(BASIC.filter((k) => k !== a));
  const mk = (l: GateKind): Road => {
    const rest = BASIC.filter((k) => k !== l);
    return { loves: l, kinds: [l, r.pick(rest), l, sector > 0 ? 'mix' : r.pick(rest), l] };
  };
  return [mk(a), mk(b)];
}

/** The endless road. No hands, only what the cat has learned. */
export class Challenge implements Scene {
  private sim!: Sim;
  private run!: Runner;
  private cat!: Pilot;
  private lines: Futures | null = null;
  private course: Course | null = null;
  private gate = 0;
  private hp = 5;
  private mode: 'busy' | 'run' | 'boss' | 'over' = 'busy';
  private t = 0;
  private walked = 0;
  private reach = 0;
  private x0 = 0;
  private speed = 1;
  private gone = false;
  private box = document.getElementById('exam')!;
  private finish!: (r: RunResult | null) => void;
  readonly over: Promise<RunResult | null>;
  readonly result: RunResult = { sectors: 0, bosses: 0, distance: 0, time: 0, ms: 2, where: '' };

  constructor(readonly c: Ctx, readonly net: Net, readonly seed: number, readonly owner: string, readonly skill: Partial<Record<GateKind, number>>) {
    this.over = new Promise((ok) => (this.finish = ok));
  }
  async begin() {
    this.c.hud.root.classList.add('watch');
    const first = roads(this.seed, 0)[0];
    await this.c.art.biome(this.place.biome);
    if (this.gone) return;
    this.mount(new Sim(makeCourse(this.seed, first.kinds, 0.2, this.place.biome, ALL).level, 1));
    this.box.hidden = true;
    void veil(false, 500);
    return this.fork();
  }
  private get place() {
    return ORDER[this.result.sectors % ORDER.length];
  }
  private async fork() {
    const pair = roads(this.seed, this.result.sectors);
    this.mode = 'busy';
    const { panel } = this.c;
    const pick = (r: Road) => {
      panel.close();
      void this.stretch(r);
    };
    const know = (k: GateKind) => (this.skill[k] === undefined ? '아직 재 본 적이 없다' : `처음 보는 길에서 ${Math.round(this.skill[k]! * 100)}% 통과`);
    panel.show({
      title: this.result.sectors ? `${this.result.sectors + 1}번째 갈림길` : '첫 갈림길', text: `${this.owner}에게 어느 길이 나을까요?`,
      items: pair.map((r, i) => ({ label: `${GATE_NAME[r.loves]}의 길`, note: know(r.loves), main: i === 0, run: () => pick(r) })),
      back: () => void this.quit(),
    });
  }
  private async stretch(r: Road) {
    const { c } = this;
    await veil(true, 300);
    if (this.gone) return;
    const { biome } = this.place;
    const s = this.result.sectors;
    await c.art.biome(biome);
    if (this.gone) return;
    this.course = makeCourse(this.seed + s * 977, r.kinds, (i) => Math.min(1, 0.22 + s * 0.1 + i * 0.03), biome, ALL);
    const L = this.course.level;
    this.mount(new Sim(L, this.seed + s));
    this.gate = 0;
    this.x0 = L.spawn[0];
    this.walked = this.result.distance;
    this.reach = 0;
    c.snd.play(({ pond: 'pond', sluice: 'pond', canopy: 'grove', foundry: 'foundry', spire: 'spire' } as const)[biome]);
    this.mode = 'run';
    this.header();
    await veil(false, 500);
  }
  private mount(sim: Sim) {
    const { c } = this;
    this.lines?.destroy();
    this.sim = sim;
    for (const k of ALL) sim.skills[k] = true;
    const a = newActor(sim.L.spawn[0], sim.L.spawn[1], 5);
    a.maxHp = Math.max(5, this.hp);
    a.hp = this.hp;
    sim.actors = [a];
    c.stage.load(sim);
    this.run = new Runner(c, sim);
    this.cat = new Pilot(this.net);
    // Each slip makes the next try a little bolder, until the gate is behind it.
    this.run.onEvent = (e) => {
      if (e.t === 'fallen') this.cat.mind.daring = Math.min(0.5, this.cat.mind.daring + 0.12);
    };
    this.lines = new Futures(c.stage);
    c.hud.show(true);
    c.hud.thread.hide();
    this.box.hidden = false;
    this.box.className = 'exam';
    this.t = 0;
  }
  private header() {
    const n = this.course!.gates.length;
    this.box.innerHTML = `<div class="seven" aria-hidden="true">${this.course!.gates.map((_, i) => `<i class="${i < this.gate ? 'yes' : i === this.gate ? 'now' : ''}"></i>`).join('')}</div><p>${GATE_NAME[this.course!.gates[Math.min(n - 1, this.gate)].kind]}</p><small></small>`;
  }
  private async guardian() {
    this.mode = 'busy';
    const { c } = this;
    const { boss, biome } = this.place;
    await veil(true, 350);
    await c.art.biome(biome, boss);
    if (this.gone) return;
    this.mount(new Sim(bossArena(boss, biome), this.seed + 55 + this.result.sectors));
    this.box.hidden = true;
    this.sim.bossOn = true;
    this.run.onEvent = (e) => {
      if (e.t === 'boss-down') {
        this.result.bosses++;
        this.t = -2.8;
      }
    };
    c.snd.play('boss', 0.6);
    this.mode = 'boss';
    await veil(false, 500);
    if (!this.gone) c.hud.region(BOSS_NAME[boss], '', true, true);
  }

  update(dt: number) {
    if (!this.run || this.mode === 'over') return;
    const { c, sim } = this;
    const a = sim.actors[0];
    const live = this.mode === 'run' || this.mode === 'boss';
    this.t += dt;
    this.run.speed = this.speed;
    const slow = this.run.run(dt, () => sim.step([live && !a.dead ? this.cat.drive(sim) : noInput()]));
    this.result.ms = this.cat.ms || this.result.ms;
    if (live && !a.dead) {
      this.result.time += dt * this.speed;
      this.hp = a.hp;
    }
    if (this.mode === 'run') {
      this.reach = Math.max(this.reach, a.x - this.x0);
      this.result.distance = this.walked + this.reach / 40;
      this.box.querySelector('small')!.textContent = `${Math.floor(this.result.distance).toLocaleString()}m · 수호자 ${this.result.bosses}`;
      const g = this.course!.gates[this.gate];
      if (a.dead) this.end(GATE_NAME[g.kind]);
      else if (this.cat.still > 6) {
        // A cat that cannot find the way loses a petal and tries the gate again.
        this.cat.still = 0;
        this.cat.mind.daring = Math.min(0.5, this.cat.mind.daring + 0.12);
        a.x = g.start[0];
        a.y = g.start[1];
        a.vx = a.vy = 0;
        sim.way = g.way0;
        a.inv = 1.5;
        if (--a.hp <= 0) {
          a.hp = 0;
          a.dead = true;
        }
        this.cat.reset(sim);
        this.run.reset();
      } else if (passed(g, sim.way, a)) {
        this.gate++;
        this.cat.mind.daring = 0;
        c.snd.note(3 + this.gate, 0.2, 1.4);
        c.stage.fx.put('ring', a.x, a.y, { s0: 0.4, s1: 2.4, life: 0.8, tint: 0xffe6a4 });
        if (this.gate >= this.course!.gates.length) void this.guardian();
        else this.header();
      }
    } else if (this.mode === 'boss') {
      const b = sim.boss!;
      if (a.dead) this.end(BOSS_NAME[b.k]);
      else if (b.hp <= 0) {
        c.hud.bossBar(null);
        if (this.t > 0) {
          this.result.sectors++;
          this.hp = Math.min(7, this.hp + 2);
          this.mode = 'busy';
          void this.fork();
        }
      } else if (b.st) c.hud.bossBar(BOSS_NAME[b.k], b.hp / b.maxHp, b.open && b.hp > 0 ? '빈틈' : '', !!b.open);
    }
    const p = this.run.posed[0];
    c.stage.follow(sim, p.x, p.y, dt);
    c.stage.frame(sim, dt, slow, this.run.posed);
    c.feel.motion(sim, dt * slow);
    this.lines?.frame(this.cat, dt, live);
    c.hud.life(a.hp, a.maxHp, a.breath);
    c.hud.frame(dt, c.stage.lowness(sim.actors[0].y));
    c.hud.ask(live ? (this.speed > 1 ? '천천히 보기' : '빨리 보기') : null, c.stage.cam.w - 92, c.stage.cam.h - 22);
  }
  private end(where: string) {
    this.mode = 'busy';
    this.result.where = where;
    this.result.distance = Math.floor(this.result.distance);
    setTimeout(() => this.finish(this.result), 1500);
  }
  /** Stopping at a fork keeps what was run so far. */
  private quit() {
    this.c.panel.close();
    const r = this.result;
    r.distance = Math.floor(r.distance);
    this.finish(r.sectors ? r : null);
  }
  use() {
    this.speed = this.speed > 1 ? 1 : 2.5;
  }
  leave() {
    this.gone = true;
    this.mode = 'over';
    this.lines?.destroy();
    this.lines = null;
    this.box.hidden = true;
    this.c.hud.root.classList.remove('watch');
    this.c.hud.bossBar(null);
    this.c.hud.ask(null);
    this.c.hud.show(false);
  }
}
