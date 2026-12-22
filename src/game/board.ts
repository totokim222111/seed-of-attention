/**
 * Client-side Leaderboard & Shared .brain API (Cloudflare Pages D1 + Edge Cache + Offline Local Fallback).
 * Designed to stay well inside <= 10% of Cloudflare Free Tier at 1,000 DAU:
 *  - Gzip-compresses .brain binaries client-side (~595 KB -> ~250-290 KB) before upload.
 *  - Only submits on explicit user click or personal-best Endless/Daily run.
 *  - Seamlessly merges/falls back to localStorage when offline or in local vite preview.
 */

export interface LeaderboardRunEntry {
  id: string;
  board: string;
  nickname: string;
  score: number;
  sectors: number;
  distance_m: number;
  bosses: number;
  elapsed_sec: number;
  seed: number;
  train_steps: number;
  player_transitions: number;
  avg_plan_ms: number;
  checksum: string;
  has_brain: number;
  created_at: number;
  isLocalOnly?: boolean;
}

export interface DailyBoardInfo {
  dateStr: string;
  boardKey: string;
  seed: number;
}

const LOCAL_LB_KEY = 'seed_v15_local_leaderboard_v1';
const LOCAL_NICK_KEY = 'seed_v15_nickname';

export function getSavedNickname(): string {
  try {
    return localStorage.getItem(LOCAL_NICK_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedNickname(nick: string): void {
  try {
    localStorage.setItem(LOCAL_NICK_KEY, nick.trim().slice(0, 16));
  } catch {
    // ignore storage errors
  }
}

export function getDailyBoardInfo(now = new Date()): DailyBoardInfo {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  const dateStr = `${y}-${m}-${d}`;
  let h = 2166136261 >>> 0;
  const s = `SEED_DAILY_${dateStr}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return {
    dateStr,
    boardKey: `daily:${dateStr}`,
    seed: 100000 + (h % 899999),
  };
}

export function computeRunScore(sectors: number, bosses: number, distanceM: number): number {
  return Math.max(0, Math.floor(sectors)) * 10000 + Math.max(0, Math.floor(bosses)) * 4000 + Math.max(0, Math.floor(distanceM));
}

function loadLocalRuns(board: string): LeaderboardRunEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_LB_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LeaderboardRunEntry[];
    return parsed
      .filter((r) => r.board === board)
      .sort((a, b) => b.score - a.score || a.elapsed_sec - b.elapsed_sec)
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function saveLocalRun(entry: LeaderboardRunEntry): void {
  try {
    const raw = localStorage.getItem(LOCAL_LB_KEY);
    const parsed: LeaderboardRunEntry[] = raw ? JSON.parse(raw) : [];
    parsed.push({ ...entry, isLocalOnly: true });
    parsed.sort((a, b) => b.score - a.score || a.elapsed_sec - b.elapsed_sec);
    localStorage.setItem(LOCAL_LB_KEY, JSON.stringify(parsed.slice(0, 60)));
  } catch {
    // ignore storage errors
  }
}

export async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') return bytes;
  try {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    writer.write(new Uint8Array(bytes));
    writer.close();
    const chunks: Uint8Array[] = [];
    const reader = cs.readable.getReader();
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.byteLength;
    }
    return out;
  } catch {
    return bytes;
  }
}

export async function gunzipIfNeeded(bytes: Uint8Array, maxOutputBytes = 720_000): Promise<Uint8Array> {
  const isGz = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGz || typeof DecompressionStream === 'undefined') {
    if (bytes.byteLength > maxOutputBytes) {
      throw new Error(`허용 용량(${maxOutputBytes} B) 초과`);
    }
    return bytes;
  }
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  void writer.write(new Uint8Array(bytes)).catch(() => {});
  void writer.close().catch(() => {});
  const chunks: Uint8Array[] = [];
  const reader = ds.readable.getReader();
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxOutputBytes) {
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      throw new Error(`압축 해제 용량이 상한(${maxOutputBytes} B)을 초과했습니다.`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function fetchLeaderboard(
  board: string,
  limit = 30
): Promise<{ online: boolean; runs: LeaderboardRunEntry[]; dailySeed: number; dailyBoard: string }> {
  const daily = getDailyBoardInfo();
  const resolvedBoard = board === 'daily' ? daily.boardKey : board;
  try {
    const res = await fetch(`/api/leaderboard?board=${encodeURIComponent(resolvedBoard)}&limit=${limit}`, {
      headers: { accept: 'application/json' },
    });
    const ct = res.headers.get('content-type') ?? '';
    if (!res.ok || !ct.includes('application/json')) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      ok: boolean;
      runs?: LeaderboardRunEntry[];
      dailySeed?: number;
      dailyBoard?: string;
    };
    if (!data.ok || !Array.isArray(data.runs)) throw new Error('bad payload');
    return {
      online: true,
      runs: data.runs,
      dailySeed: data.dailySeed ?? daily.seed,
      dailyBoard: data.dailyBoard ?? daily.boardKey,
    };
  } catch {
    return {
      online: false,
      runs: loadLocalRuns(resolvedBoard),
      dailySeed: daily.seed,
      dailyBoard: daily.boardKey,
    };
  }
}

export async function submitLeaderboardRun(payload: {
  board: string;
  nickname: string;
  sectors: number;
  distanceM: number;
  bosses: number;
  elapsedSec: number;
  seed: number;
  trainSteps: number;
  playerTransitions: number;
  avgPlanMs: number;
  checksum: string;
  brainRawBytes?: Uint8Array;
}): Promise<{
  ok: boolean;
  online: boolean;
  rank: number;
  score: number;
  id: string;
  brainSaved: boolean;
  brainNote?: string;
  error?: string;
}> {
  const daily = getDailyBoardInfo();
  const board = payload.board === 'daily' ? daily.boardKey : payload.board;
  const score = computeRunScore(payload.sectors, payload.bosses, payload.distanceM);
  setSavedNickname(payload.nickname);

  let brainGzBase64: string | undefined;
  let brainNote: string | undefined;
  if (payload.brainRawBytes && payload.brainRawBytes.byteLength > 0) {
    const gz = await gzipBytes(payload.brainRawBytes);
    if (gz.byteLength <= 380_000) {
      brainGzBase64 = bytesToBase64(gz);
    } else {
      brainNote = `두뇌 압축 크기(${Math.round(gz.byteLength / 1024)}KB) 초과로 점수만 등록됨`;
    }
  }

  const cleanNick = payload.nickname
    .replace(/[\r\n\t<>]/g, '')
    .trim()
    .slice(0, 16) || '이름없는씨앗';

  const localEntry: LeaderboardRunEntry = {
    id: `local_${Date.now().toString(36)}`,
    board,
    nickname: cleanNick,
    score,
    sectors: payload.sectors,
    distance_m: payload.distanceM,
    bosses: payload.bosses,
    elapsed_sec: payload.elapsedSec,
    seed: payload.seed,
    train_steps: payload.trainSteps,
    player_transitions: payload.playerTransitions,
    avg_plan_ms: payload.avgPlanMs,
    checksum: payload.checksum,
    has_brain: 0,
    created_at: Math.floor(Date.now() / 1000),
    isLocalOnly: true,
  };
  saveLocalRun(localEntry);

  try {
    const res = await fetch('/api/leaderboard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        board,
        nickname: localEntry.nickname,
        sectors: payload.sectors,
        distanceM: payload.distanceM,
        bosses: payload.bosses,
        elapsedSec: payload.elapsedSec,
        seed: payload.seed,
        trainSteps: payload.trainSteps,
        playerTransitions: payload.playerTransitions,
        avgPlanMs: payload.avgPlanMs,
        checksum: payload.checksum,
        brainGzBase64,
      }),
    });
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      ok: boolean;
      id?: string;
      rank?: number;
      score?: number;
      hasBrain?: boolean;
      brainSaved?: boolean;
      brainNote?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        online: true,
        rank: 0,
        score,
        id: localEntry.id,
        brainSaved: false,
        error: data.error ?? '등록 실패',
      };
    }
    return {
      ok: true,
      online: true,
      rank: data.rank ?? 1,
      score: data.score ?? score,
      id: data.id ?? localEntry.id,
      brainSaved: Boolean(data.brainSaved ?? data.hasBrain),
      brainNote: data.brainNote ?? brainNote,
    };
  } catch {
    const localRuns = loadLocalRuns(board);
    const localRank = Math.max(1, localRuns.findIndex((r) => r.id === localEntry.id) + 1);
    return {
      ok: true,
      online: false,
      rank: localRank,
      score,
      id: localEntry.id,
      brainSaved: false,
      brainNote: '오프라인 로컬 저장 (두뇌 공유 미전송)',
    };
  }
}

export async function downloadSharedBrain(runId: string): Promise<{ ok: boolean; bytes?: Uint8Array; error?: string }> {
  const MAX_WIRE_BYTES = 450_000;
  try {
    const res = await fetch(`/api/brain/${encodeURIComponent(runId)}`);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const cl = Number(res.headers.get('content-length') ?? 0);
    if (cl > MAX_WIRE_BYTES) return { ok: false, error: `파일 크기 상한 초과 (${cl} B)` };
    let buf: Uint8Array;
    if (res.body) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_WIRE_BYTES) {
          try {
            await reader.cancel();
          } catch {
            // ignore
          }
          return { ok: false, error: `수신 크기 상한(${MAX_WIRE_BYTES} B) 초과` };
        }
        chunks.push(value);
      }
      buf = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) {
        buf.set(c, off);
        off += c.byteLength;
      }
    } else {
      buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength > MAX_WIRE_BYTES) return { ok: false, error: '수신 크기 상한 초과' };
    }
    const raw = await gunzipIfNeeded(buf, 720_000);
    return { ok: true, bytes: raw };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
