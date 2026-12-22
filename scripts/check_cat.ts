/**
 * Does a cat that was taught more really do more?
 *   npm run check:cat [-- 24]      gates per kind (default 24)
 * It walks the same road as the game: demonstrations allow a number of searched lessons, five nights are slept, and then the
 * cat is measured on gates that were never used for a lesson. The last columns run the seven gates of the exam with retries.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { promisify } from 'node:util';
import { f16 } from '../src/ai/brain';
import { actInput, HOLD } from '../src/ai/actions';
import { waysFor } from '../src/ai/dreamer';
import { Mind } from '../src/ai/mind';
import { Net } from '../src/ai/net';
import { attempt, School } from '../src/ai/school';
import { GATE_KINDS, makeCourse, passed, type GateKind } from '../src/core/course';
import type { Ability } from '../src/core/level';
import { Rng } from '../src/core/math';
import { newActor, noInput, Sim } from '../src/core/sim';

const N = Number(process.argv[2] ?? 24);
const ALL: Ability[] = ['double', 'wall', 'bash', 'dash'];
const SHOWN = [0, 1, 4, 10, 20, 40];
const CATS = 4;
const NIGHTS: GateKind[][] = [['double', 'hop', 'fight'], ['wall'], ['bash'], ['dash'], ['mix']];
const raw = readFileSync('public/assets/ai/mind.f16');
const birth = Float32Array.from(new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2), f16);

function raise(taught: number, rep: number): Net {
  const net = new Net(birth);
  if (!taught) return net;
  const s = new School(net, 1 + rep * 997);
  for (const night of NIGHTS) {
    for (const k of night) for (let miss = 0; s.count(k) < waysFor(taught) && miss < 8; ) if (!s.practise(k)) miss++;
    for (const _ of s.study(520, night[0]));
  }
  return net;
}
/**
 * One exam road by the rules of src/game/exam.ts, with nobody helping. The mist puts the cat back on firm ground, the third time
 * (or six seconds without a step forward) starts the gate over. A gate started over twelve times counts as not passed.
 */
function exam(net: Net, seed: number) {
  const c = makeCourse(seed, GATE_KINDS, (i) => 0.32 + i * 0.075, 'spire', ALL);
  const sim = new Sim(c.level, 7);
  sim.fx = true;
  const rng = new Rng(seed);
  for (const k of ALL) sim.skills[k] = true;
  sim.actors = [newActor(c.level.spawn[0], c.level.spawn[1], 5)];
  let ticks = 0,
    falls = 0,
    done = 0;
  const inp = noInput();
  for (const g of c.gates) {
    const root = sim.save();
    let ok = false;
    for (let tried = 0; tried < 12 && !ok; tried++) {
      if (tried) {
        sim.load(root);
        Object.assign(sim.actors[0], newActor(g.start[0] + (rng.next() - 0.5) * 50, g.start[1], 5));
        sim.way = g.way0;
      }
      const m = new Mind(net);
      m.daring = Math.min(0.5, tried * 0.12);
      let slips = 0;
      for (let still = 0, way = sim.way; still < 60 && slips < 3; ticks++) {
        const held = m.held,
          act = m.think(sim, 0).act;
        for (let t = 0; t < HOLD; t++) {
          sim.events.length = 0;
          sim.step([actInput(act, t, held, inp)]);
          if (sim.events.some((e) => e.t === 'fallen')) {
            falls++;
            slips++;
            m.daring = Math.min(0.5, (tried + slips) * 0.12);
          }
        }
        const a = sim.actors[0];
        if (a.dead) break;
        if (passed(g, sim.way, a)) {
          ok = true;
          break;
        }
        if (sim.way > way) {
          way = sim.way;
          still = 0;
        } else still++;
      }
      if (!ok && slips < 3) falls++;
    }
    if (ok) done++;
    else {
      sim.load(root);
      Object.assign(sim.actors[0], newActor(g.goal[0], g.goal[1] - 6, 5));
      sim.way = g.way1;
    }
    sim.actors[0].hp = 5;
  }
  return { sec: ticks / 10, falls, done };
}

/** One cat raised from the start, then measured. */
function report(taught: number, rep: number) {
  const net = raise(taught, rep);
  const gates = GATE_KINDS.map((k) => {
    let ok = 0;
    for (let i = 0; i < N; i++) if (attempt(net, k, 900000 + i, 0.15 + (0.7 * (i + 0.5)) / N)) ok++;
    return ok;
  });
  return { taught, gates, exams: Array.from({ length: 5 }, (_, i) => exam(net, 410 + (rep * 5 + i) * 77)) };
}

if (process.argv[3]) console.log(JSON.stringify(report(Number(process.argv[3]), Number(process.argv[4]))));
else {
  // Lessons are drawn at random, so a single cat says little. Every row is the mean of several.
  const jobs = SHOWN.flatMap((t) => Array.from({ length: CATS }, (_, r) => [t, r]));
  const got: ReturnType<typeof report>[] = [];
  const work = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const { stdout } = await promisify(execFile)(process.execPath, [process.argv[1], String(N), String(j[0]), String(j[1])]);
      got.push(JSON.parse(stdout));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism() >> 2)) }, work));
  const mean = (v: number[]) => v.reduce((s, q) => s + q, 0) / v.length;
  console.log(`${CATS} cats per row. Unseen gates cleared on the first try, percent (${N} gates per kind), then ${CATS * 5} exam roads.\n`);
  console.log(['shown', 'ways', ...GATE_KINDS, 'all', '| exam gates', 'falls', 'sec'].map((s) => s.padEnd(6)).join(' '));
  for (const t of SHOWN) {
    const g = got.filter((q) => q.taught === t);
    const pc = GATE_KINDS.map((_, i) => (mean(g.map((q) => q.gates[i])) / N) * 100);
    const e = g.flatMap((q) => q.exams);
    console.log([t, waysFor(t), ...pc.map((v) => v.toFixed(0)), mean(pc).toFixed(0), `| ${mean(e.map((q) => q.done)).toFixed(1)}/7     `, mean(e.map((q) => q.falls)).toFixed(1), mean(e.map((q) => q.sec)).toFixed(0)].map((s) => String(s).padEnd(6)).join(' '));
  }
}
