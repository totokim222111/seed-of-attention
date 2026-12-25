import { Graphics } from 'pixi.js';
import { actInput, HOLD } from '../ai/actions';
import { Mind, type Thought } from '../ai/mind';
import type { Net } from '../ai/net';
import { headway } from '../core/course';
import type { Inp, Sim } from '../core/sim';
import type { Stage } from '../view/stage';

/** A cat that runs by itself: it looks, imagines a few futures, and commits to one for a tenth of a second. */
export class Pilot {
  readonly mind: Mind;
  thought: Thought | null = null;
  private tick = 0;
  private held = false;
  private act = 0;
  /** Seconds without getting any further. */
  still = 0;
  private far = 0;
  private bx = 0;
  private by = 0;
  ms = 0;
  /** Told about every decision, for whoever keeps count. */
  onAct: ((act: number) => void) | null = null;
  constructor(net: Net, readonly who = 0) {
    this.mind = new Mind(net);
    // Phones think with fewer futures so that the picture never waits for the thought.
    if (matchMedia('(pointer: coarse)').matches) {
      this.mind.rows = 8;
      this.mind.depth = 6;
    }
  }
  reset(sim: Sim) {
    this.mind.reset();
    this.tick = 0;
    this.still = 0;
    this.far = headway(sim);
    this.thought = null;
  }
  drive(sim: Sim, goal: { x: number; y: number } | null = null): Inp {
    if (this.tick === 0) {
      const a = sim.actors[this.who];
      this.held = this.mind.held;
      const t = performance.now();
      this.thought = this.mind.think(sim, this.who, goal, true);
      this.ms += (performance.now() - t - this.ms) * 0.05;
      this.act = this.thought.act;
      this.onAct?.(this.act);
      this.bx = a.x;
      this.by = a.y;
      const far = headway(sim);
      if (far > this.far) this.still = 0;
      else this.still += HOLD / 120;
      // A gate begun again starts from its own beginning.
      this.far = far;
    }
    const i = actInput(this.act, this.tick, this.held);
    this.tick = (this.tick + 1) % HOLD;
    return i;
  }
  get from(): [number, number] {
    return [this.bx, this.by];
  }
}

/** The futures it considered, drawn as threads of light. The brightest is the one it chose. */
export class Futures {
  readonly g = new Graphics();
  private lines: { pts: [number, number][]; a: number; best: boolean }[] = [];
  private last: Thought | null = null;
  constructor(stage: Stage) {
    this.g.blendMode = 'add';
    stage.over.addChildAt(this.g, 0);
  }
  frame(p: Pilot, dt: number, on = true) {
    if (on && p.thought && p.thought !== this.last) {
      this.last = p.thought;
      const d = p.thought.dreams.slice().sort((x, y) => x.score - y.score);
      const [bx, by] = p.from;
      this.lines = this.lines.filter((l) => l.a > 0.05).slice(-14);
      d.slice(-7).forEach((q, i, all) => this.lines.push({ pts: [[bx, by], ...q.pts.map(([x, y]) => [bx + x, by + y] as [number, number])], a: i === all.length - 1 ? 1 : 0.34, best: i === all.length - 1 }));
    }
    const g = this.g;
    g.clear();
    for (const l of this.lines) {
      l.a *= Math.exp(-dt * (l.best ? 5.5 : 7));
      const P = l.pts;
      g.moveTo(P[0][0], P[0][1]);
      for (let i = 1; i < P.length - 1; i++) g.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
      g.stroke({ width: l.best ? 3.4 : 1.8, color: l.best ? 0xffedb0 : 0x92f3ff, alpha: l.a * (l.best ? 0.85 : 0.75), cap: 'round', join: 'round' });
      if (l.best) {
        const e = P[P.length - 1];
        g.circle(e[0], e[1], 4.5).fill({ color: 0xfff3c8, alpha: l.a });
      }
    }
  }
  destroy() {
    this.g.destroy();
  }
}
