import type { Input } from './input';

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
}

/** One quiet page for every menu: a title, a few lines of text to choose from, the world dimmed behind. */
export class Panel {
  private el = document.getElementById('panel')!;
  private body = this.el.querySelector<HTMLElement>('.panel-body')!;
  private back: (() => void) | null = null;
  private last: Element | null = null;
  open = false;
  onToggle: (open: boolean) => void = () => {};
  constructor(readonly input: Input) {
    this.el.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (d) {
        e.preventDefault();
        this.walk(d);
      }
    });
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target === this.el) this.back?.();
    });
  }
  walk(d: number) {
    const f = [...this.body.querySelectorAll<HTMLElement>('button:not(:disabled),input')];
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    f[(i + d + f.length) % f.length].focus();
  }
  show(p: Page) {
    if (!this.open) {
      this.last = document.activeElement;
      this.open = true;
      document.body.classList.add('in-menu');
      this.input.muted = true;
      this.input.clear();
      this.onToggle(true);
    }
    this.back = p.back ?? (() => this.close());
    const b = this.body;
    b.replaceChildren();
    b.classList.toggle('wide', !!p.wide);
    const h = document.createElement('h2');
    h.textContent = p.title;
    b.append(h);
    if (p.text) {
      const t = document.createElement('p');
      t.textContent = p.text;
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
    b.querySelector<HTMLElement>('.main,button:not(:disabled),input')?.focus({ preventScroll: true });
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
    document.body.classList.remove('in-menu');
    this.el.hidden = true;
    this.input.muted = false;
    this.input.clear();
    (this.last as HTMLElement | null)?.focus?.();
    this.onToggle(false);
  }
}
