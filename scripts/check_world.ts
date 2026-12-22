/**
 * World check: every place a traveller can appear must be dry, solid ground, and every stretch of every region must be
 * passable with exactly the abilities owned at that point. Run with `npm run check:world`.
 */
import { REGIONS } from '../src/data/regions';
import { newActor, noInput, Sim } from '../src/core/sim';
import { isJump, legal, N_ACT, runAction } from '../src/ai/actions';

interface Node { s: ReturnType<Sim['save']>; held: boolean; g: number; f: number; a: number; p: Node | null }
/** Reaches the next trail mark: standing, holding a wall, or already past it. Wide first, then in step with moving things. */
function reach(s: Sim, to: number, held: boolean): number[] | null {
  const path = s.L.path,
    ok: boolean[] = [],
    root = s.save();
  const trace = (n: Node) => {
    const out: number[] = [];
    for (let c: Node | null = n; c && c.a >= 0; c = c.p) out.push(c.a);
    return out.reverse();
  };
  const est = () => {
    const a = s.actors[0],
      i = Math.min(s.way, to);
    let d = Math.hypot(path[i][0] - a.x, path[i][1] - a.y);
    for (let k = i; k < to; k++) d += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    return d / 34 + (5 - a.hp) * 9;
  };
  const done = () => {
    const b = s.actors[0];
    return (s.way >= to && (b.ground || s.way >= to + 2 || (b.wall !== 0 && s.skills.wall))) || (to === path.length - 1 && Math.hypot(path[to][0] - b.x, path[to][1] - b.y) < 80);
  };
  const key = (a: number, fine: boolean) => {
    const b = s.actors[0],
      q = fine ? 16 : 24;
    return [(b.x / q) | 0, (b.y / q) | 0, (b.vx / 170) | 0, (b.vy / 190) | 0, +b.ground, +b.dbl, +b.dashAir, +isJump(a), s.way, fine ? (s.time * 3) | 0 : 0].join();
  };
  const start: Node = { s: root, held, g: 0, f: 0, a: -1, p: null };
  const open: Node[] = [start],
    seen = new Set<string>();
  for (let n = 0; n < 3500 && open.length; n++) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const c = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    s.load(c.s);
    legal(s, 0, ok);
    for (let a = 0; a < N_ACT; a++) {
      if (!ok[a] || (a >= 8 && a <= 11)) continue;
      s.load(c.s);
      runAction(s, a, c.held);
      if (s.actors[0].dead || s.actors[0].warp > 0) continue;
      const k = key(a, true);
      if (seen.has(k)) continue;
      seen.add(k);
      const node: Node = { s: s.save(), held: isJump(a), g: c.g + 1, f: c.g + 1 + est() * 1.8, a, p: c };
      if (done()) return trace(node);
      open.push(node);
    }
  }
  let front: Node[] = [start];
  for (let t = 0; t < 90 && front.length; t++) {
    const next = new Map<string, Node>();
    for (const c of front) {
      s.load(c.s);
      legal(s, 0, ok);
      for (let a = 0; a < N_ACT; a++) {
        if (!ok[a]) continue;
        s.load(c.s);
        runAction(s, a, c.held);
        if (s.actors[0].dead || s.actors[0].warp > 0) continue;
        const k = key(a, false),
          f = est(),
          was = next.get(k);
        if (was && was.f <= f) continue;
        const node: Node = { s: s.save(), held: isJump(a), g: t, f, a, p: c };
        if (done()) return trace(node);
        next.set(k, node);
      }
    }
    front = [...next.values()].sort((p, q) => p.f - q.f).slice(0, 70);
  }
  return null;
}

let bad = 0;
const say = (ok: boolean, text: string) => {
  if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + text);
};
const order = REGIONS.map((r) => r.id);
for (const R of REGIONS) {
  const L = R.make();
  const at: [string, number, number][] = [['spawn', L.spawn[0], L.spawn[1]], ...L.shrines.map((s) => [s.id, s.x, s.y - 40] as [string, number, number])];
  for (const [name, x, y] of at) {
    const s = new Sim(L, 1);
    s.actors = [newActor(x, y, 5)];
    for (let t = 0; t < 240; t++) s.step([noInput()]);
    say(s.actors[0].ground && s.actors[0].hp === 5, `${R.id} ${name}`);
  }
  const skills = { double: false, wall: false, bash: false, dash: false } as Record<string, boolean>;
  for (const o of order.slice(0, order.indexOf(R.id))) skills[REGIONS.find((r) => r.id === o)!.ability!] = true;
  const s = new Sim(L, 3);
  s.skills = skills as typeof s.skills;
  s.actors = [newActor(L.spawn[0], L.spawn[1], 5)];
  let held = false,
    steps = 0,
    stuck = 0;
  while (s.way < L.path.length - 1 && stuck < 3 && steps < 4000) {
    // Doors open to puzzles and guardians, which are checked on their own.
    s.doors.fill(1);
    s.bossOn = false;
    s.actors[0].hp = 5;
    const to = Math.min(L.path.length - 1, s.way + 1);
    const root = s.save();
    const r = reach(s, to, held);
    s.load(root);
    if (!r) {
      stuck++;
      say(false, `${R.id} trail ${to} [${L.path[to]}] from ${s.actors[0].x | 0},${s.actors[0].y | 0}`);
      s.actors[0].x = L.path[to][0];
      s.actors[0].y = L.path[to][1] - 6;
      s.actors[0].vx = s.actors[0].vy = 0;
      s.way = to;
      continue;
    }
    for (const a of r) {
      runAction(s, a, held);
      held = isJump(a);
      steps++;
    }
  }
  say(s.way >= L.path.length - 1, `${R.id} trail ${s.way}/${L.path.length - 1} in ${(steps / 10).toFixed(0)}s`);
}
console.log(bad ? `${bad} problem(s)` : 'world is sound');
process.exitCode = bad ? 1 : 0;
