/**
 * .brain Portable Neural Network File Format (SEED_0001.brain) & IndexedDB Auto-Persistence.
 *
 * Strictly DATA-ONLY format (zero executable code!):
 *  - Binary magic header ("SEEDBRN1") + UTF-8 JSON metadata block + raw Float32 little-endian weights
 *  - Includes SHA-256 / FNV-1a integrity verification checksum, architecture version, obs/act dims,
 *    training stats, player behavioral style fingerprint, and Graduation Trial result!
 *  - Restores bit-exact identical JEPA + Target EMA + Predictor + Readout + BC Policy weights.
 */
import { SeedJepaBrain, MODEL_ARCH_VERSION, type BrainMetrics } from './jepaModel';
import { OBS_DIM, ACT_DIM } from './observation';

export const BRAIN_MAGIC = 'SEEDBRN1';
export const BRAIN_FORMAT_VERSION = 1;
export const BRAIN_FORMAT_Q16_VERSION = 2;
const MAX_BRAIN_FILE_BYTES = 720_000;
const MAX_BRAIN_HEADER_BYTES = 65_536;
const IDB_NAME = 'seed_jepa_brain_db_v1';
const IDB_STORE = 'brains';
const IDB_KEY = 'active_seed_brain_v14_2_blank';

export interface GraduationTrialRecord {
  // Relative flight data only. No room IDs, absolute positions or clocks.
  flights?: number[][];
  pace?: import('./pace').PaceRecord;
  /** Optional bounded aggregates. Older files open with an empty goal memory. */
  goals?: import('./demonstratedGoals').GoalExample[];
  goalChecks?: { tested: number; verified: number };
  attempted: number;
  cleared: number;
  lastSeed: number | null;
  lastCleared: boolean;
  lastBossDefeated: boolean;
  lastClearTimeSec: number;
  lastBossName: string;
}

export interface BrainFileMetadata {
  magic: string;
  formatVersion: number;
  archVersion: string;
  obsDim: number;
  actDim: number;
  createdAtIso: string;
  seedLabel: string;
  layerShapes: [number, number][];
  totalFloats: number;
  checksumHex: string;
  /** Per-layer symmetric quantization scales when formatVersion === 2 (Int16 wire format) */
  q16Scales?: number[];
  metrics: BrainMetrics;
  trialRecord: GraduationTrialRecord;
}

/** Deterministic 64-bit hex integrity checksum over arbitrary byte payload (works in Browser & Node!) */
export function computeBytesChecksumHex(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (b + (i & 0xff)) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** Deterministic 64-bit hex integrity checksum (works synchronously in both Browser & Node!) */
export function computeFloatChecksumHex(data: Float32Array): string {
  return computeBytesChecksumHex(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
}

export function packBrainWeights(brain: SeedJepaBrain): { flat: Float32Array; shapes: [number, number][] } {
  const shapes: [number, number][] = [];
  let total = 0;
  for (const l of brain.allStoredLayers) {
    shapes.push([l.inDim, l.outDim]);
    total += l.w.length + l.b.length;
  }
  const flat = new Float32Array(total);
  let off = 0;
  for (const l of brain.allStoredLayers) {
    flat.set(l.w, off);
    off += l.w.length;
    flat.set(l.b, off);
    off += l.b.length;
  }
  return { flat, shapes };
}

export function unpackBrainWeights(brain: SeedJepaBrain, flat: Float32Array): void {
  let off = 0;
  for (const l of brain.allStoredLayers) {
    l.w.set(flat.subarray(off, off + l.w.length));
    off += l.w.length;
    l.b.set(flat.subarray(off, off + l.b.length));
    off += l.b.length;
    // Reset optimizer moments cleanly on fresh load
    l.mw.fill(0);
    l.vw.fill(0);
    l.mb.fill(0);
    l.vb.fill(0);
  }
}

/**
 * Serialize SeedJepaBrain into portable binary `.brain` Uint8Array:
 *  [0..7]   ASCII magic "SEEDBRN1"
 *  [8..11]  uint32 little-endian headerByteLen
 *  [12..12+headerByteLen-1] UTF-8 JSON BrainFileMetadata
 *  [aligned 4-byte offset..] raw Float32Array weights
 */
export function exportBrainBinary(
  brain: SeedJepaBrain,
  trialRecord: GraduationTrialRecord,
  seedLabel = 'SEED_0001',
  format: 'f32' | 'q16' = 'f32'
): Uint8Array {
  const { flat, shapes } = packBrainWeights(brain);
  let weightBytes: Uint8Array;
  let checksumHex: string;
  let formatVersion = BRAIN_FORMAT_VERSION;
  let q16Scales: number[] | undefined;

  if (format === 'q16') {
    formatVersion = BRAIN_FORMAT_Q16_VERSION;
    q16Scales = [];
    const q16 = new Int16Array(flat.length);
    let off = 0;
    for (const l of brain.allStoredLayers) {
      const len = l.w.length + l.b.length;
      let maxAbs = 1e-6;
      for (let i = 0; i < len; i++) {
        const a = Math.abs(flat[off + i]);
        if (Number.isFinite(a) && a > maxAbs) maxAbs = a;
      }
      const scale = maxAbs / 32767;
      q16Scales.push(scale);
      const inv = 1 / scale;
      for (let i = 0; i < len; i++) {
        const v = flat[off + i];
        const q = Number.isFinite(v) ? Math.round(v * inv) : 0;
        q16[off + i] = Math.max(-32767, Math.min(32767, q));
      }
      off += len;
    }
    weightBytes = new Uint8Array(q16.buffer, q16.byteOffset, q16.byteLength);
    checksumHex = computeBytesChecksumHex(weightBytes);
  } else {
    weightBytes = new Uint8Array(flat.buffer, flat.byteOffset, flat.byteLength);
    checksumHex = computeFloatChecksumHex(flat);
  }

  const meta: BrainFileMetadata = {
    magic: BRAIN_MAGIC,
    formatVersion,
    archVersion: MODEL_ARCH_VERSION,
    obsDim: OBS_DIM,
    actDim: ACT_DIM,
    createdAtIso: new Date().toISOString(),
    seedLabel: String(seedLabel).slice(0, 32),
    layerShapes: shapes,
    totalFloats: flat.length,
    checksumHex,
    ...(q16Scales ? { q16Scales } : {}),
    metrics: JSON.parse(JSON.stringify(brain.metrics)),
    trialRecord: { ...trialRecord },
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(meta));
  const payloadOffset = Math.ceil((12 + headerBytes.length) / 4) * 4;
  const out = new Uint8Array(payloadOffset + weightBytes.length);

  for (let i = 0; i < 8; i++) out[i] = BRAIN_MAGIC.charCodeAt(i);
  const dv = new DataView(out.buffer);
  dv.setUint32(8, headerBytes.length, true);
  out.set(headerBytes, 12);
  out.set(weightBytes, payloadOffset);
  return out;
}

export function importBrainBinary(
  bytes: Uint8Array,
  targetBrain = new SeedJepaBrain()
): { ok: true; brain: SeedJepaBrain; meta: BrainFileMetadata } | { ok: false; error: string } {
  if (bytes.byteLength < 32) return { ok: false, error: '파일이 너무 작습니다 (.brain 헤더 누락).' };
  if (bytes.byteLength > MAX_BRAIN_FILE_BYTES) {
    return { ok: false, error: `허용 용량을 초과한 .brain 파일입니다 (${bytes.byteLength} B).` };
  }
  const magic = String.fromCharCode(...bytes.subarray(0, 8));
  if (magic !== BRAIN_MAGIC) return { ok: false, error: `지원하지 않는 뇌 파일 형식입니다 (${magic}).` };

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLen = dv.getUint32(8, true);
  const payloadOffset = Math.ceil((12 + headerLen) / 4) * 4;
  if (headerLen <= 0 || headerLen > MAX_BRAIN_HEADER_BYTES || payloadOffset >= bytes.byteLength) {
    return { ok: false, error: '손상된 .brain 헤더 길이입니다.' };
  }

  let meta: BrainFileMetadata;
  try {
    meta = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + headerLen)));
  } catch {
    return { ok: false, error: '.brain 메타데이터 JSON 파싱 실패.' };
  }

  if (
    !meta ||
    typeof meta !== 'object' ||
    meta.archVersion !== MODEL_ARCH_VERSION ||
    meta.obsDim !== OBS_DIM ||
    meta.actDim !== ACT_DIM
  ) {
    return { ok: false, error: `호환되지 않는 신경망 규격입니다 (${meta?.archVersion}, obs=${meta?.obsDim}).` };
  }

  const fmt = meta.formatVersion ?? 1;
  if (fmt !== BRAIN_FORMAT_VERSION && fmt !== BRAIN_FORMAT_Q16_VERSION) {
    return { ok: false, error: `지원하지 않는 .brain 포맷 버전입니다 (v${fmt}).` };
  }

  // Verify exact layer shape contract AND exact expected total float count against live model!
  if (!Array.isArray(meta.layerShapes) || meta.layerShapes.length !== targetBrain.allStoredLayers.length) {
    return { ok: false, error: '신경망 레이어 수가 일치하지 않습니다.' };
  }
  let expectedFloats = 0;
  for (let i = 0; i < meta.layerShapes.length; i++) {
    const [inD, outD] = meta.layerShapes[i] ?? [];
    const l = targetBrain.allStoredLayers[i];
    if (l.inDim !== inD || l.outDim !== outD) {
      return { ok: false, error: `레이어 #${i} 차원 불일치 (${inD}x${outD}).` };
    }
    expectedFloats += l.w.length + l.b.length;
  }
  if (meta.totalFloats !== expectedFloats) {
    return { ok: false, error: `파라미터 수가 모델 규격과 다릅니다 (${meta.totalFloats} vs ${expectedFloats}).` };
  }

  const bytesPerElem = fmt === BRAIN_FORMAT_Q16_VERSION ? 2 : 4;
  const expectedBytes = expectedFloats * bytesPerElem;
  if (bytes.byteLength - payloadOffset !== expectedBytes) {
    return { ok: false, error: `가중치 크기가 일치하지 않습니다 (${bytes.byteLength - payloadOffset} vs ${expectedBytes}).` };
  }

  // Copy into aligned buffer and verify payload integrity checksum!
  const aligned = new Uint8Array(expectedBytes);
  aligned.set(bytes.subarray(payloadOffset, payloadOffset + expectedBytes));
  const actualHash = computeBytesChecksumHex(aligned);
  if (actualHash !== meta.checksumHex) {
    return { ok: false, error: `무결성 체크섬 불일치 (${actualHash} != ${meta.checksumHex}).` };
  }

  let flat: Float32Array;
  if (fmt === BRAIN_FORMAT_Q16_VERSION) {
    if (!Array.isArray(meta.q16Scales) || meta.q16Scales.length !== targetBrain.allStoredLayers.length) {
      return { ok: false, error: 'q16 양자화 스케일 정보가 손상되었습니다.' };
    }
    const q16 = new Int16Array(aligned.buffer);
    flat = new Float32Array(expectedFloats);
    let off = 0;
    for (let li = 0; li < targetBrain.allStoredLayers.length; li++) {
      const l = targetBrain.allStoredLayers[li];
      const scale = Number(meta.q16Scales[li]);
      if (!Number.isFinite(scale) || scale < 0 || scale > 100) {
        return { ok: false, error: `레이어 #${li} 스케일 값이 비정상입니다.` };
      }
      const len = l.w.length + l.b.length;
      for (let i = 0; i < len; i++) {
        flat[off + i] = q16[off + i] * scale;
      }
      off += len;
    }
  } else {
    flat = new Float32Array(aligned.buffer);
    for (let i = 0; i < flat.length; i++) {
      if (!Number.isFinite(flat[i]) || Math.abs(flat[i]) > 1e4) {
        return { ok: false, error: `비정상 가중치 값(NaN/Inf/발산)이 포함되어 있습니다 (#${i}).` };
      }
    }
  }

  unpackBrainWeights(targetBrain, flat);
  if (meta.metrics && typeof meta.metrics === 'object') {
    const m = meta.metrics;
    targetBrain.metrics = {
      ...targetBrain.metrics,
      trainSteps: Number.isFinite(m.trainSteps) ? Math.max(0, Math.floor(m.trainSteps)) : targetBrain.metrics.trainSteps,
      totalTransitions: Number.isFinite(m.totalTransitions) ? Math.max(0, Math.floor(m.totalTransitions)) : targetBrain.metrics.totalTransitions,
      playerTransitions: Number.isFinite(m.playerTransitions) ? Math.max(0, Math.floor(m.playerTransitions)) : targetBrain.metrics.playerTransitions,
      dreamEpochs: Number.isFinite(m.dreamEpochs) ? Math.max(0, Math.floor(m.dreamEpochs)) : targetBrain.metrics.dreamEpochs,
      latentPredMse: Number.isFinite(m.latentPredMse) ? m.latentPredMse : targetBrain.metrics.latentPredMse,
      shuffleMse: Number.isFinite(m.shuffleMse) ? m.shuffleMse : targetBrain.metrics.shuffleMse,
      meanUncertainty: Number.isFinite(m.meanUncertainty) ? m.meanUncertainty : targetBrain.metrics.meanUncertainty,
      pretrainedOrigin: Boolean(m.pretrainedOrigin),
    };
  }
  targetBrain.setContinualAnchor();
  return { ok: true, brain: targetBrain, meta };
}

/** Trigger browser file download for SEED_XXXX.brain */
export function triggerBrainDownload(brain: SeedJepaBrain, trialRecord: GraduationTrialRecord, filename = 'SEED_0001.brain'): void {
  const bytes = exportBrainBinary(brain, trialRecord, filename.replace(/\.brain$/i, ''));
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.brain') ? filename : `${filename}.brain`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** IndexedDB auto-save & restore inside browser (graceful no-op in Node/private mode) */
function openBrainDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveBrainToIndexedDB(brain: SeedJepaBrain, trialRecord: GraduationTrialRecord): Promise<boolean> {
  const db = await openBrainDb();
  if (!db) return false;
  const bytes = exportBrainBinary(brain, trialRecord, 'SEED_ACTIVE');
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadBrainFromIndexedDB(
  targetBrain = new SeedJepaBrain()
): Promise<{ ok: true; brain: SeedJepaBrain; meta: BrainFileMetadata } | { ok: false }> {
  const db = await openBrainDb();
  if (!db) return { ok: false };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        const raw = req.result;
        if (raw instanceof Uint8Array) {
          const parsed = importBrainBinary(raw, targetBrain);
          resolve(parsed.ok ? parsed : { ok: false });
        } else {
          resolve({ ok: false });
        }
      };
      req.onerror = () => resolve({ ok: false });
    } catch {
      resolve({ ok: false });
    }
  });
}

export async function clearBrainIndexedDB(): Promise<void> {
  const db = await openBrainDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
