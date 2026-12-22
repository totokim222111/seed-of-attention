/**
 * Dedicated Background Training Web Worker for SEED JEPA Neural Network.
 * Runs all AdamW + SIGReg + EMA + Behavior Cloning backprop, Shrine Dream Consolidation,
 * and Graduation Trial Online Adaptation completely off the main rendering thread so
 * PixiJS stays locked at 60 FPS with zero frame drops!
 */
import { SeedJepaBrain, type ExperienceTransition, type BrainMetrics } from './jepaModel';
import {
  exportBrainBinary,
  importBrainBinary,
  packBrainWeights,
  type BrainFileMetadata,
  type GraduationTrialRecord,
} from './brainFile';

export type WorkerInMsg =
  | { type: 'init'; seed?: number; brainBytes?: Uint8Array }
  | { type: 'push_transition'; transition: ExperienceTransition; failureCreditSteps?: number; autoTrainSteps?: number }
  | { type: 'train_burst'; steps: number; lr?: number; syncWeights?: boolean }
  | { type: 'dream_consolidate'; steps?: number }
  | { type: 'adapt_online'; steps?: number; lr?: number }
  | { type: 'set_anchor' }
  | { type: 'export_brain'; trialRecord: GraduationTrialRecord; seedLabel: string }
  | { type: 'import_brain'; bytes: Uint8Array }
  | { type: 'request_sync' }
  | { type: 'reset'; seed?: number; baseBytes?: Uint8Array };

export type WorkerOutMsg =
  | { type: 'ready'; metrics: BrainMetrics; weights: Float32Array; meta?: BrainFileMetadata; pretrainedLoaded: boolean }
  | { type: 'weights_sync'; metrics: BrainMetrics; weights: Float32Array; onlineAdapted?: boolean }
  | {
      type: 'dream_result';
      improved: boolean;
      rolledBack: boolean;
      beforeVal: { latentMse: number; shuffleMse: number; hazardBce: number; bcAcc: number };
      afterVal: { latentMse: number; shuffleMse: number; hazardBce: number; bcAcc: number };
      metrics: BrainMetrics;
      weights: Float32Array;
    }
  | { type: 'export_ready'; bytes: Uint8Array; filename: string }
  | { type: 'import_result'; ok: boolean; error?: string; meta?: BrainFileMetadata; metrics?: BrainMetrics; weights?: Float32Array };

let brain = new SeedJepaBrain(42);
let stepsSinceSync = 0;
let pushesSinceTrain = 0;

function sendWeightsSync(onlineAdapted = false): void {
  const { flat } = packBrainWeights(brain);
  const copy = new Float32Array(flat);
  const msg: WorkerOutMsg = {
    type: 'weights_sync',
    metrics: JSON.parse(JSON.stringify(brain.metrics)),
    weights: copy,
    onlineAdapted,
  };
  (self as unknown as Worker).postMessage(msg, [copy.buffer]);
}

self.onmessage = (ev: MessageEvent<WorkerInMsg>) => {
  const data = ev.data;
  if (!data) return;

  if (data.type === 'init') {
    brain = new SeedJepaBrain(data.seed ?? 42);
    let meta: BrainFileMetadata | undefined;
    let pretrainedLoaded = false;
    if (data.brainBytes && data.brainBytes.byteLength > 32) {
      const res = importBrainBinary(data.brainBytes, brain);
      if (res.ok) {
        meta = res.meta;
        pretrainedLoaded = Boolean(res.meta.metrics.pretrainedOrigin);
      }
    }
    const { flat } = packBrainWeights(brain);
    const copy = new Float32Array(flat);
    const msg: WorkerOutMsg = {
      type: 'ready',
      metrics: JSON.parse(JSON.stringify(brain.metrics)),
      weights: copy,
      meta,
      pretrainedLoaded,
    };
    (self as unknown as Worker).postMessage(msg, [copy.buffer]);
    return;
  }

  if (data.type === 'push_transition') {
    const tr = data.transition;
    brain.addTransition(tr);
    if (data.failureCreditSteps && data.failureCreditSteps > 0) {
      brain.markRecentFailureCredit(data.failureCreditSteps, 0.72);
    }
    brain.metrics.trainingTimeSec += 0.1;

    const autoSteps = data.autoTrainSteps ?? 0;
    pushesSinceTrain++;
    if (autoSteps > 0 && brain.replay.length >= 6 && pushesSinceTrain >= 2) {
      pushesSinceTrain = 0;
      const lr = brain.metrics.trainSteps < 260 ? 1.6e-3 : 9.5e-4;
      for (let i = 0; i < autoSteps; i++) {
        brain.trainStep({ batchSize: Math.min(32, brain.replay.length), lr, prioritizeFailures: true, mirrorProb: 0.35 });
      }
      stepsSinceSync += autoSteps;
      if (stepsSinceSync >= 4) {
        stepsSinceSync = 0;
        sendWeightsSync(false);
      }
    }
    return;
  }

  if (data.type === 'train_burst') {
    if (brain.replay.length >= 12) {
      const lr = data.lr ?? (brain.metrics.trainSteps < 240 ? 1.4e-3 : 8.5e-4);
      for (let i = 0; i < data.steps; i++) {
        brain.trainStep({ batchSize: 28, lr, prioritizeFailures: true, mirrorProb: 0.35 });
      }
    }
    if (data.syncWeights !== false) {
      stepsSinceSync = 0;
      sendWeightsSync(false);
    }
    return;
  }

  if (data.type === 'dream_consolidate') {
    const res = brain.runDreamConsolidation(data.steps ?? 45);
    const { flat } = packBrainWeights(brain);
    const copy = new Float32Array(flat);
    const msg: WorkerOutMsg = {
      type: 'dream_result',
      improved: res.improved,
      rolledBack: res.rolledBack,
      beforeVal: res.beforeVal,
      afterVal: res.afterVal,
      metrics: JSON.parse(JSON.stringify(brain.metrics)),
      weights: copy,
    };
    (self as unknown as Worker).postMessage(msg, [copy.buffer]);
    return;
  }

  if (data.type === 'adapt_online') {
    if (brain.adaptOnline(data.steps ?? 1, data.lr ?? 6.5e-4)) sendWeightsSync(true);
    return;
  }

  if (data.type === 'set_anchor') {
    brain.setContinualAnchor();
    return;
  }

  if (data.type === 'export_brain') {
    const bytes = exportBrainBinary(brain, data.trialRecord, data.seedLabel);
    const copy = new Uint8Array(bytes);
    const msg: WorkerOutMsg = {
      type: 'export_ready',
      bytes: copy,
      filename: `${data.seedLabel}.brain`,
    };
    (self as unknown as Worker).postMessage(msg, [copy.buffer]);
    return;
  }

  if (data.type === 'import_brain') {
    const fresh = new SeedJepaBrain(42);
    const res = importBrainBinary(data.bytes, fresh);
    if (!res.ok) {
      const errMsg: WorkerOutMsg = { type: 'import_result', ok: false, error: res.error };
      (self as unknown as Worker).postMessage(errMsg);
      return;
    }
    brain = fresh;
    const { flat } = packBrainWeights(brain);
    const copy = new Float32Array(flat);
    const msg: WorkerOutMsg = {
      type: 'import_result',
      ok: true,
      meta: res.meta,
      metrics: JSON.parse(JSON.stringify(brain.metrics)),
      weights: copy,
    };
    (self as unknown as Worker).postMessage(msg, [copy.buffer]);
    return;
  }

  if (data.type === 'request_sync') {
    sendWeightsSync(false);
    return;
  }

  if (data.type === 'reset') {
    brain = new SeedJepaBrain(data.seed ?? 42);
    if (data.baseBytes && data.baseBytes.byteLength > 32) {
      importBrainBinary(data.baseBytes, brain);
    }
    sendWeightsSync(false);
  }
};
