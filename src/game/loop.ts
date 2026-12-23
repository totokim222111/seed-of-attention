import type { Application } from 'pixi.js';
import { DT, type Ev, type Sim } from '../core/sim';
import type { Art } from '../view/art';
import type { Stage } from '../view/stage';
import type { Feel } from './feel';
import type { Hud } from './hud';
import type { Input } from './input';
import type { Panel } from './panel';
import type { Settings } from './save';
import type { Sound } from './sound';

export interface Ctx {
  app: Application; art: Art; stage: Stage; input: Input; snd: Sound; feel: Feel; hud: Hud; panel: Panel; set: Settings;
}
export interface Scene {
  update(dt: number): void;
  /** Goes on while a page lies over it. */
  readonly alive?: boolean;
  /** Escape or the pause button. */
  pause?(): void;
  map?(): void;
  use?(): void;
  /** Goes on to the next moment of something that is only being watched. False when there is nothing to pass over. */
  skip?(all?: boolean): boolean;
  leave(): void;
}

/** Fixed physics steps, smooth pictures in between, and a freeze frame that never touches the simulation. */
export class Runner {
  private acc = 0;
  private prev: { x: number; y: number }[] = [];
  posed: { x: number; y: number }[] = [];
  onEvent: (e: Ev) => void = () => {};
  speed = 1;
  constructor(readonly c: Ctx, public sim: Sim) {
    sim.fx = true;
    this.reset();
  }
  reset() {
    this.acc = 0;
    this.prev = this.sim.actors.map((a) => ({ x: a.x, y: a.y }));
    this.posed = this.prev.map((p) => ({ ...p }));
  }
  run(dt: number, step: () => void): number {
    const { feel } = this.c;
    feel.tick(dt);
    const s = this.sim;
    let slow = 0;
    if (feel.stop <= 0) {
      slow = feel.slow;
      this.acc += dt * slow * this.speed;
      let n = 0;
      const most = 12 * Math.max(1, this.speed);
      while (this.acc >= DT && n++ < most) {
        s.actors.forEach((a, i) => {
          const p = (this.prev[i] ??= { x: a.x, y: a.y });
          p.x = a.x;
          p.y = a.y;
        });
        step();
        this.acc -= DT;
        if (s.events.length) {
          const ev = s.events;
          s.events = [];
          for (const e of ev) {
            if (e.t === 'return') this.prev[e.who ?? 0] = { x: e.x, y: e.y };
            feel.on(e, s);
            this.onEvent(e);
          }
        }
        if (feel.stop > 0) break;
      }
      if (this.acc > DT * 3) this.acc = 0;
    }
    const k = Math.min(1, this.acc / DT);
    this.posed.length = s.actors.length;
    s.actors.forEach((a, i) => {
      const p = this.prev[i] ?? a;
      this.posed[i] = Math.hypot(a.x - p.x, a.y - p.y) > 60 ? { x: a.x, y: a.y } : { x: p.x + (a.x - p.x) * k, y: p.y + (a.y - p.y) * k };
    });
    if (s.actors.some((a) => a.bashT >= 0)) slow *= 0.12;
    return slow;
  }
}

/** Black cloth between two places. */
export function veil(on: boolean, ms = 380): Promise<void> {
  const v = document.getElementById('veil')!;
  v.style.transitionDuration = ms + 'ms';
  v.classList.toggle('on', on);
  return new Promise((ok) => setTimeout(ok, ms + 20));
}
export const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
