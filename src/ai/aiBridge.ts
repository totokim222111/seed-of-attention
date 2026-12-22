/**
 * SeedAiBridge — Main-Thread Interface to the Real JEPA Neural Network & Web Worker.
 *
 * Responsibilities:
 *  - Syncs trained neural weights from `trainWorker.ts` into a fast local inference mirror
 *    for zero-GC 10Hz MPC planning (~1.5–2.3ms) and real model-driven visual projections!
 *  - Captures strictly observable 10Hz transitions during player exploration & combat
 *    and streams them to the Worker for real-time JEPA + SIGReg + BC training!
 *  - Drives authentic visual growth telemetry (`AiVisualState`):
 *    * Translucent future ghost (`predictedDx, predictedDy`)
 *    * Chosen light trajectory + branching alternative candidates (`branches`)
 *    * Red prediction-surprise ripple (`lastSurprise`)
 *    * Stability vs flicker glow (`uncertainty`, `confidence`)
 *  - Manages Dream Consolidation (Shrines), Graduation Trial Online Adaptation,
 *    Failure Cause Diagnosis, IndexedDB auto-save, and `.brain` Export / Import!
 */
import { SeedJepaBrain, type BrainMetrics, type ExperienceTransition } from './jepaModel';
import { DemonstratedGoals } from './demonstratedGoals';
import { SeedMpcPlanner, type ImaginedTrajectory, type PlanResult } from './mpcPlanner';
import {
  extractObservation,
  encodeAction,
  type DecodedAction,
  type ObservableWorldSnapshot,
} from './observation';
import {
  exportBrainBinary,
  importBrainBinary,
  unpackBrainWeights,
  packBrainWeights,
  computeFloatChecksumHex,
  saveBrainToIndexedDB,
  loadBrainFromIndexedDB,
  clearBrainIndexedDB,
  type BrainFileMetadata,
  type GraduationTrialRecord,
} from './brainFile';
import { PaceBook } from './pace';
import { JumpPractice } from './jumpPractice';
import type { WorkerInMsg, WorkerOutMsg } from './trainWorker';

export interface AiVisualState {
  ready: boolean;
  actStage: number;           // 1..7 + 8(Independence) — controls narrative reveal, NOT fake intelligence!
  confidence: number;         // real 0..1 from (1 - latentPredMse / shuffleMse)
  uncertainty: number;        // real sigma from V_phi(zHat)
  lastSurprise: number;       // real latent prediction error vs actual next state
  lastPlanMs: number;         // real measured ms per MPC planning rollout (EMA smoothed)
  lastEncodeMs: number;       // real measured ms per single JEPA world encoding + prediction
  latentPreview16: number[];  // live 16-bin sample of the real 48-dim JEPA latent vector z_t!
  surprisePulseT: number;     // >0 triggers red prediction-mismatch ripple
  onlineAdaptPulseT: number;  // >0 triggers cyan-gold online adaptation shimmer
  predictedDx: number;
  predictedDy: number;
  predictedHazard: number;
  branches: ImaginedTrajectory[];
  isAutonomyActive: boolean;
  isPartialAssist: boolean;
  isDreaming: boolean;
  dreamProgress: number;      // 0..1 during shrine sleep consolidation
  trainSteps: number;
  playerTransitions: number;
}

export interface DreamReport {
  improved: boolean;
  rolledBack: boolean;
  beforeVal: { latentMse: number; shuffleMse: number; hazardBce: number; bcAcc: number };
  afterVal: { latentMse: number; shuffleMse: number; hazardBce: number; bcAcc: number };
  metrics: BrainMetrics;
}

export interface TrialFailureDiagnosis {
  cause: 'pitfall' | 'hazard' | 'boss_projectile' | 'boss_lunge' | 'enemy_contact' | 'stalled' | 'timeout';
  causeTitle: string;
  causeDetail: string;
  predictedHazardAtFail: number;
  actualSurpriseAtFail: number;
  predictedDx: number;
  actualDx: number;
  predictedDy: number;
  actualDy: number;
  weakestSkill: 'jump_timing' | 'hazard_evasion' | 'boss_dodge' | 'counter_attack';
  weakestSkillLabel: string;
  recommendedDrill: string;
  elapsedSec: number;
  distanceProgressPct: number;
  bossHpPctRemaining: number | null;
}

export interface RecordedStepDiag {
  predictedHazard: number;
  predictedDx: number;
  predictedDy: number;
  actualDx: number;
  actualDy: number;
  surprise: number;
  hadThreat: boolean;
  hadHazard: boolean;
  action: DecodedAction;
}

export class SeedAiBridge {
  public localBrain = new SeedJepaBrain(42);
  public planner = new SeedMpcPlanner();
  public readonly goals = new DemonstratedGoals();
  public readonly pace = new PaceBook();
  private readonly practice = new JumpPractice();
  // A plan and its consequence must use the same model. Keep training and
  // saving localBrain, then adopt validated updates at the next sector/attempt.
  private sectorBrain?: SeedJepaBrain;
  private source: 'manual' | 'auto' | null = null;

  private recordWithGoals(shared = false): GraduationTrialRecord {
    const { tested, verified } = this.goals;
    return { ...this.trialRecord, flights: this.practice.snapshot(), pace: shared ? undefined : this.pace.save(), goals: this.goals.snapshot(shared),
      goalChecks: shared ? undefined : { tested, verified } };
  }

  private restoreGoals(meta?: BrainFileMetadata): void {
    this.resetEpisodeBoundary();
    this.goals.restore(meta?.trialRecord?.goals, meta?.trialRecord?.goalChecks);
    this.pace.restore(meta?.trialRecord?.pace, (meta?.metrics.playerTransitions ?? 0)>0);
    this.practice.restore(this.goals.snapshot(), meta?.trialRecord?.flights);
    delete this.trialRecord.flights;
    delete this.trialRecord.pace;
    delete this.trialRecord.goalChecks;
    delete this.trialRecord.goals;
  }
  private worker: Worker | null = null;
  private ready = false;
  private pretrainedBaseBytes: Uint8Array | null = null;

  public metrics: BrainMetrics = JSON.parse(JSON.stringify(this.localBrain.metrics));
  public trialRecord: GraduationTrialRecord = {
    attempted: 0,
    cleared: 0,
    lastSeed: null,
    lastCleared: false,
    lastBossDefeated: false,
    lastClearTimeSec: 0,
    lastBossName: '',
  };

  // Live 10Hz transition tracking
  private prevObs: Float32Array | null = null;
  private prevActVec: Float32Array = new Float32Array(8);
  private prevPredLatent: Float32Array | null = null;
  private prevPlayerX = 0;
  private prevPlayerY = 0;
  private prevRoomId = '';
  private stepAccum = 0;
  private autoSaveAccum = 0;
  private adaptCooldownT = 0;
  private trialOnlineAdaptCount = 0;
  private lastPlan: PlanResult | null = null;
  private recentDiag: RecordedStepDiag[] = [];

  // Visual telemetry state read by rendererV2.ts
  public visual: AiVisualState = {
    ready: false,
    actStage: 1,
    confidence: 0,
    uncertainty: 0.5,
    lastSurprise: 0,
    lastPlanMs: 0,
    lastEncodeMs: 0,
    latentPreview16: new Array(16).fill(0),
    surprisePulseT: 0,
    onlineAdaptPulseT: 0,
    predictedDx: 0,
    predictedDy: 0,
    predictedHazard: 0,
    branches: [],
    isAutonomyActive: false,
    isPartialAssist: false,
    isDreaming: false,
    dreamProgress: 0,
    trainSteps: 0,
    playerTransitions: 0,
  };

  // Pending promise resolvers for async Worker RPCs
  private dreamResolver: ((rep: DreamReport) => void) | null = null;
  private exportResolver: ((res: { bytes: Uint8Array; filename: string }) => void) | null = null;
  private importResolver: ((res: { ok: boolean; error?: string; meta?: BrainFileMetadata }) => void) | null = null;

  // Ephemeral Spectator Isolation: spectating another player's shared brain NEVER overwrites personal IndexedDB!
  public isSpectatingSharedBrain = false;
  private personalBackupBytes: Uint8Array | null = null;
  private personalTrialRecordBackup: GraduationTrialRecord | null = null;

  public async init(): Promise<void> {
    if (this.ready) return;

    // 1. Restore ONLY the player's own persisted brain from IndexedDB.
    //    TRUE TABULA RASA RULE: NEVER preload pre-baked weights on a fresh game!
    //    A brand-new journey starts at 0 transitions, 0 steps, random weights (0% trial clear),
    //    and learns 100% from the player's real gameplay & Dream consolidation!
    let initialBytes: Uint8Array | null = null;
    const saved = await loadBrainFromIndexedDB(this.localBrain);
    if (saved.ok && !saved.meta.metrics.pretrainedOrigin) {
      this.metrics = JSON.parse(JSON.stringify(saved.meta.metrics));
      if (saved.meta.trialRecord) this.trialRecord = { ...this.trialRecord, ...saved.meta.trialRecord };
      this.restoreGoals(saved.meta);
      initialBytes = exportBrainBinary(this.localBrain, this.trialRecord, saved.meta.seedLabel);
    }

    // 2. Spin up dedicated Module Web Worker (graceful inline fallback if unavailable)
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./trainWorker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (ev: MessageEvent<WorkerOutMsg>) => this.onWorkerMessage(ev.data);
        const initMsg: WorkerInMsg = {
          type: 'init',
          seed: 42,
          brainBytes: initialBytes ? new Uint8Array(initialBytes) : undefined,
        };
        this.worker.postMessage(initMsg);
      } catch {
        this.worker = null;
      }
    }

    this.ready = true;
    this.visual.ready = true;
    this.refreshVisualMetrics();
  }

  private onWorkerMessage(msg: WorkerOutMsg): void {
    if (msg.type === 'ready') {
      unpackBrainWeights(this.localBrain, msg.weights);
      this.localBrain.metrics = msg.metrics;
      this.metrics = msg.metrics;
      if (msg.meta?.trialRecord) this.trialRecord = { ...this.trialRecord, ...msg.meta.trialRecord };
      this.ready = true;
      this.visual.ready = true;
      this.refreshVisualMetrics();
      return;
    }

    if (msg.type === 'weights_sync') {
      unpackBrainWeights(this.localBrain, msg.weights);
      this.localBrain.metrics = msg.metrics;
      this.metrics = msg.metrics;
      if (msg.onlineAdapted) {
        this.visual.onlineAdaptPulseT = 0.85;
      }
      this.refreshVisualMetrics();
      return;
    }

    if (msg.type === 'dream_result') {
      unpackBrainWeights(this.localBrain, msg.weights);
      this.localBrain.metrics = msg.metrics;
      this.metrics = msg.metrics;
      this.visual.isDreaming = false;
      this.visual.dreamProgress = 1;
      this.refreshVisualMetrics();
      void this.persistToIndexedDB();
      if (this.dreamResolver) {
        const fn = this.dreamResolver;
        this.dreamResolver = null;
        fn({
          improved: msg.improved,
          rolledBack: msg.rolledBack,
          beforeVal: msg.beforeVal,
          afterVal: msg.afterVal,
          metrics: msg.metrics,
        });
      }
      return;
    }

    if (msg.type === 'export_ready') {
      if (this.exportResolver) {
        const fn = this.exportResolver;
        this.exportResolver = null;
        fn({ bytes: msg.bytes, filename: msg.filename });
      }
      return;
    }

    if (msg.type === 'import_result') {
      if (msg.ok && msg.weights && msg.metrics) {
        unpackBrainWeights(this.localBrain, msg.weights);
        this.localBrain.metrics = msg.metrics;
        this.metrics = msg.metrics;
        if (!this.isSpectatingSharedBrain && msg.meta?.trialRecord) {
          this.trialRecord = { ...this.trialRecord, ...msg.meta.trialRecord };
        }
        this.restoreGoals(msg.meta);
        this.refreshVisualMetrics();
        if (!this.isSpectatingSharedBrain) {
          void this.persistToIndexedDB();
        }
      }
      if (this.importResolver) {
        const fn = this.importResolver;
        this.importResolver = null;
        fn({ ok: msg.ok, error: msg.error, meta: msg.meta });
      }
    }
  }

  private refreshVisualMetrics(): void {
    const shuf = Math.max(0.25, this.metrics.shuffleMse);
    const ratio = this.metrics.latentPredMse / shuf;
    const rawConf = Math.max(0, Math.min(1, 1 - ratio * 0.9));
    // Zero fake confidence at 0 steps: genuinely scales from 0% as real training accumulates!
    const dataGate = Math.min(1, this.metrics.trainSteps / 60);
    this.visual.confidence = this.metrics.trainSteps === 0 ? 0 : rawConf * dataGate;
    this.visual.uncertainty = this.metrics.meanUncertainty;
    this.visual.trainSteps = this.metrics.trainSteps;
    this.visual.playerTransitions = this.metrics.playerTransitions;
  }

  private canFollowGoal(obs: Float32Array): boolean {
    const nearThreat = obs[38] > .5 || obs[36] > 0 || Math.abs(obs[39]) > 0 || Math.abs(obs[40]) > 0 ||
      (Math.abs(obs[33]) < .35 && (Math.abs(obs[33]) + Math.abs(obs[34]) > 0));
    return !nearThreat && this.metrics.trainSteps >= 24;
  }

  public goalAt(room: string, snap: ObservableWorldSnapshot) {
    const obs = extractObservation(snap);
    return this.canFollowGoal(obs) ? this.goals.infer(room, snap.body, obs) : null;
  }

  /** Lock current learned weights as the safe L2-SP anchor right before entering an unseen Graduation Trial */
  public snapshotTrialAnchor(): void {
    this.localBrain.setContinualAnchor();
    if (this.worker) {
      this.worker.postMessage({ type: 'set_anchor' } satisfies WorkerInMsg);
    }
  }

  /** Honest live readiness assessment based strictly on real transitions, steps, and prediction precision */
  public getReadinessStatus(): {
    tier: 'untrained' | 'sprout' | 'learning' | 'ready';
    label: string;
    pct: number;
    detail: string;
  } {
    const tr = this.metrics.playerTransitions;
    const steps = this.metrics.trainSteps;
    const conf = this.visual.confidence;
    const pct = Math.min(100, Math.round(Math.min(1, tr / 300) * 45 + Math.min(1, steps / 180) * 25 + conf * 30));
    if (tr < 25 || steps < 15) {
      return {
        tier: 'untrained',
        label: '첫걸음 연습 중',
        pct,
        detail: '먼저 오른쪽 발판으로 뛰어 보세요. 고양이가 내 움직임을 보고 배워요.',
      };
    }
    if (tr < 120 || conf < 0.35) {
      return {
        tier: 'sprout',
        label: '걸음마 학습 중',
        pct,
        detail: '점프와 대시를 몇 번 더 보여 준 뒤 꿈속 복습을 해 보세요.',
      };
    }
    if (tr < 280 || conf < 0.58) {
      return {
        tier: 'learning',
        label: '패턴 형성 중',
        pct,
        detail: '꿈속 복습을 마치고 고양이가 혼자 얼마나 멀리 가는지 지켜보세요.',
      };
    }
    return {
      tier: 'ready',
      label: '독립 준비 완료',
      pct: Math.max(85, pct),
      detail: '이제 고양이에게 처음 보는 길을 맡겨 보세요.',
    };
  }

  /** Reset episode transition boundary when changing rooms or respawning */
  public resetEpisodeBoundary(): void {
    this.goals.resetEpisode();
    this.practice.reset();
    this.sectorBrain = undefined;
    this.source = null;
    this.prevObs = null;
    this.prevPredLatent = null;
    this.prevActVec = new Float32Array(8);
    this.lastPlan = null;
    this.stepAccum = 0.1; // ensure very first autonomous tick plans immediately!
  }

  /** Tick decays and periodic IndexedDB auto-save (called every frame) */
  public tickVisual(dt: number, actStage: number): void {
    this.visual.actStage = actStage;
    if (this.visual.surprisePulseT > 0) this.visual.surprisePulseT = Math.max(0, this.visual.surprisePulseT - dt);
    if (this.visual.onlineAdaptPulseT > 0) this.visual.onlineAdaptPulseT = Math.max(0, this.visual.onlineAdaptPulseT - dt);
    if (this.adaptCooldownT > 0) this.adaptCooldownT = Math.max(0, this.adaptCooldownT - dt);

    this.autoSaveAccum += dt;
    if (this.autoSaveAccum >= 22 && this.metrics.trainSteps > 0) {
      this.autoSaveAccum = 0;
      void this.persistToIndexedDB();
    }
  }

  /**
   * 10Hz Real-Time Experience Capture & Live Model Prediction (called during player gameplay!).
   * Streams strictly observable experience transitions to the Web Worker AND updates real
   * model-driven future projections for `rendererV2.ts`!
   */
  public stepPlayerObservation(
    dt: number,
    roomId: string,
    snap: ObservableWorldSnapshot,
    playerAct: DecodedAction,
    events: { tookDamage: boolean; fellInHazard: boolean; landedHit: boolean; goalProgressDelta: number }
  ): boolean {
    // A long idle is not a demonstration of how to approach a ledge.
    const active = !!(playerAct.moveX || playerAct.jumpPressed || playerAct.jumpHeld || playerAct.dashPressed
      || playerAct.attackPressed || playerAct.bashEcho || !snap.body.onGround
      || events.landedHit || events.fellInHazard || events.tookDamage);
    if (!this.isSpectatingSharedBrain && !this.pace.observe(dt, active, this.localBrain, this.metrics.trainSteps)) {
      if (this.source) this.resetEpisodeBoundary();
      return false;
    }
    if (roomId !== this.prevRoomId || this.source !== 'manual') {
      this.prevRoomId = roomId;
      this.resetEpisodeBoundary();
      this.source = 'manual';
    }
    this.stepAccum += dt;
    if (this.stepAccum < 0.1) return false;
    this.stepAccum = 0;

    const obs = extractObservation({ ...snap, prevAction: this.prevActVec });
    const actVec = encodeAction(playerAct);
    // Interruptions discard an unfinished segment. They never choose a destination.
    if (events.tookDamage || events.fellInHazard || this.isSpectatingSharedBrain) {
      this.goals.resetEpisode();
      this.practice.reset();
    } else {
      this.practice.observe(snap, playerAct);
      this.goals.observe(roomId, snap.body, obs, !!(playerAct.moveX || playerAct.jumpPressed || playerAct.dashPressed));
    }

    // 1. Complete previous transition & measure real JEPA prediction surprise!
    if (this.prevObs) {
      const dx = snap.body.x - this.prevPlayerX;
      const dy = snap.body.y - this.prevPlayerY;
      const isFail = events.tookDamage || events.fellInHazard;

      let surprise = 0;
      if (this.prevPredLatent) {
        surprise = this.localBrain.measureLatentSurprise(this.prevPredLatent, obs);
        this.visual.lastSurprise = surprise;
        if (surprise > 0.52 || isFail) {
          this.visual.surprisePulseT = Math.min(1.0, 0.45 + surprise * 0.4);
        }
      }

      const fullStepProg = Math.max(-1, Math.min(1, (dx / 44) * (snap.goalDirX >= 0 ? 1 : -1) + (events.landedHit ? 0.55 : 0)));
      const progress = isFail ? -1.0 : fullStepProg;

      const tr: ExperienceTransition = {
        obs: this.prevObs,
        // CRITICAL CAUSALITY FIX: `actVec` is the latched action taken DURING [prevObs -> obs],
        // NOT `prevActVec` (which belonged to the prior interval)!
        act: new Float32Array(actVec),
        nextObs: obs,
        progress,
        hazard: isFail ? 1 : 0,
        hit: events.landedHit ? 1 : 0,
        dx: Math.max(-1.5, Math.min(1.5, dx / 120)),
        dy: Math.max(-1.5, Math.min(1.5, dy / 120)),
        onGroundNext: snap.body.onGround ? 1 : 0,
        priority: isFail ? 4.2 : Math.max(0.8, surprise * 3.0 + (events.landedHit ? 2.2 : 0.6)),
        isFailure: isFail,
        canMirror: true,
        fromPlayer: true,
      };

      if (this.worker) {
        this.metrics.playerTransitions++;
        this.metrics.totalTransitions++;
        this.visual.playerTransitions = this.metrics.playerTransitions;
        // Also mirror style fingerprint live on main thread so HUD shows real Jump/Dash/Attack% immediately!
        const a = 1 / Math.min(this.metrics.playerTransitions, 300);
        const fp = this.metrics.styleFingerprint;
        fp.jumpRate += (actVec[3] - fp.jumpRate) * a;
        fp.dashRate += (actVec[4] - fp.dashRate) * a;
        fp.attackRate += (actVec[5] - fp.attackRate) * a;
        fp.pogoRate += (actVec[6] - fp.pogoRate) * a;
        fp.bashRate += (actVec[7] - fp.bashRate) * a;
        fp.forwardBias += ((actVec[1] - actVec[0]) - fp.forwardBias) * a;

        const msg: WorkerInMsg = {
          type: 'push_transition',
          transition: tr,
          failureCreditSteps: isFail ? 5 : 0,
          autoTrainSteps: 2, // Fast, genuine off-thread learning from blank random weights!
        };
        this.worker.postMessage(msg);
      } else {
        this.localBrain.addTransition(tr);
        if (isFail) this.localBrain.markRecentFailureCredit(5, 0.72);
        if (this.localBrain.replay.length >= 6) {
          this.localBrain.trainStep({ batchSize: Math.min(24, this.localBrain.replay.length), lr: 1.6e-3 });
          this.metrics = JSON.parse(JSON.stringify(this.localBrain.metrics));
          this.refreshVisualMetrics();
        }
      }
    }

    // 2. Run lightweight real JEPA prediction / MPC preview so the visual Seed Ghost & Latent Mind Bars reflect REAL model thoughts!
    const tEnc0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const zCur = this.localBrain.encodeSingle(obs);
    const zPred = this.localBrain.predictNextLatent(zCur, actVec);
    const ro = this.localBrain.readoutLatent(zPred);
    const encMs = Math.max(0.05, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - tEnc0);
    this.visual.lastEncodeMs = this.visual.lastEncodeMs > 0 ? this.visual.lastEncodeMs * 0.8 + encMs * 0.2 : encMs;
    for (let k = 0; k < 16; k++) {
      // Sample 16 evenly spaced dimensions from the live 48-dim JEPA latent state z_t
      this.visual.latentPreview16[k] = zCur[k * 3] ?? 0;
    }
    this.prevPredLatent = zPred;

    // From Act 5+ (or whenever partial/full planning preview is relevant), compute real top-3 MPC branches (~1.8ms @ 10Hz)
    if (this.visual.actStage >= 5 || this.visual.isAutonomyActive || this.visual.isPartialAssist) {
      const plan = this.planner.plan(this.localBrain, obs, 'D_jepa_bc_mpc', {
        horizon: 4,
        goalDirX: snap.goalDirX,
        combatPriority: snap.threats && snap.threats.length > 0 ? 1.7 : 1.0,
      });
      this.lastPlan = plan;
      this.visual.lastPlanMs = this.visual.lastPlanMs > 0 ? this.visual.lastPlanMs * 0.8 + plan.planMs * 0.2 : plan.planMs;
      this.visual.branches = plan.branches;
      this.visual.predictedDx = plan.predictedDx;
      this.visual.predictedDy = plan.predictedDy;
      this.visual.predictedHazard = plan.predictedHazard;
      this.visual.uncertainty = plan.uncertainty;
    } else {
      // Acts 1..4: Show authentic single-branch JEPA future prediction ghost!
      this.visual.predictedDx = ro.dx;
      this.visual.predictedDy = ro.dy;
      this.visual.predictedHazard = ro.hazardProb;
      this.visual.uncertainty = ro.uncertainty;
      this.visual.branches = [
        {
          firstAction: playerAct,
          points: [{ dx: ro.dx, dy: ro.dy, hazard: ro.hazardProb, uncertainty: ro.uncertainty }],
          score: 0,
          isChosen: true,
        },
      ];
    }

    this.prevObs = obs;
    this.prevActVec = actVec;
    this.prevPlayerX = snap.body.x;
    this.prevPlayerY = snap.body.y;
    return true;
  }

  /**
   * 10Hz Autonomous Control Step (used in Act 7 Partial Autonomy & Final Chapter Graduation Trial!).
   * Uses ONLY strictly observable `snap` -> `SeedMpcPlanner('D_jepa_bc_mpc')` -> real Online Adaptation!
   * Returns `{ action, isNewPlanTick }` so GameV2 latches rising edges cleanly across 120Hz substeps with 0% drop!
   */
  public stepAutonomousControl(
    dt: number,
    snap: ObservableWorldSnapshot,
    events: { tookDamage: boolean; fellInHazard: boolean; landedHit: boolean; goalProgressDelta: number },
    allowOnlineAdapt = true,
    stuckSec = 0,
    roomId = this.prevRoomId,
    competitive = false
  ): { action: DecodedAction; isNewPlanTick: boolean } {
    if (this.source !== 'auto' || this.prevRoomId !== roomId) {
      this.resetEpisodeBoundary();
      this.source = 'auto';
      this.prevRoomId = roomId;
      if (competitive) {
        this.sectorBrain = new SeedJepaBrain(42, 1);
        unpackBrainWeights(this.sectorBrain, packBrainWeights(this.localBrain).flat);
      }
    }
    const controller = this.sectorBrain ?? this.localBrain;
    this.stepAccum += dt;
    if (this.stepAccum < 0.1 && this.lastPlan) {
      return {
        action: {
          ...this.lastPlan.action,
          jumpPressed: false,
          dashPressed: false,
          attackPressed: false,
        },
        isNewPlanTick: false,
      };
    }
    this.stepAccum = 0;

    const obs = extractObservation({ ...snap, prevAction: this.prevActVec });

    // Complete previous autonomous step transition & trigger real Online Adaptation on surprise/damage!
    if (this.prevObs) {
      const dx = snap.body.x - this.prevPlayerX;
      const dy = snap.body.y - this.prevPlayerY;
      const isFail = events.tookDamage || events.fellInHazard;

      let surprise = 0;
      if (this.prevPredLatent) {
        surprise = controller.measureLatentSurprise(this.prevPredLatent, obs);
        this.visual.lastSurprise = surprise;
        if (surprise > 0.5 || isFail) {
          this.visual.surprisePulseT = Math.min(1.0, 0.5 + surprise * 0.4);
        }
      }

      if (this.lastPlan) {
        this.recentDiag.push({
          predictedHazard: this.lastPlan.predictedHazard,
          predictedDx: this.lastPlan.predictedDx,
          predictedDy: this.lastPlan.predictedDy,
          actualDx: dx,
          actualDy: dy,
          surprise,
          hadThreat: Boolean(snap.threats && snap.threats.length > 0),
          hadHazard: snap.hazards.length > 0,
          action: this.lastPlan.action,
        });
        if (this.recentDiag.length > 60) this.recentDiag.shift();
      }

      const autoProg = Math.max(-1, Math.min(1, (dx / 44) * (snap.goalDirX >= 0 ? 1 : -1) + (events.landedHit ? 0.65 : 0)));
      const tr: ExperienceTransition = {
        obs: this.prevObs,
        act: new Float32Array(this.prevActVec),
        nextObs: obs,
        progress: isFail ? -1.0 : autoProg,
        hazard: isFail ? 1 : 0,
        hit: events.landedHit ? 1 : 0,
        dx: Math.max(-1.5, Math.min(1.5, dx / 120)),
        dy: Math.max(-1.5, Math.min(1.5, dy / 120)),
        onGroundNext: snap.body.onGround ? 1 : 0,
        priority: isFail ? 4.5 : Math.max(1.0, surprise * 3.0 + (events.landedHit ? 2.4 : 0)),
        isFailure: isFail,
        canMirror: false,
        fromPlayer: false,
      };

      this.localBrain.addTransition(tr);
      if (isFail) this.localBrain.markRecentFailureCredit(4, 0.72);
      if (this.worker) {
        this.worker.postMessage({
          type: 'push_transition',
          transition: tr,
          failureCreditSteps: isFail ? 4 : 0,
          autoTrainSteps: 0,
        } satisfies WorkerInMsg);
      }

      // Bounded, safe test-time online adaptation (max 10 updates per trial, 2.2s cooldown, L2-SP anchored!)
      const hasBossOrThreat = Boolean(snap.threats && snap.threats.length > 0);
      if (
        allowOnlineAdapt &&
        this.adaptCooldownT <= 0 &&
        this.trialOnlineAdaptCount < 10 &&
        (isFail || events.landedHit || (hasBossOrThreat && surprise > 0.72) || surprise > 1.15)
      ) {
        this.adaptCooldownT = 2.2;
        this.trialOnlineAdaptCount++;
        if (this.worker) {
          this.worker.postMessage({ type: 'adapt_online', steps: 1, lr: 6.5e-4 } satisfies WorkerInMsg);
        } else if (this.localBrain.adaptOnline(1, 6.5e-4)) {
          this.visual.onlineAdaptPulseT = 0.85;
          this.metrics = JSON.parse(JSON.stringify(this.localBrain.metrics));
        }
      }
    }

    const destination = this.goals.planGoal(roomId, snap.body, obs, competitive,
      !this.canFollowGoal(obs) || events.tookDamage || events.fellInHazard || stuckSec > 1.2);
    const plan = this.planner.plan(controller, obs, 'D_jepa_bc_mpc', {
      horizon: 4,
      destination,
      stalled: competitive ? stuckSec : undefined,
      dropClearance: (snap.waterY ?? snap.roomHeight) - snap.body.y,
      crossing: competitive && !obs[38] ? this.practice.suggest(snap) : undefined,
      curiosityWeight: stuckSec > 1.2 ? 0.36 : 0.08,
      combatPriority: snap.threats && snap.threats.length > 0 ? 1.85 : 1.0,
      goalDirX: snap.goalDirX,
    });
    const zLive = controller.encodeSingle(obs);
    for (let k = 0; k < 16; k++) this.visual.latentPreview16[k] = zLive[k * 3] ?? 0;
    this.visual.lastPlanMs = this.visual.lastPlanMs > 0 ? this.visual.lastPlanMs * 0.78 + plan.planMs * 0.22 : plan.planMs;

    this.lastPlan = plan;
    this.prevObs = obs;
    this.prevActVec = plan.actionVec;
    this.prevPredLatent = plan.predictedNextLatent;
    this.prevPlayerX = snap.body.x;
    this.prevPlayerY = snap.body.y;

    this.visual.branches = plan.branches;
    this.visual.predictedDx = plan.predictedDx;
    this.visual.predictedDy = plan.predictedDy;
    this.visual.predictedHazard = plan.predictedHazard;
    this.visual.uncertainty = plan.uncertainty;

    return { action: plan.action, isNewPlanTick: true };
  }

  /** Run Shrine Dream & Memory Consolidation (prioritized failures + mirror aug + validation rollback!) */
  public runDreamTraining(steps = 45): Promise<DreamReport> {
    this.visual.isDreaming = true;
    this.visual.dreamProgress = 0.15;
    if (this.worker) {
      return new Promise<DreamReport>((resolve) => {
        this.dreamResolver = resolve;
        this.worker!.postMessage({ type: 'dream_consolidate', steps } satisfies WorkerInMsg);
      });
    }
    const res = this.localBrain.runDreamConsolidation(steps);
    this.metrics = JSON.parse(JSON.stringify(this.localBrain.metrics));
    this.visual.isDreaming = false;
    this.visual.dreamProgress = 1;
    this.refreshVisualMetrics();
    void this.persistToIndexedDB();
    return Promise.resolve({ ...res, metrics: this.metrics });
  }

  /** Build honest failure diagnosis from the Graduation Trial's actual recorded predictions vs outcome */
  public buildFailureDiagnosis(
    cause: TrialFailureDiagnosis['cause'],
    elapsedSec: number,
    distanceProgressPct: number,
    bossHpPctRemaining: number | null
  ): TrialFailureDiagnosis {
    const last = this.recentDiag[this.recentDiag.length - 1] ?? {
      predictedHazard: 0,
      predictedDx: 0,
      predictedDy: 0,
      actualDx: 0,
      actualDy: 0,
      surprise: this.visual.lastSurprise,
      hadThreat: false,
      hadHazard: false,
      action: { moveX: 1, jumpHeld: false, jumpPressed: false, dashPressed: false, attackPressed: false, downPogo: false, bashEcho: false },
    };

    const causeMap: Record<
      TrialFailureDiagnosis['cause'],
      { title: string; detail: string; weak: TrialFailureDiagnosis['weakestSkill']; weakLbl: string; drill: string }
    > = {
      pitfall: {
        title: '절벽 도약 타이밍 오차로 추락',
        detail: `AI가 예측한 위험도는 ${(last.predictedHazard * 100).toFixed(0)}%였으나 실제 수직 이동(${last.actualDy.toFixed(0)}px vs 예측 ${last.predictedDy.toFixed(0)}px)에서 발판을 놓쳤습니다.`,
        weak: 'jump_timing',
        weakLbl: '도약 거리 · 착지 예측',
        drill: '도약 집중 재교육 (절벽·이동 발판 시범)',
      },
      hazard: {
        title: '지형 가시 · 장애물 회피 실패',
        detail: `장애물 구간에서 예측 위험도(${(last.predictedHazard * 100).toFixed(0)}%)가 낮게 평가되어 회피 점프가 늦었습니다.`,
        weak: 'hazard_evasion',
        weakLbl: '장애물 위험 예측',
        drill: '장애물 회피 집중 재교육 (위험 구간 점프 시범)',
      },
      boss_projectile: {
        title: 'THE UNKNOWN 투사체 회피/반사 실패',
        detail: `보스 투사체 궤적 예측 오차(놀람도 ${last.surprise.toFixed(2)})가 높아 선제 점프나 패링 타이밍을 놓쳤습니다.`,
        weak: 'boss_dodge',
        weakLbl: '보스 예고 읽기 · 투사체 회피',
        drill: '보스 패턴 회피 · 반사 집중 재교육',
      },
      boss_lunge: {
        title: 'THE UNKNOWN 돌진 경로 예측 실패',
        detail: `보스의 돌진 예고 직후 수직 도약 또는 후방 대시 선택이 늦어 충돌했습니다.`,
        weak: 'boss_dodge',
        weakLbl: '돌진 회피 · 거리 제어',
        drill: '보스 돌진 회피 집중 재교육',
      },
      enemy_contact: {
        title: '이동 구간 적 접촉 피해 누적',
        detail: `순찰 개체와의 간격 계산 오차로 선제 타격이나 회피 도약이 늦었습니다.`,
        weak: 'counter_attack',
        weakLbl: '교전 간격 · 반격 타이밍',
        drill: '교전 반격 집중 재교육',
      },
      stalled: {
        title: '15초간 진행이 없어 도전 종료',
        detail: '같은 곳에서 15초 동안 앞으로 나아가거나 보스에게 피해를 주지 못했어요.',
        weak: 'jump_timing',
        weakLbl: '전진과 도약',
        drill: '전진과 도약 연습',
      },
      timeout: {
        title: '제한 시간 초과 (정체 구간 발생)',
        detail: `낯선 지형 높이차 앞에서 확신이 낮아(불확실성 ${this.visual.uncertainty.toFixed(2)}) 전진이 지체되었습니다.`,
        weak: 'jump_timing',
        weakLbl: '고지대 탐색 · 전진 결단',
        drill: '지형 돌파 집중 재교육',
      },
    };
    const info = causeMap[cause];
    return {
      cause,
      causeTitle: info.title,
      causeDetail: info.detail,
      predictedHazardAtFail: last.predictedHazard,
      actualSurpriseAtFail: last.surprise,
      predictedDx: last.predictedDx,
      actualDx: last.actualDx,
      predictedDy: last.predictedDy,
      actualDy: last.actualDy,
      weakestSkill: info.weak,
      weakestSkillLabel: info.weakLbl,
      recommendedDrill: info.drill,
      elapsedSec,
      distanceProgressPct,
      bossHpPctRemaining,
    };
  }

  public clearTrialDiagnostics(): void {
    this.recentDiag.length = 0;
    this.trialOnlineAdaptCount = 0;
    this.adaptCooldownT = 0;
  }

  /** Persist current brain weights cleanly to browser IndexedDB (strictly blocked during Spectator Mode!) */
  public async persistToIndexedDB(): Promise<void> {
    if (this.isSpectatingSharedBrain) return;
    await saveBrainToIndexedDB(this.localBrain, this.recordWithGoals());
  }

  /** Export compact Int16-quantized `.brain` (v2) for online sharing (~220-255 KB gzipped -> 100% fits D1 budget!) */
  public exportShareBrainBytes(seedLabel = 'SEED_SHARE'): Uint8Array {
    return exportBrainBinary(this.localBrain, this.recordWithGoals(true), seedLabel, 'q16');
  }

  /** Load an opponent's shared `.brain` strictly in ephemeral Spectator Mode (NEVER overwrites personal brain!) */
  public async loadSpectatorBrainBytes(bytes: Uint8Array): Promise<{ ok: boolean; error?: string; meta?: BrainFileMetadata }> {
    if (!this.isSpectatingSharedBrain) {
      this.personalBackupBytes = exportBrainBinary(this.localBrain, this.recordWithGoals(), 'PERSONAL_BACKUP', 'f32');
      this.personalTrialRecordBackup = { ...this.trialRecord };
    }
    this.isSpectatingSharedBrain = true;
    const res = await this.importBrainBytes(bytes, true);
    if (!res.ok) {
      await this.restorePersonalBrainIfSpectating();
    }
    return res;
  }

  /** Restore the player's personal trained brain cleanly when leaving Spectator Mode */
  public async restorePersonalBrainIfSpectating(): Promise<void> {
    if (!this.isSpectatingSharedBrain) return;
    const backup = this.personalBackupBytes;
    const recBackup = this.personalTrialRecordBackup;
    this.isSpectatingSharedBrain = false;
    this.personalBackupBytes = null;
    this.personalTrialRecordBackup = null;
    if (recBackup) this.trialRecord = recBackup;
    if (backup) {
      await this.importBrainBytes(backup, true);
    }
  }

  /** Export portable `.brain` binary file bytes */
  public async exportBrainBytes(seedLabel = 'SEED_0001'): Promise<{ bytes: Uint8Array; filename: string }> {
    if (this.worker) {
      return new Promise((resolve) => {
        this.exportResolver = resolve;
        this.worker!.postMessage({
          type: 'export_brain',
          trialRecord: this.recordWithGoals(),
          seedLabel,
        } satisfies WorkerInMsg);
      });
    }
    const bytes = exportBrainBinary(this.localBrain, this.recordWithGoals(), seedLabel);
    return { bytes, filename: `${seedLabel}.brain` };
  }

  /** Trigger browser download of the player's trained `SEED_XXXX.brain` neural network! */
  public async downloadBrainFile(seedLabel = 'SEED_0001'): Promise<{ filename: string; bytesLen: number; checksumHex: string }> {
    const { bytes, filename } = await this.exportBrainBytes(seedLabel);
    const checksumHex = computeFloatChecksumHex(packBrainWeights(this.localBrain).flat);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { filename, bytesLen: bytes.byteLength, checksumHex };
  }

  /** Import an external `.brain` file (pure data-only, checksum-verified!) */
  public async importBrainBytes(
    bytes: Uint8Array,
    skipPersist = false
  ): Promise<{ ok: boolean; error?: string; meta?: BrainFileMetadata }> {
    if (this.worker) {
      const copy = new Uint8Array(bytes);
      return new Promise((resolve) => {
        this.importResolver = resolve;
        this.worker!.postMessage({ type: 'import_brain', bytes: copy } satisfies WorkerInMsg, [copy.buffer]);
      });
    }
    const res = importBrainBinary(bytes, this.localBrain);
    if (!res.ok) return { ok: false, error: res.error };
    this.metrics = JSON.parse(JSON.stringify(res.meta.metrics));
    if (!this.isSpectatingSharedBrain && res.meta.trialRecord) {
      this.trialRecord = { ...this.trialRecord, ...res.meta.trialRecord };
    }
    this.restoreGoals(res.meta);
    this.refreshVisualMetrics();
    if (!skipPersist && !this.isSpectatingSharedBrain) {
      await this.persistToIndexedDB();
    }
    return { ok: true, meta: res.meta };
  }

  /** Reset brain cleanly on New Game: ALWAYS pure untrained random weights (Tabula Rasa 0%!) */
  public async resetForNewJourney(usePretrainedBase = false): Promise<void> {
    this.goals.restore();
    this.practice.restore([]);
    this.pace.restore(undefined, false);
    this.resetEpisodeBoundary();
    await clearBrainIndexedDB();
    this.recentDiag.length = 0;
    this.trialRecord = {
      attempted: 0,
      cleared: 0,
      lastSeed: null,
      lastCleared: false,
      lastBossDefeated: false,
      lastClearTimeSec: 0,
      lastBossName: '',
    };
    const base = usePretrainedBase && this.pretrainedBaseBytes ? new Uint8Array(this.pretrainedBaseBytes) : undefined;
    this.localBrain = new SeedJepaBrain(42);
    if (base) importBrainBinary(base, this.localBrain);
    this.metrics = JSON.parse(JSON.stringify(this.localBrain.metrics));
    if (this.worker) {
      this.worker.postMessage({ type: 'reset', seed: 42, baseBytes: base ? new Uint8Array(base) : undefined } satisfies WorkerInMsg);
    }
    this.refreshVisualMetrics();
  }

  /** Deterministic weight checksum for QA verification that real weights changed during gameplay! */
  public getWeightChecksumHex(): string {
    return computeFloatChecksumHex(packBrainWeights(this.localBrain).flat);
  }
}
