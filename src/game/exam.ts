import type { Dreamer } from '../ai/dreamer';
import { headOf } from '../ai/learn';
import { encode, imagine, Net, policy, sense, SENSE, Z } from '../ai/net';
import { newTrace, Watch } from '../ai/hand';
import { isJump, N_ACT, readAction, HOLD } from '../ai/actions';
import { observe } from '../ai/obs';
import { BOSS_NAME, bossArena } from '../core/arena';
import { GATE_KINDS, GATE_NAME, GATE_NEEDS, makeCourse, passed, type Course, type GateKind } from '../core/course';
import type { Ability } from '../core/level';
import { clamp, lerp } from '../core/math';
import { DT, newActor, noInput, Sim, type Inp, type Snap } from '../core/sim';
import { Runner, veil, wait, type Ctx, type Scene } from './loop';
import { writeSave, type Report, type SaveData } from './save';
import { petalsFor } from './journey';
import { Futures, Pilot } from './solo';
import { BOSS_END, BOSS_LINE } from './story';
import { josa } from './dream';

const ALL: Ability[] = ['double', 'wall', 'bash', 'dash'];

/** Letting go. The cat runs seven gates with nothing but what it was shown. */
export class Exam implements Scene {
  private course!: Course;
  private sim!: Sim;
  private run!: Runner;
  private cat!: Pilot;
  private lines!: Futures;
  private gate = 0;
  private root!: Snap;
  private fails = 0;
  /** Falls at this gate so far. */
  private tried = 0;
  falls = 0;
  /** Times the mist took the cat since it last started this gate. */
  private slips = 0;
  /** Gates the player chose to walk around. */
  skipped = 0;
  private mode: 'wait' | 'run' | 'down' | 'choice' | 'teach' | 'think' | 'done' = 'wait';
  private t = 0;
  private inp = noInput();
  private box = document.getElementById('exam')!;
  private win: Inp[] = [];
  private obs: Float32Array | null = null;
  private held = false;
  private shown: { obs: Float32Array; act: number }[] = [];
  private fast = false;
  private gone = false;
  /** How often the player fell while showing this gate. */
  private lead = 0;
  /** What the report will say. The cat is counted exactly the way the player was. */
  readonly report: Report = { gates: GATE_KINDS.map((kind) => ({ kind, falls: 0, sec: 0, helped: false, skipped: false })), cat: newTrace() };
  private watch = new Watch(this.report.cat);
  private finish!: (ok: boolean) => void;
  readonly over: Promise<boolean>;

  /**
   * A rehearsal can be taken at any time, from a shrine or from the title. The journey does not notice it, and what the cat
   * learns on the way stays. Without a journey there is nothing to write down either.
   */
  constructor(readonly c: Ctx, readonly dreamer: Dreamer, readonly save: SaveData, readonly trial = false, readonly known = true) {
    this.over = new Promise((ok) => (this.finish = ok));
  }
  private write() {
    if (this.known) writeSave(this.save);
  }
  async begin() {
    const { c } = this;
    await c.art.biome('spire');
    if (this.gone) return;
    this.course = makeCourse(410 + (Date.now() % 9000), GATE_KINDS, (i) => 0.32 + i * 0.075, 'spire', ALL);
    const L = this.course.level;
    this.sim = new Sim(L, 7);
    for (const k of ALL) this.sim.skills[k] = true;
    this.sim.actors = [newActor(L.spawn[0], L.spawn[1], 5)];
    c.stage.load(this.sim);
    this.run = new Runner(c, this.sim);
    this.run.onEvent = (e) => {
      if (this.mode === 'run') this.watch.event(e, this.sim);
      if (e.t === 'fallen' && this.mode === 'run') this.slip();
      if (e.t === 'dead') this.down();
    };
    this.cat = new Pilot(this.dreamer.net!);
    this.cat.onAct = (act) => this.watch.move(act, this.sim);
    this.lines = new Futures(c.stage);
    this.root = this.sim.save();
    c.hud.show(true);
    c.hud.root.classList.add('watch');
    c.hud.thread.hide();
    c.hud.skills(this.sim.skills);
    c.snd.play('spire');
    c.snd.tone(18000);
    this.box.hidden = false;
    // The name of the first gate waits until the title above the road is gone.
    this.box.className = 'exam hush';
    this.header();
    await veil(false, 700);
    if (this.gone) return;
    if (this.trial) c.hud.region('일곱 관문 시험', '지금까지 배운 것만으로 혼자 달립니다', true);
    else c.hud.region('손을 놓는 시험', '이제 고양이 혼자 달립니다', true);
    this.t = 0;
  }
  private get kind() {
    return this.course.gates[this.gate].kind;
  }
  private header() {
    const k = this.kind,
      n = this.save.taught[k];
    this.box.innerHTML = `<div class="seven" role="img" aria-label="일곱 관문 가운데 ${this.gate}곳 통과">${GATE_KINDS.map((_, i) => `<i class="${i < this.gate ? 'yes' : i === this.gate ? 'now' : ''}"></i>`).join('')}</div><p>${GATE_NAME[k]}</p><small>${k === 'mix' ? '배운 것을 모두 이어서' : n ? `네가 ${n}번 보여 줬다` : '한 번도 보여 준 적이 없다'}</small>`;
  }
  /** Into the mist and back. The cat tries something else at once, and three in a row are enough to stop and think. */
  private slip() {
    this.falls++;
    this.report.gates[this.gate].falls++;
    this.slips++;
    this.cat.mind.daring = Math.min(0.5, (this.tried + this.slips) * 0.12);
    const a = this.sim.actors[0];
    if (this.slips < 3 && a.hp > 0) return;
    a.dead = true;
    this.down(false);
  }
  private down(count = true) {
    if (this.mode === 'down') return;
    this.lead = this.mode === 'teach' ? this.lead + 1 : 0;
    this.mode = 'down';
    this.t = 0;
    // Only what the cat does alone counts.
    if (this.lead) return;
    this.fails++;
    this.tried++;
    if (count) {
      this.falls++;
      this.report.gates[this.gate].falls++;
    }
  }
  private again(teach = false) {
    const { sim } = this;
    this.slips = 0;
    sim.load(this.root);
    const g = this.course.gates[this.gate];
    const a = sim.actors[0];
    Object.assign(a, newActor(g.start[0] + (teach ? 0 : (Math.random() - 0.5) * 50), g.start[1], 5));
    sim.way = g.way0;
    this.cat.reset(sim);
    this.cat.mind.daring = Math.min(0.5, this.tried * 0.12);
    this.run.reset();
    this.c.stage.fx.put('ring', a.x, a.y, { s0: 1.6, s1: 0.2, life: 0.5, tint: 0xffe6a4 });
    this.c.snd.note(3, 0.2, 1);
  }

  update(dt: number) {
    if (!this.run || this.mode === 'done') return;
    const { c, sim } = this;
    const a = sim.actors[0];
    this.t += dt;
    this.run.speed = this.fast && this.mode === 'run' ? 2.2 : 1;
    c.input.aimFrom = this.mode === 'teach' && a.bashT >= 0 ? c.stage.screen(...c.stage.bashAt(sim, a)) : null;
    const slow = this.run.run(dt, () => this.step());
    if (this.mode === 'wait' && this.t > 3) {
      this.mode = 'run';
      this.box.classList.remove('hush');
    }
    if (this.mode === 'down' && this.t > 1.1) {
      if (this.lead && this.lead < 3) this.show();
      else if (this.lead || this.fails >= 2) this.offer();
      else {
        this.again();
        this.mode = 'run';
      }
    }
    const g = this.course.gates[this.gate];
    if ((this.mode === 'run' || this.mode === 'teach') && !a.dead) {
      if (passed(g, sim.way, a)) this.through();
      else if (this.mode === 'run' && this.cat.still > 6) {
        a.dead = true;
        this.down();
      }
    }
    const p = this.run.posed[0];
    c.stage.follow(sim, p.x, p.y, dt);
    c.stage.frame(sim, dt, slow, this.run.posed);
    c.feel.motion(sim, dt * slow);
    this.lines.frame(this.cat, dt, this.mode === 'run');
    c.hud.life(a.hp, a.maxHp, a.breath);
    // The touch buttons come back while the player is showing the way.
    c.hud.root.classList.toggle('watch', this.mode !== 'teach');
    c.hud.frame(dt, c.stage.lowness(sim));
    if (this.mode === 'run') c.hud.ask(this.fast ? '천천히 보기' : '빨리 보기', c.stage.cam.w - 92, c.stage.cam.h - 22);
    else if (this.mode !== 'choice') c.hud.ask(null);
  }
  private step() {
    const { sim } = this;
    if (this.mode === 'teach') {
      const a = sim.actors[0];
      const i = this.c.input.step(this.inp);
      if (a.bashT < 0 && !this.win.length) this.obs = observe(sim, 0, this.held);
      if (a.bashT < 0 || i.bash) this.win.push({ ...i });
      sim.step([i]);
      if (this.win.length >= HOLD && a.bashT < 0 && this.obs) {
        const act = readAction(this.win);
        if (act) this.shown.push({ obs: this.obs, act });
        this.held = isJump(act);
        this.win = [];
      }
    } else {
      if (this.mode === 'run') this.report.gates[this.gate].sec += DT;
      sim.step([this.mode === 'run' ? this.cat.drive(sim) : noInput()]);
    }
  }
  private through() {
    const { c, sim } = this;
    if (this.mode === 'teach') return void this.taught();
    const { falls: fell, skipped } = this.report.gates[this.gate];
    if (!skipped) c.hud.whisper(fell ? `${fell}번 넘어지고 건넜다` : '한 번에 건넜다', 1.2);
    this.gate++;
    this.fails = this.tried = this.slips = 0;
    this.cat.mind.daring = 0;
    const a = sim.actors[0];
    a.hp = a.maxHp;
    c.stage.fx.put('ring', a.x, a.y, { s0: 0.4, s1: 3, life: 0.9, tint: 0xffe6a4 });
    c.stage.fx.burst('dot', a.x, a.y, 26, 240, { from: -Math.PI / 2, spread: 2.6, g: 160, life: 1.2, s0: 0.45, tint: 0xffe6a4 });
    [4, 6, 9].forEach((n, i) => c.snd.note(n, 0.2, 1.5, i * 0.1));
    if (this.gate >= this.course.gates.length) {
      this.gate = this.course.gates.length - 1;
      this.mode = 'done';
      void this.pass();
      return;
    }
    this.root = sim.save();
    this.cat.still = 0;
    this.header();
  }
  /** Leaves a rehearsal half way. Nothing is written down. */
  quit() {
    this.mode = 'done';
    this.finish(false);
  }
  private async pass() {
    this.box.hidden = true;
    if (this.trial) this.save.trial = this.report;
    else {
      this.save.passed = true;
      this.save.falls = this.falls;
      this.save.report = this.report;
    }
    this.write();
    this.c.hud.region('혼자서 해냈다', this.skipped ? `일곱 관문 가운데 ${7 - this.skipped}곳을 건넜다` : this.falls ? `${this.falls}번 넘어지고, ${this.falls}번 다시 일어났다` : '한 번도 넘어지지 않았다', true);
    this.mode = 'wait';
    this.t = -99;
    await wait(3000);
    this.finish(true);
  }
  private offer() {
    this.mode = 'choice';
    const name = GATE_NAME[this.kind];
    // Before the journey has given an ability away, the player may not know it either. Going round comes first then.
    const met = GATE_NEEDS[this.kind].every((k) => this.save.got.some((g) => g.endsWith(':' + k)));
    const show = { label: '직접 보여 주기', main: met, note: met ? '이 관문을 네가 건너면 고양이가 다시 배웁니다' : '여정에서 아직 얻지 않은 능력이 필요해요', run: () => { this.c.panel.close(); this.lead = 0; this.show(); this.c.hud.whisper('끝까지 건너가 보자.'); } };
    const round = { label: '이 관문은 돌아가기', main: !met, note: '건너지 못한 관문으로 남습니다', run: () => { this.c.panel.close(); this.around(); } };
    this.c.panel.show({
      title: '고양이가 멈칫합니다', text: met ? `${josa(name, '이', '가')} 아직 어려운가 봐요. 한 번 더 보여 주면 바로 떠올릴 수 있어요.` : `${josa(name, '은', '는')} 아직 함께 배우지 않았어요. 여정을 더 걸으면 이 관문도 건널 수 있습니다.`,
      items: [
        ...(met ? [show, ...(this.trial || this.tried >= 4 ? [round] : [])] : [round, show]),
        { label: '믿고 지켜보기', run: () => { this.c.panel.close(); this.fails = 0; this.again(); this.mode = 'run'; } },
      ],
      back: () => { this.c.panel.close(); this.fails = 0; this.again(); this.mode = 'run'; },
    });
  }
  private show() {
    this.again(true);
    this.shown = [];
    this.win = [];
    this.obs = null;
    this.held = false;
    this.mode = 'teach';
  }
  private around() {
    const { sim } = this;
    const g = this.course.gates[this.gate];
    this.again();
    Object.assign(sim.actors[0], newActor(g.goal[0], g.goal[1] - 6, 5));
    sim.way = g.way1;
    this.skipped++;
    this.report.gates[this.gate].skipped = true;
    this.run.reset();
    this.mode = 'run';
    // Going round is a promise: it does not wait for the cat to stand still at the far side first.
    this.through();
  }
  private async taught() {
    this.mode = 'think';
    const k = this.kind;
    this.save.taught[k]++;
    this.report.gates[this.gate].helped = true;
    this.save.shown += this.shown.length;
    this.write();
    for (const s of this.shown) this.dreamer.show(s.obs, s.act, k);
    this.dreamer.want({ [k]: (this.dreamer.ways[k] ?? 0) + 6 }, {}, this.save.hand);
    const tell = this.box.querySelector('small')!;
    tell.textContent = '방금 본 것을 되새기는 중';
    const n = await this.dreamer.dream(k, 8, () => {}, 6);
    if (this.gone) return;
    this.header();
    this.box.querySelector('small')!.textContent = `처음 보는 길 ${n.n}곳 중 ${n.before}곳에서 ${n.after}곳으로`;
    this.fails = 0;
    this.again();
    this.mode = 'run';
  }
  use() {
    if (this.mode === 'run') this.fast = !this.fast;
  }
  leave() {
    this.gone = true;
    this.mode = 'done';
    this.lines?.destroy();
    this.box.hidden = true;
    this.c.hud.root.classList.remove('watch');
    this.c.hud.ask(null);
    this.c.hud.show(false);
    this.c.input.aimFrom = null;
  }
}

/** The last guardian sees with the cat's own eyes: it imagines what you will do and strikes there. */
export function oracleSight(sim: Sim, net: Net) {
  const z = new Float32Array(Z),
    n = new Float32Array(Z),
    s = new Float32Array(SENSE),
    p = new Float32Array(N_ACT);
  return (who: number, ahead: number) => {
    const a = sim.actors[who];
    encode(net, observe(sim, who, a.jumpHold > 0), z);
    let x = a.x,
      y = a.y,
      vx = a.vx;
    // The first guess is the habit of the body: people keep running the way they run.
    let act = a.vy < -60 ? (vx > 60 ? 3 : vx < -60 ? 4 : 5) : vx > 60 ? 1 : vx < -60 ? 2 : 0;
    const k = Math.max(1, Math.round(ahead / 0.1));
    for (let i = 0; i < k; i++) {
      imagine(net, z, [act], 1, n);
      sense(net, n, 1, s);
      x += s[2] * 60;
      y += s[3] * 60;
      z.set(n);
      if (act >= 3) {
        policy(net, z, 1, p);
        act = vx > 60 ? 1 : vx < -60 ? 2 : 0;
      }
    }
    return { x, y };
  };
}

/** Two bodies, one fight. If one falls the other holds on until it can stand again. */
export class LastHall implements Scene {
  private sim!: Sim;
  private run!: Runner;
  private cat!: Pilot;
  private inp = noInput();
  private rise = [0, 0];
  private t = 0;
  private state: 'intro' | 'fight' | 'lost' | 'won' = 'intro';
  private tries = 0;
  private open = false;
  /** What the player is: 0 still the light, 1 a golden cat, 2 the light again. */
  private shape = 0;
  private gone = false;
  private finish!: () => void;
  readonly over: Promise<void>;
  constructor(readonly c: Ctx, readonly dreamer: Dreamer, readonly save: SaveData) {
    this.over = new Promise((ok) => (this.finish = ok));
  }
  async begin() {
    const { c } = this;
    await c.art.biome('spire', 'oracle');
    if (this.gone) return;
    const L = bossArena('oracle');
    const sim = (this.sim = new Sim(L, (Date.now() & 0xffff) + 3));
    for (const k of ALL) sim.skills[k] = true;
    const max = petalsFor(this.save, c.set.gentle);
    sim.actors = [newActor(L.spawn[0] + 60, L.spawn[1], max), newActor(L.spawn[0] - 60, L.spawn[1], 5)];
    sim.foresee = oracleSight(sim, new Net(this.dreamer.net!.flat));
    c.stage.load(sim);
    c.stage.spirit(0);
    const { guide, cats } = c.stage;
    this.shape = this.tries ? 1 : 0;
    cats[0].root.visible = this.shape === 1;
    guide.hide();
    if (!this.shape) {
      guide.want = 1;
      guide.place(sim.actors[1].x + 52, sim.actors[1].y - 48);
    }
    this.run = new Runner(c, sim);
    this.run.onEvent = (e) => this.on(e);
    this.cat = new Pilot(this.dreamer.net!, 1);
    c.hud.show(true);
    c.hud.thread.hide();
    c.hud.skills(sim.skills);
    this.state = 'intro';
    this.t = 0;
    this.rise = [0, 0];
    c.snd.play('boss', 0.6);
    await veil(false, 700);
    if (this.gone) return;
    c.hud.region(BOSS_NAME.oracle, this.tries ? '' : '이번에는 둘이 함께 싸운다. 금빛이 너다.', this.tries > 0);
    if (this.tries) c.hud.whisper(BOSS_LINE.oracle[(this.tries - 1) % 2], 6);
  }
  /** The light that led the way here takes a shape of its own, and gives it back once the work is done. */
  private light(dt: number) {
    const { guide, cats } = this.c.stage;
    const [me, cat] = this.sim.actors;
    if (this.state === 'intro' && this.shape === 0) {
      const u = clamp((this.t - 1) / 0.9, 0, 1),
        e = u * u * (3 - 2 * u),
        up = Math.sin(u * Math.PI);
      const x = lerp(cat.x + 52, me.x, e) + up * 46,
        y = lerp(cat.y - 48, me.y - 4, e) - up * 78;
      if (u > 0) guide.ride(x, y, dt);
      guide.frame(dt, u > 0);
      if (u < 1) return;
      this.turn(me.x, me.y);
      this.shape = 1;
      cats[0].root.visible = true;
      cats[0].hitFlash(1);
      guide.want = 0;
    } else if (this.state === 'won' && this.t > 3.4) {
      if (this.shape === 1) {
        this.turn(me.x, me.y);
        this.shape = 2;
        cats[0].root.visible = false;
        guide.place(me.x, me.y - 8);
        guide.want = 1;
      }
      // Once around the cat, then up and away.
      const v = this.t - 3.4,
        q = Math.PI + v * 3.1;
      guide.pull = v < 2.2 ? 30 : 5;
      guide.tx = cat.x + Math.cos(q) * (v < 2.2 ? 66 : 30);
      guide.ty = cat.y - (v < 2.2 ? 46 - Math.sin(q) * 24 : 520);
      if (v > 3.3) guide.want = 0;
      guide.frame(dt, false);
    } else if (guide.root.visible) guide.frame(dt, false);
  }
  private turn(x: number, y: number) {
    const { stage, snd } = this.c;
    stage.guide.pulse(2);
    stage.bendAt(x, y, 420, 0.01, 0.8, 0xffe3a1);
    stage.fx.put('glow', x, y, { s0: 1.2, s1: 4.2, life: 0.8, a: 0.8, tint: 0xffe2a6 });
    stage.fx.burst('petal', x, y, 18, 200, { drag: 1.5, g: 30, vr: 3, life: 1.7, s0: 0.55, s1: 0.1, tint: 0xfff0c8 });
    snd.fxPlay('echo_bell', 0.5, 1, 0, 0.7);
    [5, 7, 10, 12].forEach((n, i) => snd.note(n, 0.12, 2, i * 0.09));
  }
  private on(e: { t: string; x: number; y: number; who?: number; b?: number }) {
    const { c } = this;
    if (e.t === 'foresee-miss' && !this.open) c.hud.whisper(`예측이 빗나갔다. ${e.b ?? 1} / 3`, 1.2);
    if (e.t === 'dead' && this.state === 'fight') {
      this.rise[e.who ?? 0] = 6;
      c.hud.whisper(e.who ? '고양이가 쓰러졌다. 잠시만 버티자.' : '네가 쓰러졌다. 고양이가 버티고 있다.', 3.4);
    }
    if (e.t === 'boss-down') {
      this.state = 'won';
      this.t = 0;
      // Whoever lies on the ground gets up for the last picture.
      this.rise = this.rise.map((r) => Math.min(r, 0.8));
      c.hud.whisper(BOSS_END.oracle, 4);
    }
  }
  update(dt: number) {
    if (!this.run) return;
    const { c, sim } = this;
    const [me, cat] = sim.actors;
    this.t += dt;
    if (this.state === 'intro' && this.t > (this.tries ? 2.4 : 3.2)) {
      this.state = 'fight';
      sim.bossOn = true;
    }
    this.light(dt);
    c.input.aimFrom = me.bashT >= 0 ? c.stage.screen(...c.stage.bashAt(sim, me)) : null;
    const slow = this.run.run(dt, () => {
      const i = this.c.input.step(this.inp);
      if (me.dead || this.shape !== 1) Object.assign(i, noInput());
      sim.step([i, cat.dead || this.state !== 'fight' ? noInput() : this.cat.drive(sim)]);
    });
    if (this.state === 'fight' && me.dead && cat.dead) {
      this.state = 'lost';
      this.t = 0;
      this.save.deaths++;
    }
    if (this.state === 'fight' || this.state === 'won') {
      sim.actors.forEach((a, i) => {
        if (!a.dead) return;
        this.rise[i] -= dt;
        if (this.rise[i] > 0) return;
        const other = sim.actors[1 - i];
        if (other.dead && this.state === 'fight') return;
        const max = a.maxHp;
        Object.assign(a, newActor(other.x - other.face * 40, other.y - 20, max));
        a.hp = 3;
        a.inv = 2;
        this.run.reset();
        c.stage.fx.put('ring', a.x, a.y, { s0: 1.8, s1: 0.2, life: 0.6, tint: i ? 0x9df5ea : 0xffe6a4 });
        c.snd.note(6, 0.25, 1.4);
      });
    }
    if (this.state === 'lost' && this.t > 1.8) {
      this.state = 'intro';
      this.t = -9;
      this.tries++;
      void veil(true, 420).then(() => (this.gone ? undefined : this.begin()));
    }
    if (this.state === 'won' && this.t > 7.4) {
      this.state = 'intro';
      this.t = -1e9;
      this.finish();
    }
    const b = sim.boss!;
    this.open = b.open;
    const p = this.run.posed[(me.dead && !cat.dead) || this.shape === 2 ? 1 : 0];
    c.stage.follow(sim, p.x, p.y, dt);
    c.stage.frame(sim, dt, slow, this.run.posed);
    if (this.shape === 1) c.feel.motion(sim, dt * slow);
    c.hud.life(me.hp, me.maxHp, me.breath);
    if (this.state === 'fight' && b.st) c.hud.bossBar(BOSS_NAME.oracle, b.hp / b.maxHp, b.open && b.hp > 0 ? '빈틈' : '', !!b.open);
    else c.hud.bossBar(null);
    c.hud.frame(dt, c.stage.lowness(sim));
  }
  leave() {
    this.gone = true;
    this.c.stage.guide.hide();
    this.c.hud.bossBar(null);
    this.c.hud.show(false);
    this.c.input.aimFrom = null;
  }
}
export { headOf };
export type { GateKind };
