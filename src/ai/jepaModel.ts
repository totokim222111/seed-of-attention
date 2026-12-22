/**
 * SeedJepaBrain — Real End-to-End In-Browser JEPA World Model + Behavior Cloning Policy + Online Adaptation.
 *
 * Exact Architecture (107,744 trainable params + 40,688 stop-grad EMA target params = 148,432 stored floats):
 *  1. Context Encoder E_theta(o_t)     : 44 -> 160 (SiLU+LN) -> 160 (SiLU+LN) -> 48 (LN)
 *  2. EMA Target Encoder E_bar(o_{t+1}): Stop-gradient EMA mirror of E_theta (tau = 0.04 -> 0.015)
 *  3. Action Predictor P_psi(z_t, a_t) : (48+8) -> 144 (SiLU+LN) -> 128 (SiLU+LN) -> 48 (Residual + LN)
 *  4. Latent Value/Risk/Disp Probe V_phi(z): 48 -> 80 (SiLU) -> 7 [progress, hazardLogit, hitValue, dx, dy, logSigma, groundLogit]
 *  5. BC Policy pi_omega(z_t)          : 48 -> 160 (SiLU+LN) -> 128 (SiLU+LN) -> 9 [3 move logits + 6 binary action logits]
 *
 * Anti-Collapse Regularization (variance floor + random-projection moment matching):
 *  L_JEPA = lambda_pred * MSE(P_psi(z_t, a_t), sg(E_bar(o_{t+1}))) + lambda_sig * Reg(z_t)
 */
import {
  SeededRng,
  createLinear,
  cloneLinearWeightsOnly,
  emaUpdateLinear,
  zeroGradLinear,
  linearForwardSingle,
  linearForwardBatch,
  linearBackwardBatch,
  siluForward,
  siluBackward,
  layerNormForward,
  layerNormBackward,
  sigRegAntiCollapseLossAndGrad,
  adamWStep,
  countLayerParams,
  sigmoid,
  type LinearLayer,
} from './tensorOps';
import { OBS_DIM, ACT_DIM, mirrorObservation, mirrorAction } from './observation';

export const LATENT_DIM = 48;
export const ENC_H1 = 160;
export const ENC_H2 = 160;
export const PRED_H1 = 144;
export const PRED_H2 = 128;
export const VAL_H = 80;
export const VAL_OUT = 7; // progress, hazardLogit, hitVal, dx, dy, logSigma, groundLogit
export const POL_H1 = 160;
export const POL_H2 = 128;
export const POL_OUT = 9; // [0..2]=move(L,0,R), [3]=jumpHold, [4]=jumpEdge, [5]=dash, [6]=attack, [7]=pogo, [8]=bash
export const MODEL_ARCH_VERSION = 'seed-jepa-v1';

export interface ExperienceTransition {
  obs: Float32Array;       // [OBS_DIM]
  act: Float32Array;       // [ACT_DIM]
  nextObs: Float32Array;   // [OBS_DIM]
  progress: number;        // normalized forward/goal progress [-1, 1]
  hazard: number;          // 1 if took damage or fell into pit/hazard else 0
  hit: number;             // 1 if landed combat strike/parry/counter else 0
  dx: number;              // actual (nextX - x) / 120
  dy: number;              // actual (nextY - y) / 120
  onGroundNext: number;    // 1 if landed/on ground next step else 0
  priority: number;        // sampling weight (higher for failures & high-surprise transitions)
  isFailure: boolean;
  canMirror: boolean;      // true for navigation/general movement; false when asymmetric boss cue
  fromPlayer: boolean;     // true if real player experience (vs dream simulation)
}

export interface LatentReadout {
  progress: number;
  hazardProb: number;
  hitProb: number;
  dx: number;         // world pixels per 10Hz step
  dy: number;         // world pixels per 10Hz step
  uncertainty: number;// positive sigma estimate
  groundProb: number;
}

export interface PolicyDistribution {
  moveProbs: [number, number, number]; // [left, stay, right]
  jumpHoldProb: number;
  jumpEdgeProb: number;
  dashProb: number;
  attackProb: number;
  downPogoProb: number;
  bashEchoProb: number;
}

export interface BrainMetrics {
  archVersion: string;
  trainableParams: number;
  totalStoredWeights: number;
  trainSteps: number;
  onlineAdaptSteps: number;
  dreamEpochs: number;
  totalTransitions: number;
  playerTransitions: number;
  latentPredMse: number;
  shuffleMse: number;
  latentStd: number;
  sigRegLoss: number;
  bcLoss: number;
  bcMoveAcc: number;
  hazardBce: number;
  meanUncertainty: number;
  trainingTimeSec: number;
  pretrainedOrigin: boolean;
  styleFingerprint: {
    jumpRate: number;
    dashRate: number;
    attackRate: number;
    pogoRate: number;
    bashRate: number;
    forwardBias: number;
  };
}

export interface BrainWeightSnapshot {
  weights: Float32Array[];
  biases: Float32Array[];
  mw: Float32Array[];
  vw: Float32Array[];
  mb: Float32Array[];
  vb: Float32Array[];
  trainSteps: number;
  dreamEpochs: number;
}

export class SeedJepaBrain {
  // 1. Context Encoder E_theta
  public enc1: LinearLayer;
  public enc2: LinearLayer;
  public enc3: LinearLayer;
  // 2. EMA Target Encoder E_bar (stop-gradient)
  public tgt1: LinearLayer;
  public tgt2: LinearLayer;
  public tgt3: LinearLayer;
  // 3. Action-Conditioned Latent Predictor P_psi
  public pred1: LinearLayer;
  public pred2: LinearLayer;
  public pred3: LinearLayer;
  // 4. Latent Value / Risk / Displacement / Uncertainty Readout V_phi
  public val1: LinearLayer;
  public val2: LinearLayer;
  // 5. Behavior Cloning Policy pi_omega
  public pol1: LinearLayer;
  public pol2: LinearLayer;
  public pol3: LinearLayer;

  public readonly trainableLayers: LinearLayer[];
  public readonly jepaLayers: LinearLayer[];
  public readonly onlineAdaptLayers: LinearLayer[];
  public readonly policyLayers: LinearLayer[];
  public readonly allStoredLayers: LinearLayer[];

  public rng: SeededRng;
  public replay: ExperienceTransition[] = [];
  /** Strictly held-out validation buffer (NEVER sampled by trainStep or Dream -> 0% validation leakage!) */
  public heldOutVal: ExperienceTransition[] = [];
  public recentWorkingMem: ExperienceTransition[] = [];
  public readonly maxReplaySize: number;
  private replayCursor = 0;
  private valCursor = 0;
  private totalAddedCount = 0;

  // Running telemetry & style fingerprint
  public metrics: BrainMetrics;
  private styleCount = 0;
  // Continual-learning L2-SP elastic anchor (prevents catastrophic forgetting on small local replay windows!)
  public anchorSnap: BrainWeightSnapshot | null = null;

  // Reusable single-step inference scratch buffers (zero GC pressure at 60/120fps!)
  private sEnc1 = new Float32Array(ENC_H1);
  private sEnc1a = new Float32Array(ENC_H1);
  private sEnc1n = new Float32Array(ENC_H1);
  private sEnc2 = new Float32Array(ENC_H2);
  private sEnc2a = new Float32Array(ENC_H2);
  private sEnc2n = new Float32Array(ENC_H2);
  private sEnc3 = new Float32Array(LATENT_DIM);

  private sPredIn = new Float32Array(LATENT_DIM + ACT_DIM);
  private sPred1 = new Float32Array(PRED_H1);
  private sPred1a = new Float32Array(PRED_H1);
  private sPred1n = new Float32Array(PRED_H1);
  private sPred2 = new Float32Array(PRED_H2);
  private sPred2a = new Float32Array(PRED_H2);
  private sPred2n = new Float32Array(PRED_H2);
  private sPred3 = new Float32Array(LATENT_DIM);
  private sPredRes = new Float32Array(LATENT_DIM);

  private sVal1 = new Float32Array(VAL_H);
  private sVal1a = new Float32Array(VAL_H);
  private sVal2 = new Float32Array(VAL_OUT);

  private sPol1 = new Float32Array(POL_H1);
  private sPol1a = new Float32Array(POL_H1);
  private sPol1n = new Float32Array(POL_H1);
  private sPol2 = new Float32Array(POL_H2);
  private sPol2a = new Float32Array(POL_H2);
  private sPol2n = new Float32Array(POL_H2);
  private sPol3 = new Float32Array(POL_OUT);

  constructor(seed = 20261216, maxReplaySize = 36000) {
    this.rng = new SeededRng(seed);
    this.maxReplaySize = maxReplaySize;

    this.enc1 = createLinear(OBS_DIM, ENC_H1, this.rng);
    this.enc2 = createLinear(ENC_H1, ENC_H2, this.rng);
    this.enc3 = createLinear(ENC_H2, LATENT_DIM, this.rng, 1.0);

    this.tgt1 = cloneLinearWeightsOnly(this.enc1);
    this.tgt2 = cloneLinearWeightsOnly(this.enc2);
    this.tgt3 = cloneLinearWeightsOnly(this.enc3);

    this.pred1 = createLinear(LATENT_DIM + ACT_DIM, PRED_H1, this.rng);
    this.pred2 = createLinear(PRED_H1, PRED_H2, this.rng);
    this.pred3 = createLinear(PRED_H2, LATENT_DIM, this.rng, 0.35);

    this.val1 = createLinear(LATENT_DIM, VAL_H, this.rng);
    this.val2 = createLinear(VAL_H, VAL_OUT, this.rng, 0.5);

    this.pol1 = createLinear(LATENT_DIM, POL_H1, this.rng);
    this.pol2 = createLinear(POL_H1, POL_H2, this.rng);
    this.pol3 = createLinear(POL_H2, POL_OUT, this.rng, 0.5);

    this.jepaLayers = [this.enc1, this.enc2, this.enc3, this.pred1, this.pred2, this.pred3, this.val1, this.val2];
    this.onlineAdaptLayers = [this.pred1, this.pred2, this.pred3, this.val1, this.val2];
    this.policyLayers = [this.pol1, this.pol2, this.pol3];
    this.trainableLayers = [...this.jepaLayers, ...this.policyLayers];
    this.allStoredLayers = [...this.trainableLayers, this.tgt1, this.tgt2, this.tgt3];

    this.metrics = {
      archVersion: MODEL_ARCH_VERSION,
      trainableParams: countLayerParams(this.trainableLayers),
      totalStoredWeights: countLayerParams(this.allStoredLayers),
      trainSteps: 0,
      onlineAdaptSteps: 0,
      dreamEpochs: 0,
      totalTransitions: 0,
      playerTransitions: 0,
      latentPredMse: 1.0,
      shuffleMse: 1.0,
      latentStd: 1.0,
      sigRegLoss: 0,
      bcLoss: 2.0,
      bcMoveAcc: 0.33,
      hazardBce: 0.69,
      meanUncertainty: 0.5,
      trainingTimeSec: 0,
      pretrainedOrigin: false,
      styleFingerprint: {
        jumpRate: 0,
        dashRate: 0,
        attackRate: 0,
        pogoRate: 0,
        bashRate: 0,
        forwardBias: 0,
      },
    };
  }

  // =========================================================================
  // Single-Sample Real-Time Inference (Zero Allocations, < 0.08ms per step!)
  // =========================================================================
  public encodeSingle(obs: Float32Array, out = new Float32Array(LATENT_DIM)): Float32Array {
    linearForwardSingle(this.enc1, obs, this.sEnc1);
    siluForward(this.sEnc1, ENC_H1, this.sEnc1a);
    layerNormForward(this.sEnc1a, 1, ENC_H1, this.sEnc1n);

    linearForwardSingle(this.enc2, this.sEnc1n, this.sEnc2);
    siluForward(this.sEnc2, ENC_H2, this.sEnc2a);
    layerNormForward(this.sEnc2a, 1, ENC_H2, this.sEnc2n);

    linearForwardSingle(this.enc3, this.sEnc2n, this.sEnc3);
    layerNormForward(this.sEnc3, 1, LATENT_DIM, out);
    return out;
  }

  public encodeTargetSingle(obs: Float32Array, out = new Float32Array(LATENT_DIM)): Float32Array {
    linearForwardSingle(this.tgt1, obs, this.sEnc1);
    siluForward(this.sEnc1, ENC_H1, this.sEnc1a);
    layerNormForward(this.sEnc1a, 1, ENC_H1, this.sEnc1n);

    linearForwardSingle(this.tgt2, this.sEnc1n, this.sEnc2);
    siluForward(this.sEnc2, ENC_H2, this.sEnc2a);
    layerNormForward(this.sEnc2a, 1, ENC_H2, this.sEnc2n);

    linearForwardSingle(this.tgt3, this.sEnc2n, this.sEnc3);
    layerNormForward(this.sEnc3, 1, LATENT_DIM, out);
    return out;
  }

  /** Autoregressive action-conditioned latent step: z_{t+1} = LN(z_t + deltaP(z_t, a_t)) */
  public predictNextLatent(z: Float32Array, act: Float32Array, out = new Float32Array(LATENT_DIM)): Float32Array {
    this.sPredIn.set(z, 0);
    this.sPredIn.set(act, LATENT_DIM);

    linearForwardSingle(this.pred1, this.sPredIn, this.sPred1);
    siluForward(this.sPred1, PRED_H1, this.sPred1a);
    layerNormForward(this.sPred1a, 1, PRED_H1, this.sPred1n);

    linearForwardSingle(this.pred2, this.sPred1n, this.sPred2);
    siluForward(this.sPred2, PRED_H2, this.sPred2a);
    layerNormForward(this.sPred2a, 1, PRED_H2, this.sPred2n);

    linearForwardSingle(this.pred3, this.sPred2n, this.sPred3);
    for (let i = 0; i < LATENT_DIM; i++) this.sPredRes[i] = z[i] + this.sPred3[i];
    layerNormForward(this.sPredRes, 1, LATENT_DIM, out);
    return out;
  }

  /** Readout value/risk/displacement/uncertainty ONLY from JEPA latent embedding z */
  public readoutLatent(z: Float32Array): LatentReadout {
    linearForwardSingle(this.val1, z, this.sVal1);
    siluForward(this.sVal1, VAL_H, this.sVal1a);
    linearForwardSingle(this.val2, this.sVal1a, this.sVal2);

    const rawSig = Math.max(-10, Math.min(10, this.sVal2[5]));
    const unc = 0.04 + Math.log1p(Math.exp(rawSig));
    return {
      progress: Math.tanh(this.sVal2[0]),
      hazardProb: sigmoid(this.sVal2[1]),
      hitProb: sigmoid(this.sVal2[2]),
      dx: this.sVal2[3] * 120,
      dy: this.sVal2[4] * 120,
      uncertainty: unc,
      groundProb: sigmoid(this.sVal2[6]),
    };
  }

  /** Behavior Cloning policy pi_omega(a | z_t) */
  public inferPolicy(z: Float32Array): PolicyDistribution {
    linearForwardSingle(this.pol1, z, this.sPol1);
    siluForward(this.sPol1, POL_H1, this.sPol1a);
    layerNormForward(this.sPol1a, 1, POL_H1, this.sPol1n);

    linearForwardSingle(this.pol2, this.sPol1n, this.sPol2);
    siluForward(this.sPol2, POL_H2, this.sPol2a);
    layerNormForward(this.sPol2a, 1, POL_H2, this.sPol2n);

    linearForwardSingle(this.pol3, this.sPol2n, this.sPol3);

    const m0 = this.sPol3[0];
    const m1 = this.sPol3[1];
    const m2 = this.sPol3[2];
    const mMax = Math.max(m0, m1, m2);
    const e0 = Math.exp(m0 - mMax);
    const e1 = Math.exp(m1 - mMax);
    const e2 = Math.exp(m2 - mMax);
    const sum = e0 + e1 + e2;

    return {
      moveProbs: [e0 / sum, e1 / sum, e2 / sum],
      jumpHoldProb: sigmoid(this.sPol3[3]),
      jumpEdgeProb: sigmoid(this.sPol3[4]),
      dashProb: sigmoid(this.sPol3[5]),
      attackProb: sigmoid(this.sPol3[6]),
      downPogoProb: sigmoid(this.sPol3[7]),
      bashEchoProb: sigmoid(this.sPol3[8]),
    };
  }

  /** Compute real JEPA latent surprise MSE between predicted z_{t+1} and target encoder E_bar(o_{t+1}) */
  public measureLatentSurprise(predZ: Float32Array, nextObs: Float32Array): number {
    const tgtZ = this.encodeTargetSingle(nextObs);
    let mse = 0;
    for (let i = 0; i < LATENT_DIM; i++) {
      const d = predZ[i] - tgtZ[i];
      mse += d * d;
    }
    return mse / LATENT_DIM;
  }

  // =========================================================================
  // Experience Storage & Player Style Fingerprint
  // =========================================================================
  /**
   * Retrospective N-step risk credit assignment after an observed failure (pitfall / damage).
   * Uses ONLY the agent's own past experienced steps so the JEPA Latent Risk Readout V_phi(zHat)
   * learns to foresee impending falls or hits 0.4–0.5s before impact (within MPC horizon!).
   */
  public markRecentFailureCredit(stepsBack = 5, decay = 0.72): void {
    const len = this.replay.length;
    if (len === 0) return;
    let w = decay;
    for (let k = 1; k <= stepsBack && k < len; k++) {
      const idx =
        len < this.maxReplaySize
          ? len - 1 - k
          : (this.replayCursor - 1 - k + this.maxReplaySize) % this.maxReplaySize;
      const tr = this.replay[idx];
      if (!tr) break;
      tr.hazard = Math.max(tr.hazard, w);
      tr.progress = Math.min(tr.progress, -0.45 * w);
      tr.priority = Math.max(tr.priority, 2.0 + 2.5 * w);
      if (k <= 2) tr.isFailure = true;
      w *= decay;
    }
    const wLen = this.recentWorkingMem.length;
    let ww = decay;
    for (let k = 1; k <= stepsBack && k < wLen; k++) {
      const tr = this.recentWorkingMem[wLen - 1 - k];
      tr.hazard = Math.max(tr.hazard, ww);
      tr.progress = Math.min(tr.progress, -0.45 * ww);
      tr.priority = Math.max(tr.priority, 2.2 + 2.5 * ww);
      ww *= decay;
    }
  }

  public addTransition(tr: ExperienceTransition): void {
    const copy: ExperienceTransition = {
      ...tr,
      obs: new Float32Array(tr.obs),
      act: new Float32Array(tr.act),
      nextObs: new Float32Array(tr.nextObs),
    };
    this.totalAddedCount++;
    // Deterministic 10% holdout split (every 10th transition after first 20) strictly isolated from training!
    const routeToVal = this.totalAddedCount > 20 && this.totalAddedCount % 10 === 0;
    if (routeToVal) {
      if (this.heldOutVal.length < 160) {
        this.heldOutVal.push(copy);
      } else {
        this.heldOutVal[this.valCursor] = copy;
        this.valCursor = (this.valCursor + 1) % 160;
      }
    } else {
      if (this.replay.length < this.maxReplaySize) {
        this.replay.push(copy);
      } else {
        this.replay[this.replayCursor] = copy;
        this.replayCursor = (this.replayCursor + 1) % this.maxReplaySize;
      }
    }
    // Online updates used to sample the same transitions as validation.
    if (!routeToVal) {
      this.recentWorkingMem.push(copy);
      if (this.recentWorkingMem.length > 256) this.recentWorkingMem.shift();
    }

    this.metrics.totalTransitions++;
    if (tr.fromPlayer) {
      this.metrics.playerTransitions++;
      this.styleCount++;
      const a = 1 / Math.min(this.styleCount, 400);
      const fp = this.metrics.styleFingerprint;
      fp.jumpRate = fp.jumpRate * (1 - a) + tr.act[3] * a;
      fp.dashRate = fp.dashRate * (1 - a) + tr.act[4] * a;
      fp.attackRate = fp.attackRate * (1 - a) + tr.act[5] * a;
      fp.pogoRate = fp.pogoRate * (1 - a) + tr.act[6] * a;
      fp.bashRate = fp.bashRate * (1 - a) + tr.act[7] * a;
      fp.forwardBias = fp.forwardBias * (1 - a) + (tr.act[1] - tr.act[0]) * a;
    }
  }

  private sampleBatch(batchSize: number, prioritizeFailures: boolean, mirrorProb: number, pool: ExperienceTransition[]): ExperienceTransition[] {
    const out: ExperienceTransition[] = [];
    const n = pool.length;
    if (n === 0) return out;

    for (let i = 0; i < batchSize; i++) {
      let chosen = pool[this.rng.int(n)];
      if (prioritizeFailures) {
        // Tournament prioritized selection (O(1), focuses on high-surprise & failure transitions without sorting!)
        for (let k = 0; k < 2; k++) {
          const cand = pool[this.rng.int(n)];
          if (cand.priority > chosen.priority) chosen = cand;
        }
      }
      if (mirrorProb > 0 && chosen.canMirror && this.rng.next() < mirrorProb) {
        out.push({
          ...chosen,
          obs: mirrorObservation(chosen.obs),
          act: mirrorAction(chosen.act),
          nextObs: mirrorObservation(chosen.nextObs),
          dx: -chosen.dx,
        });
      } else {
        out.push(chosen);
      }
    }
    return out;
  }

  // =========================================================================
  // Full End-to-End Analytical Backpropagation Training Step (JEPA + SIGReg + Readout + BC)
  // =========================================================================
  public trainStep(options?: {
    batchSize?: number;
    lr?: number;
    sigRegWeight?: number;
    jepaPredWeight?: number;
    trainJepa?: boolean;
    trainPolicy?: boolean;
    prioritizeFailures?: boolean;
    mirrorProb?: number;
    onlineOnly?: boolean;
  }): {
    latentMse: number;
    shuffleMse: number;
    latentStd: number;
    bcLoss: number;
    bcMoveAcc: number;
    hazardBce: number;
  } {
    const B = options?.batchSize ?? 24;
    const lr = options?.lr ?? 1.8e-3;
    const sigW = options?.sigRegWeight ?? 0.35;
    const jepaPredW = options?.jepaPredWeight ?? 1.0;
    const trainJepa = options?.trainJepa ?? true;
    const trainPolicy = options?.trainPolicy ?? true;
    const onlineOnly = options?.onlineOnly ?? false;
    const pool = onlineOnly && this.recentWorkingMem.length >= 8 ? this.recentWorkingMem : this.replay;
    if (pool.length < 6) {
      return {
        latentMse: this.metrics.latentPredMse,
        shuffleMse: this.metrics.shuffleMse,
        latentStd: this.metrics.latentStd,
        bcLoss: this.metrics.bcLoss,
        bcMoveAcc: this.metrics.bcMoveAcc,
        hazardBce: this.metrics.hazardBce,
      };
    }

    const batch = this.sampleBatch(
      Math.min(B, pool.length),
      options?.prioritizeFailures ?? true,
      options?.mirrorProb ?? 0.35,
      pool
    );
    const M = batch.length;
    const invM = 1 / M;

    // Pack batch inputs
    const X = new Float32Array(M * OBS_DIM);
    const Xnext = new Float32Array(M * OBS_DIM);
    const A = new Float32Array(M * ACT_DIM);
    for (let n = 0; n < M; n++) {
      X.set(batch[n].obs, n * OBS_DIM);
      Xnext.set(batch[n].nextObs, n * OBS_DIM);
      A.set(batch[n].act, n * ACT_DIM);
    }

    // Zero grads for active layers (matches stepLayers exactly!)
    const activeLayers = onlineOnly
      ? this.onlineAdaptLayers
      : [...(trainJepa ? this.jepaLayers : [this.enc1, this.enc2, this.enc3]), ...(trainPolicy ? this.policyLayers : [])];
    for (const l of activeLayers) zeroGradLinear(l);

    // -----------------------------------------------------------------------
    // 1. Forward: Context Encoder E_theta(X) -> Z [M, LATENT_DIM]
    // -----------------------------------------------------------------------
    const e1Pre = new Float32Array(M * ENC_H1);
    const e1Act = new Float32Array(M * ENC_H1);
    const e1Norm = new Float32Array(M * ENC_H1);
    const e1Inv = new Float32Array(M);
    linearForwardBatch(this.enc1, X, M, e1Pre);
    siluForward(e1Pre, M * ENC_H1, e1Act);
    layerNormForward(e1Act, M, ENC_H1, e1Norm, e1Inv);

    const e2Pre = new Float32Array(M * ENC_H2);
    const e2Act = new Float32Array(M * ENC_H2);
    const e2Norm = new Float32Array(M * ENC_H2);
    const e2Inv = new Float32Array(M);
    linearForwardBatch(this.enc2, e1Norm, M, e2Pre);
    siluForward(e2Pre, M * ENC_H2, e2Act);
    layerNormForward(e2Act, M, ENC_H2, e2Norm, e2Inv);

    const e3Pre = new Float32Array(M * LATENT_DIM);
    const Z = new Float32Array(M * LATENT_DIM);
    const e3Inv = new Float32Array(M);
    linearForwardBatch(this.enc3, e2Norm, M, e3Pre);
    layerNormForward(e3Pre, M, LATENT_DIM, Z, e3Inv);

    // -----------------------------------------------------------------------
    // 2. Forward (Stop-Grad): EMA Target Encoder E_bar(Xnext) -> Ztgt [M, LATENT_DIM]
    // -----------------------------------------------------------------------
    const t1Pre = new Float32Array(M * ENC_H1);
    const t1Act = new Float32Array(M * ENC_H1);
    const t1Norm = new Float32Array(M * ENC_H1);
    linearForwardBatch(this.tgt1, Xnext, M, t1Pre);
    siluForward(t1Pre, M * ENC_H1, t1Act);
    layerNormForward(t1Act, M, ENC_H1, t1Norm);

    const t2Pre = new Float32Array(M * ENC_H2);
    const t2Act = new Float32Array(M * ENC_H2);
    const t2Norm = new Float32Array(M * ENC_H2);
    linearForwardBatch(this.tgt2, t1Norm, M, t2Pre);
    siluForward(t2Pre, M * ENC_H2, t2Act);
    layerNormForward(t2Act, M, ENC_H2, t2Norm);

    const t3Pre = new Float32Array(M * LATENT_DIM);
    const Ztgt = new Float32Array(M * LATENT_DIM);
    linearForwardBatch(this.tgt3, t2Norm, M, t3Pre);
    layerNormForward(t3Pre, M, LATENT_DIM, Ztgt);

    // -----------------------------------------------------------------------
    // 3. Forward: Action-Conditioned Latent Predictor P_psi(Z, A) -> Zhat
    // -----------------------------------------------------------------------
    const pIn = new Float32Array(M * (LATENT_DIM + ACT_DIM));
    for (let n = 0; n < M; n++) {
      pIn.set(Z.subarray(n * LATENT_DIM, (n + 1) * LATENT_DIM), n * (LATENT_DIM + ACT_DIM));
      pIn.set(A.subarray(n * ACT_DIM, (n + 1) * ACT_DIM), n * (LATENT_DIM + ACT_DIM) + LATENT_DIM);
    }
    const p1Pre = new Float32Array(M * PRED_H1);
    const p1Act = new Float32Array(M * PRED_H1);
    const p1Norm = new Float32Array(M * PRED_H1);
    const p1Inv = new Float32Array(M);
    linearForwardBatch(this.pred1, pIn, M, p1Pre);
    siluForward(p1Pre, M * PRED_H1, p1Act);
    layerNormForward(p1Act, M, PRED_H1, p1Norm, p1Inv);

    const p2Pre = new Float32Array(M * PRED_H2);
    const p2Act = new Float32Array(M * PRED_H2);
    const p2Norm = new Float32Array(M * PRED_H2);
    const p2Inv = new Float32Array(M);
    linearForwardBatch(this.pred2, p1Norm, M, p2Pre);
    siluForward(p2Pre, M * PRED_H2, p2Act);
    layerNormForward(p2Act, M, PRED_H2, p2Norm, p2Inv);

    const p3Delta = new Float32Array(M * LATENT_DIM);
    linearForwardBatch(this.pred3, p2Norm, M, p3Delta);

    const pRes = new Float32Array(M * LATENT_DIM);
    for (let i = 0; i < M * LATENT_DIM; i++) pRes[i] = Z[i] + p3Delta[i];
    const Zhat = new Float32Array(M * LATENT_DIM);
    const pOutInv = new Float32Array(M);
    layerNormForward(pRes, M, LATENT_DIM, Zhat, pOutInv);

    // -----------------------------------------------------------------------
    // 4. Forward: Latent Readout Head V_phi(Zhat) -> [progress, hazard, hit, dx, dy, logSigma, ground]
    // -----------------------------------------------------------------------
    const v1Pre = new Float32Array(M * VAL_H);
    const v1Act = new Float32Array(M * VAL_H);
    const vOut = new Float32Array(M * VAL_OUT);
    linearForwardBatch(this.val1, Zhat, M, v1Pre);
    siluForward(v1Pre, M * VAL_H, v1Act);
    linearForwardBatch(this.val2, v1Act, M, vOut);

    // -----------------------------------------------------------------------
    // 5. Compute JEPA Latent Prediction Loss + Shuffle Control + Readout Loss + SIGReg
    // -----------------------------------------------------------------------
    let latentMseAcc = 0;
    let shuffleMseAcc = 0;
    let hazardBceAcc = 0;
    let uncAcc = 0;
    const dZhat = new Float32Array(M * LATENT_DIM);
    const dVOut = new Float32Array(M * VAL_OUT);
    const invMD = invM / LATENT_DIM;

    for (let n = 0; n < M; n++) {
      const off = n * LATENT_DIM;
      const shOff = ((n + 1) % M) * LATENT_DIM;
      let sampleMse = 0;
      for (let d = 0; d < LATENT_DIM; d++) {
        const diff = Zhat[off + d] - Ztgt[off + d];
        sampleMse += diff * diff;
        if (trainJepa && jepaPredW > 0) dZhat[off + d] += 2 * jepaPredW * diff * invMD;
        const sdiff = Zhat[off + d] - Ztgt[shOff + d];
        shuffleMseAcc += sdiff * sdiff;
      }
      sampleMse /= LATENT_DIM;
      latentMseAcc += sampleMse;

      // Update sample priority in replay memory based on real latent surprise + failure!
      batch[n].priority = Math.max(0.2, Math.min(8.0, sampleMse * 3.5 + (batch[n].isFailure ? 2.8 : 0.4) + batch[n].hit * 1.4));

      // Readout head supervision (ONLY flows through Zhat!)
      const vOff = n * VAL_OUT;
      const tr = batch[n];
      const predProg = Math.tanh(vOut[vOff + 0]);
      const dProg = (predProg - tr.progress) * (1 - predProg * predProg) * 1.1;

      const hazP = sigmoid(vOut[vOff + 1]);
      // Upweight rare hazard events so the Risk Head catches pits & boss hits fast!
      const hazW = tr.hazard > 0.5 ? 3.2 : 1.0;
      hazardBceAcc += -(tr.hazard * Math.log(hazP + 1e-6) + (1 - tr.hazard) * Math.log(1 - hazP + 1e-6));
      const dHaz = (hazP - tr.hazard) * hazW * 1.35;

      const hitP = sigmoid(vOut[vOff + 2]);
      const hitW = tr.hit > 0.5 ? 2.6 : 1.0;
      const dHit = (hitP - tr.hit) * hitW * 0.9;

      const dDx = (vOut[vOff + 3] - tr.dx) * 1.4;
      const dDy = (vOut[vOff + 4] - tr.dy) * 1.4;

      // Heteroscedastic uncertainty readout predicting sample latent prediction error!
      const rawS = Math.max(-8, Math.min(8, vOut[vOff + 5]));
      const sigS = sigmoid(rawS);
      const sigma = 0.04 + Math.log1p(Math.exp(rawS));
      uncAcc += sigma;
      const targetErr = Math.sqrt(sampleMse + 1e-5);
      const dLogSig = ((sigma - targetErr) / (sigma + 0.05)) * sigS * 0.55;

      const gndP = sigmoid(vOut[vOff + 6]);
      const dGnd = (gndP - tr.onGroundNext) * 0.85;

      if (trainJepa) {
        dVOut[vOff + 0] = dProg * invM;
        dVOut[vOff + 1] = dHaz * invM;
        dVOut[vOff + 2] = dHit * invM;
        dVOut[vOff + 3] = dDx * invM;
        dVOut[vOff + 4] = dDy * invM;
        dVOut[vOff + 5] = dLogSig * invM;
        dVOut[vOff + 6] = dGnd * invM;
      }
    }

    const latentMse = latentMseAcc * invM;
    const shuffleMse = shuffleMseAcc * invMD;
    const hazardBce = hazardBceAcc * invM;
    const meanUnc = uncAcc * invM;

    // -----------------------------------------------------------------------
    // 6. Backprop through Readout V_phi -> Predictor P_psi -> Encoder E_theta
    // -----------------------------------------------------------------------
    const dZFromJepa = new Float32Array(M * LATENT_DIM);
    let sigRegLoss = 0;
    let latentStd = 1.0;

    if (trainJepa) {
      const dV1Act = new Float32Array(M * VAL_H);
      const dV1Pre = new Float32Array(M * VAL_H);
      const dZhatFromVal = new Float32Array(M * LATENT_DIM);
      linearBackwardBatch(this.val2, v1Act, dVOut, M, dV1Act);
      siluBackward(v1Pre, dV1Act, M * VAL_H, dV1Pre);
      linearBackwardBatch(this.val1, Zhat, dV1Pre, M, dZhatFromVal);
      for (let i = 0; i < M * LATENT_DIM; i++) dZhat[i] += dZhatFromVal[i] * 0.65;

      const dPRes = new Float32Array(M * LATENT_DIM);
      layerNormBackward(Zhat, pOutInv, dZhat, M, LATENT_DIM, dPRes);
      // Residual split: dPRes flows both to p3Delta AND directly to Z!
      for (let i = 0; i < M * LATENT_DIM; i++) dZFromJepa[i] += dPRes[i];

      const dP2Norm = new Float32Array(M * PRED_H2);
      const dP2Act = new Float32Array(M * PRED_H2);
      const dP2Pre = new Float32Array(M * PRED_H2);
      linearBackwardBatch(this.pred3, p2Norm, dPRes, M, dP2Norm);
      layerNormBackward(p2Norm, p2Inv, dP2Norm, M, PRED_H2, dP2Act);
      siluBackward(p2Pre, dP2Act, M * PRED_H2, dP2Pre);

      const dP1Norm = new Float32Array(M * PRED_H1);
      const dP1Act = new Float32Array(M * PRED_H1);
      const dP1Pre = new Float32Array(M * PRED_H1);
      linearBackwardBatch(this.pred2, p1Norm, dP2Pre, M, dP1Norm);
      layerNormBackward(p1Norm, p1Inv, dP1Norm, M, PRED_H1, dP1Act);
      siluBackward(p1Pre, dP1Act, M * PRED_H1, dP1Pre);

      const dPIn = new Float32Array(M * (LATENT_DIM + ACT_DIM));
      linearBackwardBatch(this.pred1, pIn, dP1Pre, M, dPIn);
      for (let n = 0; n < M; n++) {
        const srcOff = n * (LATENT_DIM + ACT_DIM);
        const dstOff = n * LATENT_DIM;
        for (let d = 0; d < LATENT_DIM; d++) dZFromJepa[dstOff + d] += dPIn[srcOff + d];
      }

      if (!onlineOnly) {
        // SIGReg + VICReg Variance Floor anti-collapse regularization on context latent Z!
        const reg = sigRegAntiCollapseLossAndGrad(Z, M, LATENT_DIM, sigW, this.rng, dZFromJepa, 16);
        sigRegLoss = reg.loss;
        latentStd = reg.meanStd;
      }
    }

    // -----------------------------------------------------------------------
    // 7. Behavior Cloning Policy pi_omega(Z) Forward + Backward (only on non-failure player demos!)
    // -----------------------------------------------------------------------
    let bcLossAcc = 0;
    let moveCorrect = 0;
    let bcSamples = 0;
    if (trainPolicy && !onlineOnly) {
      const q1Pre = new Float32Array(M * POL_H1);
      const q1Act = new Float32Array(M * POL_H1);
      const q1Norm = new Float32Array(M * POL_H1);
      const q1Inv = new Float32Array(M);
      linearForwardBatch(this.pol1, Z, M, q1Pre);
      siluForward(q1Pre, M * POL_H1, q1Act);
      layerNormForward(q1Act, M, POL_H1, q1Norm, q1Inv);

      const q2Pre = new Float32Array(M * POL_H2);
      const q2Act = new Float32Array(M * POL_H2);
      const q2Norm = new Float32Array(M * POL_H2);
      const q2Inv = new Float32Array(M);
      linearForwardBatch(this.pol2, q1Norm, M, q2Pre);
      siluForward(q2Pre, M * POL_H2, q2Act);
      layerNormForward(q2Act, M, POL_H2, q2Norm, q2Inv);

      const qOut = new Float32Array(M * POL_OUT);
      linearForwardBatch(this.pol3, q2Norm, M, qOut);

      const dQOut = new Float32Array(M * POL_OUT);
      for (let n = 0; n < M; n++) {
        const tr = batch[n];
        // Downweight fatal actions in BC so the policy imitates successful player habits rather than falls!
        // Trial failures teach the world model, never the player's button habits.
        if (!tr.fromPlayer) continue;
        const sampleW = tr.isFailure ? 0.1 : 1.0;
        bcSamples++;
        const qOff = n * POL_OUT;
        const act = tr.act;
        const moveCls = act[1] > 0.5 ? 2 : act[0] > 0.5 ? 0 : 1;

        const m0 = qOut[qOff + 0];
        const m1 = qOut[qOff + 1];
        const m2 = qOut[qOff + 2];
        const mMax = Math.max(m0, m1, m2);
        const e0 = Math.exp(m0 - mMax);
        const e1 = Math.exp(m1 - mMax);
        const e2 = Math.exp(m2 - mMax);
        const sum = e0 + e1 + e2;
        const probs = [e0 / sum, e1 / sum, e2 / sum];
        const predCls = probs[2] >= probs[1] && probs[2] >= probs[0] ? 2 : probs[0] >= probs[1] ? 0 : 1;
        if (predCls === moveCls) moveCorrect++;
        bcLossAcc += -Math.log(probs[moveCls] + 1e-6);

        const sw = sampleW * invM;
        dQOut[qOff + 0] = (probs[0] - (moveCls === 0 ? 1 : 0)) * sw;
        dQOut[qOff + 1] = (probs[1] - (moveCls === 1 ? 1 : 0)) * sw;
        dQOut[qOff + 2] = (probs[2] - (moveCls === 2 ? 1 : 0)) * sw;

        // Binary heads: jumpHold, jumpEdge, dash, attack, pogo, bash (upweight rare positive events!)
        for (let bIdx = 0; bIdx < 6; bIdx++) {
          const y = act[2 + bIdx];
          const p = sigmoid(qOut[qOff + 3 + bIdx]);
          const posW = y > 0.5 ? (bIdx === 0 ? 1.5 : 2.6) : 1.0;
          bcLossAcc += -(y * Math.log(p + 1e-6) + (1 - y) * Math.log(1 - p + 1e-6)) * 0.45;
          dQOut[qOff + 3 + bIdx] = (p - y) * posW * 0.75 * sw;
        }
      }

      const dQ2Norm = new Float32Array(M * POL_H2);
      const dQ2Act = new Float32Array(M * POL_H2);
      const dQ2Pre = new Float32Array(M * POL_H2);
      linearBackwardBatch(this.pol3, q2Norm, dQOut, M, dQ2Norm);
      layerNormBackward(q2Norm, q2Inv, dQ2Norm, M, POL_H2, dQ2Act);
      siluBackward(q2Pre, dQ2Act, M * POL_H2, dQ2Pre);

      const dQ1Norm = new Float32Array(M * POL_H1);
      const dQ1Act = new Float32Array(M * POL_H1);
      const dQ1Pre = new Float32Array(M * POL_H1);
      linearBackwardBatch(this.pol2, q1Norm, dQ2Pre, M, dQ1Norm);
      layerNormBackward(q1Norm, q1Inv, dQ1Norm, M, POL_H1, dQ1Act);
      siluBackward(q1Pre, dQ1Act, M * POL_H1, dQ1Pre);

      const dZFromPol = new Float32Array(M * LATENT_DIM);
      linearBackwardBatch(this.pol1, Z, dQ1Pre, M, dZFromPol);
      // Gentle representation shaping from BC (0.25) when joint training; 1.0 when BC-only ablation!
      const polEncScale = trainJepa ? 0.25 : 1.0;
      for (let i = 0; i < M * LATENT_DIM; i++) dZFromJepa[i] += dZFromPol[i] * polEncScale;
    }

    // -----------------------------------------------------------------------
    // 8. Backprop into Context Encoder E_theta (skipped in onlineOnly to preserve representation stability!)
    // -----------------------------------------------------------------------
    if (!onlineOnly && (trainJepa || trainPolicy)) {
      const dE3Pre = new Float32Array(M * LATENT_DIM);
      layerNormBackward(Z, e3Inv, dZFromJepa, M, LATENT_DIM, dE3Pre);

      const dE2Norm = new Float32Array(M * ENC_H2);
      const dE2Act = new Float32Array(M * ENC_H2);
      const dE2Pre = new Float32Array(M * ENC_H2);
      linearBackwardBatch(this.enc3, e2Norm, dE3Pre, M, dE2Norm);
      layerNormBackward(e2Norm, e2Inv, dE2Norm, M, ENC_H2, dE2Act);
      siluBackward(e2Pre, dE2Act, M * ENC_H2, dE2Pre);

      const dE1Norm = new Float32Array(M * ENC_H1);
      const dE1Act = new Float32Array(M * ENC_H1);
      const dE1Pre = new Float32Array(M * ENC_H1);
      linearBackwardBatch(this.enc2, e1Norm, dE2Pre, M, dE1Norm);
      layerNormBackward(e1Norm, e1Inv, dE1Norm, M, ENC_H1, dE1Act);
      siluBackward(e1Pre, dE1Act, M * ENC_H1, dE1Pre);

      linearBackwardBatch(this.enc1, X, dE1Pre, M, null);
    }

    // -----------------------------------------------------------------------
    // 9. Continual-Learning L2-SP Elastic Anchor + Optimizer Step + Target EMA
    // -----------------------------------------------------------------------
    this.metrics.trainSteps++;
    if (onlineOnly) this.metrics.onlineAdaptSteps++;
    const stepLayers = onlineOnly
      ? this.onlineAdaptLayers
      : [...(trainJepa ? this.jepaLayers : [this.enc1, this.enc2, this.enc3]), ...(trainPolicy ? this.policyLayers : [])];

    // Prevent catastrophic forgetting when online replay buffer is still small or during test-time adaptation!
    let effLr = lr;
    if (this.anchorSnap) {
      const diversity = Math.min(1, this.replay.length / 320);
      const anchorLambda = onlineOnly ? 0.16 : 0.08 * (1 - 0.88 * diversity);
      if (!onlineOnly) {
        effLr = lr * (0.14 + 0.86 * diversity);
      }
      for (const l of stepLayers) {
        const idx = this.allStoredLayers.indexOf(l);
        if (idx < 0) continue;
        const aw = this.anchorSnap.weights[idx];
        const ab = this.anchorSnap.biases[idx];
        for (let i = 0; i < l.w.length; i++) l.gw[i] += anchorLambda * (l.w[i] - aw[i]);
        for (let i = 0; i < l.b.length; i++) l.gb[i] += anchorLambda * (l.b[i] - ab[i]);
      }
    }
    adamWStep(stepLayers, this.metrics.trainSteps, effLr, 1e-4, 1.5);

    if (trainJepa && !onlineOnly) {
      const tau = this.metrics.trainSteps < 60 ? 0.04 : 0.015;
      emaUpdateLinear(this.tgt1, this.enc1, tau);
      emaUpdateLinear(this.tgt2, this.enc2, tau);
      emaUpdateLinear(this.tgt3, this.enc3, tau);
    }

    // Exponentially smoothed running metrics
    const ema = 0.14;
    this.metrics.latentPredMse = this.metrics.latentPredMse * (1 - ema) + latentMse * ema;
    this.metrics.shuffleMse = this.metrics.shuffleMse * (1 - ema) + shuffleMse * ema;
    if (trainJepa && !onlineOnly) {
      this.metrics.latentStd = this.metrics.latentStd * (1 - ema) + latentStd * ema;
      this.metrics.sigRegLoss = this.metrics.sigRegLoss * (1 - ema) + sigRegLoss * ema;
    }
    this.metrics.hazardBce = this.metrics.hazardBce * (1 - ema) + hazardBce * ema;
    this.metrics.meanUncertainty = this.metrics.meanUncertainty * (1 - ema) + meanUnc * ema;
    const bcLoss = bcSamples > 0 ? bcLossAcc / bcSamples : this.metrics.bcLoss;
    const bcMoveAcc = bcSamples > 0 ? moveCorrect / bcSamples : this.metrics.bcMoveAcc;
    if (trainPolicy && !onlineOnly) {
      this.metrics.bcLoss = this.metrics.bcLoss * (1 - ema) + bcLoss * ema;
      this.metrics.bcMoveAcc = this.metrics.bcMoveAcc * (1 - ema) + bcMoveAcc * ema;
    }

    return { latentMse, shuffleMse, latentStd, bcLoss, bcMoveAcc, hazardBce };
  }

  /** Snapshot current weights as the L2-SP continual-learning anchor (preserves core locomotion!) */
  public setContinualAnchor(): void {
    this.anchorSnap = this.snapshotWeights();
  }

  /** Fast test-time online adaptation on recent high-surprise / combat transitions (anchors encoder & L2-SP!) */
  public adaptOnline(steps = 1, lr = 6.5e-4): boolean {
    if (this.recentWorkingMem.length < 8 || this.heldOutVal.length < 5) return false;
    if (!this.anchorSnap) this.setContinualAnchor();
    const validation = this.heldOutVal.slice(this.valCursor).concat(this.heldOutVal.slice(0,this.valCursor)).slice(-24);
    const before = this.evaluateValidationScore(validation);
    const snapshot = this.snapshotWeights();
    const metrics = { ...this.metrics };
    for (let i = 0; i < steps; i++) {
      this.trainStep({
        batchSize: Math.min(16, this.recentWorkingMem.length),
        // Reloaded files retain the step counter but start with empty Adam moments.
        // Keep each in-flight adjustment small even after a long manual session.
        lr: Math.min(lr, 3e-5),
        trainJepa: true,
        trainPolicy: false,
        prioritizeFailures: true,
        mirrorProb: 0,
        onlineOnly: true,
      });
    }
    const after = this.evaluateValidationScore(validation);
    if (after.latentMse < before.latentMse && after.hazardBce <= before.hazardBce + 1e-5) return true;
    this.restoreWeights(snapshot);
    Object.assign(this.metrics, metrics);
    return false;
  }

  /** Evaluate validation loss on a held-out subset without updating weights (for Dream Checkpoint Rollback!) */
  public evaluateValidationScore(samples: ExperienceTransition[]): { latentMse: number; shuffleMse: number; hazardBce: number; bcAcc: number } {
    if (samples.length === 0) return { latentMse: 1, shuffleMse: 1, hazardBce: 1, bcAcc: 0.33 };
    let lMse = 0;
    let shMse = 0;
    let hBce = 0;
    let acc = 0;
    const tgtCache: Float32Array[] = samples.map((s) => this.encodeTargetSingle(s.nextObs));
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const z = this.encodeSingle(s.obs);
      const zHat = this.predictNextLatent(z, s.act);
      const zTgt = tgtCache[i];
      const zSh = tgtCache[(i + 1) % samples.length];
      let m = 0;
      let sm = 0;
      for (let d = 0; d < LATENT_DIM; d++) {
        const diff = zHat[d] - zTgt[d];
        m += diff * diff;
        const sdiff = zHat[d] - zSh[d];
        sm += sdiff * sdiff;
      }
      lMse += m / LATENT_DIM;
      shMse += sm / LATENT_DIM;
      const ro = this.readoutLatent(zHat);
      hBce += -(s.hazard * Math.log(ro.hazardProb + 1e-6) + (1 - s.hazard) * Math.log(1 - ro.hazardProb + 1e-6));
      const pol = this.inferPolicy(z);
      const predCls = pol.moveProbs[2] >= pol.moveProbs[1] && pol.moveProbs[2] >= pol.moveProbs[0] ? 2 : pol.moveProbs[0] >= pol.moveProbs[1] ? 0 : 1;
      const trueCls = s.act[1] > 0.5 ? 2 : s.act[0] > 0.5 ? 0 : 1;
      if (predCls === trueCls) acc++;
    }
    const inv = 1 / samples.length;
    return { latentMse: lMse * inv, shuffleMse: shMse * inv, hazardBce: hBce * inv, bcAcc: acc * inv };
  }

  public snapshotWeights(): BrainWeightSnapshot {
    return {
      weights: this.allStoredLayers.map((l) => new Float32Array(l.w)),
      biases: this.allStoredLayers.map((l) => new Float32Array(l.b)),
      mw: this.allStoredLayers.map((l) => new Float32Array(l.mw)),
      vw: this.allStoredLayers.map((l) => new Float32Array(l.vw)),
      mb: this.allStoredLayers.map((l) => new Float32Array(l.mb)),
      vb: this.allStoredLayers.map((l) => new Float32Array(l.vb)),
      trainSteps: this.metrics.trainSteps,
      dreamEpochs: this.metrics.dreamEpochs,
    };
  }

  public restoreWeights(snap: BrainWeightSnapshot): void {
    for (let i = 0; i < this.allStoredLayers.length; i++) {
      const l = this.allStoredLayers[i];
      l.w.set(snap.weights[i]);
      l.b.set(snap.biases[i]);
      l.mw.set(snap.mw[i]);
      l.vw.set(snap.vw[i]);
      l.mb.set(snap.mb[i]);
      l.vb.set(snap.vb[i]);
    }
    this.metrics.trainSteps = snap.trainSteps;
    this.metrics.dreamEpochs = snap.dreamEpochs;
  }

  /**
   * Dream & Memory Consolidated Training Session (executed at Shrines / Sleep):
   *  - Evaluates strictly on held-out validation split (0% train/Dream leakage!)
   *  - Honors explicit loss weights (jepaPredWeight / sigRegWeight) during consolidation too
   *  - Full rollback restores weights + AdamW moments + step counters cleanly on regression!
   */
  public runDreamConsolidation(
    steps = 45,
    opts?: {
      sigRegWeight?: number;
      jepaPredWeight?: number;
      trainJepa?: boolean;
      trainPolicy?: boolean;
      prioritizeFailures?: boolean;
      disableRollback?: boolean;
    }
  ): {
    improved: boolean;
    rolledBack: boolean;
    beforeVal: { latentMse: number; shuffleMse: number; hazardBce: number; bcAcc: number };
    afterVal: { latentMse: number; shuffleMse: number; hazardBce: number; bcAcc: number };
    postTrainVal: { latentMse: number; shuffleMse: number; hazardBce: number; bcAcc: number };
  } {
    if (this.replay.length < 6) {
      const v = this.evaluateValidationScore(this.heldOutVal.length >= 4 ? this.heldOutVal : this.replay);
      return { improved: false, rolledBack: false, beforeVal: v, afterVal: v, postTrainVal: v };
    }
    const valSlice: ExperienceTransition[] =
      this.heldOutVal.length >= 4
        ? this.heldOutVal.slice(0, 64)
        : this.replay.slice(Math.max(0, this.replay.length - Math.min(24, Math.max(4, Math.floor(this.replay.length * 0.2)))));
    const beforeSnap = this.snapshotWeights();
    const beforeVal = this.evaluateValidationScore(valSlice);

    // Scale dream epochs gently to actual replay diversity so small buffers never overfit!
    const effSteps = Math.min(steps, Math.max(6, Math.floor(this.replay.length * 0.45)));
    for (let i = 0; i < effSteps; i++) {
      const frac = i / Math.max(1, effSteps - 1);
      const dreamLr = 6.5e-4 * (1 - 0.55 * frac);
      this.trainStep({
        batchSize: Math.min(28, this.replay.length),
        lr: dreamLr,
        prioritizeFailures: opts?.prioritizeFailures ?? true,
        mirrorProb: 0.4,
        sigRegWeight: opts?.sigRegWeight,
        jepaPredWeight: opts?.jepaPredWeight,
        trainJepa: opts?.trainJepa,
        trainPolicy: opts?.trainPolicy,
      });
    }
    this.metrics.dreamEpochs++;

    const postTrainVal = this.evaluateValidationScore(valSlice);
    const beforeScore = beforeVal.latentMse + beforeVal.hazardBce * 0.7 - beforeVal.bcAcc * 0.4;
    const afterScore = postTrainVal.latentMse + postTrainVal.hazardBce * 0.7 - postTrainVal.bcAcc * 0.4;
    const regressed = !opts?.disableRollback && afterScore > beforeScore + 0.08;
    if (regressed) {
      this.restoreWeights(beforeSnap);
    }
    return {
      improved: !regressed && afterScore < beforeScore,
      rolledBack: regressed,
      beforeVal,
      postTrainVal,
      afterVal: regressed ? beforeVal : postTrainVal,
    };
  }
}
