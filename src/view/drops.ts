import { Container, Sprite } from 'pixi.js';
import { stamp } from './fx';
import { raze } from './shaders';

export interface Drop {
  x: number; y: number; g: number; i: number; got: boolean;
}
/** Drops of light that hang along a jump. A ripple of brightness runs through them in the direction to go. */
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
  frame(dt: number, t: number, cam: { x: number; y: number }, hw: number, hh: number) {
    this.list.forEach((d, n) => {
      const v = this.v[n];
      v.a = d.got ? 0 : Math.min(1, v.a + dt * 2);
      v.c.visible = v.a > 0 && Math.abs(d.x - cam.x) < hw + 50 && Math.abs(d.y - cam.y) < hh + 50;
      if (!v.c.visible) return;
      const run = Math.max(0, Math.sin(t * 3.1 - d.i * 0.62)) ** 5;
      v.c.position.set(d.x, d.y + Math.sin(t * 1.8 + d.i * 0.7) * 3);
      v.glow.scale.set(0.42 + run * 0.34);
      v.glow.alpha = (0.5 + run * 0.4) * v.a;
      v.dot.scale.set(0.3 + run * 0.13);
      v.dot.alpha = v.a;
      v.star.scale.set(0.16 + run * 0.34);
      v.star.alpha = run * v.a;
    });
  }
}
