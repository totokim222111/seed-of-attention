interface Env {
  DB: D1Database;
}

const BOARD_RE = /^(endless|daily:\d{4}-\d{2}-\d{2})$/;
const MAX_BRAIN_B64 = 540_000; // <= ~400 KB gzipped .brain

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
  if (bytes.byteLength < 64 || bytes.byteLength > 660_000) return false;
  // Accept gzip stream (1f 8b) or raw SEEDBRN1 magic
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return true;
  const magic = String.fromCharCode(...bytes.slice(0, 8));
  return magic === 'SEEDBRN1';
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

  // Lightweight 15-second per-IP write throttle using Edge Cache (0 DB reads!)
  const rlKey = new Request(`${url.origin}/__rl_lb_${encodeURIComponent(ip)}`, { method: 'GET' });
  const existingRl = await cache.match(rlKey);
  if (existingRl) {
    return jsonResp({ ok: false, error: '잠시 후 다시 등록해 주세요 (15초 제한).' }, 429);
  }

  let body: Record<string, unknown>;
  try {
    body = (await context.request.json()) as Record<string, unknown>;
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

  if (distanceM < 5 && sectors === 0 && bosses === 0) {
    return jsonResp({ ok: false, error: '최소 5m 이상 자율 주행한 기록만 등록할 수 있습니다.' }, 400);
  }

  // Server-computed composite score (1 sector = 10,000 pts, 1 boss = 4,000 pts, 1m = 1 pt)
  const score = sectors * 10000 + bosses * 4000 + distanceM;

  let brainBytes: Uint8Array | null = null;
  if (typeof body.brainGzBase64 === 'string' && body.brainGzBase64.length > 0) {
    if (body.brainGzBase64.length > MAX_BRAIN_B64) {
      return jsonResp({ ok: false, error: '.brain 파일이 허용 용량(400KB 압축)을 초과했습니다.' }, 413);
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
    await context.env.DB.prepare(
      `INSERT INTO leaderboard_runs
        (id, board, nickname, score, sectors, distance_m, bosses, elapsed_sec, seed,
         train_steps, player_transitions, avg_plan_ms, checksum, has_brain, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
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
        brainBytes ? 1 : 0,
        nowSec
      )
      .run();

    if (brainBytes) {
      await context.env.DB.prepare(
        `INSERT INTO shared_brains (run_id, board, checksum, data_gz, byte_len, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(runId, board, checksum, brainBytes, brainBytes.byteLength, nowSec)
        .run();

      // Auto-prune brains outside Top 30 per board -> caps D1 storage under ~15 MB forever!
      await context.env.DB.prepare(
        `DELETE FROM shared_brains
          WHERE board = ?
            AND run_id NOT IN (
              SELECT id FROM leaderboard_runs
               WHERE board = ? AND has_brain = 1
               ORDER BY score DESC, elapsed_sec ASC
               LIMIT 30
            )`
      )
        .bind(board, board)
        .run();

      await context.env.DB.prepare(
        `UPDATE leaderboard_runs
            SET has_brain = 0
          WHERE board = ? AND has_brain = 1
            AND id NOT IN (SELECT run_id FROM shared_brains WHERE board = ?)`
      )
        .bind(board, board)
        .run();
    }

    // Auto-cap runs table to Top 150 per board
    await context.env.DB.prepare(
      `DELETE FROM leaderboard_runs
        WHERE board = ?
          AND id NOT IN (
            SELECT id FROM leaderboard_runs
             WHERE board = ?
             ORDER BY score DESC, elapsed_sec ASC
             LIMIT 150
          )`
    )
      .bind(board, board)
      .run();

    const rankRow = await context.env.DB.prepare(
      `SELECT COUNT(*) + 1 AS rank FROM leaderboard_runs WHERE board = ? AND score > ?`
    )
      .bind(board, score)
      .first<{ rank: number }>();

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
      rank: rankRow?.rank ?? 1,
      hasBrain: Boolean(brainBytes),
    });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err) }, 500);
  }
};
