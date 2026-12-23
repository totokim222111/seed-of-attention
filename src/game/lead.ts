import { clamp } from '../core/math';
import { R, type Sim } from '../core/sim';
import { DROPS, TRACE } from '../data/traces';
import type { Drop } from '../view/drops';
import { cellOf } from '../view/flora';
import type { Ctx } from './loop';
import type { SaveData } from './save';

/** A point of the calm run: where, whether in the air, which trail mark lies behind, how far along. */
interface Pt {
  x: number; y: number; air: boolean; w: number; s: number;
}
const known = new Map<string, Pt[]>();
export function trace(id: string): Pt[] {
  let out = known.get(id);
  if (!out) {
    out = [];
    let s = 0;
    for (const q of (TRACE[id] ?? '').split(' ')) {
      if (!q) continue;
      const [x, y, air, w] = q.split(',').map(Number);
      const last = out[out.length - 1];
      if (last) s += Math.hypot(x - last.x, y - last.y);
      out.push({ x, y, air: !!air, w, s });
    }
    known.set(id, out);
  }
  return out;
}

/** Where along a region's run a place lies, from 0 to 1. */
export function along(id: string, x: number, y: number) {
  const pts = trace(id);
  let b = 0,
    bd = 1e9;
  for (const p of pts) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) {
      bd = d;
      b = p.s;
    }
  }
  return pts.length ? b / pts[pts.length - 1].s : 0;
}

type Mode = 'near' | 'fly' | 'wait' | 'see' | 'home';

/**
 * What the light does. It never leaves a player alone with a question: it leans toward the way on, flies the next jump
 * when the cat stands still, bends toward things that were missed, and waits beside a guardian's open side.
 */
export class Lead {
  private pts: Pt[] = [];
  /** Index of the point of the run that lies closest to the cat. */
  at = 0;
  private best = 0;
  private still = 0;
  private mode: Mode = 'near';
  private modeT = 0;
  private s = 0;
  private goal = 0;
  private beat = 0;
  private seen = new Map<string, number>();
  private eye: { x: number; y: number; id: string; hold: boolean } | null = null;
  private speakT = 0;
  /** The light stays where it is and lets the cat walk on. */
  private stay: { x: number; y: number } | null = null;
  private streak: number[] = [];
  private last = 0;
  drops: Drop[] = [];
  /** Squares of the region that were already walked. */
  cells = new Set<number>();
  private ride: { x0: number; y0: number; x1: number; y1: number; t: number; T: number; bow: number } | null = null;

  constructor(readonly c: Ctx, readonly save: SaveData) {}

  load(sim: Sim) {
    const id = sim.L.id;
    this.pts = trace(id);
    this.seen.clear();
    this.stay = null;
    this.eye = null;
    this.cells = new Set(this.save.trail[id] ?? []);
    const got = this.save.drops[id] ?? [];
    this.drops = (DROPS[id] ?? []).flatMap((g, n) =>
      g.split(' ').map((q, i) => {
        let [x, y] = q.split(',').map(Number);
        // Never inside something that burns: there it would look like a part of it.
        for (const b of sim.L.beams) if (b.vertical && Math.abs(x - b.x) < 44 && y > b.y - 20 && y < b.y + b.len) x = b.x + (x < b.x ? -44 : 44);
        return { x, y, g: n, i, got: !!((got[n] ?? 0) & (1 << i)) };
      }),
    );
    this.streak = [];
    this.c.stage.drops.load(this.drops);
    this.reset(sim);
  }
  /** After an arrival or a return the light starts beside the cat. */
  reset(sim: Sim) {
    const a = sim.actors[0];
    this.at = this.nearest(a.x, a.y, sim.way, true);
    this.best = this.pts[this.at]?.s ?? 0;
    this.still = 0;
    this.mode = 'near';
    this.ride = null;
    const g = this.c.stage.guide;
    g.want = 1;
    g.load = 0;
    g.calm = 1;
  }
  say(sec: number) {
    this.speakT = Math.max(this.speakT, sec);
  }
  /** The last stretch belongs to the cat alone. */
  letGo(x: number, y: number) {
    this.stay = { x, y };
    this.c.stage.guide.pulse(1.4);
  }

  private nearest(x: number, y: number, way: number, wide = false) {
    let bi = this.at,
      bd = 1e9;
    const n = this.pts.length;
    for (let i = 0; i < n; i++) {
      const p = this.pts[i];
      if (!wide && Math.abs(p.w - way) > 4) continue;
      const d = Math.hypot(p.x - x, (p.y - y) * 1.1) + Math.max(0, way - 1 - p.w) * 24;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    return bi;
  }
  /** The point a given distance further along the run. */
  ahead(d: number) {
    const s = (this.pts[this.at]?.s ?? 0) + d;
    let i = this.at;
    while (i < this.pts.length - 1 && this.pts[i].s < s) i++;
    return this.pts[i];
  }
  /** Share of the region's run that lies behind the cat. */
  get part() {
    const n = this.pts.length;
    return n ? (this.pts[this.at]?.s ?? 0) / this.pts[n - 1].s : 0;
  }
  private point(s: number): [number, number, boolean] {
    let i = this.at;
    while (i > 0 && this.pts[i].s > s) i--;
    while (i < this.pts.length - 2 && this.pts[i + 1].s < s) i++;
    const p = this.pts[i],
      q = this.pts[i + 1] ?? p;
    const u = clamp((s - p.s) / Math.max(1e-6, q.s - p.s), 0, 1);
    return [p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u, p.air || q.air];
  }

  // ------------------------------------------------------------------ falling and rising again
  /** The light picks up what is left of the cat and carries it to the place of rest. */
  gather(x: number, y: number) {
    this.mode = 'home';
    this.ride = null;
    const g = this.c.stage.guide;
    g.want = 1;
    g.tx = x;
    g.ty = y;
    g.pull = 160;
  }
  carry(x1: number, y1: number, T: number) {
    const g = this.c.stage.guide;
    this.ride = { x0: g.x, y0: g.y, x1, y1, t: 0, T, bow: Math.min(150, Math.hypot(x1 - g.x, y1 - g.y) * 0.16) };
  }
  /** Moves the carried light, true once it has arrived. */
  carrying(dt: number): boolean {
    const r = this.ride;
    const g = this.c.stage.guide;
    if (!r) {
      g.load = Math.min(1, g.load + dt * 3.4);
      g.frame(dt, false);
      return false;
    }
    r.t += dt;
    const u = clamp(r.t / r.T, 0, 1);
    const e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2;
    g.ride(r.x0 + (r.x1 - r.x0) * e, r.y0 + (r.y1 - r.y0) * e - Math.sin(Math.PI * e) * r.bow, dt);
    g.frame(dt, true);
    if (Math.random() < dt * 60) this.c.stage.fx.put('dot', g.x, g.y, { vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60 + 20, life: 0.9, s0: 0.42, s1: 0, tint: Math.random() < 0.5 ? 0xd8ffff : 0xffe6aa });
    return u >= 1;
  }

  // ------------------------------------------------------------------ every frame
  update(dt: number, sim: Sim) {
    const { stage, snd } = this.c;
    const g = stage.guide;
    const a = sim.actors[0];
    if (a.dead || !this.pts.length) {
      g.frame(dt, false);
      return;
    }
    this.at = this.nearest(a.x, a.y, sim.way);
    const here = this.pts[this.at];
    const idle = a.ground && Math.hypot(a.vx, a.vy) < 40;
    if (here.s > this.best + 24) {
      this.best = here.s;
      this.still = 0;
    } else if (here.s < this.best - 900) this.best = here.s;
    else this.still += dt * (idle ? 1 : 0.42);
    this.gatherDrops(dt, sim);
    this.bloom(sim);

    g.pull = 46;
    g.calm = 1;
    let riding = false;
    this.modeT += dt;
    this.beat -= dt;
    if ((this.speakT -= dt) > 0 && this.beat < 0) {
      this.beat = 1.15;
      g.pulse(0.55);
    }
    if (this.stay) {
      g.tx = this.stay.x;
      g.ty = this.stay.y;
      g.pull = 20;
      if (a.x < this.stay.x - 260) this.stay = null;
      if (this.beat < 0) {
        this.beat = 2.4;
        g.pulse(0.5);
      }
    } else if (sim.bossOn && sim.boss && sim.boss.hp > 0) this.besideGuardian(sim);
    else if (sim.riseOn) {
      const p = this.ahead(250);
      g.tx = p.x;
      g.ty = p.y - 20;
      g.pull = 70;
    } else if (this.mode === 'fly') riding = this.show(dt, a.x, a.y);
    else if (this.mode === 'wait') {
      const [x, y] = this.point(this.goal);
      g.tx = x;
      g.ty = y - 34;
      if (this.beat < 0) {
        this.beat = 0.85;
        g.pulse(0.8);
        snd.note(9, 0.035, 0.8);
      }
      if (this.modeT > 2.6 || Math.hypot(a.x - x, a.y - y) < 130 || here.s > this.goal - 60) {
        this.mode = 'near';
        this.still = -2.2;
      }
    } else if (this.mode === 'see' && this.eye) {
      const e = this.eye;
      const d = Math.hypot(e.x - a.x, e.y - a.y);
      if (e.hold) {
        const q = stage.app.ticker.lastTime / 420;
        g.tx = e.x + Math.cos(q) * 52;
        g.ty = e.y + Math.sin(q) * 30;
      } else {
        const k = Math.min(Math.max(30, d - 34), 210) / d;
        g.tx = a.x + (e.x - a.x) * k;
        g.ty = a.y + (e.y - a.y) * k - 14;
      }
      g.pull = 62;
      if (this.beat < 0) {
        this.beat = 0.62;
        g.pulse(0.9);
        snd.note(11, 0.03, 0.7);
      }
      const gone = sim.got.includes(e.id) || (e.id[0] === 'b' && sim.bells[+e.id.slice(1)] > 0);
      if (gone || d > 720 || (!e.hold && this.modeT > 1.9)) {
        this.eye = null;
        this.mode = 'near';
      }
    } else {
      this.nearCat(sim);
      const calm = this.speakT <= 0 && !stage.focus;
      if (calm && this.still > (this.best < 400 ? 2 : 3)) {
        this.mode = 'fly';
        this.modeT = 0;
        this.plan(a.x, a.y);
      } else if (calm) this.notice(sim);
    }
    // It never drifts across the face of the cat.
    if (this.mode === 'near' && !this.stay) {
      const dx = g.x - a.x,
        dy = g.y - (a.y - 14),
        d = Math.hypot(dx, dy) || 1;
      if (d < 68) {
        const k = (68 - d) * 46 * dt;
        g.vx += (dx / d) * k;
        g.vy += (dy / d - 0.5) * k;
      }
    }
    // Nor does it hang on a creature, where it would look like a part of it.
    if (!riding && !this.stay)
      for (const e of sim.enemies) {
        const dx = g.x - e.x,
          dy = g.y - e.y,
          d = Math.hypot(dx, dy) || 1;
        if (e.hp <= 0 || d > 78) continue;
        const k = (78 - d) * 110 * dt;
        g.vx += (dx / d) * k;
        g.vy += (dy / d - 0.4) * k;
      }
    g.frame(dt, riding);
  }

  /** At the shoulder, always a little toward the way on. */
  private nearCat(sim: Sim) {
    const g = this.c.stage.guide;
    const a = sim.actors[0];
    const p = this.ahead(130);
    const dx = p.x - a.x,
      dy = p.y - a.y,
      l = Math.hypot(dx, dy) || 1;
    let x = a.x + (dx / l) * 68 + a.vx * 0.2,
      y = a.y - 56 + (dy / l) * 24 + a.vy * 0.1;
    if (sim.L.sdf.at(x, y) < 18) {
      x = a.x + (dx / l) * 16;
      y = a.y - 40;
      if (sim.L.sdf.at(x, y) < 14) y = a.y - 20;
    }
    g.tx = x;
    g.ty = y;
  }

  /** Chooses the next landing worth showing: over the coming jump, but never out of sight. */
  private plan(ax: number, ay: number) {
    const { stage } = this.c;
    const hw = stage.viewW * 0.4,
      hh = stage.viewH * 0.4;
    const from = this.pts[this.at].s;
    let i = this.at,
      flew = false;
    for (; i < this.pts.length - 1; i++) {
      const p = this.pts[i],
        d = p.s - from;
      if (p.air && d > 30) flew = true;
      if (flew && !p.air && d > 150) break;
      if (d > 760 || (d > 120 && (Math.abs(p.x - ax) > hw || Math.abs(p.y - ay) > hh))) break;
      if (!flew && d > 430) break;
    }
    this.s = from;
    this.goal = this.pts[i].s;
  }
  private show(dt: number, ax: number, ay: number): boolean {
    const { stage } = this.c;
    const g = stage.guide;
    // first back to the cat, so the flight begins where the player is looking
    if (this.modeT < 0.32) {
      g.tx = ax;
      g.ty = ay - 58;
      g.pull = 110;
      return false;
    }
    this.s = Math.min(this.goal, this.s + dt * 470);
    const [x, y, air] = this.point(this.s);
    const k = clamp((this.modeT - 0.32) / 0.25, 0, 1);
    const ty = y - (air ? 4 : 26);
    g.ride(g.x + (x - g.x) * (0.12 + 0.5 * k), g.y + (ty - g.y) * (0.12 + 0.5 * k), dt);
    g.calm = 0;
    if (air && Math.random() < dt * 34) stage.fx.put('dot', x, y, { life: 1.5, s0: 0.3, s1: 0.1, tint: 0xffe2a0, a: 0.85, ease: 0.6 });
    if (this.s >= this.goal) {
      this.mode = 'wait';
      this.modeT = 0;
      this.beat = 0;
    }
    return true;
  }

  /** Bends toward gifts, bells and seeds that are on the screen but were not taken. */
  private notice(sim: Sim) {
    const { stage } = this.c;
    const a = sim.actors[0],
      L = sim.L;
    const now = sim.time;
    let best: { x: number; y: number; id: string; hold: boolean } | null = null,
      bd = 1e9;
    const look = (x: number, y: number, id: string, reach: number, rest: number, hold = false) => {
      const d = Math.hypot(x - a.x, y - a.y);
      if (d > reach || d < 50 || d > bd || now < (this.seen.get(id) ?? 0)) return;
      if (Math.abs(x - stage.cam.x) > stage.viewW * 0.48 || Math.abs(y - stage.cam.y) > stage.viewH * 0.48) return;
      bd = d;
      best = { x, y, id, hold };
      this.seen.set(id, now + rest);
    };
    for (const p of L.pickups) if (!sim.got.includes(p.id) && p.kind !== 'dew') look(p.x, p.y, p.id, p.kind === 'ability' ? 640 : 560, p.kind === 'ability' ? 4 : 13, p.kind === 'ability');
    L.bells.forEach((b, i) => sim.bells[i] <= 0 && look(b.x, b.y, 'b' + i, 430, 9));
    if (best) {
      this.eye = best;
      this.mode = 'see';
      this.modeT = 0;
      this.beat = 0;
    }
  }

  private besideGuardian(sim: Sim) {
    const g = this.c.stage.guide;
    const b = sim.boss!,
      a = sim.actors[0];
    if (b.open) {
      const free = b.k === 'husk' && Math.abs(b.mem) === 1 ? -b.mem : Math.sign(a.x - b.x) || 1;
      g.tx = b.x + free * (b.rx + 30);
      g.ty = b.k === 'husk' && b.mem !== 2 && Math.abs(b.mem) !== 1 ? b.y - 10 : b.y - 18;
      g.pull = 90;
      if (this.beat < 0) {
        this.beat = 0.45;
        g.pulse(1);
      }
    } else {
      g.tx = a.x - Math.sign(b.x - a.x) * 34;
      g.ty = a.y - 58;
      const room = sim.L.boss!;
      g.tx = clamp(g.tx, room.x0 + 24, room.x1 - 24);
      g.calm = 1.6;
    }
  }

  /** Each drop answers with the next note; a whole jump taken in one flight answers with a chord. */
  private gatherDrops(dt: number, sim: Sim) {
    const a = sim.actors[0];
    const { stage, snd } = this.c;
    if (sim.time - this.last > 1.4) this.streak = [];
    for (const d of this.drops) {
      if (d.got || Math.abs(d.x - a.x) > 90 || Math.abs(d.y - a.y) > 90) continue;
      const q = Math.hypot(d.x - a.x, d.y - a.y);
      if (q > 36) {
        if (q < 74) {
          const k = Math.min(1, dt * 9 * (1 - q / 90));
          d.x += (a.x - d.x) * k;
          d.y += (a.y - d.y) * k;
        }
        continue;
      }
      d.got = true;
      this.last = sim.time;
      if (this.streak.length && this.streak[0] !== d.g) this.streak = [];
      this.streak.push(d.g);
      const n = this.streak.length;
      snd.note(5 + n, 0.1, 0.9);
      stage.fx.put('ring', d.x, d.y, { s0: 0.12, s1: 0.62, life: 0.3, tint: 0xffe6a8, a: 0.9 });
      stage.fx.burst('dot', d.x, d.y, 5, 130, { drag: 3, life: 0.5, s0: 0.3, tint: 0xfff0c4 });
      const id = sim.L.id;
      const all = (this.save.drops[id] ??= []);
      while (all.length <= d.g) all.push(0);
      all[d.g] |= 1 << d.i;
      this.breathe(sim);
      const group = this.drops.filter((e) => e.g === d.g);
      if (group.every((e) => e.got)) {
        const whole = n >= group.length;
        stage.guide.pulse(whole ? 1.5 : 0.8);
        (whole ? [5, 8, 10, 12] : [7, 9]).forEach((k, i) => snd.note(k, whole ? 0.13 : 0.08, 1.8, 0.1 + i * 0.07));
        if (whole) {
          stage.fx.put('ring', a.x, a.y, { s0: 0.3, s1: 2.4, life: 0.6, tint: 0xffe6a8 });
          stage.fx.burst('petal', a.x, a.y, 14, 230, { drag: 1.6, g: 40, vr: 4, life: 1.2, s0: 0.62, s1: 0.1, tint: 0xfff0c8 });
          stage.cats[0]?.gild(1.6);
          stage.flora.touch(a.x, a.y, 420);
        }
      }
    }
  }
  /** A drop is a breath: eight of them grow a petal back, the same as eight clean blows. */
  private breathe(sim: Sim) {
    const a = sim.actors[0];
    if (++a.breath < 8) return;
    a.breath = 0;
    if (a.hp < a.maxHp) {
      a.hp++;
      sim.emit('heal', a.x, a.y, 0, 0, '', 0);
    }
  }
  private bloom(sim: Sim) {
    const a = sim.actors[0];
    const { flora, guide } = this.c.stage;
    if (a.ground || a.wall !== 0) {
      flora.touch(a.x, a.y + R, 150);
      const k = cellOf(a.x, a.y);
      if (!this.cells.has(k)) {
        this.cells.add(k);
        this.save.trail[sim.L.id] = [...this.cells];
      }
    }
    if (this.mode === 'wait') flora.touch(guide.x, guide.y + 40, 90);
  }
}
