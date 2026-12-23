/**
 * Runs every region once with the real physics and writes down where a calm, sure-footed traveller would go.
 * The light flies along these lines when it shows the way. Run with `npm run make:traces` after a region changes.
 */
import { writeFileSync } from 'node:fs';
import { REGIONS } from '../src/data/regions';
import { newActor, Sim } from '../src/core/sim';
import { HOLD, actInput, isBash, isDash, isJump, legal, N_ACT } from '../src/ai/actions';

interface Node { s: ReturnType<Sim['save']>; held: boolean; g: number; f: number; a: number; p: Node | null }
const DAWN = process.argv.includes('--svg');

/** What a move costs beyond its time. A calm traveller keeps going, jumps when there is a reason and never dithers. */
function toll(a: number, before: number): number {
  let c = 1;
  if (a === 0) c += 0.5;
  if (isJump(a) && !isJump(before)) c += 1.6;
  if (isDash(a)) c += 1.2;
  if (isBash(a)) c += 0.4;
  if (a !== before && !isJump(a)) c += 0.35;
  return c;
}

function reach(s: Sim, to: number, held: boolean, prev: number): number[] | null {
  const path = s.L.path,
    ok: boolean[] = [],
    root = s.save();
  const est = () => {
    const a = s.actors[0],
      i = Math.min(s.way, to);
    let d = Math.hypot(path[i][0] - a.x, path[i][1] - a.y);
    for (let k = i; k < to; k++) d += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1]);
    return d / 34;
  };
  const done = () => {
    const b = s.actors[0];
    if (to === path.length - 1 && Math.hypot(path[to][0] - b.x, path[to][1] - b.y) < 80) return true;
    // In a long shaft there is nothing to stand on. Falling past the mark is enough.
    const next = path[to + 1];
    const drop = next && next[1] - path[to][1] > 300 && Math.abs(next[0] - path[to][0]) < 90;
    return s.way >= to && (b.ground || drop || s.way >= to + 2 || (b.wall !== 0 && s.skills.wall));
  };
  const key = (a: number) => {
    const b = s.actors[0];
    return [(b.x / 14) | 0, (b.y / 14) | 0, (b.vx / 150) | 0, (b.vy / 170) | 0, +b.ground, +b.dbl, +b.dashAir, +isJump(a), s.way, (s.time * 3) | 0].join();
  };
  const heap: Node[] = [];
  const push = (n: Node) => {
    heap.push(n);
    let i = heap.length - 1;
    while (i > 0) {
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
      let i = 0;
      for (;;) {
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
  for (const [greed, budget] of [[1.15, 26000], [1.8, 26000]] as const) {
    const seen = new Map<string, number>();
    heap.length = 0;
    push({ s: root, held, g: 0, f: 0, a: prev, p: null });
    for (let n = 0; n < budget && heap.length; n++) {
      const c = pop();
      s.load(c.s);
      legal(s, 0, ok);
      for (let a = 0; a < N_ACT; a++) {
        if (!ok[a] || (a >= 8 && a <= 12)) continue;
        s.load(c.s);
        for (let k = 0; k < HOLD; k++) s.step([actInput(a, k, c.held)]);
        const b = s.actors[0];
        if (b.dead || b.warp > 0 || b.hp < 5) continue;
        const g = c.g + toll(a, c.a);
        const k = key(a),
          was = seen.get(k);
        if (was !== undefined && was <= g) continue;
        seen.set(k, g);
        const node: Node = { s: s.save(), held: isJump(a), g, f: g + est() * greed, a, p: c };
        if (done()) {
          const out: number[] = [];
          for (let q: Node | null = node; q && q.p; q = q.p) out.push(q.a);
          return out.reverse();
        }
        push(node);
      }
    }
  }
  // Where walls hide the way, look wide instead: many bodies in step, only the nearest ones go on.
  let front: Node[] = [{ s: root, held, g: 0, f: 0, a: prev, p: null }];
  for (let t = 0; t < 110 && front.length; t++) {
    const next = new Map<string, Node>();
    for (const c of front) {
      s.load(c.s);
      legal(s, 0, ok);
      for (let a = 0; a < N_ACT; a++) {
        if (!ok[a] || (a >= 8 && a <= 12)) continue;
        s.load(c.s);
        for (let k = 0; k < HOLD; k++) s.step([actInput(a, k, c.held)]);
        const b = s.actors[0];
        if (b.dead || b.warp > 0 || b.hp < 5) continue;
        const k = [(b.x / 24) | 0, (b.y / 24) | 0, (b.vx / 170) | 0, (b.vy / 190) | 0, +b.ground, +b.dbl, +b.dashAir, +isJump(a), s.way].join();
        const f = est() + c.g * 0.05,
          was = next.get(k);
        if (was && was.f <= f) continue;
        const node: Node = { s: s.save(), held: isJump(a), g: c.g + toll(a, c.a), f, a, p: c };
        if (done()) {
          const out: number[] = [];
          for (let q: Node | null = node; q && q.p; q = q.p) out.push(q.a);
          return out.reverse();
        }
        next.set(k, node);
      }
    }
    // Only a few from each corner go on, or everyone would gather under a ledge that has to be climbed from elsewhere.
    const room = new Map<string, number>();
    front = [];
    for (const n of [...next.values()].sort((p, q) => p.f - q.f)) {
      const b = n.s.actors[0],
        k = `${(b.x / 110) | 0},${(b.y / 110) | 0},${n.s.way}`,
        have = room.get(k) ?? 0;
      if (have >= 4) continue;
      room.set(k, have + 1);
      front.push(n);
      if (front.length >= 240) break;
    }
  }
  return null;
}

/** Jumps worth showing, by the number drawn next to them in the --svg pictures. Everything else the player finds alone. */
const PICK: Record<string, number[]> = { pond: [2, 3, 5, 6, 7, 9, 12], sluice: [0, 2, 3, 5, 12, 13, 14, 15], canopy: [5, 6, 7, 8, 9, 11], foundry: [4, 5, 6, 8, 10], spire: [1, 2, 3, 5] };

const out: string[] = [],
  dots: string[] = [];
for (const R of REGIONS) {
  const L = R.make();
  const s = new Sim(L, 3);
  const skills: Record<string, boolean> = { double: false, wall: false, bash: false, dash: false };
  for (const r of REGIONS) {
    if (r.id === R.id) break;
    skills[r.ability!] = true;
  }
  s.skills = skills as typeof s.skills;
  s.actors = [newActor(L.spawn[0], L.spawn[1], 5)];
  for (const e of s.enemies) e.hp = 0;
  s.bossOn = false;
  const line: { x: number; y: number; g: boolean; w: number }[] = [];
  let held = false,
    prev = 0,
    lost = 0;
  const past: { s: ReturnType<Sim['save']>; held: boolean; prev: number; n: number }[] = [];
  while (s.way < L.path.length - 1 && lost < 4 && line.length < 9000) {
    s.doors.fill(1);
    s.actors[0].hp = 5;
    const to = Math.min(L.path.length - 1, s.way + 1);
    const root = s.save();
    let r = reach(s, to, held, prev);
    s.load(root);
    // Flying into a dead end means the leap before was wrong, so take a few steps back and aim further.
    for (let back = 1; !r && back <= 4 && past.length >= back; back++) {
      const q = past[past.length - back];
      s.load(q.s);
      r = reach(s, to, q.held, q.prev);
      if (r) {
        s.load(q.s);
        held = q.held;
        prev = q.prev;
        line.length = q.n;
        past.length -= back;
      } else s.load(root);
    }
    if (r) past.push({ s: s.save(), held, prev, n: line.length });
    if (!r) {
      lost++;
      console.log('LOST', R.id, to, L.path[to], s.actors[0].x | 0, s.actors[0].y | 0);
      Object.assign(s.actors[0], { x: L.path[to][0], y: L.path[to][1] - 6, vx: 0, vy: 0 });
      s.way = to;
      continue;
    }
    for (const a of r) {
      for (let k = 0; k < HOLD; k++) {
        s.step([actInput(a, k, held)]);
        if (k % 4 === 3) line.push({ x: s.actors[0].x, y: s.actors[0].y, g: s.actors[0].ground, w: s.way });
      }
      held = isJump(a);
      prev = a;
      // The gift is taken on the way, exactly as the player will take it.
      if (R.ability && s.got.includes(`${R.id}:${R.ability}`)) s.skills[R.ability] = true;
    }
  }
  // Keep a point wherever the line bends, so arcs stay round and level ground stays small.
  const keep = [0];
  for (let i = 1; i < line.length - 1; i++) {
    const a = line[keep[keep.length - 1]],
      b = line[i],
      c = line[i + 1];
    const l = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    let off = 0;
    for (let k = keep[keep.length - 1] + 1; k <= i; k++) off = Math.max(off, Math.abs((c.x - a.x) * (a.y - line[k].y) - (a.x - line[k].x) * (c.y - a.y)) / l);
    if (off > 1.6 || b.g !== c.g || Math.hypot(b.x - a.x, b.y - a.y) > 150) keep.push(i);
  }
  keep.push(line.length - 1);
  const flat = keep.map((i) => `${Math.round(line[i].x)},${Math.round(line[i].y)},${line[i].g ? 0 : 1},${line[i].w}`);
  out.push(`  ${R.id}: '${flat.join(' ')}',`);
  console.log(R.id, `${line.length} samples`, `${keep.length} kept`, `${lost} lost`);
  const spans: [number, number][] = [];
  let open = -1;
  line.forEach((q, i) => {
    if (!q.g && open < 0) open = i;
    if ((q.g || i === line.length - 1) && open >= 0) {
      if (i - open > 8) spans.push([open, i]);
      open = -1;
    }
  });
  const groups: string[] = [];
  for (const n of PICK[R.id]) {
    const [a, b] = spans[n];
    // Evenly along the flight, a little clear of take-off and landing.
    let len = 0;
    const at = [0];
    for (let i = a + 1; i <= b; i++) {
      const d = Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
      at.push((len += d > 120 ? 0 : d));
    }
    const m = Math.max(3, Math.min(15, Math.round((len - 70) / 56)));
    const pts: string[] = [];
    for (let k = 0; k < m; k++) {
      const want = 44 + ((len - 78) * k) / (m - 1);
      let i = 1;
      while (i < at.length - 1 && at[i] < want) i++;
      const u = (want - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1]);
      const p = line[a + i - 1],
        q = line[a + i];
      const jump = Math.hypot(q.x - p.x, q.y - p.y) > 120;
      pts.push(`${Math.round(jump ? q.x : p.x + (q.x - p.x) * u)},${Math.round(jump ? q.y : p.y + (q.y - p.y) * u)}`);
    }
    groups.push(pts.join(' '));
  }
  dots.push(`  ${R.id}: [${groups.map((g) => `'${g}'`).join(', ')}],`);
  if (DAWN) {
    const body: string[] = [];
    for (const p of L.polys) body.push(`<polygon points="${p.pts.map((q) => q.join()).join(' ')}" fill="#23424a"/>`);
    for (const p of L.plats) body.push(`<line x1="${p.x}" x2="${p.x + p.w}" y1="${p.y}" y2="${p.y}" stroke="#6fd0b0" stroke-width="7"/>`);
    for (const h of L.hazards) body.push(`<rect x="${h.x}" y="${h.y}" width="${h.w}" height="${h.h}" fill="#e0506a"/>`);
    for (const [x, y] of L.lanterns) body.push(`<circle cx="${x}" cy="${y}" r="16" fill="#ffd070"/>`);
    for (const q of L.pickups) body.push(`<circle cx="${q.x}" cy="${q.y}" r="16" fill="${q.kind === 'seed' ? '#fff' : q.kind === 'dew' ? '#8f8' : '#f8f'}"/>`);
    for (const q of L.shrines) body.push(`<rect x="${q.x - 14}" y="${q.y - 90}" width="28" height="90" fill="#7ff"/>`);
    L.path.forEach((q, i) => body.push(`<text x="${q[0]}" y="${q[1]}" font-size="26" fill="#fff">${i}</text>`));
    for (let i = 1; i < line.length; i++) if (Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y) < 120) body.push(`<line x1="${line[i - 1].x | 0}" y1="${line[i - 1].y | 0}" x2="${line[i].x | 0}" y2="${line[i].y | 0}" stroke="${line[i].g ? '#9fb' : '#fd6'}" stroke-width="6"/>`);
    spans.forEach(([a, b], n) => {
      const m = line[(a + b) >> 1];
      body.push(`<text x="${m.x | 0}" y="${(m.y | 0) - 20}" font-size="34" fill="#f66">#${n}</text>`);
    });
    for (const g of groups) for (const q of g.split(' ')) body.push(`<circle cx="${q.split(',')[0]}" cy="${q.split(',')[1]}" r="11" fill="#fff"/>`);
    writeFileSync(`${process.argv[process.argv.indexOf('--svg') + 1]}/${R.id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.w} ${L.h}" style="background:#0a1a20">${body.join('')}</svg>`);
  }
}
writeFileSync(
  'src/data/traces.ts',
  `/** Made by scripts/make_traces.ts. One calm run through each region: x, y, whether the cat was in the air, and the trail mark behind it. */\nexport const TRACE: Record<string, string> = {\n${out.join('\n')}\n};\n/** Drops of light along the jumps that teach something, one string per jump. */\nexport const DROPS: Record<string, string[]> = {\n${dots.join('\n')}\n};\n`,
);
