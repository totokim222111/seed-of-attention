import type { Ability } from '../core/level';
import type { Stage } from '../view/stage';
import type { Device } from './input';
import { ABILITY_KEY, caps, SHOWN, TOUCH_BUTTON } from './story';
import { MARK, Thread } from './thread';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const PETAL = 'M12 2C16.5 8 19 13 16.6 17.6 15.4 20 13.6 21.4 12 22c-1.6-.6-3.4-2-4.6-4.4C5 13 7.5 8 12 2Z';

export class Hud {
  readonly root = $('hud');
  private petals = $('petals');
  private pips = $('pips');
  /** The way through the region. Only the journey has one. */
  readonly thread = new Thread();
  private hints = $('hints');
  private place = $('place');
  private boss = $('boss');
  private whisperEl = $('whisper');
  private prompt = $('prompt');
  private card = $('card');
  private touch = $('touch');
  private seen = '';
  private hintEls = new Map<string, HTMLElement>();
  private whisperT = 0;
  private whisperQ: [string, number][] = [];
  private calm = 0;
  private full = false;
  private pipT = 0;
  private lagHp = 1;
  device: Device = 'key';

  show(on: boolean) {
    this.root.hidden = !on;
  }
  setDevice(d: Device) {
    this.device = d;
    this.touch.hidden = d !== 'touch';
    document.body.dataset.device = d;
    for (const e of this.hintEls.values()) e.remove();
    this.hintEls.clear();
  }
  skills(s: Record<Ability, boolean>) {
    this.touch.querySelector<HTMLElement>('.t-dash')!.hidden = !s.dash;
    this.touch.querySelector<HTMLElement>('.t-bash')!.hidden = !s.bash;
  }

  life(hp: number, max: number, breath: number) {
    const key = `${hp}/${max}/${breath}`;
    if (key === this.seen) return;
    const was = Number(this.seen.split('/')[0] || hp);
    this.seen = key;
    this.full = hp >= max;
    this.calm = 0;
    const p = this.petals;
    p.setAttribute('aria-label', `꽃잎 ${hp}장, 최대 ${max}장`);
    while (p.children.length > max) p.lastElementChild!.remove();
    while (p.children.length < max) {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', '0 0 24 24');
      s.innerHTML = `<path class="edge" d="${PETAL}"/><path class="fill" d="${PETAL}"/>`;
      p.append(s);
    }
    [...p.children].forEach((c, i) => {
      c.classList.toggle('on', i < hp);
      c.classList.toggle('last', hp === 1 && i === 0);
      (c as SVGElement).style.setProperty('--b', i === hp ? String(breath / 8) : i < hp ? '1' : '0');
      if (i >= hp && i < was) this.pulse(c, 'lost');
      if (i < hp && i >= was) this.pulse(c, 'gain');
    });
  }
  /** Three seeds of light make a petal. The row shows itself only when one is found. */
  seeds(n: number) {
    const k = ((n - 1) % 3) + 1;
    this.pips.innerHTML = [1, 2, 3].map((i) => `<svg viewBox="-8 -8 16 16" class="${i < k ? 'done' : i === k ? 'done new' : ''}">${MARK.seed}</svg>`).join('');
    this.pips.hidden = false;
    this.pipT = 6;
  }
  private pulse(e: Element, c: string) {
    e.classList.remove('lost', 'gain');
    void (e as HTMLElement).getBoundingClientRect();
    e.classList.add(c);
  }

  /** While a guardian's name is still called out, its bar waits: the same words never stand there twice. */
  private crest = false;
  /** `high` is for guardians: the name stands above them, where its bar will be. */
  region(name: string, sub = '', long = false, high = false) {
    const p = this.place;
    p.querySelector('strong')!.textContent = name;
    p.querySelector('span')!.textContent = sub;
    p.classList.remove('on');
    void p.offsetWidth;
    p.classList.toggle('long', long);
    p.classList.toggle('high', high);
    p.classList.add('on');
    this.crest = high;
    p.onanimationend = p.onanimationcancel = () => (this.crest = false);
  }
  whisper(text: string, sec = 0) {
    if (this.whisperQ.some((q) => q[0] === text) || (this.whisperT > 0 && this.whisperEl.textContent === text)) return;
    this.whisperQ.push([text, sec || 2.2 + text.length * 0.075]);
  }
  /** The few lines of the story itself. They stand larger than anything the light says on the way. `high` keeps them clear of a cat that runs low. */
  tale(text: string | null, skip?: (() => void) | null, high = false) {
    const e = $('tale'),
      p = e.querySelector('p')!,
      b = e.querySelector('button')!;
    if (skip !== undefined) {
      b.hidden = !skip;
      e.onclick = skip;
      e.classList.toggle('held', !!skip);
    }
    clearTimeout(this.taleT);
    e.classList.toggle('off', text === null);
    if (text === null) {
      this.taleT = window.setTimeout(() => (e.hidden = true), 700);
      return;
    }
    e.hidden = false;
    e.classList.toggle('high', high);
    p.classList.remove('on');
    p.textContent = text;
    if (!text) return;
    void p.offsetWidth;
    p.classList.add('on');
  }
  private taleT = 0;
  hushWhisper() {
    this.whisperQ = [];
    this.whisperT = Math.min(this.whisperT, 0.01);
  }
  bossBar(name: string | null, frac = 1, note = '', open = false) {
    const b = this.boss;
    b.hidden = !name || this.crest;
    if (!name) {
      this.lagHp = 1;
      return;
    }
    // The great name and the small one never stand on top of each other.
    if (!b.hidden && this.place.classList.contains('high')) this.place.classList.remove('on');
    b.querySelector('b')!.textContent = name;
    b.querySelector<HTMLElement>('i')!.style.transform = `scaleX(${Math.max(0, frac)})`;
    this.lagHp = frac > this.lagHp ? frac : this.lagHp + (frac - this.lagHp) * 0.06;
    b.querySelector<HTMLElement>('u')!.style.transform = `scaleX(${Math.max(0, this.lagHp)})`;
    b.querySelector('small')!.textContent = note;
    b.classList.toggle('open', open);
  }

  static keys(key: string, d: Device) {
    if (d === 'touch') return '';
    const c = caps(key, d);
    return c.map((k) => `<kbd>${k}</kbd>`).join(key === 'attack' || key === 'bash' ? '<em>또는</em>' : '');
  }
  /** The same button that stands on the glass, for pages that name it. */
  static button(key: string): string {
    const from = key === 'map' ? '#btn-map .glyph' : `${TOUCH_BUTTON[key]} svg`;
    return `<span class="btn">${document.querySelector(from)?.outerHTML ?? '<i></i>'}</span>`;
  }
  /**
   * Lessons float in the world where they are useful and leave once the player has understood.
   * They never cover the cat: when it comes under one, the words rise and ride above its head.
   */
  teach(list: { id: string; x: number; y: number; key: string; text: string }[], stage: Stage, cat = { x: 0, y: 0 }) {
    if (!this.card.hidden) list = [];
    const live = new Set(list.map((h) => h.id));
    for (const [id, e] of this.hintEls)
      if (!live.has(id)) {
        e.classList.remove('on');
        const sel = TOUCH_BUTTON[e.dataset.key!];
        if (sel) this.touch.querySelector(sel)?.classList.remove('call');
        setTimeout(() => e.remove(), 400);
        this.hintEls.delete(id);
      }
    for (const h of list) {
      let e = this.hintEls.get(h.id);
      if (!e) {
        e = document.createElement('div');
        e.className = 'hint';
        e.dataset.key = h.key;
        e.innerHTML = `${Hud.keys(h.key, this.device)}<span>${h.text}</span>`;
        this.hints.append(e);
        this.hintEls.set(h.id, e);
        void e.offsetWidth;
        e.classList.add('on');
        if (this.device === 'touch' && TOUCH_BUTTON[h.key]) this.touch.querySelector(TOUCH_BUTTON[h.key])?.classList.add('call');
      }
      const [hx, hy] = stage.screen(h.x, h.y);
      const [cx, cy] = stage.screen(cat.x, cat.y);
      const z = stage.cam.z;
      const half = e.offsetWidth / 2;
      const x = Math.max(half + 14, Math.min(stage.cam.w - half - 14, hx));
      const home = Math.max(76, Math.min(stage.cam.h - 90, hy));
      // Fully out of the way by the time the cat is under the first letter, and back a few steps after the last.
      const k = Math.max(0, Math.min(1, 1 - (Math.abs(x - cx) - half - 44 * z) / (130 * z)));
      const y = home + k * k * (3 - 2 * k) * Math.min(0, cy - 40 * z - e.offsetHeight / 2 - home);
      e.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-50%)`;
    }
  }
  ask(text: string | null, x = 0, y = 0) {
    const p = this.prompt;
    if (!text) {
      p.hidden = true;
      return;
    }
    // On a touch screen the words themselves are the button.
    const html = `${this.device === 'touch' ? '' : Hud.keys('use', this.device)}<span>${text}</span>`;
    if (p.innerHTML !== html) p.innerHTML = html;
    p.hidden = false;
    p.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
  }
  gift(a: Ability): Promise<void> {
    const c = this.card;
    c.querySelector('strong')!.textContent = SHOWN[a][0];
    c.querySelector('p')!.textContent = SHOWN[a][1];
    c.querySelector('span')!.innerHTML = Hud.keys(ABILITY_KEY[a], this.device);
    c.hidden = false;
    c.classList.remove('off');
    this.place.classList.remove('on');
    this.hushWhisper();
    return new Promise((ok) =>
      setTimeout(() => {
        c.classList.add('off');
        setTimeout(() => (c.hidden = true), 400);
        ok();
      }, 2300),
    );
  }

  /** `y` is how low the cat stands on the screen, from 0 to 1. Words never cover it. */
  frame(dt: number, y = 0.5) {
    this.whisperT -= dt;
    if (this.whisperT <= 0) {
      const n = this.whisperQ.shift();
      if (n) {
        this.whisperEl.textContent = n[0];
        this.whisperT = n[1];
        this.whisperEl.classList.toggle('up', y > 0.62);
        this.whisperEl.classList.add('on');
      } else this.whisperEl.classList.remove('on');
    }
    // Whole petals in a quiet moment need no attention.
    this.calm = this.boss.hidden && this.pipT <= 0 ? this.calm + dt : 0;
    this.petals.classList.toggle('calm', this.full && this.calm > 4);
    if (this.pipT > 0 && (this.pipT -= dt) <= 0) this.pips.hidden = true;
  }
}
