import type { GateKind } from '../core/course';
import type { BossKind } from '../core/level';
import { getMind, putMind } from '../game/save';
import { birthMind } from './brain';
import type { Ask, Say } from './dream.worker';
import { headOf } from './learn';
import { Net } from './net';
import type { Book } from './school';

export type Night = Extract<Say, { t: 'dreamt' }>;
export type Phase = Extract<Say, { t: 'phase' }>;

/** The main thread's handle on the sleeping cat. */
export class Dreamer {
  private w: Worker | null = null;
  net: Net | null = null;
  /** Number of ways found so far, by topic. */
  ways: Record<string, number> = {};
  private jobs = new Map<number, { ok: (n: Night) => void; on: (p: Phase) => void }>();
  private id = 0;
  private waking: Promise<void> | null = null;

  /** `fresh` starts a newborn cat; otherwise yesterday's memories come back. */
  wake(fresh = false): Promise<void> {
    if (fresh) this.waking = null;
    return (this.waking ??= this.boot(fresh));
  }
  private async boot(fresh: boolean) {
    const weights = await birthMind();
    this.net = new Net(weights);
    const book = fresh ? null : await getMind<Book>();
    if (fresh) await putMind(null);
    if (!this.w) {
      this.w = new Worker(new URL('./dream.worker.ts', import.meta.url), { type: 'module' });
      this.w.onmessage = (e: MessageEvent<Say>) => this.hear(e.data);
    }
    this.ways = {};
    if (book) headOf(this.net).set(book.head);
    this.send({ t: 'wake', weights, book });
  }
  private send(m: Ask) {
    this.w?.postMessage(m);
  }
  private hear(m: Say) {
    if (m.t === 'ways') this.ways = m.gates;
    else if (m.t === 'phase') this.jobs.get(m.id)?.on(m);
    else {
      headOf(this.net!).set(m.head);
      void putMind(m.book);
      this.jobs.get(m.id)?.ok(m);
      this.jobs.delete(m.id);
    }
  }
  show(obs: Float32Array, act: number, kind: GateKind) {
    this.send({ t: 'show', obs, act, kind });
  }
  want(gates: Partial<Record<GateKind, number>>, bosses: Partial<Record<BossKind, number>>) {
    this.send({ t: 'want', gates, bosses });
  }
  rest(on: boolean) {
    this.send({ t: 'rest', on });
  }
  dream(kind: GateKind, tries: number, on: (p: Phase) => void, trust = 1): Promise<Night> {
    const id = ++this.id;
    return new Promise((ok) => {
      this.jobs.set(id, { ok, on });
      this.send({ t: 'dream', id, kind, tries, trust });
    });
  }
  get head(): Float32Array {
    return headOf(this.net!).slice();
  }
  /** A cat raised by someone else, or an exported one coming home. */
  adopt(head: Float32Array) {
    headOf(this.net!).set(head);
    this.send({ t: 'head', head });
  }
}
/** The more often something was shown, the more ways the dream looks for. */
export const waysFor = (taught: number) => (taught <= 0 ? 0 : Math.min(18, 3 + Math.floor(taught / 3)));
