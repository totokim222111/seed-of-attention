import { clamp, Rng } from './math';

/** Level data shared by the game, the dream worker and the offline trainer. No DOM, no renderer. */
export type Pt = [number, number];
export type Biome = 'pond' | 'sluice' | 'canopy' | 'foundry' | 'spire';
export type Ability = 'double' | 'wall' | 'bash' | 'dash';
export type EnemyKind = 'beetle' | 'fly' | 'spitter' | 'moth' | 'knight';
export type BossKind = 'husk' | 'leviathan' | 'archon' | 'heart' | 'oracle';

export interface Poly {
  pts: Pt[];
  /** Surface character for the renderer. */
  look?: 'rock' | 'trunk' | 'float';
}
export interface PlatDef {
  x: number;
  y: number;
  w: number;
  kind: 'branch' | 'leaf' | 'mover';
  mx?: number;
  my?: number;
  period?: number;
  phase?: number;
}
export interface HazardDef {
  x: number;
  y: number;
  w: number;
  h: number;
  dir?: 'up' | 'down' | 'left' | 'right';
}
export interface BeamDef {
  x: number;
  y: number;
  len: number;
  vertical: boolean;
  period: number;
  on: number;
  phase: number;
}
export interface DoorDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** bells: number of bells that must ring. crack: broken by a charging beetle or a returned seed. enemies: opens when the listed group is gone. */
  rule: 'bells' | 'crack' | 'enemies' | 'flag' | 'boss';
  need?: number;
  group?: string;
  flag?: string;
}
export interface Level {
  id: string;
  name: string;
  biome: Biome;
  w: number;
  h: number;
  spawn: Pt;
  polys: Poly[];
  plats: PlatDef[];
  hazards: HazardDef[];
  water: { x: number; y: number; w: number; safe?: boolean }[];
  drafts: { x: number; y: number; w: number; h: number; power: number }[];
  beams: BeamDef[];
  lotus: { x: number; y: number; power: number }[];
  lanterns: Pt[];
  bells: { x: number; y: number; door: string }[];
  doors: DoorDef[];
  enemies: { kind: EnemyKind; x: number; y: number; group?: string }[];
  pickups: { id: string; kind: 'ability' | 'seed' | 'dew'; x: number; y: number; ability?: Ability }[];
  shrines: { id: string; x: number; y: number; name: string }[];
  portals: { x: number; y: number; w: number; h: number; to: string; at: 'start' | 'end'; label: string }[];
  hints: { x: number; y: number; r: number; key: string; text: string; until?: string }[];
  notes: { x: number; y: number; r: number; id: string }[];
  rise?: { trigger: number; y0: number; y1: number; speed: number; topY: number };
  boss?: { kind: BossKind; x: number; y: number; x0: number; x1: number; floor: number; ceil: number };
  /** Light trail. It guides the player and is the only goal signal the cat's mind receives. */
  path: Pt[];
  sdf: Sdf;
}

const BAND = 80;
/** Signed distance field. Smooth organic ground costs the same as a flat box. */
export class Sdf {
  readonly cell = 8;
  readonly cols: number;
  readonly rows: number;
  readonly d: Float32Array;
  constructor(readonly w: number, readonly h: number, polys: Poly[]) {
    const c = this.cell;
    this.cols = Math.ceil(w / c) + 3;
    this.rows = Math.ceil(h / c) + 3;
    const { cols, rows } = this;
    const dist = new Float32Array(cols * rows).fill(BAND * BAND);
    const inside = new Uint8Array(cols * rows);
    const xs: number[] = [];
    const box = polys.map(({ pts }) => {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of pts) {
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      }
      return b;
    });
    const within = (k: number, x: number, y: number) => {
      const b = box[k];
      if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return false;
      const q = polys[k].pts;
      let hit = false;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > y !== q[j][1] > y && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) hit = !hit;
      return hit;
    };
    /** Parts of an edge that are buried inside a neighbour are not surface. Without this, joints would glow and push. */
    const surface = (self: number, a: Pt, b: Pt): [Pt, Pt][] => {
      const near: number[] = [];
      for (let k = 0; k < polys.length; k++) {
        if (k === self) continue;
        const q = box[k];
        if (Math.min(a[0], b[0]) <= q[2] + 3 && Math.max(a[0], b[0]) >= q[0] - 3 && Math.min(a[1], b[1]) <= q[3] + 3 && Math.max(a[1], b[1]) >= q[1] - 3) near.push(k);
      }
      if (!near.length) return [[a, b]];
      near.push(self);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n = Math.max(1, Math.ceil(l / 9));
      const nx = (-(b[1] - a[1]) / l) * 2.5,
        ny = ((b[0] - a[0]) / l) * 2.5;
      const out: [Pt, Pt][] = [];
      let from = -1;
      for (let i = 0; i <= n; i++) {
        let keep = false;
        if (i < n) {
          const u = (i + 0.5) / n;
          const x = a[0] + (b[0] - a[0]) * u,
            y = a[1] + (b[1] - a[1]) * u;
          keep = !(near.some((k) => within(k, x + nx, y + ny)) && near.some((k) => within(k, x - nx, y - ny)));
        }
        if (keep && from < 0) from = i;
        if (!keep && from >= 0) {
          const p = (t: number): Pt => [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n];
          out.push([p(from), p(i)]);
          from = -1;
        }
      }
      return out;
    };
    for (let pi = 0; pi < polys.length; pi++) {
      const { pts } = polys[pi];
      const n = pts.length;
      let minY = Infinity,
        maxY = -Infinity;
      const edges: [Pt, Pt][] = [];
      for (let i = 0; i < n; i++) {
        minY = Math.min(minY, pts[i][1]);
        maxY = Math.max(maxY, pts[i][1]);
        for (const e of surface(pi, pts[i], pts[(i + 1) % n])) edges.push(e);
      }
      for (const [a, b] of edges) {
        const x0 = clamp(Math.floor((Math.min(a[0], b[0]) - BAND) / c) + 1, 0, cols - 1);
        const x1 = clamp(Math.ceil((Math.max(a[0], b[0]) + BAND) / c) + 1, 0, cols - 1);
        const y0 = clamp(Math.floor((Math.min(a[1], b[1]) - BAND) / c) + 1, 0, rows - 1);
        const y1 = clamp(Math.ceil((Math.max(a[1], b[1]) + BAND) / c) + 1, 0, rows - 1);
        const ex = b[0] - a[0],
          ey = b[1] - a[1];
        const ll = ex * ex + ey * ey || 1;
        for (let gy = y0; gy <= y1; gy++) {
          const py = (gy - 1) * c - a[1];
          for (let gx = x0; gx <= x1; gx++) {
            const px = (gx - 1) * c - a[0];
            let t = (px * ex + py * ey) / ll;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const dx = px - ex * t,
              dy = py - ey * t;
            const dd = dx * dx + dy * dy;
            const k = gy * cols + gx;
            if (dd < dist[k]) dist[k] = dd;
          }
        }
      }
      const r0 = clamp(Math.floor(minY / c) + 1, 0, rows - 1),
        r1 = clamp(Math.ceil(maxY / c) + 1, 0, rows - 1);
      for (let gy = r0; gy <= r1; gy++) {
        const y = (gy - 1) * c + 0.013;
        xs.length = 0;
        for (let i = 0; i < n; i++) {
          const a = pts[i],
            b = pts[(i + 1) % n];
          if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
        xs.sort((p, q) => p - q);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const g0 = Math.max(0, Math.ceil(xs[i] / c) + 1),
            g1 = Math.min(cols - 1, Math.floor(xs[i + 1] / c) + 1);
          for (let gx = g0; gx <= g1; gx++) inside[gy * cols + gx] = 1;
        }
      }
    }
    for (let i = 0; i < dist.length; i++) dist[i] = inside[i] ? -Math.sqrt(dist[i]) : Math.sqrt(dist[i]);
    this.d = dist;
  }
  at(x: number, y: number): number {
    const c = this.cell;
    let fx = x / c + 1,
      fy = y / c + 1;
    if (fx < 0) fx = 0;
    else if (fx > this.cols - 1.001) fx = this.cols - 1.001;
    if (fy < 0) fy = 0;
    else if (fy > this.rows - 1.001) fy = this.rows - 1.001;
    const ix = fx | 0,
      iy = fy | 0;
    const tx = fx - ix,
      ty = fy - iy;
    const k = iy * this.cols + ix;
    const d = this.d;
    return (d[k] * (1 - tx) + d[k + 1] * tx) * (1 - ty) + (d[k + this.cols] * (1 - tx) + d[k + this.cols + 1] * tx) * ty;
  }
  /** Distance along a ray, sphere traced. */
  ray(x: number, y: number, dx: number, dy: number, max: number): number {
    let t = 0;
    for (let i = 0; i < 22 && t < max; i++) {
      const d = this.at(x + dx * t, y + dy * t);
      if (d < 2) return t;
      t += d;
    }
    return t > max ? max : t;
  }
}

/** Round every corner by a radius that never eats more than a third of the shorter side. */
export function roundPoly(pts: Pt[], radius: number): Pt[] {
  const n = pts.length;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n],
      q = pts[i],
      r = pts[(i + 1) % n];
    const ax = p[0] - q[0],
      ay = p[1] - q[1],
      bx = r[0] - q[0],
      by = r[1] - q[1];
    const la = Math.hypot(ax, ay) || 1,
      lb = Math.hypot(bx, by) || 1;
    const cos = (ax * bx + ay * by) / (la * lb);
    if (cos < -0.996) {
      out.push(q);
      continue;
    }
    const k = Math.min(radius, la / 3, lb / 3);
    const s: Pt = [q[0] + (ax / la) * k, q[1] + (ay / la) * k];
    const e: Pt = [q[0] + (bx / lb) * k, q[1] + (by / lb) * k];
    const steps = k < 6 ? 1 : 4;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * q[0] + t * t * e[0], u * u * s[1] + 2 * u * t * q[1] + t * t * e[1]]);
    }
  }
  return out;
}

export class LevelBuilder {
  private L: Omit<Level, 'sdf'>;
  constructor(id: string, name: string, biome: Biome, w: number, h: number) {
    this.L = {
      id, name, biome, w, h, spawn: [120, 400], polys: [], plats: [], hazards: [], water: [], drafts: [], beams: [],
      lotus: [], lanterns: [], bells: [], doors: [], enemies: [], pickups: [], shrines: [], portals: [], hints: [], notes: [], path: [],
    };
  }
  spawn(x: number, y: number) {
    this.L.spawn = [x, y];
    return this;
  }
  poly(pts: Pt[], round = 26, look: Poly['look'] = 'rock') {
    this.L.polys.push({ pts: round > 0 ? roundPoly(this.weather(pts, look), round) : pts, look });
    return this;
  }
  /** Long sheer faces bulge and recede a little, the way stone and wood do. Floors are left alone. */
  private weather(pts: Pt[], look: Poly['look']): Pt[] {
    if (look === 'float') return pts;
    const out: Pt[] = [];
    const amp = this.L.biome === 'foundry' ? 5 : look === 'trunk' ? 15 : 11;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      out.push(a);
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      const l = Math.hypot(dx, dy);
      if (l < 210 || Math.abs(dx) > Math.abs(dy) * 0.3 || a[0] < 0 || a[0] > this.L.w) continue;
      const n = Math.floor(l / 92);
      for (let k = 1; k < n; k++) {
        const u = k / n;
        const y = a[1] + dy * u;
        out.push([a[0] + dx * u + amp * Math.sin(y * 0.0135 + a[0] * 0.7) * Math.sin(Math.PI * u) + amp * 0.5 * Math.sin(y * 0.031 + a[0]) * Math.sin(Math.PI * u), y]);
      }
    }
    return out;
  }
  /** Walkable surface from left to right, solid all the way down. */
  ground(...top: Pt[]) {
    const b = this.L.h + 160;
    return this.poly([...top, [top[top.length - 1][0], b], [top[0][0], b]]);
  }
  /** Solid mass above a line. */
  ceil(...line: Pt[]) {
    return this.poly([[line[0][0], -160], [line[line.length - 1][0], -160], ...line.slice().reverse()]);
  }
  /** Free floating rock with a tapered belly. */
  isle(x: number, y: number, w: number, h = 90) {
    const e = Math.min(34, w * 0.16);
    return this.poly([[x, y], [x + w, y], [x + w - e * 0.4, y + h * 0.38], [x + w - e * 1.7, y + h * 0.78], [x + w * 0.55, y + h], [x + e * 1.5, y + h * 0.8], [x + e * 0.3, y + h * 0.4]], 18, 'float');
  }
  /** Living trunk used for climbing. Sides stay sheer, ends taper: 'down' grows from above, 'both' floats. */
  pillar(x: number, y: number, w: number, y1: number, look: Poly['look'] = 'trunk', end: 'down' | 'both' | 'flat' = 'both') {
    const side = (sx: number, dir: number): Pt[] => {
      const out: Pt[] = [];
      for (let q = y + 110; q < y1 - 100; q += 118) out.push([sx + dir * (Math.sin(q * 0.021 + x) * 2.6), q]);
      return out;
    };
    const m = x + w / 2;
    const top: Pt[] = end === 'both' ? [[m - w * 0.16, y - w * 0.8], [m + w * 0.2, y - w * 0.62], [x + w * 0.93, y - 4]] : [[x, y], [x + w, y]];
    const low: Pt[] = end === 'flat' ? [[x + w, y1], [x, y1]] : [[x + w * 0.95, y1 - 26], [m + w * 0.26, y1 + w * 0.5], [m - w * 0.06, y1 + w * 0.95], [m - w * 0.24, y1 + w * 0.42], [x + w * 0.05, y1 - 34]];
    return this.poly([...top, ...side(x + w, 1), ...low, ...side(x, -1).reverse(), ...(end === 'both' ? [[x + w * 0.06, y - 2] as Pt] : [])], 18, look);
  }
  branch(x: number, y: number, w: number) {
    this.L.plats.push({ x, y, w, kind: 'branch' });
    return this;
  }
  leaf(x: number, y: number, w = 92) {
    this.L.plats.push({ x, y, w, kind: 'leaf' });
    return this;
  }
  mover(x: number, y: number, w: number, mx: number, my: number, period = 3.6, phase = 0) {
    this.L.plats.push({ x, y, w, kind: 'mover', mx, my, period, phase });
    return this;
  }
  thorn(x: number, y: number, w: number, h: number, dir: HazardDef['dir'] = 'up') {
    this.L.hazards.push({ x, y, w, h, dir });
    return this;
  }
  water(x: number, y: number, w: number, safe = false) {
    this.L.water.push({ x, y, w, safe });
    return this;
  }
  draft(x: number, y: number, w: number, h: number, power = 3300) {
    this.L.drafts.push({ x, y, w, h, power });
    return this;
  }
  beam(x: number, y: number, len: number, vertical = true, period = 2.4, on = 1.3, phase = 0) {
    this.L.beams.push({ x, y, len, vertical, period, on, phase });
    return this;
  }
  lotus(x: number, y: number, power = 1010) {
    this.L.lotus.push({ x, y, power });
    return this;
  }
  lantern(...p: Pt[]) {
    this.L.lanterns.push(...p);
    return this;
  }
  bell(x: number, y: number, door: string) {
    this.L.bells.push({ x, y, door });
    return this;
  }
  door(d: DoorDef) {
    this.L.doors.push(d);
    return this;
  }
  foe(kind: EnemyKind, x: number, y: number, group?: string) {
    this.L.enemies.push({ kind, x, y, group });
    return this;
  }
  gift(ability: Ability, x: number, y: number) {
    this.L.pickups.push({ id: `${this.L.id}:${ability}`, kind: 'ability', x, y, ability });
    return this;
  }
  seed(x: number, y: number) {
    this.L.pickups.push({ id: `${this.L.id}:s${this.L.pickups.filter((p) => p.kind === 'seed').length}`, kind: 'seed', x, y });
    return this;
  }
  dew(x: number, y: number) {
    this.L.pickups.push({ id: `${this.L.id}:d${this.L.pickups.length}`, kind: 'dew', x, y });
    return this;
  }
  shrine(id: string, x: number, y: number, name: string) {
    this.L.shrines.push({ id, x, y, name });
    return this;
  }
  portal(x: number, y: number, w: number, h: number, to: string, at: 'start' | 'end', label: string) {
    this.L.portals.push({ x, y, w, h, to, at, label });
    return this;
  }
  hint(x: number, y: number, key: string, text: string, until?: string, r = 240) {
    this.L.hints.push({ x, y, r, key, text, until });
    return this;
  }
  note(x: number, y: number, id: string, r = 200) {
    this.L.notes.push({ x, y, r, id });
    return this;
  }
  rise(trigger: number, y0: number, y1: number, speed: number, topY: number) {
    this.L.rise = { trigger, y0, y1, speed, topY };
    return this;
  }
  boss(kind: BossKind, x: number, y: number, x0: number, x1: number, floor: number, ceil: number) {
    this.L.boss = { kind, x, y, x0, x1, floor, ceil };
    return this;
  }
  trail(...p: Pt[]) {
    this.L.path.push(...p);
    return this;
  }
  /** Shrink to the part that was really used before the distance field is computed. */
  trim(w: number) {
    this.L.w = Math.ceil(w);
    return this;
  }
  build(): Level {
    return { ...this.L, sdf: new Sdf(this.L.w, this.L.h, this.L.polys) };
  }
}

/** Slight irregularity for long flat runs so procedural ground never reads as a ruler line. */
export function wobble(x0: number, x1: number, y: number, rng: Rng, amp = 7, step = 130): Pt[] {
  const out: Pt[] = [[x0, y]];
  for (let x = x0 + step; x < x1 - step * 0.6; x += step * rng.range(0.8, 1.25)) out.push([x, y + rng.range(-amp, amp)]);
  out.push([x1, y]);
  return out;
}
