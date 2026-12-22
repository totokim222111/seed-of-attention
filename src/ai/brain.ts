import type { GateKind } from '../core/course';
import { gunzipIfNeeded, gzipBytes } from '../game/board';
import { HEAD, headOf } from './learn';
import { N_PARAM, Net } from './net';

const MAGIC = 'SEEDCAT2';
export interface BrainInfo {
  /** Share of unseen gates cleared at the last measurement. */
  skill: Partial<Record<GateKind, number>>;
  shown: number;
  ways: number;
  name?: string;
}
export const f16 = (h: number) => {
  const s = h & 0x8000 ? -1 : 1,
    e = (h >> 10) & 31,
    f = h & 1023;
  return e === 0 ? s * f * 2 ** -24 : e === 31 ? s * Infinity : s * (1 + f / 1024) * 2 ** (e - 15);
};
let base: Promise<Float32Array> | null = null;
/** Body sense and imagination come ready-made. The habits in this file have only ever seen a few low steps. */
export function birthMind(): Promise<Float32Array> {
  return (base ??= fetch('/assets/ai/mind.f16')
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('mind ' + r.status))))
    .then((b) => {
      const u = new Uint16Array(b);
      if (u.length !== N_PARAM) throw new Error('mind size');
      return Float32Array.from(u, f16);
    })
    .catch((e) => {
      base = null;
      throw e;
    }));
}
export async function mindWith(head: Float32Array | null): Promise<Net> {
  const n = new Net(await birthMind());
  if (head) headOf(n).set(head);
  return n;
}

/** Only the learned habits travel. Everyone's cat shares the same body. */
export async function packBrain(head: Float32Array, info: BrainInfo): Promise<Uint8Array> {
  const j = new TextEncoder().encode(JSON.stringify(info));
  let top = 1e-6;
  for (const v of head) top = Math.max(top, Math.abs(v));
  const out = new Uint8Array(16 + j.length + HEAD * 2);
  const d = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) out[i] = MAGIC.charCodeAt(i);
  d.setUint32(8, j.length, true);
  d.setFloat32(12, top, true);
  out.set(j, 16);
  for (let i = 0; i < HEAD; i++) d.setInt16(16 + j.length + i * 2, Math.round((head[i] / top) * 32767), true);
  return gzipBytes(out);
}
export async function unpackBrain(raw: Uint8Array): Promise<{ head: Float32Array; info: BrainInfo }> {
  let b: Uint8Array;
  try {
    b = await gunzipIfNeeded(raw);
  } catch {
    throw new Error('고양이의 훈련 파일이 아니에요.');
  }
  const magic = String.fromCharCode(...b.slice(0, 8));
  if (magic === 'SEEDBRN1') throw new Error('이전 판의 고양이예요. 숲이 새로 지어져 이곳에서는 움직이지 못합니다.');
  if (magic !== MAGIC || b.length < 16) throw new Error('고양이의 훈련 파일이 아니에요.');
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = d.getUint32(8, true),
    top = d.getFloat32(12, true);
  if (n > 20000 || b.length !== 16 + n + HEAD * 2 || !(top > 0 && top < 1000)) throw new Error('훈련 파일이 손상되었어요.');
  const info = JSON.parse(new TextDecoder().decode(b.subarray(16, 16 + n))) as BrainInfo;
  const head = new Float32Array(HEAD);
  for (let i = 0; i < HEAD; i++) head[i] = (d.getInt16(16 + n + i * 2, true) / 32767) * top;
  return { head, info: { skill: info.skill ?? {}, shown: Number(info.shown) || 0, ways: Number(info.ways) || 0, name: typeof info.name === 'string' ? info.name.slice(0, 16) : undefined } };
}
