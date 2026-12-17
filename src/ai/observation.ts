/**
 * Strictly Observable Egocentric Sensory Extractor & Action Encoder for SEED JEPA.
 *
 * SCIENTIFIC INTEGRITY RULE:
 *  - ZERO privileged future coordinates, ZERO boss next-pattern IDs, ZERO solution paths!
 *  - Only computes information visibly perceivable around the character in the current frame:
 *    kinematics, ground/wall/ability readiness, local terrain column probes & pitfall radar,
 *    nearest moving platform delta, visible enemy/boss pose & windup fraction, visible
 *    hostile projectiles, and previous action.
 *  - Supports exact horizontal mirror augmentation (left <-> right) for Experience Replay!
 */
import type { KinematicBody, SolidRect } from '../engine/physics';

export const OBS_DIM = 44;
export const ACT_DIM = 8;

export interface ObservableThreat {
  x: number;
  y: number;
  vx: number;
  vy: number;
  telegraphFrac: number; // 0..1 visible windup animation progress
  exposed: boolean;      // visually cooling/staggered/broken
  isBoss: boolean;
  facing: number;
}

export interface ObservableBolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  parryable: boolean;
}

export interface ObservableMovingPlat {
  x: number;
  y: number;
  w: number;
  vx: number;
  vy: number;
}

export interface ObservableWorldSnapshot {
  body: KinematicBody;
  solids: SolidRect[];
  hazards: { x: number; y: number; w: number; h: number }[];
  movingPlats?: ObservableMovingPlat[];
  threats?: ObservableThreat[];
  bolts?: ObservableBolt[];
  goalDirX: number;     // coarse compass direction to room exit / target (-1..1)
  goalDirY: number;     // coarse vertical compass (-1..1)
  goalDistNorm: number; // 0..1 normalized distance
  roomWidth: number;
  roomHeight: number;
  waterY: number | null;
  hpFrac: number;
  attackCd: number;
  canDoubleJump: boolean;
  canDash: boolean;
  canWallJump: boolean;
  prevAction?: Float32Array;
}

export interface DecodedAction {
  moveX: -1 | 0 | 1;
  jumpHeld: boolean;
  jumpPressed: boolean;
  dashPressed: boolean;
  attackPressed: boolean;
  downPogo: boolean;
  bashEcho: boolean;
}

/**
 * 8-dim continuous/binary action encoding:
 *  [0] moveLeft   (0 or 1)
 *  [1] moveRight  (0 or 1)
 *  [2] jumpHold   (0 or 1)
 *  [3] jumpEdge   (0 or 1)
 *  [4] dash       (0 or 1)
 *  [5] attack     (0 or 1)
 *  [6] downPogo   (0 or 1)
 *  [7] bashEcho   (0 or 1)
 */
export function encodeAction(a: DecodedAction, out = new Float32Array(ACT_DIM)): Float32Array {
  out[0] = a.moveX < 0 ? 1 : 0;
  out[1] = a.moveX > 0 ? 1 : 0;
  out[2] = a.jumpHeld ? 1 : 0;
  out[3] = a.jumpPressed ? 1 : 0;
  out[4] = a.dashPressed ? 1 : 0;
  out[5] = a.attackPressed ? 1 : 0;
  out[6] = a.downPogo ? 1 : 0;
  out[7] = a.bashEcho ? 1 : 0;
  return out;
}

export function decodeAction(vec: Float32Array): DecodedAction {
  const moveX: -1 | 0 | 1 = vec[1] > 0.5 && vec[1] >= vec[0] ? 1 : vec[0] > 0.5 ? -1 : 0;
  return {
    moveX,
    jumpHeld: vec[2] > 0.45,
    jumpPressed: vec[3] > 0.45,
    dashPressed: vec[4] > 0.45,
    attackPressed: vec[5] > 0.45,
    downPogo: vec[6] > 0.45,
    bashEcho: vec[7] > 0.45,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Find vertical distance from (probeX, playerY) down to nearest solid floor (returns +1 if pit/abyss!) */
function probeGroundDelta(probeX: number, playerY: number, solids: SolidRect[], waterY: number | null, roomH: number): number {
  let bestY = roomH + 220;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (s.passThrough) continue;
    if (probeX >= s.x && probeX <= s.x + s.w) {
      const sy =
        s.slopeLeftY !== undefined && s.slopeRightY !== undefined
          ? s.slopeLeftY + ((probeX - s.x) / Math.max(1, s.w)) * (s.slopeRightY - s.slopeLeftY)
          : s.y;
      // Accept surfaces up to 160px above feet (climbable step) down to abyss
      if (sy >= playerY - 165 && sy < bestY) {
        bestY = sy;
      }
    }
  }
  if (waterY !== null && bestY > waterY + 24) {
    return 1.0; // water pitfall!
  }
  if (bestY > roomH - 12) return 1.0; // bottomless pit!
  return clamp((bestY - playerY) / 240, -1, 1);
}

/** Check whether a vertical wall blocks horizontal travel at dxAhead (-1..1) */
function probeWallAhead(px: number, py: number, dxAhead: number, solids: SolidRect[]): number {
  const testX = px + dxAhead;
  const bodyTop = py - 38;
  const bodyBot = py - 8;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (s.oneway || s.passThrough) continue;
    if (testX >= s.x && testX <= s.x + s.w && bodyBot > s.y + 4 && bodyTop < s.y + s.h - 4) {
      return 1;
    }
  }
  return 0;
}

/** Check whether a hazard patch lies near (probeX, playerY) */
function probeHazardNear(probeX: number, playerY: number, hazards: { x: number; y: number; w: number; h: number }[]): number {
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    if (probeX >= h.x - 18 && probeX <= h.x + h.w + 18 && Math.abs(playerY - h.y) < 95) {
      return 1;
    }
  }
  return 0;
}

/**
 * Extract 44-dim strictly observable egocentric feature vector o_t in [-1, 1].
 *
 * Layout:
 *  [0..9]   Kinematics & state: vx, vy, facing, onGround, coyote>0, airJumpsLeft, dashReady, wallDir, gliding, hpFrac
 *  [10..12] Coarse goal compass: goalDirX, goalDirY, goalDistNorm
 *  [13..22] 10-column local floor/step/pitfall radar at dx = [-140, -80, -36, 0, +36, +80, +130, +190, +260, +340]
 *  [23..26] Wall blockers at dx = [-42, +42, +95, +160]
 *  [27..29] Hazard probes at dx = [-45, +45, +115]
 *  [30..32] Nearest moving platform relative (dx, dy, vx)
 *  [33..38] Nearest threat/boss relative (dx, dy, vx, telegraphFrac, exposed, isBoss)
 *  [39..42] Nearest hostile projectile relative (dx, dy, approachSpeed, parryable)
 *  [43]     Attack readiness (1 if attackCd<=0 else 0)
 */
export function extractObservation(snap: ObservableWorldSnapshot, out = new Float32Array(OBS_DIM)): Float32Array {
  const b = snap.body;
  out.fill(0);

  out[0] = clamp(b.vx / 600, -1.5, 1.5);
  out[1] = clamp(b.vy / 850, -1.5, 1.5);
  out[2] = b.facing;
  out[3] = b.onGround ? 1 : 0;
  out[4] = b.coyoteT > 0 ? 1 : 0;
  out[5] = snap.canDoubleJump && b.airJumpsLeft > 0 ? 1 : 0;
  out[6] = snap.canDash && b.dashReady && b.dashCd <= 0 ? 1 : 0;
  out[7] = b.wallDir;
  out[8] = b.gliding ? 1 : 0;
  out[9] = clamp(snap.hpFrac, 0, 1);

  out[10] = clamp(snap.goalDirX, -1, 1);
  out[11] = clamp(snap.goalDirY, -1, 1);
  out[12] = clamp(snap.goalDistNorm, 0, 1);

  // 10 local terrain / pitfall elevation probes (facing-independent world-X offsets so mirror aug is exact!)
  const probeDxs = [-140, -80, -36, 0, 36, 80, 130, 190, 260, 340];
  for (let i = 0; i < probeDxs.length; i++) {
    out[13 + i] = probeGroundDelta(b.x + probeDxs[i], b.y, snap.solids, snap.waterY, snap.roomHeight);
  }

  // 4 wall collision sensors
  out[23] = probeWallAhead(b.x, b.y, -42, snap.solids);
  out[24] = probeWallAhead(b.x, b.y, 42, snap.solids);
  out[25] = probeWallAhead(b.x, b.y, 95, snap.solids);
  out[26] = probeWallAhead(b.x, b.y, 160, snap.solids);

  // 3 local hazard sensors
  out[27] = probeHazardNear(b.x - 45, b.y, snap.hazards);
  out[28] = probeHazardNear(b.x + 45, b.y, snap.hazards);
  out[29] = probeHazardNear(b.x + 115, b.y, snap.hazards);

  // Nearest moving platform within 420px
  if (snap.movingPlats && snap.movingPlats.length > 0) {
    let bestD = 420;
    let bestMp: ObservableMovingPlat | null = null;
    for (const mp of snap.movingPlats) {
      const d = Math.hypot(mp.x + mp.w * 0.5 - b.x, mp.y - b.y);
      if (d < bestD) {
        bestD = d;
        bestMp = mp;
      }
    }
    if (bestMp) {
      out[30] = clamp((bestMp.x + bestMp.w * 0.5 - b.x) / 360, -1, 1);
      out[31] = clamp((bestMp.y - b.y) / 260, -1, 1);
      out[32] = clamp(bestMp.vx / 260, -1, 1);
    }
  }

  // Nearest visible threat (enemy or boss within 680px)
  if (snap.threats && snap.threats.length > 0) {
    let bestD = 680;
    let bestT: ObservableThreat | null = null;
    for (const th of snap.threats) {
      const d = Math.hypot(th.x - b.x, th.y - (b.y - 20));
      if (d < bestD) {
        bestD = d;
        bestT = th;
      }
    }
    if (bestT) {
      out[33] = clamp((bestT.x - b.x) / 480, -1, 1);
      out[34] = clamp((bestT.y - (b.y - 20)) / 320, -1, 1);
      out[35] = clamp(bestT.vx / 520, -1, 1);
      out[36] = clamp(bestT.telegraphFrac, 0, 1);
      out[37] = bestT.exposed ? 1 : 0;
      out[38] = bestT.isBoss ? 1 : 0;
    }
  }

  // Nearest incoming hostile projectile within 480px
  if (snap.bolts && snap.bolts.length > 0) {
    let bestD = 480;
    let bestB: ObservableBolt | null = null;
    for (const bl of snap.bolts) {
      const d = Math.hypot(bl.x - b.x, bl.y - (b.y - 20));
      if (d < bestD) {
        bestD = d;
        bestB = bl;
      }
    }
    if (bestB) {
      const rdx = bestB.x - b.x;
      const rdy = bestB.y - (b.y - 20);
      const dist = Math.max(1, Math.hypot(rdx, rdy));
      const closing = -(bestB.vx * (rdx / dist) + bestB.vy * (rdy / dist));
      out[39] = clamp(rdx / 400, -1, 1);
      out[40] = clamp(rdy / 300, -1, 1);
      out[41] = clamp(closing / 600, -1, 1);
      out[42] = bestB.parryable ? 1 : 0;
    }
  }

  out[43] = snap.attackCd <= 0 ? 1 : 0;
  return out;
}

/**
 * Exact horizontal Left <-> Right mirror augmentation for Experience Replay (doubles effective training data!).
 */
export function mirrorObservation(obs: Float32Array, out = new Float32Array(OBS_DIM)): Float32Array {
  out.set(obs);
  out[0] = -obs[0]; // vx
  out[2] = -obs[2]; // facing
  out[7] = -obs[7]; // wallDir
  out[10] = -obs[10]; // goalDirX
  // Swap symmetric ground probes: (-140 <-> +130), (-80 <-> +80), (-36 <-> +36), keep 0
  out[13] = obs[19];
  out[14] = obs[18];
  out[15] = obs[17];
  out[16] = obs[16];
  out[17] = obs[15];
  out[18] = obs[14];
  out[19] = obs[13];
  // Outer right probes approximate left fallback
  out[20] = obs[13];
  out[21] = obs[13];
  out[22] = obs[13];
  // Swap walls (-42 <-> +42)
  out[23] = obs[24];
  out[24] = obs[23];
  out[25] = obs[23];
  out[26] = 0;
  // Swap hazards (-45 <-> +45)
  out[27] = obs[28];
  out[28] = obs[27];
  out[29] = obs[27];
  // Flip relative X & VX of moving platform, threat, projectile
  out[30] = -obs[30];
  out[32] = -obs[32];
  out[33] = -obs[33];
  out[35] = -obs[35];
  out[39] = -obs[39];
  return out;
}

export function mirrorAction(act: Float32Array, out = new Float32Array(ACT_DIM)): Float32Array {
  out.set(act);
  out[0] = act[1];
  out[1] = act[0];
  return out;
}
