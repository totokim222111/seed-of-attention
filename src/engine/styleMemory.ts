/**
 * Behavior-Context Style Inference Engine ("한 박자 늦게 태어난 나")
 *
 * Rules enforced strictly:
 * 1. Zero starting lineage, no manual selection, no weapon-XP bias.
 * 2. Only movement/combat CONTEXT signals from free-choice opportunities count.
 *    Skin, weapon name, DPS, hit count, multi-hit count, damage taken, total bytes,
 *    kills, last-hit, forced dashes, mandatory wall jumps, AFK, pauses, and deaths are ignored.
 * 3. Per opportunity: each signal counts at most once, max 2 signal kinds per lineage,
 *    weights sum to 1.0 (opportunities with 0 valid signals are skipped entirely).
 * 4. Max 3 representative opportunities per room; fixed oppId prevents duplication via
 *    re-entry, death, reload, or infinite spawns.
 * 5. Active speed adjustment: up to +8% boost on momentum-preserved air-chain/dash-keep
 *    opportunities (never penalizing slow exploration as Claude).
 * 6. Blending: 35% all-time mean + 65% recent 6 valid opportunities, smoothed with a
 *    uniform Dirichlet prior of [1, 1, 1] (initial 1/3 each, lineage = null).
 * 7. Hysteresis:
 *    - Candidate requires >=3 unique rooms, >=6 valid opportunities, recent >=2 rooms backing,
 *      top >= 0.48, margin >= 0.14 over second.
 *    - Confirmation (internal dominant) requires satisfying criteria AGAIN in a DIFFERENT room.
 *    - Switching an already-confirmed dominant requires top >= 0.55 and margin >= 0.20 in a new room.
 *    - Ties NEVER fall back to alphabetical order, GP default, or random choice.
 */

export type StyleLineage = 'gp' | 'gem' | 'claude';

export type ContextSignal =
  // GP (Weight, anchor landing, close counter, timing-held smash)
  | 'gp_slam_rebound'
  | 'gp_close_counter_hold'
  | 'gp_heavy_charge_break'
  | 'gp_anchor_landing'
  // Gem (Momentum preservation, mid-air direction turn, pass-through dash, aerial chain)
  | 'gem_air_direction_turn'
  | 'gem_dash_through_backstrike'
  | 'gem_momentum_leap'
  | 'gem_air_target_switch'
  // Claude (Line-of-sight spacing, retreat dash, delayed/pre-placed hit, remote overlap)
  | 'claude_retreat_spacing'
  | 'claude_delayed_zone_hit'
  | 'claude_remote_path_open'
  | 'claude_overlap_detonate';

export interface OpportunityInput {
  roomId: string;
  oppId: string;
  freeChoices: boolean;
  signals: ContextSignal[];
  /** Optional active-play speed context: true only if air-chain or dash momentum was preserved on an optional route */
  momentumFlowObserved?: boolean;
  /** Which lineage actually produced the momentum flow observation, if any */
  momentumLineage?: StyleLineage;
  /** Optional human-readable mirror memory note (never shows names/percentages) */
  memoryNote?: string;
}

export interface RecordedOpportunity {
  roomId: string;
  oppId: string;
  weights: Record<StyleLineage, number>;
  signals: ContextSignal[];
  memoryNote: string;
}

export interface StyleMemoryState {
  version: number;
  opportunities: RecordedOpportunity[];
  roomCounts: Record<string, number>;
  seenOppIds: string[];
  scores: Record<StyleLineage, number>;
  candidate: StyleLineage | null;
  candidateRoomId: string | null;
  dominant: StyleLineage | null;
  secondary: StyleLineage | null;
  /** Visual manifestation stage decoupled from internal estimate (updates only at safe water-mirrors) */
  manifestedLineage: StyleLineage | null;
  memoryNotes: string[];
}

const SIGNAL_TO_LINEAGE: Record<ContextSignal, StyleLineage> = {
  gp_slam_rebound: 'gp',
  gp_close_counter_hold: 'gp',
  gp_heavy_charge_break: 'gp',
  gp_anchor_landing: 'gp',
  gem_air_direction_turn: 'gem',
  gem_dash_through_backstrike: 'gem',
  gem_momentum_leap: 'gem',
  gem_air_target_switch: 'gem',
  claude_retreat_spacing: 'claude',
  claude_delayed_zone_hit: 'claude',
  claude_remote_path_open: 'claude',
  claude_overlap_detonate: 'claude',
};

const SIGNAL_DEFAULT_NOTE: Record<ContextSignal, string> = {
  gp_slam_rebound: '내려찍은 반동으로 발을 단단히 심고 다시 튀어 올랐다.',
  gp_close_counter_hold: '다가오는 발걸음을 제자리에서 받아내고 바로 되받아쳤다.',
  gp_heavy_charge_break: '빛을 끝까지 모아 껍질의 박자를 정면으로 꺾었다.',
  gp_anchor_landing: '착지 순간의 무게를 버티며 다음 타격 자리를 지켰다.',
  gem_air_direction_turn: '공중에서 몸을 꺾어 속도를 잃지 않고 방향을 뒤집었다.',
  gem_dash_through_backstrike: '정점에 닿기 전 적을 스쳐 지나간 뒤 등을 향해 돌아섰다.',
  gem_momentum_leap: '대시의 남은 흐름을 그대로 이어 더 먼 곳으로 뛰어넘었다.',
  gem_air_target_switch: '발을 딛지 않고 공중에서 다음 표적으로 흐름을 옮겼다.',
  claude_retreat_spacing: '한 걸음 물러나 시야와 사선을 먼저 확보했다.',
  claude_delayed_zone_hit: '상대가 들어올 자리에 미리 빛을 놓아 한 박자 늦게 맞혔다.',
  claude_remote_path_open: '먼 곳의 꽃눈과 틈을 떨어져서 먼저 흔들어 길을 열었다.',
  claude_overlap_detonate: '두 파동이 한 자리에서 겹치는 순간을 기다려 터뜨렸다.',
};

export const LINEAGES: readonly StyleLineage[] = ['gp', 'gem', 'claude'] as const;

export function createInitialStyleMemory(): StyleMemoryState {
  return {
    version: 2,
    opportunities: [],
    roomCounts: {},
    seenOppIds: [],
    scores: { gp: 1 / 3, gem: 1 / 3, claude: 1 / 3 },
    candidate: null,
    candidateRoomId: null,
    dominant: null,
    secondary: null,
    manifestedLineage: null,
    memoryNotes: [],
  };
}

export function computeOpportunityWeights(input: OpportunityInput): Record<StyleLineage, number> | null {
  if (!input.freeChoices) return null;

  // Deduplicate signals within a single opportunity and cap each lineage at 2 distinct signals
  const uniqueSignals = Array.from(new Set(input.signals));
  const counts: Record<StyleLineage, number> = { gp: 0, gem: 0, claude: 0 };
  for (const sig of uniqueSignals) {
    const lin = SIGNAL_TO_LINEAGE[sig];
    if (!lin) continue;
    if (counts[lin] < 2) counts[lin]++;
  }

  const total = counts.gp + counts.gem + counts.claude;
  if (total === 0) return null;

  const w: Record<StyleLineage, number> = {
    gp: counts.gp / total,
    gem: counts.gem / total,
    claude: counts.claude / total,
  };

  // Optional active-flow boost (max +8%, re-normalized) ONLY reinforces an already leading style in this opportunity —
  // NEVER breaks a balanced 2-way or 3-way tie unfairly into a single lineage!
  if (input.momentumFlowObserved && input.momentumLineage && counts[input.momentumLineage] > 0) {
    const lin = input.momentumLineage;
    const otherMax = Math.max(...LINEAGES.filter((l) => l !== lin).map((l) => counts[l]));
    if (counts[lin] > otherMax) {
      w[lin] += 0.08;
      const sum = w.gp + w.gem + w.claude;
      w.gp /= sum;
      w.gem /= sum;
      w.claude /= sum;
    }
  }

  return w;
}

export function recordOpportunity(state: StyleMemoryState, input: OpportunityInput): boolean {
  // Prevent duplication of fixed opportunity IDs across re-entry / death / save-reload / infinite spawns
  if (state.seenOppIds.includes(input.oppId)) return false;

  // Max 3 representative opportunities per room
  const roomCount = state.roomCounts[input.roomId] ?? 0;
  if (roomCount >= 3) return false;

  const weights = computeOpportunityWeights(input);
  if (!weights) return false;

  const uniqueSignals = Array.from(new Set(input.signals));
  const note =
    input.memoryNote ??
    (uniqueSignals.length > 0 ? SIGNAL_DEFAULT_NOTE[uniqueSignals[0]] : '스스로 고른 경로로 방을 건넜다.');

  state.seenOppIds.push(input.oppId);
  state.roomCounts[input.roomId] = roomCount + 1;
  state.opportunities.push({
    roomId: input.roomId,
    oppId: input.oppId,
    weights,
    signals: uniqueSignals,
    memoryNote: note,
  });

  state.memoryNotes.push(note);
  if (state.memoryNotes.length > 18) state.memoryNotes.shift();

  recomputeStyleState(state, input.roomId);
  return true;
}

export function recomputeStyleState(state: StyleMemoryState, latestRoomId?: string): void {
  const opps = state.opportunities;
  const n = opps.length;

  if (n === 0) {
    state.scores = { gp: 1 / 3, gem: 1 / 3, claude: 1 / 3 };
    state.candidate = null;
    state.candidateRoomId = null;
    state.secondary = null;
    return;
  }

  // Overall average (35%) + Recent 6 valid opportunities average (65%)
  const allMean: Record<StyleLineage, number> = { gp: 0, gem: 0, claude: 0 };
  for (const o of opps) {
    allMean.gp += o.weights.gp;
    allMean.gem += o.weights.gem;
    allMean.claude += o.weights.claude;
  }
  allMean.gp /= n;
  allMean.gem /= n;
  allMean.claude /= n;

  const recentSlice = opps.slice(-6);
  const rn = recentSlice.length;
  const recMean: Record<StyleLineage, number> = { gp: 0, gem: 0, claude: 0 };
  for (const o of recentSlice) {
    recMean.gp += o.weights.gp;
    recMean.gem += o.weights.gem;
    recMean.claude += o.weights.claude;
  }
  recMean.gp /= rn;
  recMean.gem /= rn;
  recMean.claude /= rn;

  // Blend 35% all-time + 65% recent 6, scaled by effective sample count, then add uniform virtual prior [1, 1, 1]
  // Virtual prior of 1 sample per lineage (total prior mass = 3) prevents early 2-sample overconfidence!
  const effectiveN = Math.min(n, 12);
  const blended: Record<StyleLineage, number> = {
    gp: (allMean.gp * 0.35 + recMean.gp * 0.65) * effectiveN + 1,
    gem: (allMean.gem * 0.35 + recMean.gem * 0.65) * effectiveN + 1,
    claude: (allMean.claude * 0.35 + recMean.claude * 0.65) * effectiveN + 1,
  };
  const denom = blended.gp + blended.gem + blended.claude;
  state.scores = {
    gp: blended.gp / denom,
    gem: blended.gem / denom,
    claude: blended.claude / denom,
  };

  // Sort purely by score descending, checking explicit tie margin (never breaking ties arbitrarily!)
  const ranked: [StyleLineage, number][] = [
    ['gp', state.scores.gp],
    ['gem', state.scores.gem],
    ['claude', state.scores.claude],
  ];
  ranked.sort((a, b) => b[1] - a[1]);

  const [topLin, topScore] = ranked[0];
  const [secLin, secScore] = ranked[1];
  const margin = topScore - secScore;

  // Count unique rooms with valid opportunities
  const uniqueRooms = new Set(opps.map((o) => o.roomId));
  // Count distinct rooms among recent opportunities where topLin led strictly
  const recentTopRooms = new Set(
    recentSlice
      .filter((o) => o.weights[topLin] > o.weights[secLin] + 0.01)
      .map((o) => o.roomId)
  );

  const curRoom = latestRoomId ?? opps[opps.length - 1].roomId;

  // Secondary style (only if meaningfully present and distinct from dominant)
  state.secondary = secScore >= 0.28 && topScore - secScore < 0.38 ? secLin : null;

  // Check thresholds:
  // Candidate: >=3 rooms, >=6 opps, recent >=2 rooms backing, top >= 0.48, margin >= 0.14
  const meetsInitial =
    uniqueRooms.size >= 3 &&
    n >= 6 &&
    recentTopRooms.size >= 2 &&
    topScore >= 0.48 &&
    margin >= 0.14;

  // Switch threshold (when dominant already exists): top >= 0.55, margin >= 0.20
  const meetsSwitch =
    uniqueRooms.size >= 3 &&
    n >= 6 &&
    recentTopRooms.size >= 2 &&
    topScore >= 0.55 &&
    margin >= 0.20;

  if (state.dominant === null) {
    if (meetsInitial) {
      if (state.candidate === topLin) {
        // Must be verified again in a DIFFERENT room to become internal dominant!
        if (state.candidateRoomId && curRoom !== state.candidateRoomId) {
          state.dominant = topLin;
        }
      } else {
        state.candidate = topLin;
        state.candidateRoomId = curRoom;
      }
    } else {
      // Evidence collapsed during verification -> clear candidate
      state.candidate = null;
      state.candidateRoomId = null;
    }
  } else if (topLin !== state.dominant) {
    if (meetsSwitch) {
      if (state.candidate === topLin) {
        if (state.candidateRoomId && curRoom !== state.candidateRoomId) {
          state.dominant = topLin;
          state.candidate = null;
          state.candidateRoomId = null;
        }
      } else {
        state.candidate = topLin;
        state.candidateRoomId = curRoom;
      }
    } else if (state.candidate && state.candidate !== state.dominant) {
      state.candidate = null;
      state.candidateRoomId = null;
    }
  } else {
    state.candidate = null;
    state.candidateRoomId = null;
  }
}

/**
 * Called ONLY at safe water-mirrors / evolution thresholds to manifest the confirmed lineage
 * into visual form without mid-combat swapping.
 */
export function syncManifestationAtMirror(state: StyleMemoryState): StyleLineage | null {
  if (state.dominant !== null) {
    state.manifestedLineage = state.dominant;
  }
  return state.manifestedLineage;
}

/**
 * Early subtle visual hints (ripple thickness, split tail, orbiting spark) allowed from first few rooms
 * WITHOUT revealing any hero name or locking any lineage.
 */
export function getEarlyHintWeights(state: StyleMemoryState): Record<StyleLineage, number> {
  if (state.opportunities.length === 0) {
    return { gp: 0, gem: 0, claude: 0 };
  }
  const s = state.scores;
  // Convert excess above baseline 1/3 into 0..1 subtle visual hint intensities
  return {
    gp: Math.max(0, Math.min(1, (s.gp - 0.333) * 3.4)),
    gem: Math.max(0, Math.min(1, (s.gem - 0.333) * 3.4)),
    claude: Math.max(0, Math.min(1, (s.claude - 0.333) * 3.4)),
  };
}
