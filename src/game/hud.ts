import type { Ability, Level } from '../core/level';
import type { Sim } from '../core/sim';
import type { Stage } from '../view/stage';
import type { Device } from './input';
import { ABILITY_KEY, caps, SHOWN, TOUCH_BUTTON } from './story';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const PETAL = 'M12 2C16.5 8 19 13 16.6 17.6 15.4 20 13.6 21.4 12 22c-1.6-.6-3.4-2-4.6-4.4C5 13 7.5 8 12 2Z';

export class Hud {
  readonly root = $('hud');
  private petals = $('petals');
  private mini = $<HTMLCanvasElement>('minimap');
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
  private mapPic: HTMLCanvasElement | null = null;
  private mapK = 0.05;
  private miniT = 0;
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
  private pulse(e: Element, c: string) {
    e.classList.remove('lost', 'gain');
    void (e as HTMLElement).getBoundingClientRect();
    e.classList.add(c);
  }

  region(name: string, sub = '', long = false) {
    const p = this.place;
    p.querySelector('strong')!.textContent = name;
    p.querySelector('span')!.textContent = sub;
    p.classList.remove('on');
    void p.offsetWidth;
    p.classList.toggle('long', long);
    p.classList.add('on');
  }
  whisper(text: string, sec = 0) {
    if (this.whisperQ.some((q) => q[0] === text) || (this.whisperT > 0 && this.whisperEl.textContent === text)) return;
    this.whisperQ.push([text, sec || 2.2 + text.length * 0.075]);
  }
  /** The few lines of the story itself. They stand larger than anything the light says on the way. */
  tale(text: string | null, skip?: (() => void) | null) {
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
    b.hidden = !name;
    if (!name) {
      this.lagHp = 1;
      return;
    }
    b.querySelector('b')!.textContent = name;
    b.querySelector<HTMLElement>('i')!.style.transform = `scaleX(${Math.max(0, frac)})`;
    this.lagHp = frac > this.lagHp ? frac : this.lagHp + (frac - this.lagHp) * 0.06;
    b.querySelector<HTMLElement>('u')!.style.transform = `scaleX(${Math.max(0, this.lagHp)})`;
    b.querySelector('small')!.textContent = note;
    b.classList.toggle('open', open);
  }

  static keys(key: string, d: Device) {
    const c = caps(key, d);
    return c.map((k) => `<kbd>${k}</kbd>`).join(key === 'attack' || key === 'bash' ? '<em>또는</em>' : '');
  }
  /** Lessons float in the world where they are useful and leave once the player has understood. */
  teach(list: { id: string; x: number; y: number; key: string; text: string }[], stage: Stage) {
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
      const [x, y] = stage.screen(h.x, h.y);
      const hw = e.offsetWidth / 2 + 14;
      e.style.transform = `translate(${Math.round(Math.max(hw, Math.min(stage.cam.w - hw, x)))}px,${Math.round(Math.max(76, Math.min(stage.cam.h - 90, y)))}px) translate(-50%,-50%)`;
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

  // ------------------------------------------------------------------ map
  prepareMap(L: Level) {
    const k = (this.mapK = Math.min(0.12, 1500 / L.w));
    const c = document.createElement('canvas');
    c.width = Math.ceil(L.w * k);
    c.height = Math.ceil(L.h * k);
    const g = c.getContext('2d')!;
    const img = g.createImageData(c.width, c.height);
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        const d = L.sdf.at((x + 0.5) / k, (y + 0.5) / k);
        const i = (y * c.width + x) * 4;
        const rim = Math.max(0, 1 - Math.abs(d + 4) / (1.15 / k));
        img.data[i] = 150 + rim * 70;
        img.data[i + 1] = 226 + rim * 29;
        img.data[i + 2] = 220 + rim * 30;
        img.data[i + 3] = d < 0 ? 44 + rim * 190 : rim * 120;
      }
    g.putImageData(img, 0, 0);
    g.strokeStyle = '#e9fff9aa';
    g.lineWidth = 1.4;
    for (const p of L.plats) {
      g.beginPath();
      g.moveTo(p.x * k, p.y * k);
      g.lineTo((p.x + p.w) * k, p.y * k);
      g.stroke();
    }
    this.mapPic = c;
  }
  private marks(g: CanvasRenderingContext2D, sim: Sim, k: number, s: number) {
    const L = sim.L;
    const dot = (x: number, y: number, r: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x * k, y * k, r * s, 0, 7);
      g.fill();
    };
    L.doors.forEach((d, i) => {
      if (sim.doors[i] >= 1) return;
      g.fillStyle = '#ffd98e';
      g.fillRect((d.x + d.w / 2) * k - 1.2 * s, d.y * k, 2.4 * s, d.h * k);
    });
    for (const q of L.shrines) {
      g.save();
      g.translate(q.x * k, (q.y - 40) * k);
      g.rotate(Math.PI / 4);
      g.fillStyle = '#8df5e8';
      g.fillRect(-2.6 * s, -2.6 * s, 5.2 * s, 5.2 * s);
      g.restore();
    }
    for (const q of L.pickups) if (q.kind === 'ability' && !sim.got.includes(q.id)) dot(q.x, q.y, 3.4, '#ffe08a');
    if (sim.boss && sim.boss.hp > 0) dot(sim.boss.x, sim.boss.y, 4, '#ff8296');
    for (const p of L.portals) dot(p.x + p.w / 2, p.y + p.h / 2, 3, '#cfe0ff');
    const w = L.path[Math.min(L.path.length - 1, sim.way + 1)];
    if (w) {
      g.strokeStyle = '#ffe9a8';
      g.lineWidth = 1.4 * s;
      g.beginPath();
      g.arc(w[0] * k, w[1] * k, 4 * s, 0, 7);
      g.stroke();
    }
    const a = sim.actors[0];
    dot(a.x, a.y, 5.4, '#ffffff55');
    dot(a.x, a.y, 3, '#ffffff');
  }
  private drawMini(sim: Sim) {
    const c = this.mini,
      g = c.getContext('2d')!;
    const a = sim.actors[0];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    if (!this.mapPic) return;
    const k = 0.085,
      z = k / this.mapK;
    g.translate(c.width / 2 - a.x * k, c.height / 2 - a.y * k);
    g.drawImage(this.mapPic, 0, 0, this.mapPic.width * z, this.mapPic.height * z);
    this.marks(g, sim, k, 1.35);
  }
  /** The whole region, cropped to the height that is really walked. */
  fullMap(c: HTMLCanvasElement, sim: Sim) {
    const m = this.mapPic!,
      k = this.mapK,
      ys = sim.L.path.map((p) => p[1]);
    const top = Math.max(0, Math.min(...ys) - 420) * k,
      low = Math.min(m.height, (Math.max(...ys) + 260) * k);
    const z = Math.min(c.width / m.width, c.height / (low - top));
    // A long low region gets a long low page.
    c.height = Math.min(c.height, Math.ceil((low - top) * z) + 40);
    c.style.aspectRatio = `${c.width} / ${c.height}`;
    const g = c.getContext('2d')!;
    const x = (c.width - m.width * z) / 2,
      y = (c.height - (low - top) * z) / 2;
    g.save();
    g.beginPath();
    g.rect(x, y, m.width * z, (low - top) * z);
    g.clip();
    g.translate(x, y - top * z);
    g.drawImage(m, 0, 0, m.width * z, m.height * z);
    this.marks(g, sim, k * z, 2);
    g.restore();
  }

  frame(dt: number, sim: Sim | null) {
    this.whisperT -= dt;
    if (this.whisperT <= 0) {
      const n = this.whisperQ.shift();
      if (n) {
        this.whisperEl.textContent = n[0];
        this.whisperT = n[1];
        this.whisperEl.classList.add('on');
      } else this.whisperEl.classList.remove('on');
    }
    if (sim && (this.miniT -= dt) <= 0) {
      this.miniT = 0.1;
      this.drawMini(sim);
    }
  }
}
