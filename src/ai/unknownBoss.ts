/**
 * Procedural Final Boss Generator: "THE UNKNOWN"
 *
 * Every Graduation Trial synthesizes a unique boss specification from `seed`:
 *  - Morphology (body silhouette, radius, wing/ring count, hue & accent colors)
 *  - Kinematics (hover speed, inertia, preferred range)
 *  - Consistent, Observable Attack Grammar (3-4 move repeating sequence with honest windup
 *    telegraphs & post-attack exposed recovery windows so JEPA Online Adaptation can learn!)
 *  - Phase 2 shift (< 52% HP) altering tempo & pattern sequence to test mid-fight adaptation!
 *
 * ZERO hardcoded AI boss exploits — the AI only perceives visible position, velocity,
 * telegraph fraction, exposed state, and visible incoming projectiles!
 */
import { SeededRng } from './tensorOps';
import type { EnemyBoltV2 } from '../engine/enemiesV2';

export type UnknownMoveKind =
  | 'lunge_charge'     // Low horizontal dash -> jump over / backstrike!
  | 'arc_spread'       // 3-5 angled energy bolts (1 golden parryable!)
  | 'ground_shockwave' // Low floor-skimming wave -> jump cleanly!
  | 'sky_drop_pillars' // 3 telegraphed vertical sky beams -> step into safe gaps!
  | 'expanding_ring'   // Expanding pulse ring with open angular safe gap!
  | 'homing_orb_feint';// Delayed golden orb followed by fast dive!

export interface UnknownBossSpec {
  seed: number;
  name: string;
  subtitle: string;
  silhouette: 'seraph' | 'leviathan' | 'prism' | 'monolith';
  radius: number;
  color: number;
  accent: number;
  wingCount: number;
  maxHp: number;
  hoverSpeed: number;
  inertia: number;
  telegraphBaseSec: number;
  recoverBaseSec: number;
  projSpeed: number;
  phase1Cycle: UnknownMoveKind[];
  phase2Cycle: UnknownMoveKind[];
}

export interface ActiveUnknownBoss {
  spec: UnknownBossSpec;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  phase: 1 | 2;
  state: 'idle' | 'telegraph' | 'attack' | 'recover' | 'broken';
  stateT: number;
  stateDur: number;
  activeMove: UnknownMoveKind;
  cycleIdx: number;
  hitFlash: number;
  dead: boolean;
  /** Visible telegraph lock X/Y for rendering & honest physics */
  targetX: number;
  targetY: number;
  attackFired: boolean;
}

const NAME_PREFIXES = ['미지의 잔향', '예측 불능체', '분포 외의 그림자', '이름 없는 변이', '공백의 사도', '경계 너머의 핵'];
const PALETTES: [number, number][] = [
  [0x7ce8ff, 0xffe875],
  [0xff78b8, 0x9ef8ff],
  [0xff9e52, 0xd4a4ff],
  [0x9cf78e, 0xffe48a],
  [0xb896ff, 0x7ef8e6],
  [0xff6e7a, 0xfff0a6],
];
const ALL_MOVES: UnknownMoveKind[] = [
  'lunge_charge',
  'arc_spread',
  'ground_shockwave',
  'sky_drop_pillars',
  'expanding_ring',
  'homing_orb_feint',
];

export function generateUnknownBossSpec(seed: number, difficulty: 'assisted' | 'standard' | 'master' = 'standard'): UnknownBossSpec {
  const rng = new SeededRng((seed ^ 0x5f3759df) >>> 0);
  const [color, accent] = PALETTES[rng.int(PALETTES.length)];
  const silhouettes: UnknownBossSpec['silhouette'][] = ['seraph', 'leviathan', 'prism', 'monolith'];
  const sil = silhouettes[rng.int(silhouettes.length)];
  const code = ((seed * 2654435761) >>> 0).toString(16).slice(0, 4).toUpperCase();

  // Shuffle moves to pick a unique, consistent grammar per seed
  const pool = [...ALL_MOVES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const phase1Cycle = pool.slice(0, 3);
  const phase2Cycle = [pool[3], pool[0], pool[4], pool[1]];

  const hpMult = difficulty === 'assisted' ? 0.72 : difficulty === 'master' ? 1.25 : 1.0;
  return {
    seed,
    name: `${NAME_PREFIXES[rng.int(NAME_PREFIXES.length)]} · Σ-${code}`,
    subtitle: 'THE UNKNOWN · 매 시험마다 규칙을 새로 빚는 미지의 존재',
    silhouette: sil,
    radius: Math.round(44 + rng.next() * 16),
    color,
    accent,
    wingCount: 3 + rng.int(4),
    maxHp: Math.round((340 + rng.next() * 140) * hpMult),
    hoverSpeed: 190 + rng.next() * 110,
    inertia: 3.2 + rng.next() * 2.4,
    telegraphBaseSec: (difficulty === 'assisted' ? 0.76 : difficulty === 'master' ? 0.56 : 0.65) + rng.next() * 0.14,
    recoverBaseSec: (difficulty === 'assisted' ? 1.45 : difficulty === 'master' ? 1.05 : 1.25) + rng.next() * 0.2,
    projSpeed: (difficulty === 'assisted' ? 290 : difficulty === 'master' ? 420 : 350) + rng.next() * 60,
    phase1Cycle,
    phase2Cycle,
  };
}

export function spawnUnknownBoss(spec: UnknownBossSpec, arenaCenterX: number, floorY: number): ActiveUnknownBoss {
  return {
    spec,
    x: arenaCenterX + 200,
    y: floorY - 120,
    homeX: arenaCenterX,
    homeY: floorY - 125,
    vx: 0,
    vy: 0,
    facing: -1,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    poise: 0,
    maxPoise: 100,
    phase: 1,
    state: 'idle',
    stateT: 0.7,
    stateDur: 0.7,
    activeMove: spec.phase1Cycle[0],
    cycleIdx: 0,
    hitFlash: 0,
    dead: false,
    targetX: arenaCenterX - 180,
    targetY: floorY - 30,
    attackFired: false,
  };
}

export function updateUnknownBoss(
  b: ActiveUnknownBoss,
  bolts: EnemyBoltV2[],
  px: number,
  py: number,
  arenaMinX: number,
  arenaMaxX: number,
  floorY: number,
  dt: number,
  onPhase2?: () => void
): void {
  if (b.dead) return;
  if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);

  if (b.phase === 1 && b.hp <= b.maxHp * 0.52) {
    b.phase = 2;
    b.cycleIdx = 0;
    b.state = 'idle';
    b.stateT = 0.65;
    b.stateDur = 0.65;
    if (onPhase2) onPhase2();
  }

  const tempo = b.phase === 2 ? 0.84 : 1.0;
  b.stateT -= dt;
  const dx = px - b.x;

  if (b.state === 'broken') {
    b.vx *= 0.85;
    b.y += (floorY - 48 - b.y) * Math.min(1, dt * 6);
    if (b.stateT <= 0) {
      b.state = 'idle';
      b.stateDur = 0.65;
      b.stateT = 0.65;
    }
    return;
  }

  if (b.state === 'recover') {
    b.vx *= 0.84;
    b.y += (floorY - 68 - b.y) * Math.min(1, dt * 5);
    if (b.stateT <= 0) {
      b.state = 'idle';
      b.stateDur = 0.55 * tempo;
      b.stateT = b.stateDur;
    }
    return;
  }

  if (b.state === 'idle') {
    b.facing = dx >= 0 ? 1 : -1;
    const desiredX = Math.max(arenaMinX + 90, Math.min(arenaMaxX - 90, px + (dx > 0 ? -250 : 250)));
    const desiredY = b.homeY + Math.sin(b.stateT * 4.5) * 26;
    b.vx += ((desiredX - b.x) * 2.4 - b.vx) * Math.min(1, dt * b.spec.inertia);
    b.vy += ((desiredY - b.y) * 2.4 - b.vy) * Math.min(1, dt * b.spec.inertia);
    b.x = Math.max(arenaMinX + 60, Math.min(arenaMaxX - 60, b.x + b.vx * dt));
    b.y += b.vy * dt;

    if (b.stateT <= 0) {
      const cyc = b.phase === 2 ? b.spec.phase2Cycle : b.spec.phase1Cycle;
      b.activeMove = cyc[b.cycleIdx % cyc.length];
      b.cycleIdx++;
      b.state = 'telegraph';
      b.stateDur = b.spec.telegraphBaseSec * tempo;
      b.stateT = b.stateDur;
      b.targetX = px;
      b.targetY = py - 20;
      b.attackFired = false;
    }
    return;
  }

  if (b.state === 'telegraph') {
    b.facing = dx >= 0 ? 1 : -1;
    b.vx *= 0.82;
    b.vy *= 0.82;
    if (b.activeMove === 'lunge_charge' || b.activeMove === 'ground_shockwave') {
      b.y += (floorY - 58 - b.y) * Math.min(1, dt * 6);
    }
    if (b.stateT <= 0) {
      b.state = 'attack';
      b.stateDur = b.activeMove === 'lunge_charge' ? 0.62 : 0.72;
      b.stateT = b.stateDur;
    }
    return;
  }

  // Active Attack Execution
  if (b.activeMove === 'lunge_charge') {
    if (!b.attackFired) {
      b.attackFired = true;
      b.vx = b.facing * (b.spec.hoverSpeed * 2.75);
    }
    b.x = Math.max(arenaMinX + 55, Math.min(arenaMaxX - 55, b.x + b.vx * dt));
    b.y += (floorY - 48 - b.y) * Math.min(1, dt * 8);
  } else if (!b.attackFired) {
    b.attackFired = true;
    const baseAng = Math.atan2(py - 20 - b.y, px - b.x);
    if (b.activeMove === 'arc_spread' || b.activeMove === 'homing_orb_feint') {
      const cnt = b.phase === 2 ? 4 : 3;
      for (let i = 0; i < cnt; i++) {
        const off = (i - (cnt - 1) * 0.5) * 0.28;
        const spd = b.spec.projSpeed * (i === 1 ? 0.85 : 1.0);
        bolts.push({
          x: b.x,
          y: b.y,
          vx: Math.cos(baseAng + off) * spd,
          vy: Math.sin(baseAng + off) * spd,
          radius: i === 1 ? 15 : 11,
          damage: 14,
          color: i === 1 ? 0xffe875 : b.spec.color,
          life: 2.6,
          maxLife: 2.6,
          reflected: false,
          parryable: i === 1,
        });
      }
    } else if (b.activeMove === 'ground_shockwave') {
      for (const dir of [-1, 1]) {
        bolts.push({
          x: b.x + dir * 24,
          y: floorY - 12,
          vx: dir * (b.spec.projSpeed * 1.1),
          vy: 0,
          radius: 16,
          damage: 15,
          color: b.spec.accent,
          life: 2.2,
          maxLife: 2.2,
          reflected: false,
          groundWave: true,
        });
      }
    } else if (b.activeMove === 'sky_drop_pillars') {
      for (let i = -1; i <= 1; i++) {
        const pxCol = Math.max(arenaMinX + 90, Math.min(arenaMaxX - 90, px + i * 195));
        bolts.push({
          x: pxCol,
          y: floorY - 160,
          vx: 0,
          vy: 0,
          radius: 26,
          damage: 16,
          color: b.spec.color,
          life: 1.5,
          maxLife: 1.5,
          reflected: false,
          pillarDelayT: 0.72 * tempo,
          pillarActiveT: 0.36,
          pillarWidth: 50,
        });
      }
    } else if (b.activeMove === 'expanding_ring') {
      const cnt = b.phase === 2 ? 7 : 5;
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2 + 0.35;
        // Leave an honest safe gap toward the player's upper-jump escape arc!
        if (Math.abs(Math.sin(a - (baseAng - 0.55))) < 0.25) continue;
        bolts.push({
          x: b.x,
          y: b.y,
          vx: Math.cos(a) * (b.spec.projSpeed * 0.85),
          vy: Math.sin(a) * (b.spec.projSpeed * 0.85),
          radius: i === 0 ? 15 : 11,
          damage: 14,
          color: i === 0 ? 0xffe875 : b.spec.accent,
          life: 2.5,
          maxLife: 2.5,
          reflected: false,
          parryable: i === 0,
        });
      }
    }
  }

  if (b.stateT <= 0) {
    b.state = 'recover';
    b.stateDur = b.spec.recoverBaseSec * tempo;
    b.stateT = b.stateDur;
  }
}
