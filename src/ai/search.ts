import type { Pt } from '../core/level';
import type { Sim, Snap } from '../core/sim';
import { isJump, legal, N_ACT, runAction } from './actions';

/**
 * Sleep search. In a dream the cat may rewind the real physics, so it can look for one way through a gate.
 * The found path becomes a lesson for the network. During play and exams this search is never available.
 */
export interface Found {
  ok: boolean;
  actions: number[];
  expanded: number;
  end: Snap;
}
interface Node {
  s: Snap;
  held: boolean;
  g: number;
  f: number;
  a: number;
  p: Node | null;
}

export function remaining(path: Pt[], way: number, x: number, y: number, last: number): number {
  let d = Math.hypot(path[way][0] - x, path[way][1] - y);
  for (let i = way; i < last; i++) d += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
  return d;
}

/** Everything costs the same, standing still a little more. */
const PLAIN = Array.from({ length: N_ACT }, (_, i) => (i ? 1 : 1.15));

class Heap {
  a: Node[] = [];
  push(n: Node) {
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): Node | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0],
      end = a.pop()!;
    if (a.length) {
      a[0] = end;
      let i = 0;
      for (;;) {
        let k = i;
        const l = i * 2 + 1;
        if (l < a.length && a[l].f < a[k].f) k = l;
        if (l + 1 < a.length && a[l + 1].f < a[k].f) k = l + 1;
        if (k === i) break;
        [a[k], a[i]] = [a[i], a[k]];
        i = k;
      }
    }
    return top;
  }
}

function groupHp(s: Sim, x: number): number {
  // Enemies only matter while they lock a door ahead.
  let hp = 0;
  for (let i = 0; i < s.L.doors.length; i++) {
    const d = s.L.doors[i];
    if (d.rule !== 'enemies' || s.doors[i] >= 1 || Math.abs(d.x - x) > 1500) continue;
    for (const e of s.enemies) if (e.group === d.group && e.hp > 0) hp += e.hp + 1;
  }
  return hp;
}

/** While something still guards the way, its whereabouts are part of the situation. */
function foeKey(s: Sim): string {
  const a = s.actors[0];
  const g = groupHp(s, a.x);
  if (g <= 0) return '0';
  let near = 1e9,
    k = '';
  for (const e of s.enemies) {
    if (e.hp <= 0 || !e.group) continue;
    const d = Math.hypot(e.x - a.x, e.y - a.y);
    if (d < near) {
      near = d;
      k = `${(e.x / 45) | 0},${(e.y / 45) | 0},${e.st}`;
    }
  }
  return `${g},${k}`;
}

export function search(sim: Sim, last: number, budget = 5000, held = false, toll: number[] = PLAIN, greedy = 1.7): Found {
  const path = sim.L.path;
  const heap = new Heap();
  const seen = new Map<string, number>();
  const root = sim.save();
  const hp0 = sim.actors[0].hp;
  const est = () => {
    const a = sim.actors[0];
    let d = remaining(path, Math.min(sim.way, last), a.x, a.y, last) / 34;
    const g = groupHp(sim, a.x);
    if (g > 0) {
      let near = 1e9;
      for (const e of sim.enemies) if (e.hp > 0 && e.group) near = Math.min(near, Math.hypot(e.x - a.x, e.y - a.y));
      d = 70 + g * 1.7 + Math.max(0, near - 60) / 40;
    }
    return d;
  };
  heap.push({ s: root, held, g: 0, f: est(), a: -1, p: null });
  let n = 0,
    best: Node | null = null,
    bestH = Infinity;
  const ok: boolean[] = [];
  const timed = sim.L.beams.length > 0 || sim.L.plats.some((p) => p.kind === 'mover');
  while (n < budget) {
    const cur = heap.pop();
    if (!cur) break;
    n++;
    sim.load(cur.s);
    legal(sim, 0, ok);
    for (let a = 0; a < N_ACT; a++) {
      if (!ok[a]) continue;
      sim.load(cur.s);
      const me = sim.actors[0];
      if (a === 8 || a === 9 || a === 10 || a === 11 || a === 12) {
        // Swings only when something can be struck soon keeps the tree small.
        if (!sim.enemies.some((e) => e.hp > 0 && Math.hypot(e.x - me.x, e.y - me.y) < 150)) continue;
      }
      runAction(sim, a, cur.held);
      const b = sim.actors[0];
      if (b.dead) continue;
      const g = cur.g + toll[a];
      const h = est() * greedy + (hp0 - b.hp) * 16;
      const key = `${(b.x / 15) | 0},${(b.y / 15) | 0},${(b.vx / 150) | 0},${(b.vy / 170) | 0},${b.ground ? 1 : 0}${b.dbl ? 1 : 0}${b.dashAir ? 1 : 0}${isJump(a) ? 1 : 0},${sim.way},${foeKey(sim)},${timed ? ((sim.time * 4) | 0) % 13 : 0}`;
      const was = seen.get(key);
      if (was !== undefined && was <= g) continue;
      seen.set(key, g);
      const node: Node = { s: sim.save(), held: isJump(a), g, f: g + h, a, p: cur };
      if (h < bestH) {
        bestH = h;
        best = node;
      }
      if (sim.way >= last && b.ground && Math.hypot(path[last][0] - b.x, path[last][1] - b.y) < 78) {
        return { ok: true, actions: trace(node), expanded: n, end: node.s };
      }
      heap.push(node);
    }
  }
  sim.load(root);
  return { ok: false, actions: best ? trace(best) : [], expanded: n, end: best ? best.s : root };
}
function trace(n: Node): number[] {
  const out: number[] = [];
  for (let c: Node | null = n; c && c.a >= 0; c = c.p) out.push(c.a);
  return out.reverse();
}

/** Time-synchronous search for places where something moves or fights back. */
export function beam(sim: Sim, last: number, width = 36, depth = 170, held = false, toll: number[] = PLAIN): Found {
  const path = sim.L.path;
  const root = sim.save();
  const hp0 = sim.actors[0].hp;
  const est = () => {
    const a = sim.actors[0];
    let d = remaining(path, Math.min(sim.way, last), a.x, a.y, last) / 34;
    const g = groupHp(sim, a.x);
    if (g > 0) {
      let near = 1e9;
      for (const e of sim.enemies) if (e.hp > 0 && e.group) near = Math.min(near, Math.hypot(e.x - a.x, e.y - a.y) + (e.st === 2 ? 60 : 0));
      d = 70 + g * 2.2 + Math.max(0, near - 50) / 34;
    }
    return d + (hp0 - a.hp) * 14 + (a.ground ? 0 : 0.2);
  };
  let front: Node[] = [{ s: root, held, g: 0, f: est(), a: -1, p: null }];
  let expanded = 0;
  const ok: boolean[] = [];
  let best = front[0];
  for (let t = 1; t <= depth && front.length; t++) {
    const next = new Map<string, Node>();
    for (const cur of front) {
      expanded++;
      sim.load(cur.s);
      legal(sim, 0, ok);
      const me = sim.actors[0];
      const near = sim.enemies.some((e) => e.hp > 0 && Math.hypot(e.x - me.x, e.y - me.y) < 135);
      for (let a = 0; a < N_ACT; a++) {
        if (!ok[a] || (a >= 8 && a <= 12 && (!near || me.atkCd > 0.05))) continue;
        sim.load(cur.s);
        runAction(sim, a, cur.held);
        const b = sim.actors[0];
        if (b.dead) continue;
        const g = cur.g + toll[a] - 1;
        const f = est() + g;
        const key = `${(b.x / 26) | 0},${(b.y / 26) | 0},${(b.vx / 220) | 0},${(b.vy / 260) | 0},${b.ground ? 1 : 0}${b.dbl ? 1 : 0}${b.dashAir ? 1 : 0}${isJump(a) ? 1 : 0},${b.hp},${sim.way},${groupHp(sim, b.x)}`;
        const was = next.get(key);
        if (was && was.f <= f) continue;
        const node: Node = { s: sim.save(), held: isJump(a), g, f, a, p: cur };
        next.set(key, node);
        if (f < best.f) best = node;
        if (sim.way >= last && b.ground && Math.hypot(path[last][0] - b.x, path[last][1] - b.y) < 78) return { ok: true, actions: trace(node), expanded, end: node.s };
      }
    }
    front = [...next.values()].sort((p, q) => p.f - q.f).slice(0, width);
  }
  sim.load(root);
  return { ok: false, actions: trace(best), expanded, end: best.s };
}

export function solve(sim: Sim, last: number, held = false, toll: number[] = PLAIN): Found {
  const busy = sim.enemies.some((e) => e.hp > 0);
  return busy ? beam(sim, last, 36, 170, held, toll) : search(sim, last, 5000, held, toll);
}
