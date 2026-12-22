import { Rng } from '../core/math';
import type { Sim } from '../core/sim';
import { isJump, legal, N_ACT } from './actions';
import { encode, imagine, Net, policy, SENSE, sense, Z } from './net';
import { observe, OBS } from './obs';

export interface Thought {
  act: number;
  /** Imagined futures, relative to the body, for drawing. */
  dreams: { pts: [number, number][]; score: number }[];
  risk: number;
  sure: number;
}
const sig = (x: number) => 1 / (1 + Math.exp(-x));

/**
 * Choosing: the taught policy proposes, the world model imagines each proposal a second ahead,
 * and the least painful, most promising future wins.
 */
export class Mind {
  obs = new Float32Array(OBS);
  z = new Float32Array(Z);
  held = false;
  rng = new Rng(99);
  /** 0 = habit only, 1 = habit and imagination */
  plan = 1;
  /** After a fall the cat dares to choose differently, so it does not repeat one mistake forever. */
  daring = 0;
  /** How far the cat follows its own doubt. At 0 it always takes its strongest habit, at 1 it acts exactly as unsure as it learned to be. */
  temper = 1;
  /** Second thoughts: how many other impulses are weighed against the first. */
  looks = 2;
  /**
   * How much an impulse counts by itself, against what imagination says about it. With less, imagination irons out what the player
   * taught and every cat runs alike. With more, a clumsy cat stops getting anywhere.
   */
  gut = 0.2;
  rows = 12;
  depth = 7;
  constructor(public net: Net) {}
  reset() {
    this.held = false;
  }
  think(s: Sim, who: number, goal?: { x: number; y: number } | null, draw = false): Thought {
    observe(s, who, this.held, this.obs, goal);
    encode(this.net, this.obs, this.z);
    const ok = legal(s, who);
    const lg = new Float32Array(N_ACT);
    policy(this.net, this.z, 1, lg);
    let mx = -1e9;
    for (let i = 0; i < N_ACT; i++) {
      if (!ok[i]) lg[i] = -1e9;
      if (lg[i] > mx) mx = lg[i];
    }
    const p = new Float32Array(N_ACT);
    let sum = 0;
    for (let i = 0; i < N_ACT; i++) sum += p[i] = Math.exp(lg[i] - mx);
    const order = Array.from(p, (v, i) => ({ i, p: v / sum })).sort((a, b) => b.p - a.p);
    let act = order[0].i;
    let heads = order.filter((q) => q.p > 0.04).slice(0, 4);
    if (this.temper > 0) {
      const w = order.map((q) => Math.pow(q.p, 1 / this.temper));
      const all = w.reduce((t, v) => t + v, 0);
      const draw = () => {
        let u = this.rng.next() * all;
        for (let i = 0; i < w.length; i++) if ((u -= w[i]) <= 0) return order[i];
        return order[0];
      };
      const first = draw();
      act = first.i;
      heads = [first];
      for (let i = 0; i < this.looks; i++) {
        const q = draw();
        if (!heads.includes(q)) heads.push(q);
      }
    }
    const out: Thought = { act, dreams: [], risk: 0, sure: order[0].p };
    if (this.plan > 0) {
      if (heads.length > 1 || draw) {
        const R = this.rows,
          z = new Float32Array(Z * R),
          nz = new Float32Array(Z * R),
          acts = new Int32Array(R),
          first = new Int32Array(R),
          score = new Float32Array(R),
          px = new Float32Array(R),
          py = new Float32Array(R),
          sn = new Float32Array(SENSE * R),
          pl = new Float32Array(N_ACT * R);
        const tracks: [number, number][][] = Array.from({ length: R }, () => []);
        for (let r = 0; r < R; r++) {
          z.set(this.z, r * Z);
          first[r] = acts[r] = heads[r % heads.length].i;
        }
        let alive = 1;
        for (let d = 0; d < this.depth; d++) {
          imagine(this.net, z, acts, R, nz);
          sense(this.net, nz, R, sn);
          for (let r = 0; r < R; r++) {
            score[r] -= sig(sn[r * SENSE + 1]) * 1.1 * alive;
            px[r] += sn[r * SENSE + 2] * 60;
            py[r] += sn[r * SENSE + 3] * 60;
            if (draw) tracks[r].push([px[r], py[r]]);
            if (d === this.depth - 1) score[r] += sn[r * SENSE] * 1.4;
          }
          alive *= 0.93;
          z.set(nz);
          if (d < this.depth - 1) {
            policy(this.net, z, R, pl);
            for (let r = 0; r < R; r++) {
              let m = -1e9;
              for (let i = 0; i < N_ACT; i++) m = Math.max(m, pl[r * N_ACT + i]);
              let t = 0;
              const T = r < heads.length ? 0.25 : 0.8;
              for (let i = 0; i < N_ACT; i++) t += Math.exp((pl[r * N_ACT + i] - m) / T);
              let u = this.rng.next() * t,
                k = 0;
              for (; k < N_ACT - 1; k++) if ((u -= Math.exp((pl[r * N_ACT + k] - m) / T)) <= 0) break;
              acts[r] = k;
            }
          }
        }
        let best = -1e9;
        for (const h of heads) {
          let m = 0,
            c = 0;
          for (let r = 0; r < R; r++)
            if (first[r] === h.i) {
              m += score[r];
              c++;
            }
          const v = m / Math.max(1, c) + this.gut * Math.log(h.p + 1e-3) + (this.daring > 0 ? this.rng.gauss() * this.daring : 0);
          if (v > best) {
            best = v;
            act = h.i;
          }
        }
        if (draw) out.dreams = tracks.map((pts, r) => ({ pts, score: score[r] + (first[r] === act ? 1 : 0) }));
      }
    }
    out.act = act;
    this.held = isJump(act);
    return out;
  }
}
