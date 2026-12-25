import { GATE_KINDS, type GateKind } from '../core/course';
import type { Ev, Sim } from '../core/sim';
import { isBash, isDash, isHit, isJump, N_ACT } from './actions';

/**
 * The hand that teaches. Dreams look for ways through new gates, but they walk those ways the way the player would:
 * as often late, as fond of dashing, as patient. So two players raise two different cats.
 */
export interface Hand {
  /** Share of presses that come too late, by skill. 0 is a hand that never misses. */
  miss: Record<GateKind, number>;
  /** What each decision costs while looking for a way. Below 1 the player likes it, above 1 the player avoids it. */
  toll: number[];
}
/** What was counted while the player played. Older moments fade, so a player who gets better teaches better. */
export interface Trace {
  /** Leaps, dashes and exchanges that mattered, and how many of them went wrong. */
  tries: Record<GateKind, number>;
  slips: Record<GateKind, number>;
  /** Tenths of a second spent moving, and how they were spent. */
  moves: number;
  still: number;
  jump: number;
  /** Dashing only counts from the day it was learned. */
  dashable: number;
  dash: number;
}
const same = (v: number) => Object.fromEntries(GATE_KINDS.map((k) => [k, v])) as Record<GateKind, number>;
export const newTrace = (): Trace => ({ tries: same(0), slips: same(0), moves: 0, still: 0, jump: 0, dashable: 0, dash: 0 });
const tolls = (still: number, dash: number, jump: number) => Array.from({ length: N_ACT }, (_, i) => (i === 0 ? still : isDash(i) ? dash : isJump(i) ? jump : 1));
export const plainHand = (miss = 0): Hand => ({ miss: same(miss), toll: tolls(1.15, 1, 1) });

/** Which skill a decision asks for, seen from the body that is about to do it. */
export function skillOf(s: Sim, a: number): GateKind | null {
  const b = s.actors[0];
  if (isDash(a)) return 'dash';
  if (isBash(a)) return 'bash';
  if (isHit(a)) return 'fight';
  if (!isJump(a)) return null;
  return b.ground ? 'hop' : b.wall ? 'wall' : 'double';
}

const LEAP: Record<string, GateKind> = { jump: 'hop', double: 'double', walljump: 'wall', bash: 'bash', dash: 'dash' };

/** Watches one body play and keeps the count. Runs the same in the game and in tests. */
export class Watch {
  private chain = new Set<GateKind>();
  private last: GateKind = 'hop';
  private x = 0;
  private y = 0;
  private t0 = 0;
  private landed = -9;
  private rest = 0;
  /** The leap was meant to lead somewhere. */
  private aimed = false;
  /** A swing at something close that has not touched it yet. */
  private swung = false;
  private sim: Sim | null = null;
  constructor(readonly t: Trace) {}
  /** Another place, another clock. */
  private enter(sim: Sim) {
    if (sim === this.sim) return;
    this.sim = sim;
    this.chain.clear();
    this.aimed = this.swung = false;
    this.t0 = this.landed = -9;
    this.rest = 0;
  }
  private add(k: GateKind, tries: number, slips = 0) {
    const { t } = this;
    t.tries[k] += tries;
    t.slips[k] += slips;
    if (t.tries[k] > 160) {
      t.tries[k] *= 0.75;
      t.slips[k] *= 0.75;
    }
  }
  /** A leap is over. One that was meant to lead somewhere and came back down on the spot is a small mistake. */
  private settle(x: number, y: number, time: number) {
    if (Math.abs(x - this.x) > 110 || Math.abs(y - this.y) > 70) {
      for (const k of this.chain) this.add(k, 1);
      this.landed = time;
    } else if (this.aimed && this.chain.size && Math.abs(x - this.x) < 60 && Math.abs(y - this.y) < 40) this.add(this.last, 0.5, 0.2);
    this.chain.clear();
    this.aimed = false;
  }
  private whiff() {
    if (this.swung) this.add('fight', 0.34, 0.17);
    this.swung = false;
  }
  event(e: Ev, sim: Sim) {
    this.enter(sim);
    const k = LEAP[e.t];
    if (k) {
      if (!this.chain.size) {
        this.x = e.x;
        this.y = e.y;
        this.t0 = sim.time;
      }
      this.chain.add(k);
      this.last = k;
    } else if (e.t === 'land') this.settle(e.x, e.y, sim.time);
    else if (e.t === 'swing') {
      this.whiff();
      const b = sim.boss;
      this.swung = sim.enemies.some((q) => q.hp > 0 && Math.hypot(q.x - e.x, q.y - e.y) < 260) || (!!b && sim.bossOn && b.hp > 0 && Math.hypot(b.x - e.x, b.y - e.y) < b.rx + 220);
    } else if (e.t === 'hit' || (e.t === 'kill' && e.b) || e.t === 'boss-hit' || e.t === 'clink' || e.t === 'chip') {
      // The blow that fells a foe is told as a kill instead of a hit. A foe that fell into the dark was not struck.
      if (this.swung) this.add('fight', 0.34);
      this.swung = false;
    }
    else if (e.t === 'fallen' || (e.t === 'hurt' && e.s === 'beam')) {
      const fresh = sim.time - this.landed < 0.5;
      const what = e.t === 'hurt' && sim.skills.dash ? 'dash' : this.chain.size || fresh ? this.last : 'hop';
      this.add(what, fresh && !this.chain.size ? 0 : 1, 1);
      this.chain.clear();
      this.landed = -9;
    } else if (e.t === 'hurt') {
      this.add('fight', 1, 1);
      this.chain.clear();
    }
  }
  /** One decision, read back from the buttons. */
  move(act: number, sim: Sim) {
    this.enter(sim);
    const a = sim.actors[0],
      { t } = this;
    if (this.chain.size && a.ground && a.dashT <= 0 && sim.time - this.t0 > 0.25) this.settle(a.x, a.y, sim.time);
    if (this.chain.size && (act === 3 || act === 4 || isDash(act) || isBash(act))) this.aimed = true;
    this.rest = act === 0 ? this.rest + 1 : 0;
    // Someone reading or drinking tea is not teaching patience.
    if (this.rest > 12) return;
    t.moves++;
    if (act === 0) t.still++;
    if (isJump(act)) t.jump++;
    if (sim.skills.dash) {
      t.dashable++;
      if (isDash(act)) t.dash++;
    }
    if (t.moves > 2400) for (const k of ['moves', 'still', 'jump', 'dashable', 'dash'] as const) t[k] *= 0.75;
  }
}

/** Straight lines between measured points. */
const curve = (x: number, p: readonly (readonly [number, number])[]) => {
  if (x <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (x <= p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (x - p[i - 1][0])) / (p[i][0] - p[i - 1][0]);
  return p[p.length - 1][1];
};
const LEAPS: GateKind[] = ['hop', 'double', 'wall', 'bash', 'dash'];
/** Share of leaps or blows that went wrong. A leap seen only a few times is judged by how the player leaps in general. */
export function slipOf(t: Trace, k: GateKind): number {
  if (k === 'fight') return (t.slips.fight + 4.5) / (t.tries.fight + 10);
  let n = 25,
    bad = 0.3;
  for (const q of LEAPS) {
    n += t.tries[q];
    bad += t.slips[q];
  }
  return k === 'mix' ? bad / n : (t.slips[k] + (25 * bad) / n) / (t.tries[k] + 25);
}
/**
 * How late the hand is in dreams, chosen so that a steadier hand raises a surer cat at every level, and even the least steady one
 * raises a cat that does better than one nobody taught.
 * It has to be later than the count alone says, because a cat that learns from many ways averages single stumbles out.
 * A real journey is less kind than practice gates: there a steady hand goes wrong in 1 or 2 leaps of 100, a usual one in 4,
 * a clumsy one in 9, and one skill alone may be at 15. The curve has to stay on the rise over all of that. When it was full at
 * 5%, nearly everybody raised the same clumsy cat. Measured with `npm run check:players` and `npm run check:players -- journeys 6`.
 */
const LEAP_MISS = [[0.003, 0], [0.012, 0.08], [0.025, 0.14], [0.05, 0.22], [0.08, 0.42], [0.12, 0.56], [0.2, 0.66]] as const;
const FIGHT_MISS = [[0.24, 0], [0.31, 0.16], [0.36, 0.4], [0.44, 0.55], [0.56, 0.66]] as const;
export const missOf = (t: Trace, k: GateKind) => curve(slipOf(t, k), k === 'fight' ? FIGHT_MISS : LEAP_MISS);
const share = (n: number, all: number, usual: number) => (n + usual * 150) / (all + 150);
export const habitsOf = (t: Trace) => ({ still: share(t.still, t.moves, 0.08), jump: share(t.jump, t.moves, 0.22), dash: share(t.dash, t.dashable, 0.08) });

/** Turn what was counted into the hand that walks the dreams. The curves come from measuring cats raised with each toll. */
export function handOf(t: Trace): Hand {
  const h = habitsOf(t);
  const miss = same(0);
  for (const k of GATE_KINDS) miss[k] = missOf(t, k);
  return {
    miss,
    toll: tolls(
      curve(h.still, [[0.01, 1.4], [0.05, 1.1], [0.15, 0.9], [0.3, 0.7]]),
      curve(h.dash, [[0.01, 5], [0.04, 3.6], [0.09, 2.4], [0.13, 1.6], [0.17, 0.6]]),
      curve(h.jump, [[0.08, 2.4], [0.2, 1], [0.45, 0.6], [0.6, 0.45]]),
    ),
  };
}

/**
 * What has been shown often is walked less late. Slow hands that keep showing raise a cat that outgrows them a little, and the
 * distance between two players stays, because both are steadied by the same share. `ways` is how many ways of it are known.
 */
export function practised(h: Hand, ways: number): Hand {
  const late = 1 - 0.5 * Math.min(1, ways / 14);
  const miss = { ...h.miss };
  // A sword stays as late as the hand that swung it. A late blow can be swung again, so with less of it every cat would fight alike.
  for (const k of GATE_KINDS) if (k !== 'fight') miss[k] *= late;
  return { miss, toll: h.toll };
}
