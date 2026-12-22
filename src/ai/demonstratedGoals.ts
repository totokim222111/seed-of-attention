/**
 * Learn a distribution of local destinations from completed human trajectories.
 * The samples contain no compass, room exit, progress reward, hit or damage labels.
 * A stop or a stable landing ends one episode. A second independent arrival is
 * required before its destination can steer a prediction.
 */
export interface GoalExample {
  room: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  floor: number[];
  clearance: number;
  count: number;
  mass: number;
}
export interface GoalEstimate {
  dx: number;
  dy: number;
  support: number;
  agreement: number;
  clearance: number;
  startDx: number;
  local: boolean;
}
interface Point { x: number; y: number; onGround: boolean }
interface Anchor { x: number; y: number; floor: number[] }
type Destination = GoalEstimate & { airborne?: boolean; x: number; y: number; age: number; room: string };
const CAPACITY = 48;
const MAX_TICKS = 35;
const radius = Math.hypot;
const q = (n: number) => Math.round(n / 4) * 4;

// Terrain only. The preceding three channels contain the engine's compass.
function signature(obs: Float32Array): number[] {
  return Array.from(obs.subarray(13, 30), x => Math.round(x * 8));
}
function matches(a: number[], b: number[]): boolean {
  let error = 0;
  for (let i = 0; i < a.length; ++i) {
    const delta = Math.abs(a[i] - b[i]);
    if (delta > 4 || (i >= 10 && delta !== 0)) return false;
    error += delta;
  }
  return error <= 9;
}

export function cleanGoals(data: unknown): GoalExample[] {
  if (!Array.isArray(data)) return [];
  const rows: GoalExample[] = [];
  for (const item of data.slice(-CAPACITY)) {
    if (!item || typeof item !== 'object') continue;
    const { room, x, y, dx, dy, floor, count, mass, clearance } = item;
    if (typeof room !== 'string' || !/^[a-zA-Z0-9_:-]{0,64}$/.test(room)
        || ![x, y, dx, dy, count].every(Number.isSafeInteger)
        || Math.abs(x) > 100000 || Math.abs(y) > 100000 || radius(dx, dy) > 900
        || radius(dx, dy) < 60 || count < 1 || count > 999
        || !Number.isSafeInteger(clearance) || clearance < 0 || clearance > 400
        || !Number.isFinite(mass) || mass <= 0 || mass > Math.min(10, count)
        || !Array.isArray(floor) || floor.length !== 17
        || !floor.every((v: number) => Number.isInteger(v) && Math.abs(v) <= 8)) continue;
    rows.push({ room, x, y, dx, dy, count, mass, clearance, floor: floor.slice() });
  }
  return rows;
}

export class DemonstratedGoals {
  private records: GoalExample[] = [];
  private prediction?: { x: number; y: number };
  public verified = 0;
  public tested = 0;
  private origin?: Anchor;
  private last?: Point;
  private room = '';
  private air = 0;
  private minY = 0;
  private moved = 0;
  private grounded = 0;
  private rested = 0;
  private ticks = 0;
  private target?: Destination;
  private cooldown = 0;
  public active: GoalEstimate | null = null;

  public resetEpisode(): void {
    this.prediction = undefined;
    this.origin = this.last = this.target = undefined;
    this.room = '';
    this.air = this.moved = this.grounded = this.rested = this.ticks = this.cooldown = 0;
    this.active = null;
  }

  public restore(data?: unknown, checked?: { verified: number; tested: number }): void {
    this.resetEpisode();
    const { verified = 0, tested = 0 } = checked ?? {};
    const valid = Number.isSafeInteger(tested) && Number.isSafeInteger(verified) && verified >= 0 && verified <= tested;
    this.verified = valid ? verified : 0;
    this.tested = valid ? tested : 0;
    this.records = cleanGoals(data);
  }

  public get learnedRoutes() {
    return this.records.filter(r => r.count >= 2 && r.mass >= 1.1).length;
  }

  public snapshot(shared = false): GoalExample[] {
    return this.records.map(r => ({ ...r, floor: r.floor.slice(),
      ...(shared ? { room: '', x: 0, y: 0 } : {}) }));
  }

  private start(p: Point, obs: Float32Array): void {
    // Predict before seeing the next route. Check only against a later human arrival.
    const guess = this.infer(this.room, p, obs);
    this.prediction = guess ? { x: p.x + guess.dx, y: p.y + guess.dy } : undefined;
    this.minY = p.y;
    this.origin = p.onGround ? { x: q(p.x), y: q(p.y), floor: signature(obs) } : undefined;
    this.air = this.moved = this.grounded = this.rested = this.ticks = 0;
  }

  /** One sample per human 100 ms interval. Never called on autonomous rollouts. */
  public observe(room: string, p: Point, obs: Float32Array, directedInput: boolean): boolean {
    if (room !== this.room || this.target || (this.last && radius(p.x - this.last.x, p.y - this.last.y) > 175)) {
      this.resetEpisode();
    }
    this.room = room;
    this.active = null;
    const last = this.last;
    this.last = { x: p.x, y: p.y, onGround: p.onGround };
    if (!this.origin || !last || this.ticks >= MAX_TICKS) {
      this.start(p, obs);
      return false;
    }
    this.ticks++;
    this.minY = Math.min(this.minY,p.y);
    this.moved += Number(directedInput);
    if (!p.onGround) this.air++;
    this.grounded = p.onGround ? this.grounded + 1 : 0;
    this.rested = !directedInput && p.onGround && Math.abs(p.x - last.x) < 6 ? this.rested + 1 : 0;
    const landed = this.air >= 2 && this.grounded >= 2;
    if (!landed && this.rested < 2) return false;
    const start = this.origin;
    const dx = q(p.x) - start.x, dy = q(p.y) - start.y;
    const valid = this.moved >= 2 && radius(dx, dy) >= 72 && radius(dx, dy) <= 880;
    const clearance = Math.min(400,Math.max(0,q(Math.min(start.y, p.y) - this.minY)));
    if (valid) {
      if (this.prediction) {
        this.tested++;
        if (radius(this.prediction.x - p.x, this.prediction.y - p.y) <= 48) this.verified++;
      }
      this.record({ ...start, room, dx, dy, clearance, count: 1, mass: 1 });
    }
    this.start(p, obs);
    return valid;
  }

  private record(sample: GoalExample): void {
    // Discount conflicting destinations only when revisiting the same decision point.
    let match: GoalExample | undefined;
    for (const r of this.records) {
      if (r.room !== sample.room || radius(r.x - sample.x, r.y - sample.y) > 68) continue;
      r.mass *= .88;
      if (radius(r.x + r.dx - sample.x - sample.dx, r.y + r.dy - sample.y - sample.dy) < 56) match = r;
    }
    if (match) {
      const w = match.mass;
      for (const key of ['x','y','dx','dy','clearance'] as const) sample[key] = q((w * match[key] + sample[key]) / (w + 1));
      sample.count = Math.min(999, match.count + 1);
      sample.mass = 1 + w;
      this.records.splice(this.records.indexOf(match), 1);
    }
    this.records.push(sample);
    if (this.records.length > CAPACITY) this.records.shift();
  }

  /** Estimate the mode, not the mean. Opposite demonstrations must not produce a goal in a gap. */
  public infer(room: string, p: Point, obs: Float32Array): GoalEstimate | null {
    if (!p.onGround || this.records.length === 0) return null;
    const floor = signature(obs);
    const nearby = this.records.filter(r => r.room === room && Math.abs(r.y - p.y) < 40 && radius(r.x - p.x, r.y - p.y) < 76);
    const local = nearby.length > 0;
    // Do not replay an old destination through a newly visible hazard or wall.
    if (local && !nearby.some(r => floor.slice(10).every((v, i) => v <= r.floor[10 + i]))) return null;
    // Flat ground alone cannot identify an unfamiliar decision point.
    if (!local && !floor.slice(0, 10).some(n => Math.abs(n) >= 2)) return null;
    const available = local ? nearby : this.records.filter(r => r.room !== room && matches(r.floor, floor));
    const votes = available.map(r => ({
      dx: r.dx + (local ? r.x - p.x : 0), dy: r.dy + (local ? r.y - p.y : 0),
      w: r.mass * (local ? Math.exp(-((r.x - p.x) ** 2 + (r.y - p.y) ** 2) / 4000) : 1),
      count: r.count, clearance: r.clearance,
    }));
    const total = votes.reduce((s, v) => s + v.w, 0);
    let best: GoalEstimate | null = null;
    for (const center of votes) {
      let w = 0, dx = 0, dy = 0, support = 0, clearance = 0;
      for (const v of votes) {
        if (radius(center.dx - v.dx, center.dy - v.dy) > 58) continue;
        w += v.w; dx += v.dx * v.w; dy += v.dy * v.w;
        support += v.count; clearance += v.clearance * v.w;
      }
      const agreement = w / total;
      if (support < 2 || w < 1.1 || agreement < (local ? .68 : .8)) continue;
      if (!best || agreement > best.agreement) best = { dx: dx / w, dy: dy / w, agreement, support, local, clearance: clearance / w, startDx: dx / w };
    }
    return best && radius(best.dx, best.dy) >= 54 ? best : null;
  }

  /** Lock an absolute endpoint for a short rollout so the goal cannot move with the cat. */
  public planGoal(room: string, p: Point, obs: Float32Array, competitive: boolean, blocked: boolean): GoalEstimate | null {
    if (this.origin || this.last) this.resetEpisode();
    this.active = null;
    if (blocked || (this.target && this.target.room !== room)) {
      this.target = undefined;
      this.cooldown = 4;
      return null;
    }
    if (this.cooldown > 0) { this.cooldown--; return null; }
    if (!this.target) {
      const g = this.infer(room, p, obs);
      if (!g || (competitive && g.dx < 40)) return null;
      this.target = { ...g, x: p.x + g.dx, y: p.y + g.dy, room, age: 0 };
    }
    // A transferred landing target belongs to one gap. Once grounded in a
    // different layout, following the old endpoint can send the cat back off it.
    if (!p.onGround) this.target.airborne = true;
    if (competitive && p.onGround && this.target.airborne && !this.target.local) {
      this.target = undefined;
      this.cooldown = 4;
      return null;
    }
    const {x, y, agreement, support, local, clearance, startDx} = this.target;
    const dx = x - p.x, dy = y - p.y;
    if (++this.target.age > 24 || (radius(dx, dy) < 42 && p.onGround) || (competitive && dx < 0)) {
      this.target = undefined;
      this.cooldown = 7;
      return null;
    }
    return this.active = { dx, dy, agreement, support, local, clearance, startDx };
  }
}
