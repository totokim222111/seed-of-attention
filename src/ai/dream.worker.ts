/// <reference lib="webworker" />
import type { GateKind } from '../core/course';
import type { BossKind } from '../core/level';
import { putMind } from '../game/save';
import { handOf, type Trace } from './hand';
import { headOf } from './learn';
import { Net } from './net';
import { School, type Book } from './school';

/** The cat's sleep. It learns a little while the player walks, and settles everything in the dream. */
export type Ask =
  | { t: 'wake'; weights: Float32Array; book: Book | null; fresh: boolean }
  | { t: 'show'; obs: Float32Array; act: number; kind: GateKind }
  | { t: 'want'; gates: Partial<Record<GateKind, number>>; bosses: Partial<Record<BossKind, number>>; trace: Trace }
  | { t: 'dream'; id: number; kind: GateKind; tries: number; trust: number }
  | { t: 'head'; head: Float32Array }
  /** Write everything the cat knows to this device. */
  | { t: 'keep' };
export type Say =
  | { t: 'phase'; id: number; phase: 'before' | 'search' | 'learn' | 'after'; at: number; of: number }
  | { t: 'dreamt'; id: number; kind: GateKind; before: number; after: number; n: number; ways: number; kept: boolean; head: Float32Array }
  | { t: 'ways'; gates: Record<string, number> };

const post = (m: Say, tr: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, tr);
const nap = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
let school: School | null = null;
let want: Extract<Ask, { t: 'want' }> | null = null;
let dreaming = false;
let loop = false;

function nextJob(): (() => unknown) | null {
  if (!school || !want || dreaming) return null;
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
  // Everything is found. Old ways are walked again with the hand of today.
  const old = s.stale;
  return old ? () => s.renew(old) : null;
}
/** Writes follow each other, so an old memory can never land on top of a newer one. */
let disk: Promise<void> = Promise.resolve();
const keep = (blank = false) => {
  const book = blank || !school ? null : school.save();
  disk = disk.then(() => putMind(book));
};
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

/** One night at a time. A skipped dream still finishes its learning before the next one begins, or their weights would mix. */
let nights: Promise<void> = Promise.resolve();
async function dream(q: Extract<Ask, { t: 'dream' }>, s: School) {
  // Asked for by a journey that is over.
  if (s !== school) return;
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
      // Another journey began while this cat slept. Its night belongs to nobody now.
      if (s !== school) return 0;
    }
    return ok;
  };
  const before = await measure('before');
  if (s !== school) return;
  const goal = want?.gates[kind] ?? 6;
  s.fade(kind);
  // Nobody should wait for a long search. What is left is found while the player walks on.
  const until = performance.now() + 7000;
  let miss = 0;
  while (s.count(kind) < goal && miss < 6 && performance.now() < until) {
    if (!s.practise(kind)) miss++;
    tell('search', s.count(kind), goal);
    await nap(0);
    if (s !== school) return;
  }
  let i = 0;
  const steps = 520;
  for (const _ of s.study(steps, kind, q.trust))
    if (++i % 20 === 0) {
      tell('learn', i, steps);
      await nap(0);
      if (s !== school) return;
    }
  let after = await measure('after');
  if (s !== school) return;
  // A night that makes the cat worse is not kept.
  const kept = after >= before;
  if (!kept) {
    headOf(s.net).set(old);
    after = before;
  }
  post({ t: 'dreamt', id, kind, before, after, n, ways: s.count(kind), kept, head: headOf(s.net).slice() });
  keep();
  dreaming = false;
  void background();
}

self.onmessage = (e: MessageEvent<Ask>) => {
  const m = e.data;
  switch (m.t) {
    case 'wake':
      school = new School(new Net(m.weights));
      want = null;
      dreaming = false;
      if (m.book) school.load(m.book);
      if (m.fresh) keep(true);
      post({ t: 'ways', gates: Object.fromEntries(school.gates) });
      break;
    case 'show':
      school?.show(m.obs, m.act, m.kind);
      break;
    case 'want':
      want = m;
      if (school) school.hand = handOf(m.trace);
      void background();
      break;
    case 'head':
      if (school) headOf(school.net).set(m.head);
      keep();
      break;
    case 'keep':
      if (school) keep();
      break;
    case 'dream': {
      const s = school;
      if (s) nights = nights.then(() => dream(m, s)).catch(() => {});
    }
  }
};
