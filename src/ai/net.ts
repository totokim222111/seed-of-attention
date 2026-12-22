import { Rng } from '../core/math';
import { N_ACT } from './actions';
import { OBS } from './obs';

/**
 * The cat's mind.
 *   encoder    what is around me        128 -> 192 -> 128 -> 64
 *   predictor  what happens if I do a   (64 + action) -> 160 -> 64, residual (joint-embedding prediction)
 *   policy     what I was taught to do  64 -> 96 -> 18
 *   sense      value, hurt, dx, dy, ground read from the same latent  64 -> 80 -> 6
 */
export const Z = 64;
export const SENSE = 6;
export const LAYERS: { name: string; i: number; o: number }[] = [
  { name: 'e1', i: OBS, o: 192 }, { name: 'e2', i: 192, o: 128 }, { name: 'e3', i: 128, o: Z },
  { name: 'p1', i: Z + N_ACT, o: 160 }, { name: 'p2', i: 160, o: Z },
  { name: 'a1', i: Z, o: 96 }, { name: 'a2', i: 96, o: N_ACT },
  { name: 'v1', i: Z, o: 80 }, { name: 'v2', i: 80, o: SENSE },
];
export const N_PARAM = LAYERS.reduce((s, l) => s + l.i * l.o + l.o, 0);
export interface Layer {
  i: number;
  o: number;
  w: Float32Array;
  b: Float32Array;
}

export class Net {
  readonly flat: Float32Array;
  readonly L: Layer[] = [];
  constructor(weights?: Float32Array) {
    this.flat = weights ? new Float32Array(weights) : new Float32Array(N_PARAM);
    let p = 0;
    for (const l of LAYERS) {
      this.L.push({ i: l.i, o: l.o, w: this.flat.subarray(p, p + l.i * l.o), b: this.flat.subarray(p + l.i * l.o, p + l.i * l.o + l.o) });
      p += l.i * l.o + l.o;
    }
    if (!weights) {
      const r = new Rng(7);
      for (const l of this.L) for (let k = 0; k < l.w.length; k++) l.w[k] = (r.gauss() * 1.2) / Math.sqrt(l.i);
    }
  }
}
const buf: Record<string, Float32Array> = {};
const B = (k: string, n: number) => (buf[k] ??= new Float32Array(n));

export function linear(l: Layer, x: Float32Array, y: Float32Array, rows = 1) {
  const { i: I, o: O, w, b } = l;
  for (let r = 0; r < rows; r++) {
    const xo = r * I,
      yo = r * O;
    for (let o = 0; o < O; o++) {
      let s = b[o];
      const k = o * I;
      let i = 0;
      for (; i + 3 < I; i += 4) s += w[k + i] * x[xo + i] + w[k + i + 1] * x[xo + i + 1] + w[k + i + 2] * x[xo + i + 2] + w[k + i + 3] * x[xo + i + 3];
      for (; i < I; i++) s += w[k + i] * x[xo + i];
      y[yo + o] = s;
    }
  }
}
export function norm(x: Float32Array, n: number, rows = 1) {
  for (let r = 0; r < rows; r++) {
    const o = r * n;
    let m = 0;
    for (let i = 0; i < n; i++) m += x[o + i];
    m /= n;
    let v = 0;
    for (let i = 0; i < n; i++) v += (x[o + i] - m) ** 2;
    const s = 1 / Math.sqrt(v / n + 1e-5);
    for (let i = 0; i < n; i++) x[o + i] = (x[o + i] - m) * s;
  }
}
export function silu(x: Float32Array, n: number) {
  for (let i = 0; i < n; i++) x[i] = x[i] / (1 + Math.exp(-x[i]));
}

export function encode(n: Net, o: Float32Array, z = new Float32Array(Z)): Float32Array {
  const a = B('e1', 192),
    b = B('e2', 128);
  linear(n.L[0], o, a);
  norm(a, 192);
  silu(a, 192);
  linear(n.L[1], a, b);
  norm(b, 128);
  silu(b, 128);
  linear(n.L[2], b, z);
  norm(z, Z);
  return z;
}
/** Imagine the next moment for `rows` latents at once. */
export function imagine(n: Net, z: Float32Array, act: ArrayLike<number>, rows: number, out: Float32Array) {
  const W = Z + N_ACT;
  const x = B('p' + rows, W * rows),
    h = B('ph' + rows, 160 * rows),
    y = B('py' + rows, Z * rows);
  x.fill(0);
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < Z; i++) x[r * W + i] = z[r * Z + i];
    x[r * W + Z + act[r]] = 1;
  }
  linear(n.L[3], x, h, rows);
  norm(h, 160, rows);
  silu(h, 160 * rows);
  linear(n.L[4], h, y, rows);
  for (let i = 0; i < Z * rows; i++) out[i] = z[i] + y[i];
  norm(out, Z, rows);
}
export function policy(n: Net, z: Float32Array, rows: number, out: Float32Array) {
  const h = B('a' + rows, 96 * rows);
  linear(n.L[5], z, h, rows);
  silu(h, 96 * rows);
  linear(n.L[6], h, out, rows);
}
export function sense(n: Net, z: Float32Array, rows: number, out: Float32Array) {
  const h = B('v' + rows, 80 * rows);
  linear(n.L[7], z, h, rows);
  silu(h, 80 * rows);
  linear(n.L[8], h, out, rows);
}
