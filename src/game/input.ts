import { noInput, type Inp } from '../core/sim';
import { padIs } from './story';

export type Device = 'key' | 'pad' | 'touch';
export type MenuKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back';
const KEYS: Record<string, string> = {
  ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd',
  Space: 'jump', KeyZ: 'jump', KeyJ: 'atk', KeyX: 'atk', ShiftLeft: 'dash', ShiftRight: 'dash', KeyK: 'dash', KeyC: 'dash', KeyL: 'bash', KeyF: 'bash', KeyV: 'bash', KeyE: 'use', Enter: 'use',
};
/** Everything the player can press, reduced to one small packet per simulation step. */
export class Input {
  device: Device = 'key';
  /** While a panel is open the game must not hear anything. */
  muted = false;
  private down = new Set<string>();
  private edge = new Set<string>();
  private pad: boolean[] = [];
  private mouse = { x: 0, y: 0, used: false };
  /** Set by the session: where on the screen the grabbed light is. */
  aimFrom: [number, number] | null = null;
  readonly stick = { on: false, x: 0, y: 0 };
  onDevice: (d: Device) => void = () => {};
  onUse: () => void = () => {};
  onKey: (code: string) => boolean = () => false;
  /** A pad moving through pages. True when a page took it, so the cat does not hear the same press. */
  onMenu: (k: MenuKey) => boolean = () => false;
  /** Follows the setting for the shaking of the picture. */
  rumbleK = 1;
  private nav = '';
  private navT = 0;

  constructor(canvas: HTMLElement) {
    const marks = (on: boolean) => document.body.classList.toggle('kbd', on);
    window.addEventListener('pointerdown', () => marks(false), true);
    window.addEventListener('keydown', () => marks(true), true);
    window.addEventListener('keydown', (e) => {
      if (e.repeat || (e.target instanceof HTMLInputElement && e.target.type === 'text')) return;
      this.set('key');
      if (this.onKey(e.code)) {
        e.preventDefault();
        return;
      }
      const k = KEYS[e.code];
      if (!k || this.muted) return;
      if (e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return;
      e.preventDefault();
      if (k === 'l' || k === 'r' || k === 'u' || k === 'd') this.mouse.used = false;
      this.press(k);
    });
    window.addEventListener('keyup', (e) => {
      const k = KEYS[e.code];
      if (k) this.down.delete(k);
    });
    window.addEventListener('blur', () => this.clear());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || this.muted) return;
      this.set('key');
      this.move(e);
      this.press(e.button === 2 ? 'bash' : 'atk');
    });
    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') this.down.delete(e.button === 2 ? 'bash' : 'atk');
    });
    window.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && this.move(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  private move(e: PointerEvent) {
    if (Math.hypot(e.clientX - this.mouse.x, e.clientY - this.mouse.y) > 2) this.mouse.used = true;
    this.mouse.x = e.clientX;
    this.mouse.y = e.clientY;
  }
  private set(d: Device) {
    if (this.device === d) return;
    this.device = d;
    this.onDevice(d);
  }
  /** A blow is felt in the hands too: on a pad by both motors, on a phone only when it is a heavy one. */
  rumble(low: number, high: number, ms: number) {
    const k = Math.min(1, this.rumbleK);
    if (k <= 0) return;
    if (this.device === 'pad') {
      const g = navigator.getGamepads?.().find((p) => p && p.connected);
      g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: low * k, weakMagnitude: high * k }).catch(() => {});
    } else if (this.device === 'touch' && low >= 0.3) navigator.vibrate?.(Math.round(Math.min(70, 10 + ms * 0.16) * k));
  }
  press(k: string) {
    if (k === 'use' || k === 'u') this.onUse();
    this.down.add(k);
    this.edge.add(k);
  }
  release(k: string) {
    this.down.delete(k);
  }
  touchUsed() {
    this.set('touch');
  }
  clear() {
    this.down.clear();
    this.edge.clear();
    this.stick.on = false;
    this.stick.x = this.stick.y = 0;
  }
  /** Called once per frame. */
  poll() {
    const g = navigator.getGamepads?.().find((p) => p && p.connected);
    if (!g) return;
    const map = ['jump', 'bash', 'atk', 'use', 'bash', 'dash', 'bash', 'dash'];
    const on = map.map((_, i) => !!g.buttons[i]?.pressed);
    on.forEach((v, i) => {
      if (v && !this.pad[i]) {
        padIs(g.id);
        this.set('pad');
        if (i < 2 && this.onMenu(i ? 'back' : 'ok')) return;
        if (!this.muted) this.press(map[i]);
      } else if (!v && this.pad[i] && !on.some((o, k) => o && map[k] === map[i])) this.release(map[i]);
    });
    const dead = (v: number) => (Math.abs(v) < 0.24 ? 0 : v);
    const x = dead(g.axes[0] ?? 0) || (g.buttons[15]?.pressed ? 1 : g.buttons[14]?.pressed ? -1 : 0),
      y = dead(g.axes[1] ?? 0) || (g.buttons[13]?.pressed ? 1 : g.buttons[12]?.pressed ? -1 : 0);
    const way = Math.max(Math.abs(x), Math.abs(y)) < 0.6 ? '' : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
    const now = performance.now();
    if (way && (way !== this.nav || now > this.navT)) {
      this.navT = now + (way === this.nav ? 130 : 420);
      if (this.onMenu(way as MenuKey)) document.body.classList.add('kbd');
    }
    this.nav = way;
    if (x || y) {
      this.set('pad');
      this.stick.on = true;
      if (y < -0.7 && this.stick.y >= -0.7 && !this.muted) this.onUse();
      this.stick.x = x;
      this.stick.y = y;
    } else if (this.device === 'pad') {
      this.stick.on = false;
      this.stick.x = this.stick.y = 0;
    }
    const start = !!g.buttons[9]?.pressed;
    if (start && !this.pad[9]) this.onKey('Escape');
    const chart = !!g.buttons[8]?.pressed;
    if (chart && !this.pad[8]) this.onKey('KeyM');
    this.pad = on;
    this.pad[9] = start;
    this.pad[8] = chart;
  }
  /** The first step after a press hears the edge, later steps in the same frame do not. */
  step(out: Inp = noInput()): Inp {
    const d = this.down,
      e = this.edge;
    if (this.muted) {
      e.clear();
      return Object.assign(out, noInput());
    }
    const s = this.stick;
    out.x = s.on && Math.abs(s.x) > 0.2 ? Math.max(-1, Math.min(1, s.x * 1.25)) : (d.has('r') ? 1 : 0) - (d.has('l') ? 1 : 0);
    out.y = s.on && Math.abs(s.y) > 0.3 ? s.y : (d.has('d') ? 1 : 0) - (d.has('u') ? 1 : 0);
    out.jump = d.has('jump') || e.has('jump');
    out.jumpP = e.has('jump');
    out.dashP = e.has('dash');
    out.atkP = e.has('atk');
    out.bash = d.has('bash');
    out.bashP = e.has('bash');
    out.ax = out.ay = 0;
    if (this.aimFrom && this.mouse.used && this.device === 'key' && !out.x && !out.y) {
      const x = this.mouse.x - this.aimFrom[0],
        y = this.mouse.y - this.aimFrom[1],
        l = Math.hypot(x, y);
      if (l > 14) {
        out.ax = x / l;
        out.ay = y / l;
      }
    }
    e.clear();
    return out;
  }
  held(k: string) {
    return this.down.has(k);
  }
}

/** A thumb stick that appears wherever the left thumb lands, and four buttons under the right one. */
export function mountTouch(input: Input, root: HTMLElement) {
  const zone = root.querySelector<HTMLElement>('.t-stick')!,
    knob = zone.querySelector<HTMLElement>('i')!;
  let id = -1,
    x0 = 0,
    y0 = 0;
  zone.addEventListener('pointerdown', (e) => {
    if (id >= 0) return;
    e.preventDefault();
    input.touchUsed();
    id = e.pointerId;
    zone.setPointerCapture(id);
    x0 = e.clientX;
    y0 = e.clientY;
    knob.style.left = x0 - zone.getBoundingClientRect().left + 'px';
    knob.style.top = y0 - zone.getBoundingClientRect().top + 'px';
    zone.classList.add('on');
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    let x = (e.clientX - x0) / 46,
      y = (e.clientY - y0) / 46;
    const l = Math.hypot(x, y);
    if (l > 1) {
      // The base follows a thumb that wanders off.
      x0 += (x - x / l) * 46;
      y0 += (y - y / l) * 46;
      x /= l;
      y /= l;
    }
    input.stick.on = true;
    if (y < -0.72 && Math.abs(x) < 0.5 && input.stick.y >= -0.72) input.onUse();
    input.stick.x = x;
    input.stick.y = Math.abs(y) > 0.45 ? y : 0;
    knob.style.setProperty('--x', x * 26 + 'px');
    knob.style.setProperty('--y', y * 26 + 'px');
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    input.stick.on = false;
    input.stick.x = input.stick.y = 0;
    zone.classList.remove('on');
    knob.style.setProperty('--x', '0px');
    knob.style.setProperty('--y', '0px');
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  for (const b of root.querySelectorAll<HTMLElement>('[data-press]')) {
    const k = b.dataset.press!;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      input.touchUsed();
      b.setPointerCapture(e.pointerId);
      b.classList.add('on');
      navigator.vibrate?.(8);
      if (!input.muted) input.press(k);
    });
    const up = () => {
      b.classList.remove('on');
      input.release(k);
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  }
}
