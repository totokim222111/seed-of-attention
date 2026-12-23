import type { Input } from './input';

export type Move = 'up' | 'down' | 'left' | 'right';
export interface Item {
  label: string;
  note?: string;
  run?: () => void;
  off?: boolean;
  main?: boolean;
  current?: boolean;
  /** A slider or a switch instead of a button. */
  range?: { value: number; set: (v: number) => void };
  flip?: { value: boolean; set: (v: boolean) => void };
}
export interface Page {
  title: string;
  text?: string;
  items?: Item[];
  body?: HTMLElement;
  back?: () => void;
  wide?: boolean;
  /** Lets the picture behind show through. */
  clear?: boolean;
  /** Takes the whole screen and finds its own way between its buttons. */
  full?: boolean;
  move?: (d: Move) => boolean;
  /** A quieter second line. */
  note?: string;
  /** Called once the page stands and can be measured. */
  ready?: () => void;
}

/** One quiet page for every menu: a title, a few lines of text to choose from, the world dimmed behind. */
export class Panel {
  private el = document.getElementById('panel')!;
  private body = this.el.querySelector<HTMLElement>('.panel-body')!;
  private back: (() => void) | null = null;
  private last: Element | null = null;
  private page: Page | null = null;
  open = false;
  /** When the page now showing came up. */
  private since = 0;
  onToggle: (open: boolean) => void = () => {};
  constructor(readonly input: Input) {
    this.el.addEventListener('keydown', (e) => {
      const way = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Move>)[e.key];
      if (!way) return;
      if (this.move(way)) e.preventDefault();
      else if (way === 'up' || way === 'down') {
        e.preventDefault();
        this.walk(way === 'up' ? -1 : 1);
      }
    });
    // Pressing and letting go beside a page closes it. Closing on the press alone would let the same finger push what lies
    // behind, and the second half of a double tap still belongs to the button that opened the page.
    let beside = false;
    this.el.addEventListener('pointerdown', (e) => (beside = e.target === this.el && performance.now() - this.since > 450));
    this.el.addEventListener('click', (e) => {
      if (beside && e.target === this.el) this.back?.();
    });
  }
  /** Pages with a shape of their own answer to all four directions. */
  move(d: Move) {
    return this.page?.move?.(d) ?? false;
  }
  walk(d: number) {
    const f = [...this.body.querySelectorAll<HTMLElement>('button:not(:disabled),input')];
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    f[(i + d + f.length) % f.length].focus();
  }
  show(p: Page) {
    this.since = performance.now();
    if (!this.open) {
      this.last = document.activeElement;
      this.open = true;
      document.body.classList.add('in-menu');
      this.input.muted = true;
      this.input.clear();
      this.onToggle(true);
    }
    this.back = p.back ?? (() => this.close());
    this.page = p;
    const b = this.body;
    b.replaceChildren();
    b.classList.toggle('wide', !!p.wide);
    b.classList.toggle('full', !!p.full);
    this.el.classList.toggle('clear', !!p.clear);
    const h = document.createElement('h2');
    h.textContent = p.title;
    b.append(h);
    if (p.text) {
      const t = document.createElement('p');
      t.textContent = p.text;
      b.append(t);
    }
    if (p.note) {
      const t = document.createElement('p');
      t.className = 'note';
      t.textContent = p.note;
      b.append(t);
    }
    if (p.body) b.append(p.body);
    if (p.items?.length) {
      const list = document.createElement('div');
      list.className = 'choices';
      for (const i of p.items) list.append(this.item(i));
      b.append(list);
    }
    this.el.hidden = false;
    b.scrollTop = 0;
    b.style.animation = 'none';
    void b.offsetWidth;
    b.style.animation = '';
    p.ready?.();
    // A name field must not pull up the phone's keyboard by itself.
    b.querySelector<HTMLElement>(p.full || b.querySelector('input[type=text]') ? '.main' : '.main,button:not(:disabled),input')?.focus({ preventScroll: true });
  }
  private item(i: Item): HTMLElement {
    if (i.range || i.flip) {
      const l = document.createElement('label');
      l.className = 'dial';
      const s = document.createElement('span');
      s.textContent = i.label;
      const n = document.createElement('input');
      l.append(s, n);
      if (i.range) {
        n.type = 'range';
        n.min = '0';
        n.max = '100';
        n.step = '5';
        n.value = String(Math.round(i.range.value * 100));
        n.style.setProperty('--v', n.value + '%');
        n.oninput = () => {
          n.style.setProperty('--v', n.value + '%');
          i.range!.set(Number(n.value) / 100);
        };
      } else {
        n.type = 'checkbox';
        n.checked = i.flip!.value;
        n.onchange = () => i.flip!.set(n.checked);
      }
      if (i.note) {
        const q = document.createElement('small');
        q.textContent = i.note;
        l.append(q);
      }
      return l;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = i.label;
    if (i.note) {
      const s = document.createElement('small');
      s.textContent = i.note;
      b.append(s);
    }
    b.disabled = !!i.off;
    b.classList.toggle('main', !!i.main);
    if (i.current) b.setAttribute('aria-current', 'true');
    b.onclick = () => i.run?.();
    return b;
  }
  goBack() {
    this.back?.();
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.page = null;
    document.body.classList.remove('in-menu');
    this.el.hidden = true;
    this.input.muted = false;
    this.input.clear();
    // The buttons over the journey must not keep the focus, or Space would press them instead of jumping.
    const last = this.last as HTMLElement | null;
    if (last?.closest?.('#hud')) (document.activeElement as HTMLElement | null)?.blur?.();
    else last?.focus?.({ preventScroll: true });
    this.onToggle(false);
  }
}
