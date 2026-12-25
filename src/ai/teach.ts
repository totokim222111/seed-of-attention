import { makeCourse, type GateKind } from '../core/course';
import type { Ability } from '../core/level';
import { newActor, Sim } from '../core/sim';
import { Rng } from '../core/math';
import { isDash, isJump, legal, N_ACT, runAction } from './actions';
import { plainHand, skillOf, type Hand } from './hand';
import { observe, OBS } from './obs';
import { remaining, solve } from './search';

/** One remembered moment. `lesson` is what the way through did here, or -1 when only the physics is worth remembering. */
export interface Memory {
  obs: Float32Array;
  act: number;
  lesson: number;
  /** 0..1, closeness to the end of the gate measured in seconds, discounted. */
  value: number;
  hurt: number;
  dx: number;
  dy: number;
  ground: number;
  /** 1 when the next memory in the list continues this one. */
  link: number;
}

export function gateSim(kind: GateKind, seed: number, d: number, skills: Ability[]): { sim: Sim; last: number } {
  const c = makeCourse(seed, [kind], d, 'spire', skills);
  const sim = new Sim(c.level, seed);
  sim.strict = true;
  for (const k of skills) sim.skills[k] = true;
  sim.actors = [newActor(c.level.spawn[0], c.level.spawn[1], 3)];
  return { sim, last: c.gates[0].way1 };
}
export const discount = (steps: number) => Math.pow(0.965, steps);

/** Play a list of actions and remember every moment. */
export function remember(sim: Sim, actions: number[], held: boolean, out: Memory[], lesson: boolean, reached: boolean): boolean {
  let h = held;
  for (let i = 0; i < actions.length; i++) {
    const a = sim.actors[0];
    const obs = observe(sim, 0, h);
    const x = a.x,
      y = a.y,
      hp = a.hp;
    runAction(sim, actions[i], h);
    h = isJump(actions[i]);
    const b = sim.actors[0];
    out.push({
      obs, act: actions[i], lesson: lesson ? actions[i] : -1, value: reached ? discount(actions.length - i) : -1,
      hurt: b.hp < hp || b.dead ? 1 : 0, dx: (b.x - x) / 60, dy: (b.y - y) / 60, ground: b.ground ? 1 : 0, link: b.dead ? 0 : 1,
    });
    if (b.dead) break;
  }
  if (out.length) out[out.length - 1].link = 0;
  return h;
}

/**
 * Walk a found way with the player's hand. Now and then a press comes late, just as often as it does when the player plays,
 * and the rest of the way is found again from wherever that led. What the hand did is the lesson, mistakes included.
 */
function walk(sim: Sim, plan: number[], held: boolean, last: number, hand: Hand, rng: Rng, out: Memory[], most = 6) {
  const held0 = held;
  let before = 1,
    late = 0;
  const done: number[] = [];
  const root = sim.save();
  for (let i = 0; i < plan.length; ) {
    const a = plan[i],
      k = a === before ? null : skillOf(sim, a);
    if (k && late < most && rng.chance(hand.miss[k])) {
      late++;
      const n = 2 + rng.int(3),
        // The hand keeps doing what it did, only without the press.
        lag = isJump(before) || isDash(before) || before >= 8 ? (sim.actors[0].face > 0 ? 1 : 2) : before;
      for (let j = 0; j < n && !sim.actors[0].dead; j++) {
        done.push(lag);
        runAction(sim, lag, held);
        held = false;
      }
      if (sim.actors[0].dead) break;
      const from = sim.save(),
        again = solve(sim, last, held, hand.toll);
      sim.load(from);
      if (!again.ok) break;
      plan = again.actions;
      i = 0;
      before = lag;
      if (plan.length) {
        // The press itself follows now, otherwise the same moment could be missed forever.
        done.push(plan[0]);
        runAction(sim, plan[0], held);
        held = isJump(plan[0]);
        before = plan[0];
        i = 1;
      }
      continue;
    }
    done.push(a);
    runAction(sim, a, held);
    held = isJump(a);
    before = a;
    i++;
    if (sim.actors[0].dead) break;
  }
  const lived = !sim.actors[0].dead;
  sim.load(root);
  remember(sim, done, held0, out, true, lived);
}

/** Solve a gate, then stumble on purpose and learn how to recover. */
export function lessonFor(kind: GateKind, seed: number, d: number, skills: Ability[], slips: number, out: Memory[], hand: Hand = plainHand()): boolean {
  const { sim, last } = gateSim(kind, seed, d, skills);
  sim.care = 12;
  const root = sim.save();
  const way = solve(sim, last, false, hand.toll);
  sim.load(root);
  if (!way.ok) return false;
  const rng = new Rng(seed * 7 + 13);
  // Fights take the longest to think through, so what is found again after a stumble is not stumbled over as often.
  const fight = kind === 'fight';
  walk(sim, way.actions, false, last, hand, new Rng(seed * 11 + 3), out);
  const ok: boolean[] = [];
  if (fight && slips > 0) {
    slips--;
    sim.load(root);
    // The commonest mistake in a fight is to run past it, up to the door that stays shut. From there the way leads back.
    for (let i = 0, x = -1e9; i < 40 && !sim.actors[0].dead && (i < 4 || sim.actors[0].x > x + 1); i++) {
      x = sim.actors[0].x;
      runAction(sim, 1, false);
    }
    if (!sim.actors[0].dead) {
      const door = sim.save(),
        back = solve(sim, last, false, hand.toll);
      sim.load(door);
      if (back.ok) walk(sim, back.actions, false, last, hand, rng, out, 3);
    }
  }
  for (let s = 0; s < slips; s++) {
    sim.load(root);
    const cut = rng.int(way.actions.length);
    let h = false;
    for (let i = 0; i < cut; i++) {
      runAction(sim, way.actions[i], h);
      h = isJump(way.actions[i]);
    }
    const wrong: number[] = [];
    const before = sim.save(),
      h0 = h;
    const n = 1 + rng.int(4);
    let q = rng.int(N_ACT);
    for (let i = 0; i < n; i++) {
      legal(sim, 0, ok);
      if (i === 0 || rng.chance(0.5)) do q = rng.int(N_ACT);
      while (!ok[q]);
      if (!ok[q]) q = 1;
      wrong.push(q);
      runAction(sim, q, h);
      h = isJump(q);
      if (sim.actors[0].dead) break;
    }
    const after = sim.save();
    const dead = sim.actors[0].dead;
    sim.load(before);
    remember(sim, wrong, h0, out, false, false);
    if (dead) continue;
    sim.load(after);
    const back = solve(sim, last, h, hand.toll);
    if (!back.ok) continue;
    sim.load(after);
    walk(sim, back.actions, h, last, hand, rng, out, fight ? 3 : 4);
  }
  return true;
}

export const progress = (sim: Sim, last: number) => remaining(sim.L.path, Math.min(sim.way, last), sim.actors[0].x, sim.actors[0].y, last);
export { OBS };
