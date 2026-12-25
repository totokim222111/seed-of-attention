import type { GateKind } from '../core/course';
import { foeInSight } from './obs';

/** What the cat takes from the player, one moment at a time. */
export type Give = (obs: Float32Array, act: number, kind: GateKind) => void;
/** A blow that lands, or a foe used as a step. */
const MET = new Set(['hit', 'kill', 'boss-hit', 'bash']);

/**
 * Moments the player shows wait a second before they become lessons, because only then is it known where they led.
 * What ended in pain is never handed over. Neither is walking on while a foe looks: on the road it is quicker to run past one,
 * but a cat that learns this stands in front of the shut door of a fight and pushes. With a foe in sight only what led to it counts.
 */
export class Shown {
  private wait: { obs: Float32Array; act: number; kind: GateKind; age: number; met: boolean }[] = [];
  constructor(private readonly give: Give) {}
  add(obs: Float32Array, act: number, kind: GateKind) {
    this.wait.push({ obs, act, kind, age: 0, met: false });
    for (const q of this.wait) q.age++;
    while (this.wait.length && this.wait[0].age > 11) {
      const q = this.wait.shift()!;
      if (q.act !== 0 && (q.met || !foeInSight(q.obs))) this.give(q.obs, q.act, q.kind);
    }
  }
  /** Something happened to the player. */
  event(t: string) {
    if (t === 'hurt' || t === 'fallen') this.drop();
    else if (MET.has(t)) for (const q of this.wait) q.met = true;
  }
  drop() {
    this.wait = [];
  }
}
