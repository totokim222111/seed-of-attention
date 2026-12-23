import { Container, Rectangle, Sprite, Texture } from 'pixi.js';

/** Every particle and flash comes from one hand drawn atlas, so hundreds of them stay in a single draw call. */
export type Stamp = 'glow' | 'spark' | 'leaf' | 'petal' | 'smoke' | 'ring' | 'claw' | 'star' | 'shard' | 'dot' | 'drop' | 'shaft' | 'trail' | 'stem' | 'bloom' | 'reed' | 'bell' | 'bud' | 'star5' | 'swell';
const CELL: Record<Stamp, [number, number, number, number]> = {
  glow: [0, 0, 128, 128], smoke: [128, 0, 128, 128], ring: [256, 0, 128, 128], star: [384, 0, 128, 128], claw: [0, 128, 256, 256],
  spark: [256, 128, 128, 32], leaf: [256, 160, 48, 32], petal: [304, 160, 32, 32], shard: [336, 160, 40, 40], dot: [384, 128, 32, 32], drop: [416, 128, 32, 48], shaft: [256, 204, 128, 180], trail: [384, 200, 128, 32],
  stem: [386, 236, 44, 92], bloom: [434, 236, 72, 72], reed: [0, 386, 60, 120], bell: [64, 386, 88, 96], bud: [156, 386, 60, 76], star5: [220, 386, 84, 84], swell: [308, 388, 200, 120],
};
const lerpN = (a: number, b: number, u: number) => a + (b - a) * u;
let stamps: Record<Stamp, Texture> | null = null;
export function stamp(n: Stamp): Texture {
  if (!stamps) stamps = bake();
  return stamps[n];
}
function bake() {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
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
  // The push of something heavy along the ground: two crests running apart under a thin veil. Its middle line is the ground.
  for (const [k, w, a] of [[1, 9, 0.9], [0.9, 16, 0.26]] as const) {
    const n = 48;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI,
        t2 = ((i + 1) / n) * Math.PI;
      const low = Math.abs(Math.cos((th + t2) / 2)) ** 2.2;
      c.strokeStyle = `rgba(255,255,255,${a * (0.1 + 0.9 * low) * Math.min(1, Math.sin((th + t2) / 2) * 7)})`;
      c.lineWidth = w * (0.22 + 0.78 * low);
      c.beginPath();
      c.moveTo(408 - Math.cos(th) * 90 * k, 448 - Math.sin(th) * 52 * k);
      c.lineTo(408 - Math.cos(t2) * 90 * k, 448 - Math.sin(t2) * 52 * k);
      c.stroke();
    }
  }
  // -- plants. They are tinted later, so only light and shade are painted here: dark at the root, light toward the bloom.
  const shade = (x0: number, y0: number, x1: number, y1: number, a: string, b: string, m?: string) => {
    const q = c.createLinearGradient(x0, y0, x1, y1);
    q.addColorStop(0, a);
    if (m) q.addColorStop(0.5, m);
    q.addColorStop(1, b);
    return q;
  };
  /** A leaf in two halves, one of them turned from the light. */
  const leafOf = (x: number, y: number, dx: number, dy: number, fat: number) => {
    const l = Math.hypot(dx, dy),
      nx = -dy / l,
      ny = dx / l;
    for (const side of [1, -1]) {
      const up = ny * side < 0;
      c.fillStyle = up ? shade(x, y, x + dx, y + dy, '#6d7472', '#ffffff') : shade(x, y, x + dx, y + dy, '#3e4644', '#9aa5a2');
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + dx * 0.42 + nx * fat * side, y + dy * 0.42 + ny * fat * side, x + dx, y + dy);
      c.quadraticCurveTo(x + dx * 0.5, y + dy * 0.5, x, y);
      c.fill();
    }
  };
  const stalk = (pts: [number, number][], w0: number, w1: number) => {
    const [a, b, d, e] = pts;
    const at = (u: number): [number, number] => {
      const v = 1 - u;
      return [v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * d[0] + u * u * u * e[0], v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * d[1] + u * u * u * e[1]];
    };
    const n = 26;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = at(i / n),
        [x1, y1] = at((i + 1) / n);
      const u = i / (n - 1);
      const v = Math.round(lerpN(70, 225, u));
      c.strokeStyle = `rgb(${v},${v + 6},${v + 4})`;
      c.lineWidth = lerpN(w0, w1, u);
      c.beginPath();
      c.moveTo(x0, y0);
      c.lineTo(x1, y1);
      c.stroke();
    }
  };
  c.lineCap = 'round';
  stalk([[408, 327], [403, 300], [414, 268], [408, 240]], 3.6, 1.9);
  leafOf(407, 312, -18, -19, 8);
  leafOf(410, 299, 17, -20, 7.5);
  leafOf(408, 279, -11, -13, 5);
  // a second plant: long blades, one of them bent over
  stalk([[30, 505], [27, 470], [36, 430], [31, 390]], 3.8, 1.9);
  for (const [bx, by, mx, my, ex, ey, w] of [[28, 505, 10, 470, 7, 428, 5], [32, 505, 47, 474, 55, 446, 5], [30, 505, 20, 480, 21, 452, 4]]) {
    c.fillStyle = shade(bx, by, ex, ey, '#4a5250', '#eef4f1');
    c.beginPath();
    c.moveTo(bx - w / 2, by);
    c.quadraticCurveTo(mx - w / 2, my, ex, ey);
    c.quadraticCurveTo(mx + w / 2, my + 3, bx + w / 2, by);
    c.fill();
  }
  /** One petal pointing to the right: shaded where it leaves the heart, a crease down its middle, a thin bright lip. */
  const petalOf = (len: number, wide: number, back: boolean) => {
    const q = c.createLinearGradient(2, 0, len, 0);
    q.addColorStop(0, back ? '#5d6c74' : '#7d8d94');
    q.addColorStop(0.42, back ? '#a9bac0' : '#d3dfe2');
    q.addColorStop(1, back ? '#d7e3e6' : '#ffffff');
    c.fillStyle = q;
    c.beginPath();
    c.moveTo(1, 0);
    c.bezierCurveTo(len * 0.26, -wide, len * 0.84, -wide * 1.08, len, -1.6);
    c.quadraticCurveTo(len * 0.95, 0, len, 1.6);
    c.bezierCurveTo(len * 0.84, wide * 1.08, len * 0.26, wide, 1, 0);
    c.fill();
    c.strokeStyle = 'rgba(58,78,88,.5)';
    c.lineWidth = 0.9;
    c.stroke();
    c.strokeStyle = 'rgba(70,96,108,.42)';
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(4, 0);
    c.quadraticCurveTo(len * 0.5, back ? 1.4 : -1.4, len * 0.8, 0);
    c.stroke();
  };
  const heart = (x: number, y: number, r: number) => {
    const q = c.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r);
    q.addColorStop(0, '#fff8dc');
    q.addColorStop(0.5, '#ffd67c');
    q.addColorStop(1, '#a8702e');
    c.fillStyle = q;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  };
  // an open blossom seen a little from the side
  c.save();
  c.translate(470, 276);
  c.scale(1, 0.78);
  for (const [i, back] of [[0, 1], [1, 1], [4, 1], [2, 0], [3, 0]] as const) {
    c.save();
    c.rotate(-Math.PI / 2 + (i * Math.PI * 2) / 5 + (i % 2 ? 0.07 : -0.05));
    petalOf(i === 0 ? 30 : 33, back ? 11.5 : 13, !!back);
    c.restore();
  }
  heart(0, 1, 6);
  c.restore();
  // a wide star with six narrow petals
  c.save();
  c.translate(262, 430);
  c.scale(1, 0.7);
  for (const [i, back] of [[0, 1], [1, 1], [5, 1], [2, 0], [4, 0], [3, 0]] as const) {
    c.save();
    c.rotate(-Math.PI / 2 + (i * Math.PI) / 3);
    petalOf(38, 8.4, !!back);
    c.restore();
  }
  heart(0, 1, 5);
  c.restore();
  // a bell that hangs from the end of its stalk
  c.save();
  c.translate(108, 392);
  c.strokeStyle = '#a7b4b1';
  c.lineWidth = 2.2;
  c.beginPath();
  c.moveTo(0, 44);
  c.quadraticCurveTo(2, 6, 18, 8);
  c.stroke();
  c.translate(20, 8);
  c.rotate(-0.16);
  c.fillStyle = shade(-16, 0, 18, 0, '#7e9097', '#c9d8dc', '#ffffff');
  c.beginPath();
  c.moveTo(-4, 0);
  c.bezierCurveTo(-13, 4, -12, 24, -20, 36);
  c.quadraticCurveTo(-13, 34, -10, 40);
  c.quadraticCurveTo(-5, 33, 0, 41);
  c.quadraticCurveTo(5, 33, 10, 40);
  c.quadraticCurveTo(13, 34, 20, 36);
  c.bezierCurveTo(12, 24, 13, 4, 4, 0);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(62,84,94,.45)';
  c.lineWidth = 1;
  c.stroke();
  for (const x of [-5.5, 0, 5.5]) {
    c.beginPath();
    c.moveTo(x * 0.4, 4);
    c.quadraticCurveTo(x * 1.1, 18, x * 1.7, 33);
    c.stroke();
  }
  heart(0, 42, 3.4);
  c.restore();
  // a bud that has only begun to open
  c.save();
  c.translate(186, 440);
  for (const [r, back] of [[-0.42, 1], [0.42, 1], [-0.1, 0], [0.14, 0]] as const) {
    c.save();
    c.rotate(-Math.PI / 2 + r);
    petalOf(34, 8.5, !!back);
    c.restore();
  }
  c.fillStyle = shade(0, -8, 0, 6, '#c2cfcb', '#59625f');
  c.beginPath();
  c.moveTo(-7, -7);
  c.quadraticCurveTo(0, 1, 7, -7);
  c.quadraticCurveTo(7, 6, 0, 7);
  c.quadraticCurveTo(-7, 6, -7, -7);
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
