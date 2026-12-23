import { Application, Container, Geometry, Graphics, Mesh, Sprite, Texture, type UniformGroup } from 'pixi.js';
import { clamp, damp, hash2, lerp, Rng } from '../core/math';
import type { Biome, Level, Pt } from '../core/level';
import { BASH_R, R, type Actor, type Ev, type Sim } from '../core/sim';
import { Art, PAL, type Pal } from './art';
import { Fx, stamp } from './fx';
import { draftMesh, fieldTexture, flowMesh, groundMesh, light, liquidMesh, planeMesh, quad, rayMesh, raze, setQuad, stripMesh } from './shaders';
import { CatView } from './catView';
import { Creatures } from './creatures';
import { Drops } from './drops';
import { Flora } from './flora';
import { Guide } from './guide';

type Line = { p: Pt; n: Pt }[];
const FG: Record<Biome, { top: number[]; low: number[] }> = {
  pond: { top: [0, 1, 2], low: [4, 5] }, sluice: { top: [0, 2], low: [4, 5] }, canopy: { top: [0, 1], low: [4, 5] }, foundry: { top: [0, 1], low: [4, 5] }, spire: { top: [0, 1], low: [4, 5] },
};
/** How far below the walkable line of a painted edge its bare stones and roots begin. */
const BARE: Record<Biome, number> = { pond: 24, sluice: 28, canopy: 30, foundry: 40, spire: 46 };
const TONE: Record<Biome, number[]> = { pond: [0.72, 0.84, 0.86], sluice: [0.7, 0.86, 0.88], canopy: [0.92, 0.9, 0.78], foundry: [0.92, 0.84, 0.82], spire: [0.86, 0.82, 0.94] };

/**
 * Boundary of the merged ground, split into runs whose outward normal passes a test. Sharp corners are worn off in the
 * rock itself; with a longer reach the line follows the worn corner instead of breaking there.
 */
function contour(L: Level, test: (nx: number, ny: number) => boolean, step = 13, reach = 5): Line[] {
  const f = L.sdf;
  const out: Line[] = [];
  for (const { pts } of L.polys) {
    const dense: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.round(l / step));
      for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    const mark = dense.map(([x, y]) => {
      if (x < 2 || y < 2 || x > L.w - 2 || y > L.h - 2) return null;
      let d = f.at(x, y);
      if (Math.abs(d) > reach) return null;
      let nx = 0,
        ny = 0;
      for (let k = reach > 5 ? 4 : 1; k; k--) {
        nx = f.at(x + 7, y) - f.at(x - 7, y);
        ny = f.at(x, y + 7) - f.at(x, y - 7);
        const l = Math.hypot(nx, ny);
        if (l < 6) return null;
        nx /= l;
        ny /= l;
        x -= nx * d;
        y -= ny * d;
        d = f.at(x, y);
      }
      return test(nx, ny) ? { p: [x, y] as Pt, n: [nx, ny] as Pt } : null;
    });
    const n = mark.length;
    let s = mark.findIndex((m) => !m);
    if (s < 0) s = 0;
    let run: Line = [];
    for (let k = 0; k <= n; k++) {
      const m = mark[(s + k) % n];
      if (m && k < n) run.push(m);
      else {
        if (run.length > 2) out.push(run[0].p[0] <= run[run.length - 1].p[0] ? run : run.reverse());
        run = [];
      }
    }
  }
  return out;
}

/** A narrow tip wears its moss like a cap: the strip goes on down both sides of it instead of sitting there as a cut-off piece. */
function capped(L: Level, tops: Line[]): Line[] {
  const wide = contour(L, (_, ny) => ny < 0.25, 9, 26);
  return tops.map((run) => {
    const a = run[0].p,
      b = run[run.length - 1].p;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 74) return run;
    const m = run[run.length >> 1].p;
    const near = (q: Line[number]) => Math.hypot(q.p[0] - m[0], q.p[1] - m[1]);
    for (const w of wide) {
      let i = 0;
      w.forEach((q, k) => near(q) < near(w[i]) && (i = k));
      if (near(w[i]) > 14) continue;
      const cap = w.slice(Math.max(0, i - 8), i + 9);
      return cap.length > run.length ? cap : run;
    }
    return run;
  });
}

/** The frame may look this far past the left edge of a level: the way in stands there whole, and the cat never starts under a thumb. */
const PAST = 150;
/** The land goes on level beyond that edge. */
function onward(runs: Line[]): Line[] {
  return runs.map((run) => {
    const { p, n } = run[0];
    if (p[0] > 16 || Math.abs(n[1]) < 0.7) return run;
    const more: Line = [];
    for (let x = -PAST - 60; x < p[0] - 8; x += 20) more.push({ p: [x, p[1]], n: [0, Math.sign(n[1])] });
    return [...more, ...run];
  });
}

/** Darkness with a soft opening in the middle, where the light is. */
function night(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(256, 256, 0, 256, 256, 92);
  r.addColorStop(0, '#010a1300');
  r.addColorStop(0.35, '#010a1352');
  r.addColorStop(0.7, '#010a13c4');
  r.addColorStop(1, '#010a13ff');
  g.fillStyle = r;
  g.fillRect(0, 0, 512, 512);
  return Texture.from(c);
}

export interface Cam {
  x: number; y: number; z: number; w: number; h: number;
}

export class Stage {
  readonly root = new Container();
  private far = new Container();
  private midLayer = new Container();
  private shafts = new Container();
  readonly world = new Container();
  private back = new Container();
  private solid = new Container();
  private things = new Container();
  readonly life = new Container();
  private water = new Container();
  /** Rising water passes in front of everything, still water lies behind the ground. */
  private tide = new Container();
  private front = new Container();
  readonly over = new Container();
  readonly fx = new Fx();
  /** The light that leads. The place knows nothing about it, so it survives every change of scene. */
  readonly guide: Guide;
  readonly flora = new Flora();
  readonly drops = new Drops();
  /** Dusk over the place, below the light. Used when only the light should be seen. */
  private dusk = new Sprite();
  shade = 0;
  shadeTo = 0;
  /** How far the region has woken up: a wave of light that starts where its guardian fell. */
  private wake = { x: 0, y: 0, r: 0, on: false, k: 0 };
  cam: Cam = { x: 0, y: 0, z: 1, w: 1280, h: 720 };
  baseH = 720;
  L!: Level;
  pal: Pal = PAL.pond;
  cats: CatView[] = [];
  creatures: Creatures;
  private bg: Mesh<any, any> | null = null;
  private mids: { m: Mesh<any, any>; par: number; scale: number; off: number; ph: number; asp: number }[] = [];
  private liquids: { mesh: Mesh<any, any>; group: UniformGroup; y: number; x: number; w: number }[] = [];
  private flood: { mesh: Mesh<any, any>; group: UniformGroup } | null = null;
  private plats: { c: Container; s: Sprite; kind: string; fall: number }[] = [];
  private leafT: number[] = [];
  private beams: { mesh: Mesh<any, any>; group: UniformGroup; glow: Sprite; from: Container | null; mouth: Sprite | null; foot: boolean; len: number }[] = [];
  private bells: { s: Sprite; glow: Sprite; swing: number; v: number }[] = [];
  private doors: { s: Sprite; open: number; glow: Sprite }[] = [];
  private lanterns: { s: Sprite; glow: Sprite; ring: Sprite; pull: number }[] = [];
  private pickups: { c: Container; id: string; kind: string; y: number }[] = [];
  private shrines: { glow: Sprite; s: Sprite; near: number }[] = [];
  private lotus: { s: Sprite; sq: number; v: number }[] = [];
  /** The gates, and how far each is lit. A gate that leads onward stays dark until the wave of the waking forest reaches it. */
  private gates: { s: Sprite; glow: Sprite; x: number; y: number; dark: boolean; k: number }[] = [];
  private shaftBits: { s: Sprite; ph: number; a: number }[] = [];
  private fgBits: { s: Sprite; x: number; top: boolean; par: number }[] = [];
  private aim = new Graphics();
  private ripples = new Float32Array(16);
  private ripI = 0;
  /** Rings that bend the finished picture for a moment, where something heavy happened. */
  waves: { x: number; y: number; t: number; life: number; r: number; k: number; lit: number }[] = [];
  private t = 0;
  private lookX = 0;
  private camVY = 0;
  private anchorY = 0;
  private lift = 92;
  shakeK = 1;
  private shakeT = 0;
  private shakeA = 0;
  private kickX = 0;
  private kickY = 0;
  private zoom = 1;
  zoomPulse = 0;
  private motes = 0;
  /** Smooth value used by cinematics to pull the frame somewhere else. */
  focus: { x: number; y: number; k: number; h?: number } | null = null;
  hush = 0;

  constructor(readonly app: Application, readonly art: Art) {
    this.creatures = new Creatures(this);
    this.guide = new Guide(this);
    this.dusk.texture = night();
    this.dusk.anchor.set(0.5);
    this.dusk.alpha = 0;
    this.world.addChild(this.back, this.water, this.solid, this.flora.root, this.things, this.drops.root, this.life, this.dusk, this.guide.root, this.fx.mix, this.tide, this.fx.add, this.over);
    this.root.addChild(this.far, this.midLayer, this.shafts, this.world, this.front);
    app.stage.addChild(this.root);
  }

  clear() {
    for (const c of [this.far, this.midLayer, this.shafts, this.back, this.solid, this.things, this.life, this.water, this.tide, this.front, this.over]) for (const k of c.removeChildren()) raze(k);
    this.aim = new Graphics();
    this.flora.clear();
    this.drops.clear();
    this.guide.hide();
    this.shade = this.shadeTo = 0;
    this.wake = { x: 0, y: 0, r: 0, on: false, k: 0 };
    this.waves = [];
    light.uniforms.uWake.set([0, 0, 0, 0]);
    light.uniforms.uFar.set([0, 0, 0, 0]);
    this.mids = [];
    this.dawn = 0;
    this.liquids = [];
    this.flood = null;
    this.plats = [];
    this.beams = [];
    this.bells = [];
    this.doors = [];
    this.lanterns = [];
    this.pickups = [];
    this.shrines = [];
    this.lotus = [];
    this.gates = [];
    this.shaftBits = [];
    this.fgBits = [];
    this.cats = [];
    this.fx.clear();
    this.creatures.clear();
  }

  load(sim: Sim) {
    this.clear();
    const L = (this.L = sim.L),
      b = L.biome,
      art = this.art;
    const pal = (this.pal = PAL[b]);
    light.uniforms.uC0.set([0.62, 0.95, 1]);
    // -- sky and the forest behind
    this.bg = planeMesh(art.t('bg_' + b), [...pal.haze, 0.12], 1, [1, 1]);
    this.far.addChild(this.bg);
    const deepMid = b === 'canopy' ? 0.42 : 0.5;
    if (art.has('mid_' + b)) {
      const m1 = planeMesh(art.t('mid_' + b), [...pal.haze, deepMid], 0.9, [0.8, 1.25]);
      const m2 = planeMesh(art.t('mid_' + b), [...pal.deep.map((v, i) => v * 0.6 + pal.haze[i] * 0.2), 0.62], 0.6, [0.9, 1.2]);
      const mt = art.t('mid_' + b);
      const asp = mt.width / mt.height;
      this.midLayer.addChild(m1, m2);
      this.mids.push({ m: m1, par: 0.24, scale: 1.12, off: 0, ph: 0.2, asp }, { m: m2, par: 0.46, scale: 1.62, off: 640, ph: 0.55, asp });
    }
    // -- light shafts
    const rng = new Rng(L.w * 7 + 3);
    for (let i = 0; i < 9; i++) {
      const s = new Sprite(stamp('shaft'));
      s.anchor.set(0.5, 0);
      s.blendMode = 'add';
      s.tint = pal.glow;
      s.scale.set(rng.range(1.2, 3.4), rng.range(4.4, 6.4));
      s.rotation = rng.range(0.2, 0.38);
      this.shafts.addChild(s);
      this.shaftBits.push({ s, ph: rng.range(0, 6.3), a: rng.range(0.1, 0.24) * (b === 'foundry' ? 0.5 : 1) });
    }
    // -- ground
    const field = fieldTexture(L);
    this.solid.addChild(groundMesh(L, art.t('tex_' + b), pal, field));
    const tops = contour(L, (_, ny) => ny < -0.42);
    const e = art.edge(b);
    if (e && art.has('edge_' + b)) {
      const k = b === 'foundry' || b === 'spire' ? 0.42 : 0.5;
      const roof = this.eaves(onward(contour(L, (_, ny) => ny > 0.5)), e, k, BARE[b]);
      if (roof) this.solid.addChild(stripMesh(roof, art.t('edge_' + b), TONE[b].map((v) => v * 0.46)));
      const g = this.ribbon(onward(capped(L, tops)), e, k);
      if (g) this.solid.addChild(stripMesh(g, art.t('edge_' + b), TONE[b]));
    }
    this.dress(tops, contour(L, (_, ny) => ny > 0.72), rng);
    // -- mechanisms
    this.build(sim);
    // -- liquids
    for (const d of L.drafts) this.water.addChild(draftMesh(pal.rim.map((v, i) => v * 0.5 + pal.liquid[0][i] * 0.6), d.x, d.y, d.w, d.h));
    for (const w of L.water) {
      const l = liquidMesh(pal, L, field);
      this.water.addChild(l.mesh);
      this.liquids.push({ ...l, y: w.y, x: w.x, w: w.w });
    }
    if (L.rise || L.boss?.kind === 'leviathan') {
      const l = liquidMesh(PAL.sluice, L, field);
      l.mesh.visible = false;
      this.tide.addChild(l.mesh);
      this.flood = l;
    }
    // -- pieces that pass close to the eye
    const sheet = 'fg_' + b;
    if (art.count(sheet) >= 6 && L.id !== 'final')
      for (let x = 500, i = 0; x < L.w * 1.3; x += rng.range(720, 1500), i++) {
        const top = i % 2 === 0;
        const s = new Sprite(art.soft(sheet, rng.pick(top ? FG[b].top : FG[b].low), top, pal.haze.map((v, i) => v * 0.36 + pal.deep[i] * 0.45)));
        s.anchor.set(0.5, top ? 0 : 1);
        const k = rng.range(0.7, 1.05);
        s.scale.set(k * (rng.chance(0.5) ? 1 : -1), k);
        s.alpha = 0.76;
        this.front.addChild(s);
        this.fgBits.push({ s, x, top, par: rng.range(1.22, 1.36) });
      }
    this.creatures.load(sim);
    this.tops = tops;
    this.over.addChild(this.aim);
    for (const a of sim.actors) this.addCat(a);
    const a = sim.actors[0];
    if (a) this.snap(a);
  }

  private tops: Line[] = [];
  /** Flowers wait where the light has not been yet. Cells it already passed stand open from the start. */
  grow(known: Set<number>, awake: boolean) {
    this.flora.clear();
    this.flora.load(this.L, this.tops, this.pal, known, awake);
    if (awake) this.wake = { x: 0, y: 0, r: 1e5, on: true, k: 1 };
  }
  /** The guardian is gone and the region opens around the place where it fell. */
  awaken(x: number, y: number) {
    this.wake = { x, y, r: 0, on: true, k: 1 };
  }
  /** True where the forest is awake already. */
  awake(x: number, y: number) {
    const w = this.wake;
    return w.on && Math.hypot(x - w.x, y - w.y) < w.r;
  }
  get waking() {
    return this.wake.on && this.wake.r < 9e4;
  }

  /** The same place with everything that lives in it back where it started. */
  renew(sim: Sim) {
    this.creatures.clear();
    for (const k of this.life.removeChildren()) raze(k);
    for (const k of this.over.removeChildren()) {
      if (k === this.aim) this.over.addChild(k);
      else raze(k);
    }
    this.cats = [];
    this.creatures.load(sim);
    this.over.addChild(this.aim);
    for (const a of sim.actors) this.addCat(a);
  }
  addCat(a: Actor, spirit = false) {
    const v = new CatView(spirit, this);
    this.life.addChild(v.root);
    this.cats.push(v);
    v.rig.update(a, 0.016);
    return v;
  }

  /** Give one of the bodies the golden look of the player's own light. */
  spirit(i: number) {
    const old = this.cats[i],
      v = new CatView(true, this);
    this.life.removeChild(old.root);
    raze(old.root);
    this.life.addChild(v.root);
    this.cats[i] = v;
  }

  private ribbon(runs: Line[], e: { w: number; h: number; line: number }, k: number) {
    const pos: number[] = [],
      uv: number[] = [],
      fade: number[] = [],
      idx: number[] = [];
    let seed = 0;
    for (const run of runs) {
      let s = hash2(run[0].p[0], ++seed) * e.w * k;
      let len = 0;
      for (let i = 1; i < run.length; i++) len += Math.hypot(run[i].p[0] - run[i - 1].p[0], run[i].p[1] - run[i - 1].p[1]);
      let at = 0;
      const taper = Math.min(24, len * 0.3);
      // Around a tip the roots of both sides would meet inside the rock.
      const [p0, p1] = [run[0].n, run[run.length - 1].n];
      const root = p0[0] * p1[0] + p0[1] * p1[1] < 0.3 && len < 220 ? 0.52 : 1;
      for (let i = 0; i < run.length; i++) {
        const { p, n } = run[i];
        if (i) {
          const d = Math.hypot(p[0] - run[i - 1].p[0], p[1] - run[i - 1].p[1]);
          s += d;
          at += d;
        }
        const f = clamp(Math.min(at, len - at) / taper, 0, 1);
        const m: Pt = [n[0] * 0.7, n[1] * 0.7 - 0.3];
        const l = Math.hypot(m[0], m[1]);
        m[0] /= l;
        m[1] /= l;
        const u = s / (e.w * k);
        const up = e.line * k * (0.55 + 0.45 * f),
          dn = (e.h - e.line) * k * (0.35 + 0.65 * f) * root;
        const base = pos.length / 2;
        pos.push(p[0] + m[0] * up, p[1] + m[1] * up, p[0], p[1], p[0] - m[0] * dn, p[1] - m[1] * dn);
        uv.push(u, 0.001, u, e.line / e.h, u, 0.999);
        fade.push(f < 1 ? f : 2, f, f);
        if (i) idx.push(base - 3, base, base - 2, base - 2, base, base + 1, base - 2, base + 1, base - 1, base - 1, base + 1, base + 2);
      }
    }
    if (!idx.length) return null;
    return new Geometry({
      attributes: { aPosition: { buffer: new Float32Array(pos), format: 'float32x2' }, aUV: { buffer: new Float32Array(uv), format: 'float32x2' }, aFade: { buffer: new Float32Array(fade), format: 'float32' } },
      indexBuffer: new Uint32Array(idx),
    });
  }

  /** Stones show under a roof and roots hang out of it, darker than any ledge, so nobody takes them for ground. */
  private eaves(runs: Line[], e: { w: number; h: number; line: number }, k: number, skip: number) {
    const pos: number[] = [],
      uv: number[] = [],
      fade: number[] = [],
      idx: number[] = [];
    const IN = 15,
      MID = 5;
    const v0 = (e.line + skip) / e.h,
      hang = (e.h - e.line - skip) * k * 1.12;
    for (const run of runs) {
      let len = 0;
      for (let i = 1; i < run.length; i++) len += Math.hypot(run[i].p[0] - run[i - 1].p[0], run[i].p[1] - run[i - 1].p[1]);
      if (len < 34) continue;
      let s = hash2(run[0].p[0], run[0].p[1]) * e.w * k,
        at = 0;
      const taper = Math.min(46, len * 0.42);
      for (let i = 0; i < run.length; i++) {
        const { p, n } = run[i];
        if (i) {
          const d = Math.hypot(p[0] - run[i - 1].p[0], p[1] - run[i - 1].p[1]);
          s += d;
          at += d;
        }
        const f = clamp(Math.min(at, len - at) / taper, 0, 1),
          full = f * (2 - f);
        // Roots know which way is down, whatever the slope of the rock.
        const m: Pt = [n[0] * 0.45, n[1] * 0.45 + 0.55];
        const l = Math.hypot(m[0], m[1]);
        m[0] /= l;
        m[1] /= l;
        const out = hang * (0.3 + 0.7 * full);
        const u = s / (e.w * k);
        const base = pos.length / 2;
        pos.push(p[0] - m[0] * IN, p[1] - m[1] * IN, p[0] - m[0] * MID, p[1] - m[1] * MID, p[0] + m[0] * out, p[1] + m[1] * out);
        uv.push(u, v0, u, v0 + ((0.999 - v0) * (IN - MID)) / (IN + hang), u, 0.999);
        fade.push(0, full, full < 1 ? full : 1.6);
        if (i) idx.push(base - 3, base, base - 2, base - 2, base, base + 1, base - 2, base + 1, base - 1, base - 1, base + 1, base + 2);
      }
    }
    if (!idx.length) return null;
    return new Geometry({
      attributes: { aPosition: { buffer: new Float32Array(pos), format: 'float32x2' }, aUV: { buffer: new Float32Array(uv), format: 'float32x2' }, aFade: { buffer: new Float32Array(fade), format: 'float32' } },
      indexBuffer: new Uint32Array(idx),
    });
  }

  /** Plants and ruins grow where the ground lets them, never on top of something the player must read. */
  private dress(tops: Line[], under: Line[], rng: Rng) {
    const { art, L } = this;
    const deco = 'deco_' + L.biome;
    const n = art.count(deco);
    const busy = (x: number, y: number, r: number) =>
      L.shrines.some((q) => Math.hypot(q.x - x, q.y - y) < r + 60) || L.doors.some((q) => Math.abs(q.x - x) < r && y > q.y - 60 && y < q.y + q.h + 60) || L.bells.some((q) => Math.hypot(q.x - x, q.y - y) < r) ||
      L.hazards.some((q) => x > q.x - 60 && x < q.x + q.w + 60 && Math.abs(q.y - y) < 80) || L.pickups.some((q) => q.kind === 'ability' && Math.hypot(q.x - x, q.y - y) < r) || L.portals.some((q) => Math.abs(q.x + q.w / 2 - x) < r + 40 && Math.abs(q.y + q.h - y) < 200);
    let last = -1;
    if (n)
      for (const run of tops) {
        let next = rng.range(30, 190),
          at = 0;
        for (let i = 1; i < run.length; i++) {
          at += Math.hypot(run[i].p[0] - run[i - 1].p[0], run[i].p[1] - run[i - 1].p[1]);
          if (at < next) continue;
          next += rng.range(120, 380);
          const { p, n: nn } = run[i];
          if (nn[1] > -0.86 || busy(p[0], p[1], 110)) continue;
          let k = rng.int(n);
          if (k === last) k = (k + 1) % n;
          last = k;
          const s = new Sprite(art.piece(deco, k));
          s.anchor.set(0.5, 1);
          const z = rng.range(0.5, 1.06);
          s.scale.set(z * (rng.chance(0.5) ? 1 : -1), z);
          s.position.set(p[0], p[1] + 9);
          s.rotation = Math.atan2(nn[0], -nn[1]) * 0.6;
          const v = Math.round(lerp(150, 226, rng.next()));
          s.tint = (v << 16) | (Math.min(255, v + 10) << 8) | Math.min(255, v + 16);
          this.back.addChild(s);
        }
      }
    const sheet = 'fg_' + L.biome;
    if (art.count(sheet) >= 6)
      for (const run of under) {
        let next = rng.range(40, 260),
          at = 0;
        for (let i = 1; i < run.length; i++) {
          at += Math.hypot(run[i].p[0] - run[i - 1].p[0], run[i].p[1] - run[i - 1].p[1]);
          if (at < next) continue;
          next += rng.range(230, 520);
          const { p } = run[i];
          if (L.doors.some((q) => Math.abs(q.x + q.w / 2 - p[0]) < 110)) continue;
          const s = new Sprite(art.piece(sheet, rng.pick(FG[L.biome].top)));
          s.anchor.set(0.5, 0.06);
          const z = rng.range(0.32, 0.55);
          s.scale.set(z * (rng.chance(0.5) ? 1 : -1), z);
          s.position.set(p[0], p[1] - 6);
          this.back.addChild(s);
        }
      }
  }

  private glowAt(parent: Container, x: number, y: number, size: number, tint: number, a = 0.6) {
    const g = new Sprite(stamp('glow'));
    g.anchor.set(0.5);
    g.blendMode = 'add';
    g.tint = tint;
    g.position.set(x, y);
    g.scale.set(size / 64);
    g.alpha = a;
    parent.addChild(g);
    return g;
  }
  private put(tex: Texture, w: number, ax = 0.5, ay = 0.5) {
    const s = new Sprite(tex);
    s.anchor.set(ax, ay);
    s.scale.set(w / Math.max(1, tex.width));
    return s;
  }

  private build(sim: Sim) {
    const { L, art, things, pal } = this;
    for (const p of L.portals) {
      const s = this.put(art.piece('props_b', 3), 1, 0.5, 1);
      const h = Math.min(330, p.h + 30);
      s.scale.set(h / Math.max(1, s.texture.height));
      s.position.set(p.x + p.w / 2, p.y + p.h + 8);
      const glow = this.glowAt(things, s.x, s.y - h * 0.46, h * 0.62, pal.glow, 0.6);
      things.addChild(s);
      this.gates.push({ s, glow, x: p.x + p.w / 2, y: p.y + p.h / 2, dark: p.at === 'start' && !!L.boss, k: -1 });
    }
    for (const d of L.doors) {
      const s = this.put(art.piece('props_b', d.rule === 'crack' ? 1 : d.rule === 'boss' ? 2 : 0), 1);
      s.width = d.w * 1.9;
      s.height = d.h * 1.12;
      s.position.set(d.x + d.w / 2, d.y + d.h / 2);
      const glow = this.glowAt(things, s.x, s.y, d.h * 0.55, d.rule === 'crack' ? 0xffd9a0 : pal.glow, 0);
      things.addChild(s);
      this.doors.push({ s, open: 0, glow });
    }
    for (const q of L.shrines) {
      const glow = this.glowAt(things, q.x, q.y - 74, 150, pal.glow, 0.5);
      const s = this.put(art.piece('props_a', 7), 104, 0.5, 1);
      s.position.set(q.x, q.y + 6);
      things.addChild(s);
      this.shrines.push({ glow, s, near: 0 });
    }
    L.plats.forEach((p) => {
      const c = new Container();
      let s: Sprite;
      if (p.kind === 'branch') {
        s = this.put(art.t('branch'), p.w * 1.16, 0.5, 0.17);
        s.scale.y = Math.min(0.42, s.scale.y * 1.3);
      } else if (p.kind === 'leaf') s = this.put(art.piece('props_a', 4), p.w * 1.3, 0.5, 0.22);
      else {
        s = this.put(art.piece('props_a', 6), p.w * 1.16, 0.5, 0.13);
        this.glowAt(c, 0, 26, 74, pal.glow, 0.36);
      }
      c.addChild(s);
      things.addChild(c);
      this.plats.push({ c, s, kind: p.kind, fall: 0 });
      this.leafT.push(0);
    });
    for (const l of L.lotus) {
      this.glowAt(things, l.x, l.y - 6, 110, 0x9ffbf0, 0.5);
      const s = this.put(art.piece('props_a', 2), 128, 0.5, 0.62);
      s.position.set(l.x, l.y + 12);
      things.addChild(s);
      this.lotus.push({ s, sq: 0, v: 0 });
    }
    for (const h of L.hazards) {
      const t = art.piece('props_a', 5);
      const across = h.dir === 'left' || h.dir === 'right' ? h.h : h.w;
      const n = Math.max(1, Math.round(across / 62));
      const c = new Container();
      for (let i = 0; i < n; i++) {
        const s = this.put(t, (across / n) * 1.5, 0.5, 1);
        s.x = (i + 0.5) * (across / n) - across / 2;
        s.y = 5;
        if (i % 2) s.scale.x *= -1;
        c.addChild(s);
      }
      if (h.dir === 'left') {
        c.rotation = -Math.PI / 2;
        c.position.set(h.x + h.w, h.y + h.h / 2);
      } else if (h.dir === 'right') {
        c.rotation = Math.PI / 2;
        c.position.set(h.x, h.y + h.h / 2);
      } else if (h.dir === 'down') {
        c.rotation = Math.PI;
        c.position.set(h.x + h.w / 2, h.y);
      } else c.position.set(h.x + h.w / 2, h.y + h.h);
      things.addChild(c);
    }
    for (const [x, y] of L.lanterns) {
      const glow = this.glowAt(things, x, y, 120, 0xffd27a, 0.75);
      const s = this.put(art.piece('props_a', 1), 62);
      s.position.set(x, y);
      const ring = this.put(stamp('ring'), 10);
      ring.position.set(x, y);
      ring.tint = 0xffe2a0;
      ring.blendMode = 'add';
      ring.alpha = 0;
      things.addChild(s, ring);
      this.lanterns.push({ s, glow, ring, pull: 0 });
    }
    for (const b of L.bells) {
      const glow = this.glowAt(things, b.x, b.y, 96, 0xffe3a0, 0.25);
      const s = this.put(art.piece('props_a', 0), 66, 0.5, 0.08);
      s.position.set(b.x, b.y - 34);
      things.addChild(s);
      this.bells.push({ s, glow, swing: 0, v: 0 });
    }
    for (const p of L.pickups) {
      if (sim.got.includes(p.id)) continue;
      const c = new Container();
      c.position.set(p.x, p.y);
      this.glowAt(c, 0, 0, p.kind === 'ability' ? 170 : 92, p.kind === 'dew' ? 0x8dffb0 : p.kind === 'seed' ? 0xffffff : 0xffdf90, 0.8);
      c.addChild(p.kind === 'ability' ? this.put(art.t('relic'), 92) : p.kind === 'seed' ? this.put(art.piece('props_a', 3), 40) : this.put(art.t('dew'), 38));
      things.addChild(c);
      this.pickups.push({ c, id: p.id, kind: p.kind, y: p.y });
    }
    for (const b of L.beams) {
      const metal = L.biome === 'foundry',
        air = L.sdf.at(b.x, b.y - 24) > 20;
      // Where the ground really is, not where the danger ends: that lies a little way inside the rock.
      let deep = 40;
      while (b.vertical && deep < b.len + 24 && L.sdf.at(b.x, b.y + deep) > 1) deep += 2;
      const foot = !b.vertical || deep < b.len + 24,
        len = foot && b.vertical ? deep + 1 : b.len;
      const glow = this.glowAt(things, b.vertical ? b.x : b.x + b.len / 2, b.vertical ? b.y + len - 6 : b.y, metal ? 104 : 120, metal ? 0xff8a3c : pal.glow, 0);
      const { mesh, group } = metal && b.vertical ? flowMesh([1, 0.47, 0.13], len, foot) : rayMesh(metal ? [1, 0.45, 0.12] : [0.86, 0.66, 1], 86, len, b.vertical, b.vertical ? 0 : 14, b.vertical ? 14 : 8);
      mesh.position.set(b.x, b.y);
      // Nothing falls out of thin air: metal pours from a bell on its chain, light comes out of a crystal.
      let from: Container | null = null,
        mouth: Sprite | null = null;
      if (b.vertical && air) {
        from = new Container();
        from.position.set(b.x, b.y);
        if (metal) {
          let up = 70;
          while (up < b.y + 320 && L.sdf.at(b.x, b.y - up) > 0) up += 10;
          const links = stripMesh(quad(-4.6, -up, 4.6, -80, [0, 0, 1, (up - 80) / 13.8]), art.t('chain'), [0.8, 0.78, 0.8]);
          from.addChild(links);
          const s = this.put(art.t('spout_foundry'), 84, 0.5, 0.83);
          s.tint = 0xc9c3c6;
          from.addChild(s);
          mouth = this.glowAt(from, 0, -2, 62, 0xff8a3c, 0);
        } else {
          const s = this.put(art.piece('deco_spire', 3), 104, 0.5, 0.62);
          mouth = this.glowAt(from, 0, 0, 84, 0xd9b4ff, 0);
          from.addChild(s);
        }
        things.addChild(from);
      }
      things.addChild(mesh);
      this.beams.push({ mesh, group, glow, from, mouth, foot, len });
    }
  }

  // ------------------------------------------------------------------ camera
  resize(w: number, h: number) {
    this.cam.w = w;
    this.cam.h = h;
  }
  get viewH() {
    return this.cam.h / this.cam.z;
  }
  get viewW() {
    return this.cam.w / this.cam.z;
  }
  snap(a: { x: number; y: number }) {
    this.zoom = 1;
    this.lookX = 0;
    this.anchorY = a.y;
    this.cam.z = this.cam.h / this.baseH;
    this.cam.x = a.x;
    this.cam.y = a.y - 60;
    this.clampCam();
  }
  private clampCam() {
    const hw = this.viewW / 2,
      hh = this.viewH / 2;
    this.cam.x = this.L.w < hw * 2 ? this.L.w / 2 : clamp(this.cam.x, hw - PAST, this.L.w - hw);
    this.cam.y = clamp(this.cam.y, -260 + hh, Math.max(-260 + hh, this.L.h - hh));
  }
  shake(a: number, t = 0.25) {
    if (a >= this.shakeA * (this.shakeT > 0 ? 1 : 0)) {
      this.shakeA = a;
      this.shakeT = Math.max(this.shakeT, t);
    }
  }
  /** A blow runs through the air. k is the push in shares of the frame height, r the reach in world units, lit the colour of its edge. */
  bendAt(x: number, y: number, r = 420, k = 0.012, life = 0.5, lit = 0, wait = 0) {
    const push = k * Math.min(1, this.shakeK);
    if (push <= 0 && !lit) return;
    this.waves.unshift({ x, y, t: -wait, life, r, k: push, lit });
    this.waves.length = Math.min(3, this.waves.length);
  }
  kick(x: number, y: number) {
    this.kickX += x;
    this.kickY += y;
  }
  follow(sim: Sim, x: number, y: number, dt: number) {
    const a = sim.actors[0];
    const { cam } = this;
    const aspect = cam.w / cam.h;
    let wantH = this.baseH,
      tx = x,
      ty = y - 92;
    this.lookX = damp(this.lookX, a.dead ? 0 : clamp(a.face * 62 + a.vx * 0.24, -170, 170), 2.1, dt);
    tx += this.lookX;
    // Rooms breathe: the camera only climbs or sinks once the cat has really changed height.
    if (a.ground || a.wall !== 0 || a.draft || Math.abs(y - this.anchorY) > 120) this.anchorY = damp(this.anchorY, a.ground ? y : y - Math.sign(y - this.anchorY) * 60 * (a.wall || a.draft ? 0 : 1), a.ground ? 5.5 : 7, dt);
    // Over broad ground there is nothing to see below, so the frame gives that room to the sky instead.
    const deep = a.ground && [-240, 0, 240].every((d) => sim.L.sdf.at(a.x + d, y + 250) < -40);
    if (a.ground) this.lift = damp(this.lift, deep ? 158 : 92, 1.5, dt);
    ty = this.anchorY - this.lift + clamp(a.vy * 0.05, 0, 60);
    const boss = sim.boss && sim.bossOn && sim.boss.hp > 0 ? sim.L.boss! : null;
    if (boss) {
      const cx = (boss.x0 + boss.x1) / 2;
      wantH = clamp((boss.x1 - boss.x0 + 90) / aspect, this.baseH, this.baseH * 1.3);
      tx = lerp(cx, tx, clamp((boss.x1 - boss.x0 + 160 - wantH * aspect) / 700, 0.12, 0.75));
      ty = boss.floor - wantH * 0.37;
      ty = Math.min(ty, this.anchorY + wantH * 0.1);
    }
    if (this.focus) {
      tx = lerp(tx, this.focus.x, this.focus.k);
      ty = lerp(ty, this.focus.y, this.focus.k);
      if (this.focus.h) wantH = lerp(wantH, this.focus.h, this.focus.k);
    }
    this.zoomPulse = damp(this.zoomPulse, 0, 7, dt);
    this.zoom = damp(this.zoom, wantH / this.baseH, 2.6, dt);
    cam.z = (cam.h / (this.baseH * this.zoom)) * (1 + this.zoomPulse);
    cam.x = damp(cam.x, tx, 6.5, dt);
    cam.y = damp(cam.y, ty, 6, dt);
    this.clampCam();
    void this.camVY;
  }

  /** Puts the frame somewhere at once. */
  look(x: number, y: number) {
    this.snap({ x, y: y + 60 });
  }
  /** Lets the frame ride along with something other than the cat. */
  carry(x: number, y: number, dt: number, rate = 9) {
    this.zoom = damp(this.zoom, 1, 2.6, dt);
    this.zoomPulse = damp(this.zoomPulse, 0, 7, dt);
    this.cam.z = this.cam.h / (this.baseH * this.zoom);
    this.cam.x = damp(this.cam.x, x, rate, dt);
    this.cam.y = damp(this.cam.y, y - this.lift, rate, dt);
    this.anchorY = y;
    this.lookX = 0;
    this.clampCam();
  }

  screen(x: number, y: number): [number, number] {
    return [(x - this.cam.x) * this.cam.z + this.cam.w / 2, (y - this.cam.y) * this.cam.z + this.cam.h / 2];
  }

  /** How low on the screen the cats stand, or will stand once they have landed, from 0 at the top to 1. */
  lowness(sim: Sim) {
    let low = 0;
    for (const a of sim.actors) {
      let y = a.y;
      for (let i = 0; i < 12 && y < a.y + 420; i++) {
        const d = sim.L.sdf.at(a.x, y);
        if (d < 24) break;
        y += Math.max(8, d - 17);
      }
      low = Math.max(low, this.screen(0, y < a.y + 420 ? y : a.y)[1] / this.cam.h);
    }
    return low;
  }
  /** A splash of the given height in pixels. */
  ripple(x: number, v: number) {
    this.ripples.set([x, 0, 0.001, v], this.ripI * 4);
    this.ripI = (this.ripI + 1) % 4;
  }

  // ------------------------------------------------------------------ frame
  /** dt is real time, k is the blend between the last two simulation steps. */
  frame(sim: Sim, dt: number, slow: number, posed: { x: number; y: number }[]) {
    // Between two scenes the old one may still ask to be drawn. The set on stage is no longer its own.
    if (sim.L !== this.L) return;
    this.t += dt;
    const g = dt * slow;
    const t = this.t;
    const lead = posed[0] ?? sim.actors[0];
    const { cam, L, pal } = this;
    light.uniforms.uTime = t;
    if (lead) {
      const a0 = sim.actors[0];
      light.uniforms.uL0.set([lead.x, lead.y - 8, a0.dashT > 0 ? 360 : 290, a0.dead ? 0 : (1 - this.hush * 0.5) * (1 - this.shade)]);
      const p = light.uniforms.uPush as Float32Array;
      p.set([lead.x, lead.y + 8, a0.vx, 74]);
    }
    // shake and kicks are layered on top of the followed position
    this.shakeT = Math.max(0, this.shakeT - dt);
    const sh = this.shakeT > 0 ? this.shakeA * this.shakeK * Math.min(1, this.shakeT * 6) : 0;
    for (const w of this.waves) w.t += dt;
    if (this.waves.length) this.waves = this.waves.filter((w) => w.t < w.life);
    this.kickX = damp(this.kickX, 0, 15, dt);
    this.kickY = damp(this.kickY, 0, 15, dt);
    const ox = Math.sin(t * 91) * sh + this.kickX,
      oy = Math.cos(t * 77) * sh + this.kickY;
    const hw = this.viewW / 2,
      hh = this.viewH / 2;
    const cx = cam.x + ox,
      cy = cam.y + oy;
    this.root.scale.set(cam.z);
    this.root.position.set(cam.w / 2, cam.h / 2);
    this.world.position.set(-cx, -cy);
    this.layers(cx, cy, hw, hh, t);
    this.mechanisms(sim, g, t, lead);
    this.creatures.frame(sim, g, dt);
    this.stir(dt, t, cx, cy, hw, hh, lead, sim.actors[0]?.vx ?? 0, sim.bossOn || (!!lead && sim.enemies.some((e) => e.hp > 0 && Math.hypot(e.x - lead.x, e.y - lead.y) < 250)));
    const gl = this.guide.root.visible ? this.guide : null;
    if (lead) {
      this.guide.beside.x = lead.x;
      this.guide.beside.y = lead.y - 14;
    }
    const big = sim.boss && sim.boss.hp > 0 && this.creatures.shown > 0.5 ? sim.boss : null;
    sim.actors.forEach((a, i) => {
      // The warm light on its fur comes from its companion: the drop of light, or in the last hall the golden self beside it.
      const lamp = gl ?? (i && this.cats[0]?.spirit && !sim.actors[0].dead ? (posed[0] ?? null) : null);
      const p = posed[i] ?? a,
        v = this.cats[i];
      if (!v) return;
      v.before = big ? clamp(1.75 - Math.hypot((p.x - big.x) / (big.rx * 1.3), (p.y - big.y) / (big.ry * 1.3)), 0, 1) : 0;
      v.frame(a, p, g, dt, lamp);
    });
    this.liquid(sim, cx, cy, hw, hh, dt);
    this.air(dt, cx, cy, hw, hh);
    this.fx.step(g);
    // aiming the resonance
    this.aim.clear();
    const a = sim.actors[0];
    if (a && a.bashT >= 0) {
      const [bx, by] = this.bashAt(sim, a);
      const x1 = bx + a.bashX * 150,
        y1 = by + a.bashY * 150;
      const n = 9;
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        const r = 5.6 - u * 3.2;
        this.aim.circle(lerp(bx + a.bashX * 34, x1, u), lerp(by + a.bashY * 34, y1, u), r).fill({ color: 0xfff3c4, alpha: 0.95 - u * 0.25 });
      }
      const pa = Math.atan2(a.bashY, a.bashX);
      this.aim.moveTo(x1 + Math.cos(pa) * 22, y1 + Math.sin(pa) * 22).lineTo(x1 + Math.cos(pa + 2.4) * 15, y1 + Math.sin(pa + 2.4) * 15).lineTo(x1 + Math.cos(pa - 2.4) * 15, y1 + Math.sin(pa - 2.4) * 15).closePath().fill({ color: 0xfff8dc });
      this.aim.circle(bx, by, 40 + Math.sin(t * 18) * 2).stroke({ color: 0xffe8a6, width: 2.5, alpha: 0.9 });
      const left = 1 - a.bashT / 1.1;
      this.aim.arc(bx, by, 49, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left).stroke({ color: 0xffffff, width: 3, alpha: 0.85 });
    }
  }
  /** Everything that answers to the light: flowers, drops, and the wave that wakes a region. */
  private stir(dt: number, t: number, cx: number, cy: number, hw: number, hh: number, lead: { x: number; y: number }, vx: number, fight: boolean) {
    const w = this.wake;
    if (w.on && w.r < 9e4) {
      w.r += dt * (210 + w.r * 0.8);
      this.flora.wave(w.x, w.y, w.r);
      if (Math.random() < dt * 50) {
        const a = Math.random() * Math.PI * 2;
        const x = w.x + Math.cos(a) * w.r,
          y = w.y + Math.sin(a) * w.r;
        if (Math.abs(x - cx) < hw && Math.abs(y - cy) < hh) this.fx.put('petal', x, y, { vx: Math.cos(a) * 120, vy: Math.sin(a) * 120 - 40, drag: 1.4, vr: 3, life: 1.6, s0: 0.6, s1: 0.1, tint: this.pal.spark });
      }
      if (w.r > Math.max(this.L.w, this.L.h) * 1.2) w.r = 1e5;
    }
    light.uniforms.uWake.set([w.x, w.y, w.r, w.on ? w.k : 0]);
    light.uniforms.uFar.set([w.x - cx, w.y - cy, w.r, w.on ? w.k : 0]);
    this.dawn = damp(this.dawn, w.on ? 1 : 0, w.r > 9e4 && this.dawn < 0.01 ? 60 : 0.8, dt);
    this.flora.frame(dt, t, { x: lead?.x ?? 0, y: lead?.y ?? 0, vx }, { x: cx, y: cy }, hw, hh);
    this.drops.frame(dt, t, { x: cx, y: cy }, hw, hh, fight);
    this.shade = damp(this.shade, this.shadeTo, 1.7, dt);
    const d = this.dusk;
    d.visible = this.shade > 0.004;
    if (!d.visible) return;
    d.alpha = this.shade;
    d.position.set(clamp(this.guide.x, cx - hw, cx + hw), clamp(this.guide.y, cy - hh, cy + hh));
    d.width = d.height = Math.max(hw, hh) * 4.4;
  }
  private dawn = 0;
  bashAt(sim: Sim, a: Actor): [number, number] {
    if (a.bashK === 0) return sim.L.lanterns[a.bashI] as [number, number];
    const o = a.bashK === 1 ? sim.shots[a.bashI] : sim.enemies[a.bashI];
    return o ? [o.x, o.y] : [a.x, a.y];
  }

  private layers(cx: number, cy: number, hw: number, hh: number, t: number) {
    const { L } = this;
    const vy = clamp((cy + 260 - hh) / Math.max(1, L.h + 260 - hh * 2), 0, 1);
    if (this.bg) {
      const h = hh * 2 * 1.16,
        w = h * (16 / 9);
      const y0 = -hh - (h - hh * 2) * vy;
      const u0 = (cx * 0.07) / w - hw / w + 0.5;
      setQuad(this.bg.geometry, -hw - 4, y0, hw + 4, y0 + h, [u0, 0, u0 + (hw * 2 + 8) / w, 1]);
    }
    for (const q of this.mids) {
      const h = hh * 2 * q.scale + 60,
        w = h * q.asp;
      const y0 = -hh - (h - hh * 2) * lerp(vy, q.ph, 0.45);
      const u0 = (cx * q.par + q.off) / w - hw / w;
      setQuad(q.m.geometry, -hw - 4, y0, hw + 4, y0 + h, [u0, 0, u0 + (hw * 2 + 8) / w, 1]);
    }
    const span = hw * 2 + 700;
    this.shaftBits.forEach((b, i) => {
      const x = (((i * 311 - cx * 0.36) % span) + span) % span;
      b.s.position.set(x - hw - 250, -hh - 120);
      b.s.alpha = b.a * (0.55 + 0.45 * Math.sin(t * 0.42 + b.ph)) * (1 + this.dawn * 0.8);
    });
    for (const f of this.fgBits) {
      const x = (f.x - cx) * f.par;
      f.s.visible = Math.abs(x) < hw + 420;
      const drift = clamp((cy - this.anchorY + 46) * 0.4, -60, 60);
      f.s.position.set(x, f.top ? -hh - 90 - drift : hh + 110 - drift);
    }
  }

  private mechanisms(sim: Sim, g: number, t: number, lead: { x: number; y: number }) {
    const { L } = this;
    L.plats.forEach((p, i) => {
      const v = this.plats[i];
      v.c.position.set(sim.platX(i) + p.w / 2, sim.platY(i));
      if (p.kind === 'leaf') {
        const k = sim.leaf[i];
        const gone = k >= 0.55;
        v.fall = gone ? v.fall + g : 0;
        const back = clamp((k - 2.4) / 0.5, 0, 1);
        v.s.alpha = gone ? Math.max(1 - v.fall * 2.4, back) : 1;
        v.s.y = gone && back <= 0 ? v.fall * v.fall * 560 : k > 0 ? Math.sin(k * 74) * 2.2 + k * 10 : Math.sin(t * 1.4 + p.x) * 1.4;
        v.s.rotation = k > 0 && !gone ? Math.sin(k * 60) * 0.045 : gone && back <= 0 ? v.fall * 1.4 : 0;
        if (gone && back > 0) v.s.y = 0;
      } else if (p.kind === 'branch') v.c.rotation = Math.sin(t * 0.8 + p.x) * 0.006;
    });
    for (const q of this.gates) {
      const open = !q.dark || this.awake(q.x, q.y);
      if (open && q.dark && q.k === 0) {
        this.fx.burst('petal', q.x, q.y, 14, 170, { drag: 1.6, g: -20, vr: 3, life: 1.8, s0: 0.55, s1: 0.1, tint: this.pal.spark });
        this.fx.put('ring', q.x, q.y, { s0: 0.4, s1: 2.6, life: 0.9, a: 0.6, tint: this.pal.spark });
      }
      q.k = q.k < 0 ? +open : open ? Math.min(1, q.k + g * 0.9) : 0;
      const e = q.k * q.k * (3 - 2 * q.k);
      q.glow.alpha = 0.07 + e * (0.6 + Math.sin(t * 1.3 + q.x) * 0.06);
      const v = Math.round(255 * (0.46 + 0.54 * e));
      q.s.tint = (v << 16) | (v << 8) | Math.min(255, Math.round(v * (1.12 - 0.12 * e)));
    }
    this.lotus.forEach((l) => {
      l.v += (-l.sq * 260 - l.v * 11) * g;
      l.sq += l.v * g;
      const k = 128 / l.s.texture.width;
      l.s.scale.set(k * (1 + l.sq * 0.6), k * (1 - l.sq));
    });
    this.bells.forEach((b, i) => {
      const on = sim.bells[i] > 0;
      b.v += (-b.swing * 60 - b.v * 1.5) * g;
      b.swing += b.v * g;
      b.s.rotation = b.swing + Math.sin(t * 1.3 + i) * 0.04;
      b.glow.alpha = damp(b.glow.alpha, on ? 0.95 : 0.2 + 0.1 * Math.sin(t * 2 + i), 5, g);
      b.glow.scale.set((on ? 150 : 90) / 64);
      b.s.tint = on ? 0xffffff : 0xb4c4cc;
    });
    this.doors.forEach((d, i) => {
      const q = L.doors[i];
      d.open = damp(d.open, sim.doors[i] >= 1 ? 1 : 0, 5, g);
      d.s.alpha = 1 - d.open;
      d.s.visible = d.open < 0.985;
      d.s.y = q.y + q.h / 2 + d.open * q.h * 0.35;
      const lit = q.rule === 'bells' ? L.bells.filter((b, k) => b.door === q.id && sim.bells[k] > 0).length / Math.max(1, L.bells.filter((b) => b.door === q.id).length) : 0;
      d.glow.alpha = (lit * 0.7 + (q.rule === 'crack' ? 0.2 + 0.1 * Math.sin(t * 3) : 0)) * (1 - d.open);
    });
    const a = sim.actors[0];
    this.lanterns.forEach((l, i) => {
      const [x, y] = L.lanterns[i];
      const near = a && sim.skills.bash && Math.hypot(a.x - x, a.y - y) < BASH_R;
      l.pull = damp(l.pull, near ? 1 : 0, 12, g);
      l.s.rotation = Math.sin(t * 1.1 + i * 2) * 0.12;
      l.s.y = y + Math.sin(t * 1.5 + i) * 3;
      l.glow.scale.set((116 + Math.sin(t * 3 + i) * 7 + l.pull * 46) / 64);
      l.ring.alpha = l.pull * 0.9;
      l.ring.scale.set((108 - l.pull * 16 + Math.sin(t * 9) * 3) / 128);
      l.ring.rotation = t;
    });
    for (const p of this.pickups) {
      p.c.visible = !sim.got.includes(p.id);
      if (!p.c.visible) continue;
      p.c.y = p.y + Math.sin(t * 1.9 + p.y) * 6;
      const s = p.c.children[1];
      if (p.kind === 'ability') s.rotation = Math.sin(t * 0.7) * 0.16;
      if (Math.random() < g * (p.kind === 'ability' ? 11 : 4)) this.fx.put('dot', p.c.x + (Math.random() - 0.5) * 60, p.c.y + 24, { vy: -34, life: 1.4, s0: 0.2, s1: 0, tint: p.kind === 'dew' ? 0xa6ffc0 : 0xffecb0, a: 0.9 });
    }
    this.shrines.forEach((s, i) => {
      const q = L.shrines[i];
      s.near = damp(s.near, Math.abs(lead.x - q.x) < 80 && Math.abs(lead.y - q.y) < 100 ? 1 : 0, 6, g);
      s.glow.alpha = 0.34 + s.near * 0.5 + Math.sin(t * 1.6 + i) * 0.08;
      s.glow.scale.set((150 + s.near * 60) / 64);
      if (Math.random() < g * (2 + s.near * 10)) this.fx.put('glow', q.x + (Math.random() - 0.5) * 80, q.y - 10, { vy: -42, life: 1.8, s0: 0.12, s1: 0.02, tint: this.pal.spark, sway: 14 });
    });
    this.beams.forEach((b, i) => {
      const on = sim.beamOn(i),
        left = sim.beamLeft(i);
      b.group.uniforms.uOn = damp(b.group.uniforms.uOn as number, on ? 1 : 0, on ? 30 : 16, g);
      b.group.uniforms.uCharge = on ? 0 : clamp(1 - left / 0.5, 0, 1);
      const lit = b.group.uniforms.uOn as number;
      b.glow.alpha = lit * (b.foot ? 0.7 : 0.15);
      const q = L.beams[i];
      if (Math.abs(q.x - this.cam.x) > this.viewW / 2 + 300) return;
      if (b.mouth) b.mouth.alpha = 0.16 + Math.max(lit * 0.7, (b.group.uniforms.uCharge as number) * 0.6);
      if (b.from) {
        if (L.biome === 'foundry') b.from.rotation = Math.sin(t * 0.9 + q.x) * 0.012 * (1 - lit * 0.6);
        else b.from.y = q.y + Math.sin(t * 1.3 + q.x) * 2.5;
      }
      if (L.biome === 'foundry' && q.vertical) {
        // It splashes where it lands, and what splashes falls back.
        if (lit > 0.5 && b.foot && Math.random() < g * 38) this.fx.put('dot', q.x + (Math.random() - 0.5) * 26, q.y + b.len - 5, { add: false, vx: (Math.random() - 0.5) * 280, vy: -90 - Math.random() * 230, g: 820, life: 0.5 + Math.random() * 0.3, s0: 0.12 + Math.random() * 0.14, s1: 0.04, tint: Math.random() < 0.4 ? 0xffc063 : 0xf57a28 });
        if (lit > 0.5 && Math.random() < g * 5) this.fx.put('smoke', q.x + (Math.random() - 0.5) * 44, q.y + b.len - 12, { add: false, vx: (Math.random() - 0.5) * 30, vy: -44 - Math.random() * 30, life: 1.5, s0: 0.2, s1: 0.8, a: 0.17, tint: 0x9a8f96 });
        return;
      }
      if (on && Math.random() < g * 16) {
        const u = Math.random() * q.len;
        this.fx.put('spark', q.vertical ? q.x : q.x + u, q.vertical ? q.y + u : q.y, { vx: q.vertical ? (Math.random() - 0.5) * 240 : 0, vy: q.vertical ? 0 : (Math.random() - 0.5) * 240, aim: true, life: 0.22, s0: 0.3, s1: 0.1, tint: this.pal.glow });
      }
    });
    for (const d of L.drafts) {
      if (Math.abs(d.x - this.cam.x) > this.viewW) continue;
      if (Math.random() < g * 34) this.fx.put('spark', d.x + Math.random() * d.w, d.y + d.h * Math.random(), { vy: -520, aim: true, life: 0.75, s0: 0.5, s1: 0.3, a: 0.32, tint: this.pal.spark });
    }
  }

  private liquid(sim: Sim, cx: number, cy: number, hw: number, hh: number, dt: number) {
    for (let i = 0; i < 4; i++) if (this.ripples[i * 4 + 3]) this.ripples[i * 4 + 2] += dt;
    const show = (l: { mesh: Mesh<any, any>; group: UniformGroup }, y: number, x0: number, x1: number) => {
      const a = Math.max(x0, cx - hw - 20),
        b = Math.min(x1, cx + hw + 20);
      l.mesh.visible = y - 60 < cy + hh && a < b;
      if (!l.mesh.visible) return;
      const top = y - (this.pal.mist && l !== this.flood ? 150 : 48);
      setQuad(l.mesh.geometry, a, top, b, Math.max(top + 10, cy + hh + 30), [0, top - y, 1, Math.max(top + 10, cy + hh + 30) - y]);
      (l.group.uniforms.uRip as Float32Array).set(this.ripples);
      (l.group.uniforms.uBody as Float32Array).set(l === this.flood ? this.breach : [0, 1, 0, 0]);
      l.group.update();
    };
    for (const l of this.liquids) show(l, l.y, l.x, l.x + l.w);
    if (this.flood) {
      if (sim.L.rise) {
        this.floodY = sim.riseOn ? sim.riseY : damp(this.floodY, (sim.L.rise.y0 ?? 0) + 700, 0.7, dt);
        // Water knows no edge: wherever the frame looks, it stands at the same height.
        (this.flood.group.uniforms.uGrid as Float32Array)[2] = 1;
        if (sim.riseOn || this.floodY < sim.L.rise.y0 + 400) show(this.flood, this.floodY, -400, sim.L.w + 400);
        else this.flood.mesh.visible = false;
      }
      const b = sim.boss;
      if (b?.k === 'leviathan') {
        const A = sim.L.boss!;
        const on = sim.bossOn && b.hp > 0;
        // It wells up from below when the guardian comes and drains away when it falls.
        this.bossY = damp(this.bossY > 9e4 ? A.floor + 520 : this.bossY, on ? (b.water > 0 ? b.water : A.floor + 70) : A.floor + 520, on ? (b.st === 0 ? 5 : 40) : 1.6, dt);
        // How much of it stands in the surface: nothing when it is wholly above or wholly below.
        const cut = clamp((168 - Math.abs(this.bossY - (b.y + 62))) / 70, 0, 1) * (b.hp > 0 ? 1 : 0);
        this.breach[2] = damp(this.breach[2], cut, 12, dt);
        this.breach[0] = b.x;
        this.breach[1] = 122;
        if (this.breach[2] > 0.2 && this.bossY < cy + hh + 40) {
          const v = 0.4 + Math.min(1.6, Math.hypot(b.vx, b.vy) / 260);
          if (Math.random() < dt * 34 * this.breach[2] * v) {
            const side = Math.random() < 0.5 ? -1 : 1;
            this.fx.put('drop', b.x + side * (90 + Math.random() * 60), this.bossY - 2, { vx: side * (30 + Math.random() * 130), vy: -70 - Math.random() * 190 * v, g: 900, aim: true, life: 0.6, s0: 0.3, s1: 0.14, a: 0.9, tint: 0xd2fbff });
          }
          if (Math.random() < dt * 9 * this.breach[2]) this.fx.put('smoke', b.x + (Math.random() - 0.5) * 260, this.bossY - 8, { add: false, vx: (Math.random() - 0.5) * 60, vy: -18, life: 1.3, s0: 0.24, s1: 0.7, a: 0.2, tint: 0xcdf4f4 });
          if ((this.breach[3] -= dt) < 0) {
            this.breach[3] = 0.42;
            this.ripple(b.x + (this.ripI % 2 ? 90 : -90), 9 + 7 * v);
          }
        }
        if (on || this.bossY < A.floor + 500) {
          // The lake lies in front of the arena, so its rock stands in it.
          (this.flood.group.uniforms.uGrid as Float32Array)[2] = 0;
          show(this.flood, this.bossY, -400, sim.L.w + 400);
        }
      }
    }
  }
  /** The guardian of the water in its surface: where, half its width, how much of it, time to the next wave. */
  private breach = [0, 1, 0, 0];
  private floodY = 1e5;
  private bossY = 1e5;

  private air(dt: number, cx: number, cy: number, hw: number, hh: number) {
    this.motes += dt * (this.L.biome === 'foundry' ? 20 : 13);
    while (this.motes > 1) {
      this.motes--;
      const x = cx + (Math.random() - 0.5) * hw * 2.2,
        y = cy + (Math.random() - 0.5) * hh * 2;
      const b = this.L.biome;
      if (b === 'canopy' && Math.random() < 0.55) this.fx.put('leaf', x, cy - hh * Math.random(), { add: false, vx: -34, vy: 42, sway: 60, vr: 1.4, life: 6, s0: 0.42, s1: 0.4, a: 0.85, tint: [0xd8c25a, 0x9fb65c, 0xe2a24e][(Math.random() * 3) | 0], ease: 0.4 });
      else if (b === 'foundry') this.fx.put('dot', x, cy + hh * Math.random(), { vx: 14, vy: -62 - Math.random() * 60, sway: 40, life: 3.6, s0: 0.2, s1: 0.03, tint: 0xffa648, a: 0.95 });
      else if (b === 'spire' && Math.random() < 0.4) this.fx.put('petal', x, y, { add: false, vx: -20, vy: 16, sway: 30, vr: 0.9, life: 6, s0: 0.4, s1: 0.3, a: 0.7, tint: 0xf4e4ff, ease: 0.5 });
      else this.fx.put('glow', x, y, { vx: (Math.random() - 0.5) * 14, vy: -7 - Math.random() * 9, sway: 18, life: 3.5 + Math.random() * 3, s0: 0.05 + Math.random() * 0.11, s1: 0.04, tint: Math.random() < 0.25 ? 0xfff0b4 : this.pal.spark, a: 0.85 });
    }
  }

  /** Lightweight reactions of the place itself. Combat feedback lives in the game loop next to hit stop and sound. */
  touch(e: Ev) {
    const { fx, pal } = this;
    if (e.t === 'lotus') {
      const i = this.L.lotus.findIndex((l) => l.x === e.x);
      if (i >= 0) this.lotus[i].v = 7;
      fx.burst('petal', e.x, e.y - 8, 9, 260, { add: false, from: -Math.PI / 2, spread: 2, g: 420, life: 1, s0: 0.5, s1: 0.2, vr: 4, tint: 0xd4fff6 });
      fx.put('ring', e.x, e.y, { s0: 0.3, s1: 1.4, life: 0.4, tint: 0x9ffbf0, flat: 1 });
    } else if (e.t === 'bell') {
      const i = this.L.bells.findIndex((b) => b.x === e.x && b.y === e.y);
      if (i >= 0) this.bells[i].v = 5;
      for (let k = 0; k < 3; k++) fx.put('ring', e.x, e.y, { s0: 0.2, s1: 2.2 + k, life: 0.9, wait: k * 0.14, tint: 0xffe6a8, a: 0.9 - k * 0.2 });
    } else if (e.t === 'door') {
      for (let i = 0; i < 26; i++) {
        const y = e.y + (Math.random() - 0.5) * (e.b ?? 100);
        fx.put(i % 3 ? 'shard' : 'smoke', e.x, y, { add: false, vx: (Math.random() - 0.4) * 420, vy: -Math.random() * 260, g: i % 3 ? 900 : 0, drag: i % 3 ? 0 : 2, vr: 6, life: 0.9, s0: i % 3 ? 0.55 : 0.5, s1: i % 3 ? 0.3 : 1.2, a: i % 3 ? 1 : 0.4, tint: i % 3 ? 0x8b9a92 : 0xb9c7c4 });
      }
      fx.put('glow', e.x, e.y, { s0: 2, s1: 5, life: 0.5, tint: pal.glow });
    } else if (e.t === 'leaf') fx.burst('leaf', e.x, e.y, 7, 150, { add: false, g: 260, life: 1, s0: 0.45, s1: 0.3, vr: 5, tint: 0x7fb46a });
  }
}
export { quad, R };
