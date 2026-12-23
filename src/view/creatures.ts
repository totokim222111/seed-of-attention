import { Container, Mesh, MeshPlane, Sprite, Texture, type UniformGroup } from 'pixi.js';
import { clamp, damp, lerp } from '../core/math';
import type { BossKind, EnemyKind } from '../core/level';
import { BASH_R, type Enemy, type Shot, type Sim } from '../core/sim';
import type { Boss } from '../core/boss';
import { stamp } from './fx';
import { Omens } from './omens';
import { rayMesh } from './shaders';
import type { Stage } from './stage';

/** One rule of colour everywhere: coral hurts, gold can be answered, cyan is yours. */
export const HURT = 0xff6a86;
export const GOLD = 0xffd873;
export const MINE = 0x8df5ff;

const SIZE: Record<EnemyKind, number> = { beetle: 92, fly: 96, spitter: 88, moth: 92, knight: 112 };
const FOOT: Record<EnemyKind, number> = { beetle: 1, fly: 0, spitter: 1, moth: 0, knight: 1 };
interface FoeView {
  c: Container; s: Sprite; hot: Sprite; glow: Sprite; ring: Sprite; sq: number; v: number; rot: number; gone: number; walk: number; dir: number;
}
interface ShotView {
  c: Container; a: Sprite; b: Sprite; ring: Sprite;
}
const BOSS_H: Record<BossKind, number> = { husk: 250, leviathan: 370, archon: 310, heart: 330, oracle: 330 };
/** How much added light a guardian's own colours can bear before its drawing burns away. Pale ones take a stain instead. */
const PALE: Record<BossKind, number> = { husk: 0.3, leviathan: 0.8, archon: 0.5, heart: 0.8, oracle: 0.36 };
const stain = (k: number) => (255 << 16) | (Math.round(lerp(255, 128, k)) << 8) | Math.round(lerp(255, 146, k));

export class Creatures {
  private foes: FoeView[] = [];
  private pool: ShotView[] = [];
  private rays: { mesh: Mesh<any, any>; group: UniformGroup }[] = [];
  private omens!: Omens;
  private bossC: Container | null = null;
  private body: MeshPlane | null = null;
  private hot: Mesh<any, any> | null = null;
  private base = new Float32Array(0);
  private bossGlow: Sprite | null = null;
  /** A soft dark behind the guardian. It parts the body from the forest and lies on the ground as its shadow. */
  private bossShade: Sprite | null = null;
  private sign = 0;
  private shell: Sprite | null = null;
  private pose = { sx: 1, sy: 1, rot: 0, dir: -1, open: 0, shake: 0, lift: 0 };
  private t = 0;
  bossGone = 0;
  /** The guardian sinks back into the dark while the light carries a fallen cat home. */
  leave = false;
  private left = 0;
  /** The guardian has made its entrance. */
  private came = false;
  /** Told at the instant a guardian arrives with its full weight. */
  onArrive: ((b: Boss) => void) | null = null;
  constructor(readonly stage: Stage) {}

  clear() {
    this.foes = [];
    this.pool = [];
    this.rays = [];
    this.bossC = this.body = this.hot = this.bossGlow = this.bossShade = this.shell = null;
    this.bossGone = this.sign = 0;
    this.leave = false;
    this.left = 0;
    this.came = false;
  }
  load(sim: Sim) {
    const { stage } = this;
    const { over } = stage;
    if (sim.boss) this.loadBoss(sim.boss);
    for (const e of sim.enemies) this.foes.push(this.addFoe(e));
    this.omens = new Omens(stage);
    over.addChild(this.omens.root);
  }
  private addFoe(e: Enemy): FoeView {
    const { art, life, pal } = this.stage;
    const c = new Container();
    const t = art.t('en_' + e.k);
    const mk = () => {
      const s = new Sprite(t);
      s.anchor.set(0.5, FOOT[e.k] ? 1 : 0.5);
      return s;
    };
    const glow = new Sprite(stamp('glow'));
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = e.k === 'knight' ? 0xff9a50 : e.k === 'moth' ? 0xe8dc7a : pal.glow;
    glow.alpha = 0.34;
    glow.scale.set(1.6);
    const s = mk(),
      hot = mk();
    hot.blendMode = 'add';
    hot.alpha = 0;
    const ring = new Sprite(stamp('ring'));
    ring.anchor.set(0.5);
    ring.blendMode = 'add';
    ring.tint = GOLD;
    ring.alpha = 0;
    c.addChild(glow, s, hot, ring);
    life.addChild(c);
    return { c, s, hot, glow, ring, sq: 0, v: 0, rot: 0, gone: e.hp <= 0 ? 1 : 0, walk: 0, dir: e.dir };
  }
  private loadBoss(b: Boss) {
    const { art, life } = this.stage;
    const t = art.t('boss_' + b.k);
    const c = (this.bossC = new Container());
    const N = 11;
    const body = new MeshPlane({ texture: t, verticesX: N, verticesY: N });
    const k = BOSS_H[b.k] / t.height;
    body.scale.set(k);
    const g = body.geometry;
    this.base = new Float32Array(g.getBuffer('aPosition').data as Float32Array);
    for (let i = 0; i < this.base.length; i += 2) {
      this.base[i] -= t.width / 2;
      this.base[i + 1] -= t.height / 2;
    }
    const hot = new Mesh({ geometry: g, texture: t });
    hot.blendMode = 'add';
    hot.alpha = 0;
    hot.scale.set(k);
    const glow = new Sprite(stamp('glow'));
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.scale.set(4.4);
    glow.alpha = 0.3;
    const shade = new Sprite(stamp('glow'));
    shade.anchor.set(0.5);
    shade.tint = 0x010f16;
    shade.scale.set((BOSS_H[b.k] / 64) * 1.5, (BOSS_H[b.k] / 64) * 1.25);
    shade.alpha = 0.66;
    const shell = new Sprite(stamp('claw'));
    shell.anchor.set(0.375, 0.5);
    shell.blendMode = 'add';
    shell.tint = 0xffb0c0;
    shell.alpha = 0;
    this.body = body;
    this.hot = hot;
    this.bossGlow = glow;
    this.bossShade = shade;
    this.shell = shell;
    c.addChild(shade, glow, body, hot, shell);
    life.addChild(c);
    this.pose.dir = b.dir;
  }

  /** How much of the guardian can be seen right now. */
  get shown() {
    return this.bossC?.visible ? this.bossC.alpha : 0;
  }
  react(id: number, power: number) {
    const f = this.foes[id];
    if (f) f.v += power;
  }

  frame(sim: Sim, g: number, dt: number) {
    this.t += g;
    this.omens.begin();
    sim.enemies.forEach((e, i) => this.foe(sim, e, this.foes[i], g));
    if (sim.boss) this.boss(sim, sim.boss, g, dt);
    this.shots(sim, g);
    this.omens.end(g);
  }

  private foe(sim: Sim, e: Enemy, f: FoeView, g: number) {
    if (!f) return;
    const dead = e.hp <= 0;
    f.gone = dead ? Math.min(1, f.gone + g * 5) : 0;
    f.c.visible = f.gone < 1 && Math.abs(e.x - this.stage.cam.x) < this.stage.viewW / 2 + 160;
    if (!f.c.visible) return;
    const w = SIZE[e.k];
    const k = w / Math.max(f.s.texture.width, f.s.texture.height);
    f.v += (-f.sq * 240 - f.v * 13) * g;
    f.sq += f.v * g;
    f.dir = damp(f.dir, e.dir, 18, g);
    f.walk += Math.abs(e.vx) * g * 0.06;
    let rot = 0,
      sx = 1,
      sy = 1,
      ox = 0,
      oy = 0;
    const t = this.t + e.ph;
    const foot = FOOT[e.k];
    if (e.k === 'beetle') {
      if (e.st === 1) {
        // scraping the ground before the charge
        rot = -0.12 * e.dir;
        ox = Math.sin(t * 60) * 2.4;
        sx = 0.94;
        sy = 1.05;
        if (Math.random() < g * 26) this.stage.fx.put('smoke', e.x - e.dir * 24, e.y + 18, { add: false, vx: -e.dir * 90, vy: -30, life: 0.5, s0: 0.12, s1: 0.4, a: 0.34, tint: 0xb9c9c2 });
      } else if (e.st === 2) {
        rot = 0.1 * e.dir;
        sx = 1.1;
        sy = 0.92;
        if (Math.random() < g * 40) this.stage.fx.put('smoke', e.x - e.dir * 30, e.y + 18, { add: false, vx: -e.dir * 60, vy: -50, life: 0.6, s0: 0.16, s1: 0.5, a: 0.36, tint: 0xb9c9c2 });
      } else if (e.st === 3) rot = Math.sin(t * 12) * 0.14;
      else oy = Math.abs(Math.sin(f.walk * 2.4)) * -3;
    } else if (e.k === 'knight') {
      if (e.st === 1) {
        rot = -0.2 * e.dir;
        sy = 1.07;
      } else if (e.st === 2) {
        rot = 0.3 * e.dir;
        sy = 0.88;
        sx = 1.1;
      } else if (e.st === 3) {
        sy = 0.95 + Math.sin(t * 7) * 0.02;
        rot = 0.1 * e.dir;
      } else rot = Math.sin(f.walk * 1.7) * 0.05;
    } else if (e.k === 'spitter') {
      const p = e.st === 1 ? clamp(1 - e.t / 0.5, 0, 1) : 0;
      sx = 1 + p * 0.22 + Math.sin(t * 2) * 0.02;
      sy = 1 + p * 0.12 - Math.sin(t * 2) * 0.02;
      rot = e.st === 1 ? -0.1 * e.dir : Math.sin(t * 1.4) * 0.05;
    } else {
      // fliers beat their wings: a fast shallow vertical flutter reads as flapping
      const flap = Math.sin(t * (e.k === 'fly' ? 46 : 21));
      sy = 1 + flap * (e.k === 'fly' ? 0.075 : 0.13);
      rot = clamp(e.vx / 900, -0.3, 0.3) + (e.st === 2 && e.k === 'fly' ? Math.atan2(e.vy, Math.abs(e.vx) + 60) * e.dir * 0.6 : 0);
      if (e.st === 1) {
        ox = Math.sin(t * 50) * 1.8;
        sx = 1.08;
      }
      if (e.st === 9) rot = t * 16;
    }
    f.rot = damp(f.rot, rot, e.st === 9 ? 60 : 20, g);
    const face = -Math.sign(f.dir || 1) * Math.max(0.25, Math.abs(f.dir));
    f.c.position.set(e.x + ox, e.y + (foot ? e.r + 5 : 0) + oy);
    for (const s of [f.s, f.hot]) {
      s.scale.set(k * sx * face * (1 + f.sq * 0.7), k * sy * (1 - f.sq));
      s.rotation = f.rot;
    }
    f.hot.alpha = e.hit > 0 ? 1 : e.st === 1 ? 0.28 + 0.24 * Math.sin(t * 34) : damp(f.hot.alpha, 0, 14, g);
    f.hot.tint = e.hit > 0 ? 0xffffff : HURT;
    f.c.alpha = 1 - f.gone;
    f.glow.y = foot ? -e.r : 0;
    const a = sim.actors[0];
    const can = a && sim.skills.bash && (e.k === 'fly' || e.k === 'moth') && Math.hypot(a.x - e.x, a.y - e.y) < BASH_R;
    f.ring.alpha = damp(f.ring.alpha, can ? 0.8 : 0, 14, g);
    f.ring.scale.set(0.8 + Math.sin(t * 9) * 0.03);
  }

  private boss(sim: Sim, b: Boss, g: number, dt: number) {
    const c = this.bossC,
      body = this.body,
      hot = this.hot;
    if (!c || !body || !hot) return;
    const p = this.pose;
    const t = this.t;
    const dead = b.hp <= 0;
    if (dead) this.bossGone = Math.min(1, this.bossGone + dt * 0.42);
    // Until someone steps into its place it is nowhere to be seen, not even through the rock.
    c.visible = this.bossGone < 1 && (b.st !== 0 || sim.bossOn || this.leave);
    if (!c.visible) return;
    let sx = 1,
      sy = 1,
      rot = 0,
      shake = 0,
      lift = 0;
    const wind = b.st === 2 || b.st === 5 || b.st === 8;
    if (b.k === 'husk') {
      if (b.st === 2) {
        sx = 0.9;
        sy = 1.06;
        rot = -0.07 * b.dir;
        shake = 2.4;
      } else if (b.st === 3) {
        sx = 1.1;
        sy = 0.92;
        rot = 0.05 * b.dir;
      } else if (b.st === 4) {
        sy = 0.86;
        sx = 1.06;
        rot = Math.sin(t * 9) * 0.03 + 0.08 * b.dir;
      } else if (b.st === 5) {
        sy = 0.8;
        sx = 1.1;
      } else if (b.st === 6) {
        sy = 1.12;
        sx = 0.92;
        rot = clamp(b.vy / 2200, -0.3, 0.3) * b.dir;
      } else if (b.st === 8) {
        sy = 1.1;
        shake = 2;
        rot = -0.16 * b.dir;
      }
    } else if (b.k === 'leviathan') {
      if (b.st === 2) {
        rot = 0.5 * b.dir;
        shake = 2;
      } else if (b.st === 3) {
        rot = 0.86 * b.dir;
        sx = 0.86;
        sy = 1.18;
      } else if (b.st === 4) {
        rot = 0.3 * b.dir + Math.sin(t * 8) * 0.04;
        sy = 0.92;
      }
    } else if (b.k === 'archon') {
      rot = clamp(b.vx / 1600, -0.24, 0.24);
      if (b.st === 4) rot = Math.sin(t * 20) * 0.2;
      else if (b.open) {
        sy = 0.8;
        sx = 1.1;
      } else if (b.st === 5) {
        sy = 1.12;
        sx = 0.9;
      } else if (b.st === 7) rot = clamp(b.vx / 900, -0.6, 0.6);
    } else if (b.k === 'heart') {
      if (b.st === 2) rot = -0.1 * b.dir;
      else if (b.st === 5) {
        sy = 1.12;
        lift = 12;
      } else if (b.st === 8) {
        sx = 1 + 0.05 * Math.sin(t * 22);
        sy = sx;
      } else if (b.open) {
        sy = 0.9;
        rot = 0.12 * b.dir;
      }
    } else {
      rot = Math.sin(t * 0.9) * 0.04 + (b.open ? 0.2 : 0);
      if (b.open) sy = 0.94;
      if (wind) shake = 1.4;
    }
    p.sx = damp(p.sx, sx, 13, g);
    p.sy = damp(p.sy, sy, 13, g);
    p.rot = damp(p.rot, rot, 11, g);
    p.lift = damp(p.lift, lift, 9, g);
    p.dir = damp(p.dir, b.dir, 9, g);
    p.open = damp(p.open, b.open ? 1 : 0, 7, g);
    p.shake = damp(p.shake, dead ? 6 : shake, 12, dt);
    // living deformation
    const geo = body.geometry;
    const buf = geo.getBuffer('aPosition');
    const d = buf.data as Float32Array;
    const W = body.texture.width / 2,
      H = body.texture.height / 2;
    const flap = b.k === 'archon' ? Math.sin(t * (b.open ? 2 : 6.5)) : 0;
    for (let i = 0; i < d.length; i += 2) {
      const x = this.base[i],
        y = this.base[i + 1];
      const u = x / W,
        v = y / H;
      let nx = x,
        ny = y;
      if (b.k === 'husk') {
        const tail = clamp(u * 0.5 + 0.5, 0, 1);
        ny += Math.sin(t * 2.3 - u * 2.2) * 26 * tail * tail + Math.sin(t * 2.3) * 5;
        nx += Math.cos(t * 2.3 - u * 2) * 8 * tail;
      } else if (b.k === 'leviathan') {
        const low = clamp(v * 0.5 + 0.5, 0, 1);
        nx += Math.sin(t * 2.6 + v * 3.1) * 24 * (0.35 + low * 0.8);
        ny += Math.sin(t * 1.9 + u * 2) * 8;
      } else if (b.k === 'archon') {
        const wing = Math.max(0, Math.abs(u) - 0.2);
        nx *= 1 - wing * 0.16 * (1 + flap);
        ny += wing * wing * flap * 120 * (v < 0.4 ? 1 : 0.4);
      } else if (b.k === 'heart') {
        const arm = Math.max(0, Math.abs(u) - 0.35);
        ny += Math.sin(t * 2) * 7 * (v < 0 ? 1 : 0.2) + Math.sin(t * 2 + 1) * 20 * arm;
        nx += u * Math.max(0, Math.sin(t * 5.2)) * 6 * (1 - Math.abs(v));
      } else {
        const wing = Math.max(0, Math.abs(u) - 0.18);
        ny += Math.sin(t * 1.7 - Math.abs(u) * 2) * 46 * wing;
        nx += Math.sin(t * 1.3 + v * 2.5) * 16 * clamp(v, 0, 1);
      }
      d[i] = nx;
      d[i + 1] = ny;
    }
    buf.update();
    const face = -Math.sign(p.dir || 1) * Math.max(0.2, Math.abs(p.dir));
    const k = BOSS_H[b.k] / body.texture.height;
    for (const m of [body, hot]) m.scale.set(k * p.sx * (b.k === 'archon' ? 1 : face), k * p.sy);
    const jx = Math.sin(t * 77) * p.shake,
      jy = Math.cos(t * 63) * p.shake * 0.6;
    const oy = b.k === 'husk' ? -44 : b.k === 'leviathan' ? 62 : b.k === 'heart' ? -56 : -14;
    const come = b.st === 0 && !dead ? this.arrive(b, g) : null;
    c.position.set(b.x + jx, b.y + oy - p.lift + jy + (dead ? this.bossGone * 40 : 0) + (come?.y ?? 0));
    c.rotation = p.rot + (come?.rot ?? 0);
    c.scale.set(come?.k ?? 1);
    this.left = this.leave ? Math.min(1, this.left + dt * 3.4) : 0;
    c.alpha = (dead ? 1 - this.bossGone ** 2 : (come?.a ?? 1)) * (1 - this.left);
    const pale = PALE[b.k];
    this.sign = damp(this.sign, wind && !dead ? 0.62 + 0.38 * Math.sin(t * 26) : 0, 22, g);
    body.tint = come?.tint ?? stain(this.sign * (1 - pale * 0.6));
    hot.alpha = come && come.hot > 0 ? come.hot * (0.4 + pale * 0.6) : b.hit > 0 ? 0.36 * pale : dead ? 0.1 + 0.06 * Math.sin(t * 8) + this.bossGone * 0.55 : wind ? this.sign * 0.22 * pale : damp(hot.alpha, 0, 16, g);
    hot.tint = b.hit > 0 || dead || come ? 0xffffff : HURT;
    const gl = this.bossGlow!;
    gl.tint = p.open > 0.3 ? GOLD : wind ? HURT : this.stage.pal.glow;
    gl.alpha = (0.24 + p.open * 0.2 + (wind ? 0.14 : 0)) * (come?.glow ?? 1);
    this.bossShade!.rotation = -c.rotation;
    if (p.open > 0.4 && Math.random() < dt * 26) this.stage.fx.put('dot', b.x + (Math.random() - 0.5) * b.rx * 1.6, b.y + (Math.random() - 0.5) * b.ry * 1.4, { vy: -70, life: 0.9, s0: 0.34, s1: 0, tint: GOLD });
    const sh = this.shell!;
    const mem = b.k === 'husk' && b.mem !== 0;
    sh.alpha = damp(sh.alpha, mem ? 0.62 + 0.2 * Math.sin(t * 8) : 0, 10, g);
    sh.scale.set(1.12, 1.12);
    sh.rotation = -p.rot + (b.mem === 2 ? -Math.PI / 2 : b.mem < 0 ? Math.PI : 0);
    sh.position.set(b.mem === 2 ? 0 : b.mem * 26, 14);
    if (dead && Math.random() < dt * 46) {
      const x = b.x + (Math.random() - 0.5) * b.rx * 2.2,
        y = b.y + (Math.random() - 0.5) * b.ry * 2;
      this.stage.fx.put('glow', x, y, { vy: -80 - Math.random() * 120, life: 1.2, s0: 0.36, s1: 0, a: 0.7, tint: Math.random() < 0.5 ? this.stage.pal.glow : GOLD });
      this.stage.fx.put('petal', x, y, { add: false, vx: (Math.random() - 0.5) * 160, vy: -90, g: 60, sway: 40, life: 2, s0: 0.6, s1: 0.2, vr: 3, tint: 0xf5fff8 });
    }
    // where the leviathan will cut across, where the moth will land, how the shell will run
    const A = sim.L.boss!;
    if (b.st === 2 && b.k === 'leviathan') this.omens.lane(b.ty, 52, b.dir, 1 - b.t / 0.92);
    if (b.st === 5 && b.k === 'archon') this.omens.mark(b.tx, A.floor, 74, 1 - b.t / 0.8);
    if (b.st === 8 && b.k === 'leviathan')
      for (let i = -3; i <= 3; i++) {
        const x = b.tx + i * 190;
        if (x > A.x0 + 20 && x < A.x1 - 20) this.omens.mark(x, A.floor, 46, 0.55 * (1 - b.t / 0.85));
      }
  }
  /** Nobody simply appears. Each guardian comes the way it fights, in the second and a half before its first move. */
  private arrive(b: Boss, g: number) {
    const u = clamp(1 - b.t / 1.5, 0, 1);
    const { fx } = this.stage;
    const o = { y: 0, rot: 0, a: 1, k: 1, tint: 0xffffff, hot: 0, glow: 1 };
    const land = (at: number) => {
      if (u < at || this.came) return;
      this.came = true;
      this.onArrive?.(b);
    };
    const since = (at: number) => clamp((u - at) / 0.22, 0, 1);
    if (b.k === 'husk') {
      const f = clamp(u / 0.4, 0, 1);
      o.y = -820 * (1 - f * f);
      o.rot = 0.34 * b.dir * (1 - f);
      if (f >= 1 && !this.came) {
        this.pose.sy = 0.66;
        this.pose.sx = 1.24;
      }
      land(0.4);
      if (u > 0.62) this.pose.shake = 3 * (1 - u) * 2.4;
    } else if (b.k === 'leviathan') {
      const f = clamp((u - 0.12) / 0.84, 0, 1);
      o.y = 150 - 520 * Math.sin(Math.PI * f) ** 0.8 - 150 * f;
      o.rot = b.dir * lerp(-0.7, 0.9, f);
      land(0.16);
      if (f > 0 && f < 1 && Math.random() < g * 90) fx.put('drop', b.x + (Math.random() - 0.5) * 220, b.y + o.y + (Math.random() - 0.5) * 160, { vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 160, g: 1000, aim: true, life: 0.8, s0: 0.42, s1: 0.2, a: 0.9, tint: 0xd2fbff });
    } else if (b.k === 'archon') {
      const f = 1 - (1 - clamp(u / 0.72, 0, 1)) ** 3;
      o.y = -640 * (1 - f);
      o.a = clamp(u * 6, 0, 1);
      o.rot = Math.sin(u * 7) * 0.1 * (1 - f);
      if (Math.random() < g * 70) fx.put('leaf', b.x + (Math.random() - 0.5) * 420, b.y + o.y - 40 + Math.random() * 200, { add: false, vx: (Math.random() - 0.5) * 220, vy: 80 + Math.random() * 160, sway: 60, vr: 4, life: 1.6, s0: 0.5, s1: 0.3, tint: [0xd8c25a, 0x9fb65c, 0xe2a24e][(Math.random() * 3) | 0] });
      land(0.66);
    } else if (b.k === 'heart') {
      // It stood here all along, cold. Then the first beat.
      const lit = since(0.42);
      const v = Math.round(lerp(34, 255, lit));
      o.tint = (v << 16) | (Math.round(lerp(26, 255, lit)) << 8) | Math.round(lerp(36, 255, lit));
      o.a = clamp(u * 7, 0, 1);
      o.hot = u > 0.42 ? 0.75 * (1 - clamp((u - 0.42) / 0.3, 0, 1)) : 0;
      o.glow = lit * 1.6;
      if (u > 0.2 && u < 0.42 && Math.random() < g * 80) fx.put('dot', b.x + (Math.random() - 0.5) * 300, b.y + 60, { vx: 0, vy: -120, life: 0.6, s0: 0.3, s1: 0, tint: 0xffa04e });
      land(0.42);
    } else {
      const f = clamp(u / 0.66, 0, 1);
      o.a = f * f;
      o.k = lerp(0.62, 1, 1 - (1 - f) ** 3);
      o.hot = 0.7 * (1 - clamp((u - 0.6) / 0.3, 0, 1)) * f;
      if (f < 1 && Math.random() < g * 160) {
        const q = Math.random() * Math.PI * 2,
          r = 260 + Math.random() * 180;
        fx.put('spark', b.x + Math.cos(q) * r, b.y + Math.sin(q) * r, { vx: -Math.cos(q) * r * 2.2, vy: -Math.sin(q) * r * 2.2, aim: true, life: 0.42, s0: 0.7, s1: 0.2, tint: 0xfff0cc });
      }
      land(0.66);
    }
    return o;
  }

  private view(i: number): ShotView {
    let v = this.pool[i];
    if (!v) {
      const c = new Container();
      const mk = (n: 'glow' | 'dot' | 'ring') => {
        const s = new Sprite(stamp(n));
        s.anchor.set(0.5);
        c.addChild(s);
        return s;
      };
      const a = mk('glow'),
        b = mk('dot'),
        ring = mk('ring');
      a.blendMode = ring.blendMode = 'add';
      this.stage.life.addChild(c);
      this.pool[i] = v = { c, a, b, ring };
    }
    return v;
  }
  private set(v: ShotView, s: Shot, tint: number, core: Texture, coreTint: number, size: number, rot: number) {
    v.c.visible = true;
    v.c.position.set(s.x, s.y);
    v.a.tint = tint;
    v.a.alpha = 0.9;
    v.a.scale.set(size / 26);
    v.b.texture = core;
    v.b.tint = coreTint;
    v.b.scale.set((size * 2) / Math.max(core.width, core.height));
    v.b.rotation = rot;
  }

  private shots(sim: Sim, g: number) {
    const { fx } = this.stage;
    let n = 0,
      ray = 0;
    const a = sim.actors[0];
    for (const s of sim.shots) {
      if (s.k === 5) {
        let r = this.rays[ray];
        const len = sim.L.boss!.floor - s.ty;
        if (!r) {
          r = this.rays[ray] = rayMesh([1, 0.42, 0.52], 120, len, true);
          this.stage.over.addChild(r.mesh);
        }
        ray++;
        r.mesh.visible = true;
        r.mesh.position.set(s.x, s.ty);
        r.group.uniforms.uOn = clamp(s.t * 5, 0, 1);
        if (Math.random() < g * 40) fx.put('spark', s.x, s.ty + Math.random() * len, { vx: -Math.sign(s.vx) * 260, vy: (Math.random() - 0.5) * 80, aim: true, life: 0.35, s0: 0.5, s1: 0.1, tint: HURT });
        continue;
      }
      if (this.omens.shot(s, sim)) continue;
      const v = this.view(n++);
      v.ring.alpha = 0;
      const mine = s.own === 1;
      if (s.k === 2) {
        this.set(v, s, HURT, stamp('claw'), 0xffe2e6, 26, s.vx > 0 ? -0.5 : Math.PI + 0.5);
        v.b.scale.set(0.36, 0.42);
        v.a.scale.set(1.1, 0.9);
        if (Math.random() < g * 46) fx.put('smoke', s.x, s.y + 12, { add: false, vx: -s.vx * 0.12, vy: -60, life: 0.45, s0: 0.12, s1: 0.4, a: 0.35, tint: 0xd8c6c8 });
      } else if (s.k === 3) {
        this.set(v, s, HURT, stamp('shard'), 0xf6e8e4, s.r * 1.25, s.t * 5 + s.x);
        v.a.alpha = 0.5;
        const boss = sim.L.boss;
        if (boss) this.omens.mark(s.x, boss.floor, s.r * 1.2, clamp((s.y - boss.ceil) / (boss.floor - boss.ceil), 0, 1));
      } else {
        const gold = s.k === 4;
        const tint = mine ? MINE : gold ? GOLD : s.k === 0 ? 0xd4ff7a : 0xff86b4;
        this.set(v, s, tint, stamp('dot'), mine || gold ? 0xffffff : s.k === 0 ? 0xf6ffd8 : 0xffe4ee, gold ? 21 : 15, 0);
        const near = a && sim.skills.bash && !mine && Math.hypot(a.x - s.x, a.y - s.y) < BASH_R;
        v.ring.tint = GOLD;
        v.ring.alpha = gold ? 0.75 : near ? 0.85 : 0;
        v.ring.scale.set((gold ? 0.58 : 0.42) + Math.sin(this.t * 10) * 0.04);
        if (Math.random() < g * (gold || mine ? 60 : 26)) fx.put('dot', s.x, s.y, { vx: -s.vx * 0.1 + (Math.random() - 0.5) * 30, vy: -s.vy * 0.1 + (Math.random() - 0.5) * 30, life: 0.4, s0: gold ? 0.6 : 0.42, s1: 0, tint, a: 0.8 });
      }
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i].c.visible = false;
    for (let i = ray; i < this.rays.length; i++) this.rays[i].mesh.visible = false;
  }
}
