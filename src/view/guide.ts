import { Container, Graphics, Sprite } from 'pixi.js';
import { clamp, damp } from '../core/math';
import { stamp } from './fx';
import { light } from './shaders';
import type { Stage } from './stage';

export const LIGHT = 0xffe2a0;

/**
 * The light that leads the cat. It is the player's own presence, so it is always near, always warm in colour and
 * never says anything the cat could not also see. Where it wants to be is decided in the game; this is only its body.
 */
export class Guide {
  readonly root = new Container();
  private ribbon = new Graphics();
  /** Deeper than gold, because the blue air it shines through takes the red away. */
  private halo = this.part('glow', 0xff9c46);
  private heart = this.part('glow', 0xffd98c);
  private star = this.part('star', 0xfff3cf);
  private core = this.part('dot', 0xffffff);
  private petals = [0, 1, 2].map(() => this.part('petal', 0xffe9b4));
  private pts: { x: number; y: number }[] = [];
  private t = 0;
  private shown = 0;
  private beat = 0;
  private spark = 0;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** Where it wants to be, and how eagerly it goes there. */
  tx = 0;
  ty = 0;
  pull = 46;
  /** 0 gone, 1 fully here. */
  want = 0;
  /** Grows while it carries the cat's light home. */
  load = 0;
  calm = 1;

  constructor(readonly stage: Stage) {
    this.ribbon.blendMode = 'add';
    this.root.addChild(this.ribbon, this.halo, this.heart, ...this.petals, this.star, this.core);
    this.root.visible = false;
  }
  private part(n: 'glow' | 'star' | 'dot' | 'petal', tint: number) {
    const s = new Sprite(stamp(n));
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.tint = tint;
    return s;
  }
  place(x: number, y: number) {
    this.x = this.tx = x;
    this.y = this.ty = y;
    this.vx = this.vy = 0;
    this.pts.length = 0;
  }
  /** Speaks: a swell of light with every word or note it gives. */
  pulse(k = 1) {
    this.beat = Math.max(this.beat, k);
  }
  hide() {
    this.want = this.shown = 0;
    this.load = 0;
    this.root.visible = false;
    light.uniforms.uL1.set([0, 0, 1, 0]);
  }
  /** Moves exactly along a given line instead of being drawn to a place. */
  ride(x: number, y: number, dt: number) {
    if (dt > 0) {
      this.vx = (x - this.x) / dt;
      this.vy = (y - this.y) / dt;
    }
    this.x = this.tx = x;
    this.y = this.ty = y;
  }

  frame(dt: number, riding: boolean) {
    this.t += dt;
    const t = this.t;
    this.shown = damp(this.shown, this.want, this.want > this.shown ? 5 : 3, dt);
    this.beat = damp(this.beat, 0, 4.2, dt);
    this.root.visible = this.shown > 0.01;
    if (!this.root.visible) {
      light.uniforms.uL1.set([0, 0, 1, 0]);
      return;
    }
    if (!riding) {
      const k = this.pull,
        c = 2 * Math.sqrt(k) * 0.82;
      let left = Math.min(dt, 0.05);
      while (left > 0) {
        const h = Math.min(left, 1 / 120);
        this.vx += (k * (this.tx - this.x) - c * this.vx) * h;
        this.vy += (k * (this.ty - this.y) - c * this.vy) * h;
        this.x += this.vx * h;
        this.y += this.vy * h;
        left -= h;
      }
    }
    const bx = Math.sin(t * 1.7) * 5 * this.calm,
      by = Math.sin(t * 2.3 + 1) * 4 * this.calm;
    const x = this.x + bx,
      y = this.y + by;
    const breath = 1 + Math.sin(t * 2.6) * 0.06 + this.beat * 0.55 + this.load * 0.5;
    const v = Math.hypot(this.vx, this.vy);
    const a = this.shown;
    this.halo.position.set(x, y);
    this.halo.scale.set(1.18 * breath);
    this.halo.alpha = 0.46 * a;
    this.heart.position.set(x, y);
    this.heart.scale.set(0.36 * breath);
    this.heart.alpha = 0.62 * a;
    this.core.position.set(x, y);
    this.core.scale.set(0.42 * (1 + this.beat * 0.4 + this.load * 0.5));
    this.core.alpha = a;
    this.star.position.set(x, y);
    this.star.rotation = t * 0.35;
    this.star.scale.set(0.46 + this.beat * 0.5 + 0.04 * Math.sin(t * 5));
    this.star.alpha = (0.62 + this.beat * 0.38) * a;
    // three petals circle it on a tilted ring and fold back when it hurries
    const fold = clamp(v / 700, 0, 1);
    this.petals.forEach((p, i) => {
      const q = t * 1.9 + (i * Math.PI * 2) / 3;
      const r = 12.5 * (1 - fold * 0.45) * (1 + this.beat * 0.5);
      p.position.set(x + Math.cos(q) * r - this.vx * 0.012 * (1 + i * 0.4), y + Math.sin(q) * r * 0.62 - this.vy * 0.012 * (1 + i * 0.4));
      p.rotation = q + Math.PI / 2;
      const near = 0.62 + 0.38 * Math.sin(q);
      p.scale.set(0.3 * (0.7 + near * 0.4), 0.38 * (0.7 + near * 0.4));
      p.alpha = (0.35 + near * 0.6) * a;
    });
    // ribbon of light behind it
    const last = this.pts[this.pts.length - 1];
    if (last && Math.hypot(last.x - x, last.y - y) > 260) this.pts.length = 0;
    this.pts.push({ x, y });
    if (this.pts.length > 20) this.pts.shift();
    const g = this.ribbon;
    g.clear();
    const n = this.pts.length;
    if (n > 4 && v > 60) {
      for (const [wide, al] of [[7.5, 0.13], [3, 0.42]] as const) {
        const L: number[] = [],
          Q: number[] = [];
        for (let i = 0; i < n; i++) {
          const p = this.pts[i],
            q = this.pts[Math.min(n - 1, i + 1)],
            o = this.pts[Math.max(0, i - 1)];
          const l = Math.hypot(q.x - o.x, q.y - o.y) || 1;
          const w = (wide * i) / n;
          L.push(p.x - ((q.y - o.y) / l) * w, p.y + ((q.x - o.x) / l) * w);
          Q.unshift(p.x + ((q.y - o.y) / l) * w, p.y - ((q.x - o.x) / l) * w);
        }
        g.poly([...L, ...Q]).fill({ color: LIGHT, alpha: al * a * clamp(v / 260, 0, 1) });
      }
    }
    if ((this.spark -= dt * (1 + v / 160)) < 0 && a > 0.5) {
      this.spark = 0.22;
      this.stage.fx.put('dot', x, y, { vx: (Math.random() - 0.5) * 34 - this.vx * 0.06, vy: 16 + Math.random() * 22, life: 0.9, s0: 0.2, s1: 0, tint: 0xffe3a6 });
    }
    light.uniforms.uL1.set([x, y, 230 + this.beat * 90 + this.load * 60, a * (0.42 + this.beat * 0.35 + this.load * 0.3)]);
  }
}
