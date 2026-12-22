/**
 * Imitation-Initialized Multi-Step JEPA Model Predictive Control (MPC) Planner.
 * Based on "Planning from Imitation: Slow Features and On-Policy Data for JEPA World Models" (arXiv:2612.22322).
 *
 * Supports all 5 required ablation/benchmark groups cleanly:
 *  - 'A_untrained'     : Untrained initial weights
 *  - 'B_bc_only'       : Behavior Cloning Policy pi_omega(z_t) ONLY (zero latent rollout planning)
 *  - 'C_jepa_mpc_only' : JEPA multi-step latent rollout MPC ONLY (zero BC imitation prior)
 *  - 'D_jepa_bc_mpc'   : FULL Imitation-Initialized JEPA + BC + MPC + Intrinsic Curiosity!
 *  - 'E_pretrained'    : Common pretrained baseline only (no player-specific adaptation)
 *
 * Outputs BOTH the chosen DecodedAction AND real imagined branching trajectories in relative world space
 * so rendererV2.ts renders genuine neural predictions (translucent ghosts, branching paths, uncertainty glow,
 * and surprise ripples) directly from model outputs — ZERO fake theatrical AI effects!
 */
import { SeedJepaBrain, LATENT_DIM, type PolicyDistribution } from './jepaModel';
import type { GoalEstimate } from './demonstratedGoals';
import { ACT_DIM, encodeAction, type DecodedAction } from './observation';

export type PlannerMode = 'A_untrained' | 'B_bc_only' | 'C_jepa_mpc_only' | 'D_jepa_bc_mpc' | 'E_pretrained';

export interface ImaginedTrajectory {
  firstAction: DecodedAction;
  points: { dx: number; dy: number; hazard: number; uncertainty: number }[];
  score: number;
  isChosen: boolean;
}

export interface PlanResult {
  action: DecodedAction;
  actionVec: Float32Array;
  predictedNextLatent: Float32Array;
  predictedDx: number;
  predictedDy: number;
  predictedHazard: number;
  uncertainty: number;
  branches: ImaginedTrajectory[]; // top-3 imagined futures for authentic visual rendering!
  planMs: number;
}

// 10 focused structured action macro-primitives explored around the BC imitation anchor!
const CANDIDATE_MACROS: DecodedAction[] = [
  // 0: Run right
  { moveX: 1, jumpHeld: false, jumpPressed: false, dashPressed: false, attackPressed: false, downPogo: false, bashEcho: false },
  // 1: Run right + Jump takeoff (full hold)
  { moveX: 1, jumpHeld: true, jumpPressed: true, dashPressed: false, attackPressed: false, downPogo: false, bashEcho: false },
  // 2: Run right + Air jump hold (extend arc)
  { moveX: 1, jumpHeld: true, jumpPressed: false, dashPressed: false, attackPressed: false, downPogo: false, bashEcho: false },
  // 3: Run right + Dash burst
  { moveX: 1, jumpHeld: false, jumpPressed: false, dashPressed: true, attackPressed: false, downPogo: false, bashEcho: false },
  // 4: Run right + Jump + Dash (long gap clear!)
  { moveX: 1, jumpHeld: true, jumpPressed: true, dashPressed: true, attackPressed: false, downPogo: false, bashEcho: false },
  // 5: Run right + Attack strike / parry
  { moveX: 1, jumpHeld: false, jumpPressed: false, dashPressed: false, attackPressed: true, downPogo: false, bashEcho: false },
  // 6: Hold position / brake + Attack/Parry
  { moveX: 0, jumpHeld: false, jumpPressed: false, dashPressed: false, attackPressed: true, downPogo: false, bashEcho: false },
  // 7: Vertical jump in place (dodge ground wave / reach high ledge)
  { moveX: 0, jumpHeld: true, jumpPressed: true, dashPressed: false, attackPressed: false, downPogo: false, bashEcho: false },
  // 8: Retreat left + Jump (evade incoming rush / hazard)
  { moveX: -1, jumpHeld: true, jumpPressed: true, dashPressed: false, attackPressed: false, downPogo: false, bashEcho: false },
  // 9: Retreat left + Dash (quick dodge back)
  { moveX: -1, jumpHeld: false, jumpPressed: false, dashPressed: true, attackPressed: false, downPogo: false, bashEcho: false },
];

function policyLogProb(pol: PolicyDistribution, a: DecodedAction): number {
  const mIdx = a.moveX < 0 ? 0 : a.moveX > 0 ? 2 : 1;
  let lp = Math.log(pol.moveProbs[mIdx] + 1e-4);
  const bin = (p: number, v: boolean) => Math.log((v ? p : 1 - p) + 1e-4);
  lp += bin(pol.jumpHoldProb, a.jumpHeld) * 0.65;
  lp += bin(pol.jumpEdgeProb, a.jumpPressed) * 0.85;
  lp += bin(pol.dashProb, a.dashPressed) * 0.7;
  lp += bin(pol.attackProb, a.attackPressed) * 0.7;
  lp += bin(pol.downPogoProb, a.downPogo) * 0.45;
  lp += bin(pol.bashEchoProb, a.bashEcho) * 0.4;
  return lp;
}

function greedyPolicyAction(pol: PolicyDistribution): DecodedAction {
  const moveX: -1 | 0 | 1 =
    pol.moveProbs[2] >= pol.moveProbs[1] && pol.moveProbs[2] >= pol.moveProbs[0]
      ? 1
      : pol.moveProbs[0] >= pol.moveProbs[1]
        ? -1
        : 0;
  return {
    moveX,
    jumpHeld: pol.jumpHoldProb > 0.44,
    jumpPressed: pol.jumpEdgeProb > 0.38,
    dashPressed: pol.dashProb > 0.36,
    attackPressed: pol.attackProb > 0.38,
    downPogo: pol.downPogoProb > 0.42,
    bashEcho: pol.bashEchoProb > 0.42,
  };
}

export class SeedMpcPlanner {
  private zBufA = new Float32Array(LATENT_DIM);
  private zBufB = new Float32Array(LATENT_DIM);
  private actBuf = new Float32Array(ACT_DIM);
  private macroVecs: Float32Array[];

  constructor() {
    this.macroVecs = CANDIDATE_MACROS.map((m) => encodeAction(m));
  }

  public plan(
    brain: SeedJepaBrain,
    obs: Float32Array,
    mode: PlannerMode = 'D_jepa_bc_mpc',
    options?: {
      horizon?: number;
      destination?: GoalEstimate | null;
      stalled?: number;
      dropClearance?: number;
      crossing?: import('./jumpPractice').Crossing;
      curiosityWeight?: number; // intrinsic motivation bonus when stuck/exploring
      combatPriority?: number;  // >1 in boss fights
      goalDirX?: number;        // coarse compass sign (-1..1) from observation[10]
    }
  ): PlanResult {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const horizon = options?.horizon ?? 4;
    const curiosityW = options?.curiosityWeight ?? 0.08;
    const combatW = options?.combatPriority ?? 1.0;
    const goalDirX = options?.goalDirX ?? (obs[10] || 1);

    const goal = mode === 'D_jepa_bc_mpc' ? options?.destination : null;
    // The goal is inferred upstream. Keep the original observation for learning.
    if (goal) {
      obs = obs.slice();
      obs[10] = Math.sign(goal.dx);
      obs[11] = Math.max(-1, Math.min(1, goal.dy / 300));
      obs[12] = Math.min(1, Math.hypot(goal.dx, goal.dy) / 800);
    }
    const z0 = brain.encodeSingle(obs, new Float32Array(LATENT_DIM));
    const pol0 = brain.inferPolicy(z0);
    const bcAction = greedyPolicyAction(pol0);

    // Group B: Pure Behavior Cloning (zero multi-step JEPA planning!)
    if (mode === 'B_bc_only') {
      const aVec = encodeAction(bcAction);
      const zNext = brain.predictNextLatent(z0, aVec, new Float32Array(LATENT_DIM));
      const ro = brain.readoutLatent(zNext);
      return {
        action: bcAction,
        actionVec: aVec,
        predictedNextLatent: zNext,
        predictedDx: ro.dx,
        predictedDy: ro.dy,
        predictedHazard: ro.hazardProb,
        uncertainty: ro.uncertainty,
        branches: [
          {
            firstAction: bcAction,
            points: [{ dx: ro.dx, dy: ro.dy, hazard: ro.hazardProb, uncertainty: ro.uncertainty }],
            score: 0,
            isChosen: true,
          },
        ],
        planMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
      };
    }

    // Build candidate pool:
    //  - For D_jepa_bc_mpc / E_pretrained / A_untrained: initialize search WITH the player's BC policy anchor!
    //  - For C_jepa_mpc_only: pure world-model search with zero BC prior weight!
    const useBcPrior = mode !== 'C_jepa_mpc_only';
    const bcPriorWeight = mode === 'D_jepa_bc_mpc' ? 0.55 : mode === 'E_pretrained' ? 0.35 : 0;
    // Symmetrical threat & projectile presence detection (works left, right, AND point-blank; never confuses signed dx with absence!)
    const hasVisibleEnemyOrBoss =
      obs[38] > 0.5 ||
      Math.abs(obs[33]) > 1e-4 ||
      Math.abs(obs[34]) > 1e-4 ||
      Math.abs(obs[35]) > 1e-4 ||
      obs[36] > 0.01 ||
      obs[37] > 0.5;
    const hasVisibleBolt =
      Math.abs(obs[39]) > 1e-4 || Math.abs(obs[40]) > 1e-4 || Math.abs(obs[41]) > 1e-4 || obs[42] > 0.5;
    const hasVisibleThreat = hasVisibleEnemyOrBoss || hasVisibleBolt;
    const threatExposed = obs[37] > 0.5; // strictly observable staggered/recovery visual cue
    const effCombatW = hasVisibleThreat ? combatW * (threatExposed ? 1.45 : 1.0) : 0;

    // Stop a confident imitation of a demonstration's endpoint from suppressing
    // all alternatives. Only apply this on traversal, never to an explicit target.
    const travel = mode === 'D_jepa_bc_mpc' && options?.stalled !== undefined && !goal && goalDirX > 0 && !obs[38];
    const stuck = travel ? Math.min(1, Math.max(0, ((options?.stalled ?? 0) - .2) / .45)) : 0;
    const crossing = mode === 'D_jepa_bc_mpc' ? options?.crossing : undefined;
    // A release fitted to a previous crossing may miss a moving ledge.
    // Reopen aerial recovery actions on descent when no nearby floor can
    // catch the cat within the next control interval.
    const falling = travel && !obs[3] && obs[1] > .12 && obs[5] && obs[16] > .9 &&
      (obs[17] > .9 || obs[17] < -.06) && (obs[18] > .9 || obs[18] < -.06) &&
      ((options?.dropClearance ?? Infinity) < 205 || obs[1] > .43 || obs[18] < -.06 || obs[19] < -.06);
    const candidates: { action: DecodedAction; vec: Float32Array }[] = [];
    if (useBcPrior) {
      candidates.push({ action: bcAction, vec: encodeAction(bcAction) });
    }
    for (let i = 0; i < CANDIDATE_MACROS.length; i++) {
      candidates.push({ action: CANDIDATE_MACROS[i], vec: this.macroVecs[i] });
    }

    // The original pool lacks a walking action to the left.
    if (goal) {
      const left = { ...CANDIDATE_MACROS[0], moveX: -1 as const };
      candidates.push({ action: left, vec: encodeAction(left) });
      const stop = { ...left, moveX: 0 as const };
      candidates.push({ action: stop, vec: encodeAction(stop) });
    }

    const scored: {
      candIdx: number;
      action: DecodedAction;
      vec: Float32Array;
      firstZNext: Float32Array;
      firstRo: ReturnType<SeedJepaBrain['readoutLatent']>;
      points: { dx: number; dy: number; hazard: number; uncertainty: number }[];
      score: number;
    }[] = [];

    const discount = 0.88;
    // A demonstrated arc gives an intermediate height prior, not a button sequence.
    // It lets a goal on the far side of a gap be approached via a higher state.
    const distance = (x: number, y: number) => {
      if (!goal) return 0;
      const u = Math.abs(goal.startDx) >= 72 ? Math.max(0, Math.min(1, 1 - x / goal.startDx)) : 1;
      const arc = Math.min(140, goal.clearance) * 4 * u * (1-u);
      return Math.hypot(x, y - arc);
    };
    for (let c = 0; c < candidates.length; c++) {
      const cand = candidates[c];
      let curZ = z0;
      let firstZNext: Float32Array | null = null;
      let firstRo: ReturnType<SeedJepaBrain['readoutLatent']> | null = null;
      const points: { dx: number; dy: number; hazard: number; uncertainty: number }[] = [];
      let totalScore = 0;
      let cumDx = 0;
      let cumDy = 0;
      let disc = 1.0;

      // Imitation Prior Anchor (Planning from Imitation — anchors search to player's learned style!)
      if (bcPriorWeight > 0) {
        const prior = policyLogProb(pol0, cand.action);
        totalScore += bcPriorWeight * (travel ? Math.max(-5, prior) * (1 - stuck) : prior);
      }

      for (let h = 0; h < horizon; h++) {
        // Step 0 uses candidate action; h===2 re-queries BC policy for reactive correction, other steps coast smoothly!
        let stepActVec: Float32Array;
        if (h === 0) {
          stepActVec = cand.vec;
        } else if (useBcPrior && h === 2) {
          const polH = brain.inferPolicy(curZ);
          const aH = greedyPolicyAction(polH);
          stepActVec = encodeAction(aH, this.actBuf);
        } else {
          // Coast in same horizontal direction with held jump on step 1
          this.actBuf.set(cand.vec);
          this.actBuf[3] = 0; // release jump edge after takeoff
          this.actBuf[4] = 0; // dash is one-shot
          stepActVec = this.actBuf;
        }

        const nextZ = h % 2 === 0 ? this.zBufA : this.zBufB;
        brain.predictNextLatent(curZ, stepActVec, nextZ);
        const ro = brain.readoutLatent(nextZ);
        if (h === 0) {
          firstZNext = new Float32Array(nextZ);
          firstRo = ro;
        }
        const before = goal ? distance(goal.dx - cumDx, goal.dy - cumDy) : 0;
        cumDx += ro.dx;
        cumDy += ro.dy;
        points.push({ dx: cumDx, dy: cumDy, hazard: ro.hazardProb, uncertainty: ro.uncertainty });

        // Slow-feature goal progress + directional displacement + risk-averse safety + combat value + intrinsic curiosity!
        // Note: NEVER reward groundProb indiscriminately — jumping cleanly over pits/waves must never be penalized!
        const dirProgress = (ro.dx / 55) * (goalDirX >= 0 ? 1 : -1);
        // Value the *predicted endpoint* of a JEPA rollout. No bonus for pressing
        // a demonstrated button. Near the target, overshooting now costs progress.
        const progress = goal
          ? (before - distance(goal.dx - cumDx, goal.dy - cumDy)) / 32 * 2.5 * goal.agreement
          : ro.progress * 2.25 + dirProgress * 0.85;
        const stepValue =
          progress +
          ro.hitProb * (1.85 * effCombatW) -
          ro.hazardProb * 7.4 +
          ro.uncertainty * curiosityW;

        totalScore += disc * stepValue;
        disc *= discount;
        curZ = nextZ;
      }

      // Slight action economy cost on unprovoked dash/attack spam when no threat is nearby so movement looks fluid & purposeful
      if (!hasVisibleThreat) {
        if (cand.action.attackPressed) totalScore -= 0.45;
        if (cand.action.dashPressed && obs[17] < 0.5 && obs[13] < 0.5) totalScore -= 0.08;
      }

      if (falling) {
        if (!cand.action.jumpPressed) totalScore -= 12;
        if (cand.action.moveX <= 0 || cand.action.dashPressed) totalScore -= 6;
      } else if (crossing) {
        const a = cand.action;
        // A late takeoff is harder to correct than a short hold. Keep the
        // model's own risk estimates and combat scores in the comparison.
        const penalty = 8 * Number(a.moveX !== 1) + 11 * Number(a.jumpPressed !== crossing.launch)
          + 7 * Number(a.jumpHeld !== crossing.hold) + 6 * Number(a.dashPressed);
        totalScore -= penalty * crossing.confidence;
      }
      if (travel) {
        const a = cand.action;
        // A planted cat with neither momentum nor thrust cannot advance.
        if (obs[3] && Math.abs(obs[0]) < .02 && !a.moveX && !a.dashPressed) {
          totalScore = Math.min(0, totalScore);
        }
        if (a.moveX <= 0) totalScore -= stuck * 12;
        if (obs[3] && !a.jumpPressed && (obs[17] > .9 || obs[24])) totalScore -= stuck * 9;
      }
      scored.push({
        candIdx: c,
        action: cand.action,
        vec: cand.vec,
        firstZNext: firstZNext!,
        firstRo: firstRo!,
        points,
        score: totalScore,
      });
    }

    scored.sort((a, b) => b.score - a.score);
    const best = scored[0];
    const topBranches: ImaginedTrajectory[] = scored.slice(0, 3).map((s, idx) => ({
      firstAction: s.action,
      points: s.points,
      score: s.score,
      isChosen: idx === 0,
    }));

    return {
      action: best.action,
      actionVec: new Float32Array(best.vec),
      predictedNextLatent: best.firstZNext,
      predictedDx: best.firstRo.dx,
      predictedDy: best.firstRo.dy,
      predictedHazard: best.firstRo.hazardProb,
      uncertainty: best.firstRo.uncertainty,
      branches: topBranches,
      planMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
    };
  }
}
