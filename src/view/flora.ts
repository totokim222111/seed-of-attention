import { Container, Sprite } from 'pixi.js';
import { clamp, Rng } from '../core/math';
import type { Biome, Level, Pt } from '../core/level';
import type { Pal } from './art';
import { stamp } from './fx';
import { raze } from './shaders';

type Line = { p: Pt; n: Pt }[];
interface Flower {
  c: Container; stem: Sprite; head: Sprite; glow: Sprite; x: number; y: number; k: number; ph: number; rot: number;
  /** Seconds since it was told to open, below zero while it waits its turn. */
  t: number; on: boolean; push: number;
  /** Opens only when the whole region wakes. */
  late: boolean;
}
const TINT: Record<Biome, { stem: number; head: number[]; glow: number }> = {
  pond: { stem: 0x4aa58c, head: [0xf2fffb, 0xcffcf0, 0xfff4d2], glow: 0xa8ffe8 },
  sluice: { stem: 0x3f9f92, head: [0xeafffc, 0xbff7f0, 0xffffff], glow: 0x9df9ec },
  canopy: { stem: 0x9aa84e, head: [0xfff7da, 0xffe9a6, 0xffffff], glow: 0xffe79a },
  foundry: { stem: 0x8a5a48, head: [0xffe0b0, 0xffc68a, 0xfff2dc], glow: 0xffb25e },
  spire: { stem: 0xa08cc4, head: [0xfff6ff, 0xeddcff, 0xffefcf], glow: 0xf1dcff },
};
/** Side of the squares that remember where the light has already been. */
export const CELL = 240;
export const cellOf = (x: number, y: number) => ((Math.max(0, y) / CELL) | 0) * 1000 + ((Math.max(0, x) / CELL) | 0);

/**
 * Flowers open where the light has passed. They are the only mark of progress inside the world: a lit path is one
 * that was already walked, and when a guardian falls the whole region opens at once.
 */
export class Flora {
  readonly root = new Container();
  private all: Flower[] = [];
  private pal!: Pal;

  clear() {
    for (const k of this.root.removeChildren()) raze(k);
    this.all = [];
  }
  load(L: Level, tops: Line[], pal: Pal, known: Set<number>, awake: boolean) {
    this.pal = pal;
    const rng = new Rng(L.w * 13 + 7);
    const T = TINT[L.biome];
    const busy = (x: number, y: number) =>
      L.hazards.some((q) => x > q.x - 34 && x < q.x + q.w + 34 && Math.abs(q.y + q.h - y) < 90) || L.shrines.some((q) => Math.abs(q.x - x) < 46 && Math.abs(q.y - y) < 60) || L.water.some((w) => !w.safe && x > w.x && x < w.x + w.w && y > w.y - 14);
    for (const late of [false, true])
      for (const run of tops) {
      let next = rng.range(16, 90),
        at = 0;
      for (let i = 1; i < run.length; i++) {
        at += Math.hypot(run[i].p[0] - run[i - 1].p[0], run[i].p[1] - run[i - 1].p[1]);
        if (at < next) continue;
        const { p, n } = run[i];
        // Small groups with room between them read as plants, an even row would read as a fence.
        next += rng.chance(late ? 0.7 : 0.58) ? rng.range(15, 34) : rng.range(70, 200);
        if (n[1] > -0.84 || busy(p[0], p[1])) continue;
        const c = new Container();
        const k = rng.range(0.3, 0.56) * (rng.chance(0.14) ? 1.34 : 1) * (late ? 0.86 : 1);
        const glow = new Sprite(stamp('glow'));
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        glow.tint = T.glow;
        glow.y = -80;
        const stem = new Sprite(stamp('stem'));
        stem.anchor.set(0.5, 0.99);
        stem.tint = T.stem;
        const head = new Sprite(stamp('bloom'));
        head.anchor.set(0.5, 0.62);
        head.tint = rng.pick(T.head);
        head.position.set(-1, -86);
        c.addChild(stem, glow, head);
        c.position.set(p[0], p[1] + 5);
        c.visible = false;
        this.root.addChild(c);
        const on = awake || (!late && known.has(cellOf(p[0], p[1] - 30)));
        this.all.push({ c, stem, head, glow, x: p[0], y: p[1], k: rng.chance(0.5) ? k : -k, ph: rng.range(0, 6.3), rot: Math.atan2(n[0], -n[1]) * 0.7 + rng.range(-0.14, 0.14), t: on ? 9 : 0, on, push: 0, late });
      }
    }
  }
  /** Opens everything near a point, the closest first. */
  touch(x: number, y: number, r: number) {
    let n = 0;
    for (const f of this.all) {
      if (f.on || f.late || Math.abs(f.x - x) > r || Math.abs(f.y - y) > r) continue;
      const d = Math.hypot(f.x - x, f.y - y);
      if (d > r) continue;
      f.on = true;
      f.t = -d / 620 - 0.05;
      n++;
    }
    return n;
  }
  /** The front of the wave that wakes a region. */
  wave(x: number, y: number, r: number) {
    for (const f of this.all) if (!f.on && Math.hypot(f.x - x, f.y - y) < r) f.on = true;
  }
  frame(dt: number, t: number, lead: { x: number; y: number; vx: number }, cam: { x: number; y: number }, hw: number, hh: number) {
    for (const f of this.all) {
      if (f.on) f.t += dt;
      const seen = f.t > 0 && Math.abs(f.x - cam.x) < hw + 60 && Math.abs(f.y - cam.y) < hh + 70;
      f.c.visible = seen;
      if (!seen) continue;
      const grow = clamp(f.t / 0.5, 0, 1),
        open = clamp((f.t - 0.24) / 0.55, 0, 1);
      const up = 1 - (1 - grow) ** 3,
        o = open <= 0 ? 0 : 1 + 2.4 * (open - 1) ** 3 + 1.4 * (open - 1) ** 2;
      const near = Math.max(0, 1 - Math.hypot(f.x - lead.x, f.y - 10 - lead.y) / 62);
      f.push += (near * (Math.sign(f.x - lead.x) * 0.5 + lead.vx * 0.0011) - f.push) * Math.min(1, dt * 9);
      f.c.rotation = f.rot + Math.sin(t * 1.3 + f.ph + f.x * 0.01) * 0.07 + f.push;
      f.c.scale.set(f.k, Math.abs(f.k) * up);
      f.head.scale.set(0.5 * o, (0.5 * o) / Math.max(0.3, up));
      f.head.rotation = Math.sin(t * 1.7 + f.ph) * 0.12;
      f.glow.alpha = (0.34 + 0.12 * Math.sin(t * 2.1 + f.ph)) * o + Math.max(0, 1 - Math.abs(f.t - 0.5) * 2.4) * 0.8;
      f.glow.scale.set(0.95 + 0.1 * Math.sin(t * 2.1 + f.ph));
    }
  }
  get count() {
    return { all: this.all.length, open: this.all.filter((f) => f.on).length, pal: this.pal };
  }
}
