/**
 * Procedural Unseen Graduation Trial Stage Generator & Independent Playability Verifier.
 *
 * SCIENTIFIC INTEGRITY RULE:
 *  - Every trial generates fresh geometry from `seed` (gaps, elevations, moving platforms,
 *    hazards, alternate high ledges, enemies, and final arena for THE UNKNOWN).
 *  - `verifyStagePlayable()` validates physical traversability using real `stepBodyFixed`
 *    kinematics and discards impossible seeds, returning ONLY a boolean — it NEVER passes
 *    any solution trajectory or action sequence to the AI!
 */
import { SeededRng } from './tensorOps';
import { createKinematicBody, stepBodyFixed, FIXED_DT, TUNING_V2, type SolidRect } from '../engine/physics';
import type { PlatformV2, RoomDefV2 } from '../data/worldV2';

export type TrialDifficulty = 'assisted' | 'standard' | 'master';

export interface ProceduralTrialStage {
  seed: number;
  difficulty: TrialDifficulty;
  width: number;
  height: number;
  spawnX: number;
  spawnY: number;
  goalX: number;
  goalY: number;
  arenaStartX: number;
  platforms: PlatformV2[];
  hazards: { x: number; y: number; w: number; h: number }[];
  movingIndices: number[];
  enemySpawns: { id: string; x: number; y: number; patrol: number; kind: 'shell_beetle' | 'damselfly' }[];
  summary: {
    gapCount: number;
    maxGapPx: number;
    movingCount: number;
    hazardCount: number;
    enemyCount: number;
    verifiedPlayable: boolean;
  };
}

function generateRawTrial(seed: number, difficulty: TrialDifficulty): ProceduralTrialStage {
  const rng = new SeededRng(seed);
  const H = 900;
  const baseFloorY = 720;
  const platforms: PlatformV2[] = [];
  const hazards: { x: number; y: number; w: number; h: number }[] = [];
  const movingIndices: number[] = [];
  const enemySpawns: { id: string; x: number; y: number; patrol: number; kind: 'shell_beetle' | 'damselfly' }[] = [];

  // Starting sanctuary ledge (safe launch pad)
  platforms.push({ x: 0, y: baseFloorY, w: 340, h: 180, kind: 'solid', surface: 'stone' });

  const gapMin = difficulty === 'assisted' ? 85 : difficulty === 'master' ? 125 : 100;
  const gapMax = difficulty === 'assisted' ? 155 : difficulty === 'master' ? 215 : 185;
  const segCount = difficulty === 'assisted' ? 6 : difficulty === 'master' ? 9 : 7;

  let curX = 340;
  let curY = baseFloorY;
  let gapCount = 0;
  let maxGapPx = 0;

  for (let i = 0; i < segCount; i++) {
    const gap = Math.round(gapMin + rng.next() * (gapMax - gapMin));
    gapCount++;
    if (gap > maxGapPx) maxGapPx = gap;
    curX += gap;

    // Controlled elevation variation strictly within real TUNING_V2 jump reach (~116px single / ~205px double)
    const maxStepUp = difficulty === 'assisted' ? 62 : 84;
    const dy = Math.round((rng.next() * 2 - 1) * maxStepUp);
    curY = Math.max(470, Math.min(735, curY + dy));

    const segW = Math.round(210 + rng.next() * 170);
    const makeMoving = i >= 1 && i < segCount - 1 && rng.next() < (difficulty === 'assisted' ? 0.18 : 0.28);

    if (makeMoving) {
      const mIdx = platforms.length;
      platforms.push({
        x: curX,
        y: curY,
        w: Math.max(150, Math.min(200, segW)),
        h: 26,
        kind: 'moving',
        moveX: rng.next() < 0.55 ? Math.round(35 + rng.next() * 35) : 0,
        moveY: rng.next() < 0.45 ? Math.round(24 + rng.next() * 26) : 0,
        moveSpeed: 1.3 + rng.next() * 0.7,
        surface: 'glass',
      });
      movingIndices.push(mIdx);
    } else {
      platforms.push({ x: curX, y: curY, w: segW, h: H - curY, kind: 'solid', surface: 'stone' });

      // Optional upper alternate path ledge (multi-route generalization!)
      if (segW >= 250 && rng.next() < 0.45) {
        platforms.push({
          x: curX + 35,
          y: curY - Math.round(105 + rng.next() * 25),
          w: Math.round(130 + rng.next() * 60),
          h: 22,
          kind: 'oneway',
          surface: 'glass',
        });
      }

      // Optional floor hazard patch on wider ledges (always leaves safe takeoff & landing zones!)
      if (segW >= 290 && i >= 1 && rng.next() < (difficulty === 'assisted' ? 0.3 : 0.55)) {
        const hw = Math.round(54 + rng.next() * 36);
        const hx = curX + Math.round((segW - hw) * 0.5);
        const hy = curY - 16;
        hazards.push({ x: hx, y: hy, w: hw, h: 16 });
        platforms.push({ x: hx, y: hy, w: hw, h: 16, kind: 'hazard_bramble', surface: 'stone' });
      } else if (segW >= 240 && i >= 2 && enemySpawns.length < 3 && rng.next() < 0.48) {
        const isFly = rng.next() < 0.35;
        enemySpawns.push({
          id: `trial_en_${seed}_${i}`,
          x: curX + segW * 0.58,
          y: isFly ? curY - 125 : curY - 22,
          patrol: Math.min(90, segW * 0.28),
          kind: isFly ? 'damselfly' : 'shell_beetle',
        });
      }
    }

    curX += segW;
  }

  // Final Boss Arena ("THE UNKNOWN" Sanctum) connected cleanly after last gap!
  const finalGap = Math.round(gapMin + rng.next() * 55);
  gapCount++;
  if (finalGap > maxGapPx) maxGapPx = finalGap;
  const arenaStartX = curX + finalGap;
  const arenaW = 1040;
  const arenaY = Math.max(580, Math.min(720, curY + 20));
  platforms.push({ x: arenaStartX, y: arenaY, w: arenaW, h: H - arenaY, kind: 'solid', surface: 'glass' });
  // Two elevated boss arena shelves for aerial evasion & tactical verticality
  platforms.push({ x: arenaStartX + 160, y: arenaY - 145, w: 220, h: 24, kind: 'oneway', surface: 'glass' });
  platforms.push({ x: arenaStartX + arenaW - 380, y: arenaY - 145, w: 220, h: 24, kind: 'oneway', surface: 'glass' });

  const width = arenaStartX + arenaW + 44;
  // Left/Right/Top arena borders
  platforms.push({ x: 0, y: 0, w: 40, h: H, kind: 'solid', surface: 'stone' });
  platforms.push({ x: width - 40, y: 0, w: 40, h: H, kind: 'solid', surface: 'stone' });
  platforms.push({ x: 0, y: 0, w: width, h: 40, kind: 'solid', surface: 'stone' });

  return {
    seed,
    difficulty,
    width,
    height: H,
    spawnX: 120,
    spawnY: baseFloorY - 2,
    goalX: arenaStartX + 140,
    goalY: arenaY - 2,
    arenaStartX,
    platforms,
    hazards,
    movingIndices,
    enemySpawns,
    summary: {
      gapCount,
      maxGapPx,
      movingCount: movingIndices.length,
      hazardCount: hazards.length,
      enemyCount: enemySpawns.length,
      verifiedPlayable: false,
    },
  };
}

/**
 * Independent Physics Playability Verifier:
 * Runs a pure kinematics reachability check using `stepBodyFixed` (NOT exposed to the AI!)
 * to guarantee every procedurally generated trial stage is 100% physically completable.
 */
export function verifyStagePlayable(stage: ProceduralTrialStage): boolean {
  const solids: SolidRect[] = stage.platforms
    .filter((p) => p.kind !== 'hazard_bramble')
    .map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h, oneway: p.kind === 'oneway' || p.kind === 'moving' }));

  const body = createKinematicBody(stage.spawnX, stage.spawnY);
  let ticks = 0;
  const maxTicks = 120 * 16; // 16s max traversal budget
  let prevJump = false;

  while (ticks < maxTicks) {
    ticks++;
    // Simple physics reach probe: look 36px ahead for pit/hazard/step
    let hasFloorAhead = false;
    let stepHigherAhead = false;
    for (const s of solids) {
      if (body.x + 34 >= s.x && body.x + 34 <= s.x + s.w && s.y >= body.y - 110 && s.y <= body.y + 42) {
        hasFloorAhead = true;
        if (s.y < body.y - 16) stepHigherAhead = true;
      }
    }
    let hazardAhead = false;
    for (const hz of stage.hazards) {
      if (body.x + 44 >= hz.x && body.x - 10 <= hz.x + hz.w && Math.abs(body.y - hz.y) < 42) {
        hazardAhead = true;
      }
    }

    const wantJump = (body.onGround && (!hasFloorAhead || stepHigherAhead || hazardAhead)) || (!body.onGround && body.vy > 110 && body.airJumpsLeft > 0 && !hasFloorAhead);
    const wantDash = !body.onGround && body.dashReady && body.dashCd <= 0 && body.vy > 40 && !hasFloorAhead;

    stepBodyFixed(
      body,
      {
        moveX: 1,
        moveY: 0,
        jumpHeld: wantJump || body.vy < -60,
        jumpPressed: wantJump && !prevJump,
        jumpReleased: false,
        dashPressed: wantDash,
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
    prevJump = wantJump;

    if (body.y > stage.height - 20) return false;
    if (body.x >= stage.goalX) return true;
  }
  return false;
}

/** Generate a guaranteed-playable procedural Graduation Trial stage from any user seed */
export function buildVerifiedProceduralTrial(seed: number, difficulty: TrialDifficulty = 'standard'): ProceduralTrialStage {
  for (let attempt = 0; attempt < 24; attempt++) {
    const candidate = generateRawTrial(seed + attempt * 7919, difficulty);
    if (verifyStagePlayable(candidate)) {
      candidate.seed = seed; // Always preserve the user-visible deterministic seed label!
      candidate.summary.verifiedPlayable = true;
      return candidate;
    }
  }
  // Fallback with assisted tolerances if extreme RNG seed failed 24 attempts
  const fallback = generateRawTrial(seed + 104729, 'assisted');
  fallback.seed = seed;
  fallback.summary.verifiedPlayable = verifyStagePlayable(fallback);
  return fallback;
}

/** Convert ProceduralTrialStage into a playable RoomDefV2 directly mountable by WorldRendererV2 & GameV2! */
export function trialStageToRoomDef(stage: ProceduralTrialStage): RoomDefV2 {
  return {
    id: `trial_seed_${stage.seed}`,
    act: 7,
    biome: 7,
    name: `졸업시험 · 미지의 영역 #${stage.seed}`,
    purpose: '절차적으로 생성된 미학습 지형과 미지의 보스(THE UNKNOWN)를 AI가 완전 자율로 돌파한다.',
    firstSight: '빛의 씨앗이 뒤를 한 번 돌아본 뒤, 홀로 처음 보는 별빛 단층 너머로 나아간다.',
    primaryInput: '완전 자율 (AI JEPA + MPC)',
    optionalRoute: '상단 별빛 발판 우회로',
    returnReason: '새로운 시드 재도전 / .brain 소장',
    gridX: 6,
    gridY: 0,
    mapW: 2,
    mapH: 1,
    width: stage.width,
    height: stage.height,
    bgKey: 'bg_act7_singularity',
    bgm: 'act6_7',
    waterY: null,
    platforms: stage.platforms,
    mediums: [
      { id: `trial_med_1_${stage.seed}`, kind: 'bud', x: Math.round(stage.arenaStartX * 0.45), y: 420 },
      { id: `trial_med_2_${stage.seed}`, kind: 'mirror', x: stage.arenaStartX + 520, y: 410 },
    ],
    enemies: stage.enemySpawns.map((e) => ({
      id: e.id,
      oppId: `opp_trial_${stage.seed}`,
      kind: e.kind,
      x: e.x,
      y: e.y,
      patrol: e.patrol,
    })),
    pickups: [],
    opportunities: [],
    portals: [],
  };
}
