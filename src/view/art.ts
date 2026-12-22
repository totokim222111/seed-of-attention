import { Assets, Rectangle, Texture } from 'pixi.js';
import type { Biome } from '../core/level';

type Frame = [number, number, number, number];
interface Meta {
  [k: string]: Frame[] | { w: number; h: number; line: number } | [number, number];
}
export interface Pal {
  /** Air between the layers. */
  haze: number[];
  /** Colour at the heart of solid ground. */
  deep: number[];
  /** Light that catches the top of every ledge. */
  rim: number[];
  /** Key light, sent from the upper right. */
  sky: number[];
  trunk: number[];
  glow: number;
  spark: number;
  liquid: [number[], number[], number[]];
  mist: boolean;
}
export const PAL: Record<Biome, Pal> = {
  pond: { haze: [0.07, 0.27, 0.32], deep: [0.008, 0.045, 0.06], rim: [0.42, 0.95, 0.82], sky: [0.5, 0.86, 0.95], trunk: [0.5, 0.42, 0.34], glow: 0x7ff2dc, spark: 0xb9fff0, liquid: [[0.3, 0.85, 0.86], [0.03, 0.27, 0.33], [0.005, 0.06, 0.09]], mist: false },
  sluice: { haze: [0.05, 0.31, 0.33], deep: [0.004, 0.045, 0.055], rim: [0.36, 1, 0.86], sky: [0.42, 0.92, 0.9], trunk: [0.42, 0.44, 0.38], glow: 0x6ff5e0, spark: 0xc4fff6, liquid: [[0.5, 1, 0.94], [0.03, 0.42, 0.45], [0.005, 0.1, 0.12]], mist: false },
  canopy: { haze: [0.42, 0.53, 0.36], deep: [0.03, 0.055, 0.035], rim: [1, 0.9, 0.52], sky: [1, 0.92, 0.62], trunk: [0.72, 0.56, 0.38], glow: 0xffe08a, spark: 0xfff2b8, liquid: [[0.86, 0.9, 0.62], [0.45, 0.58, 0.4], [0.3, 0.44, 0.36]], mist: true },
  foundry: { haze: [0.14, 0.18, 0.27], deep: [0.03, 0.018, 0.025], rim: [1, 0.56, 0.24], sky: [0.5, 0.66, 0.9], trunk: [0.5, 0.44, 0.44], glow: 0xffa04e, spark: 0xffd08a, liquid: [[1, 0.86, 0.42], [0.98, 0.36, 0.07], [0.36, 0.05, 0.02]], mist: false },
  spire: { haze: [0.4, 0.33, 0.6], deep: [0.045, 0.03, 0.1], rim: [1, 0.87, 0.66], sky: [0.96, 0.82, 1], trunk: [0.72, 0.68, 0.86], glow: 0xffe3b4, spark: 0xfff4dc, liquid: [[0.95, 0.85, 1], [0.6, 0.47, 0.8], [0.32, 0.24, 0.52]], mist: true },
};

const DIR = '/assets/v17/';
const OLD = '/assets/art/';
export class Art {
  meta: Meta = {};
  private tex = new Map<string, Texture>();
  async common(tick: (f: number) => void) {
    this.meta = await (await fetch(DIR + 'art.json')).json();
    const names = ['props_a', 'props_b', 'en_beetle', 'en_fly', 'en_spitter', 'en_moth', 'en_knight'].filter((n) => this.meta[n]);
    const old: [string, string][] = [['branch', OLD + 'props/ledge_branch.png'], ['relic', OLD + 'props/ability_relic.png'], ['dew', OLD + 'props/vital_dew.png']];
    let k = 0;
    const all = names.map((n) => [n, DIR + n + '.webp'] as [string, string]).concat(old);
    await Promise.all(all.map(async ([n, u]) => {
      this.tex.set(n, await Assets.load<Texture>(u));
      tick(++k / all.length);
    }));
  }
  private loaded = new Set<string>();
  async biome(b: Biome, boss?: string) {
    const want = ['bg_', 'mid_', 'tex_', 'edge_', 'deco_', 'fg_'].map((p) => p + b);
    if (boss) want.push('boss_' + boss);
    await Promise.all(want.filter((n) => !this.loaded.has(n)).map(async (n) => {
      try {
        const t = await Assets.load<Texture>(DIR + n + '.webp');
        const s = t.source;
        if (n.startsWith('bg_') || n.startsWith('mid_')) s.style.addressModeU = 'mirror-repeat';
        if (n.startsWith('tex_')) s.style.addressMode = 'repeat';
        if (n.startsWith('edge_')) s.style.addressModeU = 'repeat';
        if (n.startsWith('tex_') || n.startsWith('boss_')) s.autoGenerateMipmaps = true;
        s.style.update();
        this.tex.set(n, t);
        this.loaded.add(n);
      } catch (e) {
        console.warn('art missing', n, e);
      }
    }));
  }
  t(n: string): Texture {
    return this.tex.get(n) ?? Texture.WHITE;
  }
  has(n: string) {
    return this.tex.has(n);
  }
  private cut = new Map<string, Texture>();
  piece(sheet: string, i: number): Texture {
    const k = sheet + i;
    let t = this.cut.get(k);
    if (!t) {
      const f = (this.meta[sheet] as Frame[] | undefined)?.[i];
      if (!f || !this.has(sheet)) return Texture.EMPTY;
      t = new Texture({ source: this.t(sheet).source, frame: new Rectangle(...f) });
      this.cut.set(k, t);
    }
    return t;
  }
  count(sheet: string) {
    return this.has(sheet) ? ((this.meta[sheet] as Frame[]) ?? []).length : 0;
  }
  edge(b: Biome) {
    return this.meta['edge_' + b] as { w: number; h: number; line: number } | undefined;
  }
}
