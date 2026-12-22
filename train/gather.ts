/**
 * Lessons for the body sense and the world model that ship with the game (public/assets/ai/mind.f16).
 *   gather <gate|duel> <worker number> <seconds> <output prefix> <weights.f32>
 * The search in src/ai/search.ts plays true physics, so every lesson is a way that really worked.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { isJump, runAction } from '../src/ai/actions';
import { duelLesson } from '../src/ai/duel';
import { Mind } from '../src/ai/mind';
import { Net } from '../src/ai/net';
import { OBS } from '../src/ai/obs';
import { solve } from '../src/ai/search';
import { gateSim, lessonFor, remember, type Memory } from '../src/ai/teach';
import { GATE_NEEDS, type GateKind } from '../src/core/course';
import type { Ability, BossKind } from '../src/core/level';
import { Rng } from '../src/core/math';

const [, , mode, id, secs, out, file] = process.argv;
const raw = readFileSync(file);
const mind = new Mind(new Net(new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4)));
mind.plan = 0;
const base = (mode === 'duel' ? 5_000_000 : 3_000_000) + Number(id) * 100_000 + out.charCodeAt(out.length - 1) * 7919;
const rng = new Rng(base + 17);
const end = performance.now() + Number(secs) * 1000;
const mem: Memory[] = [];
const tally: Record<string, number> = {};
const add = (k: string) => (tally[k] = (tally[k] ?? 0) + 1);

function duels() {
  const kinds: BossKind[] = ['husk', 'leviathan', 'archon', 'heart', 'oracle', 'oracle', 'oracle'];
  for (let n = 0; performance.now() < end; n++) {
    const k = kinds[(n + Number(id)) % kinds.length];
    const r = duelLesson(k, base + n, mem, (s, held) => {
      mind.held = held;
      return mind.think(s, 0).act;
    }, rng.pick([0, 0.4, 0.8]), 260);
    add(k);
    if (r.won) add(k + '+');
  }
}

function gates() {
  const all: Ability[] = ['double', 'wall', 'bash', 'dash'];
  const kinds: GateKind[] = ['hop', 'hop', 'hop', 'hop', 'double', 'wall', 'bash', 'dash', 'fight', 'mix', 'mix', 'mix'];
  for (let n = 0; performance.now() < end; n++) {
    const k = rng.pick(kinds);
    let skills = all.filter(() => rng.chance(0.72));
    if (k === 'mix' && rng.chance(0.7)) skills = all;
    for (const q of GATE_NEEDS[k]) if (k !== 'mix' && !skills.includes(q)) skills.push(q);
    const d = Math.pow(rng.next(), 0.7);
    lessonFor(k, base + n, d, skills, k === 'fight' ? 1 : 2, mem);
    // Follow the present habit, find where it broke and learn the way out from there.
    const { sim, last } = gateSim(k, base + n, d, skills);
    mind.held = false;
    const trail: { s: ReturnType<typeof sim.save>; held: boolean }[] = [];
    const acts: number[] = [];
    let ok = false;
    for (let t = 0; t < 220; t++) {
      const held = mind.held;
      trail.push({ s: sim.save(), held });
      const act = mind.think(sim, 0).act;
      acts.push(act);
      runAction(sim, act, held);
      const a = sim.actors[0];
      if (a.dead) break;
      if (sim.way >= last && a.ground && Math.hypot(sim.L.path[last][0] - a.x, sim.L.path[last][1] - a.y) < 90) {
        ok = true;
        break;
      }
    }
    add(k);
    if (ok) add(k + '+');
    const T = trail.length;
    for (let q = 0; q < (ok ? 1 : 4); q++) {
      const c = trail[ok ? rng.int(T) : Math.max(0, T - 2 - [2, 6, 11, 18][q] - rng.int(4))];
      sim.load(c.s);
      if (sim.actors[0].dead) continue;
      const r = solve(sim, last, c.held);
      if (!r.ok) continue;
      sim.load(c.s);
      remember(sim, r.actions, c.held, mem, true, true);
    }
    if (!ok) {
      // The failed steps teach what hurts. They are never used as an example to follow.
      const from = Math.max(0, T - 14);
      sim.load(trail[from].s);
      remember(sim, acts.slice(from), trail[from].held, mem, false, false);
    }
  }
}

if (mode === 'duel') duels();
else gates();
const obs = new Uint16Array(mem.length * OBS),
  meta = new Float32Array(mem.length * 8);
const F = new Float32Array(1),
  I = new Uint32Array(F.buffer);
const half = (v: number) => {
  F[0] = v;
  const x = I[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >> (14 - e));
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) | ((m + 0x1000) >> 13));
};
mem.forEach((q, i) => {
  for (let k = 0; k < OBS; k++) obs[i * OBS + k] = half(q.obs[k]);
  meta.set([q.act, q.lesson, q.value, q.hurt, q.dx, q.dy, q.ground, q.link], i * 8);
});
writeFileSync(`${out}_${id}.obs`, new Uint8Array(obs.buffer));
writeFileSync(`${out}_${id}.meta`, new Uint8Array(meta.buffer));
console.log(mode, id, 'moments', mem.length, JSON.stringify(tally));
