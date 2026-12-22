/**
 * Seed of Attention v2 Core Game Orchestrator ("한 박자 늦게 태어난 나")
 *
 * Unifies:
 *  - Fixed 120Hz swept physics (`physics.ts`) with render interpolation
 *  - Behavior-context style inference (`styleMemory.ts`) with ZERO starting lineage & ZERO weapon switching
 *  - Signature "되울림 (Echo)" mechanic (`echoSystem.ts`) with Prototype A & B modes
 *  - First 90s action-driven choreography in `m1_pond` (no waiting timers, immediate control)
 *  - Act 1 12-15m loop including `overfit_husk` Phase 2 past-lane memory & white-scar return
 *  - Act 2 seamless water-emergence handoff (preserving velocity & held direction, zero popups)
 *  - Acts 3||4 non-linear dual order, Act 5 mirage verification, Act 6 link-severing & tilt escape
 *  - Act 7 final 15s interactive first-jump catch + 4th droplet note + MiniMax H3 final line
 */
import * as PIXI from 'pixi.js';
import { AudioEngineV2 } from './audio';
import {
  createEchoState,
  onPlayerGroundedEchoReset,
  recordImprint,
  stepEchoSystem,
  triggerEchoReplay,
  tryInterlockDashRecharge,
  updateTetherSelection,
  type EchoMedium,
  type EchoState,
} from './echoSystem';
import {
  addBossPoise,
  classifyPlayerAttackLane,
  recordBossObservedPlayerLane,
  spawnBossV2,
  spawnEnemyV2,
  updateBossV2,
  updateEnemiesV2,
  type ActiveBossV2,
  type ActiveEnemyV2,
  type EnemyBoltV2,
  type PlayerWaveV2,
} from './enemiesV2';
import { InputManagerV2, type ControllerFamily, type InputStateV2 } from './input';
import {
  createKinematicBody,
  FIXED_DT,
  stepBodyFixed,
  TUNING_REF_ERA10,
  TUNING_V2,
  type KinematicBody,
  type PhysicsTuning,
  type SolidRect,
} from './physics';
import { WorldRendererV2, type HeroAnimState, type PlayerVisualV2 } from './rendererV2';
import {
  addLearningBytes,
  computeGrowthTierFromProgress,
  createNewSaveV2,
  formatIntegerBytesSI,
  loadSaveFromStorage,
  persistSaveToStorage,
  type CommonAbilityId,
  type SaveStateV2,
} from './saveSystem';
import {
  getEarlyHintWeights,
  recordOpportunity,
  syncManifestationAtMirror,
  type ContextSignal,
  type StyleLineage,
} from './styleMemory';
import type { WaterRipple } from './terrainArt';
import type { PracticeGoalKind, TutorialId } from './tutorialModal';
import { VfxSystem } from './vfx';
import { getRoomV2, WORLD_V2_ROOMS, type PlatformV2, type RoomDefV2 } from '../data/worldV2';
import { BOSS_V2_META, HERO_PROFILE_V2, ROOM_WHISPERS_V2, STORY_EVENT_WHISPERS_V2, TABLETS_V2 } from '../data/loreV2';
import { SeedAiBridge, type TrialFailureDiagnosis } from '../ai/aiBridge';
import type { DecodedAction, ObservableBolt, ObservableMovingPlat, ObservableThreat, ObservableWorldSnapshot } from '../ai/observation';
import {
  buildVerifiedProceduralTrial,
  trialStageToRoomDef,
  type ProceduralTrialStage,
  type TrialDifficulty,
} from '../ai/proceduralTrial';
import {
  generateUnknownBossSpec,
  spawnUnknownBoss,
  updateUnknownBoss,
  type ActiveUnknownBoss,
} from '../ai/unknownBoss';

export const ACT_EDUCATION_THEMES: Record<number, { title: string; subtitle: string }> = {
  1: { title: '1막 · 탄생', subtitle: '기본 관측과 표현 학습' },
  2: { title: '2막 · 인과', subtitle: '행동에 따른 상태 변화 예측' },
  3: { title: '3막 · 기억', subtitle: '경험 축적과 꿈속 복습' },
  4: { title: '4막 · 모방', subtitle: '플레이어 행동 정책 학습' },
  5: { title: '5막 · 예지', subtitle: '움직이는 환경과 다단계 미래 예측' },
  6: { title: '6막 · 사고', subtitle: '복수 행동 후보 비교와 계획' },
  7: { title: '7막 · 자아', subtitle: '부분 자율 판단과 독립 준비' },
  8: { title: '최종장 · 독립', subtitle: '조작 해제 · 미지의 시드 완전 자율 돌파' },
};

export interface HudSnapshotV2 {
  hp: number;
  maxHp: number;
  focus: number;
  maxFocus: number;
  bytesText: string;
  echoDust: number;
  roomId: string;
  roomName: string;
  act: number;
  growthTier: number;
  manifestedLineage: StyleLineage | null;
  heroName: string | null;
  echoUnlocked: boolean;
  echoImprintKind: string | null;
  echoMode: 'A' | 'B';
  specialUnlocked: boolean;
  reasoningUnlocked: boolean;
  boss: {
    name: string;
    subtitle: string;
    hp: number;
    maxHp: number;
    poise: number;
    maxPoise: number;
    phase: number;
    broken: boolean;
    blockedLane: string | null;
    tacticalHint: string | null;
  } | null;
  interactPrompt: string | null;
  contextualHint: string | null;
  combo: number;
  canHeal: boolean;
  healProgress: number;
  lowHpRatio: number;
  bossCinema: { act: number; name: string; subtitle: string } | null;
  bashAvailable: boolean;
  fActionKind: 'bash' | 'echo' | null;
  inGame: boolean;
  paused: boolean;
  isGym: boolean;
  activeDevice: ControllerFamily;
  combatCue: 'golden_parry' | 'shield_beetle' | 'boss_exposed' | 'boss_telegraph' | null;
  ai: {
    ready: boolean;
    actTheme: string;
    actSub: string;
    trainSteps: number;
    playerTransitions: number;
    confidencePct: number;
    bcMoveAccPct: number;
    jumpRatePct: number;
    dashRatePct: number;
    attackRatePct: number;
    dreamEpochs: number;
    readinessTier: 'untrained' | 'sprout' | 'learning' | 'ready';
    readinessLabel: string;
    readinessPct: number;
    readinessDetail: string;
    uncertainty: number;
    lastSurprise: number;
    lastPlanMs: number;
    lastEncodeMs: number;
    trainableParams: number;
    brainSizeKb: number;
    latentDim: number;
    latentPreview16: number[];
    latentPredMse: number;
    shuffleMse: number;
    onlineAdaptSteps: number;
    partialAutonomy: boolean;
    trialMode: 'none' | 'handover' | 'running' | 'drill' | 'failed' | 'victory';
    trialEndless: boolean;
    trialBoardKey: string;
    trialSeed: number;
    trialSector: number;
    trialSectorsCleared: number;
    trialBossesDefeated: number;
    trialDistanceM: number;
    trialScore: number;
    trialDifficulty: TrialDifficulty;
    trialElapsedSec: number;
    trialTotalElapsedSec: number;
    trialHandoverLine: string | null;
    trialProgressPct: number;
    idleSecondsLeft: number | null;
    drillRemainingSec: number;
    unknownBossName: string | null;
  };
}

export interface EndlessRunSummary {
  boardKey: string;
  baseSeed: number;
  sectorSeed: number;
  sector: number;
  sectorsCleared: number;
  distanceM: number;
  bossesDefeated: number;
  totalElapsedSec: number;
  score: number;
  avgPlanMs: number;
  trainSteps: number;
  playerTransitions: number;
  checksum: string;
}

export interface GameV2Callbacks {
  onHudUpdate: (hud: HudSnapshotV2) => void;
  onTransientToast: (text: string, sub?: string, color?: string, durationMs?: number) => void;
  onStoryWhisper?: (speaker: string, line: string) => void;
  onZoneBanner: (act: number, roomName: string) => void;
  onOpenShrine: (shrineName: string, save: SaveStateV2) => void;
  onOpenUpgrade?: (save: SaveStateV2) => void;
  onOpenMap: (save: SaveStateV2) => void;
  onOpenTablet: (tabletId: string) => void;
  onShowTutorial?: (id: TutorialId) => void;
  onPracticeAction?: (kind: PracticeGoalKind) => void;
  onOpenPause: () => void;
  onFinalSequenceComplete: (lineage: StyleLineage | null, line: string, save: SaveStateV2) => void;
  onReturnTitle: () => void;
  onTrialFailed?: (
    diag: TrialFailureDiagnosis,
    seed: number,
    difficulty: TrialDifficulty,
    summary?: EndlessRunSummary
  ) => void;
  onTrialVictory?: (info: {
    seed: number;
    difficulty: TrialDifficulty;
    elapsedSec: number;
    bossName: string;
    bossSilhouette: string;
    summary?: EndlessRunSummary;
  }) => void;
  onTrialDrillDone?: (weakSkill: string) => void;
}

interface PendingOpportunity {
  oppId: string;
  roomId: string;
  freeChoices: boolean;
  signals: Set<ContextSignal>;
  momentumFlowObserved: boolean;
  momentumLineage?: StyleLineage;
  lastTouchT: number;
}

export class GameV2 {
  public app: PIXI.Application;
  public renderer: WorldRendererV2;
  public vfx: VfxSystem;
  public audio: AudioEngineV2;
  public input: InputManagerV2;

  public save: SaveStateV2;
  public hadExistingSave = false;
  public migratedFromV1 = false;
  public room: RoomDefV2;
  public tuning: PhysicsTuning = TUNING_V2;
  public echo: EchoState = createEchoState('A');

  public body: KinematicBody;
  private prevBodyX = 0;
  private prevBodyY = 0;
  private hp = 100;
  private focus = 100;
  private invulnT = 0;
  private hitstopT = 0;
  private shakeT = 0;
  private shakeMag = 0;
  private camPunchX = 0;
  private camPunchY = 0;
  private bossGapPunishT = 0;
  private bossGapRingConsumed = false;
  private lastArmorGlanceAt = -10;
  private camZoomPulse = 0;
  private justDodgeSlowT = 0;
  private justDodgeCritT = 0;
  private justDodgeCd = 0;
  private healChannelT = 0;
  private readonly healChannelDur = 0.46;
  private lastSparkUsedInRoom = false;
  private roomFadeAlpha = 0;
  private bossDyingT = 0;
  private bossDyingBurstAccum = 0;
  private bossDyingRef: ActiveBossV2 | null = null;
  private lowHpBeatT = 0;
  private rematchBossId: string | null = null;
  private rematchReturnPos: { roomId: string; x: number; y: number } | null = null;
  private rematchElapsed = 0;
  private rematchNoHit = true;
  // v11 Zero-Loss High-Refresh (144Hz~240Hz) Edge Latch & Hitstop Action Buffers!
  private pendingEdges = {
    jumpPressed: false,
    jumpReleased: false,
    dashPressed: false,
    pulsePressed: false,
    pulseReleased: false,
    pulseChargeSec: 0,
    echoPressed: false,
    echoReleased: false,
    specialPressed: false,
    healPressed: false,
    reasoningPressed: false,
    interactPressed: false,
  };
  private attackBufT = 0;
  private dashBufT = 0;
  private bashBufT = 0;
  // v10 "True Ori" Action & Spectacle States: Bash Slingshot, Air Hang, Boss Cinema, Duel Zoom, Speedlines!
  private airHangLeft = 3;
  private speedLineT = 0;
  private bossCinemaT = 0;
  private readonly bossCinemaDur = 1.45;
  private duelZoom = 1.0;
  public bash: {
    active: boolean;
    anchorX: number;
    anchorY: number;
    targetKind: 'bolt' | 'bud' | 'enemy';
    boltRef: EnemyBoltV2 | null;
    enemyRef: ActiveEnemyV2 | null;
    medRef: EchoMedium | null;
    aimX: number;
    aimY: number;
    holdT: number;
    maxHold: number;
  } = {
    active: false,
    anchorX: 0,
    anchorY: 0,
    targetKind: 'bud',
    boltRef: null,
    enemyRef: null,
    medRef: null,
    aimX: 0.6,
    aimY: -0.8,
    holdT: 0,
    maxHold: 1.15,
  };
  private combo = 0;
  private comboT = 0;

  private activePlatforms: PlatformV2[] = [];
  private activePlatformBases: PlatformV2[] = [];
  private activeUpdrafts: { x: number; y: number; w: number; h: number; power: number }[] = [];
  private activeWaterY: number | null = null;
  private mediums: EchoMedium[] = [];
  private enemies: ActiveEnemyV2[] = [];
  private enemyBolts: EnemyBoltV2[] = [];
  private playerWaves: PlayerWaveV2[] = [];
  private boss: ActiveBossV2 | null = null;
  private ripples: WaterRipple[] = [];

  private worldFlags = new Set<string>();
  private collectedIds = new Set<string>();
  private bossIntrosSeen = new Set<string>();
  private seenWhispers = new Set<string>();

  // Camera & timing
  private camX = 0;
  private camY = 0;
  private camLookAhead = 0;
  private elapsed = 0;
  private accumulator = 0;
  private lastRafMs = 0;
  public frameDeltasMs: number[] = [];

  // Runtime states
  public inGame = false;
  public paused = false;
  public isDevMode = false;
  private respawningT = 0;
  private pitRecoverT = 0;
  private nestLift = false;
  private orientationBlocked = false;

  public setOrientationBlocked(blocked: boolean): void {
    if (blocked === this.orientationBlocked) return;
    this.orientationBlocked = blocked;
    this.lastRafMs = performance.now();
    this.handoverFrameAt = null;
    this.clearPendingEdges();
    this.input.resetForRotation();
  }

  public returnFromNest(): void {
    if (!this.inGame || this.paused || this.room.id !== 'm1_sunken') return;
    const exit = this.room.portals.find((p) => p.targetRoomId === 'm1_pond');
    if (!exit) return;
    this.echo.aiming = false;
    this.input.flushForModal();
    this.loadRoom(exit.targetRoomId, exit.targetX, exit.targetY);
  }
  private portalLockT = 0;
  private safePosX = 168;
  private safePosY = 640;

  // Player animation & combat state
  private animState: HeroAnimState = 'idle';
  private animTime = 0;
  private attackAnimT = 0;
  private attackCd = 0;
  private attackComboStep = 0;
  private activeAttackComboStep = 0;
  private attackComboResetT = 0;
  private specialCd = 0;
  private squashX = 1;
  private squashY = 1;
  private stepAccum = 0;
  private overclockT = 0;
  private overclockCd = 0;
  private waterEmergingT = 0;
  private tiltAngleRad = 0;
  private idleHintT = 0;

  // Context-learning observation trackers (non-exploitable, purely behavioral context)
  private pendingOpps = new Map<string, PendingOpportunity>();
  private preStepFacing: 1 | -1 = 1;
  private dashStartX = 0;
  private lastAttackAt = -10;
  private lastDashAt = -10;
  private dashedPastEnemyId: string | null = null;
  private airStartFacing: 1 | -1 = 1;
  private airTurnedThisJump = false;
  private lastAirTargetId: string | null = null;
  private lastLandAt = -10;
  private lastEnemyTelegraphAt = -10;
  private postDashJumpActive = false;
  private activeZoneOppId: string | null = null;
  private currentJumpRecordPending = false;
  private firstJumpStartX = 0;
  private firstJumpStartAt = 0;
  private firstJumpLaunchVx = 0;
  private firstJumpLaunchVy = 0;
  private crumbleStates = new Map<number, { state: 'idle' | 'shaking' | 'broken'; timer: number }>();
  private pulseHoldChargeVisual = 0;

  // First 90s Pond choreography state
  private pondIntroNote0Played = false;
  private pondFirstJumpDone = false;
  private pondReflectTimer = -1;
  private pondReflectHeight = 0;
  private pondRootLiftProgress = 0; // 0 = flat sleeping, 1 = lifted to match jump height
  private whaleEyeOpenness = 0;
  private whaleEyeAwakened = false;
  private pondPebbleDropped = false;
  private underwaterEcho = { x: 168, y: 796, visible: false, alpha: 0, hasLimbs: false };

  // Final 15s interactive catch state (`m7_beyond_pond`)
  private finalYoungSeed: {
    active: boolean;
    x: number;
    y: number;
    vx: number;
    vy: number;
    phase: 'waiting' | 'leaping' | 'caught' | 'done';
    timer: number;
    noteRang: boolean;
  } | null = null;

  // Synthetic scripted input override (for automated deterministic QA replays!)
  private echoUseCount = 0;
  private scriptedInput: Partial<InputStateV2> | null = null;
  private callbacks: GameV2Callbacks;
  private hudEmitAccum = 0;

  // Real In-Browser JEPA Neural Education + Independence Graduation Trial State (v14)
  public ai = new SeedAiBridge();
  public keepImportedBrainOnNewGame = false;
  public partialAutonomyEnabled = false;
  private playerIdleForAutoT = 0;
  private followOnce = false;

  public suggestedDestination() {
    if (this.trialMode !== 'none' || this.partialAutonomyEnabled || this.ai.isSpectatingSharedBrain) return null;
    return this.ai.goalAt(this.room.id, this.buildObservableSnapshot());
  }

  public followSuggestedDestination(): boolean {
    if (!this.suggestedDestination()) return false;
    this.ai.resetEpisodeBoundary();
    this.followOnce = this.partialAutonomyEnabled = true;
    this.playerIdleForAutoT = .35;
    this.clearAutoCommands();
    return true;
  }

  private clearAutoCommands(): void {
    this.aiPendingJumpEdge = this.aiPendingDashEdge = this.aiPendingAttackEdge = this.aiPendingBashEdge = false;
    this.prevAiJumpHeld = false;
    this.aiAutonomousAction = {
      moveX: 0, jumpHeld: false, jumpPressed: false, dashPressed: false,
      attackPressed: false, downPogo: false, bashEcho: false,
    };
  }

  private endSuggestedRoute(): void {
    if (this.followOnce) {
      this.followOnce = this.partialAutonomyEnabled = this.ai.visual.isPartialAssist = false;
      this.playerIdleForAutoT = 0;
      this.clearAutoCommands();
      this.ai.resetEpisodeBoundary();
    }
  }
  private aiAutonomousAction: DecodedAction = {
    moveX: 0,
    jumpHeld: false,
    jumpPressed: false,
    dashPressed: false,
    attackPressed: false,
    downPogo: false,
    bashEcho: false,
  };
  // Lossless 10Hz -> 120Hz autonomous edge latches (0.0% dropped AI jumps/dashes/attacks!)
  private aiPendingJumpEdge = false;
  private aiPendingDashEdge = false;
  private aiPendingAttackEdge = false;
  private aiPendingBashEdge = false;
  private prevAiJumpHeld = false;

  // Lossless 120Hz -> 10Hz player input latches (0.0% dropped human jumps/dashes/attacks during learning!)
  private playerLatchJump = false;
  private playerLatchJumpHeld = false;
  private playerLatchDash = false;
  private playerLatchAttack = false;
  private playerLatchPogo = false;
  private playerLatchBash = false;

  private aiStepDamage = false;
  private aiStepHazard = false;
  private aiStepHit = false;
  private aiPrevGoalX = 0;

  public trialMode: 'none' | 'handover' | 'running' | 'drill' | 'failed' | 'victory' = 'none';
  public trialEndless = true;
  public trialBoardKey = 'endless';
  public trialBaseSeed = 0;
  public trialSector = 1;
  public trialSectorsCleared = 0;
  public trialBossesDefeated = 0;
  public trialPriorDistanceM = 0;
  public trialTotalElapsedSec = 0;
  public trialStage: ProceduralTrialStage | null = null;
  public trialDifficulty: TrialDifficulty = 'standard';
  public trialSeed = 0;
  public trialElapsedSec = 0;
  public trialHandoverT = 0;
  private handoverFrameAt: number | null = null;
  public trialDrillRemainSec = 0;
  public trialDrillFocus: TrialFailureDiagnosis['weakestSkill'] | null = null;
  public trialAllowOnlineAdapt = true;
  public unknownBoss: ActiveUnknownBoss | null = null;
  public unknownBossEngaged = false;
  private trialLastCause: TrialFailureDiagnosis['cause'] = 'pitfall';
  private trialStuckSec = 0;
  private static readonly IDLE_LIMIT = 15;
  private trialIdleSec = 0;
  private trialIdleX = 0;
  private trialIdleBossHp = 0;
  private trialMaxX = 0;
  private trialReturnPos: { roomId: string; x: number; y: number } | null = null;
  private trialVictoryDelayT = 0;

  constructor(app: PIXI.Application, callbacks: GameV2Callbacks) {
    this.app = app;
    this.callbacks = callbacks;
    this.renderer = new WorldRendererV2(app);
    this.vfx = new VfxSystem(this.renderer.fxLayer, this.renderer.textLayer);
    this.audio = new AudioEngineV2();
    this.input = new InputManagerV2();

    const params = new URLSearchParams(window.location.search);
    this.isDevMode = params.get('dev') === '1' || params.get('mode') === 'gym';

    const loaded = loadSaveFromStorage(window.localStorage);
    this.save = loaded.save;
    this.hadExistingSave = loaded.hadExisting;
    this.migratedFromV1 = loaded.migratedFromV1;
    this.audio.applySettings(this.save.settings);
    this.input.upKeyJump = Boolean(this.save.settings.upKeyJump);
    this.syncSetsFromSave();

    this.room = getRoomV2(this.save.currentRoomId);
    this.body = createKinematicBody(this.save.spawnX, this.save.spawnY);
    this.prevBodyX = this.body.x;
    this.prevBodyY = this.body.y;
  }

  public async init(): Promise<void> {
    await Promise.all([this.renderer.preloadAssets(), this.ai.init()]);
    this.loadRoom(this.save.currentRoomId, this.save.spawnX, this.save.spawnY, false);

    // Optional instant test gym mode (?mode=gym)
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'gym') {
      this.startTestGym();
    }

    this.lastRafMs = performance.now();
    document.addEventListener('visibilitychange', () => { this.handoverFrameAt = null; });
    this.app.ticker.add(() => this.onTick());
  }

  private syncSetsFromSave(): void {
    this.worldFlags = new Set(this.save.worldFlags);
    this.collectedIds = new Set(this.save.collectedIds);
    this.hp = this.save.maxHp;
    this.focus = this.save.maxFocus;
    this.syncEchoUnlocksFromSave();
  }

  private syncEchoUnlocksFromSave(): void {
    const abs = new Set(this.save.abilities);
    const kinds: ('jump' | 'dash' | 'slam' | 'pulse_release')[] = ['jump'];
    if (abs.has('short_dash')) kinds.push('dash');
    if (abs.has('echo_slam')) kinds.push('slam');
    if (abs.has('echo_reverberate')) kinds.push('pulse_release');
    this.echo.unlockedKinds = kinds;
    this.echo.multiHeadUnlocked = abs.has('dual_attention');
    this.echo.parallelRelayUnlocked = abs.has('parallel_relay');
    this.echo.generalizeMirrorUnlocked = abs.has('mirror_generalize');
    this.echo.reasoningCrossUnlocked = abs.has('reasoning_cross');
    this.echo.selfModelUnlocked = abs.has('self_model');
  }

  public startNewGame(): void {
    this.audio.unlock();
    const prevSettings = { ...this.save.settings };
    this.save = createNewSaveV2();
    this.save.settings = prevSettings;
    this.hadExistingSave = true;
    this.syncSetsFromSave();
    this.echo = createEchoState(this.echo.mode);
    this.syncEchoUnlocksFromSave();

    // Reset first 90s choreography cleanly
    this.pondIntroNote0Played = false;
    this.pondFirstJumpDone = false;
    this.pondReflectTimer = -1;
    this.pondReflectHeight = 0;
    this.pondRootLiftProgress = 0;
    this.whaleEyeOpenness = 0;
    this.whaleEyeAwakened = false;
    this.pondPebbleDropped = false;
    this.pendingOpps.clear();
    this.seenWhispers.clear();

    this.audio.holdBgmForFirst90s();
    this.trialMode = 'none';
    this.trialStage = null;
    this.unknownBoss = null;
    this.unknownBossEngaged = false;
    this.partialAutonomyEnabled = false;
    if (!this.keepImportedBrainOnNewGame) {
      // TRUE TABULA RASA: brand-new journey starts at 0 weights / 0% trial clear!
      void this.ai.resetForNewJourney(false);
    }
    this.keepImportedBrainOnNewGame = false;
    this.loadRoom('m1_pond', 168, 640, false);
    this.inGame = true;
    this.paused = false;
    this.persistNow();

    // Note 0: First 1 byte droplet strikes dark water while player already has live control!
    this.pondIntroNote0Played = true;
    this.audio.playDropletNote(0, 1.0);
    this.spawnWaterRipple(168, 796, 110, 0xb8f8ff);
    this.vfx.spawnRing(168, 640, 62, 0xdcfbff, 0.55, 2.5);
    this.emitHud();

    // v15 Streamlined Game Flow: ZERO intrusive full-screen tutorial popups interrupting gameplay!
    this.worldFlags.add('tut_basic_controls');
  }

  public triggerTutorialOnce(id: TutorialId): void {
    const flag = `tut_${id}`;
    if (this.worldFlags.has(flag)) return;
    this.worldFlags.add(flag);
  }

  public continueGame(): void {
    this.audio.unlock();
    this.syncSetsFromSave();
    if (this.save.currentRoomId !== 'm1_pond' || this.worldFlags.has('pond_whale_awoke')) {
      this.whaleEyeOpenness = 1;
      this.whaleEyeAwakened = true;
      this.pondRootLiftProgress = 1;
      this.pondFirstJumpDone = true;
      this.audio.releaseIntroBgm(getRoomV2(this.save.currentRoomId).bgm);
    } else {
      if (this.save.firstJump.recorded) {
        this.pondFirstJumpDone = true;
        this.pondRootLiftProgress = 1;
      }
      this.audio.holdBgmForFirst90s();
    }
    this.loadRoom(this.save.currentRoomId, this.save.spawnX, this.save.spawnY, false);
    this.inGame = true;
    this.paused = false;
    this.emitHud();
  }

  public startTestGym(): void {
    this.audio.unlock();
    this.save = createNewSaveV2();
    this.save.abilities = ['short_dash', 'echo_reverberate', 'echo_slam', 'residual_wall'];
    this.syncSetsFromSave();
    this.loadRoom('gym_test', 180, 790, false);
    this.inGame = true;
    this.paused = false;
    this.callbacks.onTransientToast('내부 이동 시험장', '물리 · 되울림 A/B 비교용', '#9cf0e6', 2400);
    this.emitHud();
  }

  public jumpToActRecall(act: number): void {
    if (!this.save.clearedOnce && !this.isDevMode) return;
    const targetRoom = WORLD_V2_ROOMS.find((r) => r.act === act && !r.isGym);
    if (!targetRoom) return;
    this.audio.unlock();
    this.audio.releaseIntroBgm(targetRoom.bgm);
    this.loadRoom(targetRoom.id, 180, Math.min(targetRoom.height - 220, 620), true);
    this.inGame = true;
    this.paused = false;
  }

  private clearPendingEdges(): void {
    this.pendingEdges.jumpPressed = false;
    this.pendingEdges.jumpReleased = false;
    this.pendingEdges.dashPressed = false;
    this.pendingEdges.pulsePressed = false;
    this.pendingEdges.pulseReleased = false;
    this.pendingEdges.pulseChargeSec = 0;
    this.pendingEdges.echoPressed = false;
    this.pendingEdges.echoReleased = false;
    this.pendingEdges.specialPressed = false;
    this.pendingEdges.healPressed = false;
    this.pendingEdges.reasoningPressed = false;
    this.pendingEdges.interactPressed = false;
    this.attackBufT = 0;
    this.dashBufT = 0;
    this.bashBufT = 0;
  }

  public setPaused(p: boolean): void {
    this.handoverFrameAt = null;
    this.paused = p;
    this.input.flushForModal();
    this.clearPendingEdges();
    this.emitHud();
  }

  public applySettings(partial: Partial<SaveStateV2['settings']>): void {
    this.save.settings = { ...this.save.settings, ...partial };
    this.audio.applySettings(this.save.settings);
    this.input.upKeyJump = Boolean(this.save.settings.upKeyJump);
    if (this.save.settings.qualityTier === 'low') {
      this.renderer.debug.hideParticles = true;
    } else {
      this.renderer.debug.hideParticles = false;
    }
    this.persistNow();
  }

  public persistNow(): void {
    this.save.worldFlags = Array.from(this.worldFlags);
    this.save.collectedIds = Array.from(this.collectedIds);
    this.save.growthTier = computeGrowthTierFromProgress(this.save);
    if (!this.room.isGym) {
      persistSaveToStorage(window.localStorage, this.save);
    }
  }

  public hasCharm(id: string): boolean {
    return this.save.ownedCharms.includes(id);
  }

  public cancelBossRematchIfActive(): void {
    this.rematchBossId = null;
    if (this.rematchReturnPos) {
      this.save.currentRoomId = this.rematchReturnPos.roomId;
      this.save.spawnX = this.rematchReturnPos.x;
      this.save.spawnY = this.rematchReturnPos.y;
      this.rematchReturnPos = null;
      this.persistNow();
    }
  }

  public startBossRematch(bossId: string): void {
    const bossRoom = WORLD_V2_ROOMS.find((r) => r.bossId === bossId);
    if (!bossRoom) return;
    if (!this.rematchReturnPos && !this.room.isGym) {
      this.rematchReturnPos = {
        roomId: this.save.currentRoomId,
        x: this.save.spawnX,
        y: this.save.spawnY,
      };
    }
    this.rematchBossId = bossId;
    this.rematchElapsed = 0;
    this.rematchNoHit = true;
    this.hp = this.save.maxHp;
    this.focus = this.save.maxFocus;
    this.paused = false;
    this.loadRoom(bossRoom.id, 140, Math.min(bossRoom.height - 150, 720), true);
    if (this.boss) this.boss.engaged = true;
    this.audio.releaseIntroBgm('boss');
    this.callbacks.onTransientToast(`보스 기억 재현 · ${this.boss?.name ?? bossId}`, '패링과 체간 파괴로 최단·무피격 공략에 도전하세요', '#ffe88c', 2600);
    this.emitHud();
  }

  public loadRoom(roomId: string, spawnX: number, spawnY: number, showBanner = true): void {
    // Commit any pending free-choice opportunity signals before leaving room
    this.flushPendingOpportunities();
    this.clearPendingEdges();
    this.ai.resetEpisodeBoundary();
    this.endSuggestedRoute();
    if (!roomId.startsWith('trial_seed_')) {
      this.trialMode = 'none';
      this.trialStage = null;
      this.unknownBoss = null;
      this.unknownBossEngaged = false;
    }

    this.room = getRoomV2(roomId);
    this.nestLift = false;
    this.pitRecoverT = 0;
    // Old saves can carry a spawn below the drain. Never make that point the rescue anchor.
    if (this.room.id === 'm1_pond' && spawnY >= 796) {
      spawnX = 650;
      spawnY = 668;
    }
    this.body = createKinematicBody(spawnX, spawnY);
    this.prevBodyX = spawnX;
    this.prevBodyY = spawnY;
    this.safePosX = spawnX;
    this.safePosY = spawnY;
    this.portalLockT = 0.55;
    this.tiltAngleRad = 0;
    this.crumbleStates.clear();
    this.healChannelT = 0;
    this.lastSparkUsedInRoom = false;
    this.bossDyingT = 0;
    this.bossDyingRef = null;
    this.bossCinemaT = 0;
    this.speedLineT = 0;
    this.airHangLeft = 3;
    this.duelZoom = 1.0;
    this.bash.active = false;
    this.bash.boltRef = null;
    this.bash.enemyRef = null;
    this.bash.medRef = null;
    this.roomFadeAlpha = showBanner ? 0.88 : 0.6;

    // Never overwrite player's real exploration save position during Shrine Boss Rematch!
    if (!this.room.isGym && !this.rematchBossId) {
      this.save.currentRoomId = this.room.id;
      this.save.spawnX = Math.round(spawnX);
      this.save.spawnY = Math.round(spawnY);
      if (!this.save.visitedRooms.includes(this.room.id)) {
        this.save.visitedRooms.push(this.room.id);
      }
    }

    // Clone room platforms, updrafts & waterline so Phase-2 arena shifts / crumble / moving NEVER mutate blueprint!
    this.activePlatforms = this.room.platforms.map((p) => ({ ...p }));
    this.activePlatformBases = this.room.platforms.map((p) => ({ ...p }));
    this.activeUpdrafts = (this.room.updrafts ?? []).map((u) => ({ ...u }));
    this.activeWaterY = this.room.waterY;
    this.mediums = this.room.mediums.map((m) => ({
      id: m.id,
      kind: m.kind,
      x: m.x,
      y: m.y,
      earlyAssist: m.earlyAssist,
      bellPitch: m.bellPitch,
      reflectAngle: m.reflectAngle,
      cooldown: 0,
      dashRechargedSinceGround: false,
      pulse: 0,
    }));
    this.echo.replays = [];
    this.echo.tetheredId = null;
    this.echo.secondaryTetherId = null;
    onPlayerGroundedEchoReset(this.echo, this.mediums);

    this.enemies = this.room.enemies.map((e) => spawnEnemyV2(e));
    this.enemyBolts = [];
    this.playerWaves = [];
    this.ripples = [];
    this.vfx.clearRoomFx();
    this.vfx.resetScarf(spawnX, spawnY - 20);

    // Spawn boss if not yet defeated OR actively running a Shrine Boss Rematch!
    if (this.room.bossId && (!this.save.defeatedBosses.includes(this.room.bossId) || this.rematchBossId === this.room.bossId)) {
      const bpos = this.room.bossPos ?? { x: this.room.width * 0.65, y: this.room.height * 0.55 };
      this.boss = spawnBossV2(this.room.bossId, bpos.x, bpos.y);
      if (this.bossIntrosSeen.has(this.room.bossId) || this.rematchBossId === this.room.bossId) {
        this.boss.engaged = true; // Fast retry & rematch skip intro!
      }
    } else {
      this.boss = null;
    }

    // Restore pond choreography state if revisiting m1_pond (even before whale awakens!)
    if (this.room.id === 'm1_pond') {
      if (this.worldFlags.has('pond_whale_awoke')) {
        this.whaleEyeOpenness = 1;
        this.whaleEyeAwakened = true;
        this.pondRootLiftProgress = 1;
        this.pondFirstJumpDone = true;
      } else if (this.save.firstJump.recorded) {
        this.pondFirstJumpDone = true;
        this.pondRootLiftProgress = 1;
      }
      this.applySleepingRootGeometry();
    }

    // Final 15 seconds setup (`m7_beyond_pond`)
    if (this.room.isFinalPondScene) {
      this.finalYoungSeed = {
        active: true,
        x: 680,
        y: 742,
        vx: 0,
        vy: 0,
        phase: 'waiting',
        timer: 0,
        noteRang: false,
      };
    } else {
      this.finalYoungSeed = null;
    }

    // Register Fog-of-War obstacle markers visible in this room
    this.registerVisibleObstaclesInRoom();

    this.renderer.mountRoomVisuals(this.room, this.activePlatforms);

    // Snap camera immediately to new room using the EXACT same scale formula as renderScene (0px 1-frame jump!)
    const vw = this.app.screen.width || 1280;
    const vh = this.app.screen.height || 720;
    const worldScale = this.computeBaseWorldScale(vw, vh);
    const virtW = vw / worldScale;
    const virtH = vh / worldScale;
    this.camX = Math.max(0, Math.min(Math.max(0, this.room.width - virtW), spawnX - virtW * 0.45));
    this.camY = Math.max(0, Math.min(Math.max(0, this.room.height - virtH), spawnY - virtH * 0.55));
    this.camLookAhead = 0;

    if (!this.room.isGym) {
      const bossActive = Boolean(this.boss && !this.boss.dead);
      const spec = this.getBossBgmSpec(this.room.act, 1);
      const bossTrack = bossActive ? spec.track : this.room.bgm;
      this.audio.setBgmVariantRate(bossActive ? spec.rate : 1.0);
      if (this.room.id !== 'm1_pond' || this.whaleEyeAwakened) {
        this.audio.releaseIntroBgm(bossTrack);
      } else {
        this.audio.playBgm(this.room.bgm);
      }
    }

    if (showBanner && !this.room.isGym && this.room.id !== 'm1_pond') {
      this.callbacks.onZoneBanner(this.room.act, this.room.name);
    }

    // Continuous metaphorical narrative whisper on entering a new room (suppressed when an active boss is present!)
    if (!this.room.isGym && !(this.boss && !this.boss.dead)) {
      const wKey = `room:${this.room.id}`;
      const rw = ROOM_WHISPERS_V2[this.room.id];
      if (rw && !this.seenWhispers.has(wKey)) {
        this.seenWhispers.add(wKey);
        this.callbacks.onStoryWhisper?.(rw.speaker, rw.line);
      }
    }

    // Safe post-boss tutorial for Echo Slam upon arriving in Act 1 Backside (never interrupts combat!)
    if (this.room.id === 'm1_backside' && this.hasAbility('echo_slam') && !this.worldFlags.has('tut_echo_slam') && !new URLSearchParams(window.location.search).has('skipIntro')) {
      this.triggerTutorialOnce('echo_slam');
    }

    this.persistNow();
    this.emitHud();
  }

  private registerVisibleObstaclesInRoom(): void {
    if (this.room.isGym) return;
    // Register white scar in Pond immediately as the ONE unreachable crack remembered on the first map!
    if (this.room.whiteScar) {
      const obsId = `obs_scar_${this.room.id}`;
      const existing = this.save.seenObstacles.find((o) => o.id === obsId);
      const isOpened = this.worldFlags.has(this.room.whiteScar.flag);
      if (!existing) {
        this.save.seenObstacles.push({
          roomId: this.room.id,
          id: obsId,
          label: '닿지 않는 흰 흉터',
          xRatio: this.room.whiteScar.x / this.room.width,
          yRatio: this.room.whiteScar.y / this.room.height,
          opened: isOpened,
        });
      } else {
        existing.opened = isOpened;
      }
    }
  }

  private onTick(): void {
    try {
      this.onTickInner();
    } catch (err) {
      console.error('[GameV2] Tick recovered from runtime error:', err);
      // Cleanly prune any dead bolts so gameplay resumes smoothly instead of freezing!
      this.enemyBolts = this.enemyBolts.filter((b) => Boolean(b) && b.life > 0);
    }
  }

  private onTickInner(): void {
    const now = performance.now();
    const rawDeltaMs = Math.max(0.1, now - this.lastRafMs);
    this.lastRafMs = now;
    if (this.orientationBlocked) return;
    if (this.inGame && !this.paused) {
      this.frameDeltasMs.push(rawDeltaMs);
      if (this.frameDeltasMs.length > 600) this.frameDeltasMs.shift();
    }

    const frameDt = Math.min(0.05, rawDeltaMs / 1000);
    if (!this.inGame) {
      // Idle gentle render behind title screen so the opening pond breathes live!
      this.elapsed += frameDt;
      this.renderScene(frameDt, 1);
      return;
    }

    const polled = this.pollEffectiveInput(frameDt);
    // A jump during bash must escape even when simulation time is nearly frozen.
    if (!this.paused && this.room.id === 'm1_sunken' && this.bash.active && polled.jumpPressed) {
      this.returnFromNest();
      return;
    }

    if (polled.pausePressed) {
      if (!this.paused) {
        this.setPaused(true);
        this.callbacks.onOpenPause();
      }
      return;
    }
    if (polled.mapPressed && !this.paused && !this.room.isGym) {
      this.setPaused(true);
      this.callbacks.onOpenMap(this.save);
      return;
    }
    if (polled.upgradePressed && !this.paused && !this.room.isGym && this.trialMode === 'none') {
      this.setPaused(true);
      this.callbacks.onOpenUpgrade?.(this.save);
      return;
    }

    if (this.paused) {
      this.renderScene(0, 1);
      return;
    }

    // Physics discards time beyond 50 ms per frame. Restore just that excess
    // for the visible starting cue, without advancing physics or the score.
    if (this.trialMode === 'handover') {
      if (document.hidden) return;
      if (this.handoverFrameAt !== null) {
        const extra = Math.max(0, (now - this.handoverFrameAt) / 1000 - frameDt);
        this.trialHandoverT = Math.max(0, this.trialHandoverT - extra);
      }
      this.handoverFrameAt = now;
    }

    this.save.playtimeSec += frameDt;
    if (polled.anyGameplayInput || Math.abs(this.body.vx) > 25 || !this.body.onGround) {
      this.save.activePlaytimeSec += frameDt;
      this.idleHintT = 0;
    } else {
      this.idleHintT += frameDt;
    }

    // Latch ALL one-shot edges BEFORE hitstop or fixed-timestep checks -> 0.0% input loss at 144Hz/165Hz/240Hz!
    if (polled.jumpPressed) this.pendingEdges.jumpPressed = true;
    if (polled.jumpReleased) this.pendingEdges.jumpReleased = true;
    if (polled.dashPressed) {
      this.pendingEdges.dashPressed = true;
      this.dashBufT = 0.14;
    }
    if (polled.pulsePressed) {
      this.pendingEdges.pulsePressed = true;
      this.attackBufT = 0.14;
    }
    if (polled.pulseReleased) {
      this.pendingEdges.pulseReleased = true;
      this.pendingEdges.pulseChargeSec = Math.max(this.pendingEdges.pulseChargeSec, polled.pulseChargeSec);
    }
    if (polled.echoPressed) {
      this.pendingEdges.echoPressed = true;
      this.bashBufT = 0.14;
    }
    if (polled.echoReleased) this.pendingEdges.echoReleased = true;
    if (polled.specialPressed) this.pendingEdges.specialPressed = true;
    if (polled.healPressed) this.pendingEdges.healPressed = true;
    if (polled.reasoningPressed) this.pendingEdges.reasoningPressed = true;
    if (polled.interactPressed) this.pendingEdges.interactPressed = true;

    // Hitstop freeze preserves ALL buffered inputs (Jump + Attack + Dash + Bash)!
    if (this.hitstopT > 0) {
      this.hitstopT = Math.max(0, this.hitstopT - frameDt);
      if (polled.jumpPressed) this.body.jumpBufT = this.tuning.jumpBufferTime;
      this.renderScene(frameDt * 0.15, 1);
      return;
    }

    if (this.attackBufT > 0) this.attackBufT = Math.max(0, this.attackBufT - frameDt);
    if (this.dashBufT > 0) this.dashBufT = Math.max(0, this.dashBufT - frameDt);
    if (this.bashBufT > 0) this.bashBufT = Math.max(0, this.bashBufT - frameDt);
    if (this.justDodgeSlowT > 0) this.justDodgeSlowT = Math.max(0, this.justDodgeSlowT - frameDt);
    if (this.camZoomPulse > 0) this.camZoomPulse = Math.max(0, this.camZoomPulse - frameDt * 0.24);
    if (this.roomFadeAlpha > 0) this.roomFadeAlpha = Math.max(0, this.roomFadeAlpha - frameDt * 3.8);
    if (this.speedLineT > 0) this.speedLineT = Math.max(0, this.speedLineT - frameDt);

    // Boss Cinematic Letterbox Intro (1.45s dramatic pan + title card; Space/Enter/J skips instantly!)
    if (this.bossCinemaT > 0) {
      this.bossCinemaT = Math.max(0, this.bossCinemaT - frameDt);
      if (polled.jumpPressed || polled.pulsePressed || polled.dashPressed) {
        this.bossCinemaT = 0;
        this.clearPendingEdges();
      }
      this.audio.setBgmMuffle(false);
      this.renderScene(frameDt, 1);
      this.hudEmitAccum += frameDt;
      if (this.hudEmitAccum >= 0.06 || this.bossCinemaT === 0) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
      return;
    }

    // Time dilation during Ori Bash Slingshot, Boss Defeat Finale, Just Dodge, Boss Phase Roar, Echo aiming, or Act 6 Overclock!
    const bossRoarSlow =
      this.boss !== null &&
      !this.boss.dead &&
      this.boss.state === 'phase_roar' &&
      this.boss.stateT > this.boss.stateDur - 0.34;
    const lowHp = this.hp > 0 && this.hp <= this.save.maxHp * 0.25;
    this.audio.setBgmMuffle(
      this.paused || this.bash.active || this.justDodgeSlowT > 0 || bossRoarSlow || this.bossDyingT > 0 || lowHp,
      this.bash.active ? 460 : this.justDodgeSlowT > 0 || this.bossDyingT > 0 ? 580 : 760
    );
    const timeScale =
      this.bash.active
        ? 0.07
        : this.bossDyingT > 0
          ? 0.28
          : this.justDodgeSlowT > 0
            ? 0.34
            : bossRoarSlow
              ? 0.45
              : this.echo.aiming
                ? 0.35
                : this.overclockT > 0
                  ? 0.52
                  : 1.0;
    this.accumulator += frameDt * timeScale;

    // While in Ori Bash freeze-frame, poll aim & release at real-time speed so slingshot feels ultra-responsive!
    if (this.bash.active) {
      const realBashInp: InputStateV2 = {
        ...polled,
        echoReleased: polled.echoReleased || this.pendingEdges.echoReleased,
      };
      this.updateOriBashRealtime(realBashInp, frameDt);
      if (!this.bash.active) {
        this.pendingEdges.echoPressed = false;
        this.pendingEdges.echoReleased = false;
      }
    }

    let steps = 0;
    let frameInput: InputStateV2 = {
      ...polled,
      jumpPressed: this.pendingEdges.jumpPressed,
      jumpReleased: this.pendingEdges.jumpReleased,
      dashPressed: this.pendingEdges.dashPressed || this.dashBufT > 0,
      pulsePressed: this.pendingEdges.pulsePressed || this.attackBufT > 0,
      pulseReleased: this.pendingEdges.pulseReleased,
      pulseChargeSec: this.pendingEdges.pulseReleased
        ? Math.max(polled.pulseChargeSec, this.pendingEdges.pulseChargeSec)
        : polled.pulseChargeSec,
      echoPressed: this.pendingEdges.echoPressed || this.bashBufT > 0,
      echoReleased: this.pendingEdges.echoReleased,
      specialPressed: this.pendingEdges.specialPressed,
      healPressed: this.pendingEdges.healPressed,
      reasoningPressed: this.pendingEdges.reasoningPressed,
      interactPressed: this.pendingEdges.interactPressed,
    };
    while (this.accumulator >= FIXED_DT && steps < 8) {
      this.fixedStep(frameInput, FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
      if (steps === 1) {
        // Consume latched one-shot edges ONLY once an actual physics substep has processed them!
        this.pendingEdges.jumpPressed = false;
        this.pendingEdges.jumpReleased = false;
        this.pendingEdges.dashPressed = false;
        this.pendingEdges.pulsePressed = false;
        this.pendingEdges.pulseReleased = false;
        this.pendingEdges.pulseChargeSec = 0;
        this.pendingEdges.echoPressed = false;
        this.pendingEdges.echoReleased = false;
        this.pendingEdges.specialPressed = false;
        this.pendingEdges.healPressed = false;
        this.pendingEdges.reasoningPressed = false;
        this.pendingEdges.interactPressed = false;
      }
      // Consume one-shot edge triggers after first physics substep!
      frameInput = {
        ...frameInput,
        jumpPressed: false,
        jumpReleased: false,
        dashPressed: false,
        pulsePressed: false,
        pulseReleased: false,
        echoPressed: false,
        echoReleased: false,
        specialPressed: false,
        healPressed: false,
        reasoningPressed: false,
        interactPressed: false,
        mapPressed: false,
        pausePressed: false,
      };
    }

    const alpha = Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
    this.renderScene(frameDt, alpha);

    this.hudEmitAccum += frameDt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private pollEffectiveInput(dt: number): InputStateV2 {
    const live = this.input.poll(dt);

    // 1. Final Chapter Independence Handover: player controls are locked while the seed looks back!
    if (this.trialMode === 'handover') {
      return {
        ...live,
        moveX: 0,
        moveY: 0,
        aimActive: false,
        jumpHeld: false,
        jumpPressed: false,
        jumpReleased: false,
        dashPressed: false,
        pulseHeld: false,
        pulsePressed: false,
        pulseReleased: false,
        pulseChargeSec: 0,
        echoHeld: false,
        echoPressed: false,
        echoReleased: false,
        specialPressed: false,
        healPressed: false,
        reasoningPressed: false,
        interactPressed: false,
        anyGameplayInput: false,
      };
    }

    // 2. Final Chapter Independence Running: 100% AUTONOMOUS AI CONTROL (ZERO player override, ZERO dropped edges!)
    if (this.trialMode === 'running') {
      const a = this.aiAutonomousAction;
      const jp = this.aiPendingJumpEdge;
      const dp = this.aiPendingDashEdge;
      const ap = this.aiPendingAttackEdge;
      const bp = this.aiPendingBashEdge;
      const jr = this.prevAiJumpHeld && !a.jumpHeld;
      this.aiPendingJumpEdge = false;
      this.aiPendingDashEdge = false;
      this.aiPendingAttackEdge = false;
      this.aiPendingBashEdge = false;
      this.prevAiJumpHeld = a.jumpHeld;
      return {
        ...live,
        moveX: a.moveX,
        moveY: a.downPogo ? 1 : 0,
        aimX: a.moveX,
        aimY: a.downPogo ? 1 : 0,
        aimActive: false,
        jumpHeld: a.jumpHeld,
        jumpPressed: jp,
        jumpReleased: jr,
        dashPressed: dp,
        pulseHeld: ap,
        pulsePressed: ap,
        pulseReleased: false,
        pulseChargeSec: 0,
        echoHeld: false,
        echoPressed: bp,
        echoReleased: false,
        specialPressed: false,
        healPressed: false,
        reasoningPressed: false,
        interactPressed: false,
        anyGameplayInput: true,
      };
    }

    // 3. Act 7 Partial Autonomy ("자아 · 부분 자율"): takes over smoothly when player pauses input > 0.35s!
    const isAct7AutoAllowed = this.partialAutonomyEnabled && this.trialMode === 'none' && !this.scriptedInput;
    if (isAct7AutoAllowed) {
      if (live.anyGameplayInput) {
        this.endSuggestedRoute();
        if (this.ai.visual.isPartialAssist) this.clearAutoCommands();
        this.playerIdleForAutoT = 0;
        this.ai.visual.isPartialAssist = false;
      } else {
        this.playerIdleForAutoT += dt;
        if (this.playerIdleForAutoT >= 0.35) {
          this.ai.visual.isPartialAssist = true;
          const a = this.aiAutonomousAction;
          const jp = this.aiPendingJumpEdge;
          const dp = this.aiPendingDashEdge;
          const ap = this.aiPendingAttackEdge;
          const bp = this.aiPendingBashEdge;
          const jr = this.prevAiJumpHeld && !a.jumpHeld;
          this.aiPendingJumpEdge = false;
          this.aiPendingDashEdge = false;
          this.aiPendingAttackEdge = false;
          this.aiPendingBashEdge = false;
          this.prevAiJumpHeld = a.jumpHeld;
          return {
            ...live,
            moveX: a.moveX,
            moveY: a.downPogo ? 1 : 0,
            jumpHeld: a.jumpHeld,
            jumpPressed: jp,
            jumpReleased: jr,
            dashPressed: dp,
            pulseHeld: ap,
            pulsePressed: ap,
            pulseReleased: false,
            echoPressed: bp,
            anyGameplayInput: true,
          };
        }
      }
    } else {
      this.playerIdleForAutoT = 0;
      this.ai.visual.isPartialAssist = false;
    }

    if (!this.scriptedInput) return live;
    return { ...live, ...this.scriptedInput };
  }

  private buildSolidRects(): SolidRect[] {
    const rects: SolidRect[] = [];
    for (let i = 0; i < this.activePlatforms.length; i++) {
      const p = this.activePlatforms[i];
      if (p.openWhenFlag && this.worldFlags.has(p.openWhenFlag)) continue;
      if (p.appearWhenFlag && !this.worldFlags.has(p.appearWhenFlag)) continue;
      if (p.kind === 'hazard_bramble' || p.kind === 'fake_mirage') continue;
      if (p.kind === 'crumble' && this.crumbleStates.get(i)?.state === 'broken') continue;
      if (p.kind === 'phase_mirror' && this.hasAbility('mirror_generalize') && this.body.dashT > 0) continue;
      rects.push({
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        oneway: p.kind === 'oneway' || p.kind === 'moving' || p.kind === 'sleeping_root' || p.kind === 'crumble',
        noDropThrough: p.kind === 'moving' || p.kind === 'sleeping_root',
        slopeLeftY: p.slopeLeftY,
        slopeRightY: p.slopeRightY,
      });
    }
    // Active jump/dash Echo replays form generous 140px solid glowing springboard platforms!
    for (const r of this.echo.replays) {
      if (r.kind === 'jump' || r.kind === 'dash') {
        rects.push({
          x: r.x - 70,
          y: r.y + r.currentOffsetY + 2,
          w: 140,
          h: 22,
          oneway: true,
        });
      }
    }
    // Boss Arena Combat Seal: prevent accidental knockback outside exits while actively fighting a boss!
    if (this.boss && !this.boss.dead && this.boss.engaged) {
      rects.push({ x: 0, y: 0, w: 36, h: this.room.height, oneway: false });
      rects.push({ x: this.room.width - 36, y: 0, w: 36, h: this.room.height, oneway: false });
    }
    if (this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged && this.trialStage) {
      rects.push({ x: this.trialStage.arenaStartX - 28, y: 0, w: 28, h: this.room.height, oneway: false });
      rects.push({ x: this.room.width - 40, y: 0, w: 40, h: this.room.height, oneway: false });
    }
    return rects;
  }

  private fixedStep(inp: InputStateV2, dt: number): void {
    this.elapsed += dt;
    this.prevBodyX = this.body.x;
    this.prevBodyY = this.body.y;

    // Catch a tap across the full ledge, including overhanging feet and the first
    // few frames after walking off. Keep the scripted ride out of training.
    if (this.room.id === 'm1_sunken') {
      const b = this.body;
      if (!this.nestLift && inp.jumpPressed && b.x >= 125 && b.x <= 540 && b.y <= 635) {
        this.nestLift = true;
        this.bash.active = false;
        this.echo.aiming = false;
        this.ai.resetEpisodeBoundary();
        this.vfx.spawnRing(b.x, b.y, 50, 0x9cf0e6, 0.4, 3);
        this.audio.playDropletNote(2, 0.85);
      }
      if (this.nestLift) {
        b.onGround = false;
        b.vx = 0;
        b.vy = -850;
        b.x += Math.max(-950 * dt, Math.min(950 * dt, 300 - b.x));
        b.y += b.vy * dt;
        if (b.y <= 70) this.returnFromNest();
        return;
      }
    }

    if (this.portalLockT > 0) this.portalLockT = Math.max(0, this.portalLockT - dt);
    if (this.invulnT > 0) this.invulnT = Math.max(0, this.invulnT - dt);
    if (this.justDodgeCritT > 0) this.justDodgeCritT = Math.max(0, this.justDodgeCritT - dt);
    if (this.justDodgeCd > 0) this.justDodgeCd = Math.max(0, this.justDodgeCd - dt);

    // Boss Defeat Cinematic Slow-Mo Finale (0.85s cascading shards -> final bloom!)
    if (this.bossDyingT > 0 && this.bossDyingRef) {
      const b = this.bossDyingRef;
      this.bossDyingT -= dt * 3.4; // Scaled cleanly against 0.28x slow-mo so total real duration is ~0.85s!
      this.bossDyingBurstAccum += dt * 3.4;
      b.hitFlash = 0.14;
      if (this.bossDyingBurstAccum >= 0.17) {
        this.bossDyingBurstAccum = 0;
        const ox = b.x + (Math.random() - 0.5) * b.radius * 1.1;
        const oy = b.y + (Math.random() - 0.5) * b.radius * 0.9;
        this.vfx.spawnShards(ox, oy, 10, b.accent);
        this.vfx.spawnImpactFlare(ox, oy, 0xffffff, 130, Math.random() * Math.PI, true);
        this.vfx.spawnRing(ox, oy, 145, b.accent, 0.36, 4);
        this.triggerShake(9.5, 0.22);
        this.audio.playSfx('shell_crack', 0.12, 0.9, true);
        this.audio.triggerHaptic('heavy');
      }
      if (this.bossDyingT <= 0) {
        this.bossDyingT = 0;
        this.bossDyingRef = null;
        this.onBossDefeated(b);
      }
    }

    // Track rematch speedrun timer
    if (this.rematchBossId && this.boss && !this.boss.dead && this.boss.engaged) {
      this.rematchElapsed += dt;
    }

    // Subtle low-HP heartbeat cue (HP <= 25%)
    if (this.hp > 0 && this.hp <= this.save.maxHp * 0.25 && this.respawningT <= 0) {
      this.lowHpBeatT -= dt;
      if (this.lowHpBeatT <= 0) {
        this.lowHpBeatT = 1.18;
        this.audio.playLowHpHeartbeat();
      }
    } else {
      this.lowHpBeatT = 0;
    }
    if (this.attackCd > 0) this.attackCd = Math.max(0, this.attackCd - dt);
    if (this.attackAnimT > 0) this.attackAnimT = Math.max(0, this.attackAnimT - dt);
    if (this.attackComboResetT > 0) {
      this.attackComboResetT = Math.max(0, this.attackComboResetT - dt);
      if (this.attackComboResetT <= 0) this.attackComboStep = 0;
    }
    if (this.specialCd > 0) this.specialCd = Math.max(0, this.specialCd - dt);
    if (this.overclockT > 0) this.overclockT = Math.max(0, this.overclockT - dt);
    if (this.overclockCd > 0) this.overclockCd = Math.max(0, this.overclockCd - dt);
    if (this.waterEmergingT > 0) this.waterEmergingT = Math.max(0, this.waterEmergingT - dt);
    if (this.shakeT > 0) this.shakeT = Math.max(0, this.shakeT - dt);
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }

    if (this.respawningT > 0) {
      this.respawningT -= dt;
      if (this.respawningT <= 0) {
        this.completeFastRespawn();
      }
      return;
    }

    if (this.pitRecoverT > 0) {
      this.pitRecoverT -= dt;
      this.body.vx *= 0.85;
      this.body.vy *= 0.85;
      if (this.pitRecoverT <= 0) {
        this.body.x = this.safePosX;
        this.body.y = this.safePosY - 4;
        this.body.vx = 0;
        this.body.vy = -120;
        this.invulnT = 1.1;
        this.vfx.spawnRing(this.body.x, this.body.y - 16, 68, 0x9cf0e6, 0.36, 3);
        this.audio.playSfx('echo_bell', 0.08, 0.6);
      }
      return;
    }

    // Update moving & crumbling platforms WITH TRUE PLAYER CARRY (zero slipping off moving islands!)
    for (let i = 0; i < this.activePlatforms.length; i++) {
      const p = this.activePlatforms[i];
      const base = this.activePlatformBases[i] ?? this.room.platforms[i];
      if (p.kind === 'moving' && base) {
        const oldX = p.x;
        const oldY = p.y;
        const sp = p.moveSpeed ?? 1.4;
        if (p.moveX) p.x = base.x + Math.sin(this.elapsed * sp) * p.moveX;
        if (p.moveY) p.y = base.y + Math.sin(this.elapsed * sp) * p.moveY;
        const mdx = p.x - oldX;
        const mdy = p.y - oldY;
        if (
          (mdx !== 0 || mdy !== 0) &&
          this.body.onGround &&
          this.body.x + 18 > oldX &&
          this.body.x - 18 < oldX + p.w &&
          Math.abs(this.body.y - oldY) <= 12
        ) {
          this.body.x += mdx;
          this.body.y += mdy;
        }
      } else if (p.kind === 'crumble' && base) {
        let cs = this.crumbleStates.get(i);
        if (!cs) {
          cs = { state: 'idle', timer: 0 };
          this.crumbleStates.set(i, cs);
        }
        if (cs.state === 'idle') {
          p.x = base.x;
          p.y = base.y;
          if (
            this.body.onGround &&
            this.body.x >= p.x - 10 &&
            this.body.x <= p.x + p.w + 10 &&
            Math.abs(this.body.y - p.y) < 12
          ) {
            cs.state = 'shaking';
            cs.timer = 0.62;
            this.audio.playSfx('step_stone', 0.08, 0.72);
          }
        } else if (cs.state === 'shaking') {
          cs.timer -= dt;
          p.x = base.x + Math.sin(this.elapsed * 72) * 3.5;
          p.y = base.y + Math.cos(this.elapsed * 58) * 1.5;
          if (cs.timer <= 0) {
            cs.state = 'broken';
            cs.timer = 2.6;
            p.x = base.x;
            p.y = -9999; // Moves visual & solid cleanly out of play while shattered!
            this.audio.playSfx('shell_crack', 0.06, 0.9);
            this.vfx.spawnShards(base.x + base.w * 0.5, base.y + 10, 14, 0xd8e8ff);
            this.triggerShake(4.5, 0.14);
          }
        } else if (cs.state === 'broken') {
          cs.timer -= dt;
          if (cs.timer <= 0) {
            cs.state = 'idle';
            cs.timer = 0;
            p.x = base.x;
            p.y = base.y;
            this.vfx.spawnRing(base.x + base.w * 0.5, base.y + 8, 52, 0xb8ecff, 0.3, 2.2);
          }
        }
      }
    }

    // Updraft check (uses live activeUpdrafts including Boss Phase-2 ignited thermal chimneys!)
    let updraftForce = 0;
    for (const u of this.activeUpdrafts) {
      if (this.body.x > u.x && this.body.x < u.x + u.w && this.body.y > u.y && this.body.y < u.y + u.h) {
        // The return current must let players land and explore the nest.
        updraftForce = this.room.id === 'm1_sunken' ? 0 : u.power;
      }
    }

    const wasOnGround = this.body.onGround;
    const prevFacing = this.body.facing;
    this.preStepFacing = prevFacing;
    const prevVx = this.body.vx;
    const solids = this.buildSolidRects();

    // 3-Button Priority Bud Bounce BEFORE stepBodyFixed so mid-air Jump near a flower bud
    // bounces off the bud FIRST without wasting your double-jump (and refills both double-jump & dash)!
    let consumedJumpForBud = false;
    if (!this.body.onGround && inp.jumpPressed) {
      const nearBud = this.findNearestBud(160);
      if (nearBud && nearBud.cooldown <= 0) {
        this.triggerBudResonance(nearBud, 'jump', inp.moveX);
        consumedJumpForBud = true;
      }
    }

    // Fixed 120Hz kinematic step (Dash + Wall-Jump enabled right from second 1 for razor-sharp 3-button feel!)
    const events = stepBodyFixed(
      this.body,
      {
        moveX: inp.moveX,
        moveY: inp.moveY,
        jumpHeld: inp.jumpHeld,
        jumpPressed: consumedJumpForBud ? false : inp.jumpPressed,
        jumpReleased: inp.jumpReleased,
        dashPressed: inp.dashPressed,
        canDoubleJump: true,
        canWallJump: true,
        canDash: true,
        canGlide: true,
        canResidualWall: true,
        phaseShiftActive: this.body.dashT > 0,
        updraftForce,
      },
      solids,
      this.tuning,
      dt
    );

    // Forgiving Direct-Touch Bud Spring: grazing right through a flower bud mid-air auto-bounces & refills dash/jump!
    if (!this.body.onGround && !consumedJumpForBud) {
      const directBud = this.findNearestBud(48);
      if (directBud && directBud.cooldown <= 0 && this.body.vy > -180) {
        this.triggerBudResonance(directBud, 'touch', inp.moveX);
      }
    }

    // Consume dashBufT when dash fires!
    if (events.dashed) this.dashBufT = 0;

    // Tactile reverse-turn skid dust puff on ground & wall-slide friction sparks!
    if (this.body.onGround && Math.abs(prevVx) > 220 && Math.sign(inp.moveX) !== 0 && Math.sign(inp.moveX) !== Math.sign(prevVx)) {
      this.vfx.spawnBurst(this.body.x, this.body.y - 2, 4, 0xbef5ee, 35, 110, 2.8, 0.22, 120, false);
    }
    if (!this.body.onGround && this.body.wallDir !== 0 && this.body.vy > 40 && Math.floor(this.elapsed * 24) % 3 === 0) {
      this.vfx.spawnBurst(this.body.x + this.body.wallDir * 12, this.body.y - 16, 1, 0xbef8ff, 15, 55, 2.2, 0.18, 80, false);
    }

    // Track active opportunity zone (unified with boss phase oppId during active boss battles!)
    this.activeZoneOppId = null;
    if (this.boss && !this.boss.dead && this.boss.engaged) {
      this.activeZoneOppId = `opp_${this.boss.id}_p${this.boss.phase}`;
    } else {
      for (const oz of this.room.opportunities) {
        if (
          this.body.x >= oz.x &&
          this.body.x <= oz.x + oz.w &&
          this.body.y >= oz.y &&
          this.body.y <= oz.y + oz.h
        ) {
          this.activeZoneOppId = oz.oppId;
        }
      }
    }

    // Jump events & first-jump recording (jump cancels lingering attack recovery for razor-sharp flow!)
    if (events.jumped) {
      this.attackCd = Math.min(this.attackCd, 0.04);
      this.squashX = 0.82;
      this.squashY = 1.22;
      this.airStartFacing = this.body.facing;
      this.airTurnedThisJump = false;
      this.lastAirTargetId = null;
      this.audio.playSfx('jump_takeoff', 0.08, 0.75);
      // Tactile takeoff dust puff (or glowing ring for air double-jump!)
      if (events.jumped === 'ground') {
        this.vfx.spawnBurst(this.body.x, this.body.y - 2, 6, 0xbef5ee, 40, 125, 2.8, 0.24, 140, false);
      } else {
        this.vfx.spawnRing(this.body.x, this.body.y - 4, 34, 0x9cf0e6, 0.22, 2.2);
      }

      // Imprint jump for Echo ("되울림")
      recordImprint(this.echo, 'jump', this.body.facing, -1, 0.85, this.elapsed);
      this.callbacks.onPracticeAction?.(events.jumped === 'wall' ? 'wall_jump' : 'jump');

      // Check momentum-preserved post-dash leap!
      if (this.elapsed - this.lastDashAt <= 0.32 && Math.abs(this.body.vx) > this.tuning.maxRunSpeed * 0.88) {
        this.postDashJumpActive = true;
        this.addContextSignal(this.activeZoneOppId, 'gem_momentum_leap', true, 'gem');
      }

      // First 90s: record very first jump vector in m1_pond!
      if (this.room.id === 'm1_pond' && !this.save.firstJump.recorded && !this.currentJumpRecordPending) {
        this.currentJumpRecordPending = true;
        this.firstJumpStartX = this.body.x;
        this.firstJumpStartAt = this.elapsed;
        this.firstJumpLaunchVx = this.body.vx;
        this.firstJumpLaunchVy = this.body.vy;
        this.pondFirstJumpDone = true;
        this.audio.playDropletNote(1, 0.95);
        this.spawnWaterRipple(this.body.x, this.room.waterY ?? 796, 85, 0xa8f4ff);
      }

      if (events.residualWallBounce) {
        this.vfx.spawnRing(this.body.x, this.body.y - 20, 46, 0x8ef5ff, 0.28, 3);
        this.audio.playSfx('echo_launch', 0.08, 0.65);
      }
    }

    // Track mid-air direction reversal (Gem movement habit!)
    if (!this.body.onGround && this.body.facing !== prevFacing && this.body.facing !== this.airStartFacing) {
      this.airTurnedThisJump = true;
    }

    // Dash events (dash cancels attack recovery cleanly!)
    if (events.dashed) {
      this.attackCd = Math.min(this.attackCd, 0.03);
      this.lastDashAt = this.elapsed;
      this.dashStartX = this.body.x;
      this.dashedPastEnemyId = null;
      this.squashX = 1.28;
      this.squashY = 0.78;
      this.audio.playSfx('dash_whoosh', 0.09, 0.88);
      this.callbacks.onPracticeAction?.('dash');
      this.vfx.spawnAfterimage(this.body.x, this.body.y - 20, this.body.facing, this.getDominantColor(), 20, 0.22);
      recordImprint(this.echo, 'dash', this.body.dashDirX, this.body.dashDirY, 0.9, this.elapsed);
      // Record Claude retreat spacing ONLY in active combat spacing (never plain pacifist movement!)
      if (this.elapsed - this.lastAttackAt <= 1.25 || inp.pulseHeld) {
        const near = this.findNearestThreat(240);
        if (near && (near.x - this.body.x) * this.body.dashDirX < -20) {
          this.addContextSignal(near.oppId ?? this.activeZoneOppId, 'claude_retreat_spacing');
        }
      }
    }

    // Check if player genuinely dashed ACROSS an enemy (true pass-through!) OR through a flower bud
    if (this.body.dashT > 0) {
      for (const e of this.enemies) {
        if (
          !e.dead &&
          Math.hypot(e.x - this.body.x, e.y - (this.body.y - 20)) < 68 &&
          (this.dashStartX - e.x) * (this.body.x - e.x) <= 0
        ) {
          this.dashedPastEnemyId = e.id;
        }
      }
      const touchedBud = this.findNearestBud(95);
      if (touchedBud && touchedBud.cooldown <= 0) {
        this.triggerBudResonance(touchedBud, 'dash', inp.moveX);
      }
    }

    // Landing events
    if (!wasOnGround && this.body.onGround) {
      const wasSlamming = this.body.slamming;
      this.lastLandAt = this.elapsed;
      this.postDashJumpActive = false;
      this.body.slamming = false;
      this.airHangLeft = 3;
      onPlayerGroundedEchoReset(this.echo, this.mediums);

      // ORI METEOR SPIRIT SMASH! Landing from ↓+J plunge unleashes a thunderous radial ground shockwave!
      if (wasSlamming) {
        const sx = this.body.x;
        const sy = this.body.y - 6;
        this.audio.playSfx('slam_boom', 0.04, 1.0, true);
        this.audio.playBreakShatter();
        this.audio.triggerHaptic('break');
        this.camZoomPulse = Math.max(this.camZoomPulse, 0.032);
        this.speedLineT = Math.max(this.speedLineT, 0.22);
        this.triggerShake(9.5, 0.24);
        this.vfx.spawnImpactFlare(sx, sy, this.getDominantColor(), 145, 0, true);
        this.vfx.spawnRing(sx, sy, 155, this.getDominantColor(), 0.36, 4.8);
        this.vfx.spawnShards(sx, sy - 6, 16, this.getDominantColor());
        if (!this.save.settings.flashReduction) this.vfx.triggerFlash(this.getDominantColor(), 0.16);
        this.performMeleeHitbox(sx, sy - 14, 152, 34, 'slam');
      }

      // Update jump imprint with true observed jump height!
      const jumpedH = Math.max(0, this.body.jumpStartY - this.body.peakYThisJump);
      if (jumpedH > 18) {
        const str = Math.max(0.45, Math.min(1.0, jumpedH / 106));
        recordImprint(this.echo, 'jump', this.body.facing, -1, str, this.elapsed);
      }

      // Finalize very first jump recording with full trajectory metrics for both Pond reflection AND Final 15s!
      if (this.currentJumpRecordPending && this.room.id === 'm1_pond') {
        this.currentJumpRecordPending = false;
        const dxJump = Math.round(this.body.x - this.firstJumpStartX);
        const durSec = Number(Math.max(0.16, this.elapsed - this.firstJumpStartAt).toFixed(2));
        this.save.firstJump = {
          recorded: true,
          dirX: dxJump < -12 ? -1 : dxJump > 12 ? 1 : this.body.facing,
          heightPx: Math.round(Math.max(36, jumpedH)),
          vx: Math.round(Math.abs(this.firstJumpLaunchVx) > 20 ? this.firstJumpLaunchVx : dxJump / Math.max(0.2, durSec)),
          vy: Math.round(this.firstJumpLaunchVy || -620),
          dx: dxJump,
          durationSec: durSec,
          clearedFirstLedge: this.body.x >= 434 && this.body.y <= 674,
        };
        // Trigger underwater reflection delayed mimic!
        this.pondReflectTimer = 0.34;
        this.pondReflectHeight = Math.max(48, jumpedH);
        this.persistNow();
      }

      if (events.landedImpactVy > 220) {
        this.squashX = 1.22;
        this.squashY = 0.8;
        const surf = this.getSurfaceUnderFoot();
        this.audio.playFootstep(surf);
        if (surf === 'water' || (this.room.waterY && Math.abs(this.body.y - this.room.waterY) < 28)) {
          this.spawnWaterRipple(this.body.x, this.room.waterY ?? this.body.y, 75, 0xa8f4ff);
        }
        // Heavy anchor landing near threat (GP context)
        const nearThreat = this.findNearestThreat(140);
        if (nearThreat && events.landedImpactVy > 460 && Math.abs(this.body.vx) < 120) {
          this.addContextSignal(nearThreat.oppId ?? this.activeZoneOppId, 'gp_anchor_landing');
        }
      }

      // Update safe respawn anchor ONLY when firmly grounded on a real non-abyss platform, inset from cliff edges!
      this.tryRecordSafeAnchor();
    }

    // Footstep cadence on ground
    if (this.body.onGround && Math.abs(this.body.vx) > 65) {
      this.stepAccum += Math.abs(this.body.vx) * dt;
      if (this.stepAccum >= 92) {
        this.stepAccum = 0;
        const surf = this.getSurfaceUnderFoot();
        this.audio.playFootstep(surf);
        if (surf === 'water') {
          this.spawnWaterRipple(this.body.x, this.body.y, 44, 0xb8f6ff);
        }
      }
    }

    // Handle Common Light Pulse (`J` / Left Click) — INSTANT tap + hold-charge release!
    this.pulseHoldChargeVisual = inp.pulseHeld ? Math.min(1, inp.pulseChargeSec / 0.55) : 0;
    if (inp.pulsePressed && this.attackCd <= 0) {
      this.attackBufT = 0;
      this.fireCommonPulseInstant(inp);
    }
    if (inp.pulseReleased && inp.pulseChargeSec >= 0.34) {
      this.fireChargedDirectionalWave(inp);
    }

    // Focus Mend Healing (`H` / `V` / Mobile Heal Pill: 35 Focus -> +34 HP over 0.46s luminous cocoon!)
    const healCost = 35;
    if (
      inp.healPressed &&
      this.healChannelT <= 0 &&
      this.hp < this.save.maxHp &&
      this.focus >= healCost &&
      this.body.onGround &&
      this.body.dashT <= 0 &&
      this.respawningT <= 0
    ) {
      this.healChannelT = this.healChannelDur;
      this.audio.playSfx('echo_bell', 0.05, 0.55);
      this.vfx.spawnRing(this.body.x, this.body.y - 20, 56, 0x7effc6, 0.34, 2.6);
    }
    if (this.healChannelT > 0) {
      // Jumping, dashing, or swinging immediately cancels heal cleanly without wasting Focus!
      if (!this.body.onGround || inp.jumpPressed || inp.dashPressed || inp.pulsePressed || this.body.dashT > 0) {
        this.healChannelT = 0;
      } else {
        this.body.vx *= 0.72;
        this.healChannelT -= dt;
        if (Math.random() < 0.45) {
          this.vfx.spawnBurst(this.body.x + (Math.random() - 0.5) * 28, this.body.y - 8, 1, 0x7effc6, 30, 95, 3.2, 0.32, -160, false);
        }
        if (this.healChannelT <= 0) {
          this.healChannelT = 0;
          this.focus = Math.max(0, this.focus - healCost);
          const healAmt = 34;
          this.hp = Math.min(this.save.maxHp, this.hp + healAmt);
          this.audio.playHealShimmer();
          this.callbacks.onPracticeAction?.('parry_or_heal');
          this.audio.triggerHaptic('medium');
          this.vfx.spawnImpactFlare(this.body.x, this.body.y - 22, 0x7effc6, 112, 0, true);
          this.vfx.spawnRing(this.body.x, this.body.y - 22, 92, 0x7effc6, 0.36, 3.6);
          this.vfx.spawnBurst(this.body.x, this.body.y - 22, 16, 0xb8ffdf, 70, 220, 4, 0.42);
          this.vfx.spawnDamageNumber(this.body.x, this.body.y - 42, `+${healAmt} 회복`, '#7effc6', true);
          this.emitHud();
        }
      }
    }

    // Post-Awakening `K` signature extension (unlocked only after Act 2 water emergence!)
    if (inp.specialPressed && this.save.growthTier >= 4 && this.specialCd <= 0) {
      this.fireLineageExtension();
    }

    // Act 6 Reasoning Overclock (`R`)
    if (inp.reasoningPressed && this.hasAbility('reasoning_cross') && this.overclockCd <= 0 && this.focus >= 30) {
      this.focus -= 30;
      this.overclockT = 3.2;
      this.overclockCd = 8.0;
      this.audio.playSfx('echo_bell', 0.04, 1.0, true);
      this.vfx.spawnRing(this.body.x, this.body.y - 20, 140, 0x9ed8ff, 0.45, 3);
    }

    // Signature Ori BASH Slingshot (`F` / Right-Click / Gamepad RB works from Act 1 on Bolts, Buds & Enemies!)
    if (!this.bash.active && inp.echoPressed && this.tryStartOriBash(inp)) {
      this.bashBufT = 0;
      // Entered dramatic time-freeze slingshot!
    } else if (!this.bash.active) {
      // Fallback ranged Echo ("되울림") when no immediate Bash anchor is in reach
      this.handleEchoControls(inp, dt);
    }

    // Update Echo replays & player interlock interactions
    stepEchoSystem(this.echo, this.mediums, dt);
    this.processEchoReplayInteractions(dt);

    // Update Player Waves & Combat Hits
    this.updatePlayerWaves(dt);

    // Update Enemies & Boss
    updateEnemiesV2(
      this.enemies,
      this.enemyBolts,
      this.activePlatforms,
      this.body.x,
      this.body.y,
      dt,
      () => {
        this.lastEnemyTelegraphAt = this.elapsed;
        this.audio.playSfx('danger_telegraph', 0.06, 0.72, true);
      }
    );

    if (this.boss && !this.boss.dead && this.boss.hp > 0 && this.bossDyingT <= 0) {
      if (!this.boss.engaged && Math.abs(this.body.x - this.boss.x) < 760) {
        this.boss.engaged = true;
        const firstSight = !this.bossIntrosSeen.has(this.boss.id);
        this.bossIntrosSeen.add(this.boss.id);
        const spec = this.getBossBgmSpec(this.room.act, this.boss.phase);
        this.audio.setBgmVariantRate(spec.rate);
        this.audio.releaseIntroBgm(spec.track);
        this.vfx.spawnRing(this.boss.x, this.boss.y, 240, this.boss.accent, 0.65, 5);
        this.vfx.spawnImpactFlare(this.boss.x, this.boss.y, this.boss.accent, 180, 0, true);
        this.audio.playBreakShatter();
        this.triggerShake(9, 0.35);
        if (firstSight && !new URLSearchParams(window.location.search).has('skipIntro')) {
          // Dramatic 1.45s Letterbox Boss Cinema Intro!
          this.bossCinemaT = this.bossCinemaDur;
          this.speedLineT = 0.4;
          this.emitHud();
        } else {
          this.callbacks.onTransientToast(this.boss.name, this.boss.subtitle, '#ffd68a', 2600);
        }
      }
      updateBossV2(
        this.boss,
        this.enemyBolts,
        this.body.x,
        this.body.y,
        this.room.width,
        this.room.height,
        dt,
        (cue, bx, by) => {
          if (cue === 'telegraph') {
            this.lastEnemyTelegraphAt = this.elapsed;
            this.audio.playSfx('danger_telegraph', 0.05, 0.9, true);
            this.vfx.spawnRing(bx, by, 78, 0xffe48a, 0.36, 3.2);
          } else if (cue === 'slam') {
            this.audio.playSfx('slam_boom', 0.06, 0.95, true);
            this.triggerShake(9.5, 0.28);
            this.camZoomPulse = Math.max(this.camZoomPulse, 0.024);
            this.speedLineT = Math.max(this.speedLineT, 0.18);
            this.vfx.spawnRing(bx, by, 145, 0x86ecff, 0.38, 4.8);
            this.vfx.spawnShards(bx, by - 6, 12, 0x9cf0e6);
          } else if (cue === 'laser') {
            this.audio.playSfx('claude_nova', 0.05, 1.0, true);
            this.triggerShake(8.5, 0.35);
            this.camZoomPulse = Math.max(this.camZoomPulse, 0.03);
            this.speedLineT = Math.max(this.speedLineT, 0.28);
            this.vfx.spawnImpactFlare(bx, by, 0xffffff, 155, 0, true);
          } else if (cue === 'rush_beat') {
            this.audio.playSfx('dash_whoosh', 0.08, 1.0, true);
            this.triggerShake(6.5, 0.16);
            this.vfx.spawnRing(bx, by, 96, this.boss?.accent ?? 0xffe48a, 0.28, 3.5);
          } else if (cue === 'inhale') {
            this.vfx.spawnRing(bx, by, 145, 0x72d8ff, 0.5, 2.8);
          } else if (cue === 'phase_roar') {
            // Clear hostile clutter in-place (NEVER replace enemyBolts mid-iteration!)
            for (const eb of this.enemyBolts) {
              if (!eb.reflected) eb.life = 0;
            }
            this.audio.playSfx('slam_boom', 0.04, 1.0, true);
            this.audio.playBreakShatter();
            this.audio.triggerHaptic('break');
            if (this.boss) {
              const p2Spec = this.getBossBgmSpec(this.room.act, this.boss.phase);
              this.audio.setBgmVariantRate(p2Spec.rate);
            }
            this.triggerShake(11, 0.45);
            this.camZoomPulse = Math.max(this.camZoomPulse, 0.044);
            this.speedLineT = Math.max(this.speedLineT, 0.45);
            const acc = this.boss?.accent ?? 0xffe48a;
            this.vfx.spawnImpactFlare(bx, by, acc, 175, 0, true);
            this.vfx.spawnRing(bx, by, 240, 0xffffff, 0.58, 5.5);
            if (!this.save.settings.flashReduction) this.vfx.triggerFlash(acc, 0.28);
            // Gentle safe pushback if right next to boss during roar (zero damage)
            const pushDx = this.body.x - bx;
            if (Math.abs(pushDx) < 220) {
              this.body.vx = (pushDx >= 0 ? 1 : -1) * 320;
            }
            if (this.boss) {
              if (this.boss.phase >= 2 && !this.boss.phase2TerrainTriggered) {
                this.applyBossPhase2ArenaShift(this.boss);
              }
              this.callbacks.onTransientToast(
                `${this.boss.name} · ${this.boss.phase}단계 폭풍 각성`,
                this.boss.tacticalHint ?? '패턴을 읽고 황금 공명탄을 패링·배시(F)하라!',
                '#ffe88c',
                2700
              );
            }
          } else if (cue === 'pillar') {
            this.audio.playSfx('claude_cast', 0.06, 0.85, true);
            this.vfx.spawnRing(bx, by, 96, 0xffe48a, 0.34, 3);
          } else if (cue === 'recover') {
            this.vfx.spawnRing(bx, by, 58, 0x9cf8ee, 0.26, 2.2);
          }
        }
      );
      // Spawn blazing boss sprite ghost trails during rushes & dives!
      if (
        this.boss.state === 'attack' &&
        (this.boss.activePattern === 'triple_rush' || this.boss.activePattern === 'mirror_dash' || this.boss.activePattern === 'shell_push' || this.boss.activePattern === 'dive_slam' || this.boss.activePattern === 'tidal_surge') &&
        Math.floor(this.elapsed * 30) % 2 === 0
      ) {
        this.renderer.spawnBossGhost(this.boss.x, this.boss.y, this.boss.accent);
      }
      // Boss gill_inhale / vortex_abyss pull force (fair & escapable via Dash/Jump!)
      if (this.boss.state === 'attack' && this.boss.activePattern === 'gill_inhale') {
        const dx = this.boss.x - this.body.x;
        if (Math.abs(dx) < 390) {
          this.body.vx += Math.sign(dx) * 390 * dt;
        }
      } else if (this.boss.vortexPullX !== null && this.body.dashT <= 0) {
        const dxV = this.boss.vortexPullX - this.body.x;
        if (Math.abs(dxV) > 28 && Math.abs(dxV) < 620) {
          this.body.vx += Math.sign(dxV) * 310 * dt;
        }
      }
    }

    // Check Portals FIRST so open downward shafts (e.g., drained Pond -> Sunken Nest) NEVER get hijacked by water recovery!
    if (this.updatePortals()) return;

    // Update Enemy Bolts & Contact Damage
    this.updateEnemyBoltsAndHazards(dt);

    // Update Pickups, Shrines, Room-Specific Choreography
    this.updatePickupsAndShrine(inp);
    this.updateSpecialRoomChoreography(dt);

    // Update Real In-Browser JEPA Learning, Independence Graduation Trial & Procedural THE UNKNOWN Boss!
    this.updateAiAndGraduationTrial(inp, dt);

    // Water ripples decay
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.life -= dt;
      rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 4.5);
      if (rp.life <= 0) this.ripples.splice(i, 1);
    }

    // Passive focus trickle & spring recovery
    this.focus = Math.min(this.save.maxFocus, this.focus + 4.5 * dt);
    this.squashX += (1 - this.squashX) * Math.min(1, dt * 14);
    this.squashY += (1 - this.squashY) * Math.min(1, dt * 14);

    // Update animation state cleanly
    this.animTime += dt;
    if (this.attackAnimT > 0) this.animState = 'attack';
    else if (this.body.dashT > 0) this.animState = 'dash';
    else if (!this.body.onGround) this.animState = this.body.vy < 0 ? 'jump' : 'fall';
    else if (Math.abs(this.body.vx) > 28) this.animState = 'run';
    else this.animState = 'idle';

    // Commit stale pending opportunity zones after 2.4s of quiet resolution
    for (const [oppId, pend] of Array.from(this.pendingOpps.entries())) {
      if (this.elapsed - pend.lastTouchT > 2.4 && pend.signals.size > 0) {
        this.commitPendingOpportunity(oppId);
      }
    }
  }

  private fireCommonPulseInstant(inp: InputStateV2): void {
    this.lastAttackAt = this.elapsed;
    const px = this.body.x;
    const py = this.body.y - 22;
    const lin = this.save.styleMemory.manifestedLineage;
    const color = this.getDominantColor();

    // 1. Air Down + J => ORI METEOR SPIRIT SMASH / POGO PLUNGE!
    if (!this.body.onGround && inp.moveY > 0.42) {
      this.callbacks.onPracticeAction?.('pogo_slam');
      this.body.slamming = true;
      this.body.vy = 860;
      this.attackCd = 0.2;
      this.attackAnimT = 0.22;
      this.audio.playSfx('slam_boom', 0.08, 0.78);
      recordImprint(this.echo, 'slam', 0, 1, 0.92, this.elapsed);
      this.vfx.spawnSlash({
        x: px,
        y: py + 18,
        radius: 68,
        startAngle: 0.25,
        endAngle: Math.PI - 0.25,
        facing: 1,
        color,
        coreColor: 0xffffff,
        life: 0.22,
        maxLife: 0.22,
        thickness: 11,
      });
      this.performMeleeHitbox(px, py + 24, 78, 28, 'slam');
      return;
    }

    // 1b. Up + J => Crisp Upward Spirit Launcher (lifts light enemies for Ori aerial juggles!)
    if (inp.moveY < -0.48) {
      this.attackCd = 0.16;
      this.attackAnimT = 0.19;
      if (!this.body.onGround && this.airHangLeft > 0) {
        this.airHangLeft--;
        this.body.vy = Math.min(this.body.vy, -140);
      }
      this.audio.playSfx(lin === 'gp' ? 'gp_cleave' : lin === 'gem' ? 'gem_slice' : 'swing_air', 0.09, 0.82);
      this.vfx.spawnSlash({
        x: px,
        y: py - 20,
        radius: 86,
        startAngle: -Math.PI + 0.3,
        endAngle: -0.3,
        facing: 1,
        color,
        coreColor: 0xffffff,
        life: 0.19,
        maxLife: 0.19,
        thickness: 10,
        rainbow: lin === 'gem',
      });
      const hitUp = this.performMeleeHitbox(px, py - 38, 90, 24, 'tap');
      if (hitUp) {
        for (const e of this.enemies) {
          if (!e.dead && Math.hypot(e.x - px, e.y - (py - 32)) < 115) {
            e.vy = -420;
            e.staggerT = Math.max(e.staggerT, 0.42);
          }
        }
      }
      return;
    }

    // Ori Aerial Hang-Stall: mid-air slashes give a crisp upward micro-pop so you genuinely combo-dance in mid-air!
    if (!this.body.onGround && this.airHangLeft > 0) {
      this.airHangLeft--;
      this.body.vy = Math.min(this.body.vy, -125);
    }

    // 2. Dash + J => Pass-through graze strike!
    const isDashGraze = this.body.dashT > 0 || this.elapsed - this.lastDashAt <= 0.26;

    // 3. Retreat / spacing + J => Checked against pre-step facing (before stepBodyFixed flips facing!)
    const isRetreating = inp.moveX * this.preStepFacing < -0.15;

    // 4. Snappy 3-Hit Rhythm Combo (1: brisk horizontal slash -> 2: rising uppercut -> 3: sweeping finisher!)
    const step = this.attackComboStep;
    this.activeAttackComboStep = step;
    this.attackComboStep = (this.attackComboStep + 1) % 3;
    this.attackComboResetT = 0.58;
    const isFinisher = step === 2;

    this.attackCd = isFinisher ? 0.21 : 0.135;
    this.attackAnimT = isFinisher ? 0.23 : 0.16;

    if (lin === 'gp') this.audio.playSfx('gp_cleave', 0.09, isFinisher ? 0.96 : 0.82);
    else if (lin === 'gem') this.audio.playSfx('gem_slice', 0.1, isFinisher ? 0.95 : 0.82);
    else if (lin === 'claude') this.audio.playSfx('claude_cast', 0.09, isFinisher ? 0.94 : 0.8);
    else this.audio.playSfx(isFinisher ? 'gp_cleave' : 'swing_air', 0.1, isFinisher ? 0.82 : 0.68);

    // Distinct 3-beat blade arcs + subtle forward step-in feel!
    const baseReach = lin === 'gp' ? 96 : 86;
    const reach = isFinisher ? baseReach + 18 : baseReach;
    const arcStart = step === 0 ? -1.08 : step === 1 ? 1.12 : -1.38;
    const arcEnd = step === 0 ? 1.05 : step === 1 ? -1.18 : 1.38;
    if (this.body.onGround && !isRetreating) {
      this.body.vx += this.body.facing * (isFinisher ? 145 : step === 1 ? 85 : 58);
    }
    this.squashX = isFinisher ? 1.28 : 1.16;
    this.squashY = isFinisher ? 0.8 : 0.88;

    this.vfx.spawnSlash({
      x: px + this.body.facing * (isFinisher ? 18 : 12),
      y: py,
      radius: reach,
      startAngle: arcStart,
      endAngle: arcEnd,
      facing: this.body.facing,
      color,
      coreColor: 0xffffff,
      life: isFinisher ? 0.22 : 0.16,
      maxLife: isFinisher ? 0.22 : 0.16,
      thickness: isFinisher ? 13 : lin === 'gp' ? 10 : 8,
      rainbow: lin === 'gem',
    });
    if (isFinisher) {
      this.vfx.spawnRing(px + this.body.facing * 36, py, 68, color, 0.22, 3);
    }

    const baseDmg = lin === 'gp' ? 22 : 18;
    // Plain 3-hit combo finisher cracks frontal guard via `isFinisher`, NOT by fabricating a GP heavy-charge signal!
    const hitAny = this.performMeleeHitbox(
      px + this.body.facing * 34,
      py,
      reach,
      isFinisher ? Math.round(baseDmg * 1.45) : baseDmg,
      isDashGraze ? 'dash_graze' : 'tap',
      isFinisher
    );
    this.callbacks.onPracticeAction?.('attack');

    // Also launch a short-to-medium luminous wave so players can strike from spacing without needing weapon swaps!
    const aimX = Math.abs(inp.moveX) > 0.2 && !isRetreating ? Math.sign(inp.moveX) : this.body.facing;
    const aimY = Math.abs(inp.moveY) > 0.35 ? inp.moveY * 0.6 : 0;
    const len = Math.hypot(aimX, aimY) || 1;

    if (isRetreating || !hitAny) {
      const delayed = isRetreating;
      this.playerWaves.push({
        id: `pw_${Math.floor(this.elapsed * 1000)}_${Math.random().toString(36).slice(2, 5)}`,
        x: px + this.body.facing * 24,
        y: py,
        vx: (aimX / len) * (delayed ? 210 : 480),
        vy: (aimY / len) * (delayed ? 120 : 380),
        radius: delayed ? 26 : 15,
        damage: delayed ? 20 : 14,
        color,
        life: delayed ? 1.55 : 0.42,
        maxLife: delayed ? 1.55 : 0.42,
        delayedZone: delayed,
        armedT: delayed ? 0.24 : 0,
        originDistFromPlayer: 0,
        pierce: delayed ? 3 : 1,
        hitIds: new Set(),
      });
      if (isRetreating) {
        const near = this.findNearestThreat(380);
        if (near) this.addContextSignal(near.oppId ?? this.activeZoneOppId, 'claude_retreat_spacing');
      }
    }
  }

  private fireChargedDirectionalWave(inp: InputStateV2): void {
    const px = this.body.x;
    const py = this.body.y - 22;
    const color = this.getDominantColor();
    const chargeStr = Math.min(1, inp.pulseChargeSec / 0.85);
    const dirX = Math.abs(inp.moveX) > 0.2 ? Math.sign(inp.moveX) : this.body.facing;
    const dirY = Math.abs(inp.moveY) > 0.25 ? inp.moveY : 0;
    const len = Math.hypot(dirX, dirY) || 1;
    const nx = dirX / len;
    const ny = dirY / len;

    this.attackAnimT = 0.26;
    this.audio.playSfx('claude_nova', 0.08, 0.85);
    this.vfx.spawnRing(px + nx * 20, py + ny * 12, 66, color, 0.28, 3.5);
    recordImprint(this.echo, 'pulse_release', nx, ny, 0.65 + chargeStr * 0.35, this.elapsed);

    // Close core breaks guard (GP heavy charge), outer wave travels far (Claude zoning!)
    const hitClose = this.performMeleeHitbox(px + nx * 42, py + ny * 18, 84, Math.round(30 + chargeStr * 14), 'heavy_charge');

    this.playerWaves.push({
      id: `pwc_${Math.floor(this.elapsed * 1000)}`,
      x: px + nx * 30,
      y: py + ny * 16,
      vx: nx * 590,
      vy: ny * 520,
      radius: 24,
      damage: Math.round(24 + chargeStr * 12),
      color,
      life: 0.92,
      maxLife: 0.92,
      delayedZone: false,
      armedT: 0,
      originDistFromPlayer: 0,
      pierce: hitClose ? 2 : 3,
      hitIds: new Set(),
    });
  }

  private fireLineageExtension(): void {
    const lin = this.save.styleMemory.manifestedLineage;
    const px = this.body.x;
    const py = this.body.y - 24;
    if (this.focus < 22) return;
    this.focus -= 22;
    this.specialCd = 0.9;
    this.attackAnimT = 0.3;

    if (lin === 'gp') {
      // GP: Wide heavy crescent cleave + ground shockwave; recoil-cancels on hit
      this.audio.playSfx('gp_cleave', 0.05, 1.0, true);
      this.audio.playVoice('chatjip_skill');
      this.vfx.spawnSlash({
        x: px + this.body.facing * 20,
        y: py,
        radius: 122,
        startAngle: -1.4,
        endAngle: 1.4,
        facing: this.body.facing,
        color: 0x7ce8ff,
        coreColor: 0xffffff,
        life: 0.28,
        maxLife: 0.28,
        thickness: 16,
      });
      this.vfx.spawnRing(px + this.body.facing * 40, py + 12, 130, 0x7ce8ff, 0.36, 4);
      const hit = this.performMeleeHitbox(px + this.body.facing * 54, py, 126, 46, 'heavy_charge');
      if (hit) {
        this.body.vx = -this.body.facing * 180;
        this.body.vy = Math.min(this.body.vy, -240);
      } else {
        this.attackCd = 0.38; // Honest brief recovery if whiffed
      }
    } else if (lin === 'gem') {
      // Gem: Safe prism blink slash inside room walls leaving rainbow trail!
      this.audio.playSfx('gem_slice', 0.06, 1.0, true);
      this.audio.playVoice('gemhwang_skill');
      const startX = px;
      const startY = py;
      const targetX = Math.max(76, Math.min(this.room.width - 76, px + this.body.facing * 195));
      this.vfx.spawnAfterimage(startX, startY, this.body.facing, 0xff82c8, 26, 0.32);
      this.body.x = targetX;
      this.body.vx = this.body.facing * 420;
      this.vfx.spawnSlash({
        x: (startX + targetX) * 0.5,
        y: startY,
        radius: 112,
        startAngle: -0.9,
        endAngle: 0.9,
        facing: this.body.facing,
        color: 0xff82c8,
        coreColor: 0xffffff,
        life: 0.25,
        maxLife: 0.25,
        thickness: 12,
        rainbow: true,
      });
      this.performMeleeHitbox((startX + targetX) * 0.5, startY, 124, 38, 'dash_graze');
    } else if (lin === 'claude') {
      // Claude: Twin converging halos that collapse inward + detonate delayed zones!
      this.audio.playSfx('claude_nova', 0.05, 1.0, true);
      this.audio.playVoice('claude_skill');
      const cx = Math.max(80, Math.min(this.room.width - 80, px + this.body.facing * 185));
      for (const off of [-48, 48]) {
        this.playerWaves.push({
          id: `cl_ring_${Math.floor(this.elapsed * 1000)}_${off}`,
          x: cx + off,
          y: py - 10,
          vx: -Math.sign(off) * 95,
          vy: 0,
          radius: 46,
          damage: 34,
          color: 0xff9c4d,
          life: 0.55,
          maxLife: 0.55,
          delayedZone: true,
          armedT: 0.14,
          originDistFromPlayer: Math.abs(cx - px),
          pierce: 4,
          hitIds: new Set(),
        });
      }
      this.vfx.spawnRing(cx, py - 10, 120, 0xc278ff, 0.42, 4);
    } else {
      // Balanced Luminous Form: tri-harmonic synthesis pulse
      this.audio.playSfx('echo_bell', 0.05, 0.95);
      this.vfx.spawnRing(px, py, 118, 0xe8fbff, 0.36, 4);
      this.performMeleeHitbox(px + this.body.facing * 36, py, 108, 36, 'tap');
    }
  }

  private performMeleeHitbox(
    cx: number,
    cy: number,
    radius: number,
    damage: number,
    mode: 'tap' | 'slam' | 'dash_graze' | 'heavy_charge',
    isFinisher = false
  ): boolean {
    let hitAny = false;
    const color = this.getDominantColor();

    // Check discoverable Secret Cracked Walls (shattered cleanly by ANY melee pulse -> reveals hidden treasure!)
    for (const p of this.activePlatforms) {
      if (p.kind === 'secret_wall' && (!p.openWhenFlag || !this.worldFlags.has(p.openWhenFlag))) {
        if (cx + radius + 10 > p.x && cx - radius - 10 < p.x + p.w && cy + radius + 10 > p.y && cy - radius - 10 < p.y + p.h) {
          if (p.openWhenFlag) this.worldFlags.add(p.openWhenFlag);
          const wx = p.x + p.w * 0.5;
          const wy = p.y + p.h * 0.5;
          this.audio.playSfx('shell_crack', 0.04, 1.0, true);
          this.audio.playSecretDiscovery();
          this.audio.triggerHaptic('break');
          this.camZoomPulse = Math.max(this.camZoomPulse, 0.026);
          this.triggerShake(7.5, 0.24);
          this.vfx.spawnShards(wx, wy, 20, 0x9cf8ee);
          this.vfx.spawnImpactFlare(wx, wy, 0xffe88c, 132, 0, true);
          this.vfx.spawnRing(wx, wy, 125, 0x9cf8ee, 0.44, 4.2);
          this.callbacks.onTransientToast('숨겨진 비밀 틈을 열었다!', '벽 너머의 숨은 기억을 확인하세요', '#ffe88c', 2600);
          this.persistNow();
          hitAny = true;
        }
      }
    }

    // Check breakable shell platforms (slam / heavy charge!) — NEVER breaks boss victory seal while boss is alive!
    if (mode === 'slam' || mode === 'heavy_charge') {
      for (const p of this.activePlatforms) {
        if (p.kind === 'breakable_shell' && (!p.openWhenFlag || !this.worldFlags.has(p.openWhenFlag))) {
          if (p.openWhenFlag === 'act1_husk_done' && this.boss && !this.boss.dead) continue;
          if (cx + radius > p.x && cx - radius < p.x + p.w && cy + radius > p.y && cy - radius < p.y + p.h) {
            if (p.openWhenFlag) {
              this.worldFlags.add(p.openWhenFlag);
              this.audio.playSfx('shell_crack', 0.04, 1.0, true);
              this.vfx.spawnBurst(p.x + p.w * 0.5, p.y + p.h * 0.5, 24, 0xd8f8ff, 120, 380, 6, 0.6);
              this.triggerShake(9, 0.28);
              this.callbacks.onTransientToast('껍질이 깨지며 숨은 길이 열렸다!', undefined, '#9cf0e6', 2400);
              this.persistNow();
            }
          }
        }
      }
    }

    // Check 3-Button Bud Strike (`J` / `↓+J` hitting a flower bud immediately bounces player + blooms 140px springboard!)
    for (const m of this.mediums) {
      if (m.cooldown <= 0 && Math.hypot(m.x - cx, m.y - cy) <= radius + 34) {
        hitAny = true;
        this.triggerBudResonance(m, mode === 'slam' ? 'slam' : 'attack', 0);
      }
    }

    // Check enemies
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d > radius + Math.max(e.w, e.h) * 0.5) continue;

      hitAny = true;
      this.applyDamageToEnemy(e, damage, isFinisher && mode === 'tap' ? 'finisher' : mode);

      // Context-signal inference (strictly movement/timing context — NEVER weapon name, plain J-mash, or DPS!)
      if (mode === 'slam') {
        this.body.vy = -650; // Explosive Ori / Hollow Knight downward pogo bounce + dash & air-hang reset!
        this.body.dashReady = true;
        this.body.airJumpsLeft = 1;
        this.airHangLeft = 3;
        this.body.slamming = false;
        this.addContextSignal(e.oppId, 'gp_slam_rebound');
      }
      if (mode === 'heavy_charge') {
        this.addContextSignal(e.oppId, 'gp_heavy_charge_break');
      }
      if (mode === 'tap' && Math.abs(this.body.vx) < 110 && (this.elapsed - this.lastEnemyTelegraphAt < 0.7 || this.elapsed - this.lastLandAt < 0.45)) {
        this.addContextSignal(e.oppId, 'gp_close_counter_hold');
      }
      const crossedEnemySide = (this.dashStartX - e.x) * (this.body.x - e.x) <= 0;
      if (this.dashedPastEnemyId === e.id || (mode === 'dash_graze' && crossedEnemySide)) {
        this.addContextSignal(e.oppId, 'gem_dash_through_backstrike', true, 'gem');
      }
      if (!this.body.onGround) {
        if (this.airTurnedThisJump) {
          this.addContextSignal(e.oppId, 'gem_air_direction_turn', true, 'gem');
        }
        if (this.lastAirTargetId && this.lastAirTargetId !== e.id) {
          this.addContextSignal(e.oppId, 'gem_air_target_switch', true, 'gem');
        }
        this.lastAirTargetId = e.id;
      }
    }

    // Check boss
    if (this.boss && !this.boss.dead && this.boss.engaged) {
      const d = Math.hypot(this.boss.x - cx, this.boss.y - cy);
      if (d <= radius + this.boss.radius) {
        hitAny = true;
        this.applyDamageToBoss(damage, mode, !this.body.onGround);
        if (mode === 'slam') {
          this.body.vy = -460;
          this.body.slamming = false;
        }
      }
    }

    // Check Procedural Graduation Trial Boss ("THE UNKNOWN")
    if (this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged) {
      const d = Math.hypot(this.unknownBoss.x - cx, this.unknownBoss.y - cy);
      if (d <= radius + this.unknownBoss.spec.radius + 10) {
        hitAny = true;
        this.applyDamageToUnknownBoss(damage, mode);
        if (mode === 'slam') {
          this.body.vy = -460;
          this.body.slamming = false;
        }
      }
    }

    // Check enemy bolts PARRY: ONLY radiant Golden Orbs (`parryable === true`) can be slapped back with J!
    // Normal hostile projectiles must be dodged or deliberately redirected via Ori Bash (`F`)!
    const hasParryCharm = this.hasCharm('charm_parry');
    for (const b of this.enemyBolts) {
      if (!b.parryable || b.reflected || b.pillarDelayT !== undefined || b.groundWave || b.tallWave) continue;
      const parryReach = radius + b.radius + (hasParryCharm ? 38 : 22);
      if (Math.hypot(b.x - cx, b.y - cy) <= parryReach) {
        b.reflected = true;
        b.gravity = 0;
        let targetX = b.x - b.vx;
        let targetY = b.y - b.vy;
        if (this.boss && !this.boss.dead && this.boss.engaged) {
          targetX = this.boss.x;
          targetY = this.boss.y;
        } else if (this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged) {
          targetX = this.unknownBoss.x;
          targetY = this.unknownBoss.y;
        } else {
          let bestD = 900;
          for (const e of this.enemies) {
            if (e.dead) continue;
            const d = Math.hypot(e.x - b.x, e.y - b.y);
            if (d < bestD) {
              bestD = d;
              targetX = e.x;
              targetY = e.y;
            }
          }
        }
        const ang = Math.atan2(targetY - b.y, targetX - b.x);
        b.vx = Math.cos(ang) * 760;
        b.vy = Math.sin(ang) * 760;
        b.life = Math.max(b.life, 2.4);
        b.color = 0xffe875;
        b.radius = Math.max(b.radius, 16);
        this.hitstopT = Math.max(this.hitstopT, 0.072);
        this.camZoomPulse = Math.max(this.camZoomPulse, 0.036);
        this.speedLineT = Math.max(this.speedLineT, 0.24);
        this.triggerShake(7.5, 0.2);
        this.audio.playSfx('metal_deflect', 0.05, 1.0, true);
        this.audio.playParryChime();
        this.callbacks.onPracticeAction?.('parry_or_heal');
        this.audio.triggerHaptic('parry');
        this.vfx.spawnImpactFlare(b.x, b.y, 0xffe875, 132, ang, true);
        this.vfx.spawnRing(b.x, b.y, 92, 0xffe875, 0.34, 4.5);
        this.vfx.spawnBurst(b.x, b.y, 18, 0xfff5b0, 120, 380, 4.8, 0.38);
        this.vfx.spawnDamageNumber(b.x, b.y - 26, '패링! PARRY', '#ffe875', true);
        this.body.dashReady = true;
        this.body.airJumpsLeft = 1;
        const focusGain = this.hasCharm('charm_focus') ? 29 : 22;
        this.focus = Math.min(this.save.maxFocus, this.focus + focusGain);
        if (hasParryCharm && this.hp < this.save.maxHp) {
          this.hp = Math.min(this.save.maxHp, this.hp + 10);
          this.vfx.spawnDamageNumber(this.body.x, this.body.y - 44, '+10 생명', '#7effc6', false);
        }
        this.combo += 2;
        this.comboT = 3.6;
        if (this.combo > this.save.bestCombo) this.save.bestCombo = this.combo;
        hitAny = true;
        this.aiStepHit = true;
      }
    }

    return hitAny;
  }

  private applyDamageToEnemy(e: ActiveEnemyV2, damage: number, mode: string): void {
    // 1. Shell Beetle Frontal Guard check during charge -> deflects frontal normal taps, SHATTERS on pogo/backstrike/finisher/parry/just-crit!
    const hitFromFront = (this.body.x - e.x) * e.dir > 6;
    const breaksGuard =
      mode === 'slam' ||
      mode === 'heavy_charge' ||
      mode === 'finisher' ||
      mode === 'parry_counter' ||
      mode === 'overlap' ||
      !hitFromFront ||
      this.justDodgeCritT > 0;

    if (e.frontGuard && !breaksGuard) {
      e.hitFlash = 0.09;
      this.body.vx = -this.body.facing * 230;
      this.audio.playSfx('metal_deflect', 0.06, 0.95, true);
      this.vfx.spawnDirectionalSparks(e.x + e.dir * 16, e.y, e.dir > 0 ? 0 : Math.PI, 0.85, 12, 0xffe48a, 340);
      this.vfx.spawnRing(e.x + e.dir * 14, e.y, 44, 0xffe48a, 0.22, 3);
      this.vfx.spawnDamageNumber(e.x, e.y - 28, '전방 방어! ↓+J/뒤잡기', '#ffe48a', false);
      this.hitstopT = Math.max(this.hitstopT, 0.022);
      return;
    }
    this.aiStepHit = true;

    let isCrit = mode === 'heavy_charge' || mode === 'slam' || mode === 'parry_counter';

    if (e.frontGuard && breaksGuard) {
      e.frontGuard = false;
      e.shellCracked = true;
      e.shellIndentT = 0.34;
      e.staggerT = 0.44;
      damage = Math.round(damage * 1.45);
      isCrit = true;
      this.audio.playSfx('shell_crack', 0.05, 1.0, true);
      this.vfx.spawnImpactFlare(e.x, e.y, 0x9cf8ff, 112, 0, true);
      this.vfx.spawnShards(e.x, e.y - 6, 12, 0x8ef5e4);
      this.vfx.spawnDamageNumber(e.x, e.y - 40, '껍질 파쇄!', '#9cf8ff', true);
      this.camZoomPulse = Math.max(this.camZoomPulse, 0.024);
      this.hitstopT = Math.max(this.hitstopT, 0.064);
    }

    // 2. Exposed Counter Bonus (punishing a dodged Damselfly dive / missed lunge!)
    if (e.exposedT > 0) {
      e.exposedT = 0;
      damage = Math.round(damage * 1.4);
      isCrit = true;
      this.vfx.spawnImpactFlare(e.x, e.y, 0xffe88c, 102, 0.35, true);
      this.vfx.spawnDamageNumber(e.x, e.y - 42, '카운터!', '#ffe88c', true);
    }

    // 3. Just-Dodge Empowered Counter Strike! (1.85x with Grace Step charm!)
    if (this.justDodgeCritT > 0) {
      this.justDodgeCritT = 0;
      const mult = this.hasCharm('charm_grace') ? 1.85 : 1.5;
      damage = Math.round(damage * mult);
      isCrit = true;
      this.vfx.spawnImpactFlare(e.x, e.y, 0x9cf8ff, 122, -0.35, true);
      this.vfx.spawnDamageNumber(e.x, e.y - 44, '저스트 일격!', '#9cf8ff', true);
      this.camZoomPulse = Math.max(this.camZoomPulse, 0.028);
    }

    e.hp -= damage;
    e.hitFlash = 0.16;
    e.staggerT = Math.max(e.staggerT, isCrit ? 0.28 : 0.14);
    const pushDir = e.x >= this.body.x ? 1 : -1;
    e.vx = pushDir * (isCrit ? 290 : 175);
    if (!e.flying) e.vy = -145;

    // Subtle crisp physical recoil on grounded melee contact!
    if (this.body.onGround && (mode === 'tap' || mode === 'heavy_charge')) {
      this.body.vx -= this.body.facing * (mode === 'heavy_charge' ? 92 : 56);
    }

    // First hit on Shell Beetle indents & cracks shell with crisp dry crack + flying shell shards!
    if (e.kind === 'shell_beetle' && !e.shellCracked) {
      e.shellCracked = true;
      e.shellIndentT = 0.26;
      this.audio.playSfx('shell_crack', 0.06, 0.95, true);
      this.audio.playImpactCrunch(true, false);
      this.vfx.spawnHitCrunch(e.x, e.y - 6, pushDir > 0 ? 0 : Math.PI, 0xcff8ff, true);
      this.vfx.spawnShards(e.x, e.y - 6, 8, 0x8ef5e4);
    } else {
      this.audio.playSfx('flesh_thud', 0.09, 0.88);
      this.audio.playImpactCrunch(isCrit, false);
      this.vfx.spawnHitCrunch(e.x, e.y, pushDir > 0 ? 0 : Math.PI, this.getDominantColor(), isCrit);
      if (isCrit) {
        this.vfx.spawnShards(e.x, e.y, 7, this.getDominantColor());
        this.camZoomPulse = Math.max(this.camZoomPulse, 0.022);
      }
    }

    // Directional camera hit-punch in the exact slash vector (gives razor-sharp tactile snap!)
    this.camPunchX += pushDir * (isCrit ? 11 : 6.5);
    this.camPunchY += mode === 'slam' ? 9 : -2.5;

    // Tactile hitstop ladder (unmistakable bite on normal hits, meatier on crits/slams/parries, 0% input loss!)
    const lin = this.save.styleMemory.manifestedLineage;
    const stopDur = isCrit ? 0.068 : lin === 'gem' ? 0.028 : 0.038;
    this.hitstopT = Math.max(this.hitstopT, stopDur);
    this.triggerShake(isCrit ? 7.8 : 4.2, 0.14);

    this.combo++;
    this.comboT = 3.2;
    if (this.combo > this.save.bestCombo) this.save.bestCombo = this.combo;
    this.focus = Math.min(this.save.maxFocus, this.focus + (this.hasCharm('charm_focus') ? 9.5 : 7));
    this.audio.triggerHaptic(isCrit ? 'heavy' : 'light');

    if (this.save.settings.showDamageNumbers) {
      this.vfx.spawnDamageNumber(e.x, e.y - 24, `${damage}`, isCrit ? '#ffe88c' : '#eefcff', isCrit);
    }

    if (e.hp <= 0) {
      e.dead = true;
      this.audio.playSfx('shell_crack', 0.08, 0.9);
      this.vfx.spawnBurst(e.x, e.y, 24, 0x9cf0e6, 95, 340, 4.8, 0.48);
      this.vfx.spawnShards(e.x, e.y, 12, 0x9cf0e6);
      this.vfx.spawnImpactFlare(e.x, e.y, this.getDominantColor(), 92, 0.25, false);
      this.vfx.spawnRing(e.x, e.y, 68, 0xd8fbff, 0.28, 3.2);
      this.vfx.spawnMagneticOrbs(e.x, e.y, 6, this.getDominantColor());
      if (!this.save.settings.flashReduction) this.vfx.triggerFlash(0xd8fbff, 0.12);
      this.gainLearningBytes(e.byteReward, Math.max(6, Math.round(e.byteReward * 0.25)));
      if (!this.seenWhispers.has('ev:first_beetle_kill')) {
        this.seenWhispers.add('ev:first_beetle_kill');
        const w = STORY_EVENT_WHISPERS_V2.first_beetle_kill;
        if (w) this.callbacks.onStoryWhisper?.(w.speaker, w.line);
      }
      // Commit this enemy's opportunity right away if any signals accumulated!
      this.commitPendingOpportunity(e.oppId);
    }
  }

  private applyDamageToBoss(damage: number, mode: string, isAir: boolean): void {
    const b = this.boss;
    if (!b || b.dead) return;

    // Act 6 Compute Oracle link shield check
    if (b.id === 'compute_oracle' && b.linkShieldActive) {
      this.audio.playSfx('metal_deflect', 0.05, 0.95, true);
      this.vfx.spawnRing(b.x, b.y, 82, 0x7cb8ff, 0.28, 3.5);
      this.callbacks.onTransientToast('과잉 계산 사슬이 공격을 막았다', '옆 중계점을 되울림(F)이나 공격으로 끊어라!', '#9ed8ff', 2100);
      return;
    }

    const lane = classifyPlayerAttackLane(this.body.x, this.body.y, b.x, b.y, isAir);

    // Phase 2+ Overfit Husk blocks ONLY the 1 repeated lane — UNLESS broken by heavy charge, dash-through, overlap, or Golden Parry!
    const breaksBlock = mode === 'heavy_charge' || mode === 'dash_graze' || mode === 'overlap' || mode === 'parry_counter';
    if (b.blockedLane === lane && !breaksBlock) {
      this.audio.playSfx('metal_deflect', 0.05, 0.95, true);
      this.vfx.spawnRing(b.x, b.y, 76, 0xffe48a, 0.3, 3.5);
      this.callbacks.onTransientToast('허물이 반복된 경로를 막았다', '다른 각도 · 3타 강격 · 황금탄 패링으로 돌파!', '#ffe48a', 1700);
      return;
    }

    let brokeLaneNow = false;
    if (b.blockedLane === lane && breaksBlock) {
      b.blockedLane = null;
      b.blockedLaneT = 0;
      brokeLaneNow = true;
      damage = Math.round(damage * 1.35);
      this.vfx.spawnImpactFlare(b.x, b.y, 0xffe88c, 130, 0, true);
      this.vfx.spawnRing(b.x, b.y, 118, 0xffffff, 0.38, 4.5);
      this.vfx.spawnDamageNumber(b.x, b.y - 54, '허물 파훼!', '#ffe88c', true);
    }

    // =========================================================================
    // v13 BESPOKE 7-ACT BOSS TACTICAL COUNTERPLAY ("패턴을 읽고 → 파훼하면 → 폭발적 보상!")
    // =========================================================================
    const isBackstrike = (this.body.x - b.x) * b.facing < -14;
    let tacticalCounterBonusPoise = 0;
    let tacticalCounterTriggered = false;

    // 1. Act 1 Overfit Husk: Frontal shell rush deflects plain taps -> Pogo (↓+J) or Backstrike SHATTERS shell!
    if (b.id === 'overfit_husk' && b.state === 'attack' && b.activePattern === 'shell_push') {
      const fromFront = (this.body.x - b.x) * b.facing > 10;
      if (fromFront && mode === 'tap' && this.justDodgeCritT <= 0) {
        this.audio.playImpactCrunch(false, true);
        this.vfx.spawnDirectionalSparks(b.x + b.facing * 26, b.y, b.facing > 0 ? 0 : Math.PI, 0.7, 10, 0xffe48a, 340);
        this.vfx.spawnDamageNumber(b.x, b.y - 54, '정면 장갑! 뒤잡기 · ↓+J', '#ffe48a', false);
        this.body.vx = -this.body.facing * 220;
        this.hitstopT = Math.max(this.hitstopT, 0.032);
        return;
      } else if (isBackstrike || mode === 'slam') {
        damage = Math.round(damage * 1.85);
        tacticalCounterBonusPoise += 44;
        tacticalCounterTriggered = true;
        this.vfx.spawnDamageNumber(b.x, b.y - 68, '등짝 파쇄! ×1.85', '#ffe875', true);
      }
    }

    // 2. Act 2 Siphon Leviathan: Parry/Bash Golden Pearl back during Abyssal Vortex / Gill Inhale = SWALLOW EXPLOSION!
    if (b.id === 'siphon_leviathan' && mode === 'parry_counter' && (b.vortexPullX !== null || b.activePattern === 'gill_inhale' || b.activePattern === 'vortex_abyss')) {
      damage = Math.round(damage * 1.75);
      tacticalCounterBonusPoise += 48;
      tacticalCounterTriggered = true;
      this.vfx.spawnDamageNumber(b.x, b.y - 72, '진주 역류 폭발!', '#62f8ff', true);
    }

    // 3. Act 3 Noise Archon: Striking the Golden-Crowned True Core SHATTERS all violet phantom decoys!
    let shatteredDecoys = false;
    if (b.decoys.some((d) => d.kind === 'noise_decoy')) {
      for (const dc of b.decoys) {
        if (dc.kind === 'noise_decoy') {
          this.vfx.spawnShards(dc.x, dc.y, 14, 0x9cf78e);
          this.vfx.spawnRing(dc.x, dc.y, 96, 0xffe88c, 0.34, 3.6);
        }
      }
      b.decoys = b.decoys.filter((d) => d.kind !== 'noise_decoy');
      shatteredDecoys = true;
      damage = Math.round(damage * 1.8);
      tacticalCounterBonusPoise += 58;
      tacticalCounterTriggered = true;
      this.vfx.spawnDamageNumber(b.x, b.y - 68, '본체 간파! 분신 붕괴!', '#9cf78e', true);
    }

    // 4. Act 4 Glass Heart Core: Slipping through the Magma Ring Safe-Gap empowers next strike into Core Shatter!
    if (b.id === 'glass_heart_core' && this.bossGapPunishT > 0) {
      this.bossGapPunishT = 0;
      damage = Math.round(damage * 2.0);
      tacticalCounterBonusPoise += 52;
      tacticalCounterTriggered = true;
      this.vfx.spawnDamageNumber(b.x, b.y - 70, '틈새 돌파 강타! ×2.0', '#ffbe66', true);
    }

    // 5. Act 5 Mirage Heron: Striking Heron while prism_twin is active shatters its mirror clone!
    if (b.id === 'mirage_heron' && b.decoys.some((d) => d.kind === 'prism_twin')) {
      for (const dc of b.decoys) {
        if (dc.kind === 'prism_twin') {
          this.vfx.spawnShards(dc.x, dc.y, 14, 0xff9ef2);
          this.vfx.spawnRing(dc.x, dc.y, 96, 0xff9ef2, 0.34, 3.6);
        }
      }
      b.decoys = b.decoys.filter((d) => d.kind !== 'prism_twin');
      damage = Math.round(damage * 1.85);
      tacticalCounterBonusPoise += 50;
      tacticalCounterTriggered = true;
      this.vfx.spawnDamageNumber(b.x, b.y - 68, '신기루 파쇄! ×1.85', '#ffa6f2', true);
    }

    // 6. Act 7 Perfect Prediction: Backstriking past its future-shadow echoes shatters prediction!
    if (b.id === 'perfect_prediction' && (isBackstrike || this.justDodgeCritT > 0) && b.decoys.some((d) => d.kind === 'future_echo')) {
      for (const dc of b.decoys) {
        if (dc.kind === 'future_echo') {
          this.vfx.spawnShards(dc.x, dc.y, 14, 0x9ef0ff);
          this.vfx.spawnRing(dc.x, dc.y, 102, 0xffe48a, 0.34, 3.6);
        }
      }
      b.decoys = b.decoys.filter((d) => d.kind !== 'future_echo');
      damage = Math.round(damage * 1.9);
      tacticalCounterBonusPoise += 56;
      tacticalCounterTriggered = true;
      this.vfx.spawnDamageNumber(b.x, b.y - 70, '예측 붕괴! ×1.9', '#ffe885', true);
    }

    // Stagger Broken (1.8x huge punish!), Exposed Recovery Window (1.65x counter!), vs Armored Neutral Glance (0.65x)!
    const isBrokenBonus = b.state === 'broken';
    const isExposedRecover = b.state === 'recover';
    const isCounterPlay =
      isBrokenBonus ||
      isExposedRecover ||
      tacticalCounterTriggered ||
      brokeLaneNow ||
      breaksBlock ||
      mode === 'slam' ||
      this.justDodgeCritT > 0;
    let armorGlanced = false;

    if (isBrokenBonus) {
      damage = Math.round(damage * 1.8);
    } else if (isExposedRecover && !tacticalCounterTriggered) {
      damage = Math.round(damage * 1.65);
      tacticalCounterBonusPoise += 14;
      this.vfx.spawnDamageNumber(b.x, b.y - 58, '빈틈 강타! ×1.65', '#7ef8ff', true);
    } else if (!isCounterPlay) {
      // Plain J-spam against a neutral armored boss deals glancing reduced damage with clear metallic audio-visual cue!
      damage = Math.max(5, Math.round(damage * 0.65));
      armorGlanced = true;
      if (this.elapsed - this.lastArmorGlanceAt > 2.2) {
        this.lastArmorGlanceAt = this.elapsed;
        this.vfx.spawnDamageNumber(b.x, b.y - 54, '장갑 저항 · 빈틈/패링 노려라', '#b8cad8', false);
      }
    }

    let isCrit = breaksBlock || isBrokenBonus || isExposedRecover || tacticalCounterTriggered || mode === 'slam';
    if (this.justDodgeCritT > 0) {
      this.justDodgeCritT = 0;
      const mult = this.hasCharm('charm_grace') ? 1.85 : 1.5;
      damage = Math.round(damage * mult);
      isCrit = true;
      this.vfx.spawnImpactFlare(b.x, b.y, 0x9cf8ff, 128, 0.3, true);
      this.vfx.spawnDamageNumber(b.x, b.y - 60, '저스트 일격!', '#9cf8ff', true);
    }

    recordBossObservedPlayerLane(b, lane);

    // Phase 3 Overfit Husk slam-bait finishes ceiling immediately!
    if (b.id === 'overfit_husk' && b.canBeBaitedUnderCeiling && mode === 'slam') {
      b.hp = 0;
    } else {
      b.hp = Math.max(0, b.hp - damage);
    }

    // Accumulate Boss Stagger/Poise Break Gauge! (Counterplay surges Poise dramatically -> rewarding BREAK!)
    const rawPoiseGain =
      (mode === 'parry_counter'
        ? 52
        : brokeLaneNow
          ? 44
          : mode === 'heavy_charge' || mode === 'slam'
            ? 22
            : mode === 'overlap'
              ? 18
              : armorGlanced
                ? 5
                : 11) + tacticalCounterBonusPoise;
    const poiseGain = this.hasCharm('charm_poise') ? Math.round(rawPoiseGain * 1.3) : rawPoiseGain;
    const triggeredBreak = b.hp > 0 && addBossPoise(b, poiseGain);

    b.hitFlash = 0.16;
    const hitDir = this.body.x < b.x ? 1 : -1;
    this.camPunchX += hitDir * (triggeredBreak ? 15 : tacticalCounterTriggered || isCrit ? 11 : 5);
    this.camPunchY += mode === 'slam' ? 10 : -3;
    if (this.body.onGround && (mode === 'tap' || mode === 'heavy_charge')) {
      this.body.vx -= this.body.facing * (armorGlanced ? 72 : 52);
    }

    if (triggeredBreak) {
      this.hitstopT = Math.max(this.hitstopT, 0.105);
      this.camZoomPulse = Math.max(this.camZoomPulse, 0.052);
      this.speedLineT = Math.max(this.speedLineT, 0.42);
      this.triggerShake(11.5, 0.36);
      this.audio.playSfx('shell_crack', 0.04, 1.0, true);
      this.audio.playBreakShatter();
      this.audio.triggerHaptic('break');
      this.vfx.spawnHitCrunch(b.x, b.y, hitDir > 0 ? 0 : Math.PI, 0x9cf8ff, true);
      this.vfx.spawnImpactFlare(b.x, b.y, 0x9cf8ff, 180, 0, true);
      this.vfx.spawnShards(b.x, b.y, 20, 0x9cf8ff);
      this.vfx.spawnRing(b.x, b.y, 205, 0xffffff, 0.5, 5.5);
      if (!this.save.settings.flashReduction) this.vfx.triggerFlash(0x9cf8ff, 0.28);
      this.vfx.spawnDamageNumber(b.x, b.y - 72, '균열 파괴! BREAK ×1.8!', '#9cf8ff', true);
      this.body.dashReady = true;
      this.focus = Math.min(this.save.maxFocus, this.focus + (this.hasCharm('charm_focus') ? 36 : 28));
    } else if (tacticalCounterTriggered) {
      this.audio.playSfx('shell_crack', 0.04, 1.0, true);
      this.audio.playCounterShatter();
      this.audio.triggerHaptic('heavy');
      this.vfx.spawnHitCrunch(b.x, b.y, hitDir > 0 ? 0 : Math.PI, 0xffe875, true);
      this.vfx.spawnShards(b.x, b.y, 12, b.accent);
      this.camZoomPulse = Math.max(this.camZoomPulse, 0.036);
      this.speedLineT = Math.max(this.speedLineT, 0.24);
      this.hitstopT = Math.max(this.hitstopT, 0.082);
      this.triggerShake(9.2, 0.24);
    } else {
      this.audio.playSfx(mode === 'parry_counter' ? 'shell_crack' : armorGlanced ? 'metal_deflect' : 'flesh_thud', 0.08, armorGlanced ? 0.72 : 0.95);
      this.audio.playImpactCrunch(isCrit, armorGlanced);
      this.audio.triggerHaptic(mode === 'parry_counter' || isCrit ? 'heavy' : 'light');
      if (armorGlanced) {
        this.vfx.spawnDirectionalSparks(b.x - hitDir * 24, b.y, hitDir > 0 ? Math.PI : 0, 0.85, 7, 0xb8ccd8, 280);
      } else {
        this.vfx.spawnHitCrunch(b.x, b.y, hitDir > 0 ? 0 : Math.PI, isBrokenBonus ? 0x9cf8ff : b.accent, isCrit);
      }
      if (isCrit) {
        this.vfx.spawnShards(b.x, b.y, 8, b.accent);
        this.camZoomPulse = Math.max(this.camZoomPulse, mode === 'parry_counter' ? 0.034 : 0.022);
      }
      this.hitstopT = Math.max(this.hitstopT, mode === 'parry_counter' ? 0.082 : isCrit ? 0.064 : armorGlanced ? 0.018 : 0.036);
      this.triggerShake(mode === 'parry_counter' ? 9.0 : isCrit ? 7.2 : armorGlanced ? 2.4 : 4.8, 0.16);
    }

    this.combo++;
    this.comboT = 3.2;
    if (this.combo > this.save.bestCombo) this.save.bestCombo = this.combo;
    this.focus = Math.min(this.save.maxFocus, this.focus + (this.hasCharm('charm_focus') ? 10.5 : 8));

    if (this.save.settings.showDamageNumbers) {
      this.vfx.spawnDamageNumber(b.x, b.y - 40, `${damage}`, isBrokenBonus ? '#9cf8ff' : '#ffe89a', isCrit);
    }

    // Unified Boss Opportunity ID matching movement & attack on the exact same phase!
    const bossOpp = this.boss ? `opp_${this.boss.id}_p${this.boss.phase}` : this.room.opportunities[0]?.oppId ?? null;
    if (mode === 'slam') this.addContextSignal(bossOpp, 'gp_slam_rebound');
    else if (mode === 'heavy_charge') this.addContextSignal(bossOpp, 'gp_heavy_charge_break');
    else if (mode === 'dash_graze') this.addContextSignal(bossOpp, 'gem_dash_through_backstrike', true, 'gem');
    else if (mode === 'overlap') this.addContextSignal(bossOpp, 'claude_overlap_detonate');
    else if (lane === 'ranged_far') this.addContextSignal(bossOpp, 'claude_delayed_zone_hit');

    // Trigger thrilling 0.85s Boss Defeat Slow-Mo Finale instead of instant 1-frame pop!
    if (b.hp <= 0 && this.bossDyingT <= 0) {
      b.hp = 0;
      b.state = 'broken';
      b.laserActive = false; // Immediately kill active laser so player NEVER takes post-kill damage!
      // Mark all bolts expired in-place (NEVER reassign this.enemyBolts while updateEnemyBoltsAndHazards iterates!)
      for (const eb of this.enemyBolts) eb.life = 0;
      // Persist defeat immediately so even an instant refresh during slow-mo finale NEVER loses boss victory!
      if (this.rematchBossId !== b.id) {
        const meta = BOSS_V2_META[b.id];
        if (!this.save.defeatedBosses.includes(b.id)) this.save.defeatedBosses.push(b.id);
        this.worldFlags.add(meta.victoryFlag);
        this.persistNow();
      }
      this.bossDyingRef = b;
      this.bossDyingT = 0.85;
      this.bossDyingBurstAccum = 0.16;
      this.camZoomPulse = 0.048;
      this.audio.playBreakShatter();
      this.audio.triggerHaptic('break');
      this.vfx.spawnImpactFlare(b.x, b.y, 0xffffff, 190, 0, true);
      if (!this.save.settings.flashReduction) this.vfx.triggerFlash(0xffffff, 0.32);
    }
  }

  /**
   * v12 Bespoke Boss Phase-2 Arena Terrain Transformations:
   * Every single Act 1..7 Boss physically reshapes its arena floor, platforms, water, updrafts, or buds on entering Phase 2!
   */
  private applyBossPhase2ArenaShift(b: ActiveBossV2): void {
    b.phase2TerrainTriggered = true;
    let shiftLabel = '아레나 지형이 변이했다!';

    const addDynamicPlatform = (p: PlatformV2) => {
      this.activePlatforms.push({ ...p });
      this.activePlatformBases.push({ ...p });
    };
    const addDynamicBud = (id: string, x: number, y: number, kind: 'bud' | 'husk' | 'mirror' | 'relay' = 'bud') => {
      if (this.mediums.some((m) => m.id === id)) return;
      this.mediums.push({
        id,
        kind,
        x,
        y,
        cooldown: 0,
        dashRechargedSinceGround: false,
        pulse: 1,
      });
    };

    if (b.id === 'overfit_husk') {
      // Act 1: Side shelves turn into crumbling whale-shells + 2 upper cavern Bash buds awaken for ceiling-break!
      for (let i = 0; i < this.activePlatforms.length; i++) {
        const p = this.activePlatforms[i];
        if (p.kind === 'oneway' && p.y === 560) {
          p.kind = 'crumble';
          this.activePlatformBases[i].kind = 'crumble';
        }
      }
      addDynamicBud('med_husk_p2_l', 410, 310, 'bud');
      addDynamicBud('med_husk_p2_r', 1230, 310, 'bud');
      shiftLabel = '허물 발판 균열 · 상단 꽃눈 각성!';
    } else if (b.id === 'siphon_leviathan') {
      // Act 2: Rising abyssal flood tide + 2 buoyant drifting reed rafts!
      this.activeWaterY = (this.room.waterY ?? 736) - 62;
      addDynamicPlatform({ x: 460, y: 580, w: 230, h: 24, kind: 'moving', moveY: 28, moveSpeed: 2.1, surface: 'moss' });
      addDynamicPlatform({ x: 1180, y: 540, w: 230, h: 24, kind: 'moving', moveY: 32, moveSpeed: 1.9, surface: 'moss' });
      addDynamicBud('med_m2_p2_mid', 860, 430, 'bud');
      shiftLabel = '심연 수위 급상승 · 부유 뗏목 전개!';
    } else if (b.id === 'noise_archon') {
      // Act 3: Living canopy branches begin vertical sway + high central perch blooms!
      for (let i = 0; i < this.activePlatforms.length; i++) {
        const p = this.activePlatforms[i];
        if (p.kind === 'oneway' && (p.y === 570 || p.y === 450)) {
          p.kind = 'moving';
          p.moveY = 40;
          p.moveSpeed = p.y === 450 ? 1.85 : 1.55;
          this.activePlatformBases[i] = { ...p };
        }
      }
      addDynamicPlatform({ x: 730, y: 295, w: 300, h: 24, kind: 'oneway', surface: 'moss' });
      addDynamicBud('med_m3_p2_top', 880, 365, 'bud');
      shiftLabel = '수관 가지 요동 · 상층 나뭇가지 개화!';
    } else if (b.id === 'glass_heart_core') {
      // Act 4: Twin outer thermal updraft chimneys ignite + central furnace molten slag vents erupt!
      this.activeUpdrafts.push(
        { x: 150, y: 120, w: 210, h: 620, power: 1640 },
        { x: 1400, y: 120, w: 210, h: 620, power: 1640 }
      );
      addDynamicPlatform({ x: 630, y: 724, w: 150, h: 20, kind: 'hazard_bramble', surface: 'glass' });
      addDynamicPlatform({ x: 980, y: 724, w: 150, h: 20, kind: 'hazard_bramble', surface: 'glass' });
      shiftLabel = '양측 열기류 분출 · 용광로 바닥 과열!';
    } else if (b.id === 'mirage_heron') {
      // Act 5: Outer shelves phase into shimmering mirage illusions + 2 elevated solid crystal balconies appear!
      for (let i = 0; i < this.activePlatforms.length; i++) {
        const p = this.activePlatforms[i];
        if (p.kind === 'oneway' && p.y === 560) {
          p.kind = 'fake_mirage';
          this.activePlatformBases[i].kind = 'fake_mirage';
        }
      }
      addDynamicPlatform({ x: 330, y: 420, w: 240, h: 24, kind: 'oneway', surface: 'glass' });
      addDynamicPlatform({ x: 1170, y: 420, w: 240, h: 24, kind: 'oneway', surface: 'glass' });
      shiftLabel = '하단 발판 신기루화 · 상단 거울 발판 출현!';
    } else if (b.id === 'compute_oracle') {
      // Act 6: Platinum ledges become oscillating elevators + secondary link shield re-forges (cutting deals +60 poise!)
      for (let i = 0; i < this.activePlatforms.length; i++) {
        const p = this.activePlatforms[i];
        if (p.kind === 'oneway' && (p.y === 560 || p.y === 440)) {
          p.kind = 'moving';
          p.moveY = 44;
          p.moveSpeed = 1.65;
          this.activePlatformBases[i] = { ...p };
        }
      }
      b.linkShieldActive = true;
      b.tacticalHint = '2단계 · 오라클이 사슬을 재연결했다 — 상단 중계점을 다시 끊어 체간을 무너뜨려라!';
      shiftLabel = '옥좌 기둥 승강 · 2차 연산 사슬 재구축!';
    } else if (b.id === 'perfect_prediction') {
      // Act 7: Singularity twin gravity updrafts ignite + floating glass ledges drift horizontally!
      this.activeUpdrafts.push(
        { x: 450, y: 120, w: 190, h: 640, power: 1620 },
        { x: 1280, y: 120, w: 190, h: 640, power: 1620 }
      );
      for (let i = 0; i < this.activePlatforms.length; i++) {
        const p = this.activePlatforms[i];
        if (p.kind === 'oneway' && (p.y === 580 || p.y === 450)) {
          p.kind = 'moving';
          p.moveX = 85;
          p.moveSpeed = 1.45;
          this.activePlatformBases[i] = { ...p };
        }
      }
      shiftLabel = '특이점 중력 왜곡 · 별빛 발판 부유!';
    }

    this.renderer.mountRoomVisuals(this.room, this.activePlatforms);
    this.vfx.spawnRing(b.x, b.y, 290, b.accent, 0.58, 5);
    this.callbacks.onTransientToast(`지형 변이 · ${shiftLabel}`, undefined, '#9cf8ff', 2800);
  }

  private onBossDefeated(b: ActiveBossV2): void {
    b.dead = true;
    const meta = BOSS_V2_META[b.id];
    if (!this.save.defeatedBosses.includes(b.id)) {
      this.save.defeatedBosses.push(b.id);
    }
    this.worldFlags.add(meta.victoryFlag);
    this.audio.playSfx('shell_crack', 0.04, 1.0, true);
    this.audio.playSfx('echo_bell', 0.03, 1.0, true);
    this.vfx.spawnBurst(b.x, b.y, 52, b.accent, 140, 460, 6.8, 0.9);
    this.vfx.spawnRing(b.x, b.y, 240, 0xffffff, 0.65, 5.5);
    this.vfx.spawnMagneticOrbs(b.x, b.y, 16, b.accent);
    if (!this.save.settings.flashReduction) this.vfx.triggerFlash(0xffffff, 0.34);
    this.triggerShake(12, 0.45);
    this.audio.setBgmVariantRate(1.0);
    this.audio.releaseIntroBgm(this.room.bgm);

    const isRematch = this.rematchBossId === b.id;
    if (isRematch) {
      const sec = this.rematchElapsed.toFixed(1);
      const bonusDust = this.rematchNoHit ? 90 : 45;
      this.save.echoDust += bonusDust;
      this.rematchBossId = null;
      this.callbacks.onTransientToast(
        this.rematchNoHit ? `무피격 완벽 공략! (${sec}초)` : `기억 재현 격파 (${sec}초)`,
        `보상 공명 가루 +${bonusDust}`,
        '#ffe875',
        3600
      );
      this.persistNow();
      this.emitHud();
      return;
    }

    // Story-scaled integer Byte rewards per act milestone (first-clear only!)
    const rewardTable: Record<string, string> = {
      overfit_husk: '32000',
      siphon_leviathan: '4500000',
      noise_archon: '12000000000',
      glass_heart_core: '18000000000',
      mirage_heron: '2400000000000',
      compute_oracle: '1000000000000000',
      perfect_prediction: '1000000000000000000000000',
    };
    this.gainLearningBytes(rewardTable[b.id] ?? '50000', 120);

    // Boss-specific world changes
    if (b.id === 'overfit_husk') {
      if (!this.hasAbility('echo_slam')) {
        this.save.abilities.push('echo_slam');
        this.syncEchoUnlocksFromSave();
      }
      this.callbacks.onTransientToast('천장의 허물이 갈라졌다!', '위로 올라 연못의 흰 흉터로 돌아가라', '#9cf0e6', 3600);
      if (!this.seenWhispers.has('ev:husk_defeated')) {
        this.seenWhispers.add('ev:husk_defeated');
        const w = STORY_EVENT_WHISPERS_V2.husk_defeated;
        if (w) this.callbacks.onStoryWhisper?.(w.speaker, w.line);
      }
    } else if (b.id === 'siphon_leviathan') {
      this.worldFlags.add('act2_drained');
      this.callbacks.onTransientToast('수로가 배수되었다!', '1막 연못 아래 숨은 둥지와 3·4막 갈림길이 열렸다', '#8ef5ff', 3600);
    } else if (b.id === 'glass_heart_core') {
      this.callbacks.onTransientToast('유리 심장이 다시 뛰기 시작했다!', '2막 수문과 3막 천장이 함께 열렸다', '#ffb366', 3600);
    } else if (b.id === 'perfect_prediction') {
      this.callbacks.onTransientToast('완벽한 예측이 무너졌다', '오른쪽 최초의 연못 너머로 걸어가라', '#ffffff', 3600);
    } else {
      this.callbacks.onTransientToast(`${b.name} 해방`, '새로운 길이 열렸다', '#ffe89a', 3000);
    }

    this.flushPendingOpportunities();
    this.persistNow();
    this.emitHud();
  }

  /** Solid-wall line-of-sight test so Ori Bash NEVER locks onto targets hidden behind walls! */
  private hasLineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    const solids = this.buildSolidRects();
    const steps = Math.max(4, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 18));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const sx = x0 + (x1 - x0) * t;
      const sy = y0 + (y1 - y0) * t;
      for (const r of solids) {
        if (r.oneway) continue;
        if (sx >= r.x + 2 && sx <= r.x + r.w - 2 && sy >= r.y + 2 && sy <= r.y + r.h - 2) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * TRUE ORI BASH SLINGSHOT (`F` / Right-Click / Gamepad RB):
   * Direction-aligned & Line-of-Sight scored across Bolts, Flower Buds, and Enemies!
   */
  private findBestBashTarget(
    dirX = 0,
    dirY = 0
  ): { kind: 'bolt' | 'bud' | 'enemy'; x: number; y: number; bolt?: EnemyBoltV2; med?: EchoMedium; enemy?: ActiveEnemyV2 } | null {
    const px = this.body.x;
    const py = this.body.y - 22;
    const reachMult = this.hasCharm('charm_sunken_reach') ? 1.25 : 1.0;
    const hasDir = Math.hypot(dirX, dirY) > 0.16;
    const ndx = hasDir ? dirX / Math.hypot(dirX, dirY) : this.body.facing;
    const ndy = hasDir ? dirY / Math.hypot(dirX, dirY) : 0;

    type Cand = {
      kind: 'bolt' | 'bud' | 'enemy';
      x: number;
      y: number;
      score: number;
      bolt?: EnemyBoltV2;
      med?: EchoMedium;
      enemy?: ActiveEnemyV2;
    };
    let best: Cand | null = null;
    const consider = (cand: Omit<Cand, 'score'>, maxDist: number, priorityBias: number) => {
      const d = Math.hypot(cand.x - px, cand.y - py);
      if (d > maxDist * reachMult) return;
      if (!this.hasLineOfSight(px, py, cand.x, cand.y)) return;
      const tx = (cand.x - px) / Math.max(1, d);
      const ty = (cand.y - py) / Math.max(1, d);
      const dot = tx * ndx + ty * ndy;
      const dirBonus = hasDir ? dot * 95 : dot * 28;
      const score = d - dirBonus - priorityBias;
      if (!best || score < best.score) {
        best = { ...cand, score };
      }
    };

    for (const b of this.enemyBolts) {
      if (b.reflected || b.pillarDelayT !== undefined || b.groundWave || b.tallWave) continue;
      consider({ kind: 'bolt', x: b.x, y: b.y, bolt: b }, b.parryable ? 235 : 195, b.parryable ? 44 : 16);
    }
    for (const m of this.mediums) {
      if (m.cooldown > 0) continue;
      consider({ kind: 'bud', x: m.x, y: m.y, med: m }, 215, 18);
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      consider({ kind: 'enemy', x: e.x, y: e.y, enemy: e }, 185, 10);
    }
    return best;
  }

  private tryStartOriBash(inp: InputStateV2): boolean {
    const target = this.findBestBashTarget(inp.aimActive ? inp.aimX : inp.moveX, inp.aimActive ? inp.aimY : inp.moveY);
    if (!target) return false;
    this.bash.active = true;
    this.bash.anchorX = target.x;
    this.bash.anchorY = target.y;
    this.bash.targetKind = target.kind;
    this.bash.boltRef = target.bolt ?? null;
    this.bash.medRef = target.med ?? null;
    this.bash.enemyRef = target.enemy ?? null;
    this.bash.holdT = 0;
    this.bash.maxHold = this.hasCharm('charm_bell_echo') ? 1.55 : 1.15;

    if (inp.aimActive && Math.hypot(inp.aimX, inp.aimY) > 0.16) {
      const len = Math.hypot(inp.aimX, inp.aimY) || 1;
      this.bash.aimX = inp.aimX / len;
      this.bash.aimY = inp.aimY / len;
    } else if (Math.abs(inp.moveX) > 0.18 || Math.abs(inp.moveY) > 0.18) {
      const len = Math.hypot(inp.moveX, inp.moveY) || 1;
      this.bash.aimX = inp.moveX / len;
      this.bash.aimY = inp.moveY / len;
    } else if (target.kind === 'bolt' && this.boss && !this.boss.dead && this.boss.engaged) {
      const awayX = target.x - this.boss.x;
      const awayY = target.y - this.boss.y - 80;
      const len = Math.hypot(awayX, awayY) || 1;
      this.bash.aimX = awayX / len;
      this.bash.aimY = awayY / len;
    } else {
      this.bash.aimX = this.body.facing * 0.52;
      this.bash.aimY = -0.85;
    }

    this.camZoomPulse = Math.max(this.camZoomPulse, 0.045);
    this.audio.playSfx('echo_bell', 0.05, 0.72, true);
    this.vfx.spawnRing(target.x, target.y, 76, 0xffe875, 0.25, 3.2);
    return true;
  }

  private updateOriBashRealtime(inp: InputStateV2, realDt: number): void {
    this.bash.holdT += realDt;
    if (inp.aimActive && Math.hypot(inp.aimX, inp.aimY) > 0.14) {
      const len = Math.hypot(inp.aimX, inp.aimY) || 1;
      this.bash.aimX = inp.aimX / len;
      this.bash.aimY = inp.aimY / len;
    } else if (Math.abs(inp.moveX) > 0.16 || Math.abs(inp.moveY) > 0.16) {
      const len = Math.hypot(inp.moveX, inp.moveY) || 1;
      this.bash.aimX = inp.moveX / len;
      this.bash.aimY = inp.moveY / len;
    }
    // Keep anchor synced to moving target during freeze-frame
    if (this.bash.boltRef) {
      this.bash.anchorX = this.bash.boltRef.x;
      this.bash.anchorY = this.bash.boltRef.y;
    } else if (this.bash.enemyRef && !this.bash.enemyRef.dead) {
      this.bash.anchorX = this.bash.enemyRef.x;
      this.bash.anchorY = this.bash.enemyRef.y;
    }

    if (inp.echoReleased || !inp.echoHeld || this.bash.holdT >= this.bash.maxHold) {
      this.executeOriBashRelease();
    }
  }

  public executeOriBashRelease(): void {
    if (!this.bash.active) return;
    const { anchorX, anchorY, aimX, aimY, boltRef, enemyRef, medRef } = this.bash;
    this.bash.active = false;
    this.bash.boltRef = null;
    this.bash.enemyRef = null;
    this.bash.medRef = null;

    // 1. WALL-SAFE LAUNCH: Sweep from current body position to anchor+offset so Bash NEVER clips through pillars/walls!
    const wantX = Math.max(54, Math.min(this.room.width - 54, anchorX + aimX * 26));
    const wantY = Math.max(54, Math.min(this.room.height - 54, anchorY + aimY * 26));
    const solids = this.buildSolidRects();
    let safeX = this.body.x;
    let safeY = this.body.y;
    const steps = Math.max(4, Math.ceil(Math.hypot(wantX - safeX, wantY - safeY) / 10));
    for (let s = 1; s <= steps; s++) {
      const tx = this.body.x + ((wantX - this.body.x) * s) / steps;
      const ty = this.body.y + ((wantY - this.body.y) * s) / steps;
      let hitWall = false;
      for (const r of solids) {
        if (r.oneway) continue;
        if (tx + 11 > r.x && tx - 11 < r.x + r.w && ty > r.y && ty - 38 < r.y + r.h) {
          hitWall = true;
          break;
        }
      }
      if (hitWall) break;
      safeX = tx;
      safeY = ty;
    }
    this.body.x = safeX;
    this.body.y = safeY;
    this.body.vx = aimX * 780;
    this.body.vy = aimY * 760;
    this.body.onGround = false;
    this.body.dashReady = true;
    this.body.airJumpsLeft = 1;
    this.airHangLeft = 3;
    this.invulnT = Math.max(this.invulnT, 0.36);
    if (Math.abs(aimX) > 0.15) this.body.facing = aimX >= 0 ? 1 : -1;
    this.squashX = 0.72;
    this.squashY = 1.32;

    this.speedLineT = Math.max(this.speedLineT, 0.34);
    this.camZoomPulse = Math.max(this.camZoomPulse, 0.042);
    this.triggerShake(8, 0.2);
    this.audio.playSfx('echo_launch', 0.06, 1.0, true);
    this.audio.playParryChime();
    this.audio.triggerHaptic('parry');
    this.vfx.spawnImpactFlare(anchorX, anchorY, 0xffe875, 148, Math.atan2(aimY, aimX), true);
    this.vfx.spawnRing(anchorX, anchorY, 128, 0x9cf8ee, 0.36, 4.5);
    this.vfx.spawnBurst(anchorX, anchorY, 20, 0xffe875, 120, 420, 4.8, 0.42);
    this.renderer.spawnHeroGhost(anchorX, anchorY, this.body.facing, 0x9cf8ee);

    // 2. SLINGSHOT THE TARGET in `-aim` — PRESERVE original `parryable` tier (Golden Orb vs standard projectile)!
    if (boltRef) {
      const wasGold = Boolean(boltRef.parryable);
      boltRef.reflected = true;
      boltRef.parryable = wasGold;
      boltRef.gravity = 0;
      boltRef.color = wasGold ? 0xffe875 : 0x80ffcb;
      boltRef.radius = Math.max(wasGold ? 16 : 13, boltRef.radius);
      boltRef.life = 2.6;
      let ox = -aimX;
      let oy = -aimY;
      if (this.boss && !this.boss.dead && this.boss.engaged) {
        const toBx = this.boss.x - anchorX;
        const toBy = this.boss.y - anchorY;
        const bl = Math.hypot(toBx, toBy) || 1;
        const dot = (toBx / bl) * ox + (toBy / bl) * oy;
        if (dot > 0.72) {
          ox = toBx / bl;
          oy = toBy / bl;
        }
      }
      boltRef.vx = ox * (wasGold ? 880 : 760);
      boltRef.vy = oy * (wasGold ? 880 : 760);
      this.vfx.spawnDamageNumber(anchorX, anchorY - 28, wasGold ? '황금 배시! BASH!' : '배시 반사!', wasGold ? '#ffe875' : '#80ffcb', wasGold);
      this.callbacks.onPracticeAction?.('parry_or_heal');
    } else if (enemyRef && !enemyRef.dead) {
      enemyRef.vx = -aimX * 640;
      enemyRef.vy = -aimY * 440 - 160;
      enemyRef.staggerT = 0.55;
      enemyRef.exposedT = 1.4;
      this.vfx.spawnDamageNumber(anchorX, anchorY - 28, '배시 반동!', '#9cf8ff', true);
    } else if (medRef) {
      medRef.cooldown = 0.32;
      medRef.pulse = 1;
      this.callbacks.onPracticeAction?.('bud_bounce');
      const rawMed = this.room.mediums.find((m) => m.id === medRef.id);
      this.handleMediumTriggerFlag(medRef.id, rawMed, 0);
    }
  }

  /**
   * Single unified medium-trigger handler shared by Bud Resonance, Ori Bash, Remote Echo, and Light Waves.
   * Instance-bound Act 6 Oracle link shield cut ALWAYS works on every retry/rematch regardless of prior flags!
   */
  private handleMediumTriggerFlag(medId: string, rawMed: { triggersFlag?: string } | undefined, remoteDist = 0): void {
    const flag = rawMed?.triggersFlag;
    if (!flag) return;

    // P0-2 FIX: Act 6 Compute Oracle shield is instance-bound per fight — ALWAYS breakable on retry, rematch, & Phase-2 re-link!
    if (flag === 'act6_oracle_link_cut' && this.boss && this.boss.id === 'compute_oracle' && this.boss.linkShieldActive) {
      this.boss.linkShieldActive = false;
      this.audio.playSfx('echo_bell', 0.04, 1.0, true);
      this.audio.playBreakShatter();
      this.vfx.spawnRing(this.boss.x, this.boss.y, 180, 0xffe89a, 0.45, 4.5);
      if (this.boss.phase >= 2) {
        addBossPoise(this.boss, 60);
        this.callbacks.onTransientToast('2단계 연산 사슬 절단! 대규모 체간 붕괴!', '지금 오라클 본체에 집중 타격하라!', '#ffe89a', 2600);
      } else {
        this.callbacks.onTransientToast('불필요한 계산 사슬이 끊어졌다!', '이제 오라클 본체에 타격이 통한다', '#ffe89a', 2600);
      }
    }

    if (!this.worldFlags.has(flag)) {
      this.worldFlags.add(flag);
      this.audio.playSfx('echo_bell', 0.04, 1.0, true);
      if (flag !== 'act6_oracle_link_cut') {
        this.callbacks.onTransientToast(
          remoteDist > 155 ? '되울림이 먼 길을 열었다!' : '공명이 먼 길을 열었다!',
          undefined,
          '#9cf0e6',
          2200
        );
      }
      if (remoteDist > 155) {
        this.addContextSignal(this.activeZoneOppId, 'claude_remote_path_open');
      }
      this.persistNow();
    }
    void medId;
  }

  private findNearestBud(maxDist: number): EchoMedium | null {
    let best: EchoMedium | null = null;
    let bestD = maxDist;
    for (const m of this.mediums) {
      const d = Math.hypot(m.x - this.body.x, m.y - (this.body.y - 20));
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    return best;
  }

  /**
   * 3-Button Core Resonance ("Space / J / Shift로 꽃눈을 차거나 스치면 즉시 반동 도약 + 140px 발판 생성 + 대시 리필!"):
   * Zero slow-mo freeze, zero awkward teleport yank, pure snappy Ori/Hollow Knight momentum!
   */
  private triggerBudResonance(med: EchoMedium, reason: 'jump' | 'attack' | 'dash' | 'slam' | 'touch', moveX: number): void {
    const rawMed = this.room.mediums.find((m) => m.id === med.id);
    if (this.echo.history.length === 0) {
      recordImprint(this.echo, 'jump', this.body.facing, -1, 0.9, this.elapsed);
    }
    this.echo.tetheredId = med.id;
    const spawned = triggerEchoReplay(this.echo, this.mediums, this.elapsed);
    if (this.hasCharm('charm_bell_echo')) {
      for (const rep of spawned) {
        rep.life += 0.4;
        rep.maxLife += 0.4;
      }
    }

    if (med.bellPitch !== undefined) {
      this.audio.playDropletNote(med.bellPitch, 0.95);
    } else {
      this.audio.playSfx('echo_launch', 0.08, 0.9);
    }
    this.vfx.spawnRing(med.x, med.y, 76, 0x9cf0e6, 0.34, 3.2);
    this.callbacks.onPracticeAction?.('bud_bounce');
    this.vfx.spawnBurst(med.x, med.y, 14, 0xd8fbff, 80, 260, 4, 0.36);

    if (!this.seenWhispers.has('ev:first_bud_bounce')) {
      this.seenWhispers.add('ev:first_bud_bounce');
      const w = STORY_EVENT_WHISPERS_V2.first_bud_bounce;
      if (w) this.callbacks.onStoryWhisper?.(w.speaker, w.line);
    }

    // Smooth responsive bounce with full horizontal agency (zero jarring teleport!)
    if (!rawMed?.triggersFlag || med.kind === 'bud' || med.kind === 'mirror') {
      this.body.vy = reason === 'dash' ? Math.min(this.body.vy, -560) : reason === 'touch' ? -615 : -680;
      if (Math.abs(moveX) > 0.12) {
        this.body.vx = Math.sign(moveX) * this.tuning.maxRunSpeed;
      }
      this.body.onGround = false;
      this.squashX = 0.78;
      this.squashY = 1.26;
      const rep = spawned[0];
      if (!rep || tryInterlockDashRecharge(this.echo, rep)) {
        this.body.dashReady = true;
        this.body.airJumpsLeft = 1;
      }
    }

    this.handleMediumTriggerFlag(med.id, rawMed, 0);
  }

  private handleEchoControls(inp: InputStateV2, dt: number): void {
    const canEcho = this.hasAbility('echo_reverberate') || this.room.isGym;
    if (!canEcho) {
      this.echo.tetheredId = null;
      this.echo.aiming = false;
      if (inp.echoPressed && this.mediums.some((m) => Math.hypot(m.x - this.body.x, m.y - this.body.y) < 320)) {
        const near = this.findNearestBud(220);
        if (near) {
          this.triggerBudResonance(near, 'jump', inp.moveX);
        } else {
          this.audio.playSfx('echo_bell', 0.08, 0.5);
          this.callbacks.onTransientToast('꽃눈 가까이에서 점프 · 공격 · 대시!', '빛 봉오리를 차거나 스치면 즉시 도약합니다', '#9cf0e6', 2100);
        }
      }
      return;
    }

    // Update soft-lock tether selection without mouse (295px base; 368px with Whale Echo charm!)
    const echoRange = this.hasCharm('charm_sunken_reach') ? 368 : 295;
    updateTetherSelection(
      this.echo,
      this.mediums,
      this.body.x,
      this.body.y,
      this.body.facing,
      inp.moveX,
      inp.moveY,
      echoRange
    );

    const tetheredMed = this.echo.tetheredId ? this.mediums.find((m) => m.id === this.echo.tetheredId) : null;

    // Live launch aim vector (WASD/Arrows when held, otherwise clean up-forward arc toward/over the bud!)
    if (Math.abs(inp.moveX) > 0.15 || Math.abs(inp.moveY) > 0.15) {
      const ax = inp.moveX;
      // Bias slightly upward when aiming pure horizontal so player sails smoothly across gaps!
      const ay = Math.abs(inp.moveY) > 0.15 ? inp.moveY : -0.62;
      const len = Math.hypot(ax, ay) || 1;
      this.echo.aimDirX = ax / len;
      this.echo.aimDirY = ay / len;
    } else if (tetheredMed) {
      const dx = tetheredMed.x - this.body.x;
      const ax = Math.abs(dx) > 20 ? Math.sign(dx) * 0.52 : this.body.facing * 0.52;
      const ay = -0.85;
      const len = Math.hypot(ax, ay) || 1;
      this.echo.aimDirX = ax / len;
      this.echo.aimDirY = ay / len;
    }

    if (inp.echoPressed && tetheredMed) {
      this.echo.aiming = true;
      this.echo.aimHoldT = 0;
      this.echo.selectedIndex = 0;
    }

    if (this.echo.aiming && inp.echoHeld) {
      this.echo.aimHoldT += dt / 0.28; // real-time hold tracking despite dilation
      if (this.echo.mode === 'B' && this.echo.aimHoldT >= 0.36 && this.echo.history.length >= 2) {
        this.echo.selectedIndex = 1;
      }
    }

    if (this.echo.aiming && (inp.echoReleased || !inp.echoHeld)) {
      this.echo.aiming = false;
      this.echoUseCount++;
      // Ensure player always has a helpful jump imprint when pressing F!
      if (this.echo.history.length === 0) {
        recordImprint(this.echo, 'jump', this.body.facing, -1, 0.9, this.elapsed);
      }
      const spawned = triggerEchoReplay(this.echo, this.mediums, this.elapsed);
      if (this.hasCharm('charm_bell_echo')) {
        for (const rep of spawned) {
          rep.life += 0.4;
          rep.maxLife += 0.4;
        }
      }
      for (const rep of spawned) {
        const med = this.mediums.find((m) => m.id === rep.mediumId);
        const rawMed = this.room.mediums.find((m) => m.id === rep.mediumId);

        if (med?.bellPitch !== undefined) {
          this.audio.playDropletNote(med.bellPitch, 0.95);
        } else {
          this.audio.playSfx('echo_launch', 0.08, 0.92);
        }
        this.vfx.spawnRing(rep.x, rep.y, 76, 0x9cf0e6, 0.36, 3.2);
        this.vfx.spawnBurst(rep.x, rep.y, 14, 0xd8fbff, 80, 260, 4, 0.38);

        // IMMEDIATE VISCERAL VAULT (Ori Bash-Echo hybrid!):
        // Propels player cleanly through/upward from the bud in chosen direction + refills Dash & Air-Jump!
        const distToBud = Math.hypot(rep.x - this.body.x, rep.y - (this.body.y - 20));
        if (!rep.isSecondHead && distToBud <= 295 && (!rawMed?.triggersFlag || med?.kind === 'bud' || med?.kind === 'mirror')) {
          const pullX = (rep.x - this.body.x) * 0.48;
          const pullY = (rep.y - this.body.y) * 0.38;
          this.body.x = Math.max(54, Math.min(this.room.width - 54, this.body.x + pullX));
          this.body.y = Math.max(54, Math.min(this.room.height - 54, this.body.y + pullY));
          this.body.vx = this.echo.aimDirX * 560;
          this.body.vy = Math.min(-520, this.echo.aimDirY * 720);
          this.body.onGround = false;
          this.body.facing = this.echo.aimDirX >= -0.05 ? 1 : -1;
          this.squashX = 0.78;
          this.squashY = 1.28;
          this.vfx.spawnAfterimage(this.body.x, this.body.y - 20, this.body.facing, this.getDominantColor(), 22, 0.25);

          if (tryInterlockDashRecharge(this.echo, rep)) {
            this.body.dashReady = true;
            this.body.airJumpsLeft = 1;
          }
        }

        // Remote path open via Echo (Claude non-combat traversal context!) + repeatable Oracle link cut!
        if (rawMed?.triggersFlag) {
          this.handleMediumTriggerFlag(rep.mediumId, rawMed, Math.hypot(rep.x - this.body.x, rep.y - this.body.y));
        }
      }
      this.echo.selectedIndex = 0;
    }
  }

  private processEchoReplayInteractions(dt: number): void {
    for (const r of this.echo.replays) {
      if (r.kind === 'jump' || r.kind === 'dash') {
        const surfY = r.y + r.currentOffsetY + 2;
        if (
          Math.abs(this.body.x - r.x) < 74 &&
          Math.abs(this.body.y - surfY) < 28 &&
          this.body.vy >= -20
        ) {
          // Bouncing on the solid whale-back springboard lifts player cleanly & interlocks dash + air-jump!
          this.body.vy = -650;
          this.body.onGround = false;
          if (r.kind === 'dash') {
            this.body.vx += r.dirX * 320;
          }
          if (tryInterlockDashRecharge(this.echo, r)) {
            this.body.dashReady = true;
            this.body.airJumpsLeft = 1;
            this.audio.playSfx('echo_bell', 0.06, 0.78);
            this.vfx.spawnRing(this.body.x, this.body.y, 58, 0xffffff, 0.28, 2.8);
          }
        }
      } else if (r.kind === 'slam' || r.kind === 'pulse_release') {
        // Wave hits enemies, boss, or overlaps Claude delayed zone!
        for (const e of this.enemies) {
          if (!e.dead && e.hitFlash <= 0 && Math.hypot(e.x - r.x, e.y - r.y) <= r.waveRadius) {
            this.applyDamageToEnemy(e, r.kind === 'slam' ? 28 : 20, r.kind === 'slam' ? 'slam' : 'overlap');
          }
        }
        if (this.boss && !this.boss.dead && this.boss.engaged && this.boss.hitFlash <= 0) {
          if (Math.hypot(this.boss.x - r.x, this.boss.y - r.y) <= r.waveRadius + this.boss.radius * 0.6) {
            this.applyDamageToBoss(r.kind === 'slam' ? 32 : 24, r.kind === 'slam' ? 'slam' : 'overlap', false);
          }
        }
        // Overlap detonation with player's delayed zone!
        for (const w of this.playerWaves) {
          if (w.delayedZone && Math.hypot(w.x - r.x, w.y - r.y) <= r.waveRadius + w.radius) {
            w.radius = 86;
            w.damage = Math.round(w.damage * 1.5);
            w.life = Math.min(w.life, 0.12);
            this.vfx.spawnRing(w.x, w.y, 112, 0xff9c4d, 0.36, 4);
            this.audio.playSfx('claude_nova', 0.06, 0.95);
            this.addContextSignal(this.activeZoneOppId, 'claude_overlap_detonate');
          }
        }
      }
    }
  }

  private updatePlayerWaves(dt: number): void {
    for (let i = this.playerWaves.length - 1; i >= 0; i--) {
      const w = this.playerWaves[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.playerWaves.splice(i, 1);
        continue;
      }
      if (w.delayedZone) {
        // Slows gently into an armed spatial trap!
        w.vx *= Math.pow(0.88, dt * 60);
        w.vy *= Math.pow(0.88, dt * 60);
        if (w.armedT && w.armedT > 0) w.armedT = Math.max(0, w.armedT - dt);
      }
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.originDistFromPlayer = Math.hypot(w.x - this.body.x, w.y - (this.body.y - 20));

      // Check Act 6 Oracle link cut & medium flags by wave too (repeatable on every fight!)
      for (const m of this.room.mediums) {
        if (m.triggersFlag && Math.hypot(m.x - w.x, m.y - w.y) < w.radius + 26) {
          this.handleMediumTriggerFlag(m.id, m, w.originDistFromPlayer);
        }
      }

      // Check enemy hits
      if (w.delayedZone && (w.armedT ?? 0) > 0) continue;
      for (const e of this.enemies) {
        if (e.dead || w.hitIds.has(e.id)) continue;
        if (Math.hypot(e.x - w.x, e.y - w.y) <= w.radius + Math.max(e.w, e.h) * 0.45) {
          // Act 2 Absorber Eel absorbs ultra-long direct waves (>360px) unless relayed via Echo!
          if (e.kind === 'absorber_eel' && !w.delayedZone && w.originDistFromPlayer > 360) {
            this.audio.playSfx('metal_deflect', 0.1, 0.65);
            this.vfx.spawnRing(e.x, e.y, 44, 0x35e0b8, 0.25, 2.5);
            w.life = 0;
            break;
          }
          w.hitIds.add(e.id);
          this.applyDamageToEnemy(e, w.damage, w.delayedZone ? 'overlap' : 'tap');
          if (w.delayedZone) {
            this.addContextSignal(e.oppId, 'claude_delayed_zone_hit');
          }
          w.pierce--;
          if (w.pierce <= 0) {
            w.life = 0;
            break;
          }
        }
      }

      // Check boss hits
      if (w.life > 0 && this.boss && !this.boss.dead && this.boss.engaged && !w.hitIds.has('boss')) {
        if (Math.hypot(this.boss.x - w.x, this.boss.y - w.y) <= w.radius + this.boss.radius) {
          w.hitIds.add('boss');
          this.applyDamageToBoss(w.damage, w.delayedZone ? 'overlap' : 'tap', false);
          this.aiStepHit = true;
          w.pierce--;
          if (w.pierce <= 0) w.life = 0;
        }
      }
      // Check Procedural THE UNKNOWN Boss hits
      if (w.life > 0 && this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged && !w.hitIds.has('unknown_boss')) {
        if (Math.hypot(this.unknownBoss.x - w.x, this.unknownBoss.y - w.y) <= w.radius + this.unknownBoss.spec.radius) {
          w.hitIds.add('unknown_boss');
          this.applyDamageToUnknownBoss(w.damage, w.delayedZone ? 'overlap' : 'tap');
          w.pierce--;
          if (w.pierce <= 0) w.life = 0;
        }
      }
    }
  }

  private triggerJustDodge(x: number, y: number): void {
    this.justDodgeSlowT = 0.16;
    this.justDodgeCritT = 3.0;
    this.justDodgeCd = 0.95;
    this.invulnT = Math.max(this.invulnT, this.hasCharm('charm_grace') ? 0.7 : 0.45);
    this.body.dashReady = true;
    this.focus = Math.min(this.save.maxFocus, this.focus + (this.hasCharm('charm_focus') ? 26 : 20));
    this.camZoomPulse = Math.max(this.camZoomPulse, 0.028);
    this.audio.playSfx('echo_bell', 0.05, 0.95, true);
    this.audio.triggerHaptic('parry');
    this.vfx.spawnImpactFlare(x, y, 0x9cf8ff, 114, 0, true);
    this.vfx.spawnRing(x, y, 86, 0x9cf8ff, 0.3, 3.6);
    this.vfx.spawnAfterimage(x, y, this.body.facing, 0x9cf8ff, 24, 0.34);
    this.vfx.spawnDamageNumber(x, y - 34, '저스트 회피!', '#9cf8ff', true);
  }

  private updateEnemyBoltsAndHazards(dt: number): void {
    const px = this.body.x;
    const py = this.body.y - 20;
    const floorY = this.room.height - 140;

    // P0-1 SAFE ITERATION: NEVER splice or reassign `this.enemyBolts` mid-loop! Prune cleanly once at end.
    const snapshotLen = this.enemyBolts.length;
    for (let i = 0; i < snapshotLen; i++) {
      const b = this.enemyBolts[i];
      if (!b || b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) continue;

      // 1. Telegraphed Sky-Beam Pillar (warns cleanly -> fires vertical beam -> expires)
      if (b.pillarDelayT !== undefined) {
        if (b.pillarDelayT > 0) {
          b.pillarDelayT = Math.max(0, b.pillarDelayT - dt);
          if (b.pillarDelayT === 0) {
            this.audio.playSfx('slam_boom', 0.08, 0.72);
            this.vfx.spawnRing(b.x, floorY - 6, 72, b.color, 0.28, 3.4);
          }
          continue;
        }
        if (b.pillarActiveT !== undefined) {
          b.pillarActiveT -= dt;
          if (b.pillarActiveT <= 0) {
            b.life = 0;
            continue;
          }
        }
        const halfW = (b.pillarWidth ?? 48) * 0.44;
        if (Math.abs(px - b.x) < halfW + 10) {
          if (this.body.dashT > 0 && this.justDodgeCd <= 0) {
            this.triggerJustDodge(px, py);
          } else if (this.invulnT <= 0 && this.body.dashT <= 0) {
            this.damagePlayer(b.damage, b.x);
          }
        }
        continue;
      }

      // 2. Parabolic gravity scales / towering tidal waves / ground waves / standard & golden parryable orbs
      if (b.gravity) b.vy += b.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.groundWave || b.tallWave) {
        b.y = b.tallWave ? floorY - 46 : floorY - 8;
      } else if (!b.reflected && b.gravity && b.y >= floorY + 2) {
        this.vfx.spawnBurst(b.x, floorY, 6, b.color, 40, 140, 3, 0.24);
        b.life = 0;
        continue;
      }

      if (b.reflected) {
        // Reflected bolts (Golden Orbs = huge burst + poise; standard bashed bolts = modest counter!)
        for (const e of this.enemies) {
          if (!e.dead && Math.hypot(e.x - b.x, e.y - b.y) < b.radius + 28) {
            this.applyDamageToEnemy(e, b.parryable ? 64 : 28, b.parryable ? 'parry_counter' : 'tap');
            b.life = 0;
            break;
          }
        }
        if (
          b.life > 0 &&
          this.boss &&
          !this.boss.dead &&
          this.boss.hp > 0 &&
          this.bossDyingT <= 0 &&
          Math.hypot(this.boss.x - b.x, this.boss.y - b.y) < b.radius + this.boss.radius + 10
        ) {
          this.applyDamageToBoss(b.parryable ? 72 : 26, b.parryable ? 'parry_counter' : 'overlap', false);
          this.aiStepHit = true;
          b.life = 0;
        }
        if (
          b.life > 0 &&
          this.unknownBoss &&
          !this.unknownBoss.dead &&
          this.unknownBoss.hp > 0 &&
          Math.hypot(this.unknownBoss.x - b.x, this.unknownBoss.y - b.y) < b.radius + this.unknownBoss.spec.radius + 14
        ) {
          this.applyDamageToUnknownBoss(b.parryable ? 68 : 28, b.parryable ? 'parry_counter' : 'overlap');
          b.life = 0;
        }
      } else {
        const dist = b.tallWave
          ? Math.hypot((px - b.x) * 1.15, (py - b.y) * 0.72)
          : Math.hypot(px - b.x, py - b.y);
        const jumpClearedWave = b.tallWave
          ? this.body.y < floorY - 88
          : b.groundWave && this.body.y < b.y - 16;
        if (this.body.dashT > 0 && this.justDodgeCd <= 0 && dist < b.radius + 36) {
          this.triggerJustDodge(px, py);
        } else if (!jumpClearedWave && this.invulnT <= 0 && this.body.dashT <= 0 && dist < b.radius + (b.groundWave || b.tallWave ? 12 : 14)) {
          this.trialLastCause = 'boss_projectile';
          this.damagePlayer(b.damage, b.x);
          if (!b.groundWave && !b.tallWave) b.life = 0;
        }
      }
    }
    this.enemyBolts = this.enemyBolts.filter((b) => Boolean(b) && b.life > 0);

    // Boss Sweeping Volumetric Laser Beam Collision + Sizzling Floor Sparks (NEVER active once HP=0 / dying!)
    if (this.boss && !this.boss.dead && this.boss.hp > 0 && this.bossDyingT <= 0 && this.boss.engaged && this.boss.laserActive) {
      const bx = this.boss.x;
      const by = this.boss.y;
      const dxL = Math.cos(this.boss.laserAngle);
      const dyL = Math.sin(this.boss.laserAngle);
      const len = this.boss.laserLen;
      // Floor scorch sparks where laser strikes floorY
      if (dyL > 0.08) {
        const tFloor = (floorY - by) / dyL;
        if (tFloor > 0 && tFloor < len && Math.random() < 0.75) {
          const hitX = bx + dxL * tFloor;
          this.vfx.spawnBurst(hitX, floorY - 2, 2, 0xffe88c, 60, 210, 3.2, 0.24, 240, true);
        }
      }
      // Point-to-segment distance from player to laser beam
      const proj = Math.max(0, Math.min(len, (px - bx) * dxL + (py - by) * dyL));
      const closestX = bx + dxL * proj;
      const closestY = by + dyL * proj;
      const distLaser = Math.hypot(px - closestX, py - closestY);
      if (proj > 28 && distLaser < 26) {
        if (this.body.dashT > 0 && this.justDodgeCd <= 0) {
          this.triggerJustDodge(px, py);
        } else if (this.invulnT <= 0 && this.body.dashT <= 0) {
          this.damagePlayer(20, bx);
        }
      }
    }

    // v12/v13 Bespoke Boss Signature Collisions & Counter-Rewards (Magma Safe-Gap Breakthrough, Oracle Grid, Clones!)
    if (this.bossGapPunishT > 0) this.bossGapPunishT = Math.max(0, this.bossGapPunishT - dt);
    if (this.boss && !this.boss.dead && this.boss.hp > 0 && this.bossDyingT <= 0 && this.boss.engaged) {
      const rw = this.boss.ringWave;
      if (!rw || !rw.active) {
        this.bossGapRingConsumed = false;
      } else if (rw && rw.active) {
        const dRing = Math.hypot(px - rw.x, py - rw.y);
        if (Math.abs(dRing - rw.r) < 20) {
          const angP = Math.atan2(py - rw.y, px - rw.x);
          let diff = Math.abs(angP - rw.gapAngle) % (Math.PI * 2);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          if (diff > rw.gapWidth * 0.5) {
            if (this.body.dashT > 0 && this.justDodgeCd <= 0) {
              this.triggerJustDodge(px, py);
            } else if (this.invulnT <= 0 && this.body.dashT <= 0) {
              this.damagePlayer(18, rw.x);
            }
          } else if (!this.bossGapRingConsumed) {
            // Rewarding Act 4 Safe-Gap Breakthrough: slipping cleanly through the cyan gap empowers next strike!
            this.bossGapRingConsumed = true;
            this.bossGapPunishT = 3.8;
            this.audio.playParryChime();
            this.vfx.spawnRing(px, py, 78, 0x8efaff, 0.32, 3.6);
            this.vfx.spawnDamageNumber(px, py - 42, '틈새 돌파! 다음 일격 ×2.0', '#8efaff', true);
            this.body.dashReady = true;
            this.body.airJumpsLeft = 1;
          }
        }
      }
      for (const gl of this.boss.gridLines) {
        if (gl.delayT > 0) continue;
        const hitLine = gl.horizontal ? Math.abs(py - gl.pos) < 18 : Math.abs(px - gl.pos) < 18;
        if (hitLine) {
          if (this.body.dashT > 0 && this.justDodgeCd <= 0) {
            this.triggerJustDodge(px, py);
          } else if (this.invulnT <= 0 && this.body.dashT <= 0) {
            this.damagePlayer(18, gl.horizontal ? this.boss.x : gl.pos);
          }
        }
      }
      for (const dc of this.boss.decoys) {
        if (!dc.harmful) continue;
        if (Math.hypot(px - dc.x, py - dc.y) < 42) {
          if (this.body.dashT > 0 && this.justDodgeCd <= 0) {
            this.triggerJustDodge(px, py);
          } else if (this.invulnT <= 0 && this.body.dashT <= 0) {
            this.damagePlayer(16, dc.x);
          }
        }
      }
    }

    // Contact with live enemies & Just-Dodge graze during enemy lunge!
    for (const e of this.enemies) {
      if (e.dead || e.staggerT > 0) continue;
      if (this.body.dashT > 0 && this.justDodgeCd <= 0 && (e.lungeT > 0 || e.telegraphT > 0)) {
        if (Math.hypot(px - e.x, py - e.y) < Math.max(e.w, e.h) * 0.6 + 34) {
          this.triggerJustDodge(px, py);
        }
      } else if (this.invulnT <= 0 && this.body.dashT <= 0) {
        if (Math.abs(px - e.x) < e.w * 0.45 + 11 && Math.abs(py - e.y) < e.h * 0.45 + 16) {
          this.damagePlayer(e.damage, e.x);
          break;
        }
      }
    }

    // Contact with live boss (ZERO contact damage while broken or roaring -> fair & aggressive melee punish!)
    if (this.boss && !this.boss.dead && this.boss.engaged) {
      const distBoss = Math.hypot(px - this.boss.x, py - this.boss.y);
      if (this.body.dashT > 0 && this.justDodgeCd <= 0 && this.boss.state === 'attack' && distBoss < this.boss.radius + 44) {
        this.triggerJustDodge(px, py);
      } else if (
        this.invulnT <= 0 &&
        this.body.dashT <= 0 &&
        this.boss.state !== 'broken' &&
        this.boss.state !== 'phase_roar'
      ) {
        const contactR = this.boss.state === 'attack' ? this.boss.radius * 0.8 + 12 : this.boss.radius * 0.62 + 8;
        if (distBoss < contactR) {
          this.damagePlayer(18, this.boss.x);
        }
      }
    }

    // Hazard bramble contact -> gentle recovery to nearest safe spot
    for (const p of this.activePlatforms) {
      if (p.kind === 'hazard_bramble') {
        if (px + 10 > p.x && px - 10 < p.x + p.w && this.body.y > p.y && this.body.y - 34 < p.y + p.h) {
          this.trialLastCause = 'hazard';
          this.aiStepHazard = true;
          this.damagePlayer(14, p.x + p.w * 0.5);
          if (this.hp > 0 && this.trialMode !== 'running') {
            this.body.x = this.safePosX;
            this.body.y = this.safePosY;
            this.body.vx = 0;
            this.body.vy = -120;
          }
        }
      }
    }

    // Continuous safe-ledge update while walking calmly on safe solid ground
    if (this.body.onGround) {
      this.tryRecordSafeAnchor();
    }

    // Deep-Water Submersion & Abyss Pit Auto-Recovery (NEVER leaves player trapped at bottom of ANY room!)
    this.checkDeepWaterOrAbyssRecovery();
  }

  private tryRecordSafeAnchor(): void {
    if (!this.body.onGround || this.isNearHazard(this.body.x, this.body.y)) return;
    // Never save anchor on bottom abyss boundary or deep underwater!
    if (this.body.y >= this.room.height - 54) return;
    if (this.room.waterY !== null && this.body.y > this.room.waterY + 24) return;
    for (const p of this.activePlatforms) {
      if (p.kind === 'hazard_bramble' || p.kind === 'fake_mirage' || p.kind === 'crumble' || p.kind === 'moving') continue;
      if (p.y >= this.room.height - 50) continue;
      if (this.body.x >= p.x + 8 && this.body.x <= p.x + p.w - 8 && Math.abs(this.body.y - p.y) < 18) {
        // Inset slightly from ledge corners so recovery never spawns you slipping off the edge!
        const inset = Math.min(28, p.w * 0.25);
        this.safePosX = Math.max(p.x + inset, Math.min(p.x + p.w - inset, this.body.x));
        this.safePosY = p.y;
        return;
      }
    }
  }

  private checkDeepWaterOrAbyssRecovery(): void {
    if (this.pitRecoverT > 0 || this.respawningT > 0) return;

    // Only exempt the actual entry corridor. A miss on either side must still splash.
    // Even inside it, an expired portal lock must never permit infinite free fall.
    for (const pt of this.room.portals) {
      const unlocked =
        (!pt.requiresFlag || this.worldFlags.has(pt.requiresFlag)) &&
        (!pt.requiresFlags || pt.requiresFlags.every((f) => this.worldFlags.has(f)));
      if (pt.dir === 'down' && unlocked && this.overlapsPortalX(pt)
          && this.body.y < pt.y + pt.h + 38 && this.body.y <= this.room.height + 40) return;
    }

    // Check if standing on an intentional walkable shallow-water floor (e.g., m1_ear rescue floor, m2_mirror, m7_beyond_pond)
    const standingOnSafeFloor = this.activePlatforms.some(
      (p) =>
        p.y < this.room.height - 52 &&
        p.kind !== 'hazard_bramble' &&
        p.kind !== 'fake_mirage' &&
        this.body.x >= p.x &&
        this.body.x <= p.x + p.w &&
        Math.abs(this.body.y - p.y) < 18
    );

    const sunkInDeepWater =
      !standingOnSafeFloor && this.room.waterY !== null && this.body.y >= this.room.waterY + 34;
    const hitBottomAbyss =
      !standingOnSafeFloor && this.body.y >= this.room.height - 52;

    if (sunkInDeepWater || hitBottomAbyss || this.body.y > this.room.height + 60) {
      this.aiStepHazard = true;
      // Honest Graduation Trial pitfall: falling into the abyss during autonomous Independence ends the trial cleanly!
      if (this.trialMode === 'running') {
        this.trialLastCause = 'pitfall';
        this.triggerTrialFailure('pitfall');
        return;
      }
      // Gentle exploration splash recovery (never insta-kills on normal cliff slip + cleanly feeds JEPA failure data!)
      const wy = this.room.waterY ?? this.body.y;
      if (this.room.waterY !== null) {
        this.spawnWaterRipple(this.body.x, wy, 110, 0x8ef5ff);
        this.audio.playSfx('step_water', 0.06, 1.0, true);
      }
      this.vfx.spawnBurst(this.body.x, Math.min(this.body.y, wy), 18, 0x9cf0e6, 90, 260, 4.5, 0.42);
      if (this.hp > 20) {
        this.damagePlayer(4, this.body.x);
      }
      if (this.room.id === 'm1_pond' && this.body.x > 805 && this.body.x < 1165 && !this.worldFlags.has('act2_drained')) {
        this.callbacks.onTransientToast('2막에서 열려요 · 지금은 위쪽 뿌리로', '오른쪽으로 점프해 건너세요.', '#b4fff0', 3100);
      }
      this.pitRecoverT = 0.26;
      this.body.vx = 0;
      this.body.vy = 0;
    }
  }

  public recoverToSafeCheckpoint(): void {
    if (!this.inGame) return;
    this.endSuggestedRoute();
    this.ai.resetEpisodeBoundary();
    this.pitRecoverT = 0;
    this.respawningT = 0;
    this.body.x = this.safePosX;
    this.body.y = this.safePosY - 4;
    this.body.vx = 0;
    this.body.vy = -80;
    this.invulnT = 1.0;
    this.vfx.spawnRing(this.body.x, this.body.y - 16, 72, 0x9cf0e6, 0.38, 3);
    this.callbacks.onTransientToast('마지막 안전 지점으로 복귀했습니다', undefined, '#9cf0e6', 1600);
  }

  private damagePlayer(amount: number, fromX: number): void {
    if (this.invulnT > 0 || this.respawningT > 0) return;
    this.aiStepDamage = true;
    this.healChannelT = 0; // Taking damage interrupts Focus Mend channel!
    this.rematchNoHit = false;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnT = 1.05; // Generous invulnerability prevents instant double-hit!
    this.combo = 0;
    this.body.vx = (this.body.x >= fromX ? 1 : -1) * 190;
    this.body.vy = -210;
    this.audio.playSfx('hurt', 0.07, 0.95, true);
    this.audio.triggerHaptic('heavy');
    this.triggerShake(7.5, 0.22);
    this.vfx.spawnBurst(this.body.x, this.body.y - 20, 14, 0xff7088, 90, 260, 4.5, 0.35);

    // Real Echo Shard: Last Spark (불굴의 1 B) saves you ONCE per room at HP 1 with a giant knockback wave!
    if (this.hp <= 0 && this.hasCharm('charm_spark') && !this.lastSparkUsedInRoom) {
      this.lastSparkUsedInRoom = true;
      this.hp = 1;
      this.invulnT = 1.45;
      // Clear hostile bolts in-place (NEVER reassign array mid-iteration!)
      for (const eb of this.enemyBolts) {
        if (!eb.reflected) eb.life = 0;
      }
      for (const e of this.enemies) {
        if (!e.dead && Math.hypot(e.x - this.body.x, e.y - this.body.y) < 260) {
          e.vx = (e.x >= this.body.x ? 1 : -1) * 380;
          e.staggerT = 0.55;
        }
      }
      this.audio.playBreakShatter();
      this.audio.triggerHaptic('break');
      this.camZoomPulse = 0.04;
      this.vfx.spawnImpactFlare(this.body.x, this.body.y - 20, 0xffffff, 165, 0, true);
      this.vfx.spawnRing(this.body.x, this.body.y - 20, 200, 0x9cf8ff, 0.48, 5);
      this.vfx.spawnDamageNumber(this.body.x, this.body.y - 46, '불굴의 1 B!', '#ffffff', true);
      this.callbacks.onTransientToast('불굴의 1 B가 마지막 숨을 지켜냈다!', '집중 치유(H)로 회복하세요', '#9cf8ff', 2200);
      this.emitHud();
      return;
    }

    if (this.hp <= 0) {
      if (this.trialMode === 'running') {
        this.triggerTrialFailure(this.trialLastCause);
        return;
      }
      this.save.deaths++;
      this.respawningT = 0.85; // Fast <=2s total return to live input!
      this.vfx.spawnRing(this.body.x, this.body.y - 20, 96, 0x9cf0e6, 0.45, 4);
    }
    this.emitHud();
  }

  private completeFastRespawn(): void {
    this.hp = this.save.maxHp;
    this.focus = this.save.maxFocus;
    this.invulnT = 1.2;
    // Fast boss retry right at entrance (skipping intro!) without long runback!
    const respawnX = this.boss ? 120 : this.safePosX;
    const respawnY = this.boss ? Math.min(this.room.height - 160, this.safePosY) : this.safePosY;
    this.loadRoom(this.room.id, respawnX, respawnY, false);
  }

  private updatePickupsAndShrine(inp: InputStateV2): void {
    const px = this.body.x;
    const py = this.body.y - 20;
    const bossCombatActive = Boolean(this.boss && !this.boss.dead && this.boss.engaged);

    for (const pk of this.room.pickups) {
      if (this.collectedIds.has(pk.id)) continue;
      if (pk.requiresFlag && !this.worldFlags.has(pk.requiresFlag)) continue;
      if (Math.hypot(px - pk.x, py - pk.y) < 42) {
        this.collectedIds.add(pk.id);
        this.audio.playSfx('byte_pickup', 0.08, 0.92);
        this.vfx.spawnBurst(pk.x, pk.y, 16, 0x9cf0e6, 70, 240, 4, 0.42);

        if (pk.bytes || pk.dust) {
          this.gainLearningBytes(pk.bytes ?? '0', pk.dust ?? 0);
        }
        if (pk.kind === 'vital_dew') {
          this.save.maxHp += 20;
          this.hp = this.save.maxHp;
          this.callbacks.onTransientToast(pk.label ?? '생명 이슬 획득', `최대 생명력 ${this.save.maxHp}`, '#8ef5ff', 2400);
        } else if (pk.kind === 'ability' && pk.abilityId) {
          if (!this.save.abilities.includes(pk.abilityId)) {
            this.save.abilities.push(pk.abilityId);
            this.syncEchoUnlocksFromSave();
          }
          this.hp = Math.min(this.save.maxHp, this.hp + 30);
          this.focus = Math.min(this.save.maxFocus, this.focus + 35);
          this.audio.playSfx('echo_bell', 0.04, 1.0, true);
          this.callbacks.onTransientToast(pk.label ?? '빛의 기억 공명', '생명 · 공명 회복', '#9cf0e6', 1800);
        } else if (pk.kind === 'charm' && pk.charmId) {
          if (!this.save.ownedCharms.includes(pk.charmId)) {
            this.save.ownedCharms.push(pk.charmId);
          }
          this.hp = Math.min(this.save.maxHp, this.hp + 25);
          this.audio.playSecretDiscovery();
          this.callbacks.onTransientToast(pk.label ?? '숨겨진 빛의 조각', undefined, '#ffe88c', 1800);
        } else if (pk.kind === 'tablet' && pk.tabletId) {
          if (!this.save.tablets.includes(pk.tabletId)) {
            this.save.tablets.push(pk.tabletId);
          }
          const tab = TABLETS_V2.find((t) => t.id === pk.tabletId);
          this.callbacks.onTransientToast(tab?.title ?? '기억 석판', tab?.line, '#ffe89a', 3200);
          if (!bossCombatActive) {
            this.setPaused(true);
            this.callbacks.onOpenTablet(pk.tabletId);
          }
        } else if (pk.label) {
          this.callbacks.onTransientToast(
            pk.label,
            pk.bytes ? `+${formatIntegerBytesSI(pk.bytes, this.save.settings.scaleUnit)}` : undefined,
            '#b8f8ff',
            1800
          );
        }
        this.persistNow();
      }
    }

    // Water-Mirror Shrine interaction (`E` / `Enter`) — sealed during active boss combat!
    if (this.room.shrine && inp.interactPressed && !bossCombatActive) {
      if (Math.hypot(px - this.room.shrine.x, this.body.y - this.room.shrine.y) < 92) {
        if (!this.save.discoveredShrines.includes(this.room.shrine.id)) {
          this.save.discoveredShrines.push(this.room.shrine.id);
        }
        this.hp = this.save.maxHp;
        this.focus = this.save.maxFocus;
        this.save.spawnX = Math.round(this.room.shrine.x);
        this.save.spawnY = Math.round(this.room.shrine.y - 10);
        // Safe mirror sync ONLY if already awakened or post-return (never spoils name before Act 2 emergence!)
        if (this.worldFlags.has('act2_water_emerge')) {
          syncManifestationAtMirror(this.save.styleMemory);
        }
        this.audio.playSfx('echo_bell', 0.03, 0.9);
        this.vfx.spawnRing(this.room.shrine.x, this.room.shrine.y - 26, 95, 0x9cf0e6, 0.45, 3);
        this.persistNow();
        this.setPaused(true);
        this.callbacks.onOpenShrine(this.room.shrine.name, this.save);
      }
    }
  }

  private overlapsPortalX(pt: { x: number; w: number }): boolean {
    return this.body.x + 12 > pt.x && this.body.x - 12 < pt.x + pt.w;
  }

  private updatePortals(): boolean {
    const px = this.body.x;
    const py = this.body.y - 20;
    const bossCombatActive = Boolean(this.boss && !this.boss.dead && this.boss.engaged);

    for (const pt of this.room.portals) {
      const isLocked =
        Boolean(pt.requiresFlag && !this.worldFlags.has(pt.requiresFlag)) ||
        Boolean(pt.requiresFlags && pt.requiresFlags.some((f) => !this.worldFlags.has(f)));
      const dist = Math.hypot(px - (pt.x + pt.w * 0.5), py - (pt.y + pt.h * 0.5));
      // Record Fog-of-War discovered exit stub as soon as player approaches within view!
      if (dist < 320 && !this.room.isGym) {
        const edgeKey = `${this.room.id}->${pt.targetRoomId}`;
        if (!this.save.seenExits.includes(edgeKey)) {
          this.save.seenExits.push(edgeKey);
        }
        if (isLocked && pt.obstacleLabel) {
          const obsId = `obs_${pt.id}`;
          if (!this.save.seenObstacles.some((o) => o.id === obsId)) {
            this.save.seenObstacles.push({
              roomId: this.room.id,
              id: obsId,
              label: pt.obstacleLabel,
              xRatio: (pt.x + pt.w * 0.5) / this.room.width,
              yRatio: (pt.y + pt.h * 0.5) / this.room.height,
              opened: false,
            });
          }
        }
      }

      if (this.portalLockT > 0 || bossCombatActive) continue;
      if (this.overlapsPortalX(pt) && py + 18 > pt.y && py - 18 < pt.y + pt.h) {
        if (isLocked) {
          continue;
        }
        // Act 1 Backside -> Pond White Scar return sets `act1_scar_returned`!
        if (this.room.id === 'm1_backside' && pt.targetRoomId === 'm1_pond') {
          this.worldFlags.add('act1_scar_returned');
          const scarObs = this.save.seenObstacles.find((o) => o.id === 'obs_scar_m1_pond');
          if (scarObs) scarObs.opened = true;
        }
        // Completing Act 6 Tilting Escape into Act 7 sets `act6_spire_done` (unlocking Tier 6 mature bio-light armor!)
        if (this.room.id === 'm6_tilt_escape' && pt.targetRoomId === 'm7_perfect_pred') {
          this.worldFlags.add('act6_spire_done');
        }
        this.loadRoom(pt.targetRoomId, pt.targetX, pt.targetY, true);
        return true;
      }
    }
    return false;
  }

  private updateSpecialRoomChoreography(dt: number): void {
    // 1. FIRST 90 SECONDS (`m1_pond`) — Action-driven reflection, sleeping root, whale eye, pebble hint!
    if (this.room.id === 'm1_pond') {
      this.underwaterEcho.hasLimbs = this.save.growthTier >= 2 || this.worldFlags.has('act1_scar_returned');
      const wy = this.room.waterY ?? 796;

      if (this.pondReflectTimer > 0) {
        this.pondReflectTimer -= dt;
        if (this.pondReflectTimer <= 0) {
          // Underwater reflection mimics the player's first jump height!
          this.audio.playDropletNote(2, 0.9, true);
          this.spawnWaterRipple(this.body.x - 16, wy, 95, 0x9cf0e6);
          this.underwaterEcho.visible = true;
          this.underwaterEcho.alpha = 0.88;
        }
      }

      if (this.pondFirstJumpDone) {
        this.underwaterEcho.visible = true;
        this.underwaterEcho.x += (this.body.x - 18 - this.underwaterEcho.x) * Math.min(1, dt * 4.2);
        const mirroredLift = Math.max(0, 726 - this.body.y) * 0.65;
        this.underwaterEcho.y = wy + 22 - Math.min(48, mirroredLift * 0.5);
        this.underwaterEcho.alpha = 0.58 + 0.16 * Math.sin(this.elapsed * 3.5);
      }

      // 16-30s: Sleeping Root rises smoothly as soon as player crosses Island 1 so fast sprinters never hit an unlifted wall!
      if (this.body.x > 460 || this.pondFirstJumpDone) {
        if (this.body.x > 460) {
          this.pondRootLiftProgress = Math.min(1, this.pondRootLiftProgress + dt * 1.45);
          this.applySleepingRootGeometry();
        }
      }

      // 30-48s: Colossal Memory Whale Eye awakens slowly when player steps onto spine (`x > 1020`)!
      if (this.body.x > 1020) {
        if (!this.whaleEyeAwakened) {
          this.whaleEyeAwakened = true;
          this.worldFlags.add('pond_whale_awoke');
          this.audio.playWhaleEyeAwaken();
          this.audio.releaseIntroBgm('act1');
          this.spawnWaterRipple(1460, wy, 240, 0x9cf0e6);
          if (!this.seenWhispers.has('ev:whale_eye_open')) {
            this.seenWhispers.add('ev:whale_eye_open');
            const w = STORY_EVENT_WHISPERS_V2.whale_eye_open;
            if (w) this.callbacks.onStoryWhisper?.(w.speaker, w.line);
          }
        }
        this.whaleEyeOpenness = Math.min(1, this.whaleEyeOpenness + dt * 0.42);
      }

      // 68-90s: Pebble drops below upper white scar hinting future return path!
      if (!this.pondPebbleDropped && this.body.x > 1880) {
        this.pondPebbleDropped = true;
        this.vfx.spawnBurst(1860, 265, 8, 0xe8fbff, 15, 65, 3.5, 1.1, 340, false);
        this.spawnWaterRipple(1860, wy, 120, 0xd8faff);
      }
    } else if (this.room.isWaterEmergeScene) {
      // 2. MOST CRUCIAL SCENE (`m2_mirror`): Underwater child mimics habit -> breaks surface with ZERO speed interruption!
      const wy = this.room.waterY ?? 736;
      const emerged = this.worldFlags.has('act2_water_emerge');
      if (!emerged) {
        this.underwaterEcho.visible = true;
        this.underwaterEcho.hasLimbs = true;
        this.underwaterEcho.x += (this.body.x + this.body.facing * 26 - this.underwaterEcho.x) * Math.min(1, dt * 8);
        this.underwaterEcho.y = wy + 18;
        this.underwaterEcho.alpha = 0.82;

        if (this.body.x > 640) {
          // SEAMLESS EMERGENCE: preserve exact vx, vy, facing, held keys — ZERO popup freeze!
          this.worldFlags.add('act2_water_emerge');
          this.flushPendingOpportunities();
          const manifested = syncManifestationAtMirror(this.save.styleMemory);
          this.save.growthTier = 4;
          this.waterEmergingT = 1.65;
          this.underwaterEcho.visible = false;

          this.spawnWaterRipple(this.body.x, wy, 220, this.getDominantColor());
          this.vfx.spawnBurst(this.body.x, wy - 10, 34, this.getDominantColor(), 110, 390, 5.5, 0.72, 240);
          this.vfx.spawnRing(this.body.x, wy - 24, 175, 0xffffff, 0.55, 4);
          this.audio.playSfx('echo_bell', 0.02, 1.0, true);
          this.audio.playSfx('step_water', 0.05, 1.0, true);

          if (manifested) {
            const prof = HERO_PROFILE_V2[manifested];
            this.audio.playVoice(prof.emergeVoice);
            this.callbacks.onTransientToast(prof.name, prof.emergeLine, prof.cssColor, 3800);
          } else {
            this.callbacks.onTransientToast('이름 없는 빛', '세 잔향이 겹친 몸으로 수면을 뚫고 올라왔다', '#e8fbff', 3600);
          }
          this.persistNow();
          this.emitHud();
        }
      } else {
        this.underwaterEcho.visible = false;
      }
    } else if (this.room.id === 'm1_backside') {
      // First Return (12-15m): water mirror mirrors player's move slightly AHEAD with arms & knees!
      this.underwaterEcho.visible = true;
      this.underwaterEcho.hasLimbs = true;
      this.underwaterEcho.x += (this.body.x + this.body.facing * 32 - this.underwaterEcho.x) * Math.min(1, dt * 6);
      this.underwaterEcho.y = (this.room.waterY ?? 760) + 18;
      this.underwaterEcho.alpha = 0.74;
    } else {
      this.underwaterEcho.visible = false;
    }

    // 3. Act 6 Tilting Escape (`m6_tilt_escape`) — visual world rotates gently while control axes stay honest!
    if (this.room.isTiltEscape) {
      const targetTilt = Math.sin(this.elapsed * 0.65) * 0.12;
      this.tiltAngleRad += (targetTilt - this.tiltAngleRad) * Math.min(1, dt * 2.5);
    }

    // 4. FINAL 15 SECONDS (`m7_beyond_pond`) — Interactive catch of your own recorded First Jump!
    if (this.room.isFinalPondScene && this.finalYoungSeed && this.finalYoungSeed.active) {
      const ys = this.finalYoungSeed;
      ys.timer += dt;

      if (ys.phase === 'waiting') {
        // Starts leaping as soon as grown player walks onto the pond (`x < 1380`)!
        if (this.body.x < 1380 || ys.timer > 2.2) {
          ys.phase = 'leaping';
          ys.timer = 0;
          // Replay player's personal first recorded jump trajectory (height + horizontal momentum) toward the mirrored left ledge!
          const rec = this.save.firstJump;
          const recH = rec.recorded ? rec.heightPx : 64;
          const recVxAbs = rec.recorded && rec.vx !== undefined ? Math.abs(rec.vx) : 220;
          const recVyAbs = rec.recorded && rec.vy !== undefined ? Math.abs(rec.vy) : 620;
          const heightRatio = Math.max(0.54, Math.min(1.08, recH / 98));
          ys.vx = -Math.max(105, Math.min(245, recVxAbs * 0.56));
          ys.vy = -Math.max(295, Math.min(510, (recVyAbs * 0.62) * (rec.clearedFirstLedge ? 0.88 : heightRatio)));
          this.audio.playDropletNote(1, 0.85);
          this.spawnWaterRipple(ys.x, 756, 80, 0xd8faff);
        }
      } else if (ys.phase === 'leaping') {
        ys.vy += 680 * dt;
        ys.x += ys.vx * dt;
        ys.y += ys.vy * dt;

        // Player actively moves underneath to catch & lift the tiny 1 B seed!
        if (Math.hypot(this.body.x - ys.x, this.body.y - 26 - ys.y) < 88) {
          ys.phase = 'caught';
          ys.timer = 0;
          ys.vx = -170;
          ys.vy = -440;
          ys.noteRang = true;
          this.worldFlags.add('final_seed_caught');
          // The tiny 1 B seed rings the 4th droplet note (`C#6`)!
          this.audio.playDropletNote(3, 1.0);
          this.vfx.spawnRing(ys.x, ys.y, 130, 0xffffff, 0.65, 4);
          this.vfx.spawnBurst(ys.x, ys.y, 28, this.getDominantColor(), 90, 320, 5, 0.7);

          const lin = this.save.styleMemory.manifestedLineage;
          let line = '';
          if (lin) {
            const prof = HERO_PROFILE_V2[lin];
            line = prof.finalLine;
            this.audio.playVoice(prof.finalVoice);
            this.callbacks.onTransientToast(prof.name, prof.finalLine, prof.cssColor, 5200);
          } else {
            line = '말 없이 고개를 끄덕이며, 작은 첫 도약을 두 손으로 받쳐 올렸다.';
            this.callbacks.onTransientToast('', line, '#e8fbff', 5200);
          }

          this.save.clearedOnce = true;
          const endKey = lin ?? 'unaligned';
          if (!this.save.endingsSeen.includes(endKey)) this.save.endingsSeen.push(endKey);
          this.persistNow();
        } else if (ys.y >= 742) {
          // Gently hops again so player never misses their moment to catch it!
          ys.y = 742;
          ys.x = Math.max(580, ys.x);
          ys.phase = 'waiting';
          ys.timer = 1.2;
        }
      } else if (ys.phase === 'caught') {
        ys.vy += 620 * dt;
        ys.x += ys.vx * dt;
        ys.y = Math.min(642, ys.y + ys.vy * dt);
        if (ys.timer > 3.6) {
          ys.phase = 'done';
          const lin = this.save.styleMemory.manifestedLineage;
          const line = lin ? HERO_PROFILE_V2[lin].finalLine : '말 없이 고개를 끄덕이며, 작은 1바이트의 첫 도약을 받쳐 올렸다.';
          this.callbacks.onFinalSequenceComplete(lin, line, this.save);
        }
      }
    }
  }

  private applySleepingRootGeometry(): void {
    const root = this.activePlatforms.find((p) => p.id === 'pond_sleeping_root');
    if (!root) return;
    // Starts nearly horizontal (688 -> 680) and rises dynamically to an inviting incline (688 -> 590)
    const liftedRightY = 684 - (684 - 590) * this.pondRootLiftProgress;
    root.slopeLeftY = 688;
    root.slopeRightY = liftedRightY;
    root.y = Math.min(root.slopeLeftY, root.slopeRightY);
  }

  private addContextSignal(
    oppId: string | null,
    signal: ContextSignal,
    momentumFlow = false,
    momentumLin?: StyleLineage
  ): void {
    if (!oppId || this.room.isGym) return;
    const zone = this.room.opportunities.find((o) => o.oppId === oppId);
    const freeChoices = zone ? zone.freeChoices : true;
    let pend = this.pendingOpps.get(oppId);
    if (!pend) {
      pend = {
        oppId,
        roomId: this.room.id,
        freeChoices,
        signals: new Set(),
        momentumFlowObserved: false,
        lastTouchT: this.elapsed,
      };
      this.pendingOpps.set(oppId, pend);
    }
    pend.signals.add(signal);
    pend.lastTouchT = this.elapsed;
    if (momentumFlow) {
      pend.momentumFlowObserved = true;
      pend.momentumLineage = momentumLin;
    }
  }

  private commitPendingOpportunity(oppId: string): void {
    const pend = this.pendingOpps.get(oppId);
    if (!pend || pend.signals.size === 0) return;
    this.pendingOpps.delete(oppId);
    recordOpportunity(this.save.styleMemory, {
      roomId: pend.roomId,
      oppId: pend.oppId,
      freeChoices: pend.freeChoices,
      signals: Array.from(pend.signals),
      momentumFlowObserved: pend.momentumFlowObserved,
      momentumLineage: pend.momentumLineage,
    });
    this.save.growthTier = computeGrowthTierFromProgress(this.save);
  }

  private flushPendingOpportunities(): void {
    for (const oppId of Array.from(this.pendingOpps.keys())) {
      this.commitPendingOpportunity(oppId);
    }
  }

  private gainLearningBytes(bytesDelta: number | string, dustDelta: number): void {
    if (bytesDelta && bytesDelta !== '0') {
      this.save.learningBytes = addLearningBytes(this.save.learningBytes, bytesDelta);
    }
    if (dustDelta > 0) {
      this.save.echoDust += dustDelta;
    }
    this.save.growthTier = computeGrowthTierFromProgress(this.save);
  }

  private findNearestThreat(maxDist: number): { x: number; y: number; oppId: string | null } | null {
    let best: { x: number; y: number; oppId: string | null } | null = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - this.body.x, e.y - (this.body.y - 20));
      if (d < bestD) {
        bestD = d;
        best = { x: e.x, y: e.y, oppId: e.oppId };
      }
    }
    if (this.boss && !this.boss.dead && this.boss.engaged) {
      const d = Math.hypot(this.boss.x - this.body.x, this.boss.y - (this.body.y - 20));
      if (d < bestD) {
        best = { x: this.boss.x, y: this.boss.y, oppId: this.room.opportunities[0]?.oppId ?? null };
      }
    }
    return best;
  }

  private isNearHazard(x: number, y: number): boolean {
    for (const p of this.activePlatforms) {
      if (p.kind === 'hazard_bramble' && x > p.x - 24 && x < p.x + p.w + 24 && Math.abs(y - p.y) < 40) {
        return true;
      }
    }
    return false;
  }

  private getSurfaceUnderFoot(): 'moss' | 'water' | 'scale' | 'glass' | 'stone' {
    for (const p of this.activePlatforms) {
      if (this.body.x >= p.x && this.body.x <= p.x + p.w && Math.abs(this.body.y - p.y) < 22) {
        return p.surface ?? 'moss';
      }
    }
    return 'moss';
  }

  private spawnWaterRipple(x: number, y: number, maxR: number, color: number): void {
    const gpHint = getEarlyHintWeights(this.save.styleMemory).gp;
    this.ripples.push({ x, y, r: 8, maxR, life: 0.9, maxLife: 0.9, color, thickness: 1.8 + gpHint * 2.4 });
  }

  private triggerShake(mag: number, dur: number): void {
    if (!this.save.settings.screenShake) return;
    // Cap shake gently at 4px max on worldLayer only — NEVER shakes or flips background!
    this.shakeMag = Math.min(4.0, Math.max(this.shakeMag, mag * 0.55));
    this.shakeT = Math.min(0.18, Math.max(this.shakeT, dur * 0.75));
  }

  private hasAbility(_id: CommonAbilityId): boolean {
    // v15 Core Philosophy: All core traversal verbs are unlocked from second 0 so JEPA learns consistent physics!
    return true;
  }

  private getDominantColor(): number {
    const lin = this.save.styleMemory.manifestedLineage;
    if (lin === 'gp') return 0x7ce8ff;
    if (lin === 'gem') return 0xff82c8;
    if (lin === 'claude') return 0xff9c4d;
    return 0xdcfbff;
  }

  private computeBaseWorldScale(vw: number, vh: number): number {
    return vw >= vh
      ? Math.max(0.68, Math.min(1.36, vh / 760))
      : Math.max(0.56, Math.min(0.88, vw / 640));
  }

  private renderScene(dt: number, alpha: number): void {
    const vw = this.app.screen.width || 1280;
    const vh = this.app.screen.height || 720;
    const worldScale = this.computeBaseWorldScale(vw, vh);
    const virtW = vw / worldScale;

    // Interpolate player render position between fixed physics frames for butter-smooth 60/120/144Hz!
    const rx = this.prevBodyX + (this.body.x - this.prevBodyX) * alpha;
    const ry = this.prevBodyY + (this.body.y - this.prevBodyY) * alpha;

    // Spawn crisp Ori hero sprite ghost trails during Dash & Bash!
    if (this.body.dashT > 0 && Math.floor(this.elapsed * 45) % 2 === 0) {
      this.renderer.spawnHeroGhost(rx, ry, this.body.facing, this.getDominantColor());
    }

    // Smart Ori Duel Camera + Portrait Safe Framing (NEVER lets player or boss fly off portrait edges!)
    const duelActive = Boolean(this.boss && !this.boss.dead && this.boss.engaged);
    let desiredDuelZoom = 1.0;
    let focusX = rx + this.camLookAhead;
    let focusY = ry;
    if (duelActive && this.boss) {
      if (this.bossCinemaT > 0) {
        focusX = this.boss.x;
        focusY = this.boss.y;
        desiredDuelZoom = vw < vh ? 0.96 : 1.08;
      } else if (vw < vh) {
        focusX = (rx + this.boss.x) * 0.5;
        focusY = ry * 0.62 + this.boss.y * 0.38;
        const neededSpanX = Math.max(660, Math.abs(this.boss.x - rx) + 340);
        const targetEffScale = Math.max(0.32, Math.min(worldScale, vw / neededSpanX));
        desiredDuelZoom = Math.max(0.48, Math.min(0.96, targetEffScale / worldScale));
      } else {
        focusX = rx * 0.7 + this.boss.x * 0.3;
        focusY = ry * 0.72 + this.boss.y * 0.28;
        const sep = Math.hypot(this.boss.x - rx, this.boss.y - ry);
        const minFitZoom = Math.min(
          1.0,
          Math.max(
            vw / Math.max(1, this.room.width * worldScale),
            vh / Math.max(1, (this.room.height - 6) * worldScale)
          )
        );
        desiredDuelZoom = Math.max(Math.max(0.86, minFitZoom), Math.min(1.0, 1.08 - sep / 1950));
      }
    }
    this.duelZoom += (desiredDuelZoom - this.duelZoom) * Math.min(1, dt * 3.8);
    const effScale = worldScale * this.duelZoom;
    const effVirtW = vw / effScale;
    const effVirtH = vh / effScale;

    // Smooth subtle horizontal lookahead (moves ONLY while actively running — never jerks when turning in combat!)
    if (!duelActive && Math.abs(this.body.vx) > 65) {
      const desiredLook = this.body.facing * Math.min(110, virtW * 0.08);
      this.camLookAhead += (desiredLook - this.camLookAhead) * Math.min(1, dt * 2.4);
    }

    const targetCamX = Math.max(0, Math.min(Math.max(0, this.room.width - effVirtW), focusX - effVirtW * 0.5));
    let targetCamY = this.camY;
    if (duelActive) {
      targetCamY = Math.max(0, Math.min(Math.max(0, this.room.height - effVirtH), focusY - effVirtH * 0.54));
    } else {
      const screenPlayerY = ry - this.camY;
      if (screenPlayerY < effVirtH * 0.34) {
        targetCamY = ry - effVirtH * 0.34;
      } else if (screenPlayerY > effVirtH * 0.68 || this.body.onGround) {
        targetCamY = ry - effVirtH * 0.58;
      }
      targetCamY = Math.max(0, Math.min(Math.max(0, this.room.height - effVirtH), targetCamY));
    }

    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 6.5);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 5.2);

    const dampPunch = Math.pow(0.76, dt * 60);
    this.camPunchX *= dampPunch;
    this.camPunchY *= dampPunch;
    if (Math.abs(this.camPunchX) < 0.2) this.camPunchX = 0;
    if (Math.abs(this.camPunchY) < 0.2) this.camPunchY = 0;

    const shakeX = (this.shakeT > 0 ? (Math.random() * 2 - 1) * this.shakeMag : 0) + this.camPunchX;
    const shakeY = (this.shakeT > 0 ? (Math.random() * 2 - 1) * this.shakeMag : 0) + this.camPunchY;

    const pVis: PlayerVisualV2 = {
      x: rx,
      y: ry,
      vx: this.body.vx,
      vy: this.body.vy,
      facing: this.body.facing,
      onGround: this.body.onGround,
      growthTier: this.save.growthTier,
      manifestedLineage: this.save.styleMemory.manifestedLineage,
      earlyHints: getEarlyHintWeights(this.save.styleMemory),
      animState: this.animState,
      animTime: this.animTime,
      squashX: this.squashX,
      squashY: this.squashY,
      invulnT: this.invulnT,
      chargeRatio: this.pulseHoldChargeVisual,
      overclockT: this.overclockT,
      gliding: this.body.gliding,
      waterEmergingT: this.waterEmergingT,
      wallDir: this.body.wallDir,
      healRatio: this.healChannelT > 0 ? 1 - this.healChannelT / this.healChannelDur : 0,
      comboStep: this.activeAttackComboStep,
      slamming: this.body.slamming,
    };

    this.vfx.updateScarf(rx - this.body.facing * 6, ry - 20, this.body.facing, this.elapsed, dt);
    this.vfx.updateAndRender(
      dt,
      this.elapsed,
      this.getDominantColor(),
      0xffffff,
      false,
      rx,
      ry - 20,
      () => this.audio.playOrbAbsorb()
    );

    const lowHpRatio = this.hp > 0 && this.hp <= this.save.maxHp * 0.25 ? 1 - this.hp / Math.max(1, this.save.maxHp * 0.25) : 0;
    const healRatio = this.healChannelT > 0 ? 1 - this.healChannelT / this.healChannelDur : 0;

    const liveRoomView: RoomDefV2 =
      this.activeWaterY === this.room.waterY && this.activeUpdrafts.length === (this.room.updrafts?.length ?? 0)
        ? this.room
        : { ...this.room, waterY: this.activeWaterY, updrafts: this.activeUpdrafts };

    this.renderer.renderFrame(
      liveRoomView,
      this.camX,
      this.camY,
      shakeX,
      shakeY,
      effScale,
      vw,
      vh,
      this.elapsed,
      dt,
      pVis,
      this.activePlatforms,
      this.worldFlags,
      this.collectedIds,
      this.mediums,
      this.echo,
      this.enemies,
      this.enemyBolts,
      this.playerWaves,
      this.boss,
      this.ripples,
      this.whaleEyeOpenness,
      this.underwaterEcho,
      this.finalYoungSeed
        ? { active: this.finalYoungSeed.active, x: this.finalYoungSeed.x, y: this.finalYoungSeed.y, noteRang: this.finalYoungSeed.noteRang }
        : null,
      this.tiltAngleRad,
      this.vfx,
      this.input.isTouchUser,
      this.camZoomPulse,
      this.roomFadeAlpha,
      lowHpRatio,
      healRatio,
      this.speedLineT,
      this.bossCinemaT > 0 ? Math.min(1, this.bossCinemaT / 0.35) : 0,
      this.bash.active
        ? {
            anchorX: this.bash.anchorX,
            anchorY: this.bash.anchorY,
            aimX: this.bash.aimX,
            aimY: this.bash.aimY,
            holdFrac: Math.min(1, this.bash.holdT / this.bash.maxHold),
          }
        : null,
      this.ai.visual,
      this.unknownBoss,
      this.input.activeDevice
    );
  }

  private computeContextualHint(): string | null {
    // Clean minimal in-world hints handle tutorials! Only show bottom whisper for final 15s catch.
    if (this.room.isFinalPondScene && this.finalYoungSeed && this.finalYoungSeed.phase !== 'caught' && this.finalYoungSeed.phase !== 'done') {
      return '왼쪽 수면으로 다가가 뛰어오르는 작은 빛의 등을 받쳐 주세요';
    }
    return null;
  }

  public emitHud(): void {
    let interactPrompt: string | null = null;
    const bossCombatActive = Boolean(this.boss && !this.boss.dead && this.boss.engaged);
    if (!bossCombatActive && this.room.shrine && Math.hypot(this.body.x - this.room.shrine.x, this.body.y - this.room.shrine.y) < 92) {
      const dev = this.input.activeDevice;
      const keyLbl = dev === 'touch' ? '확인' : dev === 'keyboard' ? 'E' : '↑(십자키)';
      interactPrompt = `${keyLbl} · ${this.room.shrine.name}`;
    }

    const lin = this.save.styleMemory.manifestedLineage;
    const showName = this.save.growthTier >= 4 && lin !== null;

    this.callbacks.onHudUpdate({
      hp: Math.ceil(this.hp),
      maxHp: this.save.maxHp,
      focus: Math.floor(this.focus),
      maxFocus: this.save.maxFocus,
      bytesText: formatIntegerBytesSI(this.save.learningBytes, this.save.settings.scaleUnit),
      echoDust: this.save.echoDust,
      roomId: this.room.id,
      roomName: this.room.name,
      act: this.room.act,
      growthTier: this.save.growthTier,
      manifestedLineage: lin,
      heroName: showName ? HERO_PROFILE_V2[lin].name : null,
      echoUnlocked: this.hasAbility('echo_reverberate'),
      echoImprintKind: this.echo.history[this.echo.selectedIndex]?.kind ?? null,
      echoMode: this.echo.mode,
      specialUnlocked: this.save.growthTier >= 4,
      reasoningUnlocked: this.hasAbility('reasoning_cross'),
      boss:
        this.boss && !this.boss.dead && this.boss.engaged
          ? {
              name: this.boss.name,
              subtitle: this.boss.subtitle,
              hp: Math.ceil(this.boss.hp),
              maxHp: this.boss.maxHp,
              poise: Math.round(this.boss.poise),
              maxPoise: this.boss.maxPoise,
              phase: this.boss.phase,
              broken: this.boss.state === 'broken',
              blockedLane: this.boss.blockedLane,
              tacticalHint: this.boss.tacticalHint,
            }
          : this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged
            ? {
                name: this.unknownBoss.spec.name,
                subtitle: this.unknownBoss.spec.subtitle,
                hp: Math.ceil(this.unknownBoss.hp),
                maxHp: this.unknownBoss.maxHp,
                poise: Math.round(this.unknownBoss.poise),
                maxPoise: this.unknownBoss.maxPoise,
                phase: this.unknownBoss.phase,
                broken: this.unknownBoss.state === 'broken',
                blockedLane: null,
                tacticalHint:
                  this.unknownBoss.state === 'recover'
                    ? '노출된 빈틈 · AI가 반격 시점을 판단합니다'
                    : `THE UNKNOWN · Phase ${this.unknownBoss.phase} · 온라인 적응 중`,
              }
            : null,
      interactPrompt,
      contextualHint: this.computeContextualHint(),
      combo: this.combo,
      canHeal: this.hp < this.save.maxHp && this.focus >= 35,
      healProgress: this.healChannelT > 0 ? Math.max(0, Math.min(1, 1 - this.healChannelT / this.healChannelDur)) : 0,
      lowHpRatio: this.hp > 0 && this.hp <= this.save.maxHp * 0.25 ? 1 - this.hp / Math.max(1, this.save.maxHp * 0.25) : 0,
      bossCinema:
        this.bossCinemaT > 0 && this.boss
          ? { act: this.room.act, name: this.boss.name, subtitle: this.boss.subtitle }
          : null,
      bashAvailable: this.bash.active || this.findBestBashTarget() !== null,
      fActionKind:
        this.bash.active || this.findBestBashTarget() !== null
          ? 'bash'
          : this.echo.aiming || (this.hasAbility('echo_reverberate') && this.echo.tetheredId !== null)
            ? 'echo'
            : null,
      inGame: this.inGame,
      paused: this.paused,
      isGym: Boolean(this.room.isGym),
      activeDevice: this.input.activeDevice,
      combatCue: (() => {
        if (this.enemyBolts.some((b) => !b.reflected && b.parryable && b.life > 0)) return 'golden_parry' as const;
        if (
          (this.boss && !this.boss.dead && this.boss.engaged && (this.boss.state === 'recover' || this.boss.state === 'broken')) ||
          (this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged && (this.unknownBoss.state === 'recover' || this.unknownBoss.state === 'broken'))
        ) {
          return 'boss_exposed' as const;
        }
        if (
          (this.boss && !this.boss.dead && this.boss.engaged && this.boss.state === 'telegraph') ||
          (this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged && this.unknownBoss.state === 'telegraph')
        ) {
          return 'boss_telegraph' as const;
        }
        if (this.enemies.some((e) => !e.dead && e.frontGuard && Math.abs(e.x - this.body.x) < 420)) return 'shield_beetle' as const;
        return null;
      })(),
      ai: (() => {
        const isTrial = this.trialMode !== 'none';
        const actKey = isTrial ? 8 : Math.max(1, Math.min(7, this.room.act));
        const th = ACT_EDUCATION_THEMES[actKey] ?? ACT_EDUCATION_THEMES[1];
        const progPct = this.trialStage
          ? Math.max(0, Math.min(100, Math.round(((this.body.x - this.trialStage.spawnX) / Math.max(1, this.trialStage.goalX - this.trialStage.spawnX)) * 100)))
          : 0;
        const readyInfo = this.ai.getReadinessStatus();
        const fp = this.ai.metrics.styleFingerprint;
        return {
          ready: this.ai.visual.ready,
          actTheme: th.title,
          actSub: th.subtitle,
          trainSteps: this.ai.metrics.trainSteps,
          playerTransitions: this.ai.metrics.playerTransitions,
          confidencePct: Math.round(this.ai.visual.confidence * 100),
          bcMoveAccPct: this.ai.metrics.trainSteps === 0 ? 0 : Math.round(this.ai.metrics.bcMoveAcc * 100),
          jumpRatePct: Math.round(fp.jumpRate * 100),
          dashRatePct: Math.round(fp.dashRate * 100),
          attackRatePct: Math.round(fp.attackRate * 100),
          dreamEpochs: this.ai.metrics.dreamEpochs,
          readinessTier: readyInfo.tier,
          readinessLabel: readyInfo.label,
          readinessPct: readyInfo.pct,
          readinessDetail: readyInfo.detail,
          uncertainty: Number(this.ai.visual.uncertainty.toFixed(2)),
          lastSurprise: Number(this.ai.visual.lastSurprise.toFixed(2)),
          lastPlanMs: Number(this.ai.visual.lastPlanMs.toFixed(2)),
          lastEncodeMs: Number(this.ai.visual.lastEncodeMs.toFixed(2)),
          trainableParams: this.ai.metrics.trainableParams,
          brainSizeKb: Math.round((this.ai.metrics.totalStoredWeights * 4) / 1024),
          latentDim: 48,
          latentPreview16: [...this.ai.visual.latentPreview16],
          latentPredMse: Number(this.ai.metrics.latentPredMse.toFixed(3)),
          shuffleMse: Number(this.ai.metrics.shuffleMse.toFixed(3)),
          onlineAdaptSteps: this.ai.metrics.onlineAdaptSteps,
          partialAutonomy: this.partialAutonomyEnabled,
          trialMode: this.trialMode,
          trialEndless: this.trialEndless,
          trialBoardKey: this.trialBoardKey,
          trialSeed: this.trialSeed,
          trialSector: this.trialSector,
          trialSectorsCleared: this.trialSectorsCleared,
          trialBossesDefeated: this.trialBossesDefeated,
          trialDistanceM: this.getTrialDistanceM(),
          trialScore: this.getTrialCompositeScore(),
          trialDifficulty: this.trialDifficulty,
          trialElapsedSec: Number(this.trialElapsedSec.toFixed(1)),
          trialTotalElapsedSec: Number(this.trialTotalElapsedSec.toFixed(1)),
          trialHandoverLine: this.trialMode === 'handover' ? '이제 고양이가 혼자 달려요. 첫 점프를 지켜보세요.' : null,
          trialProgressPct: progPct,
          idleSecondsLeft: this.trialMode === 'running' && this.trialIdleSec >= 0.6
            ? Math.ceil(GameV2.IDLE_LIMIT - this.trialIdleSec) : null,
          drillRemainingSec: Math.max(0, Math.ceil(this.trialDrillRemainSec)),
          unknownBossName: this.unknownBoss ? this.unknownBoss.spec.name : null,
        };
      })(),
    });
  }

  // =========================================================================
  // QA & Verification Harness (cleanly isolated from normal gameplay saves)
  // =========================================================================
  public getDiagnostics() {
    const sorted = [...this.frameDeltasMs].sort((a, b) => a - b);
    const p95 = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
    const p99 = sorted.length ? sorted[Math.floor(sorted.length * 0.99)] : 0;
    return {
      roomId: this.room.id,
      act: this.room.act,
      x: Math.round(this.body.x),
      y: Math.round(this.body.y),
      vx: Math.round(this.body.vx),
      vy: Math.round(this.body.vy),
      onGround: this.body.onGround,
      hp: this.hp,
      learningBytes: this.save.learningBytes,
      bytesFormatted: formatIntegerBytesSI(this.save.learningBytes, this.save.settings.scaleUnit),
      growthTier: this.save.growthTier,
      styleMemory: this.save.styleMemory,
      abilities: [...this.save.abilities],
      worldFlags: Array.from(this.worldFlags),
      visitedRooms: [...this.save.visitedRooms],
      seenExits: [...this.save.seenExits],
      seenObstacles: [...this.save.seenObstacles],
      firstJump: this.save.firstJump,
      whaleEyeOpenness: Number(this.whaleEyeOpenness.toFixed(2)),
      pondRootLiftProgress: Number(this.pondRootLiftProgress.toFixed(2)),
      echoMode: this.echo.mode,
      echoHistory: this.echo.history,
      tuningName: this.tuning.name,
      playedAudioAssets: Array.from(this.audio.playedAssetsLog),
      frameSamples: sorted.length,
      frameP95Ms: Number(p95.toFixed(2)),
      frameP99Ms: Number(p99.toFixed(2)),
      justDodgeCritActive: this.justDodgeCritT > 0,
      camZoomPulse: Number(this.camZoomPulse.toFixed(4)),
      bossDiag: this.boss
        ? {
            id: this.boss.id,
            hp: Math.ceil(this.boss.hp),
            maxHp: this.boss.maxHp,
            poise: Math.round(this.boss.poise),
            maxPoise: this.boss.maxPoise,
            phase: this.boss.phase,
            state: this.boss.state,
            activePattern: this.boss.activePattern,
            blockedLane: this.boss.blockedLane,
            dead: this.boss.dead,
            phase2TerrainTriggered: this.boss.phase2TerrainTriggered,
            decoyCount: this.boss.decoys.length,
            ringWaveActive: Boolean(this.boss.ringWave?.active),
            gridLineCount: this.boss.gridLines.length,
            vortexPullX: this.boss.vortexPullX,
          }
        : null,
      v12VisualDiag: this.renderer.getV12VisualDebugInfo(),
      activePlatformCount: this.activePlatformBases.length,
      movingPlatformCount: this.activePlatformBases.filter((p) => p.kind === 'moving').length,
      crumblePlatformCount: this.activePlatformBases.filter((p) => p.kind === 'crumble').length,
      miragePlatformCount: this.activePlatformBases.filter((p) => p.kind === 'fake_mirage').length,
      activeUpdraftCount: this.activeUpdrafts.length,
      activeWaterY: this.activeWaterY ?? null,
      enemyDiag: this.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        x: Math.round(e.x),
        y: Math.round(e.y),
        hp: Math.ceil(e.hp),
        frontGuard: e.frontGuard,
        shellCracked: e.shellCracked,
        exposedT: Number(e.exposedT.toFixed(2)),
        telegraphT: Number(e.telegraphT.toFixed(2)),
        dead: e.dead,
      })),
      boltCount: this.enemyBolts.length,
      parryableBoltCount: this.enemyBolts.filter((b) => b.parryable && !b.reflected).length,
      reflectedBoltCount: this.enemyBolts.filter((b) => b.reflected).length,
      healChannelT: Number(this.healChannelT.toFixed(2)),
      lastSparkUsedInRoom: this.lastSparkUsedInRoom,
      bossDyingT: Number(this.bossDyingT.toFixed(2)),
      bossCinemaT: Number(this.bossCinemaT.toFixed(2)),
      bashActive: this.bash.active,
      duelZoom: Number(this.duelZoom.toFixed(3)),
      speedLineT: Number(this.speedLineT.toFixed(2)),
      roomFadeAlpha: Number(this.roomFadeAlpha.toFixed(2)),
      aiDiag: {
        ready: this.ai.visual.ready,
        weightChecksumHex: this.ai.getWeightChecksumHex(),
        inferredGoal: this.ai.goals.active,
        goalExamples: this.ai.goals.snapshot().length,
        metrics: this.ai.metrics,
        trialRecord: this.ai.trialRecord,
        trialMode: this.trialMode,
        trialSeed: this.trialSeed,
        trialDifficulty: this.trialDifficulty,
        trialElapsedSec: Number(this.trialElapsedSec.toFixed(2)),
        partialAutonomyEnabled: this.partialAutonomyEnabled,
        isPartialAssist: this.ai.visual.isPartialAssist,
        predictedBranchesCount: this.ai.visual.branches.length,
        lastSurprise: Number(this.ai.visual.lastSurprise.toFixed(3)),
        unknownBossDiag: this.unknownBoss
          ? {
              name: this.unknownBoss.spec.name,
              silhouette: this.unknownBoss.spec.silhouette,
              hp: Math.ceil(this.unknownBoss.hp),
              maxHp: this.unknownBoss.maxHp,
              phase: this.unknownBoss.phase,
              state: this.unknownBoss.state,
              activeMove: this.unknownBoss.activeMove,
              dead: this.unknownBoss.dead,
            }
          : null,
      },
    };
  }

  public setScriptedInput(override: Partial<InputStateV2> | null): void {
    this.scriptedInput = override;
  }

  public stepFixedForQa(inp: Partial<InputStateV2>, steps: number): void {
    const base: InputStateV2 = {
      moveX: 0,
      moveY: 0,
      aimX: 0,
      aimY: 0,
      aimActive: false,
      jumpHeld: false,
      jumpPressed: false,
      jumpReleased: false,
      dashPressed: false,
      pulseHeld: false,
      pulsePressed: false,
      pulseReleased: false,
      pulseChargeSec: 0,
      echoHeld: false,
      echoPressed: false,
      echoReleased: false,
      specialPressed: false,
      healPressed: false,
      reasoningPressed: false,
      interactPressed: false,
      upgradePressed: false,
      mapPressed: false,
      pausePressed: false,
      anyGameplayInput: true,
      isTouchUser: false,
      ...inp,
    };
    for (let i = 0; i < steps; i++) {
      this.fixedStep(i === 0 ? base : { ...base, jumpPressed: false, dashPressed: false, pulsePressed: false, pulseReleased: false, echoPressed: false, echoReleased: false, healPressed: false }, FIXED_DT);
      if (i % 2 === 1 || i === steps - 1) {
        this.renderScene(FIXED_DT * 2, 1);
      }
    }
    this.emitHud();
  }

  public setEchoMode(mode: 'A' | 'B'): void {
    this.echo.mode = mode;
    this.emitHud();
  }

  public setTuningPreset(preset: 'v2' | 'era10'): void {
    this.tuning = preset === 'era10' ? TUNING_REF_ERA10 : TUNING_V2;
  }

  /** Distinct YuE2-3B boss BGM routing & Phase-2 tempo lift across all 7 Acts (100% YuE2 masters). */
  private getBossBgmSpec(act: number, phase: number): { track: 'act4' | 'act5' | 'act6_7' | 'boss'; rate: number } {
    const pBoost = phase >= 3 ? 0.05 : phase >= 2 ? 0.035 : 0;
    if (act === 7) return { track: 'act6_7', rate: Math.min(1.14, 1.05 + pBoost) };
    if (act === 5) return { track: 'act5', rate: Math.min(1.15, 1.11 + pBoost * 0.7) };
    if (act === 4) return { track: 'act4', rate: Math.min(1.14, 1.08 + pBoost * 0.8) };
    if (act === 6) return { track: 'boss', rate: Math.min(1.12, 0.94 + pBoost) };
    if (act === 3) return { track: 'boss', rate: Math.min(1.12, 1.03 + pBoost) };
    if (act === 2) return { track: 'boss', rate: Math.min(1.12, 0.97 + pBoost) };
    return { track: 'boss', rate: Math.min(1.12, 1.0 + pBoost) };
  }

  public getMinimapState() {
    return {
      room: this.room,
      activeWaterY: this.activeWaterY,
      activePlatforms: this.activePlatforms,
      worldFlags: this.worldFlags,
      enemies: this.enemies,
      boss: this.boss,
      unknownBoss: this.unknownBoss,
      playerX: this.body.x,
      playerY: this.body.y,
    };
  }

  public setRenderDebug(flags: Partial<typeof this.renderer.debug>): void {
    Object.assign(this.renderer.debug, flags);
    this.renderScene(0.016, 1);
  }

  // =========================================================================
  // Real JEPA Neural Education, Act 7 Partial Autonomy & Final Chapter Independence
  // =========================================================================
  public togglePartialAutonomy(force?: boolean): boolean {
    this.followOnce = false;
    this.clearAutoCommands();
    this.partialAutonomyEnabled = force !== undefined ? force : !this.partialAutonomyEnabled;
    if (!this.partialAutonomyEnabled) {
      this.ai.visual.isPartialAssist = false;
      this.playerIdleForAutoT = 0;
    }
    this.callbacks.onTransientToast(
      this.partialAutonomyEnabled ? '7막 자아 · 부분 자율 활성화' : '부분 자율 해제 · 직접 조작',
      this.partialAutonomyEnabled ? '손을 놓으면 학습한 AI가 스스로 이동·회피합니다 (키 입력 시 즉시 복귀)' : undefined,
      '#80ffdb',
      2200
    );
    this.emitHud();
    return this.partialAutonomyEnabled;
  }

  public skipTrialHandover(): void {
    if (this.trialMode !== 'handover') return;
    this.trialHandoverT = 0;
    this.trialMode = 'running';
    this.ai.visual.isAutonomyActive = true;
    this.body.facing = 1;
    this.audio.playDropletNote(2, 0.95);
    this.emitHud();
  }

  public getTrialDistanceM(): number {
    const curM = this.trialStage
      ? Math.max(0, Math.round((Math.max(this.trialMaxX, this.body.x) - this.trialStage.spawnX) / 28))
      : 0;
    return this.trialPriorDistanceM + curM;
  }

  public getTrialCompositeScore(): number {
    return this.trialSectorsCleared * 10000 + this.trialBossesDefeated * 4000 + this.getTrialDistanceM();
  }

  public buildEndlessSummary(): EndlessRunSummary {
    const m = this.ai.metrics;
    const planMs = this.ai.visual.lastPlanMs > 0.05 ? this.ai.visual.lastPlanMs : this.ai.visual.lastEncodeMs || 2.1;
    return {
      boardKey: this.trialBoardKey,
      baseSeed: this.trialBaseSeed || this.trialSeed,
      sectorSeed: this.trialSeed,
      sector: this.trialSector,
      sectorsCleared: this.trialSectorsCleared,
      distanceM: this.getTrialDistanceM(),
      bossesDefeated: this.trialBossesDefeated,
      totalElapsedSec: Number(Math.max(0.1, this.trialTotalElapsedSec).toFixed(1)),
      score: this.getTrialCompositeScore(),
      avgPlanMs: Number(planMs.toFixed(2)),
      trainSteps: m.trainSteps,
      playerTransitions: m.playerTransitions,
      checksum: this.ai.getWeightChecksumHex(),
    };
  }

  /**
   * Launch Final Chapter — Endless Autonomous Trial ("무한 자율 트라이얼" / Daily Seed Challenge):
   *  - Generates an infinite chain of unseen procedural stages + procedural THE UNKNOWN bosses
   *  - Verifies physical traversability via independent physics check (NEVER exposes path to AI!)
   *  - Runs 100% autonomous JEPA + BC + MPC + live Online Adaptation across Sector 1 -> 2 -> 3 -> ...!
   */
  public startGraduationTrial(
    seed?: number,
    difficulty: TrialDifficulty = this.trialDifficulty,
    skipHandover = false,
    opts?: { endless?: boolean; boardKey?: string }
  ): void {
    const resolvedSeed =
      seed !== undefined && Number.isFinite(seed)
        ? Math.max(1, Math.floor(seed))
        : 70000 + Math.floor(Math.random() * 89999);

    if (this.trialMode === 'none' && !this.room.isGym && !this.room.id.startsWith('trial_seed_')) {
      this.trialReturnPos = {
        roomId: this.save.currentRoomId,
        x: this.save.spawnX,
        y: this.save.spawnY,
      };
    }

    this.trialEndless = opts?.endless !== undefined ? opts.endless : true;
    this.trialBoardKey = opts?.boardKey ?? 'endless';
    this.trialBaseSeed = resolvedSeed;
    this.trialSector = 1;
    this.trialSectorsCleared = 0;
    this.trialBossesDefeated = 0;
    this.trialPriorDistanceM = 0;
    this.trialTotalElapsedSec = 0;

    // Snapshot whatever the player actually trained so test-time online adaptation never forgets player's skills!
    if (this.ai.metrics.trainSteps > 0) {
      this.ai.snapshotTrialAnchor();
    }

    this.hp = this.save.maxHp;
    this.focus = this.save.maxFocus;
    this.mountEndlessSector(resolvedSeed, difficulty, skipHandover);
  }

  private mountEndlessSector(sectorSeed: number, difficulty: TrialDifficulty, skipHandover: boolean): void {
    this.endSuggestedRoute();
    this.trialSeed = sectorSeed;
    this.trialDifficulty = difficulty;
    this.trialStage = buildVerifiedProceduralTrial(sectorSeed, difficulty);
    this.trialElapsedSec = 0;
    this.trialStuckSec = 0;
    this.trialMaxX = this.trialStage.spawnX;
    this.trialIdleSec = 0;
    this.trialIdleX = this.trialStage.spawnX;
    this.trialIdleBossHp = 0;
    // Do not carry the last combat command into the next sector's first input poll.
    this.clearAutoCommands();
    this.trialVictoryDelayT = 0;
    this.trialLastCause = 'pitfall';
    this.trialDrillFocus = null;
    this.trialDrillRemainSec = 0;
    this.unknownBossEngaged = false;
    this.ai.clearTrialDiagnostics();
    this.ai.resetEpisodeBoundary();

    const spec = generateUnknownBossSpec(sectorSeed, difficulty);
    const arenaFloorY = this.trialStage.goalY + 2;
    this.unknownBoss = spawnUnknownBoss(spec, this.trialStage.arenaStartX + 520, arenaFloorY);

    const customRoom = trialStageToRoomDef(this.trialStage);
    customRoom.name = this.trialEndless
      ? `무한 트라이얼 · 구역 ${this.trialSector} (#${sectorSeed})`
      : `졸업시험 · 미지의 영역 #${sectorSeed}`;
    this.mountProceduralRoom(customRoom, this.trialStage.spawnX, this.trialStage.spawnY);

    this.invulnT = 0.7;
    this.inGame = true;
    this.paused = false;

    if (skipHandover || this.trialSector > 1) {
      this.trialMode = 'running';
      this.trialHandoverT = 0;
      this.ai.visual.isAutonomyActive = true;
    } else {
      this.trialMode = 'handover';
      this.handoverFrameAt = null;
      this.trialHandoverT = 2.6;
      this.ai.visual.isAutonomyActive = false;
      this.body.facing = -1;
      this.audio.playDropletNote(0, 0.9);
      this.vfx.spawnRing(this.body.x, this.body.y - 20, 96, 0xffe885, 0.7, 3.2);
    }

    this.audio.releaseIntroBgm('act6_7');
    this.emitHud();
  }

  /** Cleanly exit ANY mode (including Running Trial, Handover, Drill, or Boss Rematch) back to Main Title! */
  public exitToMainMenu(): void {
    this.cancelBossRematchIfActive();
    this.audio.stopBgm(0.2);
    this.endSuggestedRoute();
    this.trialMode = 'none';
    this.trialStage = null;
    this.unknownBoss = null;
    this.unknownBossEngaged = false;
    this.ai.visual.isAutonomyActive = false;
    this.trialReturnPos = null;
    this.persistNow();
    if (this.ai.isSpectatingSharedBrain) {
      void this.ai.restorePersonalBrainIfSpectating();
    } else {
      void this.ai.persistToIndexedDB();
    }
    this.inGame = false;
    this.paused = false;
    this.callbacks.onReturnTitle();
  }

  /**
   * Focused Retraining Drill ("집중 추가 교육"):
   * Spawns a fresh training-only practice course (NEVER the same seed as the unseen exam!)
   * where the player takes direct manual control for 35s to demonstrate jumping/hazards/dodging
   * while JEPA+BC trains live at 10Hz + consolidates in Dream before returning to the exam!
   */
  public startFocusedRetrainingDrill(weakSkill: TrialFailureDiagnosis['weakestSkill'], baseSeed: number): void {
    const drillSeed = (((baseSeed ^ 0x9e3779b9) >>> 0) % 40000) + 3000; // strictly separate seed space!
    const drillDiff: TrialDifficulty = weakSkill === 'boss_dodge' ? 'standard' : 'assisted';
    this.trialStage = buildVerifiedProceduralTrial(drillSeed, drillDiff);
    this.trialMode = 'drill';
    this.trialDrillFocus = weakSkill;
    this.trialDrillRemainSec = 32;
    this.trialElapsedSec = 0;
    this.unknownBoss = null;
    this.unknownBossEngaged = false;
    this.ai.visual.isAutonomyActive = false;
    this.ai.resetEpisodeBoundary();

    if (weakSkill === 'boss_dodge' || weakSkill === 'counter_attack') {
      const drillBossSpec = generateUnknownBossSpec(drillSeed, 'assisted');
      this.unknownBoss = spawnUnknownBoss(drillBossSpec, this.trialStage.arenaStartX + 460, this.trialStage.goalY + 2);
      this.unknownBossEngaged = true;
    }

    const drillRoom = trialStageToRoomDef(this.trialStage);
    drillRoom.name = `집중 재교육 · ${weakSkill === 'boss_dodge' ? '보스 회피 시범' : weakSkill === 'hazard_evasion' ? '장애물 회피 시범' : '도약·착지 시범'}`;
    const startX = weakSkill === 'boss_dodge' ? this.trialStage.arenaStartX + 120 : this.trialStage.spawnX;
    const startY = weakSkill === 'boss_dodge' ? this.trialStage.goalY : this.trialStage.spawnY;
    this.mountProceduralRoom(drillRoom, startX, startY);
    this.hp = this.save.maxHp;
    this.focus = this.save.maxFocus;
    this.inGame = true;
    this.paused = false;

    this.callbacks.onTransientToast(
      '집중 재교육 시작 · 직접 시범을 보여 주세요',
      '플레이어의 조작을 실시간 JEPA 신경망이 학습합니다 (32초)',
      '#80ffdb',
      3200
    );
    this.emitHud();
  }

  public exitGraduationTrialToShrine(): void {
    if (this.ai.isSpectatingSharedBrain) {
      void this.ai.restorePersonalBrainIfSpectating();
    }
    this.trialMode = 'none';
    this.trialStage = null;
    this.unknownBoss = null;
    this.unknownBossEngaged = false;
    this.ai.visual.isAutonomyActive = false;
    this.paused = false;
    const ret = this.trialReturnPos ?? { roomId: this.save.currentRoomId, x: this.save.spawnX, y: this.save.spawnY };
    this.trialReturnPos = null;
    this.loadRoom(ret.roomId, ret.x, ret.y, false);
    this.emitHud();
  }

  private mountProceduralRoom(roomDef: RoomDefV2, spawnX: number, spawnY: number): void {
    this.flushPendingOpportunities();
    this.clearPendingEdges();
    this.room = roomDef;
    this.body = createKinematicBody(spawnX, spawnY);
    this.prevBodyX = spawnX;
    this.prevBodyY = spawnY;
    this.safePosX = spawnX;
    this.safePosY = spawnY;
    this.portalLockT = 0.4;
    this.tiltAngleRad = 0;
    this.crumbleStates.clear();
    this.boss = null;
    this.bossDyingT = 0;
    this.bossDyingRef = null;
    this.bossCinemaT = 0;
    this.activePlatforms = roomDef.platforms.map((p) => ({ ...p }));
    this.activePlatformBases = roomDef.platforms.map((p) => ({ ...p }));
    this.activeUpdrafts = [];
    this.activeWaterY = null;
    this.mediums = roomDef.mediums.map((m) => ({
      id: m.id,
      kind: m.kind,
      x: m.x,
      y: m.y,
      cooldown: 0,
      dashRechargedSinceGround: false,
      pulse: 0,
    }));
    this.enemies = roomDef.enemies.map((e) => spawnEnemyV2(e));
    this.enemyBolts = [];
    this.playerWaves = [];
    this.ripples = [];
    this.vfx.clearRoomFx();
    this.vfx.resetScarf(spawnX, spawnY - 20);
    this.renderer.mountRoomVisuals(roomDef, this.activePlatforms);
    const vw = this.app.screen.width || 1280;
    const vh = this.app.screen.height || 720;
    const worldScale = this.computeBaseWorldScale(vw, vh);
    const virtW = vw / worldScale;
    const virtH = vh / worldScale;
    this.camX = Math.max(0, Math.min(Math.max(0, roomDef.width - virtW), spawnX - virtW * 0.45));
    this.camY = Math.max(0, Math.min(Math.max(0, roomDef.height - virtH), spawnY - virtH * 0.55));
    this.camLookAhead = 0;
    this.aiPrevGoalX = this.trialStage ? this.trialStage.goalX : roomDef.width - 120;
  }

  private buildObservableSnapshot(): ObservableWorldSnapshot {
    const solids = this.buildSolidRects();
    const hazards = this.activePlatforms
      .filter((p) => p.kind === 'hazard_bramble')
      .map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h }));

    const movingPlats: ObservableMovingPlat[] = [];
    for (let i = 0; i < this.activePlatforms.length; i++) {
      const p = this.activePlatforms[i];
      if (p.kind === 'moving') {
        const spd = p.moveSpeed ?? 1.5;
        movingPlats.push({
          x: p.x,
          y: p.y,
          w: p.w,
          vx: Math.cos(this.elapsed * spd) * (p.moveX ?? 0) * spd,
          vy: -Math.sin(this.elapsed * spd) * (p.moveY ?? 0) * spd,
        });
      }
    }

    const threats: ObservableThreat[] = [];
    if (this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged) {
      const ub = this.unknownBoss;
      threats.push({
        x: ub.x,
        y: ub.y,
        vx: ub.vx,
        vy: ub.vy,
        telegraphFrac: ub.state === 'telegraph' ? 1 - ub.stateT / Math.max(0.1, ub.stateDur) : ub.state === 'attack' ? 1 : 0,
        exposed: ub.state === 'recover' || ub.state === 'broken',
        isBoss: true,
        facing: ub.facing,
      });
    } else if (this.boss && !this.boss.dead && this.boss.engaged) {
      const b = this.boss;
      threats.push({
        x: b.x,
        y: b.y,
        vx: b.vx,
        vy: b.vy,
        telegraphFrac: b.state === 'telegraph' ? 1 - b.stateT / Math.max(0.1, b.stateDur) : b.state === 'attack' ? 1 : 0,
        exposed: b.state === 'recover' || b.state === 'broken',
        isBoss: true,
        facing: b.facing,
      });
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      threats.push({
        x: e.x,
        y: e.y,
        vx: e.vx,
        vy: e.vy,
        telegraphFrac: e.telegraphT > 0 ? 1 : 0,
        exposed: e.exposedT > 0 || e.staggerT > 0,
        isBoss: false,
        facing: e.dir,
      });
    }

    const bolts: ObservableBolt[] = this.enemyBolts
      .filter((b) => !b.reflected && b.life > 0)
      .map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, parryable: Boolean(b.parryable) }));

    // Coarse compass toward active target (boss if engaged, else room exit/goalX — strictly coarse direction!)
    let targetX = this.trialStage ? this.trialStage.goalX : this.room.width - 120;
    let targetY = this.trialStage ? this.trialStage.goalY : this.body.y;
    if (this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged) {
      targetX = this.unknownBoss.x;
      targetY = this.unknownBoss.y;
    } else if (this.boss && !this.boss.dead && this.boss.engaged) {
      targetX = this.boss.x;
      targetY = this.boss.y;
    }

    const dxGoal = targetX - this.body.x;
    const dyGoal = targetY - this.body.y;
    return {
      body: this.body,
      solids,
      hazards,
      movingPlats,
      threats,
      bolts,
      goalDirX: dxGoal >= 0 ? 1 : -1,
      goalDirY: Math.max(-1, Math.min(1, dyGoal / 300)),
      goalDistNorm: Math.min(1, Math.abs(dxGoal) / Math.max(400, this.room.width)),
      roomWidth: this.room.width,
      roomHeight: this.room.height,
      waterY: this.activeWaterY,
      hpFrac: Math.max(0, this.hp / Math.max(1, this.save.maxHp)),
      attackCd: this.attackCd,
      canDoubleJump: true,
      canDash: this.trialMode !== 'none' || this.hasAbility('short_dash'),
      canWallJump: this.trialMode !== 'none' || this.hasAbility('residual_wall'),
    };
  }

  private applyDamageToUnknownBoss(damage: number, mode: string): void {
    const b = this.unknownBoss;
    if (!b || b.dead) return;
    const exposed = b.state === 'recover' || b.state === 'broken';
    const mult = mode === 'parry_counter' ? 1.9 : exposed ? 1.65 : 0.72;
    const finalDmg = Math.max(8, Math.round(damage * mult));
    b.hp = Math.max(0, b.hp - finalDmg);
    b.hitFlash = 0.14;
    b.poise = Math.min(b.maxPoise, b.poise + (mode === 'parry_counter' ? 36 : exposed ? 20 : 10));
    this.aiStepHit = true;

    if (b.poise >= b.maxPoise && b.state !== 'broken') {
      b.poise = 0;
      b.state = 'broken';
      b.stateDur = 1.65;
      b.stateT = 1.65;
      this.audio.playCounterShatter();
      this.vfx.spawnRing(b.x, b.y, 145, 0x7ef8ff, 0.42, 4.5);
    } else {
      this.audio.playImpactCrunch(exposed);
    }
    this.hitstopT = Math.max(this.hitstopT, exposed || mode === 'parry_counter' ? 0.055 : 0.025);
    this.triggerShake(exposed ? 6.5 : 3.5, 0.16);
    this.vfx.spawnDirectionalSparks(b.x, b.y, Math.atan2(b.y - this.body.y, b.x - this.body.x), 0.9, 10, b.spec.accent, 340);
    this.vfx.spawnDamageNumber(b.x, b.y - b.spec.radius - 10, `${finalDmg}`, exposed ? '#7ef8ff' : '#ffffff', exposed);

    if (b.hp <= 0) {
      b.dead = true;
      for (const eb of this.enemyBolts) eb.life = 0;
      this.audio.playBreakShatter();
      this.vfx.spawnRing(b.x, b.y, 240, 0xffe885, 0.75, 5.5);
      this.vfx.spawnShards(b.x, b.y, 24, b.spec.accent);
      if (this.trialMode === 'running') {
        this.trialVictoryDelayT = 1.25;
      } else if (this.trialMode === 'drill') {
        this.trialDrillRemainSec = 0.2;
      }
    }
  }

  private triggerTrialFailure(cause: TrialFailureDiagnosis['cause']): void {
    if (this.trialMode !== 'running') return;
    this.trialMode = 'failed';
    this.ai.visual.isAutonomyActive = false;
    this.paused = true;

    const progPct = this.trialStage
      ? Math.max(0, Math.min(100, Math.round(((this.body.x - this.trialStage.spawnX) / Math.max(1, this.trialStage.goalX - this.trialStage.spawnX)) * 100)))
      : 0;
    const bossHpPct = this.unknownBoss && !this.unknownBoss.dead ? Math.round((this.unknownBoss.hp / Math.max(1, this.unknownBoss.maxHp)) * 100) : null;

    this.ai.trialRecord.attempted++;
    this.ai.trialRecord.lastSeed = this.trialSeed;
    this.ai.trialRecord.lastCleared = false;
    this.ai.trialRecord.lastBossDefeated = false;
    this.ai.trialRecord.lastBossName = this.unknownBoss?.spec.name ?? '';
    void this.ai.persistToIndexedDB();

    const summary = this.buildEndlessSummary();
    const diag = this.ai.buildFailureDiagnosis(cause, this.trialTotalElapsedSec, progPct, bossHpPct);
    this.audio.playSfx('hurt', 0.08, 0.85, true);
    this.callbacks.onTrialFailed?.(diag, this.trialBaseSeed || this.trialSeed, this.trialDifficulty, summary);
    this.emitHud();
  }

  private updateAiAndGraduationTrial(inp: InputStateV2, dt: number): void {
    const actStage = this.trialMode !== 'none' ? 8 : Math.max(1, Math.min(7, this.room.act));
    this.ai.tickVisual(dt, actStage);

    // 1. Handover emotional beat ("이제 무엇을 해야 하는지 알려주지 않아도 됩니다.")
    if (this.trialMode === 'handover') {
      this.trialHandoverT = Math.max(0, this.trialHandoverT - dt);
      this.body.facing = this.trialHandoverT > 1.1 ? -1 : 1;
      if (this.trialHandoverT <= 0) {
        this.trialMode = 'running';
        this.ai.visual.isAutonomyActive = true;
        this.audio.playDropletNote(2, 0.95);
        this.vfx.spawnRing(this.body.x, this.body.y - 20, 82, 0x80ffdb, 0.45, 3);
      }
      return;
    }

    // 2. Retraining Drill countdown (player demonstrates manually -> auto Dream consolidation -> ready to retry!)
    if (this.trialMode === 'drill') {
      this.trialDrillRemainSec -= dt;
      if (this.trialDrillRemainSec <= 0) {
        const focus = this.trialDrillFocus ?? 'jump_timing';
        this.trialMode = 'none';
        this.paused = true;
        void this.ai.runDreamTraining(35).then(() => {
          this.callbacks.onTrialDrillDone?.(focus);
        });
        return;
      }
    }

    // 3. Active Graduation Trial timers, boss engagement & THE UNKNOWN boss loop!
    if (this.trialMode === 'running' && this.trialStage) {
      this.trialElapsedSec += dt;
      this.trialTotalElapsedSec += dt;
      if (this.body.x > this.trialMaxX + 24) {
        this.trialMaxX = this.body.x;
        this.trialStuckSec = 0;
      } else if (!this.unknownBossEngaged) {
        this.trialStuckSec += dt;
      }

      if (this.unknownBoss && !this.unknownBoss.dead && !this.unknownBossEngaged && this.body.x >= this.trialStage.arenaStartX + 20) {
        this.unknownBossEngaged = true;
        this.audio.releaseIntroBgm('boss');
        this.vfx.spawnRing(this.unknownBoss.x, this.unknownBoss.y, 220, this.unknownBoss.spec.accent, 0.65, 4.5);
        this.callbacks.onTransientToast(this.unknownBoss.spec.name, `구역 ${this.trialSector} 보스 · 실시간 온라인 적응`, '#ffe885', 2400);
      }

      // Count active simulation time only. Repeating a jump or pacing over the same
      // ground is not progress. In combat, allow retreats and standing attacks.
      const boss = this.unknownBossEngaged ? this.unknownBoss : null;
      const moved = boss ? Math.abs(this.body.x - this.trialIdleX) >= 24 : this.trialStuckSec === 0;
      if (this.trialVictoryDelayT > 0 || moved || (boss && boss.hp !== this.trialIdleBossHp)) {
        this.trialIdleSec = 0;
        this.trialIdleX = this.body.x;
        this.trialIdleBossHp = boss?.hp ?? 0;
      } else {
        this.trialIdleSec += dt;
        if (this.trialIdleSec + 1e-8 >= GameV2.IDLE_LIMIT) {
          this.trialLastCause = 'stalled';
          this.triggerTrialFailure('stalled');
          return;
        }
      }

      if (this.trialVictoryDelayT > 0) {
        this.trialVictoryDelayT -= dt;
        if (this.trialVictoryDelayT <= 0) {
          this.trialSectorsCleared++;
          this.trialBossesDefeated++;
          this.trialPriorDistanceM = this.getTrialDistanceM();
          this.save.clearedOnce = true;
          this.ai.trialRecord.attempted++;
          this.ai.trialRecord.cleared++;
          this.ai.trialRecord.lastSeed = this.trialSeed;
          this.ai.trialRecord.lastCleared = true;
          this.ai.trialRecord.lastBossDefeated = true;
          this.ai.trialRecord.lastClearTimeSec = Number(this.trialTotalElapsedSec.toFixed(1));
          this.ai.trialRecord.lastBossName = this.unknownBoss?.spec.name ?? 'THE UNKNOWN';
          this.persistNow();
          void this.ai.persistToIndexedDB();

          // Endless Autonomous Mode: chain straight into Sector N+1 until AI reaches its true limit!
          if (this.trialEndless) {
            this.trialSector++;
            const nextSeed = (this.trialBaseSeed || this.trialSeed) + (this.trialSector - 1) * 7919;
            const nextDiff: TrialDifficulty = this.trialSector >= 3 ? 'master' : 'standard';
            this.hp = Math.min(this.save.maxHp, this.hp + Math.round(this.save.maxHp * 0.45));
            this.focus = this.save.maxFocus;
            this.audio.playDropletNote(3, 0.95);
            this.callbacks.onTransientToast(
              `구역 ${this.trialSectorsCleared} 돌파!`,
              `구역 ${this.trialSector} 진입 · 누적 ${this.trialPriorDistanceM}m · 보스 ${this.trialBossesDefeated}격파`,
              '#ffe885',
              2600
            );
            this.mountEndlessSector(nextSeed, nextDiff, true);
            return;
          }

          this.trialMode = 'victory';
          this.ai.visual.isAutonomyActive = false;
          this.paused = true;
          this.callbacks.onTrialVictory?.({
            seed: this.trialSeed,
            difficulty: this.trialDifficulty,
            elapsedSec: this.trialTotalElapsedSec,
            bossName: this.unknownBoss?.spec.name ?? 'THE UNKNOWN',
            bossSilhouette: this.unknownBoss?.spec.silhouette ?? 'seraph',
            summary: this.buildEndlessSummary(),
          });
          this.emitHud();
          return;
        }
      } else if (this.trialElapsedSec > 95) {
        this.triggerTrialFailure('timeout');
        return;
      }
    }

    // Update procedural THE UNKNOWN boss (during both Trial & Boss-Dodge Retraining Drill!)
    if (this.unknownBoss && !this.unknownBoss.dead && this.unknownBossEngaged && this.trialStage) {
      const floorY = this.trialStage.goalY + 2;
      updateUnknownBoss(
        this.unknownBoss,
        this.enemyBolts,
        this.body.x,
        this.body.y,
        this.trialStage.arenaStartX + 45,
        this.room.width - 45,
        floorY,
        dt,
        () => {
          this.audio.playBreakShatter();
          this.vfx.spawnRing(this.unknownBoss!.x, this.unknownBoss!.y, 210, 0xffe885, 0.55, 5);
          this.callbacks.onTransientToast(`${this.unknownBoss!.spec.name} · 2페이즈 변이`, '새로운 공격 순서에 온라인 적응을 시작합니다', '#ff9a62', 2200);
        }
      );
      // Contact damage check
      if (this.invulnT <= 0 && this.body.dashT <= 0 && this.unknownBoss.state !== 'broken') {
        const contactR = this.unknownBoss.state === 'attack' ? this.unknownBoss.spec.radius + 12 : this.unknownBoss.spec.radius * 0.72;
        if (Math.hypot(this.unknownBoss.x - this.body.x, this.unknownBoss.y - (this.body.y - 20)) < contactR) {
          this.trialLastCause = 'boss_lunge';
          this.damagePlayer(this.unknownBoss.state === 'attack' ? 16 : 11, this.unknownBoss.x);
        }
      }
    }

    // 4. Real 10Hz JEPA Observation Capture / Autonomous MPC Control (with lossless 120Hz <-> 10Hz edge latching!)
    const snap = this.buildObservableSnapshot();
    const curGoalX = this.trialStage ? this.trialStage.goalX : this.room.width - 120;
    const goalProgressDelta = Math.max(-0.5, Math.min(0.8, (this.body.x - this.prevBodyX) / 4.2));
    const events = {
      tookDamage: this.aiStepDamage,
      fellInHazard: this.aiStepHazard,
      landedHit: this.aiStepHit,
      goalProgressDelta,
    };

    const isAutoDrive = this.trialMode === 'running' || this.ai.visual.isPartialAssist;
    let sampledAiTick = false;
    if (isAutoDrive) {
      this.playerLatchJump = this.playerLatchJumpHeld = this.playerLatchDash = false;
      this.playerLatchAttack = this.playerLatchPogo = this.playerLatchBash = false;
      const res = this.ai.stepAutonomousControl(
        dt,
        snap,
        events,
        this.trialAllowOnlineAdapt,
        this.trialMode === 'running' ? this.trialStuckSec : 0,
        this.trialMode === 'running' ? `trial:${this.trialSeed}` : this.room.id,
        this.trialMode === 'running'
      );
      if (res.isNewPlanTick) {
        sampledAiTick = true;
        if (this.followOnce && !this.ai.goals.active) {
          this.endSuggestedRoute();
        } else {
          this.aiAutonomousAction = res.action;
          if (res.action.jumpPressed) this.aiPendingJumpEdge = true;
          if (res.action.dashPressed) this.aiPendingDashEdge = true;
          if (res.action.attackPressed) this.aiPendingAttackEdge = true;
          if (res.action.bashEcho) this.aiPendingBashEdge = true;
        }
      }
    } else {
      // Latch ALL 120Hz player button presses across the 100ms capture window -> 0% dropped human jumps/dashes!
      if (inp.jumpPressed) this.playerLatchJump = true;
      if (inp.jumpHeld) this.playerLatchJumpHeld = true;
      if (inp.dashPressed) this.playerLatchDash = true;
      if (inp.pulsePressed) this.playerLatchAttack = true;
      if (inp.moveY > 0.45 && inp.pulsePressed) this.playerLatchPogo = true;
      if (inp.echoPressed) this.playerLatchBash = true;

      const playerAct: DecodedAction = {
        moveX: inp.moveX > 0.15 ? 1 : inp.moveX < -0.15 ? -1 : 0,
        jumpHeld: this.playerLatchJumpHeld || inp.jumpHeld,
        jumpPressed: this.playerLatchJump,
        dashPressed: this.playerLatchDash,
        attackPressed: this.playerLatchAttack,
        downPogo: this.playerLatchPogo,
        bashEcho: this.playerLatchBash,
      };
      const demoRoom = this.trialMode === 'drill' ? `drill:${this.trialSeed}` : this.room.id;
      const oldRoutes = this.ai.goals.learnedRoutes;
      const oldLabel = this.ai.pace.label;
      sampledAiTick = this.ai.stepPlayerObservation(dt, demoRoom, snap, playerAct, events);
      if (this.trialMode === 'none' && !this.boss?.engaged) {
        if (oldLabel !== this.ai.pace.label && this.ai.pace.label === '첫 1분') {
          this.callbacks.onTransientToast('첫 1분 기록 · 메뉴에서 성장 비교', '더 연습한 다음 예전 고양이와 달려 보세요.', '#ffe6b5', 3200);
        } else if (this.ai.goals.learnedRoutes > oldRoutes) {
          this.callbacks.onTransientToast('길을 익혔어요 · 출발점에서 맡겨 보세요', '출발점에서 일시정지 메뉴를 여세요.', '#b4fff0', 2300);
        }
      }
      if (sampledAiTick) {
        this.playerLatchJump = false;
        this.playerLatchJumpHeld = false;
        this.playerLatchDash = false;
        this.playerLatchAttack = false;
        this.playerLatchPogo = false;
        this.playerLatchBash = false;
      }
    }

    if (sampledAiTick) {
      this.aiStepDamage = false;
      this.aiStepHazard = false;
      this.aiStepHit = false;
      this.aiPrevGoalX = curGoalX;
    }
  }
}
