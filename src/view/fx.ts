import { Container, Rectangle, Sprite, Texture } from 'pixi.js';

/** Every particle and flash comes from one hand drawn atlas, so hundreds of them stay in a single draw call. */
export type Stamp = 'glow' | 'spark' | 'leaf' | 'petal' | 'smoke' | 'ring' | 'claw' | 'star' | 'shard' | 'dot' | 'drop' | 'shaft' | 'trail' | 'stem' | 'bloom';
const CELL: Record<Stamp, [number, number, number, number]> = {
  glow: [0, 0, 128, 128], smoke: [128, 0, 128, 128], ring: [256, 0, 128, 128], star: [384, 0, 128, 128], claw: [0, 128, 256, 256],
  spark: [256, 128, 128, 32], leaf: [256, 160, 48, 32], petal: [304, 160, 32, 32], shard: [336, 160, 40, 40], dot: [384, 128, 32, 32], drop: [416, 128, 32, 48], shaft: [256, 204, 128, 180], trail: [384, 200, 128, 32],
  stem: [386, 236, 44, 92], bloom: [434, 236, 72, 72],
};
let stamps: Record<Stamp, Texture> | null = null;
export function stamp(n: Stamp): Texture {
  if (!stamps) stamps = bake();
  return stamps[n];
}
function bake() {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 384;
  const c = cv.getContext('2d')!;
  const rad = (x: number, y: number, r: number, stops: [number, number][]) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    for (const [o, a] of stops) g.addColorStop(o, `rgba(255,255,255,${a})`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  rad(64, 64, 64, [[0, 1], [0.12, 0.72], [0.32, 0.27], [0.62, 0.07], [1, 0]]);
  // smoke: a few soft lobes
  for (const [x, y, r, a] of [[180, 70, 40, 0.36], [205, 58, 36, 0.34], [192, 48, 34, 0.3], [172, 52, 30, 0.26], [212, 78, 32, 0.24]] as const) rad(x, y, r, [[0, a], [0.6, a * 0.55], [1, 0]]);
  // ring with a bright outer lip
  c.save();
  c.translate(320, 64);
  const rg = c.createRadialGradient(0, 0, 38, 0, 0, 62);
  rg.addColorStop(0, 'rgba(255,255,255,0)');
  rg.addColorStop(0.7, 'rgba(255,255,255,.34)');
  rg.addColorStop(0.86, 'rgba(255,255,255,1)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = rg;
  c.fillRect(-64, -64, 128, 128);
  c.restore();
  // star flash
  c.save();
  c.translate(448, 64);
  for (let i = 0; i < 4; i++) {
    c.save();
    c.rotate((i * Math.PI) / 4);
    c.scale(1, i % 2 ? 0.05 : 0.09);
    const L = i % 2 ? 34 : 62;
    const g = c.createRadialGradient(0, 0, 0, 0, 0, L);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, L, 0, 7);
    c.fill();
    c.restore();
  }
  c.restore();
  rad(448, 64, 26, [[0, 1], [0.4, 0.5], [1, 0]]);
  // three claw marks sweeping one arc
  c.save();
  c.translate(96, 256);
  for (const [r, w, a, sp] of [[74, 7, 0.75, 0.92], [94, 13, 1, 1.12], [114, 7, 0.8, 0.86]] as const) {
    c.beginPath();
    const n = 34;
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        th = (u - 0.5) * 2 * sp;
      const rr = r + w * Math.sin(Math.PI * Math.pow(u, 0.7)) * 0.62;
      c.lineTo(Math.cos(th) * rr, Math.sin(th) * rr);
    }
    for (let i = n; i >= 0; i--) {
      const u = i / n,
        th = (u - 0.5) * 2 * sp;
      const rr = r - w * Math.sin(Math.PI * Math.pow(u, 0.7)) * 0.4;
      c.lineTo(Math.cos(th) * rr, Math.sin(th) * rr);
    }
    c.closePath();
    c.fillStyle = `rgba(255,255,255,${a})`;
    c.shadowColor = '#fff';
    c.shadowBlur = 9;
    c.fill();
  }
  c.restore();
  // spark streak, head on the right
  let g = c.createLinearGradient(256, 0, 384, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.86, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(258, 144);
  c.quadraticCurveTo(350, 136, 380, 144);
  c.quadraticCurveTo(350, 152, 258, 144);
  c.fill();
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(259, 176);
  c.quadraticCurveTo(278, 158, 301, 176);
  c.quadraticCurveTo(278, 194, 259, 176);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,.25)';
  c.beginPath();
  c.moveTo(260, 176);
  c.lineTo(298, 176);
  c.stroke();
  c.beginPath();
  c.moveTo(320, 163);
  c.bezierCurveTo(336, 172, 332, 190, 320, 190);
  c.bezierCurveTo(308, 190, 304, 172, 320, 163);
  c.fill();
  c.beginPath();
  c.moveTo(340, 176);
  c.lineTo(352, 163);
  c.lineTo(373, 178);
  c.lineTo(358, 197);
  c.closePath();
  c.fill();
  rad(400, 144, 15, [[0, 1], [0.45, 0.9], [0.62, 0.3], [1, 0]]);
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(432, 131);
  c.bezierCurveTo(446, 154, 442, 172, 432, 173);
  c.bezierCurveTo(422, 172, 418, 154, 432, 131);
  c.fill();
  // light shaft
  for (let y = 0; y < 180; y++) {
    const v = y / 180;
    const w = 26 + v * 34;
    const gg = c.createLinearGradient(320 - w, 0, 320 + w, 0);
    const a = Math.sin(Math.PI * Math.min(1, v * 1.02)) ** 0.8 * 0.5 * (1 - v * 0.55);
    gg.addColorStop(0, 'rgba(255,255,255,0)');
    gg.addColorStop(0.5, `rgba(255,255,255,${a})`);
    gg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gg;
    c.fillRect(256, 204 + y, 128, 1);
  }
  g = c.createLinearGradient(384, 0, 512, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  for (let y = 0; y < 32; y++) {
    c.globalAlpha = Math.sin((Math.PI * (y + 0.5)) / 32) ** 2;
    c.fillStyle = g;
    c.fillRect(384, 200 + y, 128, 1);
  }
  c.globalAlpha = 1;
  // a stalk with two leaves, rooted at the bottom of its cell
  c.strokeStyle = c.fillStyle = '#fff';
  c.lineWidth = 2.6;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(408, 327);
  c.bezierCurveTo(403, 300, 414, 268, 408, 240);
  c.stroke();
  for (const [x, y, dx, dy] of [[407, 304, -17, -15], [410, 290, 18, -17]]) {
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + dx * 0.25, y + dy * 1.15, x + dx, y + dy);
    c.quadraticCurveTo(x + dx * 0.95, y + dy * 0.1, x, y);
    c.fill();
  }
  // an open blossom seen a little from the side
  c.save();
  c.translate(470, 276);
  c.scale(1, 0.8);
  for (const [i, back] of [[0, 1], [1, 1], [4, 1], [2, 0], [3, 0]] as const) {
    c.save();
    c.rotate(-Math.PI / 2 + (i * Math.PI * 2) / 5);
    const p = c.createLinearGradient(3, 0, 32, 0);
    p.addColorStop(0, back ? '#c9d6d8' : '#e6ecea');
    p.addColorStop(1, '#ffffff');
    c.fillStyle = p;
    c.beginPath();
    c.moveTo(2, 0);
    c.bezierCurveTo(9, -14, 27, -15, 32, -2);
    c.bezierCurveTo(33, 0, 33, 0, 32, 2);
    c.bezierCurveTo(27, 15, 9, 14, 2, 0);
    c.fill();
    c.restore();
  }
  c.fillStyle = '#ffdf8e';
  c.beginPath();
  c.arc(0, 1, 6.4, 0, 7);
  c.fill();
  c.fillStyle = '#fff6d4';
  c.beginPath();
  c.arc(-1.4, -1, 3, 0, 7);
  c.fill();
  c.restore();
  const source = Texture.from(cv).source;
  const out = {} as Record<Stamp, Texture>;
  for (const k of Object.keys(CELL) as Stamp[]) out[k] = new Texture({ source, frame: new Rectangle(...CELL[k]) });
  return out;
}

interface Bit {
  s: Sprite; on: boolean; vx: number; vy: number; g: number; drag: number; t: number; life: number; a: number; s0: number; s1: number; vr: number; aim: boolean; ease: number; sway: number; sx: number; turn: number;
}
export interface BitOpt {
  vx?: number; vy?: number; g?: number; drag?: number; life?: number; a?: number; s0?: number; s1?: number; rot?: number; vr?: number; aim?: boolean; tint?: number; ease?: number; sway?: number; flat?: number; add?: boolean; wait?: number;
}
export class Fx {
  readonly add = new Container();
  readonly mix = new Container();
  private bits: Bit[] = [];
  private next = 0;
  private mixBits: Bit[] = [];
  private nextMix = 0;
  constructor(n = 420) {
    this.add.blendMode = 'add';
    for (let i = 0; i < n; i++) this.bits.push(this.make(this.add));
    for (let i = 0; i < n / 2; i++) this.mixBits.push(this.make(this.mix));
  }
  private make(parent: Container): Bit {
    const s = new Sprite(stamp('dot'));
    s.anchor.set(0.5);
    s.visible = false;
    parent.addChild(s);
    return { s, on: false, vx: 0, vy: 0, g: 0, drag: 0, t: 0, life: 1, a: 1, s0: 1, s1: 1, vr: 0, aim: false, ease: 1, sway: 0, sx: 1, turn: 0 };
  }
  put(kind: Stamp, x: number, y: number, o: BitOpt = {}) {
    const mix = o.add === false;
    const pool = mix ? this.mixBits : this.bits;
    const b = pool[mix ? (this.nextMix = (this.nextMix + 1) % pool.length) : (this.next = (this.next + 1) % pool.length)];
    b.on = true;
    b.s.texture = stamp(kind);
    if (kind === 'claw') b.s.anchor.set(0.375, 0.5);
    else b.s.anchor.set(kind === 'spark' ? 0.8 : 0.5, 0.5);
    b.s.position.set(x, y);
    b.s.tint = o.tint ?? 0xffffff;
    b.s.rotation = o.rot ?? 0;
    b.vx = o.vx ?? 0;
    b.vy = o.vy ?? 0;
    b.g = o.g ?? 0;
    b.drag = o.drag ?? 0;
    b.life = o.life ?? 0.5;
    b.t = -(o.wait ?? 0);
    b.a = o.a ?? 1;
    b.s0 = o.s0 ?? 1;
    b.s1 = o.s1 ?? b.s0;
    b.vr = o.vr ?? 0;
    b.aim = o.aim ?? false;
    // A drop is painted hanging, so its round end has to lead the way.
    b.turn = kind === 'drop' ? -Math.PI / 2 : 0;
    b.ease = o.ease ?? 1;
    b.sway = o.sway ?? 0;
    b.sx = o.flat ?? 1;
    b.s.visible = b.t >= 0;
    b.s.alpha = 0;
    b.s.scale.set(b.s0 * b.sx, b.s0);
    return b.s;
  }
  step(dt: number) {
    for (const pool of [this.bits, this.mixBits])
      for (const b of pool) {
        if (!b.on) continue;
        b.t += dt;
        if (b.t < 0) continue;
        if (b.t >= b.life) {
          b.on = b.s.visible = false;
          continue;
        }
        const u = b.t / b.life;
        const k = Math.exp(-b.drag * dt);
        b.vx *= k;
        b.vy = b.vy * k + b.g * dt;
        b.s.x += (b.vx + (b.sway ? Math.sin(b.t * 2.6 + b.life * 9) * b.sway : 0)) * dt;
        b.s.y += b.vy * dt;
        if (b.aim) b.s.rotation = Math.atan2(b.vy, b.vx) + b.turn;
        else b.s.rotation += b.vr * dt;
        const e = 1 - Math.pow(1 - u, 2.2);
        const z = b.s0 + (b.s1 - b.s0) * e;
        b.s.scale.set(z * b.sx, z);
        const fin = Math.min(1, u * 14);
        b.s.alpha = b.a * fin * Math.pow(1 - u, b.ease);
        b.s.visible = true;
      }
  }
  clear() {
    for (const pool of [this.bits, this.mixBits]) for (const b of pool) b.on = b.s.visible = false;
  }
  burst(kind: Stamp, x: number, y: number, n: number, v: number, o: BitOpt & { from?: number; spread?: number } = {}) {
    const from = o.from ?? 0,
      spread = o.spread ?? Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = from + (Math.random() - 0.5) * spread;
      const q = v * (0.35 + Math.random() * 0.85);
      const z = 0.65 + Math.random() * 0.7;
      this.put(kind, x, y, { ...o, vx: Math.cos(a) * q + (o.vx ?? 0), vy: Math.sin(a) * q + (o.vy ?? 0), s0: (o.s0 ?? 1) * z, s1: (o.s1 ?? 0) * z, life: (o.life ?? 0.5) * (0.6 + Math.random() * 0.7), rot: Math.random() * 6.3 });
    }
  }
}
