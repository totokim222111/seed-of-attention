import { makeCourse, type GateKind } from '../core/course';
import type { Ability } from '../core/level';
import { newActor, Sim } from '../core/sim';
import { Rng } from '../core/math';
import { isJump, legal, N_ACT, runAction } from './actions';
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

/** Solve a gate, then stumble on purpose and learn how to recover. */
export function lessonFor(kind: GateKind, seed: number, d: number, skills: Ability[], slips: number, out: Memory[]): boolean {
  const { sim, last } = gateSim(kind, seed, d, skills);
  sim.care = 12;
  const root = sim.save();
  const way = solve(sim, last);
  sim.load(root);
  if (!way.ok) return false;
  remember(sim, way.actions, false, out, true, true);
  const rng = new Rng(seed * 7 + 13);
  const ok: boolean[] = [];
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
    const back = solve(sim, last, h);
    if (!back.ok) continue;
    sim.load(after);
    remember(sim, back.actions, h, out, true, true);
  }
  return true;
}

export const progress = (sim: Sim, last: number) => remaining(sim.L.path, Math.min(sim.way, last), sim.actors[0].x, sim.actors[0].y, last);
export { OBS };
