import type { GateKind } from '../core/course';
import type { BossKind } from '../core/level';
import { getMind, putMind } from '../game/save';
import { birthMind } from './brain';
import type { Ask, Say } from './dream.worker';
import type { Trace } from './hand';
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
  private newborn = false;
  private birth = 0;
  /** Shown before the sleeping part was ready. */
  private early: Ask[] = [];

  /** `fresh` starts a newborn cat; otherwise yesterday's memories come back. */
  wake(fresh = false): Promise<void> {
    if (fresh) {
      this.waking = null;
      this.newborn = true;
      // Whatever the previous cat is still dreaming no longer has a listener.
      this.jobs.clear();
      this.early = [];
    }
    // A failed download must not be remembered, or no later try could succeed.
    const boot = (this.waking ??= this.boot().catch((e) => {
      if (this.waking === boot) this.waking = null;
      throw e;
    }));
    return boot;
  }
  private async boot() {
    const fresh = this.newborn,
      birth = ++this.birth;
    if (fresh) await putMind(null);
    const weights = await birthMind();
    this.net = new Net(weights);
    const book = fresh ? null : await getMind<Book>();
    if (birth !== this.birth) return;
    if (!this.w) {
      this.w = new Worker(new URL('./dream.worker.ts', import.meta.url), { type: 'module' });
      this.w.onmessage = (e: MessageEvent<Say>) => this.hear(e.data);
    }
    this.ways = {};
    if (book) headOf(this.net).set(book.head);
    this.newborn = false;
    this.send({ t: 'wake', weights, book, fresh });
    for (const m of this.early.splice(0)) this.send(m);
  }
  private send(m: Ask) {
    this.w?.postMessage(m);
  }
  private hear(m: Say) {
    if (m.t === 'ways') this.ways = m.gates;
    else if (m.t === 'phase') this.jobs.get(m.id)?.on(m);
    else {
      const job = this.jobs.get(m.id);
      if (!job) return;
      this.jobs.delete(m.id);
      headOf(this.net!).set(m.head);
      job.ok(m);
    }
  }
  show(obs: Float32Array, act: number, kind: GateKind) {
    const m: Ask = { t: 'show', obs, act, kind };
    if (this.w && !this.newborn) this.send(m);
    else if (this.early.length < 900) this.early.push(m);
  }
  /** `trace` is what was counted of the player's own hand. */
  want(gates: Partial<Record<GateKind, number>>, bosses: Partial<Record<BossKind, number>>, trace: Trace) {
    this.send({ t: 'want', gates, bosses, trace });
  }
  /** Called when the player may be leaving, so that nothing shown today is lost. */
  keep() {
    if (!this.newborn) this.send({ t: 'keep' });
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
export const waysFor = (taught: number) => (taught <= 0 ? 0 : Math.min(18, 1 + Math.floor(taught / 2)));
