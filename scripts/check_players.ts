/**
 * Do two players raise two different cats?
 *   npm run check:players                      every player below
 *   npm run check:players -- journeys 5        hands as they were counted on whole journeys; fails when they raise the same cat
 *   npm run check:players -- one <name> <rep>  one player, one line of JSON
 *
 * A simulated player clears practice gates with its own clumsiness and taste. The game's own Watch counts what happened,
 * the game's own School dreams with that hand, and the cat is then measured on gates and an exam it has never seen.
 * The player errs in ways the dream teacher does not (wrong direction, short press, freezing), so this is not circular.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { actInput, HOLD, isBash, isDash, isHit, isJump, N_ACT } from '../src/ai/actions';
import { f16 } from '../src/ai/brain';
import { waysFor } from '../src/ai/dreamer';
import { habitsOf, handOf, missOf, newTrace, slipOf, Watch } from '../src/ai/hand';
import { headOf } from '../src/ai/learn';
import { Mind } from '../src/ai/mind';
import { Net } from '../src/ai/net';
import { observe } from '../src/ai/obs';
import { attempt, School } from '../src/ai/school';
import { solve } from '../src/ai/search';
import { gateSim } from '../src/ai/teach';
import { GATE_KINDS, headway, makeCourse, passed, type GateKind } from '../src/core/course';
import type { Ability } from '../src/core/level';
import { Rng } from '../src/core/math';
import { newActor, noInput, Sim } from '../src/core/sim';

interface Player {
  /** Share of presses that go wrong. */
  slop: number;
  /** Practice gates per skill. */
  shows: number | Partial<Record<GateKind, number>>;
  still?: number; dash?: number; jump?: number;
}
const PLAYERS: Record<string, Player> = {
  expert: { slop: 0.01, shows: 10 },
  good: { slop: 0.08, shows: 10 },
  average: { slop: 0.18, shows: 10 },
  novice: { slop: 0.35, shows: 10 },
  hurried: { slop: 0.08, shows: 3 },
  dasher: { slop: 0.04, shows: 10, dash: 0.6, still: 1.6 },
  careful: { slop: 0.04, shows: 10, dash: 3.6, still: 0.8 },
  bouncy: { slop: 0.04, shows: 10, dash: 2, jump: 0.5 },
  nofight: { slop: 0.04, shows: { hop: 10, double: 10, wall: 10, bash: 10, dash: 10, fight: 1 } },
};
const ALL: Ability[] = ['double', 'wall', 'bash', 'dash'];
/**
 * Practice gates are kinder than the road: the "average" player above goes wrong in 1 leap of 100, the same hand on a journey in 5.
 * These hands were counted by the game's own Watch while travellers of `check:hands` walked all five regions, five for each
 * level of steadiness. Tries and slips for hop, double, wall, bash, dash. The walkers stay in a beam they have touched and count it
 * again and again, which nobody at a keyboard does, so their dashes are set between their hops and what the browser runs counted. The share of blows gone wrong comes from two whole runs
 * in the browser (usual 29%, slow 38%); the others are set around them.
 */
const JOURNEYS: Record<string, { tries: number[]; slips: number[]; fight: number } | null> = {
  untaught: null,
  steady: { tries: [47, 40, 15, 9, 30], slips: [0.3, 1, 0, 0, 0.4], fight: 0.18 },
  sure: { tries: [45, 39, 16, 8, 31], slips: [0.4, 1.4, 0, 0, 0.6], fight: 0.24 },
  usual: { tries: [60, 56, 17, 7, 43], slips: [1.9, 4.2, 0, 0, 1.6], fight: 0.29 },
  slow: { tries: [78, 72, 24, 8, 51], slips: [4.7, 7.1, 0.1, 0.2, 3.6], fight: 0.37 },
  clumsy: { tries: [90, 84, 25, 8, 60], slips: [7.2, 11.3, 0.1, 0, 5.4], fight: 0.45 },
};
/** What a whole journey shows a cat, and how much of it is known by each of its four nights. */
const SHOWN: Record<GateKind, number> = { hop: 120, double: 110, wall: 45, bash: 22, dash: 70, fight: 128, mix: 0 };

function one(name: string, rep: number) {
  const trip = JOURNEYS[name],
    p = PLAYERS[name] ?? { slop: 0, shows: 0 };
  const raw = readFileSync('public/assets/ai/mind.f16');
  const net = new Net(Float32Array.from(new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2), f16));
  const rng = new Rng(rep * 7919 + 11);
  const school = new School(net, 1 + rep * 997);
  const trace = newTrace(),
    watch = new Watch(trace),
    taught = Object.fromEntries(GATE_KINDS.map((k) => [k, 0])) as Record<GateKind, number>;
  const EV: Record<string, GateKind> = { jump: 'hop', double: 'double', walljump: 'wall', bash: 'bash', dash: 'dash', hit: 'fight' };
  const toll = Array.from({ length: N_ACT }, (_, i) => (i === 0 ? (p.still ?? 1) : isDash(i) ? (p.dash ?? 1.6) : isJump(i) ? (p.jump ?? 1) : 1));
  const own = { n: 0, ok: 0 };

  /** The player tries one practice gate. */
  const play = (kind: GateKind, seed: number, d: number): boolean => {
    const { sim, last } = gateSim(kind, seed, d, ALL);
    sim.care = 12;
    sim.fx = true;
    let held = false,
      before = 0,
      plan: number[] = [],
      wrong = 0,
      bad = 0,
      late = 0,
      astray = false;
    const pending: { obs: Float32Array; act: number }[] = [];
    const goal = sim.L.path[last];
    let looks = 0;
    for (let t = 0; t < 260; t++) {
      const a = sim.actors[0];
      if (!plan.length) {
        if (++looks > 6) return false;
        const from = sim.save();
        const f = solve(sim, last, held, toll);
        sim.load(from);
        if (!f.ok) return false;
        plan = f.actions.slice();
        if (!plan.length) return true;
      }
      let act = plan[0];
      if (wrong > 0) act = bad;
      else if (act !== before && act !== 0 && rng.chance(p.slop)) {
        wrong = 1 + rng.int(3);
        const how = rng.int(3);
        // The worse the hand, the longer until the player notices.
        late = rng.int(1 + Math.round(p.slop * 16));
        bad = how === 0 ? 0 : how === 1 ? (a.face > 0 ? 1 : 2) : isJump(act) ? 5 : a.face > 0 ? 2 : 1;
        act = bad;
        astray = true;
      }
      const obs = observe(sim, 0, held);
      const input = noInput();
      for (let k = 0; k < HOLD; k++) {
        sim.events.length = 0;
        sim.step([actInput(act, k, held, input)]);
        for (const e of sim.events) {
          watch.event(e, sim);
          if (EV[e.t]) taught[EV[e.t]]++;
          if (e.t === 'hurt' || e.t === 'fallen') pending.length = 0;
        }
      }
      watch.move(act, sim);
      if (act) pending.push({ obs, act });
      if (pending.length > 11) {
        const q = pending.shift()!;
        school.show(q.obs, q.act, kind);
      }
      held = isJump(act);
      before = act;
      if (wrong > 0) wrong--;
      else if (late > 0) {
        plan.shift();
        late--;
      } else plan.shift();
      if (astray && !wrong && !late) {
        plan = [];
        astray = false;
      }
      if (sim.actors[0].dead) return false;
      if (sim.way >= last && sim.actors[0].ground && Math.hypot(goal[0] - sim.actors[0].x, goal[1] - sim.actors[0].y) < 90) return true;
    }
    return false;
  };
  const walk = () => {
    school.hand = handOf(trace);
    for (let k = school.stale; k; k = school.stale) school.renew(k);
  };
  const night = (kind: GateKind) => {
    walk();
    const goal = (k: GateKind) => waysFor(k === 'mix' ? Math.min(taught.double, taught.wall, taught.bash, taught.dash) : taught[k]);
    school.fade(kind);
    for (const k of GATE_KINDS) for (let miss = 0; school.count(k) < goal(k) && miss < 6; ) if (!school.practise(k)) miss++;
    for (const _ of school.study(520, kind)) void _;
  };
  const clock = [performance.now()];
  const lap = () => clock.push(performance.now());
  let seed = 300000 + rep * 5000;
  if (trip) {
    (['hop', 'double', 'wall', 'bash', 'dash'] as const).forEach((k, i) => {
      trace.tries[k] = trip.tries[i];
      trace.slips[k] = trip.slips[i];
    });
    trace.tries.fight = 80;
    trace.slips.fight = trip.fight * 90 - 4.5;
    Object.assign(trace, { moves: 2000, still: 280, jump: 360, dashable: 620, dash: 62 });
    for (const [k, share] of [['double', 0.45], ['wall', 0.65], ['bash', 0.85], ['dash', 1]] as [GateKind, number][]) {
      for (const q of ['hop', 'fight', 'double', 'wall', 'bash', 'dash'] as const) {
        taught[q] = Math.round(SHOWN[q] * share);
        if (q === k) break;
      }
      night(k);
    }
  } else if (!(name in JOURNEYS)) for (const [learn, dream] of [[['hop', 'fight'], 'hop'], [['double'], 'double'], [['wall', 'hop'], 'wall'], [['bash', 'fight'], 'bash'], [['dash'], 'dash'], [['mix'], 'fight']] as [GateKind[], GateKind][]) {
    for (const k of learn) {
      const n = typeof p.shows === 'number' ? p.shows : (p.shows[k] ?? 6);
      for (let i = 0; i < n / (k === 'hop' || k === 'fight' ? 2 : 1); i++) {
        own.n++;
        const d = 0.2 + 0.6 * rng.next();
        seed++;
        if (play(k, seed, d)) own.ok++;
        else play(k, seed, d);
        walk();
      }
    }
    night(dream);
  }
  lap();
  const N = 10;
  const gates = GATE_KINDS.map((k) => {
    let ok = 0;
    for (let i = 0; i < N; i++) if (attempt(net, k, 900000 + i, 0.15 + (0.7 * (i + 0.5)) / N)) ok++;
    return Math.round((ok / N) * 100);
  });
  lap();
  const X = 5;
  let falls = 0, hurt = 0, clean = 0, steps = 0, still = 0, dash = 0, hit = 0, jump = 0, through = 0;
  for (let x = 0; x < X; x++) {
    const at = 410 + x * 77,
      course = makeCourse(at, GATE_KINDS, (i) => 0.32 + i * 0.075, 'spire', ALL),
      sim = new Sim(course.level, 7),
      r = new Rng(at + rep);
    sim.fx = true;
    for (const k of ALL) sim.skills[k] = true;
    sim.actors = [newActor(course.level.spawn[0], course.level.spawn[1], 5)];
    const input = noInput();
    for (const g of course.gates) {
      const root = sim.save();
      let ok = false;
      for (let tried = 0; tried < 8 && !ok; tried++) {
        if (tried) {
          sim.load(root);
          Object.assign(sim.actors[0], newActor(g.start[0] + (r.next() - 0.5) * 50, g.start[1], 5));
          sim.way = g.way0;
        }
        const m = new Mind(net);
        m.rng = new Rng(at + tried * 31 + rep);
        m.daring = Math.min(0.5, tried * 0.12);
        let slips = 0;
        for (let idle = 0, far = headway(sim); idle < 60 && slips < 3; ) {
          const h = m.held,
            act = m.think(sim, 0).act;
          steps++;
          if (act === 0) still++;
          else if (isDash(act)) dash++;
          else if (isHit(act)) hit++;
          else if (isJump(act)) jump++;
          else if (isBash(act)) void 0;
          for (let t = 0; t < HOLD; t++) {
            sim.events.length = 0;
            sim.step([actInput(act, t, h, input)]);
            for (const e of sim.events) {
              if (e.t === 'fallen') falls++, slips++;
              if (e.t === 'hurt') hurt++;
            }
          }
          const a = sim.actors[0];
          if (a.dead) break;
          if (passed(g, sim.way, a)) {
            ok = true;
            break;
          }
          if (headway(sim) > far) {
            far = headway(sim);
            idle = 0;
          } else idle++;
        }
        if (ok && !tried && !slips) clean++;
      }
      if (ok) through++;
      else {
        sim.load(root);
        Object.assign(sim.actors[0], newActor(g.goal[0], g.goal[1] - 6, 5));
        sim.way = g.way1;
      }
      sim.actors[0].hp = 5;
    }
  }
  lap();
  if (process.env.LAPS) console.error(name, clock.slice(1).map((v, i) => Math.round((v - clock[i]) / 100) / 10).join('s '), 's (raise, gates, exam)');
  const h = habitsOf(trace),
    pc = (v: number) => Math.round(v * 100);
  if (process.env.KEEP) writeFileSync(`${process.env.KEEP}/${name}${rep}.f32`, Buffer.from(headOf(net).slice().buffer));
  console.log(JSON.stringify({
    name, rep,
    player: { first: own.n ? pc(own.ok / own.n) : 0, slip: GATE_KINDS.slice(0, 6).map((k) => Math.round(slipOf(trace, k) * 1000) / 10), miss: GATE_KINDS.slice(0, 6).map((k) => pc(missOf(trace, k))), still: pc(h.still), dash: pc(h.dash), jump: pc(h.jump), taught: GATE_KINDS.slice(0, 6).map((k) => taught[k]) },
    cat: { all: Math.round(gates.reduce((a, b) => a + b) / 7), gates, exam: through / X, clean: clean / X, falls: falls / X, hurt: hurt / X, sec: steps / 10 / X, still: pc(still / steps), dash: pc(dash / steps), jump: pc(jump / steps), hit: hit / X },
  }));
}

const [, , mode, who, rep] = process.argv;
if (mode === 'one') one(who, +(rep ?? 0));
else {
  const road = mode === 'journeys',
    reps = +((road ? who : mode) ?? 3),
    names = Object.keys(road ? JOURNEYS : PLAYERS);
  const jobs = names.flatMap((n) => Array.from({ length: reps }, (_, r) => [n, String(r)]));
  const rows: any[] = [];
  const self = fileURLToPath(import.meta.url);
  const next = async (): Promise<void> => {
    const j = jobs.shift();
    if (!j) return;
    await new Promise<void>((ok) => {
      const c = spawn(process.execPath, [self, 'one', ...j], { stdio: ['ignore', 'pipe', 'inherit'] });
      let s = '';
      c.stdout.on('data', (d) => (s += d));
      c.on('close', () => {
        if (s) rows.push(JSON.parse(s));
        ok();
      });
    });
    return next();
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(20, availableParallelism() - 4)) }, next));
  const avg = (r: any[], f: (x: any) => number) => r.reduce((a, x) => a + f(x), 0) / r.length;
  console.log('player      own 1st  slips% hop dbl wall bash dash fight -> hand misses%       still/dash/jump | cat unseen gates  exam clean falls hurt  sec  still/dash/jump');
  for (const n of names) {
    const r = rows.filter((x) => x.name === n);
    if (!r.length) continue;
    const f = (g: (x: any) => number, d = 0) => avg(r, g).toFixed(d);
    console.log(
      n.padEnd(12), (f((x) => x.player.first) + '%').padStart(5), '     ', [0, 1, 2, 3, 4, 5].map((i) => f((x) => x.player.slip[i], 1).padStart(4)).join(' '), ' ->', [0, 1, 2, 3, 4, 5].map((i) => f((x) => x.player.miss[i]).padStart(3)).join(' '), '  ', `${f((x) => x.player.still)}/${f((x) => x.player.dash)}/${f((x) => x.player.jump)}`.padEnd(9), '|',
      (f((x) => x.cat.all) + '%').padStart(4), `(${Math.min(...r.map((x) => x.cat.all))}-${Math.max(...r.map((x) => x.cat.all))})`.padEnd(8), [0, 1, 2, 3, 4, 5, 6].map((i) => f((x) => x.cat.gates[i]).padStart(3)).join(' '), ' ', f((x) => x.cat.exam, 1), f((x) => x.cat.clean, 1), f((x) => x.cat.falls, 1).padStart(5), f((x) => x.cat.hurt, 1).padStart(5), f((x) => x.cat.sec).padStart(4), ` ${f((x) => x.cat.still)}/${f((x) => x.cat.dash)}/${f((x) => x.cat.jump)}`,
    );
  }
  if (road) {
    const of = (n: string) => avg(rows.filter((x) => x.name === n), (x) => x.cat.clean);
    const wide = of('steady') - of('clumsy'),
      gain = of('clumsy') - of('untaught');
    const good = wide >= 1 && gain >= 0.5;
    console.log(`steady and clumsy hands are ${wide.toFixed(1)} gates apart, the clumsiest teaching is worth ${gain.toFixed(1)}: ${good ? 'the cat takes after its player' : 'TOO CLOSE'}`);
    process.exitCode = good ? 0 : 1;
  }
}
