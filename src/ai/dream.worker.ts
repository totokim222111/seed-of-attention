/// <reference lib="webworker" />
import type { GateKind } from '../core/course';
import type { BossKind } from '../core/level';
import { headOf } from './learn';
import { Net } from './net';
import { School, type Book } from './school';

/** The cat's sleep. It learns a little while the player walks, and settles everything in the dream. */
export type Ask =
  | { t: 'wake'; weights: Float32Array; book: Book | null }
  | { t: 'show'; obs: Float32Array; act: number; kind: GateKind }
  | { t: 'want'; gates: Partial<Record<GateKind, number>>; bosses: Partial<Record<BossKind, number>> }
  | { t: 'dream'; id: number; kind: GateKind; tries: number; trust: number }
  | { t: 'head'; head: Float32Array }
  | { t: 'forget' }
  | { t: 'rest'; on: boolean };
export type Say =
  | { t: 'phase'; id: number; phase: 'before' | 'search' | 'learn' | 'after'; at: number; of: number }
  | { t: 'dreamt'; id: number; kind: GateKind; before: number; after: number; n: number; ways: number; kept: boolean; head: Float32Array; book: Book }
  | { t: 'ways'; gates: Record<string, number> };

const post = (m: Say, tr: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, tr);
const nap = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
let school: School | null = null;
let birth: Float32Array | null = null;
let want: Extract<Ask, { t: 'want' }> | null = null;
let resting = false;
let dreaming = false;
let loop = false;

function nextJob(): (() => unknown) | null {
  if (!school || !want || resting || dreaming) return null;
  const s = school;
  let best: string | null = null,
    gap = 0;
  for (const [k, n] of Object.entries(want.gates)) {
    const g = (n - s.count(k)) / n;
    if (g > gap) {
      gap = g;
      best = k;
    }
  }
  if (best) return () => s.practise(best as GateKind);
  for (const [k, n] of Object.entries(want.bosses)) if (s.count(k) < n) return () => s.spar(k as BossKind);
  return null;
}
async function background() {
  if (loop) return;
  loop = true;
  for (let job = nextJob(); job; job = nextJob()) {
    const t = performance.now();
    job();
    post({ t: 'ways', gates: Object.fromEntries(school!.gates) });
    // Never more than a quarter of one core while someone is playing.
    await nap(Math.max(120, (performance.now() - t) * 3));
  }
  loop = false;
}

async function dream(q: Extract<Ask, { t: 'dream' }>) {
  const s = school!;
  dreaming = true;
  const { id, kind, tries: n } = q;
  const tell = (phase: 'before' | 'search' | 'learn' | 'after', at: number, of: number) => post({ t: 'phase', id, phase, at, of });
  const old = headOf(s.net).slice();
  const measure = async (phase: 'before' | 'after') => {
    let i = 0,
      ok = 0;
    for (const won of s.measure(kind, n)) {
      if (won) ok++;
      tell(phase, ++i, n);
      await nap(0);
    }
    return ok;
  };
  const before = await measure('before');
  const goal = want?.gates[kind] ?? 6;
  let miss = 0;
  while (s.count(kind) < goal && miss < 6) {
    if (!s.practise(kind)) miss++;
    tell('search', s.count(kind), goal);
    await nap(0);
  }
  let i = 0;
  const steps = 520;
  for (const _ of s.study(steps, kind, q.trust))
    if (++i % 20 === 0) {
      tell('learn', i, steps);
      await nap(0);
    }
  let after = await measure('after');
  // A night that makes the cat worse is not kept.
  const kept = after >= before;
  if (!kept) {
    headOf(s.net).set(old);
    after = before;
  }
  const book = s.save();
  post({ t: 'dreamt', id, kind, before, after, n, ways: s.count(kind), kept, head: headOf(s.net).slice(), book });
  dreaming = false;
  void background();
}

self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data;
  switch (m.t) {
    case 'wake':
      birth = m.weights;
      school = new School(new Net(birth));
      if (m.book) school.load(m.book);
      post({ t: 'ways', gates: Object.fromEntries(school.gates) });
      break;
    case 'forget':
      if (birth) school = new School(new Net(birth));
      want = null;
      break;
    case 'show':
      school?.show(m.obs, m.act, m.kind);
      break;
    case 'want':
      want = m;
      void background();
      break;
    case 'head':
      if (school) headOf(school.net).set(m.head);
      break;
    case 'rest':
      resting = m.on;
      if (!m.on) void background();
      break;
    case 'dream':
      void dream(m);
  }
};
