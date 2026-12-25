import { Graphics } from 'pixi.js';
import { HOLD, actInput } from '../ai/actions';
import type { Dreamer, Night } from '../ai/dreamer';
import { Mind } from '../ai/mind';
import { Net } from '../ai/net';
import { headOf } from '../ai/learn';
import { GATE_NAME, headway, makeCourse, type GateKind } from '../core/course';
import type { Ability, Biome } from '../core/level';
import { Rng } from '../core/math';
import { DT, newActor, noInput, Sim } from '../core/sim';
import { veil, type Ctx, type Scene } from './loop';
import { Hud } from './hud';

const ALL: Ability[] = ['double', 'wall', 'bash', 'dash'];
const SIX = 6;
interface Ghost {
  sim: Sim; mind: Mind; wait: number; tick: number; act: number; held: boolean; done: 0 | 1 | -1; still: number; far: number;
}
const COUNT = ['여섯 중 아무도 못 건넜다', '여섯 중 하나가 건넜다', '여섯 중 둘이 건넜다', '여섯 중 셋이 건넜다', '여섯 중 넷이 건넜다', '여섯 중 다섯이 건넜다', '여섯이 모두 건넜다'];
/** Subject and object particles depend on the last syllable. */
export const josa = (w: string, a: string, b: string) => w + ((w.charCodeAt(w.length - 1) - 0xac00) % 28 > 0 ? a : b);

/** Six sleeping selves try one unseen gate, the light finds ways through, and the same six try again. */
export class Dream implements Scene {
  private sim!: Sim;
  private last = 0;
  private start: [number, number] = [0, 0];
  private ghosts: Ghost[] = [];
  private phase: 'in' | 'before' | 'learn' | 'after' | 'end' | 'out' = 'in';
  private t = 0;
  private acc = 0;
  private night: Night | null = null;
  private seen = 0;
  private thread = new Graphics();
  private grown = 0;
  private goal = 0;
  private spark = 0;
  private marks: HTMLElement;
  private line: HTMLElement;
  private finish!: (n: Night | null) => void;
  readonly over: Promise<Night | null>;
  private know!: (n: Night) => void;
  readonly learned = new Promise<Night>((ok) => (this.know = ok));
  private seed: number;

  constructor(readonly c: Ctx, readonly dreamer: Dreamer, readonly kind: GateKind, readonly shown: number, biome: Biome, readonly like = '꿈속에서 새 길을 찾는 중') {
    this.over = new Promise((ok) => (this.finish = ok));
    const box = document.getElementById('exam')!;
    box.className = 'exam dreamy';
    box.innerHTML = `<p></p><div class="six" aria-hidden="true">${'<i></i>'.repeat(SIX)}</div><small></small>`;
    box.hidden = false;
    this.line = box.querySelector('p')!;
    this.marks = box.querySelector('.six')!;
    this.seed = 700000 + ((Date.now() >> 8) % 90000);
    this.biome = biome;
  }
  private biome: Biome;

  async begin() {
    const { c } = this;
    document.body.classList.add('dreaming');
    c.hud.show(true);
    c.hud.root.classList.add('bare');
    await c.art.biome(this.biome);
    const course = makeCourse(this.seed, [this.kind], 0.55, this.biome, ALL);
    this.last = course.gates[0].way1;
    this.start = course.gates[0].start;
    this.sim = this.make(course.level);
    c.stage.load(this.sim);
    for (let i = 1; i < SIX; i++) c.stage.addCat(this.sim.actors[0]);
    c.stage.over.addChild(this.thread);
    const path = this.sim.L.path;
    const xs = path.map((p) => p[0]),
      ys = path.map((p) => p[1]);
    const x0 = Math.min(...xs) - 130,
      x1 = Math.max(...xs) + 150;
    const aspect = c.stage.cam.w / c.stage.cam.h;
    c.stage.focus = { x: (x0 + x1) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 - 30, k: 1, h: Math.min(1050, Math.max(700, (x1 - x0) / aspect)) };
    c.stage.cam.x = c.stage.focus.x;
    c.stage.cam.y = c.stage.focus.y;
    this.cast(headOf(this.dreamer.net!).slice());
    c.snd.play('dream', 1);
    c.snd.tone(18000);
    void this.dreamer.dream(this.kind, 12, (p) => (this.goal = p.phase === 'before' ? 0.05 : p.phase === 'search' ? 0.1 + 0.4 * (p.at / p.of) : p.phase === 'learn' ? 0.5 + 0.5 * (p.at / p.of) : 1)).then((n) => {
      this.night = n;
      this.know(n);
    });
    this.say(this.shown > 0 ? `고양이가 잠들었다. 네가 보여 준 ${josa(GATE_NAME[this.kind], '을', '를')} 흉내 내 본다.` : '고양이가 잠들었다.');
    this.phase = 'before';
    this.t = 0;
    await veil(false, 700);
  }
  private make(L: Sim['L']) {
    const s = new Sim(L, this.seed);
    s.strict = true;
    for (const k of ALL) s.skills[k] = true;
    s.actors = [newActor(this.start[0], this.start[1], 3)];
    return s;
  }
  private cast(head: Float32Array) {
    const net = new Net(this.dreamer.net!.flat);
    headOf(net).set(head);
    const rng = new Rng(this.seed + this.phase.length);
    this.ghosts = Array.from({ length: SIX }, (_, i) => {
      const sim = i ? this.make(this.sim.L) : this.sim;
      if (!i) sim.load(this.make(sim.L).save());
      const a = sim.actors[0];
      a.x += 78 - i * 26 + rng.range(-6, 6);
      sim.fx = true;
      const mind = new Mind(net);
      mind.rng = new Rng(40 + i);
      return { sim, mind, wait: i * 0.32, tick: 0, act: 0, held: false, done: 0, still: 0, far: headway(sim) };
    });
    [...this.marks.children].forEach((m) => (m.className = ''));
  }
  private say(s: string, small = '') {
    this.line.textContent = s;
    const q = this.line.parentElement!.querySelector('small')!;
    q.innerHTML = small;
    for (const e of [this.line, q]) {
      e.style.animation = 'none';
      void e.offsetWidth;
      e.style.animation = '';
    }
  }

  private advance(q: Ghost, i: number) {
    if (q.done) return;
    if (q.wait > 0) {
      q.wait -= DT;
      return;
    }
    if (q.tick === 0) {
      q.held = q.mind.held;
      q.act = q.mind.think(q.sim, 0).act;
      const far = headway(q.sim);
      if (far > q.far) {
        q.far = far;
        q.still = 0;
      } else q.still++;
    }
    q.sim.step([actInput(q.act, q.tick, q.held)]);
    q.tick = (q.tick + 1) % HOLD;
    const a = q.sim.actors[0];
    const [gx, gy] = q.sim.L.path[this.last];
    for (const e of q.sim.events.splice(0)) {
      if (e.t === 'hurt') continue;
      this.c.feel.on({ ...e, who: i || undefined }, q.sim);
    }
    if (a.dead || q.still > 62) {
      q.done = -1;
      a.dead = true;
      this.marks.children[i].className = 'no';
      this.c.stage.fx.burst('dot', a.x, a.y, 16, 150, { life: 1.1, s0: 0.35, g: -80, tint: 0xa9e8ff });
    } else if (q.sim.way >= this.last && a.ground && Math.hypot(gx - a.x, gy - a.y) < 90) {
      q.done = 1;
      this.marks.children[i].className = 'yes';
      this.c.snd.note(this.count(1), 0.2, 1.2);
      this.c.stage.fx.put('ring', a.x, a.y, { s0: 0.3, s1: 1.8, life: 0.8, tint: 0xffe6a4 });
    }
  }
  private count(k: number) {
    return this.ghosts.filter((g) => g.done === k).length;
  }

  update(dt: number) {
    if (!this.sim || this.phase === 'in' || this.gone) return;
    const { c } = this;
    this.t += dt;
    c.feel.tick(dt);
    c.feel.stop = 0;
    c.feel.slow = 1;
    if (this.phase === 'before' || this.phase === 'after') {
      this.acc += dt * 1.25;
      let n = 0;
      while (this.acc >= DT && n++ < 14) {
        this.ghosts.forEach((g, i) => this.advance(g, i));
        this.acc -= DT;
      }
      if (n >= 14) this.acc = 0;
      const all = this.ghosts.every((g) => g.done);
      if (all || this.t > 15) {
        this.seen += dt;
        if (this.seen > 1.1) this.next();
      }
    } else if (this.phase === 'learn') this.learn(dt);
    const show = Object.create(this.sim) as Sim;
    show.actors = this.ghosts.map((g) => g.sim.actors[0]);
    this.draw();
    c.stage.follow(show, this.start[0], this.start[1], dt);
    c.stage.frame(show, dt, 1, show.actors);
    c.hud.frame(dt);
    if (this.phase !== 'end' && this.phase !== 'out') c.hud.ask('건너뛰기', c.stage.cam.w - 90, c.stage.cam.h - 22);
  }
  private next() {
    this.seen = 0;
    this.t = 0;
    if (this.phase === 'before') {
      this.phase = 'learn';
      this.say(`${COUNT[this.count(1)]}.`, this.like);
    } else if (this.phase === 'after') {
      this.phase = 'end';
      const n = this.night!;
      const grew = n.after > n.before;
      this.say(
        grew ? `처음 보는 길 ${n.n}곳 가운데 ${n.before}곳을 건너던 고양이가, 이제 ${n.after}곳을 건넌다.` : n.after === n.n ? `처음 보는 길 ${n.n}곳을 모두 건넌다. 더 가르칠 것이 없다.` : `오늘은 늘지 않았다. 처음 보는 길 ${n.n}곳 가운데 ${n.after}곳을 건넌다.`,
        grew || n.after === n.n ? `네가 보여 준 ${this.shown}번이 꿈에서 길 ${n.ways}개가 되었다.` : '깨어나서 더 보여 주면 다음 꿈은 달라진다.',
      );
      c_prompt(this.c);
    }
  }
  private learn(dt: number) {
    const { stage } = this.c;
    // A sleeping cat at the start, and the light that searches from it.
    this.ghosts.forEach((g, i) => {
      const a = g.sim.actors[0];
      if (i) a.dead = true;
      else if (this.t > 0.5 && (a.dead || a.x !== this.start[0])) {
        g.sim.load(this.make(g.sim.L).save());
        for (let k = 0; k < 60; k++) g.sim.step([noInput()]);
        g.sim.events.length = 0;
        g.sim.actors[0].x = this.start[0];
      }
    });
    this.grown = Math.min(this.goal, this.grown + dt * 0.42);
    const p = this.at(this.grown);
    if ((this.spark -= dt) < 0) {
      this.spark = 0.045;
      stage.fx.put('dot', p[0], p[1], { vx: (Math.random() - 0.5) * 130, vy: (Math.random() - 0.5) * 130, life: 0.8, s0: 0.45, s1: 0, tint: 0xffe9a8 });
    }
    if (this.night && this.grown >= 1 && this.t > 2.2) {
      this.phase = 'after';
      this.t = 0;
      this.acc = 0;
      this.say('다시 한 번.', '');
      this.cast(this.night.head);
      this.c.snd.note(9, 0.3, 2);
    }
  }
  private at(u: number): [number, number] {
    const P = this.sim.L.path;
    const k = Math.min(0.9999, Math.max(0, u)) * (P.length - 1),
      i = Math.floor(k),
      f = k - i;
    const g = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
    const q = (n: number) => P[Math.max(0, Math.min(P.length - 1, n))];
    return [g(q(i - 1)[0], q(i)[0], q(i + 1)[0], q(i + 2)[0]), g(q(i - 1)[1], q(i)[1], q(i + 1)[1], q(i + 2)[1])];
  }
  private draw() {
    const g = this.thread;
    g.clear();
    if (this.phase === 'before' || this.grown <= 0) return;
    const n = Math.max(2, Math.floor(this.grown * 90));
    const fade = this.phase === 'learn' ? 1 : 0.45;
    for (const [w, a, col] of [[13, 0.1, 0x8df5ff], [5, 0.3, 0xb9fff4], [1.8, 0.95, 0xfffbe2]] as const) {
      g.moveTo(...this.at(0));
      for (let i = 1; i <= n; i++) g.lineTo(...this.at((i / n) * this.grown));
      g.stroke({ width: w, color: col, alpha: a * fade, cap: 'round', join: 'round' });
    }
    g.blendMode = 'add';
  }

  use() {
    if (this.phase === 'out' || this.phase === 'in') return;
    this.phase = 'out';
    void veil(true, 420).then(() => this.finish(this.night));
  }
  pause() {
    this.use();
  }
  private gone = false;
  leave() {
    const { c } = this;
    this.gone = true;
    document.body.classList.remove('dreaming');
    c.hud.root.classList.remove('bare');
    document.getElementById('exam')!.hidden = true;
    c.stage.focus = null;
    c.hud.ask(null);
    c.stage.over.removeChild(this.thread);
    this.thread.destroy();
  }
}
function c_prompt(c: Ctx) {
  c.hud.ask('깨어나기', c.stage.cam.w / 2, c.stage.cam.h - 26);
}
export { Hud };
