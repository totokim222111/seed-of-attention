import type { GateKind } from '../core/course';
import { BOSS_NAME } from '../core/arena';
import type { Level } from '../core/level';
import { Watch } from '../ai/hand';
import { HOLD, isJump, readAction } from '../ai/actions';
import { observe } from '../ai/obs';
import { REGIONS, regionById } from '../data/regions';
import { newActor, noInput, Sim, type Ev, type Inp } from '../core/sim';
import { PATTERN_NAME } from '../core/boss';
import { Runner, veil, wait, type Ctx, type Scene } from './loop';
import { writeSave, type SaveData } from './save';
import type { Song } from './sound';
import { BOSS_END, BOSS_LINE, NOTES } from './story';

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
  private idle = 0;
  private wayMark = 0;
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
  private bossT = 0;
  private dirty = 0;
  /** Rises with every arrival and departure. Work that began in an earlier visit stops when it wakes up. */
  private visit = 0;

  constructor(readonly c: Ctx, readonly save: SaveData, readonly hooks: JourneyHooks) {
    this.watch = new Watch(save.hand);
  }

  async enter(id: string, at: string, title = true) {
    this.busy = true;
    const visit = ++this.visit;
    const { c, save } = this;
    const region = regionById(id) ?? REGIONS[0];
    const L = region.make();
    await c.art.biome(L.biome, L.boss?.kind);
    if (visit !== this.visit) return;
    const sim = (this.sim = new Sim(L, (Date.now() & 0xffff) + 1));
    sim.loose = true;
    sim.got = save.got.filter((g) => L.pickups.some((p) => p.id === g));
    for (const r of REGIONS) if (r.ability && save.got.includes(`${r.id}:${r.ability}`)) sim.skills[r.ability] = true;
    L.doors.forEach((d, i) => save.doors.includes(d.id) && (sim.doors[i] = 1));
    L.bells.forEach((_, i) => save.bells.includes(`${id}:${i}`) && (sim.bells[i] = 1));
    if (sim.boss && save.bosses.includes(sim.boss.k)) {
      sim.boss.hp = 0;
      c.stage.creatures.bossGone = 1;
    }
    let [x, y] = L.spawn;
    let face = 1;
    const shrine = L.shrines.find((s) => s.id === at);
    if (shrine) [x, y] = [shrine.x + 46, shrine.y - 20];
    else if (at === 'end') {
      const p = L.portals.filter((q) => q.at === 'start').pop();
      if (p) {
        x = p.x - 90;
        y = p.y + p.h - 40;
        face = -1;
      }
    }
    const max = petalsFor(save, c.set.gentle);
    const a = newActor(x, y, max);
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
    this.wayMark = sim.way;
    save.region = id;
    if (!shrine) save.shrine = at;
    writeSave(save);
    c.stage.load(sim);
    if (sim.boss && sim.boss.hp <= 0) c.stage.creatures.bossGone = 1;
    this.run = new Runner(c, sim);
    this.run.onEvent = (e) => this.on(e);
    this.deadT = -1;
    this.near = shrine ? shrine.id : '';
    this.pending = [];
    this.win = [];
    this.winObs = null;
    c.hud.show(true);
    c.hud.bossBar(null);
    c.hud.skills(sim.skills);
    c.hud.prepareMap(L);
    c.hud.life(a.hp, a.maxHp, a.breath);
    c.snd.play(SONGS[id] ?? 'pond');
    c.snd.tone(18000);
    c.input.clear();
    this.busy = false;
    await veil(false, 600);
    if (title && visit === this.visit) c.hud.region(region.name, region.about);
  }

  update(dt: number) {
    const { c, sim } = this;
    if (this.busy || !sim) {
      if (this.run && c.stage.L === this.sim.L) c.stage.frame(this.sim, dt, 0.6, this.run.posed);
      return;
    }
    const a = sim.actors[0];
    c.input.aimFrom = a.bashT >= 0 ? c.stage.screen(...c.stage.bashAt(sim, a)) : null;
    const slow = this.run.run(dt, () => this.step());
    this.save.time += dt;
    this.world(dt);
    const p = this.run.posed[0];
    c.stage.follow(sim, p.x, p.y, dt);
    c.stage.frame(sim, dt, slow, this.run.posed);
    c.feel.motion(sim, dt * slow);
    c.hud.life(a.hp, a.maxHp, a.breath);
    this.bossHud(dt);
    c.hud.frame(dt, sim);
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
            c.hud.whisper(e.a! < need ? `종 ${e.a} / ${need}` : '길을 막던 뿌리가 풀렸다.', 1.8);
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
      const a = sim.actors[0];
      const max = petalsFor(save, c.set.gentle);
      if (max > a.maxHp) {
        a.maxHp = max;
        a.hp = max;
        c.hud.whisper('빛씨앗 셋이 모여 꽃잎이 한 장 늘었다.');
      } else c.hud.whisper(`빛씨앗을 찾았다. ${3 - (n % 3)}개 더 모으면 꽃잎이 자란다.`);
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
      this.deadT += dt;
      if (this.deadT > 1.25) {
        this.deadT = -1;
        this.busy = true;
        const visit = this.visit;
        void veil(true, 420).then(() => {
          if (visit === this.visit) void this.enter(save.region, save.shrine, false);
        });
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
      // The way onward opens only after the guardian. Its door stands close behind the arena.
      if (p.at === 'start' && sim.boss && sim.boss.hp > 0) continue;
      if (a.x > p.x && a.x < p.x + p.w && a.y > p.y && a.y < p.y + p.h) {
        void this.travel(p.to, p.at, L.id);
        return;
      }
    }
    // -- guardian
    const b = sim.boss;
    if (b && L.boss && !sim.bossOn && b.hp > 0 && a.x > L.boss.x0 + 150 && a.x < L.boss.x1 - 60 && a.y > L.boss.ceil) {
      sim.bossOn = true;
      c.snd.play('boss', 0.8);
      c.hud.region(BOSS_NAME[b.k], '', true);
      const n = this.falls.get(b.k) ?? 0;
      const lines = BOSS_LINE[b.k];
      if (n > 0) c.hud.whisper(lines[(n - 1) % lines.length], 6);
    }
    if (this.bossT > 0) {
      this.bossT -= dt;
      if (this.bossT <= 0) {
        sim.bossOn = false;
        c.hud.bossBar(null);
        c.hud.whisper(BOSS_END[b!.k], 4);
        c.snd.play(SONGS[L.id], 3);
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
    c.hud.teach(list, c.stage);
    for (const n of L.notes)
      if (Math.hypot(n.x - a.x, n.y - a.y) < n.r && !this.told.has(n.id)) {
        this.told.add(n.id);
        if (NOTES[n.id]) c.hud.whisper(NOTES[n.id]);
      }
    // -- a wisp shows the way only when the player seems lost
    if (sim.way > this.wayMark) {
      this.wayMark = sim.way;
      this.idle = 0;
    } else this.idle += dt;
    c.stage.wispOn = this.idle > 9 && !sim.bossOn;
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
    if (!b || !sim.bossOn) return;
    this.patternT -= dt;
    const note = b.open ? '빈틈' : this.patternT > 0 ? this.pattern : b.k === 'husk' && b.mem !== 0 ? '껍질이 외운 쪽은 막힌다' : '';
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
  }
  get level(): Level {
    return this.sim.L;
  }
  static patterns = PATTERN_NAME;
}
