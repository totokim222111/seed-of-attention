import { Rng } from '../core/math';
import { N_ACT } from './actions';
import { Net, Z } from './net';

/** The habit part of the mind. It is small enough to learn on any phone while the cat sleeps. */
const H = 96;
export const HEAD = Z * H + H + H * N_ACT + N_ACT;
export const headOf = (n: Net) => {
  const o = n.L[5].w.byteOffset / 4 - n.flat.byteOffset / 4;
  return n.flat.subarray(o, o + HEAD);
};

export interface Lesson {
  z: Float32Array;
  act: number;
  /** How strongly to believe it. What the player showed counts more than what was dreamt. */
  w: number;
}

/** Adam on the policy head only. The encoder and the world model stay as they are. */
export class Tutor {
  private m = new Float32Array(HEAD);
  private v = new Float32Array(HEAD);
  private g = new Float32Array(HEAD);
  private t = 0;
  private h = new Float32Array(H);
  private s = new Float32Array(H);
  private y = new Float32Array(N_ACT);
  private back = new Float32Array(H);
  constructor(readonly net: Net, private rng = new Rng(5)) {}

  /** One pass over `n` lessons drawn from the list. Returns the mean surprise. */
  step(from: Lesson[], n = 64, lr = 2e-3, decay = 1e-4): number {
    const p = headOf(this.net),
      { g, h, s, y, back } = this;
    g.fill(0);
    const w1 = 0,
      b1 = Z * H,
      w2 = b1 + H,
      b2 = w2 + H * N_ACT;
    let loss = 0,
      mass = 0;
    for (let k = 0; k < n; k++) {
      const q = from[this.rng.int(from.length)],
        z = q.z;
      for (let j = 0; j < H; j++) {
        let a = p[b1 + j];
        const o = w1 + j * Z;
        for (let i = 0; i < Z; i++) a += p[o + i] * z[i];
        s[j] = 1 / (1 + Math.exp(-a));
        h[j] = a * s[j];
        // derivative of x * sigmoid(x)
        s[j] = s[j] + a * s[j] * (1 - s[j]);
      }
      let mx = -1e9;
      for (let a = 0; a < N_ACT; a++) {
        let v = p[b2 + a];
        const o = w2 + a * H;
        for (let j = 0; j < H; j++) v += p[o + j] * h[j];
        y[a] = v;
        if (v > mx) mx = v;
      }
      let sum = 0;
      for (let a = 0; a < N_ACT; a++) sum += y[a] = Math.exp(y[a] - mx);
      back.fill(0);
      loss -= Math.log(y[q.act] / sum + 1e-9) * q.w;
      mass += q.w;
      for (let a = 0; a < N_ACT; a++) {
        const e = (y[a] / sum - (a === q.act ? 0.96 : 0.04 / (N_ACT - 1))) * q.w;
        g[b2 + a] += e;
        const o = w2 + a * H;
        for (let j = 0; j < H; j++) {
          g[o + j] += e * h[j];
          back[j] += e * p[o + j];
        }
      }
      for (let j = 0; j < H; j++) {
        const e = back[j] * s[j];
        g[b1 + j] += e;
        const o = w1 + j * Z;
        for (let i = 0; i < Z; i++) g[o + i] += e * z[i];
      }
    }
    this.t++;
    const c1 = 1 - Math.pow(0.9, this.t),
      c2 = 1 - Math.pow(0.999, this.t);
    for (let i = 0; i < HEAD; i++) {
      const d = g[i] / Math.max(1e-6, mass);
      this.m[i] = 0.9 * this.m[i] + 0.1 * d;
      this.v[i] = 0.999 * this.v[i] + 0.001 * d * d;
      p[i] -= lr * ((this.m[i] / c1) / (Math.sqrt(this.v[i] / c2) + 1e-8) + decay * p[i]);
    }
    return loss / Math.max(1e-6, mass);
  }
}

/** A head that has never been taught anything. */
export function blankHead(net: Net, seed = 11) {
  const r = new Rng(seed),
    p = headOf(net);
  for (let i = 0; i < HEAD; i++) p[i] = 0;
  for (let i = 0; i < Z * H; i++) p[i] = (r.gauss() * 1.2) / Math.sqrt(Z);
  for (let i = 0; i < H * N_ACT; i++) p[Z * H + H + i] = (r.gauss() * 0.4) / Math.sqrt(H);
}
