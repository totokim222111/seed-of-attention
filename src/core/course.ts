import { clamp, lerp, Rng } from './math';
import { LevelBuilder, wobble, type Ability, type Biome, type Level, type Pt } from './level';

/** Short practice gates. The dream, the final exam and the endless challenge all use the same generator. */
export type GateKind = 'hop' | 'double' | 'wall' | 'bash' | 'dash' | 'fight' | 'mix';
export const GATE_KINDS: GateKind[] = ['hop', 'double', 'wall', 'bash', 'dash', 'fight', 'mix'];
export const GATE_NAME: Record<GateKind, string> = {
  hop: '달리고 뛰기', double: '이중 도약', wall: '벽 오르기', bash: '되울림', dash: '빛 질주', fight: '싸움', mix: '모두 이어서',
};
export const GATE_NEEDS: Record<GateKind, Ability[]> = {
  hop: [], double: ['double'], wall: ['wall'], bash: ['bash'], dash: ['dash'], fight: [], mix: ['double', 'wall', 'bash', 'dash'],
};
export interface GateSpan {
  kind: GateKind;
  x0: number;
  x1: number;
  start: Pt;
  goal: Pt;
  way0: number;
  way1: number;
}
/** A gate is behind the runner once it stands on the last ledge, or on anything past it. Flying over the ledge counts. */
/**
 * How far a runner has got, as one number that only grows: the next light of the trail, or a foe struck. A fight keeps the trail
 * where it is until the last foe falls, so without the blows a cat in the middle of one would count as standing still.
 */
export const headway = (s: { way: number; enemies: { hp: number }[] }) => s.enemies.reduce((n, e) => n - Math.max(0, e.hp), s.way * 1000);

export const passed = (g: GateSpan, way: number, a: { x: number; y: number; ground: boolean }) =>
  a.ground && way >= g.way1 && (way > g.way1 || a.x > g.goal[0] || Math.hypot(g.goal[0] - a.x, g.goal[1] - a.y) < 100);

export interface Course {
  level: Level;
  gates: GateSpan[];
}

const H = 1250;
class Cursor {
  x = 40;
  y = 700;
  b: LevelBuilder;
  way = 0;
  n = 0;
  constructor(id: string, name: string, biome: Biome, w: number, readonly rng: Rng) {
    this.b = new LevelBuilder(id, name, biome, w, H);
  }
  go(...p: Pt[]) {
    this.b.trail(...p);
    this.way += p.length;
  }
  /** A pad to stand on. Returns its right edge. */
  pad(w: number, drop = 620) {
    const top = wobble(this.x, this.x + w, this.y, this.rng, 5);
    this.b.poly([...top, [this.x + w, this.y + drop], [this.x, this.y + drop]], 20);
    this.x += w;
  }
}

type Maker = (c: Cursor, d: number) => void;
const keepY = (y: number) => clamp(y, 470, 900);

const makers: Record<Exclude<GateKind, 'mix'>, Maker> = {
  hop(c, d) {
    const r = c.rng;
    const n = 3 + r.int(d > 0.5 ? 3 : 2);
    for (let i = 0; i < n; i++) {
      const gap = r.range(85, lerp(130, 185, d));
      const y = keepY(c.y + r.range(-lerp(35, 78, d), 70));
      const style = r.next();
      const w = r.range(lerp(170, 100, d), lerp(260, 180, d));
      if (style < 0.16 + d * 0.1) {
        c.b.mover(c.x + gap + 20, y, Math.max(110, w * 0.8), r.chance(0.5) ? 34 : 0, r.chance(0.5) ? 34 : 14, r.range(2.8, 4), r.next());
        c.go([c.x + gap + 20 + w * 0.4, y - 17]);
        c.x += gap + 40 + Math.max(110, w * 0.8);
      } else if (style < 0.3 + d * 0.15) {
        c.b.leaf(c.x + gap, y, 104);
        c.go([c.x + gap + 52, y - 17]);
        c.x += gap + 104;
      } else {
        c.x += gap;
        c.y = y;
        const x0 = c.x;
        // Easy hops are only about distance. Later a thorn may stand where there is room to land before it.
        const thorn = d > 0.55 && w > 140 && r.chance(0.5);
        const wide = thorn ? w + 70 : w;
        c.pad(wide);
        if (thorn) c.b.thorn(x0 + wide * 0.56 - 20, y - 14, 40, 16);
        c.go([x0 + wide * 0.3, y - 17], [x0 + wide - 20, y - 17]);
        continue;
      }
      c.y = y;
    }
    c.x += r.range(80, 140);
  },
  double(c, d) {
    const r = c.rng;
    const n = 2 + r.int(2);
    for (let i = 0; i < n; i++) {
      const up = r.chance(0.45);
      const gap = up ? r.range(60, 150) : r.range(255, lerp(290, 345, d));
      const y = up ? keepY(c.y - r.range(135, lerp(160, 185, d))) : keepY(c.y + r.range(-45, 60));
      const w = r.range(lerp(190, 120, d), 230);
      c.go([c.x + gap * 0.5, Math.min(c.y, y) - 130]);
      c.x += gap;
      c.y = y;
      const x0 = c.x;
      c.pad(w);
      c.go([x0 + 34, y - 17], [x0 + w - 20, y - 17]);
    }
    c.x += r.range(90, 150);
  },
  wall(c, d) {
    const r = c.rng;
    const x0 = c.x;
    const w = r.range(150, 190),
      rise = Math.min(r.range(lerp(280, 380, d), lerp(360, 560, d)), c.y - 190);
    const top = c.y - rise;
    const near = x0 + 120;
    // Hanging trunk on the left, cliff on the right. Enter below the trunk, climb, step out on top.
    c.pad(120 + 70 + w + 10);
    c.b.poly([[near, top - 260], [near + 70, top - 260], [near + 70, c.y - 105], [near, c.y - 105]], 18, 'trunk');
    c.go([near + 35, c.y - 17], [near + 70 + w * 0.5, c.y - 60]);
    const steps = Math.max(2, Math.round(rise / 150));
    for (let i = 1; i <= steps; i++) c.go([near + 70 + w * 0.5, c.y - 60 - ((rise + 10) * i) / steps]);
    if (d > 0.45) c.b.thorn(near + 60, c.y - 105 - rise * 0.5, 22, 74, 'right');
    c.x = near + 70 + w;
    c.y = top;
    const x1 = c.x;
    c.pad(r.range(170, 240), 900);
    c.go([x1 + 60, top - 17], [c.x - 20, top - 17]);
    c.x += r.range(70, 130);
  },
  bash(c, d) {
    const r = c.rng;
    const n = 2 + r.int(d > 0.5 ? 4 : 2);
    let x = c.x + r.range(100, 140),
      y = c.y - r.range(70, 110);
    c.b.lantern([x, y]);
    c.go([x, y]);
    for (let i = 1; i < n; i++) {
      x += r.range(200, lerp(235, 280, d));
      y = clamp(y + r.range(-lerp(60, 110, d), 70), 330, 800);
      c.b.lantern([x, y]);
      c.go([x, y]);
    }
    c.x = x + r.range(170, 215);
    c.y = keepY(y + r.range(40, 120));
    const x0 = c.x;
    c.pad(r.range(170, 240));
    c.go([x0 + 50, c.y - 17], [c.x - 20, c.y - 17]);
    c.x += r.range(70, 130);
  },
  dash(c, d) {
    const r = c.rng;
    const n = 2 + r.int(2);
    for (let i = 0; i < n; i++) {
      if (r.chance(0.55)) {
        const x0 = c.x,
          w = r.range(270, 340);
        c.pad(w);
        const always = r.chance(0.6);
        c.b.beam(x0 + w * 0.5, c.y - 420, 430, true, always ? 1 : 2.1, always ? 2 : lerp(1.1, 1.5, d), r.next());
        c.go([x0 + w * 0.5 - 90, c.y - 17], [x0 + w * 0.5 + 92, c.y - 17], [c.x - 20, c.y - 17]);
        c.x += r.range(80, 130);
      } else {
        const gap = r.range(lerp(290, 330, d), lerp(330, 400, d));
        c.go([c.x + gap * 0.5, c.y - 90]);
        c.x += gap;
        c.y = keepY(c.y + r.range(-10, 60));
        const x0 = c.x,
          w = r.range(160, 220);
        c.pad(w);
        c.go([x0 + 36, c.y - 17], [c.x - 20, c.y - 17]);
        c.x += r.range(80, 120);
      }
    }
  },
  fight(c, d) {
    const r = c.rng;
    const g = `g${c.n}`,
      x0 = c.x,
      w = r.range(620, 760);
    c.pad(w);
    const roster = d < 0.3 ? (['beetle', 'fly'] as const) : d < 0.6 ? (['beetle', 'fly', 'spitter', 'moth'] as const) : (['beetle', 'fly', 'moth', 'knight', 'spitter'] as const);
    const n = 1 + r.int(d > 0.4 ? 3 : 2);
    for (let i = 0; i < n; i++) {
      const k = r.pick(roster);
      const x = x0 + 300 + (i * (w - 420)) / Math.max(1, n) + r.range(-20, 20);
      c.b.foe(k, x, k === 'fly' || k === 'moth' ? c.y - r.range(150, 200) : c.y - 30, g);
    }
    c.b.door({ id: g, x: x0 + w - 44, y: c.y - 520, w: 26, h: 530, rule: 'enemies', group: g });
    c.go([x0 + w * 0.5, c.y - 17], [x0 + w - 90, c.y - 17], [x0 + w + 8, c.y - 17]);
    c.pad(150);
    c.go([c.x - 24, c.y - 17]);
    c.x += r.range(80, 120);
  },
};

export function makeCourse(seed: number, kinds: GateKind[], d: number | ((i: number) => number), biome: Biome = 'spire', skills?: Ability[]): Course {
  const rng = new Rng(Math.imul(seed, 2654435761) ^ 0x51ed27);
  const c = new Cursor(`course-${seed}`, '시험의 길', biome, 40 + kinds.length * 3400, rng);
  c.y = 690;
  const gates: GateSpan[] = [];
  c.b.poly([[-60, -200], [40, -200], [40, H + 100], [-60, H + 100]], 0);
  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[i];
    const dd = typeof d === 'function' ? d(i) : d;
    const x0 = c.x,
      way0 = c.way;
    c.n = i;
    c.pad(rng.range(210, 270));
    const start: Pt = [x0 + 70, c.y - 40];
    if (i === 0) c.b.spawn(...start);
    c.go([c.x - 26, c.y - 17]);
    if (kind === 'mix') {
      const pool = (['hop', 'double', 'wall', 'bash', 'dash', 'fight'] as const).filter((k) => GATE_NEEDS[k].every((n) => !skills || skills.includes(n)));
      const first = rng.pick(pool);
      const rest = pool.filter((k) => k !== first);
      for (const k of [first, rng.pick(rest.length ? rest : pool)]) {
        makers[k](c, dd);
        c.pad(130);
        c.go([c.x - 60, c.y - 17]);
        c.x += rng.range(70, 110);
        c.n += 100;
      }
      c.x -= 80;
    } else makers[kind](c, dd);
    const goalPad = c.x;
    c.pad(200);
    const goal: Pt = [goalPad + 110, c.y - 17];
    c.go(goal);
    c.b.shrine(`g${i}`, goal[0], c.y, '');
    gates.push({ kind, x0, x1: c.x, start, goal, way0, way1: c.way - 1 });
    if (i < kinds.length - 1) c.x += 0;
  }
  c.b.water(-200, H - 90, c.x + 900);
  const level = c.b.trim(c.x + 420).build();
  return { level, gates };
}
