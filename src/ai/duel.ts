import { bossArena } from '../core/arena';
import type { BossKind } from '../core/level';
import { newActor, noInput, Sim, type Inp, type Snap } from '../core/sim';
import { Rng } from '../core/math';
import { actInput, HOLD, isJump, legal, N_ACT } from './actions';
import { observe } from './obs';
import type { Memory } from './teach';

/** Sparring in a dream. The search may rewind the fight; the cat awake may not. */
export function duelSim(kind: BossKind, seed: number, partner = false): Sim {
  const sim = new Sim(bossArena(kind), seed);
  for (const k of ['double', 'wall', 'bash', 'dash'] as const) sim.skills[k] = true;
  const [x, y] = sim.L.spawn;
  const rng = new Rng(seed);
  sim.actors = [newActor(x + rng.range(-80, 260), y, 5)];
  if (partner) sim.actors.push(newActor(x - 60, y, 5));
  sim.bossOn = true;
  sim.boss!.t = 0.4;
  return sim;
}
const me = noInput();
/** One decision for the cat while the partner keeps doing whatever it was doing. */
export function duelAct(s: Sim, a: number, held: boolean, other: Inp | null) {
  for (let k = 0; k < HOLD; k++) {
    s.step(other ? [actInput(a, k, held, me), other] : [actInput(a, k, held, me)]);
    if (s.actors[0].dead || !s.boss || s.boss.hp <= 0) return;
  }
}
interface Node {
  s: Snap; h: boolean; f: number; a: number; p: Node | null;
}
function worth(s: Sim, hp0: number, boss0: number): number {
  const a = s.actors[0],
    b = s.boss!,
    A = s.L.boss!;
  if (a.dead) return -1e4;
  let v = (boss0 - Math.max(0, b.hp)) * 3 - (hp0 - a.hp) * 26;
  if (b.hp <= 0) return v + 1000;
  const dx = Math.abs(a.x - b.x),
    d = Math.hypot(dx - b.rx * 0.8, a.y - b.y);
  if (b.open) v += 16 - Math.max(0, d) / 26;
  else {
    v -= Math.max(0, 190 - Math.hypot(a.x - b.x, a.y - b.y)) / 26;
    v -= Math.max(0, dx - 420) / 160;
    v -= Math.max(0, Math.abs(a.x - (A.x0 + A.x1) / 2) - (A.x1 - A.x0) * 0.34) / 60;
  }
  if (b.k === 'archon') {
    if (b.signal || b.st === 4) v += 26;
    for (const q of s.shots) if (q.k === 4 && q.own === 0) v += Math.max(0, 1 - Math.hypot(q.x - a.x, q.y - a.y) / 420) * 5;
  }
  if (b.k === 'oracle') v += b.miss * 9 + (b.open ? 20 : 0);
  if (!a.ground) v -= 0.4;
  return v;
}
export function duelPlan(s: Sim, held: boolean, other: Inp | null, width = 20, depth = 14): number[] {
  const root = s.save();
  const hp0 = s.actors[0].hp,
    boss0 = s.boss!.hp;
  let front: Node[] = [{ s: root, h: held, f: 0, a: -1, p: null }];
  let best = front[0],
    bestF = -1e9;
  const ok: boolean[] = [];
  for (let t = 0; t < depth && front.length; t++) {
    const next = new Map<string, Node>();
    for (const cur of front) {
      s.load(cur.s);
      legal(s, 0, ok);
      const a0 = s.actors[0],
        b0 = s.boss!;
      const near = Math.hypot((a0.x - b0.x) / (b0.rx + 95), (a0.y - b0.y) / (b0.ry + 95)) < 1;
      for (let a = 0; a < N_ACT; a++) {
        if (!ok[a] || (a >= 8 && a <= 12 && (!near || a0.atkCd > 0.05))) continue;
        s.load(cur.s);
        duelAct(s, a, cur.h, other);
        const b = s.actors[0];
        if (b.dead) continue;
        const f = worth(s, hp0, boss0) - (a === 0 ? 0.02 : 0);
        const key = `${(b.x / 34) | 0},${(b.y / 34) | 0},${(b.vx / 260) | 0},${(b.vy / 300) | 0},${b.ground ? 1 : 0}${b.dbl ? 1 : 0}${b.dashAir ? 1 : 0},${b.hp},${s.boss!.hp}`;
        const was = next.get(key);
        if (was && was.f >= f) continue;
        next.set(key, { s: s.save(), h: isJump(a), f, a, p: cur });
      }
    }
    front = [...next.values()].sort((p, q) => q.f - p.f).slice(0, width);
    if (!front.length) break;
    if (front[0].f >= bestF || t === depth - 1) {
      best = front[0];
      bestF = front[0].f;
    }
  }
  s.load(root);
  const out: number[] = [];
  for (let c: Node | null = best; c && c.a >= 0; c = c.p) out.push(c.a);
  return out.reverse();
}

/** A partner that runs, hops and dashes about, so the cat learns to fight next to someone. */
export function wander(rng: Rng, prev: Inp): Inp {
  if (rng.chance(0.75)) return { ...prev, jumpP: false, dashP: false, atkP: false };
  const i = noInput();
  i.x = rng.pick([-1, -1, 0, 1, 1]);
  i.jump = i.jumpP = rng.chance(0.3);
  i.dashP = rng.chance(0.12);
  i.atkP = rng.chance(0.3);
  return i;
}

export type Pick = (s: Sim, held: boolean) => number;
/** Fight once. `habit` drives part of the time so the lesson covers the mistakes the cat really makes. */
export function duelLesson(kind: BossKind, seed: number, out: Memory[], habit: Pick | null, share: number, limit = 420, replan = 3, clumsy = 0): { won: boolean; hp: number; steps: number } {
  const rng = new Rng(seed * 31 + 5);
  const partner = kind === 'oracle' && rng.chance(0.5);
  const s = duelSim(kind, seed, partner);
  if (rng.chance(0.6)) s.boss!.hp = Math.ceil(s.boss!.maxHp * rng.range(0.2, 1));
  let held = false,
    plan: number[] = [],
    other: Inp | null = partner ? noInput() : null,
    burst = 0,
    before = 0,
    late = 0;
  const from = out.length;
  let i = 0;
  for (; i < limit; i++) {
    const a = s.actors[0];
    if (a.dead || s.boss!.hp <= 0) break;
    // Practice fights go on after a wound so that later phases are seen as well.
    if (a.hp <= 1 && rng.chance(0.7)) a.hp = 4;
    if (!plan.length) plan = duelPlan(s, held, other).slice(0, replan);
    const want = plan.shift() ?? 0;
    let act = want,
      lesson = want;
    // The player's own late answers belong to the lesson too.
    if (late > 0 || (want !== before && rng.chance(clumsy * 0.4))) {
      late = late > 0 ? late - 1 : 1 + rng.int(2);
      act = lesson = legal(s, 0)[before] ? before : 0;
    } else if (habit && burst <= 0 && rng.chance(share * 0.25)) burst = 2 + rng.int(8);
    if (burst > 0) {
      burst--;
      act = habit!(s, held);
    } else if (rng.chance(0.03)) {
      const ok = legal(s, 0);
      do act = rng.int(N_ACT);
      while (!ok[act]);
    }
    if (act !== want) plan = [];
    before = act;
    const obs = observe(s, 0, held);
    const x = a.x, y = a.y, hp = a.hp, bh = s.boss!.hp;
    duelAct(s, act, held, other);
    if (other) other = wander(rng, other);
    held = isJump(act);
    const b = s.actors[0];
    out.push({ obs, act, lesson, value: bh - s.boss!.hp, hurt: b.hp < hp || b.dead ? 1 : 0, dx: (b.x - x) / 60, dy: (b.y - y) / 60, ground: b.ground ? 1 : 0, link: b.dead ? 0 : 1 });
  }
  if (out.length) out[out.length - 1].link = 0;
  // The value of a moment in a fight: damage soon to come, minus pain soon to come.
  let gain = 0,
    pain = 0;
  for (let k = out.length - 1; k >= from; k--) {
    gain = gain * 0.93 + out[k].value;
    pain = pain * 0.93 + out[k].hurt;
    out[k].value = Math.min(1, Math.max(0, 0.45 + gain * 0.035 - pain * 0.4));
  }
  return { won: s.boss!.hp <= 0, hp: s.actors[0].hp, steps: i };
}
