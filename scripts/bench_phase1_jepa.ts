/**
 * Phase 1 Core Technical Proof & 5-Group 100-Unseen-Seed JEPA Benchmark
 *
 * Benchmarks all 5 required comparison groups honestly against 100 UNSEEN procedural
 * trial stages (seeds 50001..50100) + 20 UNSEEN "THE UNKNOWN" boss duels (seeds 60001..60020):
 *  - A_untrained    : Initial random weights
 *  - B_bc_only      : Behavior Cloning ONLY (zero JEPA world model, zero MPC)
 *  - C_jepa_mpc_only: JEPA World Model + MPC ONLY (zero BC imitation prior)
 *  - D_jepa_bc_mpc  : Full JEPA + SIGReg + BC + Imitation-Initialized MPC (Frozen & Online-Adapted!)
 *  - E_pretrained   : Generic basic locomotion pretraining ONLY (zero player style / combat / trial data)
 *
 * Also validates:
 *  - Anti-collapse (latentStd, latentPredMse vs shuffleMse)
 *  - Two distinct player behavioral styles diverging on identical unseen levels
 *  - `.brain` binary export -> import bit-exact parity & checksum verification
 *  - Inference/MPC latency (ms) & training latency (ms) & heap memory
 *  - Generates clean generic locomotion base weights: public/assets/ai/seed_pretrained_base.brain
 */
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';

import {
  createKinematicBody,
  stepBodyFixed,
  FIXED_DT,
  TUNING_V2,
  type SolidRect,
} from '../src/engine/physics';
import type { EnemyBoltV2 } from '../src/engine/enemiesV2';
import { SeededRng } from '../src/ai/tensorOps';
import {
  extractObservation,
  encodeAction,
  type DecodedAction,
  type ObservableMovingPlat,
  type ObservableThreat,
  type ObservableBolt,
} from '../src/ai/observation';
import { SeedJepaBrain, LATENT_DIM, type ExperienceTransition } from '../src/ai/jepaModel';
import { SeedMpcPlanner, type PlannerMode } from '../src/ai/mpcPlanner';
import {
  exportBrainBinary,
  importBrainBinary,
  computeFloatChecksumHex,
  packBrainWeights,
  type GraduationTrialRecord,
} from '../src/ai/brainFile';
import { buildVerifiedProceduralTrial, type ProceduralTrialStage } from '../src/ai/proceduralTrial';
import {
  generateUnknownBossSpec,
  spawnUnknownBoss,
  updateUnknownBoss,
} from '../src/ai/unknownBoss';

const SUBSTEPS_PER_AI_STEP = 12; // 120Hz / 12 = 10Hz real-time observation & control!
const STEP_DT = SUBSTEPS_PER_AI_STEP * FIXED_DT; // 0.1s

interface SimEnvState {
  stage: ProceduralTrialStage;
  solids: SolidRect[];
  basePlatPos: { x: number; y: number }[];
  movingPlats: ObservableMovingPlat[];
  t: number;
}

function buildSimEnv(stage: ProceduralTrialStage): SimEnvState {
  const solids: SolidRect[] = [];
  const basePlatPos: { x: number; y: number }[] = [];
  for (const p of stage.platforms) {
    if (p.kind === 'hazard_bramble') continue;
    solids.push({
      x: p.x,
      y: p.y,
      w: p.w,
      h: p.h,
      oneway: p.kind === 'oneway' || p.kind === 'moving',
    });
    basePlatPos.push({ x: p.x, y: p.y });
  }
  return { stage, solids, basePlatPos, movingPlats: [], t: 0 };
}

function updateMovingPlatforms(env: SimEnvState, dt: number): void {
  env.t += dt;
  env.movingPlats.length = 0;
  let sIdx = 0;
  for (let i = 0; i < env.stage.platforms.length; i++) {
    const p = env.stage.platforms[i];
    if (p.kind === 'hazard_bramble') continue;
    if (p.kind === 'moving') {
      const spd = p.moveSpeed ?? 1.5;
      const mx = p.moveX ?? 0;
      const my = p.moveY ?? 0;
      const nx = env.basePlatPos[sIdx].x + Math.sin(env.t * spd) * mx;
      const ny = env.basePlatPos[sIdx].y + Math.cos(env.t * spd) * my;
      const vx = Math.cos(env.t * spd) * mx * spd;
      const vy = -Math.sin(env.t * spd) * my * spd;
      env.solids[sIdx].x = nx;
      env.solids[sIdx].y = ny;
      env.movingPlats.push({ x: nx, y: ny, w: p.w, vx, vy });
    }
    sIdx++;
  }
}

function checkHazardTouch(px: number, py: number, hazards: { x: number; y: number; w: number; h: number }[]): boolean {
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    if (px + 11 > h.x && px - 11 < h.x + h.w && py > h.y && py - 34 < h.y + h.h) {
      return true;
    }
  }
  return false;
}

/** Simulated Human Player Styles (strictly uses ONLY local observable geometry, NOT verifier paths!) */
type PlayerStyleKind = 'generic_basic' | 'balanced_explorer' | 'high_jumper' | 'dash_acrobat';

function simulatedHumanAction(
  body: ReturnType<typeof createKinematicBody>,
  env: SimEnvState,
  style: PlayerStyleKind,
  rng: SeededRng,
  mistakeRate: number,
  threat?: ObservableThreat | null,
  bolt?: ObservableBolt | null
): DecodedAction {
  // Natural occasional human slip/hesitation so the replay buffer contains authentic failure experiences!
  if (rng.next() < mistakeRate) {
    return {
      moveX: rng.next() < 0.78 ? 1 : 0,
      jumpHeld: false,
      jumpPressed: false,
      dashPressed: false,
      attackPressed: false,
      downPogo: false,
      bashEcho: false,
    };
  }

  // Combat response if facing a visible threat/boss or incoming bolt
  if (threat || bolt) {
    if (bolt) {
      const dist = Math.hypot(bolt.x - body.x, bolt.y - (body.y - 20));
      const approaching = (bolt.x - body.x) * bolt.vx < 0;
      if (approaching && dist < 135) {
        if (bolt.parryable && dist < 88) {
          return {
            moveX: bolt.x > body.x ? 1 : -1,
            jumpHeld: false,
            jumpPressed: false,
            dashPressed: false,
            attackPressed: true,
            downPogo: false,
            bashEcho: false,
          };
        }
        // Jump cleanly over low wave/bolt or dash away
        const isLow = bolt.y > body.y - 45;
        return {
          moveX: bolt.x > body.x ? -1 : 1,
          jumpHeld: isLow,
          jumpPressed: isLow && (body.onGround || body.airJumpsLeft > 0),
          dashPressed: !isLow && body.dashReady && body.dashCd <= 0,
          attackPressed: false,
          downPogo: false,
          bashEcho: false,
        };
      }
    }
    if (threat) {
      const dx = threat.x - body.x;
      const absDx = Math.abs(dx);
      const dirToThreat: -1 | 1 = dx >= 0 ? 1 : -1;
      if (threat.telegraphFrac > 0.25) {
        // Boss telegraphing -> jump & pull back or dash over!
        return {
          moveX: absDx < 180 ? (dirToThreat > 0 ? -1 : 1) : dirToThreat,
          jumpHeld: true,
          jumpPressed: body.onGround || body.airJumpsLeft > 0,
          dashPressed: absDx < 140 && body.dashReady && body.dashCd <= 0,
          attackPressed: false,
          downPogo: false,
          bashEcho: false,
        };
      }
      if (threat.exposed || absDx < 105) {
        // Exposed recovery -> move in and punish!
        return {
          moveX: absDx > 78 ? dirToThreat : 0,
          jumpHeld: false,
          jumpPressed: false,
          dashPressed: style === 'dash_acrobat' && absDx > 160 && body.dashReady && body.dashCd <= 0,
          attackPressed: absDx < 105,
          downPogo: false,
          bashEcho: false,
        };
      }
      // Approach thoughtfully
      return {
        moveX: absDx > 150 ? dirToThreat : 0,
        jumpHeld: false,
        jumpPressed: false,
        dashPressed: false,
        attackPressed: absDx < 115,
        downPogo: false,
        bashEcho: false,
      };
    }
  }

  // Purely local terrain probes (strictly visible ahead)
  const lookAhead = style === 'high_jumper' ? 62 : style === 'dash_acrobat' ? 28 : 42;
  let floorAhead = false;
  let stepUpAhead = false;
  let ceilingWall = false;
  for (const s of env.solids) {
    if (body.x + lookAhead >= s.x && body.x + lookAhead <= s.x + s.w) {
      if (s.y >= body.y - 118 && s.y <= body.y + 44) {
        floorAhead = true;
        if (s.y < body.y - 16) stepUpAhead = true;
      }
    }
    if (!s.oneway && body.x + 28 >= s.x && body.x + 28 <= s.x + s.w && body.y - 20 > s.y && body.y - 20 < s.y + s.h) {
      ceilingWall = true;
    }
  }

  let hazardAhead = false;
  for (const h of env.stage.hazards) {
    const lead = style === 'high_jumper' ? 68 : 44;
    if (body.x + lead >= h.x && body.x - 10 <= h.x + h.w && Math.abs(body.y - h.y) < 48) {
      hazardAhead = true;
    }
  }

  let jumpPressed = false;
  let jumpHeld = false;
  let dashPressed = false;

  if (body.onGround) {
    if (!floorAhead || stepUpAhead || hazardAhead || ceilingWall) {
      jumpPressed = true;
      jumpHeld = true;
    } else if (style === 'high_jumper' && rng.next() < 0.08) {
      jumpPressed = true;
      jumpHeld = true;
    } else if (style === 'dash_acrobat' && rng.next() < 0.14 && body.dashReady && body.dashCd <= 0) {
      dashPressed = true;
    }
  } else {
    jumpHeld = body.vy < -35 || !floorAhead || hazardAhead;
    if (!floorAhead && body.vy > 85 && body.airJumpsLeft > 0) {
      jumpPressed = true;
      jumpHeld = true;
    }
    if (
      body.dashReady &&
      body.dashCd <= 0 &&
      ((!floorAhead && body.vy > (style === 'dash_acrobat' ? -20 : 45)) ||
        (style === 'dash_acrobat' && body.vy > -10 && rng.next() < 0.35))
    ) {
      dashPressed = true;
    }
  }

  return {
    moveX: 1,
    jumpHeld,
    jumpPressed,
    dashPressed,
    attackPressed: false,
    downPogo: false,
    bashEcho: false,
  };
}

/** Collect real physics transitions from simulated player traversal on training stages */
function collectTraversalDemos(
  brain: SeedJepaBrain,
  seeds: number[],
  style: PlayerStyleKind,
  rng: SeededRng,
  mistakeRate = 0.075,
  maxStepsPerSeed = 140
): number {
  let collected = 0;
  for (const seed of seeds) {
    const diff = style === 'generic_basic' ? 'assisted' : seed % 3 === 0 ? 'master' : 'standard';
    const stage = buildVerifiedProceduralTrial(seed, diff);
    const env = buildSimEnv(stage);
    const body = createKinematicBody(stage.spawnX, stage.spawnY);
    let prevActVec = new Float32Array(8);

    // Local patrol enemies on training stages (skipped in generic_basic pretraining!)
    const enemies =
      style === 'generic_basic'
        ? []
        : stage.enemySpawns.map((e) => ({
            x: e.x,
            y: e.y,
            originX: e.x,
            patrol: e.patrol,
            dir: 1 as 1 | -1,
            hp: 40,
            dead: false,
          }));

    for (let step = 0; step < maxStepsPerSeed; step++) {
      const nearestEnemy = enemies.find((e) => !e.dead && Math.abs(e.x - body.x) < 280);
      const threats: ObservableThreat[] = nearestEnemy
        ? [
            {
              x: nearestEnemy.x,
              y: nearestEnemy.y,
              vx: nearestEnemy.dir * 85,
              vy: 0,
              telegraphFrac: Math.abs(nearestEnemy.x - body.x) < 120 ? 0.6 : 0,
              exposed: false,
              isBoss: false,
              facing: nearestEnemy.dir,
            },
          ]
        : [];

      const goalDist = Math.max(1, stage.goalX - body.x);
      const obs = extractObservation({
        body,
        solids: env.solids,
        hazards: style === 'generic_basic' ? [] : stage.hazards,
        movingPlats: env.movingPlats,
        threats,
        bolts: [],
        goalDirX: stage.goalX >= body.x ? 1 : -1,
        goalDirY: Math.max(-1, Math.min(1, (stage.goalY - body.y) / 300)),
        goalDistNorm: Math.min(1, goalDist / stage.width),
        roomWidth: stage.width,
        roomHeight: stage.height,
        waterY: null,
        hpFrac: 1.0,
        attackCd: 0,
        canDoubleJump: true,
        canDash: true,
        canWallJump: true,
        prevAction: prevActVec,
      });

      const act = simulatedHumanAction(body, env, style, rng, mistakeRate, threats[0] ?? null, null);
      const actVec = encodeAction(act);
      const startX = body.x;
      const startY = body.y;
      let hitHazard = false;
      let hitEnemy = false;

      for (let sub = 0; sub < SUBSTEPS_PER_AI_STEP; sub++) {
        updateMovingPlatforms(env, FIXED_DT);
        for (const en of enemies) {
          if (en.dead) continue;
          en.x += en.dir * 85 * FIXED_DT;
          if (Math.abs(en.x - en.originX) > en.patrol) en.dir = en.dir === 1 ? -1 : 1;
        }
        stepBodyFixed(
          body,
          {
            moveX: act.moveX,
            moveY: 0,
            jumpHeld: act.jumpHeld,
            jumpPressed: sub === 0 && act.jumpPressed,
            jumpReleased: false,
            dashPressed: sub === 0 && act.dashPressed,
            canDoubleJump: true,
            canWallJump: true,
            canDash: true,
            canGlide: true,
            canResidualWall: false,
            phaseShiftActive: false,
            updraftForce: 0,
          },
          env.solids,
          TUNING_V2,
          FIXED_DT
        );
        if (style !== 'generic_basic' && checkHazardTouch(body.x, body.y, stage.hazards)) {
          hitHazard = true;
        }
        if (sub === 0 && act.attackPressed && nearestEnemy && !nearestEnemy.dead && Math.hypot(nearestEnemy.x - body.x, nearestEnemy.y - (body.y - 20)) < 115) {
          nearestEnemy.hp -= 45;
          if (nearestEnemy.hp <= 0) nearestEnemy.dead = true;
          hitEnemy = true;
        }
        if (nearestEnemy && !nearestEnemy.dead && Math.hypot(nearestEnemy.x - body.x, nearestEnemy.y - (body.y - 20)) < 26) {
          hitHazard = true;
        }
        if (body.y > stage.height - 20) {
          hitHazard = true;
          break;
        }
      }

      const fell = body.y > stage.height - 20;
      const dx = body.x - startX;
      const dy = body.y - startY;
      const nextObs = extractObservation({
        body,
        solids: env.solids,
        hazards: style === 'generic_basic' ? [] : stage.hazards,
        movingPlats: env.movingPlats,
        threats,
        bolts: [],
        goalDirX: stage.goalX >= body.x ? 1 : -1,
        goalDirY: Math.max(-1, Math.min(1, (stage.goalY - body.y) / 300)),
        goalDistNorm: Math.min(1, Math.max(0, stage.goalX - body.x) / stage.width),
        roomWidth: stage.width,
        roomHeight: stage.height,
        waterY: null,
        hpFrac: hitHazard ? 0.6 : 1.0,
        attackCd: 0,
        canDoubleJump: true,
        canDash: true,
        canWallJump: true,
        prevAction: actVec,
      });

      const progress = fell ? -1.0 : Math.max(-1, Math.min(1, dx / 44 - (hitHazard ? 0.7 : 0)));
      const tr: ExperienceTransition = {
        obs,
        act: actVec,
        nextObs,
        progress,
        hazard: hitHazard || fell ? 1 : 0,
        hit: hitEnemy ? 1 : 0,
        dx: Math.max(-1.5, Math.min(1.5, dx / 120)),
        dy: Math.max(-1.5, Math.min(1.5, dy / 120)),
        onGroundNext: body.onGround ? 1 : 0,
        priority: fell || hitHazard ? 3.5 : act.jumpPressed || act.dashPressed ? 1.8 : 1.0,
        isFailure: fell || hitHazard,
        canMirror: true,
        fromPlayer: style !== 'generic_basic',
      };
      brain.addTransition(tr);
      if (fell || hitHazard) {
        brain.markRecentFailureCredit(5, 0.72);
      }
      collected++;
      prevActVec = actVec;

      if (fell || body.x >= stage.goalX) break;
    }
  }
  return collected;
}

/** Collect real combat transitions against training-only procedural bosses (ZERO overlap with 60001..60020!) */
function collectBossCombatDemos(
  brain: SeedJepaBrain,
  bossSeeds: number[],
  style: PlayerStyleKind,
  rng: SeededRng
): number {
  let collected = 0;
  for (const seed of bossSeeds) {
    const spec = generateUnknownBossSpec(seed, 'standard');
    const arenaW = 1040;
    const floorY = 720;
    const solids: SolidRect[] = [
      { x: 0, y: floorY, w: arenaW, h: 180 },
      { x: 160, y: floorY - 145, w: 220, h: 24, oneway: true },
      { x: arenaW - 380, y: floorY - 145, w: 220, h: 24, oneway: true },
      { x: 0, y: 0, w: 40, h: 900 },
      { x: arenaW - 40, y: 0, w: 40, h: 900 },
    ];
    const boss = spawnUnknownBoss(spec, arenaW * 0.5, floorY);
    const body = createKinematicBody(220, floorY - 2);
    const bolts: EnemyBoltV2[] = [];
    let prevActVec = new Float32Array(8);
    let hp = 100;
    let invuln = 0;
    let attackCd = 0;

    for (let step = 0; step < 220; step++) {
      const threat: ObservableThreat = {
        x: boss.x,
        y: boss.y,
        vx: boss.vx,
        vy: boss.vy,
        telegraphFrac: boss.state === 'telegraph' ? 1 - boss.stateT / Math.max(0.1, boss.stateDur) : boss.state === 'attack' ? 1 : 0,
        exposed: boss.state === 'recover' || boss.state === 'broken',
        isBoss: true,
        facing: boss.facing,
      };
      const obsBolts: ObservableBolt[] = bolts.map((b) => ({
        x: b.x,
        y: b.y,
        vx: b.vx,
        vy: b.vy,
        parryable: !!b.parryable,
      }));
      const obs = extractObservation({
        body,
        solids,
        hazards: [],
        threats: [threat],
        bolts: obsBolts,
        goalDirX: boss.x >= body.x ? 1 : -1,
        goalDirY: Math.max(-1, Math.min(1, (boss.y - body.y) / 300)),
        goalDistNorm: Math.min(1, Math.abs(boss.x - body.x) / arenaW),
        roomWidth: arenaW,
        roomHeight: 900,
        waterY: null,
        hpFrac: hp / 100,
        attackCd,
        canDoubleJump: true,
        canDash: true,
        canWallJump: true,
        prevAction: prevActVec,
      });

      const nearestBolt = obsBolts.sort((a, b) => Math.hypot(a.x - body.x, a.y - body.y) - Math.hypot(b.x - body.x, b.y - body.y))[0] ?? null;
      const act = simulatedHumanAction(body, { stage: null as any, solids, basePlatPos: [], movingPlats: [], t: 0 }, style, rng, 0.08, threat, nearestBolt);
      const actVec = encodeAction(act);

      const startX = body.x;
      const startY = body.y;
      let tookDamage = false;
      let landedHit = false;

      for (let sub = 0; sub < SUBSTEPS_PER_AI_STEP; sub++) {
        if (invuln > 0) invuln = Math.max(0, invuln - FIXED_DT);
        if (attackCd > 0) attackCd = Math.max(0, attackCd - FIXED_DT);
        stepBodyFixed(
          body,
          {
            moveX: act.moveX,
            moveY: 0,
            jumpHeld: act.jumpHeld,
            jumpPressed: sub === 0 && act.jumpPressed,
            jumpReleased: false,
            dashPressed: sub === 0 && act.dashPressed,
            canDoubleJump: true,
            canWallJump: true,
            canDash: true,
            canGlide: true,
            canResidualWall: false,
            phaseShiftActive: false,
            updraftForce: 0,
          },
          solids,
          TUNING_V2,
          FIXED_DT
        );
        updateUnknownBoss(boss, bolts, body.x, body.y, 50, arenaW - 50, floorY, FIXED_DT);

        // Player strike / parry check (realistic 0.30s attack cooldown matching gameV2.ts!)
        if (sub === 0 && act.attackPressed && attackCd <= 0) {
          attackCd = 0.3;
          // Parry golden bolt
          for (const b of bolts) {
            if (!b.reflected && b.parryable && Math.hypot(b.x - body.x, b.y - (body.y - 22)) < 95) {
              b.reflected = true;
              const ang = Math.atan2(boss.y - b.y, boss.x - b.x);
              b.vx = Math.cos(ang) * 620;
              b.vy = Math.sin(ang) * 620;
              landedHit = true;
            }
          }
          // Melee hit (armored 12 vs exposed recovery 38 — rewards real punish windows!)
          if (Math.hypot(boss.x - body.x, boss.y - (body.y - 22)) < 105) {
            const dmg = boss.state === 'recover' || boss.state === 'broken' ? 38 : 12;
            boss.hp -= dmg;
            landedHit = true;
            if (boss.hp <= 0) boss.dead = true;
          }
        }

        // Update bolts & check collisions
        for (let bi = bolts.length - 1; bi >= 0; bi--) {
          const bl = bolts[bi];
          bl.life -= FIXED_DT;
          if (bl.pillarDelayT !== undefined) {
            bl.pillarDelayT -= FIXED_DT;
            if (bl.pillarDelayT <= 0 && bl.pillarActiveT !== undefined) {
              bl.pillarActiveT -= FIXED_DT;
              if (bl.pillarActiveT > 0 && invuln <= 0 && Math.abs(body.x - bl.x) < (bl.pillarWidth ?? 48) * 0.5 + 10) {
                hp -= bl.damage;
                invuln = 0.7;
                tookDamage = true;
              }
            }
          } else {
            bl.x += bl.vx * FIXED_DT;
            bl.y += bl.vy * FIXED_DT;
            if (bl.reflected) {
              if (Math.hypot(bl.x - boss.x, bl.y - boss.y) < boss.spec.radius + 18) {
                boss.hp -= 56;
                landedHit = true;
                bl.life = 0;
                if (boss.hp <= 0) boss.dead = true;
              }
            } else if (invuln <= 0 && Math.hypot(bl.x - body.x, bl.y - (body.y - 20)) < bl.radius + 13) {
              hp -= bl.damage;
              invuln = 0.7;
              tookDamage = true;
              bl.life = 0;
            }
          }
          if (bl.life <= 0) bolts.splice(bi, 1);
        }

        // Boss body contact damage during active states / close collision
        if (invuln <= 0 && boss.state !== 'broken') {
          const contactR = boss.state === 'attack' ? boss.spec.radius + 14 : boss.spec.radius * 0.72;
          if (Math.hypot(boss.x - body.x, boss.y - (body.y - 22)) < contactR) {
            hp -= boss.state === 'attack' ? 18 : 12;
            invuln = 0.72;
            tookDamage = true;
          }
        }
        if (hp <= 0 || boss.dead) break;
      }

      const nextObs = extractObservation({
        body,
        solids,
        hazards: [],
        threats: [
          {
            x: boss.x,
            y: boss.y,
            vx: boss.vx,
            vy: boss.vy,
            telegraphFrac: boss.state === 'telegraph' ? 1 - boss.stateT / Math.max(0.1, boss.stateDur) : boss.state === 'attack' ? 1 : 0,
            exposed: boss.state === 'recover' || boss.state === 'broken',
            isBoss: true,
            facing: boss.facing,
          },
        ],
        bolts: bolts.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, parryable: !!b.parryable })),
        goalDirX: boss.x >= body.x ? 1 : -1,
        goalDirY: Math.max(-1, Math.min(1, (boss.y - body.y) / 300)),
        goalDistNorm: Math.min(1, Math.abs(boss.x - body.x) / arenaW),
        roomWidth: arenaW,
        roomHeight: 900,
        waterY: null,
        hpFrac: Math.max(0, hp) / 100,
        attackCd: 0,
        canDoubleJump: true,
        canDash: true,
        canWallJump: true,
        prevAction: actVec,
      });

      const progress = landedHit ? 0.9 : tookDamage ? -0.9 : 0.12;
      brain.addTransition({
        obs,
        act: actVec,
        nextObs,
        progress,
        hazard: tookDamage ? 1 : 0,
        hit: landedHit ? 1 : 0,
        dx: Math.max(-1.5, Math.min(1.5, (body.x - startX) / 120)),
        dy: Math.max(-1.5, Math.min(1.5, (body.y - startY) / 120)),
        onGroundNext: body.onGround ? 1 : 0,
        priority: tookDamage ? 4.0 : landedHit ? 2.5 : 1.0,
        isFailure: tookDamage,
        canMirror: true,
        fromPlayer: true,
      });
      if (tookDamage) {
        brain.markRecentFailureCredit(4, 0.7);
      }
      collected++;
      prevActVec = actVec;
      if (hp <= 0 || boss.dead) break;
    }
  }
  return collected;
}

interface GroupEvalReport {
  groupName: string;
  mode: PlannerMode;
  onlineAdapt: boolean;
  seedsTested: number;
  stageClearRate: number;
  jumpSuccessRate: number;
  landingSuccessRate: number;
  hazardAvoidanceRate: number;
  avgClearTimeSec: number;
  bossDuelsTested: number;
  bossAttackAvoidRate: number;
  bossDefeatRate: number;
  latentPredMse: number;
  shuffleMse: number;
  latentStd: number;
  meanPlanMs: number;
  p95PlanMs: number;
  jumpActionRate: number;
  dashActionRate: number;
}

function evaluateGroup(
  groupName: string,
  baseBrain: SeedJepaBrain,
  mode: PlannerMode,
  unseenSeeds: number[],
  bossSeeds: number[],
  onlineAdapt: boolean,
  horizonOverride = 4
): GroupEvalReport {
  const planner = new SeedMpcPlanner();
  const planTimes: number[] = [];

  let stagesCleared = 0;
  let clearTimeSum = 0;
  let totalJumps = 0;
  let safeJumps = 0;
  let totalAirEpisodes = 0;
  let safeLandings = 0;
  let hazardsEncountered = 0;
  let hazardsAvoided = 0;
  let totalSteps = 0;
  let jumpSteps = 0;
  let dashSteps = 0;
  let latentErrSum = 0;
  let latentErrCnt = 0;
  let shuffleErrSum = 0;
  let shuffleErrCnt = 0;
  const targetLatentHistory: Float32Array[] = [];

  const evalBrain = onlineAdapt ? baseBrain : baseBrain;
  const origSnap = onlineAdapt ? evalBrain.snapshotWeights() : null;

  for (const seed of unseenSeeds) {
    if (onlineAdapt && origSnap) {
      evalBrain.restoreWeights(origSnap);
      evalBrain.recentWorkingMem.length = 0;
    }
    const stage = buildVerifiedProceduralTrial(seed, 'standard');
    const env = buildSimEnv(stage);
    const body = createKinematicBody(stage.spawnX, stage.spawnY);
    let prevActVec = new Float32Array(8);
    let wasInAir = false;
    let jumpInProgress = false;
    let passedHazards = new Set<number>();
    let hitHazards = new Set<number>();
    let cleared = false;
    let elapsedSec = 0;
    let stuckSteps = 0;
    let maxReachedX = body.x;
    let adaptCooldown = 0;

    for (let step = 0; step < 190; step++) {
      if (adaptCooldown > 0) adaptCooldown--;
      elapsedSec += STEP_DT;
      const obs = extractObservation({
        body,
        solids: env.solids,
        hazards: stage.hazards,
        movingPlats: env.movingPlats,
        threats: [],
        bolts: [],
        goalDirX: stage.goalX >= body.x ? 1 : -1,
        goalDirY: Math.max(-1, Math.min(1, (stage.goalY - body.y) / 300)),
        goalDistNorm: Math.min(1, Math.max(0, stage.goalX - body.x) / stage.width),
        roomWidth: stage.width,
        roomHeight: stage.height,
        waterY: null,
        hpFrac: 1.0,
        attackCd: 0,
        canDoubleJump: true,
        canDash: true,
        canWallJump: true,
        prevAction: prevActVec,
      });

      const plan = planner.plan(evalBrain, obs, mode, {
        horizon: horizonOverride,
        curiosityWeight: stuckSteps > 12 ? 0.35 : 0.06,
        goalDirX: 1,
      });
      planTimes.push(plan.planMs);
      const act = plan.action;
      totalSteps++;
      if (act.jumpPressed) {
        jumpSteps++;
        if (body.onGround) {
          totalJumps++;
          jumpInProgress = true;
        }
      }
      if (act.dashPressed) dashSteps++;

      const startX = body.x;
      const startY = body.y;
      let stepHazard = false;

      for (let sub = 0; sub < SUBSTEPS_PER_AI_STEP; sub++) {
        updateMovingPlatforms(env, FIXED_DT);
        stepBodyFixed(
          body,
          {
            moveX: act.moveX,
            moveY: 0,
            jumpHeld: act.jumpHeld,
            jumpPressed: sub === 0 && act.jumpPressed,
            jumpReleased: false,
            dashPressed: sub === 0 && act.dashPressed,
            canDoubleJump: true,
            canWallJump: true,
            canDash: true,
            canGlide: true,
            canResidualWall: false,
            phaseShiftActive: false,
            updraftForce: 0,
          },
          env.solids,
          TUNING_V2,
          FIXED_DT
        );
        for (let hi = 0; hi < stage.hazards.length; hi++) {
          const h = stage.hazards[hi];
          if (body.x > h.x + h.w + 8) passedHazards.add(hi);
          if (body.x + 11 > h.x && body.x - 11 < h.x + h.w && body.y > h.y && body.y - 34 < h.y + h.h) {
            hitHazards.add(hi);
            stepHazard = true;
          }
        }
        if (body.y > stage.height - 20) {
          stepHazard = true;
          break;
        }
      }

      const fell = body.y > stage.height - 20;
      if (!wasInAir && !body.onGround) {
        wasInAir = true;
        totalAirEpisodes++;
      } else if (wasInAir && body.onGround) {
        wasInAir = false;
        safeLandings++;
        if (jumpInProgress) {
          safeJumps++;
          jumpInProgress = false;
        }
      } else if (fell) {
        wasInAir = false;
        jumpInProgress = false;
      }

      if (body.x > maxReachedX + 20) {
        maxReachedX = body.x;
        stuckSteps = 0;
      } else {
        stuckSteps++;
      }

      const nextObs = extractObservation({
        body,
        solids: env.solids,
        hazards: stage.hazards,
        movingPlats: env.movingPlats,
        threats: [],
        bolts: [],
        goalDirX: stage.goalX >= body.x ? 1 : -1,
        goalDirY: Math.max(-1, Math.min(1, (stage.goalY - body.y) / 300)),
        goalDistNorm: Math.min(1, Math.max(0, stage.goalX - body.x) / stage.width),
        roomWidth: stage.width,
        roomHeight: stage.height,
        waterY: null,
        hpFrac: stepHazard ? 0.5 : 1.0,
        attackCd: 0,
        canDoubleJump: true,
        canDash: true,
        canWallJump: true,
        prevAction: plan.actionVec,
      });

      const zTgt = evalBrain.encodeTargetSingle(nextObs);
      let lErr = 0;
      for (let d = 0; d < LATENT_DIM; d++) {
        const diff = plan.predictedNextLatent[d] - zTgt[d];
        lErr += diff * diff;
      }
      lErr /= LATENT_DIM;
      latentErrSum += lErr;
      latentErrCnt++;
      // True non-adjacent shuffled control (compare against latent from 30 steps / 3.0s earlier!)
      if (targetLatentHistory.length >= 30) {
        const distantLatent = targetLatentHistory[targetLatentHistory.length - 30];
        let sErr = 0;
        for (let d = 0; d < LATENT_DIM; d++) {
          const diff = plan.predictedNextLatent[d] - distantLatent[d];
          sErr += diff * diff;
        }
        shuffleErrSum += sErr / LATENT_DIM;
        shuffleErrCnt++;
      }
      targetLatentHistory.push(zTgt);
      if (targetLatentHistory.length > 64) targetLatentHistory.shift();

      if (onlineAdapt) {
        evalBrain.recentWorkingMem.push({
          obs,
          act: plan.actionVec,
          nextObs,
          progress: fell ? -1 : Math.max(-1, Math.min(1, (body.x - startX) / 44 - (stepHazard ? 0.8 : 0))),
          hazard: stepHazard || fell ? 1 : 0,
          hit: 0,
          dx: Math.max(-1.5, Math.min(1.5, (body.x - startX) / 120)),
          dy: Math.max(-1.5, Math.min(1.5, (body.y - startY) / 120)),
          onGroundNext: body.onGround ? 1 : 0,
          priority: stepHazard || fell ? 4.0 : 1.0,
          isFailure: stepHazard || fell,
          canMirror: false,
          fromPlayer: false,
        });
        if (stepHazard || fell) {
          evalBrain.markRecentFailureCredit(4, 0.72);
        }
        if (adaptCooldown <= 0 && (stepHazard || lErr > 0.78)) {
          evalBrain.adaptOnline(2, 2.2e-3);
          adaptCooldown = 10; // at most 1Hz test-time adaptation burst on genuine surprise/damage
        }
      }

      prevActVec = plan.actionVec;
      if (body.x >= stage.goalX) {
        cleared = true;
        break;
      }
      if (fell) break;
    }

    const totalStageHazardsTouchedOrPassed = new Set([...passedHazards, ...hitHazards]).size;
    hazardsEncountered += totalStageHazardsTouchedOrPassed;
    for (const hi of passedHazards) {
      if (!hitHazards.has(hi)) hazardsAvoided++;
    }
    if (cleared) {
      stagesCleared++;
      clearTimeSum += elapsedSec;
    }
  }

  // Evaluate 20 unseen THE UNKNOWN boss duels!
  let bossDefeated = 0;
  let totalBossAttacks = 0;
  let avoidedBossAttacks = 0;
  for (const bSeed of bossSeeds) {
    if (onlineAdapt && origSnap) {
      evalBrain.restoreWeights(origSnap);
      evalBrain.recentWorkingMem.length = 0;
    }
    const spec = generateUnknownBossSpec(bSeed, 'standard');
    const arenaW = 1040;
    const floorY = 720;
    const solids: SolidRect[] = [
      { x: 0, y: floorY, w: arenaW, h: 180 },
      { x: 160, y: floorY - 145, w: 220, h: 24, oneway: true },
      { x: arenaW - 380, y: floorY - 145, w: 220, h: 24, oneway: true },
      { x: 0, y: 0, w: 40, h: 900 },
      { x: arenaW - 40, y: 0, w: 40, h: 900 },
    ];
    const boss = spawnUnknownBoss(spec, arenaW * 0.5, floorY);
    const body = createKinematicBody(220, floorY - 2);
    const bolts: EnemyBoltV2[] = [];
    let prevActVec = new Float32Array(8);
    let hp = 100;
    let invuln = 0;
    let attackCd = 0;
    let prevBossState = boss.state;
    let hitDuringAttack = false;
    let bossAdaptCooldown = 0;

    for (let step = 0; step < 320; step++) {
      if (bossAdaptCooldown > 0) bossAdaptCooldown--;
      const obs = extractObservation({
        body,
        solids,
        hazards: [],
        threats: [
          {
            x: boss.x,
            y: boss.y,
            vx: boss.vx,
            vy: boss.vy,
            telegraphFrac: boss.state === 'telegraph' ? 1 - boss.stateT / Math.max(0.1, boss.stateDur) : boss.state === 'attack' ? 1 : 0,
            exposed: boss.state === 'recover' || boss.state === 'broken',
            isBoss: true,
            facing: boss.facing,
          },
        ],
        bolts: bolts.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, parryable: !!b.parryable })),
        goalDirX: boss.x >= body.x ? 1 : -1,
        goalDirY: Math.max(-1, Math.min(1, (boss.y - body.y) / 300)),
        goalDistNorm: Math.min(1, Math.abs(boss.x - body.x) / arenaW),
        roomWidth: arenaW,
        roomHeight: 900,
        waterY: null,
        hpFrac: hp / 100,
        attackCd,
        canDoubleJump: true,
        canDash: true,
        canWallJump: true,
        prevAction: prevActVec,
      });

      const plan = planner.plan(evalBrain, obs, mode, {
        horizon: horizonOverride,
        combatPriority: 1.8,
        goalDirX: boss.x >= body.x ? 1 : -1,
      });
      const act = plan.action;
      const startX = body.x;
      const startY = body.y;
      let tookDamage = false;
      let landedHit = false;

      for (let sub = 0; sub < SUBSTEPS_PER_AI_STEP; sub++) {
        if (invuln > 0) invuln = Math.max(0, invuln - FIXED_DT);
        if (attackCd > 0) attackCd = Math.max(0, attackCd - FIXED_DT);
        stepBodyFixed(
          body,
          {
            moveX: act.moveX,
            moveY: 0,
            jumpHeld: act.jumpHeld,
            jumpPressed: sub === 0 && act.jumpPressed,
            jumpReleased: false,
            dashPressed: sub === 0 && act.dashPressed,
            canDoubleJump: true,
            canWallJump: true,
            canDash: true,
            canGlide: true,
            canResidualWall: false,
            phaseShiftActive: false,
            updraftForce: 0,
          },
          solids,
          TUNING_V2,
          FIXED_DT
        );
        updateUnknownBoss(boss, bolts, body.x, body.y, 50, arenaW - 50, floorY, FIXED_DT);

        if (prevBossState === 'attack' && boss.state !== 'attack') {
          totalBossAttacks++;
          if (!hitDuringAttack) avoidedBossAttacks++;
          hitDuringAttack = false;
        }
        prevBossState = boss.state;

        if (sub === 0 && act.attackPressed && attackCd <= 0) {
          attackCd = 0.3;
          for (const b of bolts) {
            if (!b.reflected && b.parryable && Math.hypot(b.x - body.x, b.y - (body.y - 22)) < 95) {
              b.reflected = true;
              const ang = Math.atan2(boss.y - b.y, boss.x - b.x);
              b.vx = Math.cos(ang) * 620;
              b.vy = Math.sin(ang) * 620;
              landedHit = true;
            }
          }
          if (Math.hypot(boss.x - body.x, boss.y - (body.y - 22)) < 105) {
            boss.hp -= boss.state === 'recover' || boss.state === 'broken' ? 38 : 12;
            landedHit = true;
            if (boss.hp <= 0) boss.dead = true;
          }
        }

        for (let bi = bolts.length - 1; bi >= 0; bi--) {
          const bl = bolts[bi];
          bl.life -= FIXED_DT;
          if (bl.pillarDelayT !== undefined) {
            bl.pillarDelayT -= FIXED_DT;
            if (bl.pillarDelayT <= 0 && bl.pillarActiveT !== undefined) {
              bl.pillarActiveT -= FIXED_DT;
              if (bl.pillarActiveT > 0 && invuln <= 0 && Math.abs(body.x - bl.x) < (bl.pillarWidth ?? 48) * 0.5 + 10) {
                hp -= bl.damage;
                invuln = 0.7;
                tookDamage = true;
                hitDuringAttack = true;
              }
            }
          } else {
            bl.x += bl.vx * FIXED_DT;
            bl.y += bl.vy * FIXED_DT;
            if (bl.reflected) {
              if (Math.hypot(bl.x - boss.x, bl.y - boss.y) < boss.spec.radius + 18) {
                boss.hp -= 56;
                landedHit = true;
                bl.life = 0;
                if (boss.hp <= 0) boss.dead = true;
              }
            } else if (invuln <= 0 && Math.hypot(bl.x - body.x, bl.y - (body.y - 20)) < bl.radius + 13) {
              hp -= bl.damage;
              invuln = 0.7;
              tookDamage = true;
              hitDuringAttack = true;
              bl.life = 0;
            }
          }
          if (bl.life <= 0) bolts.splice(bi, 1);
        }
        if (invuln <= 0 && boss.state !== 'broken') {
          const contactR = boss.state === 'attack' ? boss.spec.radius + 14 : boss.spec.radius * 0.72;
          if (Math.hypot(boss.x - body.x, boss.y - (body.y - 22)) < contactR) {
            hp -= boss.state === 'attack' ? 18 : 12;
            invuln = 0.72;
            tookDamage = true;
            hitDuringAttack = true;
          }
        }
        if (hp <= 0 || boss.dead) break;
      }

      if (onlineAdapt) {
        const nextObs = extractObservation({
          body,
          solids,
          hazards: [],
          threats: [
            {
              x: boss.x,
              y: boss.y,
              vx: boss.vx,
              vy: boss.vy,
              telegraphFrac: boss.state === 'telegraph' ? 1 - boss.stateT / Math.max(0.1, boss.stateDur) : boss.state === 'attack' ? 1 : 0,
              exposed: boss.state === 'recover' || boss.state === 'broken',
              isBoss: true,
              facing: boss.facing,
            },
          ],
          bolts: bolts.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, parryable: !!b.parryable })),
          goalDirX: boss.x >= body.x ? 1 : -1,
          goalDirY: Math.max(-1, Math.min(1, (boss.y - body.y) / 300)),
          goalDistNorm: Math.min(1, Math.abs(boss.x - body.x) / arenaW),
          roomWidth: arenaW,
          roomHeight: 900,
          waterY: null,
          hpFrac: Math.max(0, hp) / 100,
          attackCd: 0,
          canDoubleJump: true,
          canDash: true,
          canWallJump: true,
          prevAction: plan.actionVec,
        });
        evalBrain.recentWorkingMem.push({
          obs,
          act: plan.actionVec,
          nextObs,
          progress: landedHit ? 0.9 : tookDamage ? -0.9 : 0.1,
          hazard: tookDamage ? 1 : 0,
          hit: landedHit ? 1 : 0,
          dx: Math.max(-1.5, Math.min(1.5, (body.x - startX) / 120)),
          dy: Math.max(-1.5, Math.min(1.5, (body.y - startY) / 120)),
          onGroundNext: body.onGround ? 1 : 0,
          priority: tookDamage ? 4.5 : landedHit ? 2.5 : 1.0,
          isFailure: tookDamage,
          canMirror: false,
          fromPlayer: false,
        });
        if (bossAdaptCooldown <= 0 && (tookDamage || landedHit)) {
          evalBrain.adaptOnline(2, 2.5e-3);
          bossAdaptCooldown = 8;
        }
      }
      prevActVec = plan.actionVec;
      if (hp <= 0 || boss.dead) break;
    }
    if (boss.dead) bossDefeated++;
  }

  if (onlineAdapt && origSnap) {
    evalBrain.restoreWeights(origSnap);
  }

  planTimes.sort((a, b) => a - b);
  const meanPlanMs = planTimes.reduce((s, v) => s + v, 0) / Math.max(1, planTimes.length);
  const p95PlanMs = planTimes[Math.min(planTimes.length - 1, Math.floor(planTimes.length * 0.95))] ?? 0;

  const report: GroupEvalReport = {
    groupName,
    mode,
    onlineAdapt,
    seedsTested: unseenSeeds.length,
    stageClearRate: stagesCleared / unseenSeeds.length,
    jumpSuccessRate: totalJumps > 0 ? safeJumps / totalJumps : 0,
    landingSuccessRate: totalAirEpisodes > 0 ? safeLandings / totalAirEpisodes : 0,
    hazardAvoidanceRate: hazardsEncountered > 0 ? hazardsAvoided / hazardsEncountered : 1,
    avgClearTimeSec: stagesCleared > 0 ? clearTimeSum / stagesCleared : 0,
    bossDuelsTested: bossSeeds.length,
    bossAttackAvoidRate: totalBossAttacks > 0 ? avoidedBossAttacks / totalBossAttacks : 0,
    bossDefeatRate: bossSeeds.length > 0 ? bossDefeated / bossSeeds.length : 0,
    latentPredMse: latentErrCnt > 0 ? latentErrSum / latentErrCnt : 0,
    shuffleMse: shuffleErrCnt > 0 ? shuffleErrSum / shuffleErrCnt : 0,
    latentStd: evalBrain.metrics.latentStd,
    meanPlanMs,
    p95PlanMs,
    jumpActionRate: totalSteps > 0 ? jumpSteps / totalSteps : 0,
    dashActionRate: totalSteps > 0 ? dashSteps / totalSteps : 0,
  };
  console.log(
    `[Eval Done] ${groupName} | StageClear=${(report.stageClearRate * 100).toFixed(1)}% | JumpOK=${(report.jumpSuccessRate * 100).toFixed(1)}% | HazAvoid=${(report.hazardAvoidanceRate * 100).toFixed(1)}% | BossWin=${(report.bossDefeatRate * 100).toFixed(1)}% | Plan=${report.meanPlanMs.toFixed(2)}ms`
  );
  return report;
}

async function main() {
  const tStart = performance.now();
  console.log('=== SEED v14 Phase 1: Real JEPA + BC + MPC 100-Unseen-Seed Benchmark ===');

  const pretrainSeeds = Array.from({ length: 18 }, (_, i) => 101 + i);
  const playerTrainSeeds = Array.from({ length: 60 }, (_, i) => 1001 + i);
  const playerBossTrainSeeds = Array.from({ length: 10 }, (_, i) => 2001 + i);
  const unseenTrialSeeds = Array.from({ length: 100 }, (_, i) => 50001 + i);
  const unseenBossSeeds = Array.from({ length: 20 }, (_, i) => 60001 + i);

  // -------------------------------------------------------------------------
  // 1. Group A: Untrained Initial Model
  // -------------------------------------------------------------------------
  const brainA = new SeedJepaBrain(42);
  console.log(`[Model Info] Trainable Params: ${brainA.metrics.trainableParams.toLocaleString()} | Total Stored Floats: ${brainA.metrics.totalStoredWeights.toLocaleString()} (~${Math.round((brainA.metrics.totalStoredWeights * 4) / 1024)} KB)`);

  // -------------------------------------------------------------------------
  // 2. Group E: Generic Basic Locomotion Pretrained Base ONLY
  //    (STRICTLY zero hazards, zero combat, zero trial seeds — basic physics only!)
  // -------------------------------------------------------------------------
  const brainE = new SeedJepaBrain(42);
  const eRng = new SeededRng(701);
  const eTransitions = collectTraversalDemos(brainE, pretrainSeeds, 'generic_basic', eRng, 0.14, 100);
  const tTrain0 = performance.now();
  const PRETRAIN_STEPS = 160;
  for (let s = 0; s < PRETRAIN_STEPS; s++) {
    brainE.trainStep({ batchSize: 28, lr: 1.5e-3, trainJepa: true, trainPolicy: true, mirrorProb: 0.35 });
  }
  const trainStepMs = (performance.now() - tTrain0) / PRETRAIN_STEPS;
  brainE.metrics.pretrainedOrigin = true;
  brainE.metrics.trainingTimeSec = 12;
  console.log(`[Group E Pretrained Base] ${eTransitions} basic-physics transitions, ${PRETRAIN_STEPS} steps (${trainStepMs.toFixed(2)} ms/step), latentMSE=${brainE.metrics.latentPredMse.toFixed(4)} vs shuffle=${brainE.metrics.shuffleMse.toFixed(4)}, latentStd=${brainE.metrics.latentStd.toFixed(3)}`);

  // -------------------------------------------------------------------------
  // 3. Collect Player 5-Min Equivalent Dataset (Traversal + Combat + Natural Mistakes)
  // -------------------------------------------------------------------------
  const demoCollector = new SeedJepaBrain(99);
  const pRng = new SeededRng(2026);
  const pTrav = collectTraversalDemos(demoCollector, playerTrainSeeds, 'balanced_explorer', pRng, 0.085, 145);
  const pBoss = collectBossCombatDemos(demoCollector, playerBossTrainSeeds, 'balanced_explorer', pRng);
  const sharedDataset = [...demoCollector.replay, ...demoCollector.heldOutVal];
  console.log(`[Player Demo Dataset] Total=${sharedDataset.length} transitions (${pTrav} traversal + ${pBoss} boss combat) — 0% overlap with unseen seeds 50001..50100 & 60001..60020`);

  // Helper: train controlled equal-step + optional equal-Dream brain with exact loss weights preserved!
  const trainControlled = (
    initSeed: number,
    opts: { trainJepa: boolean; trainPolicy: boolean; jepaPredWeight: number; sigRegWeight: number; dreamSteps: number }
  ) => {
    const br = new SeedJepaBrain(initSeed);
    for (const tr of sharedDataset) br.addTransition(tr);
    for (let s = 0; s < TRAIN_STEPS; s++) {
      const lr = s < 260 ? 1.8e-3 : 9e-4;
      br.trainStep({
        batchSize: 32,
        lr,
        trainJepa: opts.trainJepa,
        trainPolicy: opts.trainPolicy,
        jepaPredWeight: opts.jepaPredWeight,
        sigRegWeight: opts.sigRegWeight,
        mirrorProb: 0.35,
      });
    }
    let dreamRes = null;
    if (opts.dreamSteps > 0) {
      dreamRes = br.runDreamConsolidation(opts.dreamSteps, {
        trainJepa: opts.trainJepa,
        trainPolicy: opts.trainPolicy,
        jepaPredWeight: opts.jepaPredWeight,
        sigRegWeight: opts.sigRegWeight,
      });
    }
    return { brain: br, dreamRes };
  };

  // -------------------------------------------------------------------------
  // 4. Controlled Equal-Step (420) & Equal-Dream (485) Comparisons (Init Seed 42)
  // -------------------------------------------------------------------------
  const TRAIN_STEPS = 420;
  const DREAM_STEPS = 65;

  const { brain: brainB } = trainControlled(42, { trainJepa: false, trainPolicy: true, jepaPredWeight: 0, sigRegWeight: 0, dreamSteps: 0 });
  const { brain: brainC } = trainControlled(42, { trainJepa: true, trainPolicy: false, jepaPredWeight: 1, sigRegWeight: 0.35, dreamSteps: 0 });
  const { brain: brainD420 } = trainControlled(42, { trainJepa: true, trainPolicy: true, jepaPredWeight: 1, sigRegWeight: 0.35, dreamSteps: 0 });
  const { brain: brainG420 } = trainControlled(42, { trainJepa: true, trainPolicy: true, jepaPredWeight: 0, sigRegWeight: 0, dreamSteps: 0 });
  const { brain: brainI420 } = trainControlled(42, { trainJepa: true, trainPolicy: true, jepaPredWeight: 1, sigRegWeight: 0, dreamSteps: 0 });

  // Equal 485-step (+65 Dream with loss weights enforced during Dream too!)
  const { brain: brainD, dreamRes } = trainControlled(42, { trainJepa: true, trainPolicy: true, jepaPredWeight: 1, sigRegWeight: 0.35, dreamSteps: DREAM_STEPS });
  const { brain: brainG485 } = trainControlled(42, { trainJepa: true, trainPolicy: true, jepaPredWeight: 0, sigRegWeight: 0, dreamSteps: DREAM_STEPS });
  const { brain: brainI485 } = trainControlled(42, { trainJepa: true, trainPolicy: true, jepaPredWeight: 1, sigRegWeight: 0, dreamSteps: DREAM_STEPS });

  console.log(`[Equal 420-step] B(bcAcc=${(brainB.metrics.bcMoveAcc * 100).toFixed(1)}%), D(mse=${brainD420.metrics.latentPredMse.toFixed(3)}), G(mse=${brainG420.metrics.latentPredMse.toFixed(3)}), I(mse=${brainI420.metrics.latentPredMse.toFixed(3)})`);
  console.log(`[Equal 485-step +Dream] D dreamImproved=${dreamRes?.improved}, rolledBack=${dreamRes?.rolledBack}`);

  // -------------------------------------------------------------------------
  // 5. Evaluate ALL Controlled Groups on Unseen 100 Traversal + 20 Boss Seeds
  // -------------------------------------------------------------------------
  const results: GroupEvalReport[] = [];
  results.push(evaluateGroup('A: Untrained + MPC(h=4)', brainA, 'A_untrained', unseenTrialSeeds, unseenBossSeeds, false, 4));
  results.push(evaluateGroup('B: BC Only (420 steps, no MPC)', brainB, 'B_bc_only', unseenTrialSeeds, unseenBossSeeds, false, 1));
  results.push(evaluateGroup('F: BC(420) + Untrained JEPA + MPC(h=4)', brainB, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 4));
  results.push(evaluateGroup('C: JEPA+MPC Only (420 steps, no BC)', brainC, 'C_jepa_mpc_only', unseenTrialSeeds, unseenBossSeeds, false, 4));
  results.push(evaluateGroup('E: Pretrained Basic Only (160 steps)', brainE, 'E_pretrained', unseenTrialSeeds, unseenBossSeeds, false, 4));
  // Equal 420-step controlled comparisons
  results.push(evaluateGroup('D-420(h=1): Full JEPA+BC + MPC(h=1)', brainD420, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 1));
  results.push(evaluateGroup('D-420(h=4): Full JEPA+BC + MPC(h=4)', brainD420, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 4));
  results.push(evaluateGroup('G-420(h=1): No-JEPA-Loss + BC + MPC(h=1)', brainG420, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 1));
  results.push(evaluateGroup('G-420(h=4): No-JEPA-Loss + BC + MPC(h=4)', brainG420, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 4));
  results.push(evaluateGroup('I-420(h=4): No-SIGReg JEPA + BC + MPC(h=4)', brainI420, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 4));
  // Equal 485-step (+65 Dream) controlled comparisons
  results.push(evaluateGroup('D-485(h=1): Full JEPA+BC+Dream + MPC(h=1)', brainD, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 1));
  results.push(evaluateGroup('D-485(h=4): Full JEPA+BC+Dream + MPC(h=4)', brainD, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 4));
  results.push(evaluateGroup('D-485-Online: Full + Online Adapt(h=4)', brainD, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, true, 4));
  results.push(evaluateGroup('G-485(h=1): No-JEPA+Dream + MPC(h=1)', brainG485, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 1));
  results.push(evaluateGroup('G-485(h=4): No-JEPA+Dream + MPC(h=4)', brainG485, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 4));
  results.push(evaluateGroup('I-485(h=4): No-SIGReg+Dream + MPC(h=4)', brainI485, 'D_jepa_bc_mpc', unseenTrialSeeds, unseenBossSeeds, false, 4));

  // Multi-Seed Robustness Check (Init Seeds 42, 43, 44 @ Equal 420 Steps, 100 Unseen Traversal Seeds)
  const multiSeedSummary: { seed: number; D420_h4: number; G420_h1: number; G420_h4: number; I420_h4: number }[] = [];
  for (const initSeed of [42, 43, 44]) {
    if (initSeed === 42) {
      multiSeedSummary.push({
        seed: 42,
        D420_h4: Number((results.find((r) => r.groupName.startsWith('D-420(h=4)'))!.stageClearRate * 100).toFixed(1)),
        G420_h1: Number((results.find((r) => r.groupName.startsWith('G-420(h=1)'))!.stageClearRate * 100).toFixed(1)),
        G420_h4: Number((results.find((r) => r.groupName.startsWith('G-420(h=4)'))!.stageClearRate * 100).toFixed(1)),
        I420_h4: Number((results.find((r) => r.groupName.startsWith('I-420(h=4)'))!.stageClearRate * 100).toFixed(1)),
      });
    } else {
      const { brain: dS } = trainControlled(initSeed, { trainJepa: true, trainPolicy: true, jepaPredWeight: 1, sigRegWeight: 0.35, dreamSteps: 0 });
      const { brain: gS } = trainControlled(initSeed, { trainJepa: true, trainPolicy: true, jepaPredWeight: 0, sigRegWeight: 0, dreamSteps: 0 });
      const { brain: iS } = trainControlled(initSeed, { trainJepa: true, trainPolicy: true, jepaPredWeight: 1, sigRegWeight: 0, dreamSteps: 0 });
      const eD = evaluateGroup(`D420-s${initSeed}`, dS, 'D_jepa_bc_mpc', unseenTrialSeeds, [], false, 4);
      const eG1 = evaluateGroup(`G420h1-s${initSeed}`, gS, 'D_jepa_bc_mpc', unseenTrialSeeds, [], false, 1);
      const eG4 = evaluateGroup(`G420h4-s${initSeed}`, gS, 'D_jepa_bc_mpc', unseenTrialSeeds, [], false, 4);
      const eI = evaluateGroup(`I420-s${initSeed}`, iS, 'D_jepa_bc_mpc', unseenTrialSeeds, [], false, 4);
      multiSeedSummary.push({
        seed: initSeed,
        D420_h4: Number((eD.stageClearRate * 100).toFixed(1)),
        G420_h1: Number((eG1.stageClearRate * 100).toFixed(1)),
        G420_h4: Number((eG4.stageClearRate * 100).toFixed(1)),
        I420_h4: Number((eI.stageClearRate * 100).toFixed(1)),
      });
    }
  }

  // -------------------------------------------------------------------------
  // 6. Player Style Divergence Proof (High-Jumper vs Dash-Acrobat on IDENTICAL 30 unseen seeds!)
  // -------------------------------------------------------------------------
  const brainJumpStyle = new SeedJepaBrain(42);
  collectTraversalDemos(brainJumpStyle, playerTrainSeeds.slice(0, 32), 'high_jumper', new SeededRng(3001), 0.06, 130);
  for (let s = 0; s < 260; s++) brainJumpStyle.trainStep({ batchSize: 32, lr: 1.6e-3, trainJepa: true, trainPolicy: true });

  const brainDashStyle = new SeedJepaBrain(42);
  collectTraversalDemos(brainDashStyle, playerTrainSeeds.slice(0, 32), 'dash_acrobat', new SeededRng(3002), 0.06, 130);
  for (let s = 0; s < 260; s++) brainDashStyle.trainStep({ batchSize: 32, lr: 1.6e-3, trainJepa: true, trainPolicy: true });

  const evalJumpStyle = evaluateGroup('Style-1: High-Jumper', brainJumpStyle, 'D_jepa_bc_mpc', unseenTrialSeeds.slice(0, 30), unseenBossSeeds.slice(0, 5), false);
  const evalDashStyle = evaluateGroup('Style-2: Dash-Acrobat', brainDashStyle, 'D_jepa_bc_mpc', unseenTrialSeeds.slice(0, 30), unseenBossSeeds.slice(0, 5), false);

  // -------------------------------------------------------------------------
  // 7. `.brain` Binary Export -> Import Parity (v1 f32 bit-exact + v2 q16 compact share wire size!)
  // -------------------------------------------------------------------------
  const d485Rep = results.find((r) => r.groupName.startsWith('D-485(h=4)'))!;
  const dummyTrialRec: GraduationTrialRecord = {
    attempted: 100,
    cleared: Math.round(d485Rep.stageClearRate * 100),
    lastSeed: 50001,
    lastCleared: true,
    lastBossDefeated: d485Rep.bossDefeatRate > 0,
    lastClearTimeSec: d485Rep.avgClearTimeSec,
    lastBossName: 'BENCHMARK',
  };
  const exportedBytes = exportBrainBinary(brainD, dummyTrialRec, 'SEED_BENCH_0001', 'f32');
  const brainDRestored = new SeedJepaBrain(999);
  const importedRes = importBrainBinary(exportedBytes, brainDRestored);
  if (!importedRes.ok) throw new Error(`.brain v1 import failed: ${importedRes.error}`);
  const importedMeta = importedRes.meta;

  // Verify v2 q16 share format size & accuracy!
  const q16Bytes = exportBrainBinary(brainD, dummyTrialRec, 'SEED_SHARE_Q16', 'q16');
  const q16GzBytes = gzipSync(q16Bytes);
  const brainQ16Restored = new SeedJepaBrain(999);
  const q16Res = importBrainBinary(q16Bytes, brainQ16Restored);
  if (!q16Res.ok) throw new Error(`.brain v2 q16 import failed: ${q16Res.error}`);
  const origFlat = packBrainWeights(brainD).flat;
  const restFlat = packBrainWeights(brainDRestored).flat;
  const q16Flat = packBrainWeights(brainQ16Restored).flat;
  let maxWeightDiff = 0;
  let maxQ16Diff = 0;
  for (let i = 0; i < origFlat.length; i++) {
    const d = Math.abs(origFlat[i] - restFlat[i]);
    if (d > maxWeightDiff) maxWeightDiff = d;
    const dq = Math.abs(origFlat[i] - q16Flat[i]);
    if (dq > maxQ16Diff) maxQ16Diff = dq;
  }
  const probeObs = sharedDataset[0].obs;
  const zOrig = brainD.encodeSingle(probeObs);
  const zRest = brainDRestored.encodeSingle(probeObs);
  let maxLatentDiff = 0;
  for (let i = 0; i < LATENT_DIM; i++) {
    const d = Math.abs(zOrig[i] - zRest[i]);
    if (d > maxLatentDiff) maxLatentDiff = d;
  }
  const parityOk = maxWeightDiff === 0 && maxLatentDiff === 0 && computeFloatChecksumHex(origFlat) === importedMeta.checksumHex;

  // Save clean generic basic-locomotion pretrained base weights (`public/assets/ai/seed_pretrained_base.brain`)
  const outAiDir = path.resolve('public/assets/ai');
  fs.mkdirSync(outAiDir, { recursive: true });
  const baseBrainBytes = exportBrainBinary(
    brainE,
    { attempted: 0, cleared: 0, lastSeed: null, lastCleared: false, lastBossDefeated: false, lastClearTimeSec: 0, lastBossName: '' },
    'SEED_PRETRAINED_BASE'
  );
  fs.writeFileSync(path.join(outAiDir, 'seed_pretrained_base.brain'), baseBrainBytes);

  // Print clean summary table
  console.log('\n==================== 100-UNSEEN-SEED BENCHMARK TABLE ====================');
  console.table(
    results.map((r) => ({
      Group: r.groupName,
      'StageClear%': `${(r.stageClearRate * 100).toFixed(1)}%`,
      'JumpOK%': `${(r.jumpSuccessRate * 100).toFixed(1)}%`,
      'LandOK%': `${(r.landingSuccessRate * 100).toFixed(1)}%`,
      'HazAvoid%': `${(r.hazardAvoidanceRate * 100).toFixed(1)}%`,
      'BossAvoid%': `${(r.bossAttackAvoidRate * 100).toFixed(1)}%`,
      'BossWin%': `${(r.bossDefeatRate * 100).toFixed(1)}%`,
      'ClearSec': r.avgClearTimeSec.toFixed(1),
      'LatMSE': r.latentPredMse.toFixed(3),
      'ShufMSE': r.shuffleMse.toFixed(3),
      'LatStd': r.latentStd.toFixed(2),
      'PlanMs(p95)': `${r.meanPlanMs.toFixed(2)}(${r.p95PlanMs.toFixed(2)})`,
    }))
  );

  console.log('\n==================== STYLE DIVERGENCE (30 IDENTICAL UNSEEN SEEDS) ====================');
  console.log(`High-Jumper Style  -> JumpActRate=${(evalJumpStyle.jumpActionRate * 100).toFixed(1)}%, DashActRate=${(evalJumpStyle.dashActionRate * 100).toFixed(1)}%, StageClear=${(evalJumpStyle.stageClearRate * 100).toFixed(1)}%`);
  console.log(`Dash-Acrobat Style -> JumpActRate=${(evalDashStyle.jumpActionRate * 100).toFixed(1)}%, DashActRate=${(evalDashStyle.dashActionRate * 100).toFixed(1)}%, StageClear=${(evalDashStyle.stageClearRate * 100).toFixed(1)}%`);

  console.log('\n==================== MULTI-SEED ROBUSTNESS (420 EQUAL STEPS, 100 UNSEEN SEEDS) ====================');
  console.table(multiSeedSummary);

  const memMb = process.memoryUsage().heapUsed / (1024 * 1024);
  console.log(`\n[.brain Parity] f32 OK=${parityOk} (${exportedBytes.byteLength} B, maxDiff=${maxWeightDiff}) | q16 Share=${q16Bytes.byteLength} B -> gzip=${q16GzBytes.byteLength} B (<380KB? ${q16GzBytes.byteLength <= 380000}, maxQ16Diff=${maxQ16Diff.toExponential(2)})`);
  console.log(`[Runtime Perf] TrainStep=${trainStepMs.toFixed(2)}ms | Heap=${memMb.toFixed(1)}MB | TotalBenchSec=${((performance.now() - tStart) / 1000).toFixed(1)}s`);

  const reportObj = {
    generatedAt: new Date().toISOString(),
    modelArchitecture: {
      archVersion: brainA.metrics.archVersion,
      trainableParams: brainA.metrics.trainableParams,
      totalStoredWeights: brainA.metrics.totalStoredWeights,
      brainFileBytes: exportedBytes.byteLength,
      shareQ16RawBytes: q16Bytes.byteLength,
      shareQ16GzipBytes: q16GzBytes.byteLength,
      latentDim: LATENT_DIM,
      obsDim: 44,
      actDim: 8,
    },
    runtimePerformance: {
      trainStepMs: Number(trainStepMs.toFixed(2)),
      heapUsedMb: Number(memMb.toFixed(1)),
    },
    brainParity: {
      parityOk,
      checksumHex: importedMeta.checksumHex,
      maxWeightDiff,
      maxLatentDiff,
      q16MaxWeightDiff: Number(maxQ16Diff.toExponential(3)),
      q16GzipBytes: q16GzBytes.byteLength,
    },
    dreamConsolidation: dreamRes,
    multiSeed420: multiSeedSummary,
    groups: results,
    styleDivergence: {
      highJumper: {
        jumpActionRate: evalJumpStyle.jumpActionRate,
        dashActionRate: evalJumpStyle.dashActionRate,
        stageClearRate: evalJumpStyle.stageClearRate,
        fingerprint: brainJumpStyle.metrics.styleFingerprint,
      },
      dashAcrobat: {
        jumpActionRate: evalDashStyle.jumpActionRate,
        dashActionRate: evalDashStyle.dashActionRate,
        stageClearRate: evalDashStyle.stageClearRate,
        fingerprint: brainDashStyle.metrics.styleFingerprint,
      },
    },
  };

  fs.mkdirSync(path.resolve('qa_evidence'), { recursive: true });
  fs.writeFileSync(path.resolve('qa_evidence/phase1_jepa_benchmark.json'), JSON.stringify(reportObj, null, 2));
  console.log('[Saved] qa_evidence/phase1_jepa_benchmark.json & public/assets/ai/seed_pretrained_base.brain');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
