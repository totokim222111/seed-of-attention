import { Container, Sprite } from 'pixi.js';
import { damp } from '../core/math';
import { stamp } from './fx';
import { raze } from './shaders';

export interface Drop {
  x: number; y: number; g: number; i: number; got: boolean;
}
/**
 * Drops of light that hang along a jump. A ripple of brightness runs through them in the direction to go. They are small
 * on purpose: the cat is the brightest thing on the screen, and what it can use or must avoid comes before any drop.
 */
export class Drops {
  readonly root = new Container();
  private v: { c: Container; glow: Sprite; star: Sprite; dot: Sprite; a: number }[] = [];
  list: Drop[] = [];

  clear() {
    for (const k of this.root.removeChildren()) raze(k);
    this.v = [];
    this.list = [];
  }
  load(list: Drop[]) {
    this.clear();
    this.list = list;
    for (const d of list) {
      const c = new Container();
      const mk = (n: 'glow' | 'star' | 'dot', tint: number) => {
        const s = new Sprite(stamp(n));
        s.anchor.set(0.5);
        s.blendMode = 'add';
        s.tint = tint;
        c.addChild(s);
        return s;
      };
      const glow = mk('glow', 0xffd98c),
        star = mk('star', 0xfff0c0),
        dot = mk('dot', 0xfffbea);
      c.position.set(d.x, d.y);
      this.root.addChild(c);
      this.v.push({ c, glow, star, dot, a: d.got ? 0 : 1 });
    }
  }
  private hush = 0;
  frame(dt: number, t: number, cam: { x: number; y: number }, hw: number, hh: number, fight: boolean) {
    this.hush = damp(this.hush, fight ? 0.6 : 0, 3, dt);
    const loud = 1 - this.hush;
    this.list.forEach((d, n) => {
      const v = this.v[n];
      v.a = d.got ? 0 : Math.min(1, v.a + dt * 2);
      v.c.visible = v.a > 0 && Math.abs(d.x - cam.x) < hw + 50 && Math.abs(d.y - cam.y) < hh + 50;
      if (!v.c.visible) return;
      const run = Math.max(0, Math.sin(t * 3.1 - d.i * 0.62)) ** 5;
      v.c.position.set(d.x, d.y + Math.sin(t * 1.8 + d.i * 0.7) * 3);
      v.glow.scale.set(0.38 + run * 0.18);
      v.glow.alpha = (0.42 + run * 0.26) * v.a * loud;
      v.dot.scale.set(0.27 + run * 0.07);
      v.dot.alpha = v.a * (0.35 + 0.65 * loud);
      v.star.scale.set(0.1 + run * 0.17);
      v.star.alpha = run * 0.8 * v.a * loud;
    });
  }
}
