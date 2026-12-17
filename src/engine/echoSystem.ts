/**
 * Signature Mechanic: "되울림 (Echo / Reverberation)"
 * "내가 가르친 움직임을 세계가 되풀이한다."
 *
 * 1. Imprint (새기기): Records the player's last intentional action (jump / dash / slam / pulse_release)
 *    with height/direction/magnitude. Never overwritten by hurt knockback or auto follow-ups.
 *    Supports Prototype A (single latest action) and Prototype B (hold F to step back 1 previous action).
 * 2. Tether (잇기): Soft-locks onto the best medium (bud / husk / scar / mirror / relay) within range
 *    using movement direction + proximity + line-of-sight with hysteresis so target never jitters.
 *    100% playable without a mouse.
 * 3. Replay (되울리기): At the selected medium, the submerged reflection replays the imprinted action once:
 *    - jump -> rising luminous whale-back/fin springboard (early mandatory buds guarantee minimum helpful lift)
 *    - dash -> brief horizontal water-stream accelerator
 *    - slam -> downward shattering rebound shockwave (breaks shell ceilings & bounces player up)
 *    - pulse_release -> distant resonance wave opening flowers/gates/overlapping enemy husks
 * 4. Interlock (맞물리기): Riding a rising back or striking the apex of a wave restores 1 dash charge.
 *    Prevents infinite farming on the same medium (must land or touch another medium to re-arm).
 */

export type ImprintKind = 'jump' | 'dash' | 'slam' | 'pulse_release';

export interface MotionImprint {
  kind: ImprintKind;
  dirX: number;
  dirY: number;
  /** Normalized strength 0.45..1.0 (e.g., short hop vs full jump height) */
  strength: number;
  recordedAt: number;
}

export type EchoMediumKind = 'bud' | 'husk' | 'scar' | 'mirror' | 'relay';

export interface EchoMedium {
  id: string;
  kind: EchoMediumKind;
  x: number;
  y: number;
  /** Optional minimum lift guarantee on tutorial/early mandatory mediums */
  earlyAssist?: boolean;
  /** Optional bell pitch index (0..3) for Act 1 Ear Room 3-bell harmony */
  bellPitch?: number;
  /** Optional mirror angle for Act 5 reflection generalization */
  reflectAngle?: number;
  /** Active cooldown before same medium can replay again */
  cooldown: number;
  /** Whether this medium already granted a dash recharge since last ground touch */
  dashRechargedSinceGround: boolean;
  /** Visual glow pulse 0..1 */
  pulse: number;
}

export interface ActiveEchoReplay {
  id: string;
  mediumId: string;
  kind: ImprintKind;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  strength: number;
  life: number;
  maxLife: number;
  /** For rising jump platform */
  liftHeight: number;
  currentOffsetY: number;
  /** For dash stream */
  streamLen: number;
  /** For pulse/slam wave radius */
  waveRadius: number;
  maxWaveRadius: number;
  interlocked: boolean;
  isSecondHead?: boolean;
}

export interface EchoState {
  mode: 'A' | 'B';
  unlockedKinds: ImprintKind[];
  multiHeadUnlocked: boolean; // Act 3: 2 mediums simultaneously!
  parallelRelayUnlocked: boolean; // Act 4: chain to next relay!
  generalizeMirrorUnlocked: boolean; // Act 5: mirror reflection!
  reasoningCrossUnlocked: boolean; // Act 6: pre-place intersection!
  selfModelUnlocked: boolean; // Act 7: grown self mirrors young self!
  history: MotionImprint[]; // [latest, previous]
  selectedIndex: 0 | 1; // 0 = latest (Proto A & default B), 1 = previous (Proto B long hold)
  tetheredId: string | null;
  secondaryTetherId: string | null;
  aiming: boolean;
  aimHoldT: number;
  aimDirX: number;
  aimDirY: number;
  replays: ActiveEchoReplay[];
  usedDashResetIds: Set<string>;
}

export function createEchoState(mode: 'A' | 'B' = 'A'): EchoState {
  return {
    mode,
    unlockedKinds: ['jump'],
    multiHeadUnlocked: false,
    parallelRelayUnlocked: false,
    generalizeMirrorUnlocked: false,
    reasoningCrossUnlocked: false,
    selfModelUnlocked: false,
    history: [],
    selectedIndex: 0,
    tetheredId: null,
    secondaryTetherId: null,
    aiming: false,
    aimHoldT: 0,
    aimDirX: 0.55,
    aimDirY: -0.84,
    replays: [],
    usedDashResetIds: new Set(),
  };
}

export function recordImprint(
  echo: EchoState,
  kind: ImprintKind,
  dirX: number,
  dirY: number,
  strength: number,
  elapsed: number
): void {
  if (!echo.unlockedKinds.includes(kind)) return;
  const clamped = Math.max(0.45, Math.min(1.0, strength));
  const entry: MotionImprint = { kind, dirX, dirY, strength: clamped, recordedAt: elapsed };
  echo.history.unshift(entry);
  if (echo.history.length > 2) echo.history.length = 2;
  echo.selectedIndex = 0;
}

export function getActiveImprint(echo: EchoState): MotionImprint | null {
  if (echo.history.length === 0) return null;
  if (echo.mode === 'B' && echo.selectedIndex === 1 && echo.history.length >= 2) {
    return echo.history[1];
  }
  return echo.history[0];
}

export function updateTetherSelection(
  echo: EchoState,
  mediums: EchoMedium[],
  px: number,
  py: number,
  facing: number,
  moveX: number,
  moveY: number,
  range = 245
): void {
  const aimX = Math.abs(moveX) > 0.18 || Math.abs(moveY) > 0.18 ? moveX : facing;
  const aimY = Math.abs(moveX) > 0.18 || Math.abs(moveY) > 0.18 ? moveY : -0.15;
  const aimLen = Math.hypot(aimX, aimY) || 1;
  const ax = aimX / aimLen;
  const ay = aimY / aimLen;

  let bestId: string | null = null;
  let bestScore = -1e9;
  let secondId: string | null = null;
  let secondScore = -1e9;

  for (const m of mediums) {
    const dx = m.x - px;
    const dy = m.y - (py - 20);
    const dist = Math.hypot(dx, dy);
    // Hysteresis keeps current tether sticky up to +32px so aiming never jitters
    const effRange = m.id === echo.tetheredId ? range + 32 : range;
    if (dist > effRange) continue;
    const dot = (dx / Math.max(1, dist)) * ax + (dy / Math.max(1, dist)) * ay;
    let score = dot * 1.45 - (dist / range) * 0.95;
    if (m.id === echo.tetheredId) score += 0.22; // sticky stability bonus
    if (m.cooldown > 0) score -= 0.4;

    if (score > bestScore) {
      secondScore = bestScore;
      secondId = bestId;
      bestScore = score;
      bestId = m.id;
    } else if (score > secondScore) {
      secondScore = score;
      secondId = m.id;
    }
  }

  echo.tetheredId = bestId;
  echo.secondaryTetherId = echo.multiHeadUnlocked ? secondId : null;
}

export function triggerEchoReplay(
  echo: EchoState,
  mediums: EchoMedium[],
  elapsed: number
): ActiveEchoReplay[] {
  const imp = getActiveImprint(echo);
  if (!imp || !echo.tetheredId) return [];

  const spawned: ActiveEchoReplay[] = [];
  const targets = [echo.tetheredId];
  if (echo.multiHeadUnlocked && echo.secondaryTetherId) {
    targets.push(echo.secondaryTetherId);
  }

  targets.forEach((tid, idx) => {
    const m = mediums.find((x) => x.id === tid);
    if (!m || m.cooldown > 0) return;

    m.cooldown = 0.55;
    m.pulse = 1.0;

    let dirX = imp.dirX;
    let dirY = imp.dirY;
    // Act 5 mirror reflection generalizes direction across mirrored mediums
    if (m.kind === 'mirror' && echo.generalizeMirrorUnlocked && m.reflectAngle !== undefined) {
      dirX = Math.cos(m.reflectAngle);
      dirY = Math.sin(m.reflectAngle);
    }

    // Early mandatory buds guarantee helpful minimum lift even on a gentle short tap
    const effStrength = m.earlyAssist ? Math.max(0.86, imp.strength) : imp.strength;

    const replay: ActiveEchoReplay = {
      id: `rep_${m.id}_${Math.floor(elapsed * 1000)}_${idx}`,
      mediumId: m.id,
      kind: imp.kind,
      x: m.x,
      y: m.y,
      dirX,
      dirY,
      strength: effStrength,
      life: imp.kind === 'jump' ? 3.4 : imp.kind === 'dash' ? 2.8 : 0.85,
      maxLife: imp.kind === 'jump' ? 3.4 : imp.kind === 'dash' ? 2.8 : 0.85,
      liftHeight: Math.round(28 + effStrength * 22),
      currentOffsetY: 0,
      streamLen: Math.round(145 + effStrength * 75),
      waveRadius: 18,
      maxWaveRadius: imp.kind === 'slam' ? 168 : 185,
      interlocked: false,
      isSecondHead: idx === 1,
    };

    echo.replays.push(replay);
    spawned.push(replay);
  });

  return spawned;
}

export function stepEchoSystem(echo: EchoState, mediums: EchoMedium[], dt: number): void {
  for (const m of mediums) {
    if (m.cooldown > 0) m.cooldown = Math.max(0, m.cooldown - dt);
    if (m.pulse > 0) m.pulse = Math.max(0, m.pulse - dt * 2.2);
  }
  for (let i = echo.replays.length - 1; i >= 0; i--) {
    const r = echo.replays[i];
    r.life -= dt;
    if (r.life <= 0) {
      echo.replays.splice(i, 1);
      continue;
    }
    const progress = 1 - r.life / r.maxLife;
    if (r.kind === 'jump') {
      // Quick gentle spring rise (+18..36px) right at bud height -> holds solid so player can reliably land/bounce!
      const curve = progress < 0.12 ? progress / 0.12 : progress < 0.85 ? 1 : (1 - progress) / 0.15;
      r.currentOffsetY = -Math.min(34, r.liftHeight * 0.55) * Math.sin(curve * Math.PI * 0.5);
    } else if (r.kind === 'slam' || r.kind === 'pulse_release') {
      const ease = 1 - Math.pow(1 - progress, 2.6);
      r.waveRadius = 16 + (r.maxWaveRadius - 16) * ease;
    }
  }
}

export function onPlayerGroundedEchoReset(echo: EchoState, mediums: EchoMedium[]): void {
  echo.usedDashResetIds.clear();
  for (const m of mediums) {
    m.dashRechargedSinceGround = false;
  }
}

export function tryInterlockDashRecharge(echo: EchoState, replay: ActiveEchoReplay): boolean {
  if (replay.interlocked || echo.usedDashResetIds.has(replay.mediumId)) return false;
  replay.interlocked = true;
  echo.usedDashResetIds.add(replay.mediumId);
  return true;
}
