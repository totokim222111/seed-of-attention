import { GATE_KINDS, headway, type GateKind } from '../core/course';
import type { Ability, BossKind } from '../core/level';
import { Rng } from '../core/math';
import { runAction } from './actions';
import { duelLesson } from './duel';
import { plainHand, practised, type Hand } from './hand';
import { HEAD, headOf, Tutor, type Lesson } from './learn';
import { Mind } from './mind';
import { encode, Net, Z } from './net';
import { gateSim, lessonFor, type Memory } from './teach';

export type Topic = GateKind | BossKind;
const ALL: Ability[] = ['double', 'wall', 'bash', 'dash'];
const CAP = 1400;
/** Gates kept aside for measuring. No lesson is ever made from these. */
const HELD_OUT = 900000;

export interface Book {
  topics: Record<string, { z: Float32Array; act: Uint8Array; gates: number }>;
  head: Float32Array;
}

/** Where the cat learns. Plain code with no browser in it, so the same school runs in tests. */
export class School {
  readonly lessons = new Map<string, Lesson[]>();
  readonly gates = new Map<string, number>();
  /** Whose ways the dreams are walked in. */
  hand: Hand = plainHand();
  /** Moments shown since the ways of that skill were last walked again. */
  private news = new Map<GateKind, number>();
  private rng: Rng;
  constructor(readonly net: Net, private seed = 1) {
    this.rng = new Rng(16 + seed);
  }

  /** The player did something well. Remember how it felt and what was done. */
  show(obs: Float32Array, act: number, kind: GateKind) {
    this.news.set(kind, (this.news.get(kind) ?? 0) + 1);
    this.put('show:' + kind, { z: encode(this.net, obs, new Float32Array(Z)), act, w: 1 });
  }
  private put(topic: string, l: Lesson) {
    let a = this.lessons.get(topic);
    if (!a) this.lessons.set(topic, (a = []));
    a.push(l);
    if (a.length > CAP) a.shift();
  }
  count(topic: string) {
    return this.gates.get(topic) ?? 0;
  }
  /** The oldest ways fade, to be walked again with the hand the player has today. */
  fade(kind: GateKind, k = Math.ceil(this.count(kind) / 3)) {
    const n = this.count(kind),
      a = this.lessons.get(kind);
    if (!a || n < 2) return;
    a.splice(0, Math.floor((a.length * k) / n));
    this.gates.set(kind, n - k);
  }
  /** A skill the player has kept using, so that one old way of it should be walked again. */
  get stale(): GateKind | null {
    for (const [k, n] of this.news) if (n >= 40 && this.count(k) > 1) return k;
    return null;
  }
  renew(kind: GateKind) {
    this.news.set(kind, 0);
    this.fade(kind, 1);
    return this.practise(kind);
  }
  /** Dream up one new gate and search it until a way through is found. */
  practise(kind: GateKind): boolean {
    const n = this.count(kind);
    const out: Memory[] = [];
    // Easy and hard ways take turns by a counter that never repeats, also when old ways are walked again.
    const turn = this.seed++;
    const s = 5000 + GATE_KINDS.indexOf(kind) * 20011 + n * 17 + turn * 3;
    const ok = lessonFor(kind, s, 0.12 + 0.8 * ((turn * 0.618) % 1), ALL, 2, out, practised(this.hand, n));
    if (ok) {
      for (const m of out) if (m.lesson >= 0) this.put(kind, { z: encode(this.net, m.obs, new Float32Array(Z)), act: m.lesson, w: 1 });
      this.gates.set(kind, n + 1);
    }
    return ok;
  }
  /** Fight a remembered guardian again. Slow, so it happens little by little while the player travels. */
  spar(boss: BossKind): boolean {
    const n = this.count(boss);
    const out: Memory[] = [];
    const mind = new Mind(this.net);
    mind.plan = 0;
    const r = duelLesson(boss, 300 + n * 13 + this.seed++, out, (s, held) => {
      mind.held = held;
      return mind.think(s, 0).act;
    }, n ? 0.6 : 0.2, 260, 3, this.hand.miss.fight);
    for (const m of out) if (m.lesson >= 0) this.put(boss, { z: encode(this.net, m.obs, new Float32Array(Z)), act: m.lesson, w: 1 });
    this.gates.set(boss, n + 1);
    return r.won;
  }

  /**
   * Every topic gets the same share of the night, so new tricks do not push old ones out. What was shown is only a pinch of it: a
   * player walks one step more before the press, and with a bigger share the cat learns that step instead of the press. Whose cat
   * it is comes from the hand the dreams are walked with. Only what is shown in the middle of an exam is studied for itself.
   */
  *study(steps: number, focus?: Topic, trust = 1): Generator<number> {
    const names = [...this.lessons.keys()].filter((k) => this.lessons.get(k)!.length >= 24);
    if (!names.length) return;
    const bag: string[] = [];
    for (const n of names) {
      const w = n === 'show:' + focus && trust > 1 ? trust * 4 : n.startsWith('show:') ? 1 : n === focus ? 28 : 12;
      for (let i = 0; i < w; i++) bag.push(n);
    }
    const tutor = new Tutor(this.net, this.rng);
    const mixed: Lesson[] = [];
    for (let i = 0; i < steps; i++) {
      mixed.length = 0;
      for (let k = 0; k < 64; k++) {
        const l = this.lessons.get(bag[this.rng.int(bag.length)])!;
        mixed.push(l[this.rng.int(l.length)]);
      }
      const u = i / steps;
      tutor.step(mixed, 64, 2.4e-3 * (u < 0.6 ? 1 : 1 - (u - 0.6) * 2.1));
      yield u;
    }
  }

  /** Try gates never seen before. */
  *measure(kind: GateKind, n: number): Generator<boolean, number> {
    let ok = 0;
    for (let i = 0; i < n; i++) {
      const won = attempt(this.net, kind, HELD_OUT + i, 0.15 + (0.7 * (i + 0.5)) / n);
      if (won) ok++;
      yield won;
    }
    return ok;
  }

  save(): Book {
    const topics: Book['topics'] = {};
    for (const [k, a] of this.lessons) {
      const z = new Float32Array(a.length * Z),
        act = new Uint8Array(a.length);
      a.forEach((l, i) => {
        z.set(l.z, i * Z);
        act[i] = l.act;
      });
      topics[k] = { z, act, gates: this.count(k) };
    }
    return { topics, head: headOf(this.net).slice() };
  }
  load(b: Book) {
    if (b.head?.length !== HEAD) return;
    headOf(this.net).set(b.head);
    for (const [k, t] of Object.entries(b.topics)) {
      const a: Lesson[] = [];
      for (let i = 0; i < t.act.length; i++) a.push({ z: t.z.slice(i * Z, i * Z + Z), act: t.act[i], w: 1 });
      this.lessons.set(k, a);
      this.gates.set(k, t.gates);
    }
    this.seed = 1 + [...this.gates.values()].reduce((s, v) => s + v, 0);
  }
}

export function attempt(net: Net, kind: GateKind, seed: number, d: number): boolean {
  const { sim, last } = gateSim(kind, seed, d, ALL);
  const mind = new Mind(net);
  const [gx, gy] = sim.L.path[last];
  let still = 0,
    far = headway(sim);
  for (let t = 0; t < 260; t++) {
    const h = mind.held;
    runAction(sim, mind.think(sim, 0).act, h);
    const a = sim.actors[0];
    if (a.dead) return false;
    if (sim.way >= last && a.ground && Math.hypot(gx - a.x, gy - a.y) < 90) return true;
    if (headway(sim) > far) {
      far = headway(sim);
      still = 0;
    } else if (++still > 45) return false;
  }
  return false;
}
