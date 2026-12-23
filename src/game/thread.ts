import type { Stop } from './way';
import { goal } from './way';

const NS = 'http://www.w3.org/2000/svg';
const W = 200,
  H = 32;
/** Marks are drawn around their own middle and shared by the line over the journey and the map. */
export const MARK: Record<string, string> = {
  shrine: '<path d="M0-5 4 0 0 5-4 0Z"/>',
  gift: '<path d="M0-6Q.8-.8 6 0 .8.8 0 6-.8.8-6 0-.8-.8 0-6Z"/>',
  seed: '<path d="M0-5.4C3.2-2 4.2.6 3.2 2.9A3.7 3.7 0 0 1 0 5.2 3.7 3.7 0 0 1-3.2 2.9C-4.2.6-3.2-2 0-5.4Z"/>',
  guardian: '<circle r="4.4"/><circle class="eye" r="1.5"/>',
  asleep: '<path d="M0-1.2C-2.4-3.2-1.8-6 0-6S2.4-3.2 0-1.2ZM1.1-.4C1.2-3.4 4-4.4 5.4-2.6S3.6.8 1.1-.4ZM.7 1C3.4.2 5.4 2.4 4.2 4.4S.4 3.8.7 1ZM-.7 1C-.4 3.8-3 6.4-4.2 4.4S-3.4.2-.7 1ZM-1.1-.4C-3.6.8-6.4-.8-5.4-2.6S-1.2-3.4-1.1-.4Z"/>',
  gate: '<path d="M-4 5V-.8a4 4 0 0 1 8 0V5"/>',
};
export const markOf = (q: Stop) => (q.kind === 'guardian' && q.done ? MARK.asleep : MARK[q.kind]);

/** A quiet bend, so that it reads as the trail of the light and not as a bar that fills. */
const bend = (u: number): [number, number] => [9 + u * (W - 18), H / 2 + Math.sin(u * 8.4 + 0.7) * 3.4];

/** The way through a region as one line of light: bright behind the cat, with small marks for what lies ahead. */
export class Thread {
  readonly root = document.getElementById('btn-map') as HTMLButtonElement;
  private svg = document.getElementById('thread') as unknown as SVGSVGElement;
  private walked: SVGPathElement | null = null;
  private bead: SVGGElement | null = null;
  private done = new Set<string>();
  /** Where each mark truly lies and where it is drawn, so that neighbours never cover each other. */
  private pins: [number, number][] = [];
  private far = 0;
  private at = 0;
  private wake = 0;

  /** Nothing to follow: the line and its map leave the screen. */
  hide() {
    this.root.hidden = true;
    this.bead = null;
    this.done.clear();
  }
  load(list: Stop[], fresh: boolean) {
    this.root.hidden = false;
    const pts = Array.from({ length: 61 }, (_, i) => bend(i / 60).map((v) => v.toFixed(1)).join(' '));
    const d = 'M' + pts.join('L');
    const next = goal(list);
    const marks = list.filter((q) => q.kind !== 'seed');
    const u = marks.map((q) => q.at);
    const gap = 16 / (W - 18);
    for (let i = u.length - 2; i >= 0; i--) u[i] = Math.min(u[i], u[i + 1] - gap);
    for (let i = 1; i < u.length; i++) u[i] = Math.max(u[i], u[i - 1] + gap);
    this.pins = [[0, 0], ...marks.map((q, i): [number, number] => [q.at, u[i]]), [1, Math.max(1, u[u.length - 1] ?? 1)]];
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.svg.innerHTML =
      `<path class="under" d="${d}"/><path class="way" d="${d}"/><path class="walked" pathLength="100" d="${d}"/>` +
      marks
        .map((q, i) => {
          const [x, y] = bend(u[i]);
          const lit = !fresh && q.done && !this.done.has(q.id);
          return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><g class="mark ${q.kind}${q.done ? ' done' : ''}${q === next ? ' next' : ''}${lit ? ' lit' : ''}">${markOf(q)}</g></g>`;
        })
        .join('');
    this.bead = document.createElementNS(NS, 'g');
    this.bead.setAttribute('class', 'bead');
    this.bead.innerHTML = '<circle r="7.5"/><circle r="3.2"/>';
    this.svg.append(this.bead);
    this.walked = this.svg.querySelector('.walked');
    this.done = new Set(list.filter((q) => q.done).map((q) => q.id));
    this.far = Math.max(fresh ? 0 : this.far, ...marks.filter((q) => q.done).map((q) => q.at));
    this.wake = fresh ? 5 : 3;
    if (fresh) this.at = -1;
  }
  private place(at: number) {
    let i = 1;
    while (i < this.pins.length - 1 && this.pins[i][0] < at) i++;
    const [a, u] = this.pins[i - 1],
      [b, v] = this.pins[i];
    return b > a ? u + ((v - u) * Math.max(0, Math.min(1, (at - a) / (b - a)))) : v;
  }
  frame(dt: number, part: number) {
    if (!this.bead) return;
    this.at = this.at < 0 ? part : this.at + (part - this.at) * Math.min(1, dt * 5);
    this.far = Math.max(this.far, this.at);
    const [x, y] = bend(this.place(this.at));
    this.bead.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    this.walked!.style.strokeDasharray = `${(this.place(this.far) * 100).toFixed(1)} 100`;
    this.wake -= dt;
    this.root.classList.toggle('awake', this.wake > 0);
  }
}
