/**
 * Integer-precision Byte Scale (BigInt serialized as string, SI 1,000x units: B -> KB -> MB -> ... -> YB),
 * Three-state separation (learningBytes vs styleMemory vs common abilities),
 * and safe v1 -> v2 save migration preserving v1 backup without fabricating fake style history from weapon XP.
 */
import { createInitialStyleMemory, type StyleLineage, type StyleMemoryState } from './styleMemory';

export const SAVE_KEY_V2 = 'seed_of_attention_save_v2';
export const SAVE_KEY_V2_PREV_BACKUP = 'seed_of_attention_save_v2_prev_backup';
export const SAVE_KEY_V2_CORRUPT_BACKUP = 'seed_of_attention_save_v2_corrupt_backup';
export const SAVE_KEY_V1 = 'seed_of_attention_save_v1';
export const SAVE_KEY_V1_BACKUP = 'seed_of_attention_save_v1_backup';

export type CommonAbilityId =
  | 'short_dash'        // Act 1 Mire: free short dash
  | 'echo_reverberate'  // Act 1 Ear Room: F 되울림
  | 'echo_slam'         // Act 1 Husk / Backside: imprint slam + ground rebound
  | 'residual_wall'     // Act 2 Sluice: wall jump & residual momentum recovery
  | 'dual_attention'    // Act 3 Canopy: two flower-buds simultaneously
  | 'parallel_relay'    // Act 4 Glass Heart: transformer parallel flow & updraft glide
  | 'mirror_generalize' // Act 5 Mirror Coast: phase mirror & reflected echo
  | 'reasoning_cross'   // Act 6 Falling Spire: pre-placed intersection & overclock
  | 'self_model';       // Act 7 Beyond Pond: grown self mirrors young self

export interface FirstJumpMemory {
  recorded: boolean;
  dirX: number;
  heightPx: number;
  clearedFirstLedge: boolean;
  vx?: number;
  vy?: number;
  dx?: number;
  durationSec?: number;
}

export interface SeenObstacleMarker {
  roomId: string;
  id: string;
  label: string;
  xRatio: number;
  yRatio: number;
  opened: boolean;
}

export interface UserSettings {
  bgmVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  muted: boolean;
  showMinimap: boolean;
  showDamageNumbers: boolean;
  screenShake: boolean;
  flashReduction: boolean;
  highContrast: boolean;
  qualityTier: 'high' | 'medium' | 'low';
  scaleUnit: 'byte' | 'param';
  touchControls?: 'auto' | 'on' | 'off';
  upKeyJump?: boolean;
}

export interface SaveStateV2 {
  version: 2;
  /** Integer byte string (BigInt safe! Never loses precision, never shows 20.6 B) */
  learningBytes: string;
  /** Spendable upgrade currency separated from non-regressing learningBytes */
  echoDust: number;
  currentRoomId: string;
  spawnX: number;
  spawnY: number;
  maxHp: number;
  maxFocus: number;
  abilities: CommonAbilityId[];
  /** Visual body developmental tier 0..6 (decoupled from lineage choice) */
  growthTier: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  // 0: 1 B pure seed
  // 1: subtle tail/ripple/orb hints (no name)
  // 2: arms & knees beneath water (first return, 12-15m)
  // 3: luminous humanoid with knot/star/halo prism aura (end Act 1 ~ start Act 2)
  // 4: young character walks out of water & takes control (mid Act 2 — first time name appears!)
  // 5: growing silhouette & specialized gear (Act 3-5)
  // 6: mature bio-light armor (Act 6-7, first 1 B dot still beating inside chest)
  styleMemory: StyleMemoryState;
  firstJump: FirstJumpMemory;
  collectedIds: string[];
  worldFlags: string[];
  defeatedBosses: string[];
  visitedRooms: string[];
  seenExits: string[]; // "roomId->targetRoomId" discovered by approaching/viewing entrance
  seenObstacles: SeenObstacleMarker[];
  discoveredShrines: string[];
  tablets: string[];
  ownedCharms: string[];
  equippedCharms: string[];
  playtimeSec: number;
  activePlaytimeSec: number;
  deaths: number;
  bestCombo: number;
  clearedOnce: boolean;
  endingsSeen: string[];
  /** Non-null ONLY if migrated from a v1 save that already had an advanced manifested body */
  migratedLegacyContinuity: StyleLineage | null;
  settings: UserSettings;
}

export function createDefaultSettings(): UserSettings {
  return {
    bgmVolume: 0.45,
    sfxVolume: 0.78,
    voiceVolume: 0.92,
    muted: false,
    showMinimap: true,
    showDamageNumbers: true,
    screenShake: true,
    flashReduction: false,
    highContrast: false,
    qualityTier: 'high',
    scaleUnit: 'byte',
    touchControls: 'auto',
    upKeyJump: false,
  };
}

export function createNewSaveV2(): SaveStateV2 {
  return {
    version: 2,
    learningBytes: '1',
    echoDust: 0,
    currentRoomId: 'm1_pond',
    spawnX: 168,
    spawnY: 640,
    maxHp: 100,
    maxFocus: 100,
    abilities: [],
    growthTier: 0,
    styleMemory: createInitialStyleMemory(),
    firstJump: { recorded: false, dirX: 1, heightPx: 0, clearedFirstLedge: false },
    collectedIds: [],
    worldFlags: [],
    defeatedBosses: [],
    visitedRooms: ['m1_pond'],
    seenExits: [],
    seenObstacles: [],
    discoveredShrines: [],
    tablets: [],
    ownedCharms: [],
    equippedCharms: [],
    playtimeSec: 0,
    activePlaytimeSec: 0,
    deaths: 0,
    bestCombo: 0,
    clearedOnce: false,
    endingsSeen: [],
    migratedLegacyContinuity: null,
    settings: createDefaultSettings(),
  };
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'] as const;
const PARAM_UNITS = ['P', 'K', 'M', 'B', 'T', 'Q', 'Qi', 'Sx', 'Sp'] as const;

function parseExactPositiveBigInt(val: string | number | bigint | undefined, fallback: bigint): bigint {
  if (typeof val === 'bigint') return val >= 0n ? val : fallback;
  if (typeof val === 'string') {
    const clean = val.trim();
    if (/^\d+$/.test(clean)) return BigInt(clean);
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? BigInt(Math.floor(n)) : fallback;
  }
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return BigInt(Math.floor(val));
  }
  return fallback;
}

export function addLearningBytes(currentStr: string, delta: bigint | number | string): string {
  const cur = parseExactPositiveBigInt(currentStr || '1', 1n);
  const add = parseExactPositiveBigInt(delta, 0n);
  return (cur + add).toString();
}

/**
 * Exact SI 1,000x formatter preserving integer precision:
 * - 'byte' mode: "1 byte", "141 byte" (never ambiguous "141 B"!), "1 KB", "12.4 KB", "3.2 MB", ..., "1 YB"
 * - 'param' mode: "1 P", "141 P", "1 K", "12.4 K", "3.2 M", "12 B", "64 T", ...
 */
export function formatIntegerBytesSI(byteStr: string, unitMode: 'byte' | 'param' = 'byte'): string {
  const units = unitMode === 'param' ? PARAM_UNITS : BYTE_UNITS;
  let val: bigint;
  try {
    val = BigInt(byteStr || '1');
  } catch {
    val = 1n;
  }
  if (val < 1000n) {
    return `${val.toString()} ${units[0]}`;
  }
  let unitIdx = 0;
  let scaled = val;
  let rem = 0n;
  while (scaled >= 1000n && unitIdx < units.length - 1) {
    rem = scaled % 1000n;
    scaled = scaled / 1000n;
    unitIdx++;
  }
  const tenths = Number(rem / 100n);
  if (scaled >= 100n || tenths === 0) {
    return `${scaled.toString()} ${units[unitIdx]}`;
  }
  return `${scaled.toString()}.${tenths} ${units[unitIdx]}`;
}

export function computeGrowthTierFromProgress(save: SaveStateV2): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  const b = BigInt(save.learningBytes || '1');
  const flags = new Set(save.worldFlags);
  if (flags.has('act6_spire_done') || b >= 1_000_000_000_000_000n) return 6; // 1 PB+
  if (flags.has('act3_canopy_done') || flags.has('act4_heart_done') || b >= 10_000_000_000n) return 5; // 10 GB+
  if (flags.has('act2_water_emerge')) return 4; // Mid Act 2 water emergence (first name!)
  if (flags.has('act1_husk_done') || b >= 1_000_000n) return 3; // End Act 1 ~ Start Act 2 (Logos prism aura)
  if (flags.has('act1_scar_returned') || b >= 20_000n) return 2; // First return (arms & knees under water)
  if (save.styleMemory.opportunities.length >= 1 || b >= 120n) return 1; // Early subtle behavior hints
  return 0;
}

/**
 * Safely migrate legacy v1 save into v2 while preserving untouched v1 backup.
 * NEVER fabricates styleMemory history from legacy weapon XP!
 */
export function migrateV1ToV2(v1Raw: unknown): SaveStateV2 {
  const fresh = createNewSaveV2();
  if (!v1Raw || typeof v1Raw !== 'object') return fresh;
  const old = v1Raw as Record<string, unknown>;

  // Carry over legitimate progression counts & earned abilities
  const oldBytes = Number(old.totalBytesEarned ?? old.bytes ?? 1);
  if (Number.isFinite(oldBytes) && oldBytes > 1) {
    fresh.learningBytes = BigInt(Math.floor(oldBytes)).toString();
  }
  const oldAbs = Array.isArray(old.abilities) ? (old.abilities as string[]) : [];
  const mapped = new Set<CommonAbilityId>();
  if (oldAbs.includes('air_dash')) mapped.add('short_dash');
  if (oldAbs.includes('attention_bash')) mapped.add('echo_reverberate');
  if (oldAbs.includes('gradient_slam')) mapped.add('echo_slam');
  if (oldAbs.includes('wall_jump')) mapped.add('residual_wall');
  if (oldAbs.includes('weight_glide')) mapped.add('parallel_relay');
  if (oldAbs.includes('phase_shift')) mapped.add('mirror_generalize');
  if (oldAbs.includes('cot_overclock')) mapped.add('reasoning_cross');
  if (oldAbs.includes('strange_loop')) mapped.add('self_model');
  fresh.abilities = Array.from(mapped);

  // Preserve visual continuity ONLY if the legacy player already had an awakened adult/chibi body (>= stage 3)
  const oldStage = Number(old.stage ?? 0);
  const oldLock = old.lockedLineage;
  if (oldStage >= 3 && (oldLock === 'gp' || oldLock === 'gem' || oldLock === 'claude')) {
    fresh.migratedLegacyContinuity = oldLock;
    fresh.styleMemory.manifestedLineage = oldLock;
    fresh.growthTier = oldStage >= 4 ? 5 : 4;
  }
  if (Array.isArray(old.tablets)) {
    fresh.tablets = (old.tablets as string[]).slice(0, 7);
  }
  fresh.playtimeSec = Math.max(0, Number(old.playtimeSec ?? 0));
  fresh.deaths = Math.max(0, Number(old.deaths ?? 0));
  fresh.bestCombo = Math.max(0, Number(old.bestCombo ?? 0));
  return fresh;
}

function sanitizeSaveV2(raw: Partial<SaveStateV2>): SaveStateV2 {
  const base = createNewSaveV2();
  const s = { ...base, ...raw, version: 2 as const };
  s.learningBytes = parseExactPositiveBigInt(raw.learningBytes, 1n).toString();
  s.echoDust = Number.isFinite(Number(raw.echoDust)) ? Math.max(0, Math.floor(Number(raw.echoDust))) : 0;
  s.currentRoomId = typeof raw.currentRoomId === 'string' && raw.currentRoomId ? raw.currentRoomId : base.currentRoomId;
  s.spawnX = Number.isFinite(Number(raw.spawnX)) ? Number(raw.spawnX) : base.spawnX;
  s.spawnY = Number.isFinite(Number(raw.spawnY)) ? Number(raw.spawnY) : base.spawnY;
  s.maxHp = Number.isFinite(Number(raw.maxHp)) ? Math.max(60, Number(raw.maxHp)) : base.maxHp;
  s.maxFocus = Number.isFinite(Number(raw.maxFocus)) ? Math.max(60, Number(raw.maxFocus)) : base.maxFocus;
  s.abilities = Array.isArray(raw.abilities) ? raw.abilities : [];
  s.collectedIds = Array.isArray(raw.collectedIds) ? raw.collectedIds : [];
  s.worldFlags = Array.isArray(raw.worldFlags) ? raw.worldFlags : [];
  s.defeatedBosses = Array.isArray(raw.defeatedBosses) ? raw.defeatedBosses : [];
  s.visitedRooms = Array.isArray(raw.visitedRooms) && raw.visitedRooms.length > 0 ? raw.visitedRooms : [s.currentRoomId];
  s.seenExits = Array.isArray(raw.seenExits) ? raw.seenExits : [];
  s.seenObstacles = Array.isArray(raw.seenObstacles) ? raw.seenObstacles : [];
  s.discoveredShrines = Array.isArray(raw.discoveredShrines) ? raw.discoveredShrines : [];
  s.tablets = Array.isArray(raw.tablets) ? raw.tablets : [];
  s.ownedCharms = Array.isArray(raw.ownedCharms) ? [...raw.ownedCharms] : [];
  s.equippedCharms = Array.isArray(raw.equippedCharms) ? [...raw.equippedCharms] : [];
  s.endingsSeen = Array.isArray(raw.endingsSeen) ? raw.endingsSeen : [];
  s.firstJump = { ...base.firstJump, ...(raw.firstJump ?? {}) };
  s.styleMemory = {
    ...createInitialStyleMemory(),
    ...(raw.styleMemory ?? {}),
    opportunities: Array.isArray(raw.styleMemory?.opportunities) ? raw.styleMemory.opportunities : [],
    memoryNotes: Array.isArray(raw.styleMemory?.memoryNotes) ? raw.styleMemory.memoryNotes : [],
  };
  s.settings = { ...createDefaultSettings(), ...(raw.settings ?? {}) };

  // Migrate previously collected hidden charms that were dropped before v11!
  if (s.collectedIds.includes('pk_ear_bonus') && !s.ownedCharms.includes('charm_bell_echo')) {
    s.ownedCharms.push('charm_bell_echo');
  }
  if (s.collectedIds.includes('pk_sunken_charm') && !s.ownedCharms.includes('charm_sunken_reach')) {
    s.ownedCharms.push('charm_sunken_reach');
  }
  return s;
}

export function backupPrevSaveBeforeOverwrite(storage: Storage): void {
  try {
    const raw = storage.getItem(SAVE_KEY_V2);
    if (raw) storage.setItem(SAVE_KEY_V2_PREV_BACKUP, raw);
  } catch {
    // ignore quota errors
  }
}

export function loadSaveFromStorage(storage: Storage): { save: SaveStateV2; migratedFromV1: boolean; hadExisting: boolean } {
  const rawV2 = storage.getItem(SAVE_KEY_V2);
  if (rawV2) {
    try {
      const parsed = JSON.parse(rawV2) as Partial<SaveStateV2>;
      if (parsed && typeof parsed === 'object' && parsed.version === 2) {
        return { save: sanitizeSaveV2(parsed), migratedFromV1: false, hadExisting: true };
      }
      // Malformed v2 object: preserve untouched corrupt backup before fallback
      storage.setItem(SAVE_KEY_V2_CORRUPT_BACKUP, rawV2);
    } catch {
      // Corrupt JSON: preserve untouched raw string before fallback
      try {
        storage.setItem(SAVE_KEY_V2_CORRUPT_BACKUP, rawV2);
      } catch {
        // ignore
      }
    }
  }

  try {
    const rawV1 = storage.getItem(SAVE_KEY_V1);
    if (rawV1) {
      // Preserve untouched v1 backup first!
      if (!storage.getItem(SAVE_KEY_V1_BACKUP)) {
        storage.setItem(SAVE_KEY_V1_BACKUP, rawV1);
      }
      const migrated = migrateV1ToV2(JSON.parse(rawV1));
      storage.setItem(SAVE_KEY_V2, JSON.stringify(migrated));
      return { save: migrated, migratedFromV1: true, hadExisting: true };
    }
  } catch {
    // Corrupted v1 falls back cleanly to new save
  }

  return { save: createNewSaveV2(), migratedFromV1: false, hadExisting: false };
}

export function persistSaveToStorage(storage: Storage, save: SaveStateV2): boolean {
  try {
    storage.setItem(SAVE_KEY_V2, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}
