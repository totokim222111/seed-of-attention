import type { Dreamer } from '../ai/dreamer';
import { makeCourse, type Course, type GateKind } from '../core/course';
import type { Ability } from '../core/level';
import { newActor, noInput, R, Sim } from '../core/sim';
import { Runner, veil, type Ctx, type Scene } from './loop';
import { Pilot } from './solo';

const ALL: Ability[] = ['double', 'wall', 'bash', 'dash'];
const ROAD: GateKind[] = ['hop', 'double', 'hop', 'wall', 'double', 'hop', 'bash', 'double', 'wall', 'hop'];

/** Nobody holds the cat now. It keeps running through the forest with the mind it was given, and rests at the end. */
export class Epilogue implements Scene {
  /** Keeps moving behind the closing page. */
  readonly alive = true;
  private course!: Course;
  private sim!: Sim;
  private run!: Runner;
  private cat!: Pilot;
  private gate = 0;
  /** The furthest place it has reached. */
  private far = 0;
  private fell = false;
  private rest = false;
  private gone = false;
  constructor(readonly c: Ctx, readonly dreamer: Dreamer) {}
  async begin() {
    const { c } = this;
    await c.art.biome('pond');
    if (this.gone) return;
    this.course = makeCourse(20 + (Date.now() % 9000), ROAD, () => 0.15, 'pond', ALL);
    const L = this.course.level;
    const sim = (this.sim = new Sim(L, 11));
    for (const k of ALL) sim.skills[k] = true;
    // Here every way forward is the right one.
    sim.loose = true;
    sim.actors = [newActor(L.spawn[0], L.spawn[1], 5)];
    c.stage.load(sim);
    c.stage.grow(new Set(), false);
    this.run = new Runner(c, sim);
    this.run.onEvent = (e) => void (this.fell ||= e.t === 'return');
    this.cat = new Pilot(this.dreamer.net!);
    c.hud.show(true);
    c.hud.root.classList.add('bare');
    await veil(false, 1600);
  }
  update(dt: number) {
    if (!this.run) return;
    const { c, sim } = this;
    const a = sim.actors[0],
      g = this.course.gates;
    const home = sim.way >= g[g.length - 1].way1 && a.ground;
    const slow = this.run.run(dt, () => sim.step([home ? noInput() : this.cat.drive(sim)]));
    if (!this.fell) this.far = Math.max(this.far, a.x);
    while (this.gate < g.length - 1 && sim.way > g[this.gate].way1) this.gate++;
    if (home && !this.rest) {
      this.rest = true;
      c.stage.awaken(a.x, a.y);
    }
    if (!home && (a.dead || this.fell || this.cat.still > 2.8)) {
      // A stumble here is nobody's failure. It simply gets up a little further on, never further back.
      while (this.gate < g.length - 1 && g[this.gate].goal[0] < this.far + 60) this.gate++;
      const q = g[this.gate];
      Object.assign(a, newActor(q.goal[0], q.goal[1] - 6, 5));
      c.stage.fx.put('ring', a.x, a.y, { s0: 1.6, s1: 0.2, life: 0.5, tint: 0x9df5ea });
      sim.way = q.way1;
      this.fell = false;
      this.cat.reset(sim);
      this.run.reset();
    }
    a.hp = a.maxHp;
    // Flowers used to open where the light had been. Now they open for the cat.
    c.stage.flora.touch(a.x, a.y + R, 170);
    const p = this.run.posed[0];
    // The words stand on the left, the cat runs on the right.
    c.stage.follow(sim, p.x - 210, p.y, dt);
    c.stage.frame(sim, dt, slow, this.run.posed);
    c.feel.motion(sim, dt * slow);
    c.hud.frame(dt);
  }
  leave() {
    this.gone = true;
    this.c.hud.root.classList.remove('bare');
    this.c.hud.hushWhisper();
    this.c.hud.tale(null);
    this.c.hud.show(false);
  }
}
