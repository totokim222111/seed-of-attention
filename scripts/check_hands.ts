/**
 * Hands check: `check:world` proves that a perfect finger can pass. This one asks whether a person can.
 * A traveller plans the way like anybody would, but every press and every turn comes a little early or late, and after each
 * landing or wall it takes a moment before the next move. Counts how often the way costs a petal and how long it takes.
 * Run with `npm run check:hands`, or `-- sluice 24` for one region and more travellers. Add `slow` for slower, less steady hands.
 */
import { REGIONS } from '../src/data/regions';
import { DT, newActor, noInput, Sim, type Inp } from '../src/core/sim';
import { actInput, HOLD, isBash, isDash, isJump, legal, N_ACT } from '../src/ai/actions';
import { Rng } from '../src/core/math';

/** Seconds: how far a press strays, and how long a landing is looked at before the next move. */
const SLOW = process.argv.includes('slow'),
  STRAY = SLOW ? 0.075 : 0.05,
  LOOK: [number, number] = SLOW ? [0.15, 0.4] : [0.05, 0.22];
/** More falls than this at one mark, for one traveller, and the place is not a lesson but a wall. */
const MOST = 8;

interface Node { s: ReturnType<Sim['save']>; held: boolean; g: number; f: number; a: number; p: Node | null }
const line = (n: Node) => {
  const out: number[] = [];
  for (let c: Node | null = n; c && c.p; c = c.p) out.push(c.a);
  return out.reverse();
};
/** The way to the next mark, with some room around thorns, the way anybody would plan it. */
function plan(s: Sim, to: number, held: boolean, taste: number[]): number[] | null {
  const path = s.L.path,
    ok: boolean[] = [],
    root = s.save(),
    hp = s.actors[0].hp;
  const est = () => {
    const a = s.actors[0],
      i = Math.min(s.way, to);
    let d = Math.hypot(path[i][0] - a.x, path[i][1] - a.y);
    for (let k = i; k < to; k++) d += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    return d / 34;
  };
  const drop = to < path.length - 1 && path[to + 1][1] - path[to][1] > 300;
  const done = () => {
    const b = s.actors[0];
    return (s.way >= to && (b.ground || drop || s.way >= to + 2 || (b.wall !== 0 && s.skills.wall))) || (to === path.length - 1 && Math.hypot(path[to][0] - b.x, path[to][1] - b.y) < 80);
  };
  const cell = (a: number, q: number, clock: boolean) => {
    const b = s.actors[0];
    return [(b.x / q) | 0, (b.y / q) | 0, (b.vx / 170) | 0, (b.vy / 190) | 0, +b.ground, +b.dbl, +b.dashAir, +isJump(a), s.way, clock ? (s.time * 3) | 0 : 0].join();
  };
  const tries = (c: Node, each: (a: number) => Node[] | null): Node[] | null => {
    s.load(c.s);
    legal(s, 0, ok);
    const can = ok.slice();
    for (let a = 0; a < N_ACT; a++) {
      if (!can[a] || (a >= 8 && a <= 12)) continue;
      s.load(c.s);
      for (let k = 0; k < HOLD; k++) s.step([actInput(a, k, c.held)]);
      const b = s.actors[0];
      if (b.dead || b.warp > 0 || b.hp < hp) continue;
      const r = each(a);
      if (r) return r;
    }
    return null;
  };
  const start: Node = { s: root, held, g: 0, f: 0, a: -1, p: null };
  const heap: Node[] = [];
  const push = (n: Node) => {
    let i = heap.push(n) - 1;
    for (; i > 0; ) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0],
      end = heap.pop()!;
    if (heap.length) {
      heap[0] = end;
      for (let i = 0; ; ) {
        const l = i * 2 + 1;
        let k = i;
        if (l < heap.length && heap[l].f < heap[k].f) k = l;
        if (l + 1 < heap.length && heap[l + 1].f < heap[k].f) k = l + 1;
        if (k === i) break;
        [heap[k], heap[i]] = [heap[i], heap[k]];
        i = k;
      }
    }
    return top;
  };
  push(start);
  const seen = new Set<string>();
  for (let n = 0; n < 2500 && heap.length; n++) {
    const c = pop();
    const r = tries(c, (a) => {
      const k = cell(a, 18, true);
      if (seen.has(k)) return null;
      seen.add(k);
      const node: Node = { s: s.save(), held: isJump(a), g: c.g + taste[a] + (a !== c.a ? 0.4 : 0) + (c.a > 0 && actInput(a, 1, true).x !== actInput(c.a, 1, true).x ? 1.6 : 0) + (isJump(a) && !isJump(c.a) ? 1 : 0), f: 0, a, p: c };
      node.f = node.g + est() * 1.7;
      if (done()) return [node];
      push(node);
      return null;
    });
    if (r) {
      s.load(root);
      return line(r[0]);
    }
  }
  let front: Node[] = [start];
  for (let t = 0; t < 90 && front.length; t++) {
    const next = new Map<string, Node>();
    for (const c of front) {
      const r = tries(c, (a) => {
        const k = cell(a, 24, false),
          f = est() + c.g * 0.05,
          was = next.get(k);
        if (was && was.f <= f) return null;
        const node: Node = { s: s.save(), held: isJump(a), g: c.g + 1, f, a, p: c };
        next.set(k, node);
        return done() ? [node] : null;
      });
      if (r) {
        s.load(root);
        return line(r[0]);
      }
    }
    const room = new Map<string, number>();
    front = [];
    for (const n of [...next.values()].sort((p, q) => p.f - q.f)) {
      const b = n.s.actors[0],
        k = `${(b.x / 110) | 0},${(b.y / 110) | 0},${n.s.way}`,
        have = room.get(k) ?? 0;
      if (have >= 4) continue;
      room.set(k, have + 1);
      front.push(n);
      if (front.length >= 160) break;
    }
  }
  s.load(root);
  return null;
}

/** The same moves as the plan, played by a finger: each change of the stick and each press strays on its own. */
function finger(acts: number[], held: boolean, rng: Rng, stray: number): Inp[] {
  const n = acts.length * HOLD,
    x: number[] = [],
    j: boolean[] = [];
  for (const a of acts) for (let k = 0; k < HOLD; k++) {
    const i = actInput(a, k, false);
    x.push(i.x);
    j.push(i.jump);
  }
  const off = () => Math.round(((rng.next() + rng.next() + rng.next() - 1.5) * 2 * stray) / DT);
  const shift = <T>(v: T[], from: T): T[] => {
    const out: T[] = [];
    let was = from,
      at = 0;
    for (let t = 0; t < n; t++) {
      if (v[t] === was) continue;
      const to = Math.max(at + 1, Math.min(n - 1, t + off()));
      for (; at < to; at++) out[at] = was;
      was = v[t];
    }
    for (; at < n; at++) out[at] = was;
    return out;
  };
  // Pressing again needs the finger to come up in between.
  const px = shift(x, x[0]),
    pj = shift(j, held);
  const out: Inp[] = [];
  let down = held;
  for (let t = 0; t < n; t++) {
    const i = noInput();
    i.x = px[t];
    i.jump = pj[t];
    i.jumpP = pj[t] && !down;
    down = pj[t];
    out.push(i);
  }
  acts.forEach((a, q) => {
    if (!isDash(a) && !isBash(a)) return;
    const t = Math.max(0, Math.min(n - 1, q * HOLD + off())),
      i = actInput(a, 0, false);
    Object.assign(out[t], { dashP: i.dashP, bashP: i.bashP, bash: i.bash, ax: i.ax, ay: i.ay });
    if (isDash(a)) for (let k = 0; k < 6 && t + k < n; k++) out[t + k].x = i.x;
  });
  return out;
}

/** Plays one plan up to the next landing or wall. True while the cat is still whole. */
function leap(s: Sim, hand: Inp[], step: (i: Inp) => boolean): Inp | null | false {
  let air = !s.actors[0].ground,
    wall = s.actors[0].wall;
  for (const i of hand) {
    if (!step(i)) return false;
    const b = s.actors[0];
    const landed = air && b.ground,
      touched = s.skills.wall && b.wall !== 0 && wall === 0;
    air = !b.ground;
    wall = b.wall;
    if (landed || touched) {
      const keep = noInput();
      keep.x = touched ? b.wall : i.x * 0.4;
      return keep;
    }
  }
  return null;
}
/** Whoever has slipped a few times picks the way that forgives the most. Several ways are tried in the head first. */
function best(s: Sim, to: number, held: boolean, rng: Rng): number[] | null {
  const root = s.save();
  let found: number[] | null = null,
    most = -1;
  for (let k = 0; k < 5 && most < 6; k++) {
    s.care = k < 4 ? 10 : 0;
    const acts = plan(s, to, held, Array.from({ length: N_ACT }, () => (k ? 0.8 + rng.next() * 1.6 : 1)));
    s.care = 0;
    if (!acts) {
      if (k < 3 && !found) k = 3;
      continue;
    }
    let good = 0;
    for (let q = 0; q < 6; q++) {
      s.load(root);
      const whole = (i: Inp) => {
        s.step([i]);
        return s.actors[0].warp <= 0 && !s.actors[0].dead;
      };
      if (leap(s, finger(acts, held, rng, STRAY), whole) !== false) good++;
    }
    s.load(root);
    if (good > most) {
      most = good;
      found = acts;
    }
  }
  return found;
}

const only = process.argv.slice(2).find((v) => REGIONS.some((r) => r.id === v)),
  crowd = Number(process.argv.slice(2).find((v) => /^\d+$/.test(v)) ?? 8),
  /** Other numbers give other travellers, so several runs side by side add up. */
  skip = Number(process.argv.slice(2).find((v) => /^from\d+$/.test(v))?.slice(4) ?? 0),
  foes = process.argv.includes('foes'),
  /** `tell51` prints every fall and every plan from mark 51 on. */
  tell = Number(process.argv.slice(2).find((v) => /^tell\d+$/.test(v))?.slice(4) ?? 1e9);
let bad = 0;
for (const R of REGIONS) {
  if (only && R.id !== only) continue;
  const L = R.make(),
    falls = L.path.map(() => 0),
    secs = L.path.map(() => 0),
    lost = L.path.map(() => 0);
  let deaths = 0;
  for (let who = skip; who < skip + crowd; who++) {
    const s = new Sim(L, 3 + who),
      rng = new Rng(who * 977 + 5);
    for (const r of REGIONS) {
      if (r.id === R.id) break;
      s.skills[r.ability!] = true;
    }
    s.actors = [newActor(L.spawn[0], L.spawn[1], 5)];
    if (!foes) for (const e of s.enemies) e.hp = 0;
    let held = false,
      here = 0,
      at = 0,
      far = -1,
      blind = 0;
    while (s.way < L.path.length - 1 && s.time < 1200) {
      s.doors.fill(1);
      s.bossOn = false;
      if (s.way > far) {
        if (L.shrines.some((q) => Math.abs(q.x - s.actors[0].x) < 90 && Math.abs(q.y - s.actors[0].y) < 90)) s.actors[0].hp = 5;
        far = s.way;
        here = 0;
        at = s.time;
        blind = 0;
      }
      const to = Math.min(L.path.length - 1, s.way + 1),
        mark = Math.min(L.path.length - 1, far + 1);
      const acts = best(s, to, held, rng);
      const step = (i: Inp): boolean => {
        const pre = [s.actors[0].x | 0, s.actors[0].y | 0];
        s.step([i]);
        held = i.jump;
        secs[mark] += DT;
        if (s.actors[0].warp <= 0 && !s.actors[0].dead) return true;
        const b = s.actors[0];
        if (mark >= tell) console.log(`  FALL mark ${mark} at ${pre} back to ${b.x | 0},${b.y | 0} t ${s.time.toFixed(1)}`);
        falls[mark]++;
        here++;
        for (let t = 0; t < 90; t++) s.step([noInput()]);
        if (b.hp <= 0 || b.dead) {
          deaths++;
          b.hp = 5;
          b.dead = false;
        }
        held = false;
        return false;
      };
      if (!acts) {
        // Nothing to be seen from here. A person looks around, goes back a little and starts again.
        blind++;
        for (let t = 0; t < 60; t++) if (!step(noInput())) break;
        const b = s.actors[0],
          off = (k: number) => Math.hypot(L.path[k][0] - b.x, L.path[k][1] - b.y);
        let near = Math.max(0, s.way - 12);
        for (let k = near; k <= s.way; k++) if (off(k) < off(near)) near = k;
        s.way = Math.max(0, near - (blind > 2 ? 1 : 0));
      }
      if (here > MOST || blind > 14 || s.time - at > 90) {
        lost[mark]++;
        Object.assign(s.actors[0], { x: L.path[mark][0], y: L.path[mark][1] - 6, vx: 0, vy: 0, dead: false, warp: 0 });
        s.way = mark;
        held = false;
        continue;
      }
      if (!acts) continue;
      if (mark >= tell) console.log(`  ${s.time.toFixed(1)} way ${s.way} at ${s.actors[0].x | 0},${s.actors[0].y | 0} ${s.actors[0].ground ? 'stands ' + s.actors[0].plat : 'wall ' + s.actors[0].wall} flood ${s.riseY | 0} plan ${acts.slice(0, 24).join('.')}`);
      const keep = leap(s, finger(acts, held, rng, STRAY), step);
      if (!keep) continue;
      const n = Math.round((LOOK[0] + rng.next() * (LOOK[1] - LOOK[0])) / DT);
      for (let t = 0; t < n; t++) if (!step(keep)) break;
    }
  }
  console.log(`\n${R.id} (${crowd} travellers)`);
  L.path.forEach((p, i) => {
    const f = falls[i] / crowd,
      t = secs[i] / crowd;
    if (f < 0.35 && !lost[i] && t < 6) return;
    // A place may cost a petal or so. Two for everybody, or one traveller who never gets past, is a wall.
    const hard = f >= 2 || lost[i] > 0;
    if (hard) bad++;
    console.log(`${hard ? 'HARD ' : '     '}mark ${String(i).padStart(2)} [${p}]  falls ${f.toFixed(2)}  ${t.toFixed(1)}s  given up ${lost[i]}/${crowd}`);
  });
  console.log(`     whole way ${(secs.reduce((a, v) => a + v, 0) / crowd).toFixed(0)}s, falls ${(falls.reduce((a, v) => a + v, 0) / crowd).toFixed(1)}, out of petals ${(deaths / crowd).toFixed(1)}`);
}
console.log(bad ? `\n${bad} place(s) a person would curse` : '\na person can pass everywhere');
process.exitCode = bad ? 1 : 0;
