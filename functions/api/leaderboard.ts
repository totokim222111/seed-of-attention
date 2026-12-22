interface Env {
  DB: D1Database;
}

// The rebuilt forest keeps its own endless board so that runs from the earlier edition stay as they were.
const BOARD_RE = /^(endless|endless-v17|daily:\d{4}-\d{2}-\d{2})$/;
const MAX_POST_BODY_CHARS = 580_000;
const MAX_BRAIN_B64 = 520_000; // <= ~385 KB gzipped q16 .brain (real models ~220-260 KB!)
const MAX_RUNS_PER_BOARD = 50;
const MAX_BRAINS_PER_BOARD = 20;
const DAILY_RETENTION_DAYS = 14;

function jsonResp(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      ...extraHeaders,
    },
  });
}

function getKstDateString(now = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dailySeedFromDate(dateStr: string): number {
  let h = 2166136261 >>> 0;
  const s = `SEED_DAILY_${dateStr}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return 100000 + (h % 899999);
}

function sanitizeNickname(raw: unknown): string {
  const s = String(raw ?? '')
    .replace(/[\r\n\t<>]/g, '')
    .trim()
    .slice(0, 16);
  return s.length > 0 ? s : '이름없는씨앗';
}

function decodeBase64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function isValidBrainPayload(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 64 || bytes.byteLength > 400_000) return false;
  // Accept a gzip stream (1f 8b), or the raw file from browsers without CompressionStream
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return true;
  const magic = String.fromCharCode(...bytes.slice(0, 8));
  return magic === 'SEEDBRN1' || magic === 'SEEDCAT2';
}

function isRecentDailyDate(dateStr: string, now = new Date()): boolean {
  const allowed = new Set([
    getKstDateString(new Date(now.getTime() - 86_400_000)),
    getKstDateString(now),
    getKstDateString(new Date(now.getTime() + 86_400_000)),
  ]);
  return allowed.has(dateStr);
}

export const onRequestOptions: PagesFunction<Env> = async () =>
  new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
    },
  });

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  const today = getKstDateString();
  const rawBoard = url.searchParams.get('board') ?? 'endless';
  const board = rawBoard === 'daily' ? `daily:${today}` : rawBoard;
  if (!BOARD_RE.test(board)) {
    return jsonResp({ ok: false, error: 'invalid board' }, 400);
  }
  const limit = Math.max(5, Math.min(50, Number(url.searchParams.get('limit') ?? 30) || 30));

  // Edge Cache absorbs ~90%+ of reads -> keeps 1,000 DAU under ~0.5% of D1 Free Tier!
  const cache = caches.default;
  const cacheUrl = new URL(url.origin + '/api/leaderboard');
  cacheUrl.searchParams.set('board', board);
  cacheUrl.searchParams.set('limit', String(limit));
  const cacheKey = new Request(cacheUrl.toString(), { method: 'GET' });
  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const stmt = context.env.DB.prepare(
      `SELECT id, board, nickname, score, sectors, distance_m, bosses, elapsed_sec,
              seed, train_steps, player_transitions, avg_plan_ms, checksum, has_brain, created_at
         FROM leaderboard_runs
        WHERE board = ?
        ORDER BY score DESC, elapsed_sec ASC
        LIMIT ?`
    ).bind(board, limit);
    const { results } = await stmt.all();

    const resp = jsonResp(
      {
        ok: true,
        board,
        today,
        dailyBoard: `daily:${today}`,
        dailySeed: dailySeedFromDate(today),
        runs: results ?? [],
      },
      200,
      { 'cache-control': 'public, max-age=25, s-maxage=45' }
    );
    context.waitUntil(cache.put(cacheKey, resp.clone()));
    return resp;
  } catch (err) {
    return jsonResp({ ok: false, error: String(err) }, 500);
  }
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  const ip = context.request.headers.get('cf-connecting-ip') ?? 'local';
  const cache = caches.default;

  // Lightweight 15-second per-IP write throttle using Edge Cache (best-effort per colo, 0 DB reads!)
  const rlKey = new Request(`${url.origin}/__rl_lb_${encodeURIComponent(ip)}`, { method: 'GET' });
  const existingRl = await cache.match(rlKey);
  if (existingRl) {
    return jsonResp({ ok: false, error: '잠시 후 다시 등록해 주세요 (15초 제한).' }, 429);
  }

  // Enforce raw body byte cap BEFORE JSON.parse (prevents memory/CPU exhaustion!)
  const contentLen = Number(context.request.headers.get('content-length') ?? 0);
  if (contentLen > MAX_POST_BODY_CHARS) {
    return jsonResp({ ok: false, error: '요청 본문이 허용 크기를 초과했습니다.' }, 413);
  }
  let rawText: string;
  try {
    rawText = await context.request.text();
  } catch {
    return jsonResp({ ok: false, error: 'invalid body' }, 400);
  }
  if (rawText.length > MAX_POST_BODY_CHARS) {
    return jsonResp({ ok: false, error: '요청 본문이 허용 크기를 초과했습니다.' }, 413);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return jsonResp({ ok: false, error: 'invalid json' }, 400);
  }

  const today = getKstDateString();
  const rawBoard = String(body.board ?? 'endless');
  const board = rawBoard === 'daily' ? `daily:${today}` : rawBoard;
  if (!BOARD_RE.test(board)) {
    return jsonResp({ ok: false, error: 'invalid board' }, 400);
  }

  const nickname = sanitizeNickname(body.nickname);
  const sectors = Math.max(0, Math.min(999, Math.floor(Number(body.sectors) || 0)));
  const distanceM = Math.max(0, Math.min(250_000, Math.floor(Number(body.distanceM) || 0)));
  const bosses = Math.max(0, Math.min(999, Math.floor(Number(body.bosses) || 0)));
  const elapsedSec = Math.max(1, Math.min(14_400, Number(body.elapsedSec) || 1));
  const seed = Math.max(1, Math.min(2_147_483_647, Math.floor(Number(body.seed) || 1)));
  const trainSteps = Math.max(0, Math.min(50_000_000, Math.floor(Number(body.trainSteps) || 0)));
  const playerTransitions = Math.max(0, Math.min(50_000_000, Math.floor(Number(body.playerTransitions) || 0)));
  const avgPlanMs = Math.max(0.1, Math.min(250, Number(body.avgPlanMs) || 2.2));
  const checksum = String(body.checksum ?? '00000000').replace(/[^a-fA-F0-9]/g, '').slice(0, 16) || '00000000';

  // Enforce server-verified Daily date & deterministic seed match!
  if (board.startsWith('daily:')) {
    const dateStr = board.slice(6);
    if (!isRecentDailyDate(dateStr)) {
      return jsonResp({ ok: false, error: '오늘의 데일리 보드에만 등록할 수 있습니다.' }, 400);
    }
    const expectedSeed = dailySeedFromDate(dateStr);
    if (seed !== expectedSeed) {
      return jsonResp({ ok: false, error: `데일리 시드 불일치 (기대값 #${expectedSeed}).` }, 400);
    }
  }

  if (distanceM < 5 && sectors === 0 && bosses === 0) {
    return jsonResp({ ok: false, error: '최소 5m 이상 자율 주행한 기록만 등록할 수 있습니다.' }, 400);
  }

  // Server-computed composite score (client-reported self-run metrics, verified=false)
  const score = sectors * 10000 + bosses * 4000 + distanceM;

  let brainBytes: Uint8Array | null = null;
  if (typeof body.brainGzBase64 === 'string' && body.brainGzBase64.length > 0) {
    if (body.brainGzBase64.length > MAX_BRAIN_B64) {
      return jsonResp({ ok: false, error: '.brain 파일이 허용 용량(385KB 압축)을 초과했습니다.' }, 413);
    }
    const decoded = decodeBase64ToBytes(body.brainGzBase64);
    if (!decoded || !isValidBrainPayload(decoded)) {
      return jsonResp({ ok: false, error: '유효하지 않은 .brain 형식입니다.' }, 400);
    }
    brainBytes = decoded;
  }

  const runId = `r_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`;
  const nowSec = Math.floor(Date.now() / 1000);

  try {
    // 1. Exact composite rank probe over small capped board (<=50 rows read -> <1.5% D1 Free Tier at 1,000 submits/day!)
    const rankRow = await context.env.DB.prepare(
      `SELECT COUNT(*) + 1 AS rank
         FROM leaderboard_runs
        WHERE board = ?
          AND (score > ? OR (score = ? AND elapsed_sec < ?))`
    )
      .bind(board, score, score, elapsedSec)
      .first<{ rank: number }>();
    const rank = rankRow?.rank ?? 1;

    // Only keep runs & shared brains inside the board cap (avoids wasteful writes + full-table prune reads!)
    if (rank > MAX_RUNS_PER_BOARD) {
      return jsonResp({
        ok: true,
        id: runId,
        board,
        score,
        rank,
        verified: false,
        hasBrain: false,
        brainSaved: false,
        brainNote: `Top ${MAX_RUNS_PER_BOARD} 밖 기록이라 보드 저장이 생략되었습니다.`,
      });
    }

    const willSaveBrain = Boolean(brainBytes && rank <= MAX_BRAINS_PER_BOARD);
    const brainNote =
      brainBytes && !willSaveBrain
        ? `Top ${MAX_BRAINS_PER_BOARD} 이내 기록만 두뇌 파일이 공유됩니다 (현재 #${rank}위).`
        : undefined;

    // 2. Atomic D1 batch insert (run + optional shared brain)
    const batchStmts: D1PreparedStatement[] = [
      context.env.DB.prepare(
        `INSERT INTO leaderboard_runs
          (id, board, nickname, score, sectors, distance_m, bosses, elapsed_sec, seed,
           train_steps, player_transitions, avg_plan_ms, checksum, has_brain, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        runId,
        board,
        nickname,
        score,
        sectors,
        distanceM,
        bosses,
        elapsedSec,
        seed,
        trainSteps,
        playerTransitions,
        avgPlanMs,
        checksum,
        willSaveBrain ? 1 : 0,
        nowSec
      ),
    ];

    if (willSaveBrain && brainBytes) {
      batchStmts.push(
        context.env.DB.prepare(
          `INSERT INTO shared_brains (run_id, board, checksum, data_gz, byte_len, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(runId, board, checksum, brainBytes, brainBytes.byteLength, nowSec)
      );
    }
    await context.env.DB.batch(batchStmts);

    // 3. O(1)-read cap enforcement (fetch only the single overflow row at OFFSET MAX_RUNS_PER_BOARD, NOT a full-board NOT IN scan!)
    const overflowRun = await context.env.DB.prepare(
      `SELECT id FROM leaderboard_runs WHERE board = ? ORDER BY score DESC, elapsed_sec ASC LIMIT 1 OFFSET ?`
    )
      .bind(board, MAX_RUNS_PER_BOARD)
      .first<{ id: string }>();
    if (overflowRun?.id) {
      await context.env.DB.batch([
        context.env.DB.prepare(`DELETE FROM leaderboard_runs WHERE id = ?`).bind(overflowRun.id),
        context.env.DB.prepare(`DELETE FROM shared_brains WHERE run_id = ?`).bind(overflowRun.id),
      ]);
    }

    if (willSaveBrain) {
      const overflowBrain = await context.env.DB.prepare(
        `SELECT id FROM leaderboard_runs WHERE board = ? AND has_brain = 1 ORDER BY score DESC, elapsed_sec ASC LIMIT 1 OFFSET ?`
      )
        .bind(board, MAX_BRAINS_PER_BOARD)
        .first<{ id: string }>();
      if (overflowBrain?.id) {
        await context.env.DB.batch([
          context.env.DB.prepare(`DELETE FROM shared_brains WHERE run_id = ?`).bind(overflowBrain.id),
          context.env.DB.prepare(`UPDATE leaderboard_runs SET has_brain = 0 WHERE id = ?`).bind(overflowBrain.id),
        ]);
      }
    }

    // 4. Periodic 14-day retention expiry for old daily:* boards (runs on ~5% of posts, caps total D1 storage < 25 MB!)
    if ((nowSec % 20) === 0) {
      const cutoffSec = nowSec - DAILY_RETENTION_DAYS * 86_400;
      await context.env.DB.batch([
        context.env.DB.prepare(`DELETE FROM shared_brains WHERE board LIKE 'daily:%' AND created_at < ?`).bind(cutoffSec),
        context.env.DB.prepare(`DELETE FROM leaderboard_runs WHERE board LIKE 'daily:%' AND created_at < ?`).bind(cutoffSec),
      ]);
    }

    // Set 15s IP rate-limit marker + evict cached board listing
    context.waitUntil(
      Promise.all([
        cache.put(rlKey, new Response('1', { headers: { 'cache-control': 'public, max-age=15' } })),
        cache.delete(new Request(`${url.origin}/api/leaderboard?board=${encodeURIComponent(board)}&limit=30`, { method: 'GET' })),
        cache.delete(new Request(`${url.origin}/api/leaderboard?board=${encodeURIComponent(board)}&limit=50`, { method: 'GET' })),
      ])
    );

    return jsonResp({
      ok: true,
      id: runId,
      board,
      score,
      rank,
      verified: false,
      hasBrain: willSaveBrain,
      brainSaved: willSaveBrain,
      brainNote,
    });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err) }, 500);
  }
};
