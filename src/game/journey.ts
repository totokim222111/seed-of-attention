import type { GateKind } from '../core/course';
import { BOSS_NAME } from '../core/arena';
import type { Level } from '../core/level';
import { Watch } from '../ai/hand';
import { HOLD, isJump, readAction } from '../ai/actions';
import { observe } from '../ai/obs';
import { REGIONS, regionById } from '../data/regions';
import { newActor, noInput, Sim, type Ev, type Inp } from '../core/sim';
import { PATTERN_NAME, type Boss } from '../core/boss';
import { Lead } from './lead';
import { Opening } from './opening';
import { Runner, veil, wait, type Ctx, type Scene } from './loop';
import { writeSave, type SaveData } from './save';
import type { Song } from './sound';
import { BOSS_END, BOSS_LINE, NOTES } from './story';
import { goalLine, stops } from './way';

const SONGS: Record<string, Song> = { pond: 'pond', sluice: 'pond', canopy: 'grove', foundry: 'foundry', spire: 'spire' };
const KIND: Record<string, GateKind> = { jump: 'hop', double: 'double', walljump: 'wall', bash: 'bash', dash: 'dash', hit: 'fight', 'boss-hit': 'fight' };
const seedsIn = (got: string[]) => got.filter((g) => /:s\d+$/.test(g)).length;
export const petalsFor = (s: SaveData, gentle: boolean) => 5 + Math.floor(seedsIn(s.got) / 3) + (gentle ? 3 : 0);

export interface JourneyHooks {
  /** The first time the cat leaves a region behind, it sleeps before the next one. */
  sleep(from: string, to: string): Promise<void>;
  dream(shrine: string): void;
  exam(): void;
  title(): void;
  demo(obs: Float32Array, act: number, kind: GateKind): void;
}

/** The player leads. Everything the player does well is remembered for the cat's dreams. */
export class Journey implements Scene {
  sim!: Sim;
  run!: Runner;
  private busy = true;
  private inp = noInput();
  private count: Record<string, number> = {};
  private falls = new Map<string, number>();
  private near = '';
  private pattern = '';
  private patternT = 0;
  private told = new Set<string>();
  private win: Inp[] = [];
  private winObs: Float32Array | null = null;
  private held = false;
  private pending: { obs: Float32Array; act: number; kind: GateKind; age: number }[] = [];
  private readonly watch: Watch;
  private skillNow: GateKind = 'hop';
  private skillT = 0;
  private deadT = -1;
  /** The light is on its way home with the cat. */
  private home: { x: number; y: number; far: boolean } | null = null;
  readonly lead: Lead;
  private bossT = 0;
  /** Seconds since the cat stepped into a guardian's place while nothing has stirred yet. */
  private hold = -1;
  private dread = 0;
  private dirty = 0;
  /** Rises with every arrival and departure. Work that began in an earlier visit stops when it wakes up. */
  private visit = 0;
  private opening: Opening | null = null;

  constructor(readonly c: Ctx, readonly save: SaveData, readonly hooks: JourneyHooks) {
    this.watch = new Watch(save.hand);
    this.lead = new Lead(c, save);
  }
  /** The narrator is the light itself, so it glows with every line. */
  private say(text: string, sec?: number) {
    this.c.hud.whisper(text, sec);
    this.lead.say(sec ?? Math.max(3, text.length * 0.11));
  }

  /** The line over the journey is drawn anew only when something on it has changed. */
  private known = '';
  private follow() {
    const { save, sim } = this;
    const k = [save.shrines, save.got, save.bosses, save.seen].map((q) => q.length).join();
    if (k === this.known) return;
    this.c.hud.thread.load(stops(sim.L, save), !this.known);
    this.known = k;
  }
  /** Where the cat is, for the map. Null while nothing on the page could be true. */
  get place() {
    if (this.busy || !this.sim || this.opening) return null;
    const a = this.sim.actors[0];
    return { id: this.sim.L.id, x: a.x, y: a.y };
  }
  /** Why the cat cannot be somewhere else this moment. */
  get stuck() {
    const { sim } = this;
    if (sim.bossOn && sim.boss && sim.boss.hp > 0) return '수호자와 마주한 동안에는 떠날 수 없습니다.';
    if (sim.riseOn) return '물이 차오르는 동안에는 떠날 수 없습니다.';
    return this.deadT >= 0 || this.home || this.hold >= 0 || this.bossT > 0 ? '지금은 떠날 수 없습니다.' : '';
  }
  get goal() {
    return this.sim ? goalLine(stops(this.sim.L, this.save), this.save) : '';
  }

  async enter(id: string, at: string, title = true, first = false) {
    this.busy = true;
    const visit = ++this.visit;
    const { c, save } = this;
    const region = regionById(id) ?? REGIONS[0];
    const L = region.make();
    await c.art.biome(L.biome, L.boss?.kind);
    if (visit !== this.visit) return;
    const shrine = L.shrines.find((s) => s.id === at);
    save.region = id;
    if (!shrine) save.shrine = at;
    writeSave(save);
    const sim = this.wake(L, at);
    const a = sim.actors[0];
    // Nothing of a fight or a farewell in the last place follows the cat into this one.
    this.bossT = 0;
    c.stage.focus = null;
    c.stage.load(sim);
    c.stage.grow(new Set(save.trail[id] ?? []), !!sim.boss && sim.boss.hp <= 0);
    if (sim.boss && sim.boss.hp <= 0) c.stage.creatures.bossGone = 1;
    this.lead.load(sim);
    c.stage.guide.place(a.x + 30 * a.face, a.y - 60);
    c.hud.show(true);
    c.hud.bossBar(null);
    c.hud.skills(sim.skills);
    this.known = '';
    this.follow();
    c.hud.life(a.hp, a.maxHp, a.breath);
    c.snd.play(SONGS[id] ?? 'pond');
    c.snd.tone(18000);
    c.input.clear();
    this.opening = first ? new Opening(c, sim) : null;
    if (first) c.hud.show(false);
    this.busy = false;
    await veil(false, first ? 1200 : 600);
    if (title && !first && visit === this.visit) c.hud.region(region.name, region.about);
  }
  /** The cat is awake and the hand on the keys is the light's. */
  private takeOver() {
    const { c } = this;
    const visit = this.visit;
    this.opening = null;
    c.hud.show(true);
    this.lead.say(5.4);
    void wait(6200).then(() => {
      if (visit !== this.visit) return;
      c.hud.tale(null);
      const r = regionById(this.sim.L.id)!;
      c.hud.region(r.name, r.about);
    });
  }
  skip(all = false) {
    if (!this.opening) return false;
    this.opening.skip(all);
    return true;
  }

  /** A body at a place of rest, with everything the journey has already changed. */
  private wake(L: Level, at: string): Sim {
    const { c, save } = this;
    const sim = (this.sim = new Sim(L, (Date.now() & 0xffff) + 1));
    sim.loose = true;
    sim.got = save.got.filter((g) => L.pickups.some((p) => p.id === g));
    for (const r of REGIONS) if (r.ability && save.got.includes(`${r.id}:${r.ability}`)) sim.skills[r.ability] = true;
    L.doors.forEach((d, i) => save.doors.includes(d.id) && (sim.doors[i] = 1));
    L.bells.forEach((_, i) => save.bells.includes(`${L.id}:${i}`) && (sim.bells[i] = 1));
    if (sim.boss && save.bosses.includes(sim.boss.k)) sim.boss.hp = 0;
    const [x, y, face] = this.restAt(L, at);
    const a = newActor(x, y, petalsFor(save, c.set.gentle));
    a.face = face;
    sim.actors = [a];
    let best = 1e9;
    L.path.forEach((p, i) => {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < best) {
        best = d;
        sim.way = i;
      }
    });
    this.run = new Runner(c, sim);
    this.run.onEvent = (e) => this.on(e);
    this.deadT = -1;
    this.hold = -1;
    this.home = null;
    this.near = L.shrines.some((s) => s.id === at) ? at : '';
    this.pending = [];
    this.win = [];
    this.winObs = null;
    return sim;
  }
  private restAt(L: Level, at: string): [number, number, number] {
    const s = L.shrines.find((q) => q.id === at);
    if (s) return [s.x + 46, s.y - 20, 1];
    if (at === 'end') {
      const p = L.portals.filter((q) => q.at === 'start').pop();
      if (p) return [p.x - 90, p.y + p.h - 40, -1];
    }
    return [L.spawn[0], L.spawn[1], 1];
  }

  update(dt: number) {
    const { c, sim } = this;
    if (this.busy || !sim) {
      if (this.run && c.stage.L === this.sim.L) c.stage.frame(this.sim, dt, 0.6, this.run.posed);
      return;
    }
    if (this.home) {
      this.goHome(dt);
      return;
    }
    if (this.opening) {
      if (dt > 0) this.run.run(dt, () => sim.step([noInput()]));
      if (dt > 0 && this.opening.update(dt)) this.takeOver();
      c.stage.frame(sim, dt, 1, this.run.posed);
      return;
    }
    const a = sim.actors[0];
    c.input.aimFrom = a.bashT >= 0 ? c.stage.screen(...c.stage.bashAt(sim, a)) : null;
    const slow = this.run.run(dt, () => this.step());
    this.save.time += dt;
    this.world(dt);
    // World rules may have replaced the whole set, for example by returning from a fall.
    if (this.sim !== sim || this.busy) return;
    const p = this.run.posed[0];
    if (this.home || this.deadT > 0.2) this.lead.carrying(dt);
    else this.lead.update(dt * Math.max(0.15, slow), sim);
    c.stage.follow(sim, p.x, p.y, dt);
    c.stage.frame(sim, dt, slow, this.run.posed);
    c.feel.motion(sim, dt * slow);
    c.hud.life(a.hp, a.maxHp, a.breath);
    this.bossHud(dt);
    this.follow();
    c.hud.thread.frame(dt, this.lead.part);
    c.hud.frame(dt, c.stage.lowness(sim));
  }

  /** Death costs a second, not a loading screen: the light carries the cat back and the world is as it was. */
  private goHome(dt: number) {
    const { c, sim } = this;
    const h = this.home!;
    const slow = this.run.run(dt, () => this.sim.step([noInput()]));
    const there = this.lead.carrying(dt);
    const g = c.stage.guide;
    if (h.far) c.stage.follow(sim, sim.actors[0].x, sim.actors[0].y, dt);
    else c.stage.carry(g.x, g.y + 30, dt, 11);
    c.stage.frame(sim, dt, slow, this.run.posed);
    c.hud.frame(dt);
    if (!there || h.x < 0) return;
    if (h.far) {
      h.x = -1;
      const visit = this.visit;
      void veil(true, 170).then(() => {
        if (visit !== this.visit) return;
        this.riseAgain(true);
        void veil(false, 260);
      });
    } else this.riseAgain(false);
  }
  private riseAgain(cut: boolean) {
    const { c, save } = this;
    const L = this.sim.L;
    if (this.hold >= 0) this.calm();
    const sim = this.wake(L, save.shrine);
    const a = sim.actors[0];
    c.stage.renew(sim);
    if (sim.boss && sim.boss.hp <= 0) c.stage.creatures.bossGone = 1;
    if (cut) {
      c.stage.snap(a);
      c.stage.guide.place(a.x, a.y - 20);
    }
    this.lead.reset(sim);
    c.hud.bossBar(null);
    c.hud.life(a.hp, a.maxHp, a.breath);
    c.snd.play(SONGS[L.id] ?? 'pond', 1);
    c.snd.tone(18000);
    const { fx } = c.stage;
    fx.put('ring', a.x, a.y, { s0: 2.2, s1: 0.2, life: 0.34, tint: 0xd8ffff });
    fx.put('glow', a.x, a.y, { s0: 1.4, s1: 3.6, life: 0.6, tint: 0xffeec4 });
    fx.burst('petal', a.x, a.y, 14, 210, { drag: 2, g: 50, vr: 4, life: 1, s0: 0.55, s1: 0.1, tint: 0xe8fffa });
    c.stage.cats[0].hitFlash(1);
    [2, 5, 9].forEach((n, i) => c.snd.note(n, 0.13, 1.2, i * 0.07));
  }

  private step() {
    const { sim } = this;
    const a = sim.actors[0];
    const i = this.c.input.step(this.inp);
    if (a.dead) Object.assign(i, noInput());
    const rec = a.bashT < 0;
    if (rec) {
      if (!this.win.length) this.winObs = observe(sim, 0, this.held);
    }
    // While time is held the last aim is what the cat should remember.
    if (i.bash || rec) this.win.push({ ...i });
    sim.step([i]);
    if (this.win.length >= HOLD && a.bashT < 0 && this.winObs) {
      const act = readAction(this.win);
      this.pending.push({ obs: this.winObs, act, kind: this.skillNow, age: 0 });
      this.watch.move(act, sim);
      this.held = isJump(act);
      this.win = [];
      this.winObs = null;
      for (const q of this.pending) q.age++;
      // Moments that led into pain are never handed over as lessons, so memories wait a second before they count.
      while (this.pending.length && this.pending[0].age > 11) {
        const q = this.pending.shift()!;
        if (q.act !== 0) this.hooks.demo(q.obs, q.act, q.kind);
      }
    }
  }

  private on(e: Ev) {
    const { c, sim, save } = this;
    if (e.who) return;
    this.count[e.t] = (this.count[e.t] ?? 0) + 1;
    this.watch.event(e, sim);
    const k = KIND[e.t];
    if (k) {
      save.taught[k]++;
      this.skillNow = k;
      this.skillT = sim.time;
    } else if (sim.time - this.skillT > 1.2) this.skillNow = 'hop';
    switch (e.t) {
      case 'hurt':
      case 'fallen':
        this.pending = [];
        break;
      case 'dead':
        this.deadT = 0;
        save.deaths++;
        if (sim.bossOn && sim.boss) this.falls.set(sim.boss.k, (this.falls.get(sim.boss.k) ?? 0) + 1);
        break;
      case 'pickup':
        this.found(e.s!);
        break;
      case 'door':
        if (!save.doors.includes(e.s!)) save.doors.push(e.s!);
        this.dirty = 0.5;
        break;
      case 'bell':
        sim.L.bells.forEach((b, i) => {
          const id = `${sim.L.id}:${i}`;
          if (sim.bells[i] > 0 && !save.bells.includes(id)) save.bells.push(id);
          if (b.x === e.x && b.y === e.y) {
            const need = sim.L.bells.filter((q) => q.door === b.door).length;
            this.say(e.a! < need ? `종 ${e.a} / ${need}` : '길을 막던 뿌리가 풀렸다.', 1.8);
          }
        });
        break;
      case 'boss-warn':
        this.pattern = e.s ?? '';
        this.patternT = 2.2;
        break;
      case 'boss-down':
        this.bossT = 3.2;
        save.bosses.push(sim.boss!.k);
        sim.actors[0].hp = sim.actors[0].maxHp;
        writeSave(save);
        break;
      case 'rise':
        c.snd.play('boss', 0.6);
        break;
      case 'rise-end':
        c.snd.play(SONGS[sim.L.id]);
        break;
    }
  }

  private found(id: string) {
    const { c, sim, save } = this;
    const p = sim.L.pickups.find((q) => q.id === id)!;
    if (p.kind === 'dew') return;
    if (!save.got.includes(id)) save.got.push(id);
    if (p.kind === 'ability') {
      c.hud.skills(sim.skills);
      c.feel.drag(0.12, 2.1);
      c.stage.focus = { x: p.x, y: p.y, k: 0.55, h: 480 };
      c.snd.tone(1400, 0.2);
      void c.hud.gift(p.ability!).then(() => {
        c.stage.focus = null;
        c.snd.tone(18000, 0.3);
      });
    } else if (p.kind === 'seed') {
      const n = seedsIn(save.got);
      c.hud.seeds(n);
      const a = sim.actors[0];
      const max = petalsFor(save, c.set.gentle);
      if (max > a.maxHp) {
        a.maxHp = max;
        a.hp = max;
        this.say('빛씨앗 셋이 모여 꽃잎이 한 장 늘었다.');
      } else this.say(`빛씨앗을 찾았다. ${3 - (n % 3)}개 더 모으면 꽃잎이 자란다.`);
    }
    writeSave(save);
  }

  private world(dt: number) {
    const { c, sim, save } = this;
    const a = sim.actors[0],
      L = sim.L;
    if ((this.dirty -= dt) < 0 && this.dirty > -1) {
      this.dirty = -9;
      writeSave(save);
    }
    if (this.deadT >= 0) {
      if (this.deadT === 0) this.lead.gather(a.x, a.y);
      this.deadT += dt;
      if (this.deadT > 0.62 && !this.home) {
        const [x, y] = this.restAt(L, save.shrine);
        const d = Math.hypot(x - a.x, y - a.y);
        const far = d > 2100;
        this.home = { x, y, far };
        // A long way home is shown only as a departure. The cut hides the rest.
        if (far) this.lead.carry(a.x + ((x - a.x) / d) * 700, a.y + ((y - a.y) / d) * 420 - 60, 0.34);
        else this.lead.carry(x, y, Math.max(0.3, Math.min(0.72, d / 2300)));
        c.stage.creatures.leave = true;
        c.hud.bossBar(null);
      }
      c.hud.ask(null);
      return;
    }
    if (a.dead) return;
    // -- rest
    const s = L.shrines.find((q) => Math.abs(q.x - a.x) < 74 && a.y < q.y + 10 && a.y > q.y - 120);
    if (s && a.ground) {
      if (this.near !== s.id) {
        this.near = s.id;
        const fresh = save.shrine !== s.id;
        save.shrine = s.id;
        const known = `${L.id}/${s.id}`;
        if (!save.shrines.includes(known)) save.shrines.push(known);
        writeSave(save);
        if (a.hp < a.maxHp || fresh) {
          a.hp = a.maxHp;
          c.stage.fx.put('ring', s.x, s.y - 60, { s0: 0.4, s1: 3, life: 0.9, tint: c.stage.pal.glow });
          c.stage.fx.burst('dot', s.x, s.y - 50, 20, 170, { from: -Math.PI / 2, spread: 3, g: -60, life: 1.3, s0: 0.4, tint: c.stage.pal.spark });
          [2, 4, 7].forEach((n, i) => c.snd.note(n, 0.15, 1.4, i * 0.12));
        }
        if (fresh) c.hud.region(s.name, '여기서 다시 시작합니다');
      }
      const [x, y] = c.stage.screen(s.x, s.y - 142);
      c.hud.ask('꿈꾸기', x, y);
    } else {
      if (!s) this.near = '';
      c.hud.ask(null);
    }
    // -- doors to other places
    for (const p of L.portals) {
      // The way onward opens with the forest: when the wave of light has reached the gate and the eye is back on the cat.
      if (p.at === 'start' && sim.boss && (c.stage.focus || !c.stage.awake(p.x + p.w / 2, p.y + p.h / 2))) continue;
      if (a.x > p.x && a.x < p.x + p.w && a.y > p.y && a.y < p.y + p.h) {
        void this.travel(p.to, p.at, L.id);
        return;
      }
    }
    // -- guardian
    const b = sim.boss;
    if (b && L.boss && !sim.bossOn && b.hp > 0) this.approach(b, L.boss, dt);
    if (this.bossT > 0) {
      this.bossT -= dt;
      if (this.bossT <= 0) {
        sim.bossOn = false;
        c.hud.bossBar(null);
        this.say(BOSS_END[b!.k], 4);
        c.snd.play(SONGS[L.id], 3);
        c.stage.awaken(b!.x, L.boss!.floor);
        c.stage.focus = { x: b!.x, y: L.boss!.floor - 200, k: 0.5, h: 1010 };
        const visit = this.visit;
        void wait(3400).then(() => visit === this.visit && (c.stage.focus = null));
        c.snd.fxPlay('echo_bell', 0.5, 0.75, 0, 0.8);
        [0, 2, 4, 7, 9, 12].forEach((n, i) => c.snd.note(n, 0.1, 2.6, 0.2 + i * 0.22));
      }
    }
    // -- lessons in the world
    const list = [];
    for (const h of L.hints) {
      const id = `${L.id}:${h.key}`;
      if (save.seen.includes(id) || Math.hypot(h.x - a.x, (h.y - a.y) * 0.8) > h.r) continue;
      if (h.key in sim.skills && !sim.skills[h.key as 'dash']) continue;
      if (this.understood(h.key)) {
        save.seen.push(id);
        continue;
      }
      list.push({ id, x: h.x, y: h.y - 74, key: h.key, text: h.text });
    }
    c.hud.teach(list, c.stage, a);
    for (const n of L.notes)
      if (Math.hypot(n.x - a.x, n.y - a.y) < n.r && !this.told.has(n.id)) {
        this.told.add(n.id);
        if (NOTES[n.id]) this.say(NOTES[n.id]);
        if (n.id === 'letgo') this.lead.letGo(L.shrines[0].x + 20, L.shrines[0].y - 150);
      }
    // -- a place of rest is safe: nothing thrown at the cat reaches it there
    for (const q of L.shrines) {
      if (Math.abs(q.x - a.x) > 900) continue;
      sim.shots = sim.shots.filter((s) => {
        if (s.own === 1 || s.k > 1 || Math.hypot(s.x - q.x, s.y - (q.y - 50)) > 165) return true;
        c.stage.fx.burst('dot', s.x, s.y, 5, 120, { life: 0.4, s0: 0.3, tint: c.stage.pal.spark });
        return false;
      });
    }
  }
  /**
   * The first time, the place holds its breath: the music sinks, the ground trembles, the frame looks where something is about
   * to be. A cat that comes back after a fall is spared the wait.
   */
  /** A guardian is met only once with the forest holding its breath. Later visits begin at once. */
  private approach(b: Boss, A: NonNullable<Level['boss']>, dt: number) {
    const { c, sim, save } = this;
    const a = sim.actors[0];
    // Once the trembling has begun, running on to the far end does not end it. Only turning back does.
    const inside = a.x > A.x0 + 150 && (a.x < A.x1 - 60 || this.hold >= 0) && a.y > A.ceil;
    const met = 'met:' + b.k;
    if (!inside) {
      // Whoever turns back at the threshold leaves the trembling behind.
      if (this.hold >= 0) this.calm();
      return;
    }
    if (this.hold < 0) {
      this.hold = save.seen.includes(met) ? 9 : 0;
      if (!this.hold) {
        c.snd.tone(340, 0.7);
        c.hud.hushWhisper();
        c.stage.focus = { x: (A.x0 + A.x1) / 2 + (b.x - (A.x0 + A.x1) / 2) * 0.6, y: A.floor - 250, k: 0.5, h: 860 };
      }
    }
    this.hold += dt;
    if (this.hold < 1.5) {
      const u = this.hold / 1.5;
      c.stage.shake(0.8 + u * 3, 0.12);
      if (Math.random() < dt * (12 + u * 50)) {
        const x = c.stage.cam.x + (Math.random() - 0.5) * c.stage.viewW,
          y = c.stage.cam.y - c.stage.viewH / 2 + 10;
        const grit = Math.random() < 0.5;
        c.stage.fx.put(grit ? 'shard' : 'smoke', x, y, { add: false, vx: (Math.random() - 0.5) * 40, vy: 60 + Math.random() * 90, g: grit ? 700 : 60, vr: 5, life: 1.3, s0: grit ? 0.22 : 0.2, s1: grit ? 0.14 : 0.7, a: grit ? 0.9 : 0.3, tint: 0xa9b8b4 });
      }
      if ((this.dread -= dt) < 0) {
        this.dread = 0.62 - u * 0.24;
        c.snd.thump(74, 32, 0.34, 0.36 + u * 0.4);
      }
      return;
    }
    if (!save.seen.includes(met)) save.seen.push(met);
    this.calm();
    sim.bossOn = true;
    c.snd.play('boss', 0.35);
    c.hud.region(BOSS_NAME[b.k], '', true, true);
    const n = this.falls.get(b.k) ?? 0;
    const lines = BOSS_LINE[b.k];
    if (n > 0) this.say(lines[(n - 1) % lines.length], 6);
  }
  private calm() {
    this.hold = -1;
    this.c.stage.focus = null;
    this.c.snd.tone(18000, 0.12);
  }
  private understood(key: string) {
    const n = this.count;
    if (key === 'move') return Math.abs(this.sim.actors[0].x - this.sim.L.spawn[0]) > 260;
    if (key === 'jump') return (n.jump ?? 0) >= 2;
    if (key === 'hold') return this.sim.actors[0].jumpHold > 0.55 && this.sim.actors[0].airT > 0.2;
    if (key === 'attack') return (n.swing ?? 0) >= 3;
    if (key === 'wall') return (n.walljump ?? 0) >= 3;
    if (key === 'double') return (n.double ?? 0) >= 2;
    if (key === 'bash') return (n.bash ?? 0) >= 2;
    if (key === 'dash') return (n.dash ?? 0) >= 2;
    return false;
  }
  private bossHud(dt: number) {
    const { sim, c } = this;
    const b = sim.boss;
    // Its name is said once, large. The bar comes with the roar.
    if (!b || !sim.bossOn || b.st === 0) return;
    this.patternT -= dt;
    const note = b.hp <= 0 ? '' : b.open ? '빈틈' : this.patternT > 0 ? this.pattern : b.k === 'husk' && b.mem !== 0 ? '껍질이 외운 쪽은 막힌다' : '';
    c.hud.bossBar(BOSS_NAME[b.k], b.hp / b.maxHp, note, b.open);
  }

  async travel(to: string, at: string, from: string) {
    this.busy = true;
    const { save } = this;
    let visit = this.visit;
    await veil(true, 420);
    if (visit !== this.visit) return;
    if (to === 'exam') {
      save.shrine = 'spire-1';
      writeSave(save);
      this.hooks.exam();
      return;
    }
    const first = at === 'start' && !save.seen.includes('sleep:' + from) && save.bosses.length > 0;
    if (first) {
      save.seen.push('sleep:' + from);
      save.region = to;
      save.shrine = 'start';
      writeSave(save);
      await this.hooks.sleep(from, to);
    }
    visit = this.visit;
    await wait(60);
    if (visit === this.visit) await this.enter(to, at);
  }
  /** Fast travel between resting places. */
  async jumpTo(region: string, shrine: string) {
    this.busy = true;
    const visit = this.visit;
    await veil(true, 420);
    if (visit !== this.visit) return;
    this.save.shrine = shrine;
    await this.enter(region, shrine, region !== this.sim.L.id);
  }

  use() {
    if (!this.busy && this.near && !this.c.input.muted) this.hooks.dream(this.near);
  }
  leave() {
    this.visit++;
    this.busy = true;
    writeSave(this.save);
    this.c.hud.show(false);
    this.c.hud.teach([], this.c.stage);
    this.c.hud.ask(null);
    this.c.hud.bossBar(null);
    this.c.hud.hushWhisper();
    this.c.stage.focus = null;
    this.c.stage.guide.hide();
    this.opening = null;
    this.c.hud.tale(null, null);
  }
  get level(): Level {
    return this.sim.L;
  }
  static patterns = PATTERN_NAME;
}
