import { noInput, type Inp, type Sim } from '../core/sim';

/** The cat decides ten times a second. One decision is one of these small habits. */
export const HOLD = 12;
export const ACTIONS = [
  'stay', 'right', 'left', 'jumpR', 'jumpL', 'jump', 'dashR', 'dashL', 'hit', 'hitR', 'hitL', 'hitUp', 'hitDown',
  'bashUR', 'bashU', 'bashUL', 'bashR', 'bashL',
] as const;
export const N_ACT = ACTIONS.length;
export const MIRROR = [0, 2, 1, 4, 3, 5, 7, 6, 8, 10, 9, 11, 12, 15, 14, 13, 17, 16];
const X = [0, 1, -1, 1, -1, 0, 1, -1, 0, 1, -1, 0, 0, 1, 0, -1, 1, -1];
export const isJump = (a: number) => a >= 3 && a <= 5;
export const isDash = (a: number) => a === 6 || a === 7;
export const isHit = (a: number) => a >= 8 && a <= 12;
export const isBash = (a: number) => a >= 13;

/** Expand a decision into per-tick input. `held` is whether jump was already down. */
export function actInput(a: number, tick: number, held: boolean, out: Inp = noInput()): Inp {
  out.x = X[a];
  out.y = a === 11 ? -1 : a === 12 ? 1 : 0;
  out.jump = isJump(a);
  out.jumpP = tick === 0 && isJump(a) && !held;
  out.dashP = tick === 0 && isDash(a);
  out.atkP = tick === 0 && isHit(a);
  out.bashP = tick === 0 && isBash(a);
  out.bash = tick === 0 && isBash(a);
  out.ax = isBash(a) ? [0.707, 0, -0.707, 1, -1][a - 13] : 0;
  out.ay = isBash(a) ? [-0.707, -1, -0.707, -0.18, -0.18][a - 13] : 0;
  return out;
}

/** Which decisions make sense right now. Never hides information the player could not see. */
export function legal(s: Sim, who: number, out: boolean[] = []): boolean[] {
  const a = s.actors[who];
  const bash = s.skills.bash && a.bashCd <= 0 && s.bashTarget(a) !== null;
  const dash = s.skills.dash && a.dashCd <= 0 && (a.ground || a.dashAir);
  for (let i = 0; i < N_ACT; i++) out[i] = isBash(i) ? bash : isDash(i) ? dash : i === 12 ? !a.ground : true;
  return out;
}

const scratch = [noInput(), noInput()];
export function runAction(s: Sim, a: number, held: boolean): void {
  for (let k = 0; k < HOLD; k++) {
    s.step([actInput(a, k, held, scratch[0])]);
    if (s.actors[0].dead) return;
  }
}

/** Read the player's continuous input back as the closest habit. Used when the cat watches a demonstration. */
export function readAction(log: Inp[]): number {
  let x = 0,
    jump = 0,
    dash = false,
    atk: Inp | null = null,
    bash: Inp | null = null;
  for (const i of log) {
    x += i.x;
    if (i.jump) jump++;
    if (i.dashP) dash = true;
    if (i.atkP) atk = i;
    if (i.bash) bash = i;
  }
  x /= Math.max(1, log.length);
  const sx = x > 0.3 ? 1 : x < -0.3 ? -1 : 0;
  if (bash) {
    const bx = bash.ax || bash.x,
      by = bash.ay || bash.y;
    const a = Math.atan2(by, bx);
    if (!bx && !by) return 14;
    if (Math.abs(a) < 0.45 || a > 0) return bx >= 0 ? 16 : 17;
    if (a > -1.18) return 13;
    if (a > -1.96) return 14;
    return a > -2.7 ? 15 : 17;
  }
  if (dash) return sx < 0 ? 7 : 6;
  if (atk) return atk.y < -0.5 ? 11 : atk.y > 0.5 ? 12 : sx > 0 ? 9 : sx < 0 ? 10 : 8;
  if (jump > log.length * 0.35) return sx > 0 ? 3 : sx < 0 ? 4 : 5;
  return sx > 0 ? 1 : sx < 0 ? 2 : 0;
}
