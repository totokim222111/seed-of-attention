/**
 * Takes the trained weights, erases the policy, and lets a blank one see three easy hops and nothing else.
 *   birth <net.f32> <public/assets/ai/mind.f16>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { blankHead, Tutor, type Lesson } from '../src/ai/learn';
import { encode, Net, Z } from '../src/ai/net';
import { lessonFor, type Memory } from '../src/ai/teach';

const [, , from, to] = process.argv;
const raw = readFileSync(from);
const net = new Net(new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4));
blankHead(net);
const lessons: Lesson[] = [];
for (let i = 0; i < 3; i++) {
  const mem: Memory[] = [];
  lessonFor('hop', 100 + i, 0.12, ['double', 'wall', 'bash', 'dash'], 1, mem);
  for (const m of mem) if (m.lesson >= 0) lessons.push({ z: encode(net, m.obs, new Float32Array(Z)), act: m.lesson, w: 1 });
}
const tutor = new Tutor(net);
for (let i = 0; i < 220; i++) tutor.step(lessons);

const F = new Float32Array(1),
  I = new Uint32Array(F.buffer);
const half = (v: number) => {
  F[0] = v;
  const x = I[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | ((m | 0x800000) >> (14 - e));
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) | ((m + 0x1000) >> 13));
};
const out = Uint16Array.from(net.flat, half);
writeFileSync(to, new Uint8Array(out.buffer));
console.log('lessons', lessons.length, 'bytes', out.byteLength);
