import { approach, clamp } from './math';
import type { BossKind, Level } from './level';
import { DT, R, type Sim } from './sim';

/**
 * Guardians. Every attack has a visible preparation, one clear answer that uses the ability learned in that region,
 * and an opening afterwards. State is flat so the dream worker can copy it thousands of times a second.
 */
export interface Boss {
  k: BossKind;
  x: number; y: number; vx: number; vy: number; rx: number; ry: number; dir: number;
  hp: number; maxHp: number; phase: number;
  /** 0 entrance, 1 rest, 2.. pattern specific */
  st: number; t: number; pat: number; n: number;
  open: boolean; hit: number; lastAtk: number; lastAtk2: number;
  mem: number; memN: number; memSide: number; memT: number;
  signal: number; tx: number; ty: number; beat: number; water: number; miss: number; lock: number; px: number; py: number;
  ax: number; ay: number;
}

const BODY: Record<BossKind, { hp: number; rx: number; ry: number }> = {
  husk: { hp: 52, rx: 98, ry: 62 },
  leviathan: { hp: 56, rx: 96, ry: 58 },
  archon: { hp: 54, rx: 78, ry: 74 },
  heart: { hp: 66, rx: 72, ry: 104 },
  oracle: { hp: 84, rx: 60, ry: 92 },
};

export function createBoss(d: NonNullable<Level['boss']>): Boss {
  const b = BODY[d.kind];
  return {
    k: d.kind, x: d.x, y: d.y, vx: 0, vy: 0, rx: b.rx, ry: b.ry, dir: -1, hp: b.hp, maxHp: b.hp, phase: 1, st: 0, t: 1.5, pat: 0, n: 0,
    open: false, hit: 0, lastAtk: -1, lastAtk2: -1, mem: 0, memN: 0, memSide: 0, memT: 0, signal: 0, tx: d.x, ty: d.y, beat: 0, water: 0, miss: 0, lock: 0,
    px: d.x, py: d.y, ax: d.x, ay: d.y,
  };
}

export const PATTERN_NAME: Record<BossKind, Record<number, string>> = {
  husk: { 2: '돌진', 5: '도약', 8: '허물 비' },
  leviathan: { 2: '가로지르기', 5: '밀물', 8: '물기둥' },
  archon: { 2: '눈빛 다섯', 5: '급강하', 8: '흩어진 허상' },
  heart: { 2: '빛의 벽', 5: '내려찍기', 8: '심장 박동' },
  oracle: { 2: '예측의 창', 5: '빛의 벽', 8: '되먹임 고리' },
};

function touch(s: Sim, b: Boss, k = 0.86) {
  for (let i = 0; i < s.actors.length; i++) {
    const a = s.actors[i];
    if (!a.dead && Math.hypot((a.x - b.x) / (b.rx * k + R), (a.y - b.y) / (b.ry * k + R)) < 1) s.hurt(a, i, b.x, 'body');
  }
}
function go(b: Boss, st: number, t: number) {
  b.st = st;
  b.t = t;
}
function warn(s: Sim, b: Boss, t: number, name: string) {
  s.emit('boss-warn', b.x, b.y, t, 0, name);
}

export function stepBoss(s: Sim, b: Boss) {
  if (b.hp <= 0) return;
  const A = s.L.boss!;
  b.t -= DT;
  b.hit = Math.max(0, b.hit - DT);
  const aim = s.nearestActor(b.x, b.y);
  if (!aim) return;
  const wantPhase = b.hp < b.maxHp * 0.5 ? 2 : 1;
  if (wantPhase > b.phase && b.st === 1) {
    b.phase = wantPhase;
    s.emit('phase', b.x, b.y, wantPhase, 0, b.k);
    b.t = Math.max(b.t, 0.9);
  }
  if (b.st === 0) {
    if (b.t <= 0) {
      go(b, 1, 0.45);
      s.emit('boss-start', b.x, b.y);
    }
    return;
  }
  if (b.k === 'husk') husk(s, b, A, aim.x, aim.y);
  else if (b.k === 'leviathan') leviathan(s, b, A, aim.x, aim.y);
  else if (b.k === 'archon') archon(s, b, A, aim.x, aim.y);
  else if (b.k === 'heart') heart(s, b, A, aim.x);
  else oracle(s, b, A);
}
type Arena = NonNullable<Level['boss']>;

/** 1막: 벽을 이용한다. 돌진은 뛰어넘고, 파문은 넘고, 같은 쪽만 때리면 껍질이 외운다. */
function husk(s: Sim, b: Boss, A: Arena, ax: number, ay: number) {
  const floor = A.floor - b.ry + 8;
  const quick = b.phase === 2 ? 0.8 : 1;
  if (b.mem !== 0 && (b.memT -= DT) <= 0) {
    b.mem = 0;
    s.emit('mem-break', b.x, b.y);
  }
  if (b.st !== 6) b.y = approach(b.y, floor, 900 * DT);
  if (b.st === 1) {
    b.open = false;
    b.vx = approach(b.vx, 0, 900 * DT);
    if (b.t <= 0) {
      b.dir = Math.sign(ax - b.x) || 1;
      const order = b.phase === 1 ? [2, 5, 2] : [2, 8, 5, 2, 5];
      const p = order[b.n++ % order.length];
      b.pat = p;
      if (p === 2) go(b, 2, 0.78 * quick);
      else if (p === 5) go(b, 5, 0.6 * quick);
      else go(b, 8, 0.85);
      warn(s, b, b.t, PATTERN_NAME.husk[p]);
    }
  } else if (b.st === 2) {
    b.vx = approach(b.vx, -b.dir * 60, 300 * DT);
    if (b.t <= 0) {
      go(b, 3, 3);
      s.emit('boss-charge', b.x, b.y, b.dir);
    }
  } else if (b.st === 3) {
    b.vx = approach(b.vx, b.dir * (b.phase === 2 ? 800 : 670), 2600 * DT);
    touch(s, b);
    const wall = b.dir > 0 ? A.x1 : A.x0;
    if ((wall - b.x) * b.dir < b.rx + 6) {
      b.x = wall - b.dir * (b.rx + 6);
      b.vx = -b.dir * 120;
      go(b, 4, b.phase === 2 ? 1.75 : 2.1);
      b.open = true;
      s.emit('crash', wall, b.y, b.dir, 2);
      if (b.phase === 2) for (let i = 0; i < 3; i++) s.shot(3, clamp(ax + (i - 1) * 170, A.x0 + 40, A.x1 - 40), A.ceil + 20, 0, 60, 3, 900, 15);
    }
  } else if (b.st === 4) {
    b.vx = approach(b.vx, 0, 500 * DT);
    if (b.t <= 0) go(b, 1, 0.35 * quick);
  } else if (b.st === 5) {
    b.vx = approach(b.vx, 0, 900 * DT);
    if (b.t <= 0) {
      b.tx = clamp(ax, A.x0 + b.rx + 20, A.x1 - b.rx - 20);
      const T = 0.78;
      b.vx = (b.tx - b.x) / T;
      b.vy = -0.5 * 2100 * T;
      go(b, 6, T);
      s.emit('boss-leap', b.x, b.y);
    }
  } else if (b.st === 6) {
    b.vy += 2100 * DT;
    b.y += b.vy * DT;
    if (b.vy > 0) touch(s, b);
    if (b.y >= floor && b.vy > 0) {
      b.y = floor;
      b.vx = 0;
      b.vy = 0;
      s.emit('slam', b.x, A.floor, 1);
      s.shot(2, b.x - b.rx * 0.8, A.floor - 14, -(b.phase === 2 ? 430 : 370), 0, 4);
      s.shot(2, b.x + b.rx * 0.8, A.floor - 14, b.phase === 2 ? 430 : 370, 0, 4);
      go(b, 7, 0.95 * quick);
    }
  } else if (b.st === 7) {
    if (b.t <= 0) go(b, 1, 0.3);
  } else if (b.st === 8) {
    if (b.t <= 0) {
      // Five shells fall, one gap is always safe and always visible.
      const gap = s.rng.int(6),
        w = (A.x1 - A.x0 - 120) / 5;
      for (let i = 0; i < 6; i++) if (i !== gap) s.shot(3, A.x0 + 60 + i * w, A.ceil + 20 - Math.abs(i - gap) * 90, 0, 40, 4, 720, 18);
      go(b, 7, 1.5);
      s.emit('boss-rain', b.x, b.y);
    }
  }
  b.x = clamp(b.x + b.vx * DT, A.x0 + b.rx, A.x1 - b.rx);
  void ay;
}

/** 2막: 높이를 읽는다. 옆에서 튀어나오면 높이를 바꾸고, 물이 차면 벽으로 오른다. */
function leviathan(s: Sim, b: Boss, A: Arena, ax: number, ay: number) {
  const quick = b.phase === 2 ? 0.82 : 1;
  const under = A.floor + 190;
  const base = A.floor + 70;
  if (b.water <= 0) b.water = base;
  if (b.st === 1) {
    b.open = false;
    b.y = approach(b.y, under, 700 * DT);
    if (b.t <= 0) {
      const order = b.phase === 1 ? [2, 2, 8, 5] : [2, 8, 2, 5, 8];
      const p = order[b.n++ % order.length];
      b.pat = p;
      if (p === 2) {
        b.dir = ax > (A.x0 + A.x1) / 2 ? 1 : -1;
        b.dir = s.rng.chance(0.3) ? -b.dir : b.dir;
        b.ty = clamp(ay, A.floor - 330, A.floor - 46);
        b.x = b.dir > 0 ? A.x0 - 130 : A.x1 + 130;
        b.y = b.ty;
        go(b, 2, 0.92 * quick);
      } else if (p === 5) go(b, 5, 1.15);
      else {
        b.tx = ax;
        go(b, 8, 0.85 * quick);
      }
      s.emit('boss-warn', b.x, b.y, b.t, b.dir, PATTERN_NAME.leviathan[p]);
    }
  } else if (b.st === 2) {
    b.x = approach(b.x, b.dir > 0 ? A.x0 - 30 : A.x1 + 30, 160 * DT);
    b.y = b.ty;
    if (b.t <= 0) {
      go(b, 3, 3);
      s.emit('boss-charge', b.x, b.y, b.dir);
    }
  } else if (b.st === 3) {
    b.x += b.dir * (b.phase === 2 ? 1240 : 1060) * DT;
    touch(s, b, 0.72);
    const wall = b.dir > 0 ? A.x1 - 62 : A.x0 + 62;
    if ((b.x - wall) * b.dir > 0) {
      b.x = wall;
      b.open = true;
      go(b, 4, b.phase === 2 ? 1.9 : 2.3);
      s.emit('crash', wall + b.dir * 50, b.y, b.dir, 2);
    }
  } else if (b.st === 4) {
    b.y = approach(b.y, Math.max(b.ty, A.floor - 130), 340 * DT);
    if (b.t <= 0) go(b, 1, 0.6 * quick);
  } else if (b.st === 5) {
    if (b.t <= 0) go(b, 6, 3.7);
  } else if (b.st === 6) {
    const top = A.floor - 215;
    b.water = b.t > 0.9 ? approach(b.water, top, 205 * DT) : approach(b.water, base, 330 * DT);
    b.y = b.water + 60;
    b.x = approach(b.x, ax, 90 * DT);
    if (b.t <= 0) go(b, 1, 0.7);
  } else if (b.st === 8) {
    if (b.t <= 0) {
      s.emit('spout', b.tx, A.floor);
      const step = 190;
      for (let i = -3; i <= 3; i++) {
        const x = b.tx + i * step;
        // Reaches from the ground up to a good jump: stand between two of them, or be in the air above.
        if (x > A.x0 + 20 && x < A.x1 - 20) s.shot(7, x, A.floor - 62, 0, 0, 0.7, 0, 46, 0.42);
      }
      go(b, 7, 1);
    }
  } else if (b.st === 7 && b.t <= 0) go(b, 1, 0.4);
  if (b.st !== 6) b.water = approach(b.water, base, 330 * DT);
  if (b.water < A.floor)
    for (let i = 0; i < s.actors.length; i++) {
      const a = s.actors[i];
      if (!a.dead && a.y + 6 > b.water && s.hurt(a, i, a.x - a.face, 'flood')) a.vy = -700;
    }
}

/** 3막: 잡음 속에서 신호를 고른다. 금빛 하나만 되울리면 주인에게 돌아간다. */
function archon(s: Sim, b: Boss, A: Arena, ax: number, ay: number) {
  const quick = b.phase === 2 ? 0.84 : 1;
  const high = A.floor - 390;
  if (b.signal) {
    b.signal = 0;
    if (!b.open) {
      go(b, 4, 0.55);
      b.vy = -120;
      b.open = false;
      s.shots = s.shots.filter((q) => q.own === 1);
      s.emit('boss-fall', b.x, b.y);
    }
  }
  if (b.st === 1) {
    b.open = false;
    b.vx = approach(b.vx, clamp((clamp(ax, A.x0 + 200, A.x1 - 200) - b.x) * 0.9, -170, 170), 380 * DT);
    b.y = approach(b.y, high + Math.sin(s.time * 1.8) * 16, 330 * DT);
    b.dir = Math.sign(ax - b.x) || 1;
    if (b.t <= 0) {
      const order = b.phase === 1 ? [2, 2, 5] : [8, 2, 5, 2];
      const p = order[b.n++ % order.length];
      b.pat = p;
      go(b, p, (p === 5 ? 0.8 : 0.75) * quick);
      if (p === 5) {
        b.tx = ax;
        b.ty = Math.min(ay, A.floor - 40);
      }
      warn(s, b, b.t, PATTERN_NAME.archon[p]);
    }
  } else if (b.st === 2 || b.st === 8) {
    b.vx = approach(b.vx, 0, 500 * DT);
    if (b.t <= 0) {
      const many = b.st === 8;
      const count = many ? 8 : 5;
      const gold = s.rng.int(count);
      const base = Math.atan2(ay - b.y, ax - b.x);
      for (let i = 0; i < count; i++) {
        const ang = many ? (i / count) * Math.PI * 2 + 0.2 : base + (i - 2) * 0.3;
        const v = (many ? 215 : 265) * (i === gold ? 0.86 : 1);
        s.shot(i === gold ? 4 : 1, b.x + Math.cos(ang) * 40, b.y + Math.sin(ang) * 40, Math.cos(ang) * v, Math.sin(ang) * v, many ? 4.4 : 3.8, 0, 14);
      }
      if (many) {
        // The signal of a scattered volley always bends toward the player so it can be reached.
        const g = s.shots[s.shots.length - count + gold];
        g.vx = Math.cos(base) * 235;
        g.vy = Math.sin(base) * 235;
      }
      s.emit('volley', b.x, b.y);
      go(b, 3, 2.1 * quick);
    }
  } else if (b.st === 3) {
    b.y = approach(b.y, high, 160 * DT);
    if (b.t <= 0) go(b, 1, 0.45);
  } else if (b.st === 4) {
    b.vx = approach(b.vx, 0, 400 * DT);
    b.vy += 900 * DT;
    b.y = Math.min(A.floor - b.ry + 14, b.y + b.vy * DT);
    if (b.y >= A.floor - b.ry + 13) {
      b.vy = 0;
      b.open = true;
      s.emit('crash', b.x, A.floor, 0, 1);
      go(b, 6, b.phase === 2 ? 3 : 3.5);
    }
  } else if (b.st === 6) {
    if (b.t <= 0) {
      b.open = false;
      go(b, 1, 0.8);
      s.emit('boss-rise', b.x, b.y);
    }
  } else if (b.st === 5) {
    b.vx = approach(b.vx, 0, 600 * DT);
    b.y = approach(b.y, high - 40, 120 * DT);
    if (b.t <= 0) {
      const T = 0.62;
      b.ax = b.x;
      b.ay = b.y;
      b.vx = (b.tx - b.x) / T;
      go(b, 7, T * 2);
      s.emit('boss-charge', b.x, b.y, Math.sign(b.vx));
    }
  } else if (b.st === 7) {
    const u = 1 - b.t / 1.24;
    b.y = b.ay + (b.ty - b.ay) * (1 - (2 * u - 1) ** 2);
    touch(s, b, 0.66);
    if (b.x < A.x0 + 90 || b.x > A.x1 - 90) b.vx = 0;
    if (b.t <= 0) go(b, 1, 0.75 * quick);
  }
  b.x = clamp(b.x + b.vx * DT, A.x0 + 80, A.x1 - 80);
}

/** 4막: 박자를 읽는다. 벽과 고리는 질주로 통과하고, 세 번 버티면 심장이 식는다. */
function heart(s: Sim, b: Boss, A: Arena, ax: number) {
  const quick = b.phase === 2 ? 0.82 : 1;
  b.y = approach(b.y, A.floor - b.ry + 6, 800 * DT);
  if (b.st === 1) {
    b.open = false;
    b.dir = Math.sign(ax - b.x) || 1;
    b.vx = approach(b.vx, clamp(ax - b.x, -1, 1) * 70, 300 * DT);
    if (b.t <= 0) {
      const order = b.phase === 1 ? [2, 5, 8] : [2, 8, 5, 2, 8, 5];
      const p = order[b.n % order.length];
      b.n++;
      b.pat = p;
      go(b, p, (p === 8 ? 0.9 : 0.75) * quick);
      warn(s, b, b.t, PATTERN_NAME.heart[p]);
    }
  } else if (b.st === 2) {
    b.vx = approach(b.vx, 0, 500 * DT);
    if (b.t <= 0) {
      s.shot(5, b.x + b.dir * 60, A.floor, b.dir * 360, 0, 4.2, 0, 14, 0, A.floor - 560);
      s.emit('wall', b.x, b.y, b.dir);
      if (b.phase === 2 && b.beat === 0) {
        b.beat = 1;
        go(b, 2, 0.62);
      } else {
        b.beat = 0;
        go(b, 3, 1.35 * quick);
      }
    }
  } else if (b.st === 5) {
    b.vx = approach(b.vx, 0, 500 * DT);
    if (b.t <= 0) {
      s.emit('slam', b.x + b.dir * 80, A.floor, 1);
      for (const d of [-1, 1]) s.shot(2, b.x + d * 70, A.floor - 14, d * 440, 0, 4);
      for (let i = 0; i < (b.phase === 2 ? 4 : 2); i++) s.shot(3, clamp(ax + (i - 1) * 150, A.x0 + 40, A.x1 - 40), A.ceil + 20 - i * 70, 0, 60, 4, 760, 15);
      go(b, 3, 1.25 * quick);
    }
  } else if (b.st === 8) {
    b.vx = approach(b.vx, 0, 500 * DT);
    if (b.t <= 0) {
      s.shot(6, b.x, b.y - 10, 0, 0, 3.2, 0, 10, 345);
      s.emit('ring', b.x, b.y);
      if (++b.beat < (b.phase === 2 ? 3 : 2)) go(b, 8, 0.74);
      else {
        b.beat = 0;
        go(b, 3, 1.6 * quick);
      }
    }
  } else if (b.st === 3) {
    if (b.t <= 0) {
      if (b.n % 3 === 0) {
        go(b, 4, b.phase === 2 ? 3 : 3.5);
        b.open = true;
        s.emit('boss-open', b.x, b.y);
      } else go(b, 1, 0.4 * quick);
    }
  } else if (b.st === 4 && b.t <= 0) {
    s.emit('boss-close', b.x, b.y);
    go(b, 1, 0.5);
  }
  if (b.st !== 4) touch(s, b, 0.6);
  b.x = clamp(b.x + b.vx * DT, A.x0 + b.rx + 30, A.x1 - b.rx - 30);
}

/** 마지막: 나를 배운 존재. 배운 대로 움직이면 맞고, 배신하면 예측이 무너진다. */
function oracle(s: Sim, b: Boss, A: Arena) {
  const quick = b.phase === 2 ? 0.8 : 1;
  const high = A.floor - 285;
  const AHEAD = 0.68 * (b.phase === 2 ? 0.9 : 1);
  if (b.st === 1) {
    b.open = false;
    b.tx = (A.x0 + A.x1) / 2 + Math.sin(s.time * 0.5) * (A.x1 - A.x0) * 0.27;
    b.x = approach(b.x, b.tx, 210 * DT);
    b.y = approach(b.y, high + Math.sin(s.time * 1.3) * 22, 230 * DT);
    if (b.t <= 0) {
      const order = b.phase === 1 ? [2, 5, 2, 8] : [2, 8, 2, 5];
      const p = order[b.n++ % order.length];
      b.pat = p;
      b.beat = 0;
      go(b, p, p === 2 ? 0.45 : 0.8 * quick);
      // It watches whoever is moving. In the second phase it alternates between the two.
      b.lock = s.actors.length > 1 && !s.actors[1].dead && (s.actors[0].dead || (b.phase === 2 && b.n % 2 === 0)) ? 1 : 0;
      warn(s, b, b.t, PATTERN_NAME.oracle[p]);
    }
  } else if (b.st === 2) {
    if (b.t <= 0) {
      const who = s.actors[b.lock]?.dead ? 1 - b.lock : b.lock;
      const a = s.actors[who] ?? s.actors[0];
      const q = s.foresee ? s.foresee(who, AHEAD) : { x: a.x + clamp(a.vx, -340, 340) * AHEAD * 0.8, y: a.y };
      b.px = clamp(q.x, A.x0 + 20, A.x1 - 20);
      b.py = clamp(q.y, A.ceil + 60, A.floor - R);
      b.lock = who;
      s.shot(7, b.px, b.py, 0, 0, AHEAD + 0.2, 0, 50, AHEAD);
      s.emit('foresee', b.px, b.py, AHEAD, 0, '', who);
      go(b, 3, AHEAD + 0.02);
    }
  } else if (b.st === 3) {
    if (b.t <= 0) {
      const a = s.actors[b.lock];
      const off = a ? Math.hypot(a.x - b.px, a.y - b.py) : 0;
      const missed = off > 88;
      b.miss = missed ? b.miss + 1 : Math.max(0, b.miss - 1);
      s.emit(missed ? 'foresee-miss' : 'foresee-hit', b.px, b.py, off, b.miss, '', b.lock);
      if (b.miss >= 3) {
        b.miss = 0;
        go(b, 4, b.phase === 2 ? 4.2 : 4.8);
        b.open = true;
        s.emit('boss-open', b.x, b.y);
      } else if (++b.beat < (b.phase === 2 ? 4 : 3)) go(b, 2, 0.26 * quick);
      else go(b, 1, 0.75 * quick);
    }
  } else if (b.st === 4) {
    b.y = approach(b.y, A.floor - b.ry - 4, 330 * DT);
    if (b.t <= 0) {
      s.emit('boss-close', b.x, b.y);
      go(b, 1, 0.7);
    }
  } else if (b.st === 5) {
    if (b.t <= 0) {
      const from = b.beat % 2 ? A.x1 - 6 : A.x0 + 6;
      s.shot(5, from, A.floor, (b.beat % 2 ? -1 : 1) * 350, 0, 5, 0, 14, 0, A.floor - 560);
      s.emit('wall', from, A.floor - 200, b.beat % 2 ? -1 : 1);
      if (++b.beat < (b.phase === 2 ? 3 : 2)) go(b, 5, 1.05);
      else go(b, 1, 1.7 * quick);
    }
  } else if (b.st === 8) {
    if (b.t <= 0) {
      s.shot(6, b.x, b.y, 0, 0, 3.4, 0, 10, 330);
      s.emit('ring', b.x, b.y);
      if (++b.beat < 2) go(b, 8, 0.8);
      else go(b, 1, 1.6 * quick);
    }
  }
}
