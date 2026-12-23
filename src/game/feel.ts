import type { Biome } from '../core/level';
import type { Boss } from '../core/boss';
import type { Ev, Sim } from '../core/sim';
import type { CatView } from '../view/catView';
import { GOLD, HURT, MINE } from '../view/creatures';
import type { Stage } from '../view/stage';
import type { Sound } from './sound';

const STEP: Record<Biome, 'step_moss' | 'step_scale' | 'step_glass'> = { pond: 'step_moss', sluice: 'step_scale', canopy: 'step_moss', foundry: 'step_scale', spire: 'step_glass' };

/** Weight. Every action answers on the same frame with light, sound, a short freeze and a push of the camera. */
export class Feel {
  /** Seconds the world still stands still. */
  stop = 0;
  /** Slow motion factor that eases back to one. */
  slow = 1;
  private slowT = 0;
  private stepD = 0;
  private bellN = 0;
  quiet = false;
  /** What the hands feel of a blow: the heavy motor, the light motor, milliseconds. */
  hands: (low: number, high: number, ms: number) => void = () => {};
  constructor(readonly stage: Stage, readonly snd: Sound) {
    stage.creatures.onArrive = (b) => this.arrive(b);
  }
  hold(t: number) {
    this.stop = Math.max(this.stop, t);
  }
  drag(factor: number, t: number) {
    this.slow = factor;
    this.slowT = t;
  }
  tick(dt: number) {
    this.stop = Math.max(0, this.stop - dt);
    this.slowT = Math.max(0, this.slowT - dt);
    if (this.slowT <= 0) this.slow = Math.min(1, this.slow + dt * 3.2);
  }

  /** Footsteps and wall dust come from motion rather than from events. */
  motion(sim: Sim, dt: number) {
    const a = sim.actors[0];
    if (!a || a.dead) return;
    const { fx } = this.stage;
    if (a.ground && Math.abs(a.vx) > 90) {
      this.stepD += Math.abs(a.vx) * dt;
      if (this.stepD > 78) {
        this.stepD = 0;
        this.snd.fxPlay(STEP[sim.L.biome], 0.3, 1.1, 0.16);
        fx.put('smoke', a.x - Math.sign(a.vx) * 14, a.y + 15, { add: false, vx: -a.vx * 0.12, vy: -16, life: 0.42, s0: 0.06, s1: 0.2, a: 0.24, tint: 0xcfe6dd });
      }
    }
    if (a.wall && sim.skills.wall && a.vy > 40 && !a.ground && Math.random() < dt * 24)
      fx.put('smoke', a.x + a.wall * 17, a.y + 8, { add: false, vx: -a.wall * 30, vy: -30, life: 0.5, s0: 0.08, s1: 0.26, a: 0.3, tint: 0xcfe6dd });
    if (a.dashT > 0 && Math.random() < dt * 90) fx.put('spark', a.x - a.dashDir * 20, a.y + (Math.random() - 0.5) * 26, { vx: -a.dashDir * 220, aim: true, life: 0.24, s0: 0.5, s1: 0.1, tint: MINE });
  }

  on(e: Ev, sim: Sim) {
    const { stage, snd } = this;
    const { fx } = stage;
    const main = !e.who;
    const cat: CatView | undefined = stage.cats[e.who ?? 0];
    const soft = main ? 1 : 0.4;
    stage.touch(e);
    switch (e.t) {
      case 'jump':
        cat?.rig.jump();
        fx.put('ring', e.x, e.y, { s0: 0.12, s1: 0.5, life: 0.24, a: 0.5, flat: 1.6, tint: 0xd6fff4 });
        fx.burst('smoke', e.x, e.y, 5, 90, { add: false, from: -Math.PI / 2, spread: 2.8, drag: 5, life: 0.4, s0: 0.1, s1: 0.28, a: 0.34, tint: 0xd5ece4 });
        snd.air(500, 1300, 0.09, 0.12 * soft);
        break;
      case 'double':
        cat?.rig.jump();
        fx.put('ring', e.x, e.y, { s0: 0.16, s1: 0.86, life: 0.34, tint: MINE });
        for (let i = 0; i < 9; i++) fx.put('petal', e.x, e.y, { vx: Math.cos(i * 0.7) * 150, vy: Math.sin(i * 0.7) * 60 + 90, drag: 3, vr: 5, life: 0.6, s0: 0.46, s1: 0.1, rot: i, tint: 0xb6fff2 });
        snd.note(7, 0.09 * soft, 0.4);
        snd.air(700, 2200, 0.12, 0.13 * soft);
        break;
      case 'walljump':
        cat?.rig.jump();
        fx.burst('smoke', e.x, e.y, 8, 170, { add: false, from: (e.a ?? 1) > 0 ? 0 : Math.PI, spread: 2, drag: 5, life: 0.45, s0: 0.12, s1: 0.34, a: 0.42, tint: 0xd5ece4 });
        fx.burst('spark', e.x, e.y, 4, 260, { from: (e.a ?? 1) > 0 ? -0.5 : Math.PI + 0.5, spread: 1, aim: true, life: 0.2, s0: 0.5, tint: 0xe8fff8 });
        snd.fxPlay(STEP[sim.L.biome], 0.5 * soft, 0.8);
        snd.air(420, 1500, 0.1, 0.14 * soft);
        break;
      case 'land': {
        const v = e.a ?? 0;
        cat?.rig.land(v);
        if (v < 300) break;
        const k = Math.min(1, v / 860);
        fx.burst('smoke', e.x, e.y - 3, Math.round(4 + k * 6), 90 + k * 90, { add: false, from: -Math.PI / 2, spread: 3, drag: 5, life: 0.45, s0: 0.1, s1: 0.32, a: 0.4 * k, tint: 0xd5ece4 });
        snd.fxPlay('land_soft', 0.34 * k * soft, 1.1);
        if (main && k > 0.9) {
          stage.kick(0, 5);
          this.hands(0.3, 0, 70);
        }
        break;
      }
      case 'dash':
        fx.put('ring', e.x, e.y, { s0: 0.3, s1: 1.3, life: 0.26, flat: 0.4, tint: MINE });
        fx.burst('spark', e.x, e.y, 10, 420, { from: (e.a ?? 1) > 0 ? Math.PI : 0, spread: 0.7, aim: true, life: 0.28, s0: 0.8, s1: 0.2, tint: 0xd2fbff });
        snd.fxPlay('dash_whoosh', 0.55 * soft, 1.15);
        if (main) {
          stage.kick((e.a ?? 1) * 10, 0);
          stage.zoomPulse = 0.014;
          this.hands(0, 0.3, 60);
        }
        break;
      case 'swing': {
        // Each sleeping self runs in a world of its own, where it is the only body.
        const a = sim.actors[e.who ?? 0] ?? sim.actors[0];
        const d = e.a ?? 0,
          c = e.b ?? 0;
        const rot = d === 1 ? -Math.PI / 2 : d === 2 ? Math.PI / 2 : a.face > 0 ? 0 : Math.PI;
        const ox = d ? 0 : a.face * (c === 2 ? 30 : 22),
          oy = d === 1 ? -26 : d === 2 ? 26 : -3;
        const s = fx.put('claw', e.x + ox, e.y + oy, { rot: rot + (c === 1 ? 0.3 : -0.25) * (d ? 0 : a.face), vr: (c === 1 ? -4 : 4) * a.face, vx: a.vx * 0.5 + Math.cos(rot) * 160, vy: Math.sin(rot) * 160, life: c === 2 ? 0.22 : 0.17, s0: c === 2 ? 0.5 : 0.38, s1: c === 2 ? 0.86 : 0.62, ease: 0.7, tint: e.who ? 0xffe0a0 : c === 2 ? 0xffffff : 0xc8fbff });
        if ((c === 1) !== a.face < 0) s.scale.y *= -1;
        snd.air(c === 2 ? 900 : 1300, c === 2 ? 3200 : 4200, 0.1, 0.2 * soft, 0.8);
        break;
      }
      case 'hit':
      case 'kill':
        this.blow(sim, e, e.t === 'kill');
        break;
      case 'boss-hit':
        this.bossBlow(sim, e);
        break;
      case 'chip':
        fx.burst('spark', e.x, e.y, 5, 260, { aim: true, life: 0.2, s0: 0.4, tint: 0xc6d6da });
        break;
      case 'clink':
        fx.burst('spark', e.x, e.y, 14, 460, { aim: true, life: 0.26, s0: 0.7, s1: 0.1, tint: 0xfff0d0 });
        fx.put('ring', e.x, e.y, { s0: 0.2, s1: 0.8, life: 0.2, tint: 0xffe4c0 });
        snd.fxPlay('metal_deflect', 0.6 * soft, e.s === 'mem' ? 0.86 : 1);
        if (main) {
          this.hold(0.045);
          stage.shake(4, 0.12);
          this.hands(0.1, 0.5, 60);
        }
        break;
      case 'heal':
        fx.put('ring', e.x, e.y, { s0: 0.2, s1: 1.3, life: 0.5, tint: 0x9dffc0 });
        fx.burst('dot', e.x, e.y, 14, 160, { from: -Math.PI / 2, spread: 2.4, g: -120, life: 0.9, s0: 0.4, tint: 0xb6ffce });
        snd.note(4, 0.16, 0.9);
        snd.note(7, 0.14, 1, 0.09);
        break;
      case 'hurt':
        cat?.hitFlash(1);
        fx.burst('shard', e.x, e.y, 9, 340, { life: 0.5, g: 500, s0: 0.5, s1: 0.1, vr: 8, tint: HURT });
        fx.put('ring', e.x, e.y, { s0: 0.3, s1: 1.6, life: 0.34, tint: HURT });
        if (main) {
          this.hold(0.1);
          this.drag(0.45, 0.16);
          stage.shake(9, 0.3);
          snd.fxPlay('flesh_thud', 0.85, 0.8);
          snd.thump(210, 50, 0.22, 0.65);
          snd.tone(900, 0.02);
          setTimeout(() => snd.tone(18000, 0.35), 240);
          this.hands(0.7, 0.9, 180);
        }
        break;
      case 'dead':
        fx.burst('glow', e.x, e.y, 26, 300, { drag: 2, life: 1.3, s0: 0.42, s1: 0, tint: 0xd8ffff });
        fx.burst('petal', e.x, e.y, 16, 200, { add: false, drag: 1.4, g: 60, vr: 4, life: 1.6, s0: 0.6, s1: 0.2, tint: 0xf0fffc });
        fx.put('glow', e.x, e.y, { s0: 3, s1: 7, life: 0.7, tint: 0xbafcff });
        if (main) {
          this.hold(0.14);
          this.drag(0.25, 0.7);
          stage.shake(10, 0.3);
          this.hands(0.9, 0.5, 320);
          snd.thump(120, 30, 0.6, 0.7);
          [6, 4, 2, 0].forEach((n, i) => snd.note(n, 0.12, 1.2, 0.12 + i * 0.13));
        }
        break;
      case 'fallen': {
        const wet = e.s !== 'thorn';
        if (wet) {
          stage.ripple(e.x, 34);
          for (let i = 0; i < 16; i++) fx.put('drop', e.x + (Math.random() - 0.5) * 30, e.y - 10, { vx: (Math.random() - 0.5) * 260, vy: -180 - Math.random() * 330, g: 1100, aim: true, life: 0.8, s0: 0.5, s1: 0.3, a: 0.9, tint: sim.L.biome === 'foundry' ? 0xffa85a : 0xb4f4ff });
          snd.fxPlay('step_water', 0.8 * soft, 0.6);
        } else fx.burst('shard', e.x, e.y, 12, 300, { g: 500, vr: 7, life: 0.5, s0: 0.4, tint: 0xffa0b0 });
        if (main) {
          snd.thump(170, 50, 0.25, 0.5);
          stage.shake(6, 0.2);
        }
        break;
      }
      case 'return':
        for (let i = 0; i < 14; i++) fx.put('dot', e.x + Math.cos(i) * 60, e.y + Math.sin(i) * 60, { vx: -Math.cos(i) * 170, vy: -Math.sin(i) * 170, life: 0.36, s0: 0.5, s1: 0.1, tint: 0xd8ffff });
        fx.put('ring', e.x, e.y, { s0: 1.2, s1: 0.2, life: 0.36, tint: 0xd8ffff });
        break;
      case 'bash-hold':
        if (main) {
          snd.fxPlay('bash_charge', 0.5, 1.1);
          snd.tone(700, 0.04);
          stage.zoomPulse = 0.05;
          this.hands(0, 0.2, 60);
        }
        fx.put('ring', e.x, e.y, { s0: 2, s1: 0.5, life: 0.2, tint: GOLD });
        break;
      case 'bash': {
        const ang = Math.atan2(e.b ?? 0, e.a ?? 0);
        fx.put('ring', e.x, e.y, { s0: 0.3, s1: 1.3, life: 0.26, tint: GOLD });
        fx.put('star', e.x, e.y, { s0: 1.4, s1: 0.2, life: 0.22, vr: 3, tint: 0xfff4cc });
        fx.burst('spark', e.x, e.y, 16, 560, { from: ang + Math.PI, spread: 1.3, aim: true, life: 0.34, s0: 0.9, s1: 0.2, tint: GOLD });
        snd.fxPlay('bash_launch', 0.62 * soft, 1.05);
        snd.note(9, 0.12 * soft, 0.5);
        if (main) {
          snd.tone(18000, 0.1);
          this.hold(0.05);
          stage.shake(5, 0.16);
          stage.kick((e.a ?? 0) * -14, (e.b ?? 0) * -14);
          stage.bendAt(e.x, e.y, 300, 0.012, 0.42, GOLD);
          this.hands(0.25, 0.6, 110);
        }
        break;
      }
      case 'pickup':
        // It opens over the head, so the face of the cat that receives it stays in sight.
        fx.put('star', e.x, e.y - 58, { s0: 1.5, s1: 0.2, life: 0.4, vr: 2, vy: 60, tint: 0xfff6d2 });
        fx.burst('dot', e.x, e.y - 40, 18, 240, { drag: 2, life: 0.9, s0: 0.42, tint: 0xfff0b0 });
        [5, 7, 9].forEach((n, i) => snd.note(n, 0.15, 1, i * 0.08));
        break;
      case 'bell':
        this.bellN = e.a ?? 1;
        snd.fxPlay('echo_bell', 0.8, [1, 1.122, 1.26][Math.min(2, this.bellN - 1)] ?? 1.33, 0, 0.6);
        snd.note(3 + this.bellN * 2, 0.16, 2);
        this.hold(0.04);
        break;
      case 'door':
        snd.fxPlay(e.s?.includes('crack') ? 'shell_crack' : 'slam_boom', 0.75, 0.9, 0.04, 0.3);
        [4, 6, 8, 10].forEach((n, i) => snd.note(n, 0.12, 1.3, 0.18 + i * 0.1));
        stage.shake(8, 0.35);
        break;
      case 'leaf':
        snd.air(900, 300, 0.2, 0.1);
        break;
      case 'warn':
        fx.put('star', e.x, e.y - 20, { s0: 0.7, s1: 0.1, life: 0.3, vr: 5, tint: HURT });
        snd.note(1, 0.05, 0.2);
        break;
      case 'charge':
        snd.air(240, 700, 0.3, 0.16);
        break;
      case 'crash':
        for (let i = 0; i < 18; i++) fx.put(i % 2 ? 'shard' : 'smoke', e.x, e.y + (Math.random() - 0.5) * 90, { add: false, vx: -(e.a || Math.random() - 0.5) * (120 + Math.random() * 320), vy: -Math.random() * 380, g: i % 2 ? 1000 : 0, drag: i % 2 ? 0 : 2.4, vr: 7, life: 0.8, s0: i % 2 ? 0.6 : 0.3, s1: i % 2 ? 0.3 : 1, a: i % 2 ? 1 : 0.42, tint: i % 2 ? 0x9aa79e : 0xc3cec6 });
        fx.put('star', e.x, e.y, { s0: 2.4, s1: 0.3, life: 0.26, tint: 0xfff2d0 });
        snd.fxPlay('slam_boom', e.b === 2 ? 0.95 : 0.6, 1);
        stage.shake(e.b === 2 ? 15 : 8, 0.42);
        if (e.b === 2) {
          this.hold(0.08);
          stage.bendAt(e.x, e.y, 520, 0.015, 0.55, 0xd8c8a0);
          this.hands(0.8, 0.4, 220);
        }
        break;
      case 'slam':
        fx.put('swell', e.x, e.y, { s0: 0.4, s1: 1.9, life: 0.36, a: 0.8, flat: 1.5, tint: 0xffe2d2 });
        for (let i = 0; i < 12; i++) fx.put('smoke', e.x + (Math.random() - 0.5) * 160, e.y - 8, { add: false, vx: (Math.random() - 0.5) * 420, vy: -Math.random() * 130, drag: 3, life: 0.7, s0: 0.3, s1: 0.9, a: 0.42, tint: 0xc3cec6 });
        snd.fxPlay('slam_boom', e.a ? 0.95 : 0.5, 0.9);
        snd.thump(110, 32, 0.32, 0.7);
        stage.shake(e.a ? 13 : 5, 0.36);
        if (e.a) {
          stage.bendAt(e.x, e.y, 460, 0.013, 0.5, 0xc89a8c);
          this.hands(0.6, 0.2, 180);
        }
        break;
      case 'spit':
        fx.burst('dot', e.x, e.y, 6, 180, { life: 0.3, s0: 0.4, tint: 0xd4ff7a });
        snd.air(300, 900, 0.1, 0.16);
        break;
      case 'puff':
        fx.burst('dot', e.x, e.y, 6, 150, { life: 0.3, s0: 0.35, tint: e.a === 3 ? 0xe9dfd8 : 0xffb0c8 });
        break;
      case 'regrow':
        fx.put('ring', e.x, e.y, { s0: 0.2, s1: 1, life: 0.5, tint: stage.pal.spark });
        fx.burst('leaf', e.x, e.y, 8, 120, { add: false, life: 0.8, s0: 0.4, vr: 4, tint: 0x8fbf74 });
        break;
      case 'rise':
        snd.fxPlay('slam_boom', 0.9, 0.7, 0, 0.5);
        stage.shake(10, 0.9);
        this.hands(0.5, 0.2, 500);
        break;
      case 'rise-end':
        [4, 7, 9, 12].forEach((n, i) => snd.note(n, 0.16, 1.6, i * 0.12));
        break;
      case 'boss-warn':
        snd.note(-3, 0.12, 0.5);
        snd.air(180, 420, 0.4, 0.2, 0.7);
        break;
      case 'boss-start':
        // The roar. It bends the air in front of the guardian and pushes the frame back.
        stage.bendAt(e.x, e.y, 760, 0.016, 0.75, 0x6c8a86);
        this.hands(0.6, 0.3, 420);
        snd.fxPlay('slam_boom', 0.6, 0.55, 0, 0.6);
        snd.air(520, 110, 0.7, 0.5, 0.9);
        snd.thump(92, 38, 0.6, 0.6);
        stage.shake(9, 0.6);
        stage.zoomPulse = -0.02;
        break;
      case 'boss-charge':
      case 'boss-leap':
        snd.air(160, 900, 0.36, 0.42, 0.6);
        stage.shake(6, 0.24);
        break;
      case 'volley':
      case 'ring':
      case 'wall':
        fx.put('ring', e.x, e.y, { s0: 0.6, s1: 3, life: 0.34, tint: HURT });
        snd.fxPlay('echo_bell', 0.4, 0.6, 0.03, 0.4);
        snd.thump(160, 60, 0.2, 0.4);
        break;
      case 'spout':
        snd.fxPlay('step_water', 0.7, 0.5);
        break;
      case 'mem':
        snd.fxPlay('shell_crack', 0.5, 0.6);
        break;
      case 'mem-break':
        fx.burst('shard', e.x, e.y, 16, 380, { g: 500, vr: 7, life: 0.6, s0: 0.6, tint: 0xffd0d8 });
        snd.fxPlay('shell_crack', 0.8, 1.2);
        break;
      case 'phase':
        fx.put('glow', e.x, e.y, { s0: 6, s1: 10, life: 0.6, a: 0.6, tint: 0xffc0c8 });
        snd.fxPlay('slam_boom', 0.9, 0.6, 0, 0.7);
        stage.shake(14, 0.7);
        this.drag(0.4, 0.4);
        stage.bendAt(e.x, e.y, 900, 0.02, 0.9, HURT);
        this.hands(0.8, 0.5, 380);
        break;
      case 'signal':
        fx.put('star', e.x, e.y, { s0: 3, s1: 0.4, life: 0.4, tint: GOLD });
        fx.burst('spark', e.x, e.y, 22, 700, { aim: true, life: 0.4, s0: 1, tint: GOLD });
        snd.fxPlay('bash_launch', 0.8, 0.8);
        [5, 8, 10].forEach((n, i) => snd.note(n, 0.18, 1.2, i * 0.05));
        this.hold(0.12);
        stage.shake(12, 0.36);
        stage.bendAt(e.x, e.y, 560, 0.018, 0.6, GOLD);
        this.hands(0.7, 0.9, 260);
        break;
      case 'boss-open':
        fx.put('ring', e.x, e.y, { s0: 4, s1: 0.6, life: 0.4, tint: GOLD });
        [4, 7].forEach((n, i) => snd.note(n, 0.2, 1.2, i * 0.08));
        break;
      case 'boss-down':
        this.hold(0.32);
        this.drag(0.2, 1.4);
        stage.shake(20, 1.1);
        this.hands(1, 1, 700);
        stage.bendAt(e.x, e.y, 1500, 0.012, 1.7, GOLD, 0.3);
        stage.bendAt(e.x, e.y, 1200, 0.03, 1.2, 0xfff4dc);
        fx.put('star', e.x, e.y, { s0: 3, s1: 0.4, life: 0.5, tint: 0xffffff });
        fx.put('glow', e.x, e.y, { s0: 4, s1: 9, life: 0.9, a: 0.5, tint: stage.pal.glow });
        fx.burst('spark', e.x, e.y, 40, 900, { aim: true, life: 0.8, s0: 1.3, s1: 0.2, tint: 0xfff2cc });
        snd.fxPlay('slam_boom', 1, 0.62, 0, 0.8);
        snd.fxPlay('shell_crack', 0.9, 0.7);
        snd.thump(150, 26, 0.9, 0.9);
        [0, 4, 7, 9, 12, 14].forEach((n, i) => snd.note(n, 0.16, 2.2, 0.5 + i * 0.14));
        break;
      case 'foresee':
        snd.note(-1, 0.13, 0.5);
        break;
      case 'foresee-miss':
        fx.put('star', e.x, e.y, { s0: 1.8, s1: 0.2, life: 0.3, tint: GOLD });
        snd.note(4 + (e.b ?? 1) * 2, 0.18, 0.7);
        snd.fxPlay('shell_crack', 0.4, 1.4);
        break;
      case 'foresee-hit':
        snd.fxPlay('metal_deflect', 0.4, 0.6);
        break;
    }
  }

  /** The instant a guardian touches the place it guards. */
  private arrive(b: Boss) {
    const { stage, snd } = this;
    const { fx } = stage;
    const floor = stage.L.boss!.floor;
    if (b.k === 'husk') {
      for (let i = 0; i < 26; i++) {
        const d = i % 2 ? 1 : -1;
        fx.put('smoke', b.x + d * (40 + Math.random() * 70), floor - 8, { add: false, vx: d * (120 + Math.random() * 520), vy: -20 - Math.random() * 190, drag: 2.6, life: 1.1, s0: 0.4, s1: 1.5, a: 0.46, tint: 0xc3cec6 });
        if (i < 14) fx.put('shard', b.x + (Math.random() - 0.5) * 200, floor - 10, { add: false, vx: (Math.random() - 0.5) * 620, vy: -240 - Math.random() * 460, g: 1100, vr: 8, life: 1.1, s0: 0.62, s1: 0.3, tint: 0x9aa79e });
      }
      fx.put('swell', b.x, floor, { s0: 0.6, s1: 3, life: 0.46, a: 0.8, flat: 1.5, tint: 0xffe8d8 });
      snd.fxPlay('slam_boom', 1, 0.78, 0, 0.5);
      snd.thump(120, 28, 0.5, 0.9);
      stage.shake(17, 0.5);
      stage.kick(0, 16);
      stage.bendAt(b.x, floor, 620, 0.02, 0.6);
      this.hold(0.07);
    } else if (b.k === 'leviathan') {
      const y = floor + 60;
      for (let i = 0; i < 34; i++) fx.put('drop', b.x + (Math.random() - 0.5) * 190, y, { vx: (Math.random() - 0.5) * 560, vy: -420 - Math.random() * 760, g: 1300, aim: true, life: 1.3, s0: 0.66, s1: 0.24, a: 0.95, tint: 0xd2fbff });
      for (let i = 0; i < 12; i++) fx.put('smoke', b.x + (Math.random() - 0.5) * 260, y - 10, { add: false, vx: (Math.random() - 0.5) * 300, vy: -80 - Math.random() * 260, drag: 2, life: 1.2, s0: 0.5, s1: 1.7, a: 0.34, tint: 0xd4f6f8 });
      stage.ripple(b.x - 60, 52);
      stage.ripple(b.x + 60, 44);
      snd.fxPlay('step_water', 1, 0.36, 0, 0.6);
      snd.thump(130, 40, 0.5, 0.8);
      stage.shake(12, 0.5);
      stage.bendAt(b.x, floor, 560, 0.016, 0.6);
    } else if (b.k === 'archon') {
      fx.burst('leaf', b.x, b.y, 26, 460, { add: false, g: 160, drag: 1.6, vr: 6, life: 1.6, s0: 0.6, s1: 0.3, tint: 0xb9c25c });
      snd.air(260, 900, 0.5, 0.5, 0.7);
      snd.thump(140, 50, 0.3, 0.5);
      stage.shake(8, 0.4);
      stage.bendAt(b.x, b.y, 620, 0.016, 0.6);
    } else if (b.k === 'heart') {
      fx.put('glow', b.x, b.y, { s0: 5, s1: 11, life: 0.7, tint: 0xff9a50 });
      fx.burst('spark', b.x, b.y, 30, 640, { aim: true, life: 0.6, s0: 1, s1: 0.2, tint: 0xffc070 });
      snd.thump(84, 34, 0.7, 1);
      snd.fxPlay('slam_boom', 0.8, 0.6, 0, 0.6);
      stage.shake(13, 0.5);
      stage.bendAt(b.x, b.y, 700, 0.02, 0.7);
      this.hold(0.05);
    } else {
      fx.put('star', b.x, b.y, { s0: 5, s1: 0.4, life: 0.6, tint: 0xfff6dc });
      fx.put('ring', b.x, b.y, { s0: 0.4, s1: 5, life: 0.8, tint: 0xfff0cc });
      snd.fxPlay('echo_bell', 0.9, 0.5, 0, 0.9);
      stage.shake(6, 0.4);
      stage.bendAt(b.x, b.y, 700, 0.016, 0.8);
    }
  }

  private blow(sim: Sim, e: Ev, kill: boolean) {
    const { stage, snd } = this;
    const { fx } = stage;
    const main = !e.who;
    const strong = kill || (e.b ?? 0) >= 3;
    const dir = e.a ? Math.sign(e.a) : 0;
    const i = sim.enemies.findIndex((q) => q.x === e.x && q.y === e.y);
    if (i >= 0) stage.creatures.react(i, strong ? 5.4 : 3.6);
    fx.put('star', e.x, e.y, { s0: strong ? 1.5 : 1, s1: 0.1, life: 0.16, rot: Math.random() * 3, tint: 0xffffff });
    fx.put('ring', e.x, e.y, { s0: 0.2, s1: strong ? 1.3 : 0.8, life: 0.22, tint: e.who ? GOLD : MINE });
    fx.burst('spark', e.x, e.y, strong ? 15 : 8, strong ? 620 : 440, { from: dir ? (dir > 0 ? 0 : Math.PI) : -Math.PI / 2, spread: dir ? 1.5 : 5, aim: true, life: 0.26, s0: 0.85, s1: 0.15, tint: 0xeaffff });
    fx.burst('shard', e.x, e.y, kill ? 12 : 3, 300, { add: false, from: dir > 0 ? -0.6 : Math.PI + 0.6, spread: 2.4, g: 900, vr: 8, life: 0.7, s0: 0.42, s1: 0.2, tint: stage.pal.glow });
    snd.fxPlay(e.s === 'beetle' || e.s === 'knight' ? 'shell_crack' : 'hit_impact', 0.6, strong ? 0.86 : 1.05, 0.1);
    snd.fxPlay('flesh_thud', 0.5, 1.1, 0.1);
    snd.thump(strong ? 190 : 230, strong ? 44 : 64, strong ? 0.17 : 0.11, strong ? 0.62 : 0.42);
    if (kill) {
      fx.burst('glow', e.x, e.y, 9, 190, { drag: 2, g: -90, life: 1, s0: 0.28, tint: stage.pal.spark });
      fx.put('smoke', e.x, e.y, { add: false, s0: 0.4, s1: 1.4, life: 0.5, a: 0.4, tint: 0xdbe8e2 });
      snd.note(5 + ((Math.random() * 3) | 0), 0.1, 0.7);
    }
    if (main && !this.quiet) {
      this.hold(kill ? 0.085 : strong ? 0.065 : 0.045);
      stage.shake(kill ? 8 : strong ? 6 : 3.4, 0.16);
      stage.kick(dir * (strong ? 9 : 5), 0);
      if (kill) stage.zoomPulse = 0.02;
      this.hands(kill ? 0.35 : strong ? 0.2 : 0, kill ? 0.5 : strong ? 0.4 : 0.25, kill ? 90 : 60);
    }
  }
  private bossBlow(sim: Sim, e: Ev) {
    const { stage, snd } = this;
    const { fx } = stage;
    const open = !!e.b;
    const dir = sim.boss ? Math.sign(sim.boss.x - e.x) || 1 : 1;
    fx.put('star', e.x, e.y, { s0: open ? 1.7 : 0.8, s1: 0.1, life: 0.17, rot: Math.random() * 3, tint: open ? 0xfff6d8 : 0xffffff });
    fx.put('ring', e.x, e.y, { s0: 0.2, s1: open ? 1.5 : 0.7, life: 0.24, tint: open ? GOLD : MINE });
    fx.burst('spark', e.x, e.y, open ? 16 : 6, open ? 680 : 380, { from: dir > 0 ? Math.PI : 0, spread: 2.2, aim: true, life: 0.3, s0: open ? 1 : 0.6, s1: 0.15, tint: open ? 0xfff0c0 : 0xdcf6ff });
    snd.fxPlay('hit_impact', open ? 0.75 : 0.4, open ? 0.85 : 1.2, 0.08);
    snd.fxPlay('flesh_thud', open ? 0.7 : 0.3, 0.9, 0.08);
    if (open) snd.thump(180, 40, 0.18, 0.7);
    if (!e.who && !this.quiet) {
      this.hold(open ? 0.07 : 0.035);
      stage.shake(open ? 7 : 3, 0.16);
      stage.kick(dir * (open ? 9 : 4), 0);
      if (open) this.hands(0.5, 0.6, 110);
      else this.hands(0.1, 0.35, 60);
    }
  }
}
