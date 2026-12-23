import type { Level } from '../core/level';
import { clamp } from '../core/math';
import { REGIONS } from '../data/regions';
import { PAL } from '../view/art';
import { CELL, cellOf } from '../view/flora';
import { trace } from './lead';
import type { Move, Page } from './panel';
import type { SaveData } from './save';
import { MARK, markOf } from './thread';
import { dropsIn, goal, goalLine, land, stops } from './way';

export interface Atlas {
  save: SaveData;
  here: { id: string; x: number; y: number };
  /** Why nobody can leave right now. Empty when the way is free. */
  stuck: string;
  go(region: string, shrine: string): void;
  back(): void;
  turn(region: string): void;
}

/** How clearly each place is remembered: 1 where the cat has walked, fading into the dark over one square. */
class Memory {
  private g: Float32Array;
  private cols: number;
  private rows: number;
  constructor(L: Level, s: SaveData) {
    this.cols = Math.ceil(L.w / CELL) + 4;
    this.rows = Math.ceil(L.h / CELL) + 4;
    const { cols, rows } = this;
    const raw = new Float32Array(cols * rows);
    const mark = (x: number, y: number) => {
      const k = cellOf(x, y);
      const c = (k % 1000) + 2,
        r = ((k / 1000) | 0) + 2;
      if (c < cols && r < rows) raw[r * cols + c] = 1;
    };
    for (const k of s.trail[L.id] ?? []) mark((k % 1000) * CELL, ((k / 1000) | 0) * CELL);
    // Journeys from before the forest kept a memory still know every place up to their last rest.
    const pts = trace(L.id);
    const rests = L.shrines.filter((q) => s.shrines.includes(`${L.id}/${q.id}`));
    const over = s.bosses.includes(L.boss?.kind ?? '-') || s.seen.includes('sleep:' + L.id);
    const far = over ? 1e9 : Math.max(0, ...rests.map((q) => pts.reduce((b, p) => (Math.hypot(p.x - q.x, p.y - q.y) < Math.hypot(b.x - q.x, b.y - q.y) ? p : b), pts[0]).s));
    for (const p of pts) if (p.s <= far) mark(p.x, p.y);
    const g = (this.g = new Float32Array(cols * rows));
    for (let r = 1; r < rows - 1; r++)
      for (let c = 1; c < cols - 1; c++) {
        let v = 0;
        for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) v = Math.max(v, raw[(r + j) * cols + c + i] * (i && j ? 0.52 : i || j ? 0.78 : 1));
        g[r * cols + c] = v;
      }
  }
  at(x: number, y: number) {
    const fx = Math.max(0, Math.min(this.cols - 1.01, x / CELL + 1.5)),
      fy = Math.max(0, Math.min(this.rows - 1.01, y / CELL + 1.5));
    const c = fx | 0,
      r = fy | 0,
      u = fx - c,
      v = fy - r,
      k = r * this.cols + c,
      g = this.g;
    const q = (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + this.cols] * (1 - u) + g[k + this.cols + 1] * u) * v;
    // Memory frays at its edges. Straight borders would show the squares it is kept in.
    const fray = Math.sin(x * 0.011 + Math.sin(y * 0.017) * 1.9) * Math.cos(y * 0.014 + Math.sin(x * 0.0093) * 2.2);
    const t = Math.max(0, Math.min(1, (q - 0.26 - fray * 0.2) / 0.5));
    return t * t * (3 - 2 * t);
  }
}

const STRIP = 48;
/**
 * The region as a cut through the ground: lit air where the cat has been, a bright line where it can stand. It unfolds
 * from where the cat is, a few strips with every picture, so the page is there at once however slow the machine is.
 */
function paint(L: Level, m: Memory, k: number, top: number, w: number, h: number, from: number): HTMLCanvasElement[] {
  const low = top + h / k;
  const s = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1.9e6 / (w * h)));
  const [c, over] = [0, 1].map(() => {
    const e = document.createElement('canvas');
    e.width = Math.round(w * s);
    e.height = Math.round(h * s);
    return e;
  });
  const ground = c.getContext('2d')!,
    g = over.getContext('2d')!;
  const p = PAL[L.biome];
  const px = 1 / (k * s);
  const thick = 0.95 / k;
  const wet = L.water.filter((q) => !p.mist);
  /** Bright regions are drawn a little darker, dark ones a little brighter, so that every page reads alike. */
  const tone = 0.34 / Math.max(...p.haze);
  const strip = (i0: number) => {
    const n = Math.min(STRIP, c.width - i0);
    const img = ground.createImageData(n, c.height);
    for (let j = 0; j < c.height; j++) {
      const y = top + (j + 0.5) * px;
      for (let i = 0; i < n; i++) {
        const x = (i0 + i + 0.5) * px;
        const rim = Math.min(1, (y - top) / 90, (low - y) / 90, x / 120, (L.w - x) / 120);
        const f = m.at(x, y) * (rim < 1 ? rim * rim * (3 - 2 * rim) : 1);
        if (f < 0.01) continue;
        const d = L.sdf.at(x, y);
        const o = (j * n + i) * 4;
        let r: number, gg: number, b: number, al: number;
        if (d >= 0) {
          const near = Math.exp(-d / 42);
          const mist = Math.sin(x * 0.0061 + y * 0.004 + Math.sin(x * 0.0023) * 2) * Math.sin(y * 0.0083 - x * 0.0019);
          const v = 1.12 - (0.5 * (y - top)) / (low - top) + 0.16 * mist + 0.7 * near;
          r = p.haze[0] * v * tone + p.rim[0] * near * 0.1;
          gg = p.haze[1] * v * tone + p.rim[1] * near * 0.1;
          b = p.haze[2] * v * tone + p.rim[2] * near * 0.1;
          al = 0.8 + 0.16 * near;
          for (const q of wet)
            if (x > q.x && x < q.x + q.w && y > q.y) {
              const u = Math.exp(-(y - q.y) / 30);
              r = r * 0.5 + p.liquid[1][0] * 0.7 + p.liquid[0][0] * u * 0.5;
              gg = gg * 0.5 + p.liquid[1][1] * 0.7 + p.liquid[0][1] * u * 0.5;
              b = b * 0.5 + p.liquid[1][2] * 0.7 + p.liquid[0][2] * u * 0.5;
              al = 0.9;
            }
        } else {
          const u = Math.exp(d / 34);
          r = p.deep[0] * 0.7 + p.haze[0] * u * 0.55 * tone;
          gg = p.deep[1] * 0.7 + p.haze[1] * u * 0.55 * tone;
          b = p.deep[2] * 0.7 + p.haze[2] * u * 0.55 * tone;
          al = 0.94;
        }
        const e = d / thick;
        if (e > -3 && e < 3) {
          const up = Math.max(0, Math.min(1, (L.sdf.at(x, y - 9) - L.sdf.at(x, y + 9)) / 14));
          const l = Math.exp(-e * e) * (0.42 + 0.58 * up);
          r += (p.rim[0] * 0.55 + 0.45 - r) * l;
          gg += (p.rim[1] * 0.55 + 0.45 - gg) * l;
          b += (p.rim[2] * 0.55 + 0.45 - b) * l;
          al += (1 - al) * l;
        }
        img.data[o] = r * 255;
        img.data[o + 1] = gg * 255;
        img.data[o + 2] = b * 255;
        img.data[o + 3] = al * f * 255;
      }
    }
    ground.putImageData(img, i0, 0);
  };
  const due = Array.from({ length: Math.ceil(c.width / STRIP) }, (_, i) => i * STRIP).sort((a, b) => Math.abs(b + STRIP / 2 - from * k * s) - Math.abs(a + STRIP / 2 - from * k * s));
  // Light spreads from the cat to both sides and never shows the edge of a strip. All in pixels of the page.
  const SOFT = 90,
    still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lo = from * k,
    hi = lo,
    a = lo,
    b = lo,
    last = performance.now();
  const unfold = () => {
    const t = performance.now();
    const ease = still ? 1 : 1 - Math.exp((last - t) / 90);
    last = t;
    while (due.length && performance.now() - t < 9) {
      const i = due.pop()!;
      strip(i);
      lo = Math.min(lo, i / s);
      hi = Math.max(hi, (i + STRIP) / s);
    }
    const l = lo <= 0 ? -SOFT : lo,
      r = hi >= w ? w + SOFT : hi;
    a += (l - a) * ease;
    b += (r - b) * ease;
    const open = !due.length && a - l < 2 && r - b < 2;
    for (const e of [c, over]) e.style.maskImage = open ? '' : `linear-gradient(90deg, transparent ${a.toFixed(1)}px, #000 ${(a + SOFT).toFixed(1)}px, #000 ${(b - SOFT).toFixed(1)}px, transparent ${b.toFixed(1)}px)`;
    if (!open && (c.isConnected || !c.parentNode)) requestAnimationFrame(unfold);
  };
  unfold();
  g.setTransform(k * s, 0, 0, k * s, 0, -top * k * s);
  g.lineCap = 'round';
  g.strokeStyle = `rgb(${p.rim.map((v) => Math.round((v * 0.5 + 0.5) * 255)).join(' ')})`;
  g.lineWidth = 1.7 / k;
  for (const q of L.plats) {
    g.globalAlpha = m.at(q.x + q.w / 2, q.y) * 0.8;
    g.beginPath();
    g.moveTo(q.x, q.y);
    g.lineTo(q.x + q.w, q.y);
    g.stroke();
  }
  // The way that was walked, as the light left it.
  g.fillStyle = '#fff3cf';
  let step = 0;
  for (const q of trace(L.id)) {
    if (q.s < step) continue;
    step = q.s + 7.5 / k;
    const f = m.at(q.x, q.y);
    if (f < 0.35) continue;
    g.globalAlpha = f * 0.62;
    g.beginPath();
    g.arc(q.x, q.y, 1.15 / k, 0, 7);
    g.fill();
  }
  return [c, over];
}

const svg = (inner: string) => `<svg viewBox="-9 -9 18 18" aria-hidden="true">${inner}</svg>`;

/** The whole forest on one page: names above, the chosen region as far as it is remembered, one line of what comes next. */
export function atlas(a: Atlas, id: string): Page {
  const { save, here } = a;
  const known = REGIONS.map((r) => r.id === here.id || save.shrines.some((q) => q.startsWith(r.id + '/')) || save.seen.includes('sleep:' + r.id));
  const region = REGIONS.find((r) => r.id === id)!;
  const L = land(id);
  const list = stops(L, save);
  const next = goal(list);
  const m = new Memory(L, save);

  const body = document.createElement('div');
  body.className = 'atlas';
  const tabs = document.createElement('nav');
  tabs.className = 'lands';
  tabs.setAttribute('aria-label', '숲 고르기');
  REGIONS.forEach((r, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.disabled = !known[i];
    b.textContent = known[i] ? r.name : '';
    if (!known[i]) b.setAttribute('aria-label', '아직 가 보지 않은 숲');
    if (r.id === id) b.setAttribute('aria-current', 'true');
    b.onclick = () => r.id !== id && a.turn(r.id);
    tabs.append(b);
  });

  const found = document.createElement('div');
  found.className = 'found';
  const seeds = list.filter((q) => q.kind === 'seed');
  const [n, all] = dropsIn(id, save);
  found.innerHTML = `<span class="seeds" role="img" aria-label="빛씨앗 ${seeds.length}개 중 ${seeds.filter((q) => q.done).length}개"><b>빛씨앗</b>${seeds.map((q) => svg(`<g class="${q.done ? 'done' : ''}">${MARK.seed}</g>`)).join('')}</span><span><b>빛방울</b>${n} / ${all}</span>`;

  const scroll = document.createElement('div');
  scroll.className = 'land';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  scroll.append(sheet);
  const air = document.createElement('i');
  air.className = 'air';
  air.style.backgroundImage = `url(/assets/v17/bg_${L.biome}.webp)`;
  body.append(air, tabs, found, scroll);
  const spots: HTMLButtonElement[] = [];

  /** Sizes are only known once the page stands. */
  const lay = () => {
    const W = scroll.clientWidth,
      H = scroll.clientHeight;
    const ys = L.path.map((p) => p[1]);
    const top = Math.max(-60, Math.min(...ys) - 330),
      low = Math.min(L.h + 40, Math.max(...ys) + 250);
    const k = clamp((H - 34) / (low - top), 0.02, 0.32);
    const w = Math.round(L.w * k),
      h = Math.round((low - top) * k);
    sheet.style.width = w + 'px';
    sheet.style.height = h + 'px';
    sheet.style.marginInline = Math.max(0, (W - w) / 2) + 'px';
    sheet.style.marginTop = Math.max(0, (H - h) / 2) + 'px';
    const at = id === here.id ? here.x : (L.shrines.filter((q) => save.shrines.includes(`${id}/${q.id}`)).pop()?.x ?? L.spawn[0]);
    const pic = paint(L, m, k, top, w, h, at);
    pic[0].setAttribute('role', 'img');
    pic[0].setAttribute('aria-label', `${region.name}에서 지나온 길`);
    pic[1].setAttribute('aria-hidden', 'true');
    sheet.append(...pic);
    const put = (e: HTMLElement, x: number, y: number) => {
      e.style.left = x * k + 'px';
      e.style.top = (y - top) * k + 'px';
      sheet.append(e);
    };
    // A forest that is awake shows where its last seeds lie, so nobody has to search every corner twice.
    const awake = save.seen.includes('sleep:' + id) || list.some((q) => q.kind === 'guardian' && q.done);
    for (const q of list) {
      const seen = q.done || q === next || m.at(q.x, q.y - 30) > 0.5 || (awake && q.kind === 'seed');
      if (!seen) continue;
      const go = q.kind === 'shrine' && q.done;
      const e = document.createElement(go ? 'button' : 'div');
      e.className = `spot ${q.kind}${q.done ? ' done' : ''}${q === next ? ' next' : ''}`;
      const quiet = q.kind === 'seed' || (q.kind === 'guardian' && !q.done && !save.seen.includes('met:' + q.id));
      e.innerHTML = svg(`<g>${markOf(q)}</g>`) + (quiet ? '' : `<span>${q.name}</span>`);
      if (e instanceof HTMLButtonElement) {
        e.type = 'button';
        e.disabled = !!a.stuck;
        e.onclick = () => a.go(id, q.id);
        e.onfocus = () => e.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
        spots.push(e);
      }
      put(e, q.x, q.y - (q.kind === 'shrine' ? 46 : q.kind === 'guardian' ? 90 : q.kind === 'gate' ? 60 : 0));
    }
    if (id === here.id) {
      const cat = document.createElement('div');
      cat.className = 'spot cat';
      put(cat, here.x, here.y);
    }
    // Names stay on the page, and those that would run into each other step below their mark.
    let right = -1e9;
    const page = (w > W ? sheet : scroll).getBoundingClientRect();
    const names = [...sheet.querySelectorAll<HTMLElement>('.spot > span')].sort((p, q) => p.getBoundingClientRect().left - q.getBoundingClientRect().left);
    for (const e of names) {
      const r = e.getBoundingClientRect();
      const dx = Math.max(0, page.left + 10 - r.left) - Math.max(0, r.right - page.right + 10);
      if (dx) e.style.translate = Math.round(dx) + 'px 0';
    }
    for (const e of names) {
      const r = e.getBoundingClientRect();
      if (r.left < right + 8) e.parentElement!.classList.add('low');
      else right = r.right;
    }
    scroll.scrollLeft = at * k - W / 2;
    const over = w > W + 4;
    scroll.classList.toggle('wide', over);
    if (over) drag(scroll);
  };

  const move = (d: Move): boolean => {
    const back = body.parentElement!.querySelector<HTMLElement>('.choices .main')!;
    const free = spots.filter((b) => !b.disabled);
    const rows: HTMLElement[][] = [[...tabs.querySelectorAll<HTMLElement>('button:not(:disabled)')], free, [back]].filter((r) => r.length);
    const at = document.activeElement as HTMLElement;
    let r = rows.findIndex((q) => q.includes(at));
    if (r < 0) r = rows.length - 1;
    if (d === 'left' || d === 'right') {
      const i = rows[r].indexOf(at) + (d === 'left' ? -1 : 1);
      if (rows[r].length < 2) scroll.scrollBy({ left: d === 'left' ? -260 : 260, behavior: 'smooth' });
      else rows[r][Math.max(0, Math.min(rows[r].length - 1, i))].focus({ preventScroll: rows[r] === free });
      return true;
    }
    const to = rows[Math.max(0, Math.min(rows.length - 1, r + (d === 'up' ? -1 : 1)))];
    if (to === rows[r]) return true;
    const mid = scroll.getBoundingClientRect().left + scroll.clientWidth / 2;
    const near = to === free ? [...free].sort((p, q) => Math.abs(p.getBoundingClientRect().x - mid) - Math.abs(q.getBoundingClientRect().x - mid))[0] : (to.find((e) => e.hasAttribute('aria-current')) ?? to[0]);
    near.focus({ preventScroll: true });
    return true;
  };

  return {
    title: region.name, body, full: true, move, ready: lay, back: a.back,
    text: goalLine(list, save),
    note: a.stuck || (list.some((q) => q.kind === 'shrine' && q.done) ? '쉼터를 고르면 그곳으로 갑니다.' : ''),
    items: [{ label: '돌아가기', main: true, run: a.back }],
  };
}

/** A mouse may take hold of the map. Fingers and wheels scroll it by themselves. */
function drag(e: HTMLElement) {
  let x0 = 0,
    s0 = 0,
    on = false;
  e.addEventListener('wheel', (q) => {
    if (Math.abs(q.deltaY) <= Math.abs(q.deltaX)) return;
    e.scrollLeft += q.deltaY;
    q.preventDefault();
  });
  e.addEventListener('pointerdown', (q) => {
    if (q.pointerType !== 'mouse' || (q.target as HTMLElement).closest('button')) return;
    on = true;
    x0 = q.clientX;
    s0 = e.scrollLeft;
    e.setPointerCapture(q.pointerId);
  });
  e.addEventListener('pointermove', (q) => on && (e.scrollLeft = s0 - (q.clientX - x0)));
  const end = () => (on = false);
  e.addEventListener('pointerup', end);
  e.addEventListener('pointercancel', end);
}
