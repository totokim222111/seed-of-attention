import { approach, clamp, Rng } from './math';
import type { Ability, BossKind, EnemyKind, Level } from './level';
import { createBoss, stepBoss, type Boss } from './boss';

export const DT = 1 / 120;
export const R = 17;
const RUN = 335;
const GRAV = 2280;
const FALL = 860;
const JUMP = 722;
const DOUBLE = 660;
const DASH = 830;
const DASH_T = 0.16;
const COYOTE = 0.1;
const BUFFER = 0.13;
export const BASH_R = 142;
const BASH_V = 830;
export const ATK_T = 0.24;

export interface Inp {
  x: number;
  y: number;
  jump: boolean;
  jumpP: boolean;
  dashP: boolean;
  atkP: boolean;
  bash: boolean;
  bashP: boolean;
  ax: number;
  ay: number;
}
export const noInput = (): Inp => ({ x: 0, y: 0, jump: false, jumpP: false, dashP: false, atkP: false, bash: false, bashP: false, ax: 0, ay: 0 });

export interface Actor {
  x: number; y: number; vx: number; vy: number; face: number;
  hp: number; maxHp: number; breath: number;
  ground: boolean; nx: number; ny: number; plat: number; airT: number;
  wall: number; wallT: number; lastWall: number; lock: number;
  jumpBuf: number; cut: boolean; dbl: boolean;
  dashT: number; dashCd: number; dashDir: number; dashAir: boolean;
  atkT: number; atkCd: number; atkDir: number; combo: number; comboT: number; atkBuf: number; atkId: number;
  bashT: number; bashK: number; bashI: number; bashX: number; bashY: number; bashCd: number; launchT: number;
  inv: number; stun: number; safeX: number; safeY: number; safeT: number; dropT: number; dead: boolean; draft: boolean;
  jumpHold: number; warp: number;
}
export interface Enemy {
  k: EnemyKind; id: number; group: string; x: number; y: number; vx: number; vy: number; hx: number; hy: number;
  hp: number; dir: number; st: number; t: number; hit: number; lastAtk: number; lastAtk2: number; r: number; ground: boolean; ph: number;
}
/** k: 0 seed, 1 orb, 2 wave, 3 shard, 4 golden signal, 5 wall of light, 6 ring, 7 lance */
export interface Shot {
  k: number; x: number; y: number; vx: number; vy: number; own: number; life: number; g: number; r: number; t: number; tx: number; ty: number;
}
export interface Ev {
  t: string; x: number; y: number; a?: number; b?: number; s?: string; who?: number;
}
export type Skills = Record<Ability, boolean>;
export interface Snap {
  time: number; seed: number; actors: Actor[]; enemies: Enemy[]; shots: Shot[]; boss: Boss | null;
  leaf: number[]; doors: number[]; bells: number[]; got: string[]; rise: number; riseOn: boolean; way: number;
}

export function newActor(x: number, y: number, hp = 5): Actor {
  return {
    x, y, vx: 0, vy: 0, face: 1, hp, maxHp: hp, breath: 0, ground: false, nx: 0, ny: -1, plat: -1, airT: 0, wall: 0, wallT: 0, lastWall: 0, lock: 0,
    jumpBuf: 0, cut: false, dbl: true, dashT: 0, dashCd: 0, dashDir: 1, dashAir: true, atkT: -1, atkCd: 0, atkDir: 0, combo: 0, comboT: 0, atkBuf: 0, atkId: 0,
    bashT: -1, bashK: 0, bashI: 0, bashX: 0, bashY: 0, bashCd: 0, launchT: 0, inv: 0, stun: 0, safeX: x, safeY: y, safeT: 0, dropT: 0, dead: false, draft: false,
    jumpHold: 0, warp: 0,
  };
}

const ENEMY: Record<EnemyKind, { hp: number; r: number }> = {
  beetle: { hp: 6, r: 25 }, fly: { hp: 4, r: 21 }, spitter: { hp: 6, r: 25 }, moth: { hp: 4, r: 23 }, knight: { hp: 9, r: 29 },
};

export class Sim {
  time = 0;
  rng: Rng;
  actors: Actor[] = [];
  enemies: Enemy[] = [];
  shots: Shot[] = [];
  boss: Boss | null = null;
  leaf: number[];
  doors: number[];
  bells: number[];
  got: string[] = [];
  riseY: number;
  riseOn = false;
  /** Next light on the trail that the first actor has not reached yet. */
  way = 0;
  skills: Skills = { double: false, wall: false, bash: false, dash: false };
  /** Falling into water or thorns either costs a petal and returns the cat, or ends a practice run. */
  strict = false;
  /** Extra room around thorns while searching for lessons, so that no lesson teaches a way that only just works. */
  care = 0;
  loose = false;
  fx = false;
  events: Ev[] = [];
  flags = new Set<string>();
  /** Supplied by the mind that studied the player. Used only by the last guardian. */
  foresee: ((who: number, ahead: number) => { x: number; y: number }) | null = null;
  bossOn = false;

  constructor(readonly L: Level, seed = 1) {
    this.rng = new Rng(seed);
    this.leaf = L.plats.map(() => 0);
    this.doors = L.doors.map(() => 0);
    this.bells = L.bells.map(() => 0);
    this.riseY = L.rise?.y0 ?? 1e9;
    this.enemies = L.enemies.map((e, i) => ({
      k: e.kind, id: i, group: e.group ?? '', x: e.x, y: e.y, vx: 0, vy: 0, hx: e.x, hy: e.y, hp: ENEMY[e.kind].hp, dir: -1, st: 0, t: i * 0.37 % 1.1,
      hit: 0, lastAtk: -1, lastAtk2: -1, r: ENEMY[e.kind].r, ground: false, ph: i * 1.7,
    }));
    if (L.boss) this.boss = createBoss(L.boss);
  }

  emit(t: string, x: number, y: number, a?: number, b?: number, s?: string, who?: number) {
    if (this.fx) this.events.push({ t, x, y, a, b, s, who });
  }
  save(): Snap {
    return {
      time: this.time, seed: this.rng.s, actors: this.actors.map((a) => ({ ...a })), enemies: this.enemies.map((e) => ({ ...e })), shots: this.shots.map((s) => ({ ...s })),
      boss: this.boss ? { ...this.boss } : null, leaf: this.leaf.slice(), doors: this.doors.slice(), bells: this.bells.slice(), got: this.got.slice(),
      rise: this.riseY, riseOn: this.riseOn, way: this.way,
    };
  }
  load(s: Snap) {
    this.time = s.time;
    this.rng.s = s.seed;
    this.actors = s.actors.map((a) => ({ ...a }));
    this.enemies = s.enemies.map((e) => ({ ...e }));
    this.shots = s.shots.map((q) => ({ ...q }));
    this.boss = s.boss ? { ...s.boss } : null;
    this.leaf = s.leaf.slice();
    this.doors = s.doors.slice();
    this.bells = s.bells.slice();
    this.got = s.got.slice();
    this.riseY = s.rise;
    this.riseOn = s.riseOn;
    this.way = s.way;
  }

  platX(i: number, t = this.time) {
    const p = this.L.plats[i];
    return p.kind === 'mover' ? p.x + (p.mx ?? 0) * Math.sin((t / p.period! + p.phase!) * Math.PI * 2) : p.x;
  }
  platY(i: number, t = this.time) {
    const p = this.L.plats[i];
    return p.kind === 'mover' ? p.y + (p.my ?? 0) * Math.sin((t / p.period! + p.phase!) * Math.PI * 2) : p.y;
  }
  /** Leaves give way 0.55 s after contact and grow back after 2.4 s. */
  platSolid(i: number) {
    return this.L.plats[i].kind !== 'leaf' || this.leaf[i] < 0.55;
  }
  beamOn(i: number, t = this.time) {
    const b = this.L.beams[i];
    return ((t / b.period + b.phase) % 1) * b.period < b.on;
  }
  /** Seconds until the beam changes state. */
  beamLeft(i: number) {
    const b = this.L.beams[i];
    const c = ((this.time / b.period + b.phase) % 1) * b.period;
    return c < b.on ? b.on - c : b.period - c;
  }
  doorOpen(i: number) {
    return this.doors[i] >= 1;
  }

  step(inputs: Inp[]) {
    // Holding a resonance stops the whole world while the player aims.
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (a.bashT < 0) continue;
      const inp = inputs[i];
      a.bashT += DT;
      if (inp.ax || inp.ay) {
        const l = Math.hypot(inp.ax, inp.ay);
        a.bashX = inp.ax / l;
        a.bashY = inp.ay / l;
      } else if (inp.x || inp.y) {
        const l = Math.hypot(inp.x, inp.y);
        a.bashX = inp.x / l;
        a.bashY = inp.y / l;
      }
      if (!inp.bash || a.bashT > 1.1) this.launch(a, i);
      return;
    }
    this.time += DT;
    const L = this.L;
    for (let i = 0; i < this.leaf.length; i++)
      if (this.leaf[i] > 0) {
        const before = this.leaf[i];
        this.leaf[i] += DT;
        if (before < 0.55 && this.leaf[i] >= 0.55) this.emit('leaf', L.plats[i].x + L.plats[i].w / 2, L.plats[i].y);
        if (this.leaf[i] > 2.9) this.leaf[i] = 0;
      }
    for (let i = 0; i < this.actors.length; i++) this.stepActor(this.actors[i], inputs[i], i);
    for (const e of this.enemies) {
      if (e.hp > 0) this.stepEnemy(e);
      else if (e.group === 'ram' || e.group === 'seed') this.regrow(e);
    }
    if (this.boss && this.bossOn) stepBoss(this, this.boss);
    this.stepShots();
    this.stepDoors();
    const lead = this.actors[0];
    while (this.way < L.path.length - 1 && lead && Math.hypot(L.path[this.way][0] - lead.x, L.path[this.way][1] - lead.y) < 74) this.way++;
    // A traveller who takes a short cut picks the trail up again further on.
    if (this.loose && lead)
      for (let k = Math.min(L.path.length - 2, this.way + 4); k > this.way; k--)
        if (Math.hypot(L.path[k][0] - lead.x, L.path[k][1] - lead.y) < 80) {
          this.way = k + 1;
          break;
        }
    if (L.rise && lead) {
      if (!this.riseOn && this.riseY >= L.rise.y0 && lead.x > L.rise.trigger && lead.y > L.rise.topY + 200 && !this.flags.has('rise-done')) {
        this.riseOn = true;
        this.emit('rise', lead.x, this.riseY);
      }
      if (this.riseOn) {
        const gap = this.riseY - lead.y;
        // The flood keeps pressure without ever becoming unfair: it waits a little when close, hurries when far.
        const pace = gap > 520 ? 2.1 : gap > 330 ? 1.25 : gap < 110 ? 0.4 : gap < 200 ? 0.7 : 1;
        // Every petal lost makes it slower: sure feet are chased to the top, unsure ones get the time they need.
        const mercy = 0.4 + 0.6 * clamp(lead.hp / lead.maxHp, 0, 1);
        this.riseY = Math.max(L.rise.y1, this.riseY - L.rise.speed * pace * mercy * DT);
        if (lead.y < L.rise.topY) {
          this.riseOn = false;
          this.flags.add('rise-done');
          this.emit('rise-end', lead.x, lead.y);
        }
      }
    }
  }

  private resetAir(a: Actor) {
    a.dbl = true;
    a.dashAir = true;
  }

  private normal(x: number, y: number) {
    const f = this.L.sdf;
    let nx = f.at(x + 3, y) - f.at(x - 3, y),
      ny = f.at(x, y + 3) - f.at(x, y - 3);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    return [nx, ny] as const;
  }

  private stepActor(a: Actor, inp: Inp, who: number) {
    const L = this.L;
    if (a.dead) return;
    a.inv = Math.max(0, a.inv - DT);
    a.stun = Math.max(0, a.stun - DT);
    a.lock = Math.max(0, a.lock - DT);
    a.jumpBuf = Math.max(0, a.jumpBuf - DT);
    a.atkBuf = Math.max(0, a.atkBuf - DT);
    a.dashCd = Math.max(0, a.dashCd - DT);
    a.atkCd = Math.max(0, a.atkCd - DT);
    a.bashCd = Math.max(0, a.bashCd - DT);
    a.comboT = Math.max(0, a.comboT - DT);
    a.launchT = Math.max(0, a.launchT - DT);
    a.dropT = Math.max(0, a.dropT - DT);
    a.wallT = Math.max(0, a.wallT - DT);
    a.warp = Math.max(0, a.warp - DT);
    const free = a.stun <= 0 && a.warp <= 0;
    if (inp.jumpP) a.jumpBuf = BUFFER;
    if (inp.atkP) a.atkBuf = 0.16;
    const mx = free ? inp.x : 0;

    // Resonance: freeze next to a light, then launch in any direction.
    if (free && inp.bashP && this.skills.bash && a.bashCd <= 0) {
      const t = this.bashTarget(a);
      if (t) {
        a.bashT = 0;
        a.bashK = t.k;
        a.bashI = t.i;
        a.bashX = 0;
        a.bashY = -1;
        a.dashT = 0;
        a.atkT = -1;
        this.emit('bash-hold', t.x, t.y, 0, 0, '', who);
        return;
      }
    }

    // Dash
    if (free && inp.dashP && this.skills.dash && a.dashCd <= 0 && a.dashT <= 0 && (a.ground || a.dashAir)) {
      a.dashT = DASH_T;
      a.dashCd = 0.4;
      a.dashDir = Math.abs(mx) > 0.2 ? Math.sign(mx) : a.wall !== 0 && !a.ground ? -a.wall : a.face;
      a.face = a.dashDir;
      if (!a.ground) a.dashAir = false;
      a.vy = 0;
      a.atkT = -1;
      this.emit('dash', a.x, a.y, a.dashDir, 0, '', who);
    }

    // A jump out of a ground dash keeps the speed. Without this the press would be lost under the dash.
    if (a.dashT > 0 && a.dashT < DASH_T - 0.045 && free && a.jumpBuf > 0 && (a.ground || a.airT < COYOTE)) {
      a.dashT = 0;
      a.vx = a.dashDir * RUN * 1.4;
    }
    if (a.dashT > 0) {
      a.dashT -= DT;
      a.vx = a.dashDir * DASH;
      a.vy = 0;
      if (a.dashT <= 0) a.vx = a.dashDir * RUN * 1.12;
    } else {
      const over = Math.abs(a.vx) > RUN * 1.02 && Math.sign(a.vx) === Math.sign(mx || a.vx);
      if (a.lock <= 0 && a.launchT <= 0) {
        if (Math.abs(mx) > 0.15) {
          const want = mx * RUN;
          const turning = Math.sign(want) !== Math.sign(a.vx) && Math.abs(a.vx) > 20;
          a.vx = approach(a.vx, want, (a.ground ? (turning ? 5200 : 3300) : over ? 620 : turning ? 3300 : 2300) * DT);
          if (a.atkT < 0 || a.atkDir !== 0) a.face = Math.sign(mx);
        } else a.vx = approach(a.vx, 0, (a.ground ? 3700 : 1250) * DT);
      } else if (a.launchT > 0 && Math.abs(mx) > 0.15) a.vx = approach(a.vx, mx * RUN * 1.5, 900 * DT);

      // Jump family
      if (free && a.jumpBuf > 0) {
        if (a.ground || a.airT < COYOTE) {
          if (inp.y > 0.6 && a.plat >= 0) {
            a.dropT = 0.22;
            a.jumpBuf = 0;
            a.ground = false;
            a.airT = 1;
            a.y += 3;
          } else {
            a.vy = -JUMP;
            const p = a.plat;
            if (p >= 0 && L.plats[p].kind === 'mover') a.vx += (this.platX(p) - this.platX(p, this.time - DT)) / DT * 0.6;
            this.leave(a);
            this.emit('jump', a.x, a.y + R, 0, 0, '', who);
          }
        } else if (this.skills.wall && (a.wall !== 0 || a.wallT > 0)) {
          const side = a.wall || a.lastWall;
          const away = -side;
          a.vy = -JUMP * 0.95;
          a.vx = away * 350;
          a.lock = 0.13;
          a.face = away;
          a.wall = 0;
          a.wallT = 0;
          this.leave(a);
          this.emit('walljump', a.x + side * R, a.y, away, 0, '', who);
        } else if (this.skills.double && a.dbl) {
          a.dbl = false;
          a.vy = -DOUBLE;
          if (Math.abs(mx) > 0.2 && Math.sign(mx) !== Math.sign(a.vx)) a.vx = mx * RUN * 0.8;
          this.leave(a);
          this.emit('double', a.x, a.y + R, 0, 0, '', who);
        }
      }
      if (!inp.jump && a.vy < -120 && !a.cut && a.launchT <= 0) {
        a.vy *= 0.46;
        a.cut = true;
      }
      if (inp.jump) a.jumpHold = Math.min(1, a.jumpHold + DT * 2);
      else a.jumpHold = 0;

      if (!a.ground) {
        let g = GRAV;
        if (Math.abs(a.vy) < 95 && inp.jump) g *= 0.52;
        if (a.launchT > 0) g *= 0.28;
        a.draft = false;
        for (const d of L.drafts)
          if (a.x > d.x && a.x < d.x + d.w && a.y > d.y && a.y < d.y + d.h) {
            g -= d.power;
            a.draft = true;
            a.dashAir = true;
            a.dbl = true;
          }
        a.vy = clamp(a.vy + g * DT, a.draft ? -520 : -1200, FALL);
        if (this.skills.wall && a.wall !== 0 && a.vy > 0 && Math.sign(mx) === a.wall) a.vy = Math.min(a.vy, 105);
      }
    }
    this.move(a, who);
    this.attack(a, inp, who, free);

    // Lotus springs
    for (const l of L.lotus)
      if (a.vy > -60 && Math.abs(a.x - l.x) < 46 && a.y + R > l.y - 12 && a.y + R < l.y + 26) {
        a.vy = -l.power;
        this.leave(a);
        a.cut = true;
        this.resetAir(a);
        this.emit('lotus', l.x, l.y, 0, 0, '', who);
      }

    // Hazards
    // The dash goes through thorns just as it goes through light. The rule is the same awake, asleep and in the exam.
    const near = 9 + this.care;
    if (a.dashT <= 0) for (const h of L.hazards) if (a.x > h.x - near && a.x < h.x + h.w + near && a.y > h.y - near && a.y < h.y + h.h + near) return this.fallen(a, who, 'thorn');
    for (const w of L.water) if (!w.safe && a.x > w.x && a.x < w.x + w.w && a.y > w.y + 8) return this.fallen(a, who, 'water');
    if (this.riseOn && a.y > this.riseY + 4) return this.fallen(a, who, 'flood');
    if (a.y > L.h + 60) return this.fallen(a, who, 'water');
    if (a.dashT <= 0 && a.inv <= 0)
      for (let i = 0; i < L.beams.length; i++) {
        if (!this.beamOn(i)) continue;
        const b = L.beams[i];
        const hit = b.vertical ? Math.abs(a.x - b.x) < 20 && a.y > b.y - 8 && a.y < b.y + b.len + 8 : Math.abs(a.y - b.y) < 18 && a.x > b.x - 8 && a.x < b.x + b.len + 8;
        if (hit) this.hurt(a, who, b.vertical ? b.x : a.x - a.face * 10, 'beam');
      }

    for (const p of L.pickups) {
      if (who !== 0 || Math.abs(p.x - a.x) > 40 || Math.abs(p.y - a.y) > 46 || this.got.includes(p.id)) continue;
      this.got.push(p.id);
      if (p.kind === 'dew') a.hp = Math.min(a.maxHp, a.hp + 2);
      if (p.kind === 'ability') this.skills[p.ability!] = true;
      this.emit('pickup', p.x, p.y, 0, 0, p.id, who);
    }
    // A branch stays where it is, so it is as good a place to come back to as the ground. Leaves and movers are not.
    const perch = a.ground && a.plat >= 0 && L.plats[a.plat].kind === 'branch';
    if (a.ground && (perch || a.plat < 0) && a.ny < -0.8) {
      a.safeT += DT;
      // While the water rises even the edge of a ledge counts, or one slip near the top would undo the whole climb.
      const wide = this.riseOn ? 12 : 34;
      if (a.safeT > 0.12 && (perch || (L.sdf.at(a.x - wide, a.y + R + 10) < 4 && L.sdf.at(a.x + wide, a.y + R + 10) < 4)) && !this.nearHazard(a.x, a.y)) {
        // Never come back to the very tip of a branch, where the first step is another fall.
        a.safeX = perch ? clamp(a.x, L.plats[a.plat].x + 22, L.plats[a.plat].x + L.plats[a.plat].w - 22) : a.x;
        a.safeY = a.y;
        a.safeT = 0;
      }
    } else a.safeT = 0;
  }

  private nearHazard(x: number, y: number) {
    for (const h of this.L.hazards) if (x > h.x - 60 && x < h.x + h.w + 60 && Math.abs(y - h.y) < 90) return true;
    // A ledge above the flood is a real rest: whoever slips further up starts again from there, not from the bottom.
    return this.riseOn && this.riseY - y < 120;
  }

  private leave(a: Actor) {
    a.ground = false;
    a.airT = 1;
    a.jumpBuf = 0;
    a.cut = false;
    a.plat = -1;
  }

  private move(a: Actor, who: number) {
    const L = this.L,
      f = L.sdf;
    const wasGround = a.ground;
    const vyIn = a.vy;
    if (a.ground && a.plat >= 0) {
      a.x += this.platX(a.plat) - this.platX(a.plat, this.time - DT);
      a.y += this.platY(a.plat) - this.platY(a.plat, this.time - DT);
    }
    if (wasGround && a.plat < 0) {
      // Follow the slope tangent so hills never launch or slow the cat.
      a.x += a.vx * -a.ny * DT;
      a.y += a.vx * a.nx * DT;
    } else {
      a.x += a.vx * DT;
      if (!wasGround || a.plat < 0) a.y += a.vy * DT;
    }
    let ground = false,
      plat = -1,
      nx = 0,
      ny = -1;
    const bottomBefore = a.y - (wasGround ? 0 : a.vy * DT) + R;
    for (let k = 0; k < 3; k++) {
      const d = f.at(a.x, a.y) - R;
      if (d >= (wasGround && a.vy >= 0 && k === 0 ? 9 : 0)) break;
      const [gx, gy] = this.normal(a.x, a.y);
      if (d > 0 && gy > -0.62) break;
      a.x -= gx * d;
      a.y -= gy * d;
      if (gy < -0.62) {
        if (a.vy >= -1 || wasGround) {
          ground = true;
          nx = gx;
          ny = gy;
          a.vy = 0;
        }
      } else if (gy > 0.6) {
        if (a.vy < 0) a.vy = Math.max(a.vy, -30);
      } else {
        const vn = a.vx * gx + a.vy * gy;
        if (vn < 0) {
          a.vx -= vn * gx;
          if (Math.abs(gx) < 0.95) a.vy -= vn * gy;
        }
      }
    }
    // Doors behave like walls.
    for (let i = 0; i < L.doors.length; i++) {
      if (this.doorOpen(i)) continue;
      const d = L.doors[i];
      const cx = clamp(a.x, d.x, d.x + d.w),
        cy = clamp(a.y, d.y, d.y + d.h);
      const dx = a.x - cx,
        dy = a.y - cy;
      const q = dx * dx + dy * dy;
      if (q >= R * R) continue;
      if (q < 1e-4) {
        a.x = a.x < d.x + d.w / 2 ? d.x - R : d.x + d.w + R;
        a.vx = 0;
        continue;
      }
      const l = Math.sqrt(q);
      a.x = cx + (dx / l) * R;
      a.y = cy + (dy / l) * R;
      if (Math.abs(dx) > Math.abs(dy)) a.vx = 0;
      else if (dy < 0 && a.vy >= 0) {
        ground = true;
        a.vy = 0;
      }
    }
    if (!ground && a.vy >= 0 && a.dropT <= 0)
      for (let i = 0; i < L.plats.length; i++) {
        if (!this.platSolid(i)) continue;
        const px = this.platX(i),
          py = this.platY(i);
        const p = L.plats[i];
        if (a.x < px - 8 || a.x > px + p.w + 8) continue;
        const b = a.y + R;
        const rel = wasGround && a.plat === i;
        if (rel ? Math.abs(b - py) < 12 : bottomBefore <= py + 5 && b >= py) {
          a.y = py - R;
          ground = true;
          plat = i;
          nx = 0;
          ny = -1;
          a.vy = 0;
          if (p.kind === 'leaf' && this.leaf[i] === 0) this.leaf[i] = 0.001;
          break;
        }
      }
    a.x = clamp(a.x, R, L.w - R);
    if (this.boss && this.bossOn && this.boss.hp > 0) a.x = clamp(a.x, L.boss!.x0 + R, L.boss!.x1 - R);
    if (a.y < R - 90) {
      a.y = R - 90;
      a.vy = Math.max(0, a.vy);
    }
    a.nx = nx;
    a.ny = ny;
    a.plat = plat;
    if (ground) {
      if (!wasGround) this.emit('land', a.x, a.y + R, vyIn, 0, '', who);
      a.airT = 0;
      a.cut = false;
      a.launchT = 0;
      this.resetAir(a);
    } else a.airT = wasGround && a.airT === 0 ? DT : a.airT + DT;
    a.ground = ground;
    // Wall contact
    a.wall = 0;
    if (!ground) {
      for (const s of [1, -1]) {
        if (f.at(a.x + s * 7, a.y) < R - 1) {
          const [gx] = this.normal(a.x + s * 7, a.y);
          if (gx * s < -0.8) a.wall = s;
        }
      }
      if (a.wall && this.skills.wall) {
        a.wallT = 0.1;
        a.lastWall = a.wall;
        this.resetAir(a);
      }
    }
  }

  // ---------------------------------------------------------------- combat
  private attack(a: Actor, inp: Inp, who: number, free: boolean) {
    if (free && a.atkBuf > 0 && a.atkCd <= 0 && a.dashT <= 0) {
      a.atkBuf = 0;
      a.atkDir = inp.y < -0.5 ? 1 : inp.y > 0.5 && !a.ground ? 2 : 0;
      a.combo = a.comboT > 0 ? (a.combo + 1) % 3 : 0;
      a.comboT = 0.55;
      a.atkT = 0;
      a.atkId++;
      a.atkCd = a.combo === 2 ? 0.34 : 0.23;
      if (Math.abs(inp.x) > 0.2) a.face = Math.sign(inp.x);
      if (a.atkDir === 0 && a.ground) {
        const near = this.enemies.some((e) => e.hp > 0 && (e.x - a.x) * a.face > 30 && (e.x - a.x) * a.face < 190 && Math.abs(e.y - a.y) < 60);
        a.vx = a.face * Math.max(Math.abs(a.vx), near ? 330 : 170);
      } else if (a.atkDir === 0 && a.vy > 0) a.vy *= 0.35;
      this.emit('swing', a.x, a.y, a.atkDir, a.combo, '', who);
    }
    if (a.atkT < 0) return;
    a.atkT += DT;
    if (a.atkT > ATK_T) {
      a.atkT = -1;
      return;
    }
    if (a.atkT < 0.03 || a.atkT > 0.14) return;
    const hx = a.x + (a.atkDir === 0 ? a.face * 48 : 0),
      hy = a.y + (a.atkDir === 1 ? -52 : a.atkDir === 2 ? 46 : -4);
    const rr = a.atkDir === 0 ? 47 : 43;
    const dmg = a.combo === 2 ? 3 : 2;
    let landed = false;
    // Each of the two bodies leaves its own mark. With a shared one, two swings at once would both count again every tick.
    const mark = who ? 'lastAtk2' : 'lastAtk';
    for (const e of this.enemies) {
      if (e.hp <= 0 || e[mark] === a.atkId || Math.hypot(e.x - hx, e.y - hy) > rr + e.r) continue;
      e[mark] = a.atkId;
      landed = true;
      const front = Math.sign(a.x - e.x) === e.dir;
      const guarded = (e.k === 'knight' && front && e.st !== 3 && a.atkDir === 0) || (e.k === 'beetle' && e.st === 2 && front && a.atkDir === 0);
      if (guarded) {
        a.vx = -a.face * 360;
        this.emit('clink', (e.x + a.x) / 2, e.y, 0, 0, '', who);
        continue;
      }
      this.damageEnemy(e, dmg, a.atkDir === 0 ? a.face : 0, a, who);
    }
    for (let i = 0; i < this.L.bells.length; i++) {
      const b = this.L.bells[i];
      if (this.bells[i] <= 0 && Math.hypot(b.x - hx, b.y - hy) < rr + 24) {
        landed = true;
        this.ring(i);
      }
    }
    if (this.boss && this.bossOn && this.boss.hp > 0 && this.boss[mark] !== a.atkId) {
      const b = this.boss;
      if (Math.hypot((b.x - hx) / b.rx, (b.y - hy) / b.ry) < 1 + rr / Math.max(b.rx, b.ry)) {
        b[mark] = a.atkId;
        landed = true;
        this.damageBoss(dmg, a, who, hx, hy);
      }
    }
    if (landed) {
      if (a.atkDir === 2) {
        a.vy = -610;
        a.cut = true;
        this.resetAir(a);
      } else if (a.atkDir === 0 && a.ground) a.vx = -a.face * 70;
    } else if (a.atkDir === 2)
      for (const h of this.L.hazards)
        if (hx > h.x - 20 && hx < h.x + h.w + 20 && hy + 26 > h.y && hy < h.y + h.h) {
          a.vy = -610;
          a.cut = true;
          this.resetAir(a);
          a.atkT = ATK_T;
          this.emit('clink', hx, h.y, 0, 0, '', who);
          break;
        }
  }

  damageEnemy(e: Enemy, dmg: number, push: number, a: Actor | null, who = 0) {
    e.hp -= dmg;
    e.hit = 0.14;
    if (e.hp <= 0) e.t = 0;
    // The first two blows keep the foe within reach, the third sends it away.
    e.vx = push * (e.k === 'knight' ? 90 : a && a.combo < 2 && e.hp > 0 ? 125 : 330);
    if (e.k !== 'beetle' && e.k !== 'knight' && e.k !== 'spitter') e.vy = -90;
    if (a) this.breathe(a, who);
    this.emit(e.hp <= 0 ? 'kill' : 'hit', e.x, e.y, push, dmg, e.k, who);
  }
  /** Eight clean hits grow one petal back. */
  private breathe(a: Actor, who: number) {
    if (++a.breath < 8) return;
    a.breath = 0;
    if (a.hp < a.maxHp) {
      a.hp++;
      this.emit('heal', a.x, a.y, 0, 0, '', who);
    }
  }

  damageBoss(dmg: number, a: Actor | null, who: number, hx: number, hy: number) {
    const b = this.boss!;
    if (b.hp <= 0 || b.st === 0) return;
    const side = a ? (a.atkDir === 0 ? (a.x < b.x ? -1 : 1) : 2) : 2;
    if (b.k === 'husk') {
      // The shell memorises a side after four hits from it. Any other side breaks the habit.
      if (side === b.mem) {
        this.emit('clink', hx, hy, 1, 0, 'mem', who);
        if (a) a.vx = -a.face * 420;
        return;
      }
      if (side === b.memSide) b.memN++;
      else {
        b.memSide = side;
        b.memN = 1;
      }
      if (b.mem !== 0) {
        b.mem = 0;
        this.emit('mem-break', b.x, b.y);
      }
      if (b.memN >= 4) {
        b.mem = side;
        b.memT = 7;
        b.memN = 0;
        this.emit('mem', b.x, b.y, side);
      }
    }
    if (!b.open) {
      dmg = b.k === 'husk' ? dmg * 0.75 : b.k === 'heart' || b.k === 'leviathan' ? dmg * 0.5 : dmg * 0.34;
      this.emit('chip', hx, hy, 0, 0, '', who);
    }
    b.hp = Math.max(0, b.hp - dmg);
    b.hit = 0.12;
    if (a) this.breathe(a, who);
    this.emit('boss-hit', hx, hy, dmg, b.open ? 1 : 0, b.k, who);
    if (b.hp <= 0) {
      this.shots.length = 0;
      this.emit('boss-down', b.x, b.y, 0, 0, b.k);
      this.flags.add('boss-done');
    }
  }

  hurt(a: Actor, who: number, fromX: number, why: string) {
    if (a.inv > 0 || a.dead || a.dashT > 0) return false;
    a.hp--;
    a.inv = 1.05;
    a.stun = 0.17;
    a.atkT = -1;
    a.launchT = 0;
    a.vx = Math.sign(a.x - fromX || -a.face) * 330;
    a.vy = -330;
    a.ground = false;
    a.airT = 1;
    this.emit('hurt', a.x, a.y, 0, 0, why, who);
    if (a.hp <= 0) this.die(a, who);
    return true;
  }
  private die(a: Actor, who: number) {
    a.dead = true;
    a.hp = 0;
    this.emit('dead', a.x, a.y, 0, 0, '', who);
  }
  private fallen(a: Actor, who: number, why: string) {
    if (a.warp > 0) return;
    this.emit('fallen', a.x, a.y, 0, 0, why, who);
    a.hp--;
    if (this.strict || a.hp <= 0) return this.die(a, who);
    a.x = a.safeX;
    a.y = a.safeY - 2;
    a.vx = a.vy = 0;
    a.dashT = 0;
    a.atkT = -1;
    a.launchT = 0;
    a.inv = 1.2;
    a.warp = 0.34;
    if (why === 'flood' && this.L.rise) this.riseY = Math.max(this.riseY, a.safeY + 400);
    this.emit('return', a.x, a.y, 0, 0, why, who);
  }

  // ---------------------------------------------------------------- resonance
  bashTarget(a: Actor): { k: number; i: number; x: number; y: number } | null {
    let best: { k: number; i: number; x: number; y: number } | null = null,
      bd = BASH_R;
    const see = (k: number, i: number, x: number, y: number, bias: number) => {
      const d = Math.hypot(x - a.x, y - a.y) - bias;
      if (d < bd) {
        bd = d;
        best = { k, i, x, y };
      }
    };
    this.L.lanterns.forEach((l, i) => see(0, i, l[0], l[1], 0));
    this.shots.forEach((s, i) => (s.k === 0 || s.k === 1 || s.k === 4) && s.own === 0 && see(1, i, s.x, s.y, s.k === 4 ? 40 : 10));
    this.enemies.forEach((e, i) => e.hp > 0 && (e.k === 'fly' || e.k === 'moth') && see(2, i, e.x, e.y, 0));
    return best;
  }
  private launch(a: Actor, who: number) {
    let x = a.x,
      y = a.y;
    a.bashT = -1;
    a.bashCd = 0.16;
    if (a.bashK === 0) [x, y] = this.L.lanterns[a.bashI];
    else if (a.bashK === 1) {
      const s = this.shots[a.bashI];
      if (s) {
        x = s.x;
        y = s.y;
        s.own = 1;
        s.life = 3;
        s.g = 0;
        s.vx = -a.bashX * 760;
        s.vy = -a.bashY * 760;
        // The signal always returns to the one who sent it.
        if (s.k === 4 && this.boss) {
          const l = Math.hypot(this.boss.x - x, this.boss.y - y) || 1;
          s.vx = ((this.boss.x - x) / l) * 820;
          s.vy = ((this.boss.y - y) / l) * 820;
        }
      }
    } else {
      const e = this.enemies[a.bashI];
      if (e) {
        x = e.x;
        y = e.y;
        e.vx = -a.bashX * 620;
        e.vy = -a.bashY * 620;
        this.damageEnemy(e, 2, 0, null, who);
        e.vx = -a.bashX * 620;
        e.vy = -a.bashY * 620;
        e.st = 9;
        e.t = 0.35;
      }
    }
    a.x = x + a.bashX * 8;
    a.y = y + a.bashY * 8;
    for (let k = 0; k < 6 && this.L.sdf.at(a.x, a.y) < R; k++) {
      const [gx, gy] = this.normal(a.x, a.y);
      const d = R - this.L.sdf.at(a.x, a.y);
      a.x += gx * d;
      a.y += gy * d;
    }
    a.vx = a.bashX * BASH_V;
    a.vy = a.bashY * BASH_V;
    this.leave(a);
    a.launchT = 0.2;
    a.cut = true;
    a.inv = Math.max(a.inv, 0.25);
    this.resetAir(a);
    if (Math.abs(a.bashX) > 0.2) a.face = Math.sign(a.bashX);
    this.emit('bash', x, y, a.bashX, a.bashY, String(a.bashK), who);
  }

  // ---------------------------------------------------------------- world pieces
  ring(i: number) {
    if (this.bells[i] > 0) return;
    this.bells[i] = 1;
    const b = this.L.bells[i];
    const all = this.L.bells.map((q, k) => (q.door === b.door ? this.bells[k] : 1));
    this.emit('bell', b.x, b.y, all.filter((v) => v > 0).length);
    if (all.every((v) => v > 0)) this.openDoor(b.door);
  }
  openDoor(id: string) {
    const i = this.L.doors.findIndex((d) => d.id === id);
    if (i < 0 || this.doors[i] >= 1) return;
    this.doors[i] = 1;
    const d = this.L.doors[i];
    this.emit('door', d.x + d.w / 2, d.y + d.h / 2, d.w, d.h, d.id);
  }
  private stepDoors() {
    for (let i = 0; i < this.L.doors.length; i++) {
      if (this.doors[i] >= 1) continue;
      const d = this.L.doors[i];
      if (d.rule === 'enemies' && !this.enemies.some((e) => e.group === d.group && e.hp > 0)) this.openDoor(d.id);
      else if (d.rule === 'flag' && this.flags.has(d.flag!)) this.openDoor(d.id);
      else if (d.rule === 'boss' && (!this.boss || this.boss.hp <= 0)) this.openDoor(d.id);
    }
  }
  shot(k: number, x: number, y: number, vx: number, vy: number, life = 5, g = 0, r = 13, tx = 0, ty = 0) {
    this.shots.push({ k, x, y, vx, vy, own: 0, life, g, r, t: 0, tx, ty });
  }
  private stepShots() {
    const L = this.L;
    let n = 0;
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i];
      s.t += DT;
      s.life -= DT;
      s.vy += s.g * DT;
      s.x += s.vx * DT;
      s.y += s.vy * DT;
      let live = s.life > 0;
      if (s.k === 2) {
        const d = L.sdf.at(s.x, s.y + 10);
        if (d > 26) s.y += Math.min(6, d - 20);
        else if (d < 4) s.y -= 4 - d;
        if (L.sdf.at(s.x + Math.sign(s.vx) * 20, s.y - 26) < 4) live = false;
      } else if (s.k !== 5 && s.k !== 6 && s.k !== 7 && L.sdf.at(s.x, s.y) < 4) {
        live = false;
        this.emit('puff', s.x, s.y, s.k);
      }
      if (live && s.own === 1) {
        for (const e of this.enemies)
          if (e.hp > 0 && Math.hypot(e.x - s.x, e.y - s.y) < e.r + s.r + 6) {
            this.damageEnemy(e, 4, Math.sign(s.vx), null);
            live = false;
            break;
          }
        if (live && this.boss && this.bossOn && this.boss.hp > 0 && Math.hypot((this.boss.x - s.x) / this.boss.rx, (this.boss.y - s.y) / this.boss.ry) < 1.1) {
          live = false;
          if (s.k === 4) {
            this.boss.signal = 1;
            this.emit('signal', s.x, s.y);
          } else this.emit('puff', s.x, s.y, s.k);
        }
        for (let d = 0; live && d < L.doors.length; d++) {
          const q = L.doors[d];
          if (q.rule === 'crack' && this.doors[d] < 1 && s.x > q.x - 16 && s.x < q.x + q.w + 16 && s.y > q.y - 16 && s.y < q.y + q.h + 16) {
            this.openDoor(q.id);
            live = false;
          }
        }
        for (let b = 0; live && b < L.bells.length; b++)
          if (this.bells[b] <= 0 && Math.hypot(L.bells[b].x - s.x, L.bells[b].y - s.y) < 38) {
            this.ring(b);
            live = false;
          }
      }
      if (live && s.own === 0) {
        for (let d = 0; live && d < L.doors.length; d++) {
          const q = L.doors[d];
          if (this.doors[d] < 1 && s.k < 2 && s.x > q.x && s.x < q.x + q.w && s.y > q.y && s.y < q.y + q.h) live = false;
        }
        for (let w = 0; live && w < this.actors.length; w++) {
          const a = this.actors[w];
          if (a.dead) continue;
          if (s.k === 5) {
            if (Math.abs(a.x - s.x) < 22 && a.y > s.ty) this.hurt(a, w, s.x, 'light');
          } else if (s.k === 6) {
            const rad = s.t * s.tx;
            const q = Math.hypot(a.x - s.x, a.y - s.y);
            if (Math.abs(q - rad) < 20) this.hurt(a, w, s.x, 'ring');
          } else if (s.k === 7) {
            // Water strikes as a column, a lance fills the round mark that announced it.
            const dx = Math.abs(a.x - s.x),
              dy = Math.abs(a.y - s.y);
            const struck = this.boss?.k === 'leviathan' ? dx < s.r && dy < s.r * 1.25 : Math.hypot(dx, dy) < s.r + 6;
            if (s.t > s.tx && s.t < s.tx + 0.16 && struck) this.hurt(a, w, s.x, 'lance');
          } else {
            const reach = s.k === 2 ? 24 : s.r + 11;
            if (Math.abs(s.x - a.x) < reach && Math.abs(s.y - (s.k === 2 ? 14 : 0) - a.y) < (s.k === 2 ? 32 : reach) && Math.hypot(s.x - a.x, s.y - a.y) < reach + 20) {
              if (this.hurt(a, w, s.x - s.vx, 'shot') && s.k !== 2) live = false;
            }
          }
        }
      }
      if (live) this.shots[n++] = s;
    }
    this.shots.length = n;
  }

  nearestActor(x: number, y: number): Actor | null {
    let best: Actor | null = null,
      bd = 1e9;
    for (const a of this.actors) {
      if (a.dead) continue;
      const d = Math.hypot(a.x - x, a.y - y);
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  }

  /** Creatures the player needs for a cracked wall come back while the wall still stands. */
  private regrow(e: Enemy) {
    if ((e.t -= DT) > -3.2) return;
    let need = false;
    for (let i = 0; i < this.L.doors.length; i++) if (this.L.doors[i].rule === 'crack' && this.doors[i] < 1 && Math.abs(this.L.doors[i].x - e.hx) < 1400) need = true;
    e.t = need ? 0.6 : 0;
    if (!need) return;
    e.hp = ENEMY[e.k].hp;
    e.x = e.hx;
    e.y = e.hy;
    e.vx = e.vy = 0;
    e.st = 0;
    this.emit('regrow', e.x, e.y, 0, 0, e.k);
  }

  private stepEnemy(e: Enemy) {
    const L = this.L,
      f = L.sdf;
    const a = this.nearestActor(e.x, e.y);
    if (!a) return;
    const dx = a.x - e.x,
      dy = a.y - e.y,
      dist = Math.hypot(dx, dy);
    if (dist > 1150 && e.st === 0) return;
    e.hit = Math.max(0, e.hit - DT);
    e.t = Math.max(0, e.t - DT);
    const walker = e.k === 'beetle' || e.k === 'knight' || e.k === 'spitter';
    let touch = e.r + R - 5;
    if (walker) {
      const sight = Math.abs(dx) < 400 && Math.abs(dy) < 90;
      if (e.k === 'beetle') {
        // 0 patrol, 1 scrape the ground, 2 charge, 3 dizzy
        if (e.st === 0) {
          e.vx = approach(e.vx, e.dir * 60, 700 * DT);
          if (this.edge(e) || Math.abs(e.x - e.hx) > 130) {
            if ((e.x - e.hx) * e.dir > 0 || this.edge(e)) e.dir *= -1;
          }
          if (sight && e.t <= 0) {
            e.st = 1;
            e.t = 0.5;
            e.dir = Math.sign(dx) || 1;
            e.vx = 0;
            this.emit('warn', e.x, e.y - 34, 0, 0, 'beetle');
          }
        } else if (e.st === 1) {
          e.vx = approach(e.vx, -e.dir * 40, 500 * DT);
          if (e.t <= 0) {
            e.st = 2;
            e.t = 1.15;
            this.emit('charge', e.x, e.y, e.dir);
          }
        } else if (e.st === 2) {
          e.vx = approach(e.vx, e.dir * 520, 3800 * DT);
          const ahead = f.at(e.x + e.dir * (e.r + 8), e.y - 6) < 6;
          let door = false;
          for (let i = 0; i < L.doors.length; i++) {
            const d = L.doors[i];
            if (this.doors[i] >= 1) continue;
            if (e.x + e.dir * (e.r + 6) > d.x && e.x + e.dir * (e.r + 6) < d.x + d.w && e.y > d.y && e.y < d.y + d.h) {
              door = true;
              if (d.rule === 'crack') this.openDoor(d.id);
            }
          }
          if (ahead || door) {
            e.st = 3;
            e.t = 1.3;
            e.vx = -e.dir * 170;
            this.emit('crash', e.x + e.dir * e.r, e.y, e.dir);
          } else if (e.t <= 0 || this.edge(e)) {
            e.st = 3;
            e.t = 0.6;
          }
        } else if (e.st === 3) {
          e.vx = approach(e.vx, 0, 900 * DT);
          if (e.t <= 0) {
            e.st = 0;
            e.t = 0.5;
          }
        }
      } else if (e.k === 'knight') {
        // 0 advance, 1 raise, 2 slam, 3 tired
        if (e.st === 0) {
          if (sight) {
            if (e.t <= 0) e.dir = Math.sign(dx) || 1;
            if (e.t <= 0) e.t = 0.45;
            e.vx = approach(e.vx, this.edge(e) ? 0 : e.dir * 82, 600 * DT);
            if (Math.abs(dx) < 120 && Math.sign(dx) === e.dir) {
              e.st = 1;
              e.t = 0.55;
              this.emit('warn', e.x, e.y - 44, 0, 0, 'knight');
            }
          } else e.vx = approach(e.vx, 0, 500 * DT);
        } else if (e.st === 1) {
          e.vx = 0;
          if (e.t <= 0) {
            e.st = 2;
            e.t = 0.16;
            this.emit('slam', e.x + e.dir * 46, e.y + e.r, 0.5);
            this.shot(2, e.x + e.dir * 50, e.y + 6, e.dir * 330, 0, 0.9);
          }
        } else if (e.st === 2) {
          for (let w = 0; w < this.actors.length; w++) {
            const q = this.actors[w];
            if (Math.abs(q.x - (e.x + e.dir * 48)) < 50 && Math.abs(q.y - e.y) < 48) this.hurt(q, w, e.x, 'slam');
          }
          if (e.t <= 0) {
            e.st = 3;
            e.t = 0.95;
          }
        } else if (e.t <= 0) {
          e.st = 0;
          e.t = 0.3;
        }
      } else {
        // Spitter: a rooted flower, 0 rest, 1 swell
        e.vx = 0;
        if (e.st === 0 && e.t <= 0 && dist < 620) {
          e.st = 1;
          e.t = 0.5;
          e.dir = Math.sign(dx) || 1;
        } else if (e.st === 1 && e.t <= 0) {
          e.st = 0;
          e.t = 1.9;
          const flight = clamp(dist / 430, 0.6, 1.25);
          this.shot(0, e.x + e.dir * 12, e.y - 26, dx / flight, (dy + 26) / flight - 0.5 * 700 * flight, 4, 700);
          this.emit('spit', e.x, e.y - 26);
        }
      }
      e.vy = Math.min(700, e.vy + 1900 * DT);
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      e.ground = false;
      for (let k = 0; k < 2; k++) {
        const d = f.at(e.x, e.y) - e.r;
        if (d >= 0) break;
        const [gx, gy] = this.normal(e.x, e.y);
        e.x -= gx * d;
        e.y -= gy * d;
        if (gy < -0.5) {
          e.vy = 0;
          e.ground = true;
        }
      }
      if (e.k === 'spitter') touch = 0;
      if (e.k === 'beetle' && e.st === 3) touch = 0;
      if (e.k === 'knight') touch = 0;
    } else {
      // Fliers. 9 = thrown by resonance.
      if (e.st === 9) {
        touch = 0;
        if (e.t <= 0) e.st = 0;
      } else if (e.k === 'fly') {
        // 0 hover, 1 aim, 2 dive, 3 climb back
        if (e.st === 0) {
          const tx = dist < 520 ? a.x - Math.sign(dx || 1) * 150 : e.hx,
            ty = dist < 520 ? Math.min(a.y - 130, e.hy + 60) : e.hy;
          e.dir = Math.sign(dx) || 1;
          e.vx = approach(e.vx, clamp((clamp(tx, e.hx - 260, e.hx + 260) - e.x) * 2, -150, 150), 420 * DT);
          e.vy = approach(e.vy, clamp((ty + Math.sin(this.time * 2.6 + e.ph) * 14 - e.y) * 3, -140, 140), 520 * DT);
          if (e.t <= 0 && dist < 360 && dy > 30) {
            e.st = 1;
            e.t = 0.5;
            this.emit('warn', e.x, e.y - 30, 0, 0, 'fly');
          }
        } else if (e.st === 1) {
          e.vx = approach(e.vx, -e.dir * 45, 600 * DT);
          e.vy = approach(e.vy, -70, 600 * DT);
          if (e.t <= 0) {
            e.st = 2;
            e.t = 0.62;
            const l = dist || 1;
            e.vx = (dx / l) * 560;
            e.vy = (dy / l) * 560;
            e.dir = Math.sign(dx) || 1;
            this.emit('dive', e.x, e.y);
          }
        } else if (e.st === 2) {
          e.vy = approach(e.vy, -180, 620 * DT);
          if (e.t <= 0) {
            e.st = 3;
            e.t = 0.9;
          }
        } else {
          e.vx = approach(e.vx, clamp((e.hx - e.x) * 1.5, -130, 130), 500 * DT);
          e.vy = approach(e.vy, clamp((e.hy - e.y) * 2, -190, 190), 600 * DT);
          if (e.t <= 0) {
            e.st = 0;
            e.t = 0.7;
          }
        }
      } else {
        // Moth: 0 drift, 1 gather light
        const want = 250;
        e.dir = Math.sign(dx) || 1;
        const tx = dist < 640 ? a.x - e.dir * want : e.hx,
          ty = dist < 640 ? a.y - 120 : e.hy;
        e.vx = approach(e.vx, clamp((clamp(tx, e.hx - 210, e.hx + 210) - e.x) * 1.4, -95, 95), 260 * DT);
        e.vy = approach(e.vy, clamp((clamp(ty, e.hy - 90, e.hy + 90) + Math.sin(this.time * 2 + e.ph) * 24 - e.y) * 2, -100, 100), 300 * DT);
        if (e.st === 0 && e.t <= 0 && dist < 540) {
          e.st = 1;
          e.t = 0.55;
        } else if (e.st === 1 && e.t <= 0) {
          e.st = 0;
          e.t = 2;
          const l = dist || 1;
          this.shot(1, e.x + e.dir * 16, e.y, (dx / l) * 270, (dy / l) * 270, 4);
          this.emit('spit', e.x, e.y);
        }
      }
      e.x += e.vx * DT;
      e.y += e.vy * DT;
      const d = f.at(e.x, e.y) - e.r;
      if (d < 0) {
        const [gx, gy] = this.normal(e.x, e.y);
        e.x -= gx * d;
        e.y -= gy * d;
        if (e.st === 2) {
          e.st = 3;
          e.t = 1;
        }
        if (e.st === 9 && Math.hypot(e.vx, e.vy) > 300) {
          e.st = 0;
          this.damageEnemy(e, 3, 0, null);
        }
        e.vx *= 0.3;
        e.vy *= 0.3;
      }
    }
    if (e.y > L.h - 100) {
      e.hp = 0;
      this.emit('kill', e.x, e.y, 0, 0, e.k);
      return;
    }
    if (touch > 0)
      for (let w = 0; w < this.actors.length; w++) {
        const q = this.actors[w];
        if (!q.dead && Math.hypot(q.x - e.x, q.y - e.y) < touch) this.hurt(q, w, e.x, e.k);
      }
  }
  private edge(e: Enemy) {
    const s = Math.sign(e.vx || e.dir);
    if (this.L.sdf.at(e.x + s * (e.r + 10), e.y + e.r + 16) > 22) return true;
    return e.st === 0 && this.L.sdf.at(e.x + s * (e.r + 8), e.y - 4) < 4;
  }
}

export type { Boss, BossKind };
