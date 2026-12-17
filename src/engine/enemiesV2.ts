/**
 * v7 High-Craft Combat AI: 7 Distinct Enemy Patterns + 7 Unique Multi-Phase Bosses
 * with Stagger/Poise Break Gauge, Parryable Golden Orbs, Ground Shockwaves,
 * Gravity Scales, Dive-Stuck Punish Windows, and Honest Telegraphing!
 */
import type { BossIdV2, EnemySpawnV2, PlatformV2 } from '../data/worldV2';
import { BOSS_V2_META } from '../data/loreV2';
import type { StyleLineage } from './styleMemory';

export type AttackLane = 'ground_close' | 'air_dive' | 'ranged_far';

export interface ActiveEnemyV2 {
  id: string;
  oppId: string;
  kind: EnemySpawnV2['kind'];
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseX: number;
  baseY: number;
  patrol: number;
  dir: 1 | -1;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  damage: number;
  byteReward: number;
  flying: boolean;
  /** Clear pre-attack windup/telegraph countdown before strike */
  telegraphT: number;
  telegraphDur: number;
  /** Locked aim target during telegraph so player can read & dodge honestly! */
  aimX: number;
  aimY: number;
  /** Active attack lunge/dive duration */
  lungeT: number;
  /** Exposed recovery window right after missing a dive or getting parried (1.4x damage!) */
  exposedT: number;
  /** Shell Beetle front guard active while charging -> break with pogo ↓+J, dash-behind, or 3rd combo finisher! */
  frontGuard: boolean;
  /** First heavy/pogo hit indents & cracks shell with crisp visual feedback! */
  shellCracked: boolean;
  shellIndentT: number;
  hitFlash: number;
  staggerT: number;
  attackCd: number;
  stateT: number;
  dead: boolean;
}

export interface EnemyBoltV2 {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  color: number;
  life: number;
  maxLife: number;
  reflected: boolean;
  /** Gravity pull for arching whale scales & ember bombs */
  gravity?: number;
  /** Golden glowing core orb: hitting with J triggers a crisp PARRY (2.2x homing counter + huge boss poise break!) */
  parryable?: boolean;
  /** Low ground-skimming shockwave that the player jumps over */
  groundWave?: boolean;
  /** Towering 92px Ori tidal wave wall requiring Double-Jump / Flower-Bud Bash / Air-Dash! */
  tallWave?: boolean;
  /** Vertical telegraphed sky-beam pillar (warns for delayT then strikes!) */
  pillarDelayT?: number;
  pillarActiveT?: number;
  pillarWidth?: number;
}

export interface PlayerWaveV2 {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  color: number;
  life: number;
  maxLife: number;
  delayedZone?: boolean;
  armedT?: number;
  originDistFromPlayer: number;
  pierce: number;
  hitIds: Set<string>;
}

export type BossPatternKind =
  | 'shell_push'        // Telegraphed ground rush -> jump/pogo punish
  | 'scale_drop'        // Parabolic gravity scales + 1 Parryable Golden Orb!
  | 'gill_inhale'       // Inward pull -> expanding low ground shockwaves + parry orb
  | 'dive_slam'         // Leaps high over player -> locks lane -> heavy slam + twin shockwaves!
  | 'orb_barrage'       // Fan spread with highlighted Parryable Golden Orb for instant break!
  | 'pillar_storm'      // 3-4 telegraphed vertical light pillars across arena (clear safe gaps!)
  | 'mirror_dash'       // High-speed twin crossing dashes with afterimage echo (Act 5/7)
  | 'sweep_laser'       // Blinding volumetric prism laser sweeping 72° across the arena!
  | 'triple_rush'       // 3 chained predator rush trajectories with giant ghost afterimages!
  | 'tidal_surge'       // Giant crash spawning 2 towering 92px luminous wave walls + floating golden core!
  | 'meteor_rain'       // 6 angled blazing sky meteors (2 Bashable/Parryable Golden Meteors!)
  // v12 Bespoke Per-Boss Signature Patterns (1 unique signature per Act 1..7 Boss!)
  | 'husk_echo_copy'    // Act 1 Overfit Husk: drops glowing past-self husk echo where player just stood -> slam explodes!
  | 'vortex_abyss'      // Act 2 Siphon Leviathan: central abyssal whirlpool + twin rising water geysers + golden pearl!
  | 'decoy_swarm_split' // Act 3 Noise Archon: splits into 2 phantom noise decoys + 1 crowned true core (punish true core = +45 poise!)
  | 'magma_pulse_ring'  // Act 4 Glass Heart: expanding concentric furnace ring with a clear safe-gap arc cutout!
  | 'prism_clone_cross' // Act 5 Mirage Heron: summons mirrored twin on opposite side for synchronized X-cross dive!
  | 'logic_grid_sieve'  // Act 6 Compute Oracle: projects alternating horizontal + vertical laser sieve grid with safe cells!
  | 'future_shadow_echo'; // Act 7 Perfect Prediction: projects 2 glowing future-trajectory echoes 0.7s ahead of itself!

export interface BossDecoyV2 {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'husk_clone' | 'noise_decoy' | 'prism_twin' | 'future_echo';
  harmful: boolean;
}

export interface BossRingWaveV2 {
  x: number;
  y: number;
  r: number;
  maxR: number;
  speed: number;
  gapAngle: number;
  gapWidth: number;
  color: number;
  active: boolean;
}

export interface BossGridLineV2 {
  horizontal: boolean;
  pos: number;
  delayT: number;
  activeT: number;
  color: number;
}

export interface ActiveBossV2 {
  id: BossIdV2;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  /** Stagger/Break posture gauge (0..maxPoise): hitting 100% triggers a thrilling 2.4s BREAK punish window (1.6x dmg)! */
  poise: number;
  maxPoise: number;
  phase: 1 | 2 | 3;
  prevPhase: 1 | 2 | 3;
  color: number;
  accent: number;
  state: 'idle' | 'telegraph' | 'attack' | 'recover' | 'broken' | 'phase_roar';
  activePattern: BossPatternKind;
  patternIndex: number;
  stateT: number;
  stateDur: number;
  /** Locked target coordinates for honest telegraphed dives/charges */
  targetX: number;
  targetY: number;
  /** Sub-step counter inside multi-beat attacks */
  subBeat: number;
  facing: 1 | -1;
  hitFlash: number;
  dead: boolean;
  engaged: boolean;
  /** Phase 2 Overfit Husk memory: records ONLY past player attack lanes (never reads live input!) */
  pastAttackLanes: AttackLane[];
  /** Currently projected transparent husk blocking 1 repeated lane while leaving the other 2 wide open */
  blockedLane: AttackLane | null;
  blockedLaneT: number;
  /** Final phase ceiling-break invitation */
  canBeBaitedUnderCeiling: boolean;
  /** Act 6 Compute Oracle severable link active */
  linkShieldActive: boolean;
  /** Brief tactical counter-hint shown on boss HUD bar */
  tacticalHint: string | null;
  /** Active volumetric sweeping beam laser state (v10 Ori spectacle!) */
  laserActive: boolean;
  laserAngle: number;
  laserStartAngle: number;
  laserEndAngle: number;
  laserLen: number;
  /** Chained trajectory preview waypoints for triple_rush */
  rushWaypoints: { x: number; y: number }[];
  rushPauseT: number;
  /** Single-source-of-truth planned meteor trajectories (shared 1:1 between telegraph & spawn!) */
  plannedMeteors: { startX: number; startY: number; vx: number; vy: number; landX: number; parryable: boolean }[];
  /** Single-source-of-truth planned tidal surge wave directions */
  plannedWaveDirs: (-1 | 1)[];
  /** v12 Bespoke signature pattern entities & Phase-2 arena shift flag */
  decoys: BossDecoyV2[];
  ringWave: BossRingWaveV2 | null;
  gridLines: BossGridLineV2[];
  vortexPullX: number | null;
  phase2TerrainTriggered: boolean;
}

const ENEMY_SPEC: Record<
  EnemySpawnV2['kind'],
  { hp: number; dmg: number; bytes: number; w: number; h: number; flying: boolean; spd: number }
> = {
  shell_beetle: { hp: 56, dmg: 12, bytes: 24, w: 40, h: 28, flying: false, spd: 86 },
  damselfly: { hp: 46, dmg: 12, bytes: 32, w: 34, h: 26, flying: true, spd: 132 },
  absorber_eel: { hp: 86, dmg: 16, bytes: 180, w: 48, h: 30, flying: true, spd: 112 },
  noise_swarm: { hp: 82, dmg: 16, bytes: 640, w: 38, h: 38, flying: true, spd: 150 },
  bandwidth_kiln: { hp: 120, dmg: 18, bytes: 820, w: 46, h: 48, flying: false, spd: 76 },
  mirage_bird: { hp: 124, dmg: 20, bytes: 2400, w: 40, h: 34, flying: true, spd: 164 },
  shadow_calc: { hp: 156, dmg: 22, bytes: 8500, w: 44, h: 44, flying: true, spd: 168 },
};

// Distinct 7-Act Boss Signature Rotations — EVERY boss leads with its own unique Act mechanic!
const BOSS_PATTERN_TABLE: Record<BossIdV2, BossPatternKind[]> = {
  overfit_husk: ['husk_echo_copy', 'shell_push', 'scale_drop', 'dive_slam'],
  siphon_leviathan: ['vortex_abyss', 'tidal_surge', 'gill_inhale', 'orb_barrage'],
  noise_archon: ['decoy_swarm_split', 'meteor_rain', 'orb_barrage', 'triple_rush'],
  glass_heart_core: ['magma_pulse_ring', 'sweep_laser', 'pillar_storm', 'dive_slam'],
  mirage_heron: ['prism_clone_cross', 'mirror_dash', 'triple_rush', 'orb_barrage'],
  compute_oracle: ['logic_grid_sieve', 'pillar_storm', 'sweep_laser', 'orb_barrage'],
  perfect_prediction: ['future_shadow_echo', 'triple_rush', 'sweep_laser', 'tidal_surge', 'meteor_rain'],
};

export function spawnEnemyV2(def: EnemySpawnV2): ActiveEnemyV2 {
  const s = ENEMY_SPEC[def.kind];
  return {
    id: def.id,
    oppId: def.oppId,
    kind: def.kind,
    x: def.x,
    y: def.y,
    vx: 0,
    vy: 0,
    baseX: def.x,
    baseY: def.y,
    patrol: def.patrol ?? 130,
    dir: -1,
    w: s.w,
    h: s.h,
    hp: s.hp,
    maxHp: s.hp,
    damage: s.dmg,
    byteReward: s.bytes,
    flying: s.flying,
    telegraphT: 0,
    telegraphDur: 0.45,
    aimX: def.x,
    aimY: def.y,
    lungeT: 0,
    exposedT: 0,
    frontGuard: false,
    shellCracked: false,
    shellIndentT: 0,
    hitFlash: 0,
    staggerT: 0,
    attackCd: 1.2 + Math.random() * 0.7,
    stateT: Math.random() * 5,
    dead: false,
  };
}

export function spawnBossV2(id: BossIdV2, x: number, y: number): ActiveBossV2 {
  const m = BOSS_V2_META[id];
  const table = BOSS_PATTERN_TABLE[id] ?? ['shell_push', 'scale_drop', 'gill_inhale'];
  return {
    id,
    name: m.name,
    subtitle: m.subtitle,
    x,
    y,
    homeX: x,
    homeY: y,
    vx: 0,
    vy: 0,
    radius: id === 'perfect_prediction' ? 64 : 54,
    hp: m.maxHp,
    maxHp: m.maxHp,
    poise: 0,
    maxPoise: id === 'overfit_husk' ? 100 : 120 + Math.round(m.maxHp * 0.06),
    phase: 1,
    prevPhase: 1,
    color: m.color,
    accent: m.accent,
    state: 'idle',
    activePattern: table[0],
    patternIndex: 0,
    stateT: 0.9,
    stateDur: 0.9,
    targetX: x,
    targetY: y,
    subBeat: 0,
    facing: -1,
    hitFlash: 0,
    dead: false,
    engaged: false,
    pastAttackLanes: [],
    blockedLane: null,
    blockedLaneT: 0,
    canBeBaitedUnderCeiling: false,
    linkShieldActive: id === 'compute_oracle',
    tacticalHint: null,
    laserActive: false,
    laserAngle: Math.PI * 0.5,
    laserStartAngle: Math.PI * 0.5,
    laserEndAngle: Math.PI * 0.5,
    laserLen: 1680,
    rushWaypoints: [],
    rushPauseT: 0,
    plannedMeteors: [],
    plannedWaveDirs: [],
    decoys: [],
    ringWave: null,
    gridLines: [],
    vortexPullX: null,
    phase2TerrainTriggered: false,
  };
}

export function recordBossObservedPlayerLane(boss: ActiveBossV2, lane: AttackLane): void {
  boss.pastAttackLanes.push(lane);
  if (boss.pastAttackLanes.length > 4) boss.pastAttackLanes.shift();
}

export function addBossPoise(boss: ActiveBossV2, amount: number): boolean {
  if (boss.dead || boss.state === 'broken' || boss.state === 'phase_roar') return false;
  boss.poise = Math.min(boss.maxPoise, boss.poise + amount);
  if (boss.poise >= boss.maxPoise) {
    boss.poise = 0;
    boss.state = 'broken';
    boss.stateDur = 2.45; // Thrilling reward punish window (1.6x damage!)
    boss.stateT = 2.45;
    boss.blockedLane = null;
    boss.blockedLaneT = 0;
    boss.laserActive = false;
    boss.rushWaypoints = [];
    boss.decoys = [];
    boss.ringWave = null;
    boss.gridLines = [];
    boss.vortexPullX = null;
    boss.vx *= 0.25;
    boss.vy = 0;
    boss.tacticalHint = '균열 파괴! (BREAK) — 지금 집중 공격!';
    return true;
  }
  return false;
}

export function updateEnemiesV2(
  enemies: ActiveEnemyV2[],
  bolts: EnemyBoltV2[],
  platforms: PlatformV2[],
  px: number,
  py: number,
  dt: number,
  onTelegraphSound: () => void
): void {
  for (const e of enemies) {
    if (e.dead) continue;
    e.stateT += dt;
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (e.shellIndentT > 0) e.shellIndentT = Math.max(0, e.shellIndentT - dt);
    if (e.exposedT > 0) e.exposedT = Math.max(0, e.exposedT - dt);

    if (e.staggerT > 0) {
      e.staggerT = Math.max(0, e.staggerT - dt);
      e.frontGuard = false;
      e.lungeT = 0;
      e.vx *= Math.pow(0.84, dt * 60);
      e.vy *= Math.pow(0.84, dt * 60);
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      continue;
    }

    const spec = ENEMY_SPEC[e.kind];
    const dx = px - e.x;
    const dy = py - 22 - e.y;
    const dist = Math.hypot(dx, dy);

    // Active Lunge / Dive Phase (gives enemies crisp, readable bursts followed by exposed recovery!)
    if (e.lungeT > 0) {
      e.lungeT -= dt;
      if (e.kind === 'shell_beetle') {
        e.frontGuard = !e.shellCracked;
        e.vx = e.dir * 355;
      } else if (e.kind === 'damselfly') {
        e.vx *= Math.pow(0.97, dt * 60);
        e.vy *= Math.pow(0.97, dt * 60);
      }
      if (e.flying) {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else {
        snapGroundEnemyToPlatforms(e, platforms, dt);
      }
      if (e.lungeT <= 0) {
        e.frontGuard = false;
        e.exposedT = 0.65;
        e.vx *= 0.25;
        e.vy *= 0.25;
      }
      continue;
    }

    if (e.telegraphT > 0) {
      e.telegraphT -= dt;
      e.vx *= 0.8;
      if (e.flying) e.vy *= 0.8;
      // Lock aim early during telegraph (first half tracks, final 0.22s locks honestly so player can dodge!)
      if (e.telegraphT > 0.22) {
        e.aimX = px;
        e.aimY = py - 22;
      }
      if (e.telegraphT <= 0) {
        const adx = e.aimX - e.x;
        const ady = e.aimY - e.y;
        const ang = Math.atan2(ady, adx);

        if (e.kind === 'shell_beetle') {
          // Horned shell charge! Front guarded until cracked -> jump over or pogo ↓+J to shatter!
          e.lungeT = 0.48;
          e.frontGuard = !e.shellCracked;
          e.vx = e.dir * 355;
          e.attackCd = 1.75;
        } else if (e.kind === 'damselfly') {
          // High-speed locked-line dive -> leaves 0.65s exposed recovery if dodged!
          e.lungeT = 0.38;
          e.vx = Math.cos(ang) * 460;
          e.vy = Math.sin(ang) * 420;
          e.attackCd = 1.9;
        } else if (e.kind === 'absorber_eel') {
          // Fires a glowing PARRYABLE resonance orb you can slap straight back!
          bolts.push({
            x: e.x + e.dir * 16,
            y: e.y,
            vx: Math.cos(ang) * 290,
            vy: Math.sin(ang) * 290,
            radius: 12,
            damage: e.damage,
            color: 0xffe478,
            life: 3.4,
            maxLife: 3.4,
            reflected: false,
            parryable: true,
          });
          e.attackCd = 2.1;
        } else if (e.kind === 'bandwidth_kiln') {
          // Slams ground emitting twin low shockwaves (jump over & pogo!)
          for (const d of [-1, 1]) {
            bolts.push({
              x: e.x + d * 24,
              y: e.y + e.h * 0.35,
              vx: d * 320,
              vy: 0,
              radius: 14,
              damage: e.damage,
              color: 0xff8c42,
              life: 1.6,
              maxLife: 1.6,
              reflected: false,
              groundWave: true,
            });
          }
          e.exposedT = 0.7;
          e.attackCd = 2.3;
        } else if (e.kind === 'mirage_bird') {
          // 3-feather fan spread with center golden parryable feather!
          for (const [idx, off] of [-0.32, 0, 0.32].entries()) {
            const isMid = idx === 1;
            bolts.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(ang + off) * 320,
              vy: Math.sin(ang + off) * 320,
              radius: isMid ? 11 : 8,
              damage: e.damage,
              color: isMid ? 0xffe680 : 0xd69eff,
              life: 2.8,
              maxLife: 2.8,
              reflected: false,
              parryable: isMid,
            });
          }
          e.attackCd = 2.2;
        } else if (e.kind === 'shadow_calc') {
          // Telegraphed vertical light pillar right where player was standing!
          bolts.push({
            x: e.aimX,
            y: e.aimY,
            vx: 0,
            vy: 0,
            radius: 22,
            damage: e.damage,
            color: 0x8cc8ff,
            life: 1.15,
            maxLife: 1.15,
            reflected: false,
            pillarDelayT: 0.55,
            pillarActiveT: 0.35,
            pillarWidth: 44,
          });
          e.attackCd = 2.4;
        } else {
          // noise_swarm: bursts 2 erratic bolts + 1 parryable core
          for (const off of [-0.22, 0.22]) {
            bolts.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(ang + off) * 275,
              vy: Math.sin(ang + off) * 275,
              radius: 9,
              damage: e.damage,
              color: 0x9cf78e,
              life: 2.9,
              maxLife: 2.9,
              reflected: false,
              parryable: off > 0,
            });
          }
          e.attackCd = 2.0;
        }
      }
      if (!e.flying) snapGroundEnemyToPlatforms(e, platforms, dt);
      continue;
    }

    if (e.flying) {
      if (dist < 420) {
        e.dir = dx >= 0 ? 1 : -1;
        const holdDist = e.kind === 'damselfly' ? 160 : 220;
        const push = dist > holdDist ? 1 : -0.42;
        const ang = Math.atan2(dy - 60, dx);
        e.vx += (Math.cos(ang) * spec.spd * push - e.vx) * Math.min(1, dt * 4.5);
        e.vy += (Math.sin(ang) * spec.spd * push + Math.sin(e.stateT * 4.2) * 32 - e.vy) * Math.min(1, dt * 4.5);
        e.attackCd -= dt;
        if (e.attackCd <= 0 && dist < 370 && e.exposedT <= 0) {
          e.telegraphDur = e.kind === 'damselfly' ? 0.52 : 0.46;
          e.telegraphT = e.telegraphDur;
          e.aimX = px;
          e.aimY = py - 22;
          onTelegraphSound();
        }
      } else {
        const tx = e.baseX + Math.sin(e.stateT * 1.4) * e.patrol;
        const ty = e.baseY + Math.cos(e.stateT * 2.1) * 34;
        e.vx += ((tx - e.x) * 2 - e.vx) * Math.min(1, dt * 4);
        e.vy += ((ty - e.y) * 2 - e.vy) * Math.min(1, dt * 4);
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
    } else {
      if (dist < 320 && Math.abs(dy) < 120) {
        e.dir = dx >= 0 ? 1 : -1;
        e.attackCd -= dt;
        if (e.attackCd <= 0 && dist < 240 && e.exposedT <= 0) {
          e.telegraphDur = e.kind === 'bandwidth_kiln' ? 0.58 : 0.48;
          e.telegraphT = e.telegraphDur;
          e.aimX = px;
          e.aimY = py - 22;
          onTelegraphSound();
        } else {
          e.vx += (e.dir * spec.spd * 1.15 - e.vx) * Math.min(1, dt * 7);
        }
      } else {
        if (e.x > e.baseX + e.patrol) e.dir = -1;
        else if (e.x < e.baseX - e.patrol) e.dir = 1;
        e.vx += (e.dir * spec.spd - e.vx) * Math.min(1, dt * 6);
      }
      snapGroundEnemyToPlatforms(e, platforms, dt);
    }
  }
}

function snapGroundEnemyToPlatforms(e: ActiveEnemyV2, platforms: PlatformV2[], dt: number): void {
  e.vy = Math.min(780, e.vy + 1480 * dt);
  const nextX = e.x + e.vx * dt;
  let blockedX = false;
  for (const p of platforms) {
    if (p.kind !== 'solid' && p.kind !== 'secret_wall' && p.kind !== 'breakable_shell') continue;
    if (e.y + e.h * 0.42 > p.y + 8 && e.y - e.h * 0.42 < p.y + p.h - 4) {
      if (nextX + e.w * 0.45 > p.x && nextX - e.w * 0.45 < p.x + p.w) {
        blockedX = true;
        e.dir = e.vx >= 0 ? -1 : 1;
        e.vx = 0;
        break;
      }
    }
  }
  if (!blockedX) e.x = nextX;
  e.y += e.vy * dt;
  for (const p of platforms) {
    if (p.kind === 'hazard_bramble' || p.kind === 'fake_mirage') continue;
    if (e.x + e.w * 0.4 > p.x && e.x - e.w * 0.4 < p.x + p.w) {
      if (e.vy >= 0 && e.y + e.h * 0.5 >= p.y && e.y + e.h * 0.5 - e.vy * dt <= p.y + 20) {
        e.y = p.y - e.h * 0.5;
        e.vy = 0;
        if (e.x - 16 <= p.x) e.dir = 1;
        if (e.x + 16 >= p.x + p.w) e.dir = -1;
      }
    }
  }
}

export function updateBossV2(
  boss: ActiveBossV2,
  bolts: EnemyBoltV2[],
  px: number,
  py: number,
  roomW: number,
  roomH: number,
  dt: number,
  onCue: (kind: 'telegraph' | 'slam' | 'inhale' | 'phase_roar' | 'pillar' | 'recover' | 'laser' | 'rush_beat', x: number, y: number) => void
): void {
  if (boss.dead || !boss.engaged) return;

  if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
  if (boss.blockedLaneT > 0) {
    boss.blockedLaneT = Math.max(0, boss.blockedLaneT - dt);
    if (boss.blockedLaneT === 0) boss.blockedLane = null;
  }

  // Step active bespoke decoys, expanding magma ring wave, and oracle logic grid lines
  for (let i = boss.decoys.length - 1; i >= 0; i--) {
    const dc = boss.decoys[i];
    dc.life -= dt;
    if (dc.life <= 0) {
      boss.decoys.splice(i, 1);
      continue;
    }
    if (dc.kind === 'prism_twin' || dc.kind === 'husk_clone') {
      dc.x += dc.vx * dt;
      dc.y += dc.vy * dt;
    } else if (dc.kind === 'noise_decoy') {
      dc.x += Math.sin(dc.life * 4.5 + i * 2.1) * 52 * dt;
      dc.y += Math.cos(dc.life * 3.8 + i) * 34 * dt;
    }
  }
  if (boss.ringWave && boss.ringWave.active) {
    boss.ringWave.r += boss.ringWave.speed * dt;
    if (boss.ringWave.r >= boss.ringWave.maxR) {
      boss.ringWave.active = false;
      boss.ringWave = null;
    }
  }
  for (let i = boss.gridLines.length - 1; i >= 0; i--) {
    const gl = boss.gridLines[i];
    if (gl.delayT > 0) {
      gl.delayT = Math.max(0, gl.delayT - dt);
      if (gl.delayT === 0) onCue('laser', boss.x, boss.y);
    } else {
      gl.activeT -= dt;
      if (gl.activeT <= 0) boss.gridLines.splice(i, 1);
    }
  }

  const hpFrac = boss.hp / Math.max(1, boss.maxHp);
  const nextPhase: 1 | 2 | 3 = hpFrac < 0.3 ? 3 : hpFrac < 0.65 ? 2 : 1;
  boss.canBeBaitedUnderCeiling = boss.id === 'overfit_husk' && hpFrac < 0.3;

  // Dramatic Phase Transition Roar (pushes back + clears cluttered bolts + triggers Arena Storm Shift!)
  if (nextPhase > boss.prevPhase && boss.state !== 'broken') {
    boss.phase = nextPhase;
    boss.prevPhase = nextPhase;
    boss.state = 'phase_roar';
    boss.stateDur = 0.92;
    boss.stateT = 0.92;
    boss.laserActive = false;
    boss.rushWaypoints = [];
    boss.vx = 0;
    boss.vy = 0;
    boss.tacticalHint =
      nextPhase === 2
        ? boss.id === 'overfit_husk'
          ? '2단계 · 반복 경로를 기억한다 — 각도와 박자를 바꿔 파훼!'
          : '2단계 각성 — 황금 공명탄을 공격(J)으로 패링 반사!'
        : boss.id === 'overfit_husk'
          ? '최종 단계 · 천장 아래서 내려찍기(↓+J)로 허물을 유도해 깨뜨려라!'
          : '최종 단계 — 연속 패턴 끝의 빈틈을 노려라!';
    onCue('phase_roar', boss.x, boss.y);
    return;
  }
  boss.phase = nextPhase;

  const dx = px - boss.x;
  const dy = py - 30 - boss.y;
  const floorY = roomH - 140;
  boss.stateT -= dt;

  // Phase Roar state
  if (boss.state === 'phase_roar') {
    boss.y += (boss.homeY - 35 - boss.y) * Math.min(1, dt * 4);
    if (boss.stateT <= 0) {
      boss.state = 'idle';
      boss.stateDur = 0.55;
      boss.stateT = 0.55;
    }
    return;
  }

  // Stagger Broken State (Huge thrilling punish window!)
  if (boss.state === 'broken') {
    boss.vx *= 0.85;
    boss.y += (floorY - 36 - boss.y) * Math.min(1, dt * 6);
    if (boss.stateT <= 0) {
      boss.state = 'idle';
      boss.stateDur = 0.7;
      boss.stateT = 0.7;
      boss.tacticalHint = null;
    }
    return;
  }

  const tempo = boss.phase === 3 ? 0.78 : boss.phase === 2 ? 0.88 : 1.0;

  if (boss.state === 'idle') {
    boss.facing = dx >= 0 ? 1 : -1;
    const hoverX = Math.max(210, Math.min(roomW - 210, px + (dx > 0 ? -290 : 290)));
    const hoverY = Math.max(210, Math.min(floorY - 70, boss.homeY - 34 + Math.sin(performance.now() * 0.0032) * 32));
    boss.vx += ((hoverX - boss.x) * 2.8 - boss.vx) * Math.min(1, dt * 5);
    boss.vy += ((hoverY - boss.y) * 2.8 - boss.vy) * Math.min(1, dt * 5);
    boss.x += boss.vx * dt;
    boss.y += boss.vy * dt;

    if (boss.stateT <= 0) {
      // Phase 2+ Honest Past-Lane Memory Barrier: SIGNATURE ONLY of Act 1 Overfit Husk & Act 7 Final Mirror!
      if ((boss.id === 'overfit_husk' || boss.id === 'perfect_prediction') && boss.phase >= 2 && boss.pastAttackLanes.length >= 2) {
        const last = boss.pastAttackLanes[boss.pastAttackLanes.length - 1];
        const prev = boss.pastAttackLanes[boss.pastAttackLanes.length - 2];
        if (last === prev) {
          boss.blockedLane = last;
          boss.blockedLaneT = 4.6;
        }
      }

      const table = BOSS_PATTERN_TABLE[boss.id] ?? ['shell_push', 'scale_drop', 'gill_inhale', 'dive_slam'];
      boss.activePattern = table[boss.patternIndex % table.length];
      boss.patternIndex++;
      boss.subBeat = 0;

      boss.state = 'telegraph';
      boss.stateDur =
        (boss.activePattern === 'sweep_laser'
          ? 0.78
          : boss.activePattern === 'triple_rush'
            ? 0.72
            : boss.activePattern === 'dive_slam' || boss.activePattern === 'tidal_surge' || boss.activePattern === 'meteor_rain'
              ? 0.68
              : 0.58) * tempo;
      boss.stateT = boss.stateDur;
      boss.laserActive = false;
      boss.laserLen = Math.hypot(roomW, roomH) * 1.15;
      boss.rushWaypoints = [];
      boss.rushPauseT = 0;
      boss.plannedMeteors = [];
      boss.plannedWaveDirs = [];
      boss.targetX = Math.max(160, Math.min(roomW - 160, px));
      boss.targetY = floorY - 32;

      if (boss.activePattern === 'sweep_laser') {
        const aimToPlayer = Math.atan2(floorY - 30 - (boss.homeY - 120), px - roomW * 0.5);
        const sweepDir = px >= roomW * 0.5 ? -1 : 1;
        boss.laserStartAngle = aimToPlayer - sweepDir * 0.45;
        boss.laserEndAngle = aimToPlayer + sweepDir * 0.92;
        boss.laserAngle = boss.laserStartAngle;
        boss.tacticalHint = '회전 레이저 — 빔 위로 점프·대시하거나 꽃눈 배시(F)로 넘어라!';
      } else if (boss.activePattern === 'triple_rush') {
        const leftX = 220;
        const rightX = roomW - 220;
        const firstRight = boss.x < roomW * 0.5;
        boss.rushWaypoints = [
          { x: firstRight ? rightX : leftX, y: floorY - 56 },
          { x: firstRight ? leftX + 120 : rightX - 120, y: Math.max(220, floorY - 250) },
          { x: Math.max(220, Math.min(roomW - 220, px)), y: floorY - 34 },
        ];
        boss.tacticalHint = '3연쇄 포식 돌진 — 예고된 3구간을 피하고 3타 착지 빈틈을 노려라!';
      } else if (boss.activePattern === 'tidal_surge') {
        boss.plannedWaveDirs = [-1, 1];
        boss.tacticalHint = '양방향 거대 해일 — 2단 점프·배시(F)로 넘고 상단 황금탄을 반사하라!';
      } else if (boss.activePattern === 'meteor_rain') {
        const count = boss.phase >= 2 ? 7 : 5;
        const vy0 = 330 + boss.phase * 28;
        const vx0 = -125;
        const g = 110;
        for (let i = 0; i < count; i++) {
          const landX = Math.round(200 + ((roomW - 400) * i) / Math.max(1, count - 1));
          const startY = Math.max(48, 118 - i * 16);
          const fallDist = Math.max(120, floorY - startY);
          const tFlight = (-vy0 + Math.sqrt(vy0 * vy0 + 2 * g * fallDist)) / g;
          const startX = Math.max(120, Math.min(roomW - 120, landX - vx0 * tFlight));
          const isGold = i === 1 || i === count - 2;
          boss.plannedMeteors.push({ startX, startY, vx: vx0, vy: vy0, landX, parryable: isGold });
        }
        boss.tacticalHint = '유성 폭격 — 빛나는 황금 유성을 패링(J) · 배시(F)로 되돌려 보내라!';
      } else if (boss.activePattern === 'orb_barrage' || boss.activePattern === 'scale_drop') {
        boss.tacticalHint = '황금 공명탄을 공격(J) · 배시(F)로 반사해 체간을 부숴라!';
      } else if (boss.activePattern === 'dive_slam') {
        boss.tacticalHint = '낙하 충격파를 점프·대시로 회피 후 반격!';
      } else if (boss.activePattern === 'shell_push') {
        boss.tacticalHint = '돌진 위로 뛰어 포고(↓+J) 또는 뒤잡기!';
      } else if (boss.activePattern === 'gill_inhale') {
        boss.tacticalHint = '흡입 소용돌이 — 바깥으로 대시하며 거리를 벌려라!';
      } else if (boss.activePattern === 'pillar_storm') {
        boss.tacticalHint = '수직 연산 기둥 — 바닥 빛 표식 사이의 안전 통로로 피하라!';
      } else if (boss.activePattern === 'mirror_dash') {
        boss.tacticalHint = '거울 횡단 돌진 — 점프·대시로 넘고 2차 반전을 노려라!';
      } else if (boss.activePattern === 'husk_echo_copy') {
        boss.targetX = Math.max(180, Math.min(roomW - 180, px));
        boss.targetY = Math.max(220, Math.min(floorY - 40, py - 24));
        boss.tacticalHint = '과적합 잔영 복제 — 방금 서 있던 자리를 벗어나고 허물 붕괴 후 반격!';
      } else if (boss.activePattern === 'vortex_abyss') {
        boss.vortexPullX = roomW * 0.5;
        boss.tacticalHint = '심연 소용돌이 — 바깥으로 빠져나오며 솟구치는 황금 진주를 배시(F)!';
      } else if (boss.activePattern === 'decoy_swarm_split') {
        boss.tacticalHint = '잡음 군체 분신 — 황금 왕관이 빛나는 진짜 본체를 쳐 분신을 깨뜨려라!';
      } else if (boss.activePattern === 'magma_pulse_ring') {
        boss.tacticalHint = '용광로 열파 고리 — 열린 안전 틈새로 점프·대시해 통과하라!';
      } else if (boss.activePattern === 'prism_clone_cross') {
        boss.tacticalHint = '거울 분신 교차 급강하 — X자 궤적 중앙 밖으로 회피 후 황금탄 패링!';
      } else if (boss.activePattern === 'logic_grid_sieve') {
        boss.tacticalHint = '연산 격자 체 — 교차 레이저 사이의 어두운 안전 칸에 자리 잡아라!';
      } else if (boss.activePattern === 'future_shadow_echo') {
        boss.tacticalHint = '미래 잔영 예측 — 0.7초 앞선 잔영의 궤적을 읽고 본체의 뒤를 노려라!';
      } else {
        boss.tacticalHint = null;
      }
      onCue('telegraph', boss.x, boss.y);
    }
  } else if (boss.state === 'telegraph') {
    boss.facing = dx >= 0 ? 1 : -1;
    // Dramatic anticipation pull-back!
    if (boss.activePattern === 'dive_slam' || boss.activePattern === 'tidal_surge') {
      const wantX = boss.activePattern === 'tidal_surge' ? roomW * 0.5 : boss.targetX;
      boss.x += (wantX - boss.x) * Math.min(1, dt * 6);
      boss.y += (Math.max(170, boss.homeY - 200) - boss.y) * Math.min(1, dt * 7);
      if (boss.activePattern === 'dive_slam' && boss.stateT > 0.22) {
        boss.targetX = Math.max(160, Math.min(roomW - 160, px));
      }
    } else if (boss.activePattern === 'sweep_laser' || boss.activePattern === 'meteor_rain') {
      boss.x += (roomW * 0.5 - boss.x) * Math.min(1, dt * 5.5);
      boss.y += (Math.max(190, boss.homeY - 130) - boss.y) * Math.min(1, dt * 5.5);
    } else if (boss.activePattern === 'shell_push' || boss.activePattern === 'mirror_dash' || boss.activePattern === 'triple_rush') {
      boss.vx = -boss.facing * 95;
      boss.x = Math.max(130, Math.min(roomW - 130, boss.x + boss.vx * dt));
      boss.y += (floorY - 56 - boss.y) * Math.min(1, dt * 6);
    } else {
      boss.vx *= 0.82;
      boss.vy *= 0.82;
    }

    if (boss.stateT <= 0) {
      boss.state = 'attack';
      if (boss.activePattern === 'sweep_laser') {
        boss.stateDur = 1.45 * tempo;
        boss.stateT = boss.stateDur;
        boss.laserActive = true;
        boss.laserAngle = boss.laserStartAngle;
        onCue('laser', boss.x, boss.y);
      } else if (boss.activePattern === 'triple_rush') {
        boss.stateDur = 5.5;
        boss.stateT = 5.5;
        boss.subBeat = 0;
        boss.rushPauseT = 0;
        const wp = boss.rushWaypoints[0];
        if (wp) {
          const ang = Math.atan2(wp.y - boss.y, wp.x - boss.x);
          const spd = 980 + boss.phase * 70;
          boss.vx = Math.cos(ang) * spd;
          boss.vy = Math.sin(ang) * spd;
          boss.facing = boss.vx >= 0 ? 1 : -1;
        }
        onCue('rush_beat', boss.x, boss.y);
      } else if (boss.activePattern === 'tidal_surge') {
        boss.stateDur = 0.42;
        boss.stateT = 0.42;
        boss.vx = 0;
        boss.vy = 1040;
      } else if (boss.activePattern === 'meteor_rain') {
        boss.stateDur = 1.25 * tempo;
        boss.stateT = boss.stateDur;
        for (const pm of boss.plannedMeteors) {
          bolts.push({
            x: pm.startX,
            y: pm.startY,
            vx: pm.vx,
            vy: pm.vy,
            radius: pm.parryable ? 16 : 12,
            damage: 16 + boss.phase * 2,
            color: pm.parryable ? 0xffe670 : boss.accent,
            life: 3.6,
            maxLife: 3.6,
            reflected: false,
            parryable: pm.parryable,
            gravity: 110,
          });
        }
        boss.plannedMeteors = [];
        onCue('pillar', boss.x, boss.y);
      } else if (boss.activePattern === 'shell_push') {
        boss.stateDur = 0.56 * tempo;
        boss.stateT = boss.stateDur;
        boss.vx = boss.facing * (740 + boss.phase * 65);
        boss.vy = 0;
      } else if (boss.activePattern === 'dive_slam') {
        boss.stateDur = 0.44;
        boss.stateT = 0.44;
        boss.vx = 0;
        boss.vy = 980;
      } else if (boss.activePattern === 'scale_drop') {
        boss.stateDur = 0.82;
        boss.stateT = 0.82;
        // Parabolic gravity scales + 1 bright PARRYABLE golden orb right toward player!
        for (let i = -2; i <= 2; i++) {
          if (i === 0) continue;
          bolts.push({
            x: boss.x + i * 32,
            y: boss.y - 36,
            vx: i * 115,
            vy: -360 - Math.abs(i) * 30,
            radius: 11,
            damage: 13 + boss.phase * 2,
            color: boss.accent,
            life: 2.6,
            maxLife: 2.6,
            reflected: false,
            gravity: 660,
          });
        }
        // Center golden parryable orb!
        const ang = Math.atan2(dy, dx);
        bolts.push({
          x: boss.x,
          y: boss.y - 10,
          vx: Math.cos(ang) * 285,
          vy: Math.sin(ang) * 285,
          radius: 14,
          damage: 15,
          color: 0xffe670,
          life: 3.4,
          maxLife: 3.4,
          reflected: false,
          parryable: true,
        });
      } else if (boss.activePattern === 'gill_inhale') {
        boss.stateDur = 0.92;
        boss.stateT = 0.92;
        onCue('inhale', boss.x, boss.y);
      } else if (boss.activePattern === 'orb_barrage') {
        boss.stateDur = 0.78;
        boss.stateT = 0.78;
        const ang = Math.atan2(dy, dx);
        const spreads = boss.phase >= 2 ? [-0.46, -0.23, 0, 0.23, 0.46] : [-0.32, 0, 0.32];
        for (const off of spreads) {
          const isGold = Math.abs(off) < 0.05;
          bolts.push({
            x: boss.x + boss.facing * 24,
            y: boss.y,
            vx: Math.cos(ang + off) * (isGold ? 295 : 340),
            vy: Math.sin(ang + off) * (isGold ? 295 : 340),
            radius: isGold ? 14 : 10,
            damage: 14 + boss.phase,
            color: isGold ? 0xffe670 : boss.color,
            life: 3.2,
            maxLife: 3.2,
            reflected: false,
            parryable: isGold,
          });
        }
      } else if (boss.activePattern === 'pillar_storm') {
        boss.stateDur = 1.1;
        boss.stateT = 1.1;
        // 3~4 telegraphed vertical pillars spaced with generous safe lanes!
        const count = boss.phase >= 2 ? 4 : 3;
        const step = (roomW - 320) / count;
        const jitter = (Math.random() - 0.5) * 70;
        for (let i = 0; i < count; i++) {
          const lx = Math.max(150, Math.min(roomW - 150, 180 + i * step + step * 0.5 + jitter));
          bolts.push({
            x: lx,
            y: floorY - 120,
            vx: 0,
            vy: 0,
            radius: 26,
            damage: 16 + boss.phase * 2,
            color: boss.accent,
            life: 1.15,
            maxLife: 1.15,
            reflected: false,
            pillarDelayT: 0.58 + i * 0.1,
            pillarActiveT: 0.34,
            pillarWidth: 52,
          });
        }
        onCue('pillar', boss.x, boss.y);
      } else if (boss.activePattern === 'mirror_dash') {
        boss.stateDur = 0.82 * tempo;
        boss.stateT = boss.stateDur;
        boss.subBeat = 0;
        boss.vx = boss.facing * 860;
        boss.vy = 0;
      } else if (boss.activePattern === 'husk_echo_copy') {
        // Act 1 Signature: Drops a glowing past-self husk clone onto player's recent spot -> slams + spawns golden orb!
        boss.stateDur = 1.05 * tempo;
        boss.stateT = boss.stateDur;
        boss.decoys.push({
          x: boss.targetX,
          y: Math.max(160, boss.targetY - 220),
          vx: 0,
          vy: 740,
          targetX: boss.targetX,
          targetY: floorY - 30,
          alpha: 0.82,
          life: 1.05,
          maxLife: 1.05,
          kind: 'husk_clone',
          harmful: true,
        });
        const pAng = Math.atan2(dy, dx);
        bolts.push({
          x: boss.x,
          y: boss.y - 20,
          vx: Math.cos(pAng) * 260,
          vy: Math.sin(pAng) * 260,
          radius: 15,
          damage: 14,
          color: 0xffe670,
          life: 3.2,
          maxLife: 3.2,
          reflected: false,
          parryable: true,
        });
        onCue('slam', boss.targetX, floorY);
      } else if (boss.activePattern === 'vortex_abyss') {
        // Act 2 Signature: Central abyssal whirlpool pull + twin outer water geysers + rising golden pearl!
        boss.stateDur = 1.35 * tempo;
        boss.stateT = boss.stateDur;
        boss.vortexPullX = roomW * 0.5;
        onCue('inhale', roomW * 0.5, floorY - 40);
        for (const gx of [roomW * 0.28, roomW * 0.72]) {
          bolts.push({
            x: gx,
            y: floorY - 120,
            vx: 0,
            vy: 0,
            radius: 26,
            damage: 15 + boss.phase * 2,
            color: 0x52e0d8,
            life: 1.25,
            maxLife: 1.25,
            reflected: false,
            pillarDelayT: 0.52,
            pillarActiveT: 0.42,
            pillarWidth: 56,
          });
        }
        bolts.push({
          x: roomW * 0.5,
          y: floorY - 110,
          vx: (px >= roomW * 0.5 ? 1 : -1) * 180,
          vy: -210,
          radius: 16,
          damage: 14,
          color: 0xffe670,
          life: 3.4,
          maxLife: 3.4,
          reflected: false,
          parryable: true,
          gravity: 160,
        });
      } else if (boss.activePattern === 'decoy_swarm_split') {
        // Act 3 Signature: Splits into 2 phantom decoys + real boss (teleports to one of 3 perches with golden crown!)
        boss.stateDur = 2.1 * tempo;
        boss.stateT = boss.stateDur;
        const slots = [
          { x: roomW * 0.24, y: floorY - 220 },
          { x: roomW * 0.5, y: floorY - 290 },
          { x: roomW * 0.76, y: floorY - 220 },
        ];
        const realIdx = boss.patternIndex % 3;
        boss.x = slots[realIdx].x;
        boss.y = slots[realIdx].y;
        boss.decoys = [];
        slots.forEach((sl, idx) => {
          if (idx === realIdx) return;
          boss.decoys.push({
            x: sl.x,
            y: sl.y,
            vx: 0,
            vy: 0,
            targetX: sl.x,
            targetY: sl.y,
            alpha: 0.62,
            life: 2.1,
            maxLife: 2.1,
            kind: 'noise_decoy',
            harmful: false,
          });
        });
        const ang = Math.atan2(py - 24 - boss.y, px - boss.x);
        bolts.push({
          x: boss.x,
          y: boss.y,
          vx: Math.cos(ang) * 280,
          vy: Math.sin(ang) * 280,
          radius: 15,
          damage: 15,
          color: 0xffe670,
          life: 3.2,
          maxLife: 3.2,
          reflected: false,
          parryable: true,
        });
        onCue('pillar', boss.x, boss.y);
      } else if (boss.activePattern === 'magma_pulse_ring') {
        // Act 4 Signature: Expanding concentric molten ring with a crisp readable safe-gap cutout!
        boss.stateDur = 1.55 * tempo;
        boss.stateT = boss.stateDur;
        const safeAngle = Math.atan2(py - 40 - boss.y, px - boss.x) + (boss.phase >= 2 ? 0.32 : 0.08);
        boss.ringWave = {
          x: boss.x,
          y: boss.y,
          r: boss.radius + 14,
          maxR: Math.max(roomW, roomH) * 0.75,
          speed: 370 + boss.phase * 40,
          gapAngle: safeAngle,
          gapWidth: boss.phase >= 2 ? 0.85 : 1.05,
          color: 0xff8c42,
          active: true,
        };
        onCue('slam', boss.x, boss.y);
      } else if (boss.activePattern === 'prism_clone_cross') {
        // Act 5 Signature: Mirrored prism twin on opposite flank -> synchronized X-cross dive + golden orb!
        boss.stateDur = 1.0 * tempo;
        boss.stateT = boss.stateDur;
        const mirrorX = roomW - boss.x;
        const angReal = Math.atan2(floorY - 40 - boss.y, Math.max(180, Math.min(roomW - 180, px)) - boss.x);
        const angMir = Math.atan2(floorY - 40 - boss.y, (roomW - Math.max(180, Math.min(roomW - 180, px))) - mirrorX);
        boss.vx = Math.cos(angReal) * 820;
        boss.vy = Math.sin(angReal) * 760;
        boss.decoys.push({
          x: mirrorX,
          y: boss.y,
          vx: Math.cos(angMir) * 820,
          vy: Math.sin(angMir) * 760,
          targetX: roomW - px,
          targetY: floorY - 40,
          alpha: 0.76,
          life: 0.95,
          maxLife: 0.95,
          kind: 'prism_twin',
          harmful: true,
        });
        bolts.push({
          x: roomW * 0.5,
          y: boss.y + 40,
          vx: (px >= roomW * 0.5 ? 1 : -1) * 240,
          vy: 140,
          radius: 15,
          damage: 15,
          color: 0xffe670,
          life: 3.1,
          maxLife: 3.1,
          reflected: false,
          parryable: true,
        });
        onCue('rush_beat', boss.x, boss.y);
      } else if (boss.activePattern === 'logic_grid_sieve') {
        // Act 6 Signature: Alternating horizontal + vertical laser sieve grid with generous safe cells!
        boss.stateDur = 1.45 * tempo;
        boss.stateT = boss.stateDur;
        boss.gridLines = [];
        const vCols = boss.phase >= 2 ? 4 : 3;
        for (let i = 0; i < vCols; i++) {
          boss.gridLines.push({
            horizontal: false,
            pos: 220 + ((roomW - 440) * (i + 0.5)) / vCols,
            delayT: 0.65,
            activeT: 0.36,
            color: 0x9cd6ff,
          });
        }
        boss.gridLines.push({
          horizontal: true,
          pos: floorY - 125,
          delayT: 0.85,
          activeT: 0.34,
          color: 0xffe48a,
        });
        onCue('pillar', boss.x, boss.y);
      } else if (boss.activePattern === 'future_shadow_echo') {
        // Act 7 Signature: Projects 2 glowing future-trajectory echoes 0.65s ahead of itself, then dashes through them!
        boss.stateDur = 1.35 * tempo;
        boss.stateT = boss.stateDur;
        boss.subBeat = 0;
        const p1 = { x: Math.max(200, Math.min(roomW - 200, px)), y: floorY - 64 };
        const p2 = { x: roomW - p1.x, y: Math.max(240, floorY - 240) };
        boss.rushWaypoints = [p1, p2];
        boss.decoys.push(
          { x: p1.x, y: p1.y, vx: 0, vy: 0, targetX: p1.x, targetY: p1.y, alpha: 0.65, life: 1.2, maxLife: 1.2, kind: 'future_echo', harmful: false },
          { x: p2.x, y: p2.y, vx: 0, vy: 0, targetX: p2.x, targetY: p2.y, alpha: 0.45, life: 1.35, maxLife: 1.35, kind: 'future_echo', harmful: false }
        );
        const ang = Math.atan2(p1.y - boss.y, p1.x - boss.x);
        boss.vx = Math.cos(ang) * 940;
        boss.vy = Math.sin(ang) * 940;
        onCue('rush_beat', boss.x, boss.y);
      }
    }
  } else if (boss.state === 'attack') {
    if (boss.activePattern === 'sweep_laser') {
      const prog = 1 - Math.max(0, boss.stateT / Math.max(0.1, boss.stateDur));
      // Smooth ease-in-out sweep across the arena!
      const eased = prog < 0.5 ? 2 * prog * prog : 1 - Math.pow(-2 * prog + 2, 2) / 2;
      boss.laserAngle = boss.laserStartAngle + (boss.laserEndAngle - boss.laserStartAngle) * eased;
      boss.facing = Math.cos(boss.laserAngle) >= 0 ? 1 : -1;
      if (boss.stateT <= 0) {
        boss.laserActive = false;
        enterBossRecover(boss, 1.05 * tempo, onCue);
      }
    } else if (boss.activePattern === 'triple_rush') {
      if (boss.rushPauseT > 0) {
        boss.rushPauseT = Math.max(0, boss.rushPauseT - dt);
        const nextWp = boss.rushWaypoints[boss.subBeat];
        if (nextWp) {
          boss.facing = nextWp.x >= boss.x ? 1 : -1;
          if (boss.rushPauseT === 0) {
            const ang = Math.atan2(nextWp.y - boss.y, nextWp.x - boss.x);
            const spd = 1060 + boss.phase * 75;
            boss.vx = Math.cos(ang) * spd;
            boss.vy = Math.sin(ang) * spd;
            boss.facing = boss.vx >= 0 ? 1 : -1;
            onCue('rush_beat', boss.x, boss.y);
          }
        }
      } else {
        const curWp = boss.rushWaypoints[boss.subBeat];
        if (curWp) {
          const stepDist = Math.hypot(boss.vx * dt, boss.vy * dt);
          const remDist = Math.hypot(curWp.x - boss.x, curWp.y - boss.y);
          if (remDist <= Math.max(48, stepDist * 1.1)) {
            boss.x = curWp.x;
            boss.y = curWp.y;
            boss.subBeat++;
            if (boss.subBeat < boss.rushWaypoints.length) {
              boss.vx = 0;
              boss.vy = 0;
              boss.rushPauseT = 0.14;
              if (boss.subBeat === 2) {
                const pAng = Math.atan2(dy, dx);
                bolts.push({
                  x: boss.x,
                  y: boss.y,
                  vx: Math.cos(pAng) * 265,
                  vy: Math.sin(pAng) * 265,
                  radius: 15,
                  damage: 15,
                  color: 0xffe670,
                  life: 3.2,
                  maxLife: 3.2,
                  reflected: false,
                  parryable: true,
                });
              }
            } else {
              onCue('slam', boss.x, floorY);
              for (const d of [-1, 1]) {
                bolts.push({
                  x: boss.x + d * 34,
                  y: floorY - 8,
                  vx: d * 380,
                  vy: 0,
                  radius: 16,
                  damage: 14 + boss.phase,
                  color: boss.accent,
                  life: 1.7,
                  maxLife: 1.7,
                  reflected: false,
                  groundWave: true,
                });
              }
              boss.rushWaypoints = [];
              enterBossRecover(boss, 1.2 * tempo, onCue);
            }
          } else {
            boss.x = Math.max(120, Math.min(roomW - 120, boss.x + boss.vx * dt));
            boss.y = Math.max(150, Math.min(floorY - 30, boss.y + boss.vy * dt));
          }
        } else if (boss.stateT <= 0) {
          boss.rushWaypoints = [];
          enterBossRecover(boss, 1.05 * tempo, onCue);
        }
      }
      if (boss.state === 'attack' && boss.stateT <= 0) {
        boss.rushWaypoints = [];
        enterBossRecover(boss, 1.05 * tempo, onCue);
      }
    } else if (boss.activePattern === 'tidal_surge') {
      boss.y += boss.vy * dt;
      if (boss.y >= floorY - 32 || boss.stateT <= 0) {
        boss.y = floorY - 32;
        boss.vy = 0;
        onCue('slam', boss.x, floorY);
        const dirs = boss.plannedWaveDirs.length > 0 ? boss.plannedWaveDirs : ([-1, 1] as (-1 | 1)[]);
        for (const d of dirs) {
          bolts.push({
            x: boss.x + d * 42,
            y: floorY - 46,
            vx: d * (340 + boss.phase * 35),
            vy: 0,
            radius: 36,
            damage: 16 + boss.phase * 2,
            color: boss.color,
            life: 2.3,
            maxLife: 2.3,
            reflected: false,
            groundWave: true,
            tallWave: true,
          });
        }
        boss.plannedWaveDirs = [];
        // Floating Bashable Golden Core right above the surge!
        const ang = Math.atan2(dy - 40, dx);
        bolts.push({
          x: boss.x,
          y: boss.y - 80,
          vx: Math.cos(ang) * 240,
          vy: Math.sin(ang) * 240 - 40,
          radius: 16,
          damage: 14,
          color: 0xffe670,
          life: 3.4,
          maxLife: 3.4,
          reflected: false,
          parryable: true,
        });
        enterBossRecover(boss, 1.12 * tempo, onCue);
      }
    } else if (boss.activePattern === 'shell_push') {
      boss.x += boss.vx * dt;
      const hitWall = boss.x <= 125 || boss.x >= roomW - 125;
      boss.x = Math.max(125, Math.min(roomW - 125, boss.x));
      if (hitWall || boss.stateT <= 0) {
        onCue('slam', boss.x, floorY);
        // Spawn a single jumpable ground wave on impact!
        bolts.push({
          x: boss.x,
          y: floorY - 8,
          vx: -boss.facing * 360,
          vy: 0,
          radius: 15,
          damage: 14,
          color: boss.accent,
          life: 1.7,
          maxLife: 1.7,
          reflected: false,
          groundWave: true,
        });
        enterBossRecover(boss, 0.92 * tempo, onCue);
      }
    } else if (boss.activePattern === 'dive_slam') {
      boss.y += boss.vy * dt;
      if (boss.y >= floorY - 32 || boss.stateT <= 0) {
        boss.y = floorY - 32;
        boss.vy = 0;
        onCue('slam', boss.x, floorY);
        // Twin low ground shockwaves racing outward — jump over them & dive onto the boss!
        for (const d of [-1, 1]) {
          bolts.push({
            x: boss.x + d * 36,
            y: floorY - 8,
            vx: d * (370 + boss.phase * 35),
            vy: 0,
            radius: 16,
            damage: 15 + boss.phase,
            color: boss.accent,
            life: 1.9,
            maxLife: 1.9,
            reflected: false,
            groundWave: true,
          });
        }
        enterBossRecover(boss, 1.05 * tempo, onCue);
      }
    } else if (boss.activePattern === 'gill_inhale') {
      if (boss.stateT <= 0) {
        onCue('slam', boss.x, boss.y);
        // Outward breath + twin low shockwaves + 1 parryable golden core!
        const ang = Math.atan2(dy, dx);
        bolts.push({
          x: boss.x,
          y: boss.y,
          vx: Math.cos(ang) * 300,
          vy: Math.sin(ang) * 300,
          radius: 14,
          damage: 15,
          color: 0xffe670,
          life: 3.0,
          maxLife: 3.0,
          reflected: false,
          parryable: true,
        });
        for (const d of [-1, 1]) {
          bolts.push({
            x: boss.x + d * 28,
            y: floorY - 8,
            vx: d * 330,
            vy: 0,
            radius: 14,
            damage: 13,
            color: boss.color,
            life: 1.7,
            maxLife: 1.7,
            reflected: false,
            groundWave: true,
          });
        }
        enterBossRecover(boss, 0.96 * tempo, onCue);
      }
    } else if (boss.activePattern === 'mirror_dash') {
      boss.x += boss.vx * dt;
      boss.x = Math.max(125, Math.min(roomW - 125, boss.x));
      if (boss.subBeat === 0 && boss.stateT < boss.stateDur * 0.48) {
        // Second return dash crossing back with a golden parryable orb!
        boss.subBeat = 1;
        boss.facing = px >= boss.x ? 1 : -1;
        boss.vx = boss.facing * 880;
        const ang = Math.atan2(dy, dx);
        bolts.push({
          x: boss.x,
          y: boss.y,
          vx: Math.cos(ang) * 290,
          vy: Math.sin(ang) * 290,
          radius: 14,
          damage: 14,
          color: 0xffe670,
          life: 2.8,
          maxLife: 2.8,
          reflected: false,
          parryable: true,
        });
      }
      if (boss.stateT <= 0) {
        enterBossRecover(boss, 0.95 * tempo, onCue);
      }
    } else if (boss.activePattern === 'prism_clone_cross') {
      boss.x = Math.max(120, Math.min(roomW - 120, boss.x + boss.vx * dt));
      boss.y = Math.max(150, Math.min(floorY - 32, boss.y + boss.vy * dt));
      if (boss.y >= floorY - 34 || boss.stateT <= 0) {
        boss.vx *= 0.3;
        boss.vy = 0;
        onCue('slam', boss.x, floorY);
        enterBossRecover(boss, 1.0 * tempo, onCue);
      }
    } else if (boss.activePattern === 'future_shadow_echo') {
      const wp = boss.rushWaypoints[boss.subBeat];
      if (wp) {
        boss.x = Math.max(120, Math.min(roomW - 120, boss.x + boss.vx * dt));
        boss.y = Math.max(150, Math.min(floorY - 32, boss.y + boss.vy * dt));
        if (Math.hypot(wp.x - boss.x, wp.y - boss.y) < 62) {
          boss.subBeat++;
          onCue('slam', boss.x, boss.y);
          const next = boss.rushWaypoints[boss.subBeat];
          if (next) {
            const ang = Math.atan2(next.y - boss.y, next.x - boss.x);
            boss.vx = Math.cos(ang) * 980;
            boss.vy = Math.sin(ang) * 980;
            bolts.push({
              x: boss.x,
              y: boss.y,
              vx: Math.cos(Math.atan2(dy, dx)) * 270,
              vy: Math.sin(Math.atan2(dy, dx)) * 270,
              radius: 15,
              damage: 15,
              color: 0xffe670,
              life: 3.1,
              maxLife: 3.1,
              reflected: false,
              parryable: true,
            });
          } else {
            boss.rushWaypoints = [];
            enterBossRecover(boss, 1.05 * tempo, onCue);
          }
        }
      }
      if (boss.state === 'attack' && boss.stateT <= 0) {
        boss.rushWaypoints = [];
        enterBossRecover(boss, 1.0 * tempo, onCue);
      }
    } else if (boss.activePattern === 'husk_echo_copy') {
      // Check when falling husk clone hits ground -> emit radial shockwave!
      for (const dc of boss.decoys) {
        if (dc.kind === 'husk_clone' && dc.y >= floorY - 30) {
          dc.y = floorY - 30;
          dc.vy = 0;
          if (dc.harmful) {
            dc.harmful = false;
            onCue('slam', dc.x, floorY);
            for (const d of [-1, 1]) {
              bolts.push({
                x: dc.x + d * 28,
                y: floorY - 8,
                vx: d * 340,
                vy: 0,
                radius: 15,
                damage: 14,
                color: boss.accent,
                life: 1.5,
                maxLife: 1.5,
                reflected: false,
                groundWave: true,
              });
            }
          }
        }
      }
      if (boss.stateT <= 0) {
        enterBossRecover(boss, 0.92 * tempo, onCue);
      }
    } else {
      boss.x += Math.sin(performance.now() * 0.005) * 44 * dt;
      if (boss.stateT <= 0) {
        boss.vortexPullX = null;
        enterBossRecover(boss, 0.86 * tempo, onCue);
      }
    }
  } else if (boss.state === 'recover') {
    boss.vx *= 0.84;
    boss.vy *= 0.84;
    // Drop slightly lower into crisp melee/jump punish reach during Exposed Recovery so dodging ALWAYS pays off!
    const punishY = Math.min(floorY - 68, boss.homeY + 26);
    boss.y += (punishY - boss.y) * Math.min(1, dt * 4.5);
    if (boss.stateT <= 0) {
      boss.state = 'idle';
      boss.stateDur = 0.65 * tempo;
      boss.stateT = boss.stateDur;
    }
  }
}

function enterBossRecover(
  boss: ActiveBossV2,
  dur: number,
  onCue: (kind: 'telegraph' | 'slam' | 'inhale' | 'phase_roar' | 'pillar' | 'recover' | 'laser' | 'rush_beat', x: number, y: number) => void
): void {
  const punishDur = Math.max(1.12, Math.min(1.65, dur * 1.28));
  boss.state = 'recover';
  boss.stateDur = punishDur;
  boss.stateT = punishDur;
  boss.laserActive = false;
  boss.rushWaypoints = [];
  boss.plannedMeteors = [];
  boss.plannedWaveDirs = [];
  boss.vortexPullX = null;
  boss.tacticalHint = '빈틈 노출! 지금 공격하면 1.65× 강타 + 체간 급증!';
  boss.vx *= 0.25;
  boss.vy = 0;
  onCue('recover', boss.x, boss.y);
}

export function classifyPlayerAttackLane(px: number, py: number, bossX: number, bossY: number, isAir: boolean): AttackLane {
  const d = Math.hypot(px - bossX, py - bossY);
  if (d > 240) return 'ranged_far';
  if (isAir && py < bossY - 24) return 'air_dive';
  return 'ground_close';
}

export function getBossColorForLineage(lin: StyleLineage | null): number {
  if (lin === 'gp') return 0x7ce8ff;
  if (lin === 'gem') return 0xff82c8;
  if (lin === 'claude') return 0xff9c4d;
  return 0xe6fbff;
}
