import { clamp, lerp } from '../core/math';
import type { Sim } from '../core/sim';
import type { Ctx } from './loop';
import { INTRO } from './story';

/** Seconds: the drop appears, reaches the cat, the cat opens its eyes, the player may move. */
const SHOW = 0.8,
  TOUCH = 5,
  WAKE = 6.1,
  FREE = 7.4;

/**
 * The story begins where the play begins. One drop of light falls through the sleeping forest, touches a small cat and
 * stays beside it. No picture is shown that the player will not walk through a moment later.
 */
export class Opening {
  private t = 0;
  private beat = 0;
  private readonly y0: number;
  constructor(readonly c: Ctx, readonly sim: Sim) {
    const { stage, hud } = c;
    const a = sim.actors[0];
    stage.shade = stage.shadeTo = 0.7;
    stage.cats[0].rig.rest = 1;
    stage.look(a.x + 330, a.y - 900);
    stage.guide.hide();
    stage.guide.place(a.x + 300, stage.cam.y - stage.viewH * 0.3);
    this.y0 = stage.guide.y;
    hud.tale('', () => this.skip());
  }
  /** One press goes to the moment the light arrives, the next one into the play. */
  skip(all = false) {
    if (this.t < TOUCH) {
      const a = this.sim.actors[0];
      const { stage } = this.c;
      stage.guide.place(a.x + 6, a.y - 20);
      stage.look(a.x + 40, a.y - 100);
      this.t = all ? FREE : TOUCH;
    } else this.t = Math.max(this.t, FREE);
  }

  /** True on the frame the player takes over. */
  update(dt: number): boolean {
    const { stage, snd, hud } = this.c;
    const { guide, fx } = stage;
    const a = this.sim.actors[0];
    this.t += dt;
    const t = this.t;
    const at = (n: number, when: number) => this.beat === n && t >= when && ++this.beat > 0;
    if (at(0, SHOW)) {
      guide.want = 1;
      hud.tale(INTRO[0]);
      [12, 9].forEach((n, i) => snd.note(n, 0.06, 2.2, i * 0.5));
    }
    if (at(1, 2.8)) [9, 7, 5].forEach((n, i) => snd.note(n, 0.05, 2, i * 0.62));
    if (at(2, TOUCH)) {
      hud.tale(INTRO[1]);
      guide.want = 1;
      guide.pulse(2);
      stage.shadeTo = 0;
      stage.flora.touch(a.x, a.y, 520);
      stage.cats[0].hitFlash(0.8);
      for (let i = 0; i < 3; i++) fx.put('ring', a.x, a.y, { s0: 0.2, s1: 3.4 + i * 1.8, life: 1.5, wait: i * 0.2, a: 0.7 - i * 0.18, tint: 0xffe9b8 });
      fx.put('glow', a.x, a.y, { s0: 1.5, s1: 5, life: 1.1, a: 0.8, tint: 0xffe2a6 });
      fx.burst('petal', a.x, a.y, 16, 190, { drag: 1.5, g: 30, vr: 3, life: 1.9, s0: 0.55, s1: 0.1, from: -Math.PI / 2, spread: 3.4, tint: 0xfff4d8 });
      snd.fxPlay('echo_bell', 0.5, 1, 0, 0.7);
      [2, 5, 7, 10].forEach((n, i) => snd.note(n, 0.11, 2.4, 0.06 + i * 0.12));
    }
    if (at(3, WAKE)) {
      stage.cats[0].rig.rest = 0;
      snd.note(9, 0.07, 1.4);
    }
    if (t < TOUCH) {
      const u = clamp((t - SHOW) / (TOUCH - SHOW), 0, 1);
      const e = 0.5 - Math.cos(u * Math.PI) / 2;
      const x = a.x + 6 + (1 - e) * 290 + Math.sin(u * 8) * 54 * (1 - e),
        y = lerp(this.y0, a.y - 14, e);
      guide.ride(x, y, dt);
      guide.frame(dt, true);
      if (Math.random() < dt * 26) fx.put('dot', x, y, { vx: (Math.random() - 0.5) * 30, vy: -14, life: 1.6, s0: 0.3, s1: 0, tint: 0xffe6b0 });
      stage.carry(lerp(x, a.x, 0.45 + e * 0.55), y + 30, dt, 4);
    } else {
      guide.tx = a.x + (t < WAKE ? 6 : 52);
      guide.ty = a.y - (t < WAKE ? 20 : 54);
      guide.pull = 14;
      guide.frame(dt, false);
      stage.follow(this.sim, a.x, a.y, dt);
    }
    if (t < FREE) return false;
    hud.tale(INTRO[2], null);
    return true;
  }
}
