import { clamp } from '../core/math';
import type { Sim } from '../core/sim';

/**
 * What the cat can sense: its own body, whiskers of light in sixteen directions, the next lights on the trail,
 * and the creatures and attacks around it. No boss script, no solution path, no hidden timers.
 */
export const OBS = 128;
const RAYS = 16;
const REACH = 420;
const DX = Array.from({ length: RAYS }, (_, i) => Math.cos((i / RAYS) * Math.PI * 2));
const DY = Array.from({ length: RAYS }, (_, i) => Math.sin((i / RAYS) * Math.PI * 2));
const EK = { beetle: 0, fly: 1, spitter: 2, moth: 3, knight: 4 } as const;
const BK = { husk: 0, leviathan: 1, archon: 2, heart: 3, oracle: 4 } as const;
const sq = (v: number) => v / (1 + Math.abs(v));

function rayRect(ox: number, oy: number, dx: number, dy: number, x: number, y: number, w: number, h: number): number {
  let t0 = 0,
    t1 = REACH;
  if (Math.abs(dx) < 1e-6) {
    if (ox < x || ox > x + w) return REACH;
  } else {
    const a = (x - ox) / dx,
      b = (x + w - ox) / dx;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (Math.abs(dy) < 1e-6) {
    if (oy < y || oy > y + h) return REACH;
  } else {
    const a = (y - oy) / dy,
      b = (y + h - oy) / dy;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1 ? t0 : REACH;
}

export function observe(s: Sim, who: number, held: boolean, o = new Float32Array(OBS), goal?: { x: number; y: number } | null): Float32Array {
  o.fill(0);
  const a = s.actors[who],
    L = s.L;
  o[0] = a.vx / 400;
  o[1] = a.vy / 700;
  o[2] = a.ground ? 1 : 0;
  o[3] = a.wall;
  o[4] = s.skills.double && a.dbl ? 1 : 0;
  o[5] = s.skills.dash && a.dashCd <= 0 && (a.ground || a.dashAir) ? 1 : 0;
  o[6] = s.skills.wall ? 1 : 0;
  if (s.skills.bash) {
    const t = s.bashTarget(a);
    if (t && a.bashCd <= 0) {
      o[7] = 1;
      o[8] = (t.x - a.x) / 142;
      o[9] = (t.y - a.y) / 142;
    }
    let bd = 520;
    for (const l of L.lanterns) {
      const d = Math.hypot(l[0] - a.x, l[1] - a.y);
      // A lantern behind the trail is no longer interesting.
      if (d < bd && (d > 60 || !o[7]) && (l[0] - a.x) * ((L.path[s.way]?.[0] ?? a.x) - a.x) >= -900) {
        bd = d;
        o[10] = (l[0] - a.x) / 420;
        o[11] = (l[1] - a.y) / 420;
        o[12] = 1;
      }
    }
  }
  o[13] = a.atkCd <= 0.04 ? 1 : 0;
  o[14] = a.inv > 0 ? 1 : 0;
  o[15] = a.face;
  o[16] = held ? 1 : 0;
  o[17] = a.dashT > 0 || a.launchT > 0 ? 1 : 0;
  for (let i = 0; i < 3; i++) {
    const p = L.path[Math.min(L.path.length - 1, s.way + i)];
    const gx = goal ? goal.x : p ? p[0] : a.x,
      gy = goal ? goal.y : p ? p[1] : a.y;
    o[18 + i * 2] = sq((gx - a.x) / 200) * 1.6;
    o[19 + i * 2] = sq((gy - a.y) / 200) * 1.6;
  }
  for (let i = 0; i < RAYS; i++) {
    const dx = DX[i],
      dy = DY[i];
    let d = L.sdf.ray(a.x, a.y, dx, dy, REACH);
    if (dy > 0.05)
      for (let k = 0; k < L.plats.length; k++) {
        if (Math.abs(L.plats[k].x - a.x) > 900 || !s.platSolid(k)) continue;
        const py = s.platY(k);
        if (py <= a.y) continue;
        const t = (py - a.y) / dy;
        if (t >= d) continue;
        const x = a.x + dx * t,
          px = s.platX(k);
        if (x >= px && x <= px + L.plats[k].w) d = t;
      }
    for (let k = 0; k < L.doors.length; k++) {
      const q = L.doors[k];
      if (!s.doorOpen(k) && Math.abs(q.x - a.x) < 600) d = Math.min(d, rayRect(a.x, a.y, dx, dy, q.x, q.y, q.w, q.h));
    }
    o[24 + i] = d / REACH;
    let z = REACH;
    for (const h of L.hazards) if (Math.abs(h.x - a.x) < 600) z = Math.min(z, rayRect(a.x, a.y, dx, dy, h.x, h.y, h.w, h.h));
    for (let k = 0; k < L.beams.length; k++) {
      const b = L.beams[k];
      if (Math.abs(b.x - a.x) > 600 || !s.beamOn(k)) continue;
      z = Math.min(z, b.vertical ? rayRect(a.x, a.y, dx, dy, b.x - 9, b.y, 18, b.len) : rayRect(a.x, a.y, dx, dy, b.x, b.y - 9, b.len, 18));
    }
    if (dy > 0.05) {
      const flood = Math.min(s.riseY, s.boss && s.bossOn && s.boss.k === 'leviathan' ? s.boss.water : 1e9);
      const t = (flood - a.y) / dy;
      if (t < z) z = Math.max(0, t);
      for (const w of L.water) {
        if (w.safe) continue;
        const u = (w.y - a.y) / dy;
        const x = a.x + dx * u;
        if (u < z && x > w.x && x < w.x + w.w) z = Math.max(0, u);
      }
    }
    if (z < d + 14) o[40 + i] = 1 - z / REACH;
  }
  let bk = -1,
    bd = 460;
  for (let k = 0; k < L.beams.length; k++) {
    const d = Math.abs(L.beams[k].x - a.x);
    if (d < bd) {
      bd = d;
      bk = k;
    }
  }
  if (bk >= 0) {
    const b = L.beams[bk];
    o[56] = 1;
    o[57] = s.beamOn(bk) ? 1 : -1;
    o[58] = clamp(s.beamLeft(bk), 0, 1.5);
    o[59] = (b.x - a.x) / 300;
  }
  const w0 = L.path[s.way] ?? [a.x, a.y];
  let pk = -1;
  bd = 430;
  for (let k = 0; k < L.plats.length; k++) {
    if (!s.platSolid(k)) continue;
    const d = Math.hypot(s.platX(k) + L.plats[k].w / 2 - w0[0], s.platY(k) - w0[1]);
    if (d < bd) {
      bd = d;
      pk = k;
    }
  }
  if (pk >= 0) {
    const x = s.platX(pk),
      y = s.platY(pk);
    o[60] = clamp((x + L.plats[pk].w / 2 - a.x) / 300, -1.6, 1.6);
    o[61] = clamp((y - a.y) / 300, -1.6, 1.6);
    o[62] = (s.platX(pk, s.time + 0.05) - x) / 0.05 / 150;
    o[63] = (s.platY(pk, s.time + 0.05) - y) / 0.05 / 150;
  }
  let n1 = -1,
    n2 = -1,
    d1 = 760,
    d2 = 760;
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - a.x, e.y - a.y);
    if (d < d1) {
      n2 = n1;
      d2 = d1;
      n1 = i;
      d1 = d;
    } else if (d < d2) {
      n2 = i;
      d2 = d;
    }
  }
  [n1, n2].forEach((i, k) => {
    if (i < 0) return;
    const e = s.enemies[i],
      p = 64 + k * 13;
    o[p] = 1;
    o[p + 1] = (e.x - a.x) / 350;
    o[p + 2] = (e.y - a.y) / 300;
    o[p + 3] = e.vx / 500;
    o[p + 4] = e.vy / 500;
    o[p + 5] = e.st === 1 ? 1 : 0;
    o[p + 6] = e.st === 2 ? 1 : 0;
    o[p + 7] = (e.k === 'knight' && e.st !== 3) || (e.k === 'beetle' && e.st === 2) ? e.dir : 0;
    o[p + 8 + EK[e.k]] = 1;
  });
  // The three attacks that will reach the cat first.
  const near: { d: number; i: number }[] = [];
  for (let i = 0; i < s.shots.length; i++) {
    const q = s.shots[i];
    if (q.own !== 0) continue;
    let d = Math.hypot(q.x - a.x, q.y - a.y);
    if (q.k === 6) d = Math.abs(d - q.t * q.tx);
    if (q.k === 5) d = Math.abs(q.x - a.x);
    if (q.k === 4) d *= 0.6;
    if (d < 620) near.push({ d, i });
  }
  near.sort((p, q) => p.d - q.d);
  for (let k = 0; k < 3 && k < near.length; k++) {
    const q = s.shots[near[k].i],
      p = 90 + k * 6;
    if (q.k === 6) {
      const dx = a.x - q.x,
        dy = a.y - q.y,
        l = Math.hypot(dx, dy) || 1,
        rad = q.t * q.tx;
      o[p] = 1;
      o[p + 1] = ((dx / l) * (rad - l)) / 300;
      o[p + 2] = ((dy / l) * (rad - l)) / 300;
      o[p + 3] = ((dx / l) * q.tx) / 500;
      o[p + 4] = ((dy / l) * q.tx) / 500;
      o[p + 5] = -1;
    } else {
      o[p] = q.k === 7 ? clamp(1 - (q.tx - q.t), 0, 1.2) : 1;
      o[p + 1] = (q.x - a.x) / 300;
      o[p + 2] = q.k === 5 ? 0 : (q.y - a.y) / 300;
      o[p + 3] = q.vx / 500;
      o[p + 4] = q.vy / 500;
      o[p + 5] = q.k === 4 ? 1 : q.k === 2 ? 0.5 : q.k === 5 ? -1 : q.k === 7 ? -0.5 : 0;
    }
  }
  const b = s.boss;
  if (b && s.bossOn && b.hp > 0) {
    o[108] = 1;
    o[109] = (b.x - a.x) / 600;
    o[110] = (b.y - a.y) / 400;
    o[111] = b.vx / 700;
    o[112] = b.vy / 700;
    const tele = b.st === 2 || b.st === 5 || b.st === 8;
    o[113] = b.st === 1 || b.st === 7 ? 1 : 0;
    o[114] = tele ? clamp(1.2 - b.t, 0, 1.2) : 0;
    o[115] = b.open ? 1 : 0;
    o[116] = !tele && !b.open && b.st !== 1 ? 1 : 0;
    o[117] = b.pat === 2 ? 1 : 0;
    o[118] = b.pat === 5 ? 1 : 0;
    o[119] = b.pat === 8 ? 1 : 0;
    o[120 + BK[b.k]] = 1;
    o[125] = b.k === 'husk' ? (b.mem === 2 ? 0 : b.mem) : b.dir;
    o[126] = b.phase - 1;
  }
  o[127] = a.hp / a.maxHp;
  return o;
}

/** Whether the moment was lived with a foe somewhere in view. */
export const foeInSight = (o: Float32Array) => o[64] > 0;

/** Left and right are the same lesson. Mirroring doubles every experience. */
const NEG = [0, 3, 8, 10, 15, 18, 20, 22, 59, 60, 62, 65, 67, 71, 78, 80, 84, 91, 93, 97, 99, 103, 105, 109, 111, 125];
export function mirrorObs(o: Float32Array, out = new Float32Array(OBS)): Float32Array {
  out.set(o);
  for (const i of NEG) out[i] = -o[i];
  for (let i = 0; i < RAYS; i++) {
    const m = (RAYS / 2 - i + RAYS) % RAYS;
    out[24 + i] = o[24 + m];
    out[40 + i] = o[40 + m];
  }
  return out;
}
