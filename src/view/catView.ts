import { CanvasSource, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { Actor } from '../core/sim';
import { CAT_BOX, CatRig, LOOK_CAT, LOOK_SPIRIT } from './cat';
import type { Stage } from './stage';

export class CatView {
  readonly root = new Container();
  readonly rig: CatRig;
  private source: CanvasSource;
  readonly sprite: Sprite;
  private flash: Sprite;
  private trail = new Graphics();
  private pts: { x: number; y: number; w: number }[] = [];
  private seen = 1;
  private gold = 0;
  tint = 0xffffff;
  constructor(readonly spirit: boolean, readonly stage: Stage, scale = 3) {
    this.rig = new CatRig(spirit ? LOOK_SPIRIT : LOOK_CAT, scale);
    this.source = new CanvasSource({ resource: this.rig.canvas, alphaMode: 'premultiply-alpha-on-upload' });
    const t = new Texture({ source: this.source });
    this.sprite = new Sprite(t);
    this.sprite.anchor.set(0.5);
    this.sprite.scale.set(1 / scale);
    this.flash = new Sprite(t);
    this.flash.anchor.set(0.5);
    this.flash.scale.set(1 / scale);
    this.flash.blendMode = 'add';
    this.flash.alpha = 0;
    this.trail.blendMode = 'add';
    this.root.addChild(this.trail, this.sprite, this.flash);
    this.root.once('destroyed', () => t.destroy(true));
  }
  /** The ribbon behind the cat turns to gold for a moment. */
  gild(t: number) {
    this.gold = Math.max(this.gold, t);
  }
  hitFlash(a = 1) {
    this.flash.alpha = a;
  }
  frame(a: Actor, p: { x: number; y: number }, g: number, dt: number, lamp: { x: number; y: number } | null = null) {
    const shown = { ...a, x: p.x, y: p.y };
    this.rig.lamp(lamp && !this.spirit ? lamp.x - p.x : 0, lamp && !this.spirit ? lamp.y - p.y : 0, !!lamp && !this.spirit, dt);
    this.rig.sky = this.stage.pal.sky;
    this.rig.update(shown, Math.max(1e-4, g || (a.bashT >= 0 ? dt : 0)));
    this.rig.draw(shown);
    this.source.update();
    this.sprite.position.set(p.x, p.y);
    this.flash.position.set(p.x, p.y);
    this.flash.alpha = Math.max(0, this.flash.alpha - dt * 5);
    const hidden = a.dead || a.warp > 0.12;
    this.seen += ((hidden ? 0 : 1) - this.seen) * Math.min(1, dt * 12);
    const blinkOff = a.inv > 0.05 && !a.dead && a.stun <= 0 && a.launchT <= 0 && a.dashT <= 0 && Math.floor(a.inv * 14) % 2 === 0;
    this.sprite.alpha = this.seen * (blinkOff ? 0.45 : 1);
    this.sprite.tint = this.tint;
    // ribbon of light behind fast movement
    const v = Math.hypot(a.vx, a.vy);
    this.gold = Math.max(0, this.gold - dt);
    const rich = Math.min(1, this.gold * 2);
    const w = (hidden ? 0 : a.dashT > 0 || a.launchT > 0 ? 17 : v > 420 ? 9 : v > 250 ? 4.5 : 0) * (1 + rich * 0.7);
    const last = this.pts[this.pts.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) > 150) this.pts.length = 0;
    this.pts.push({ x: p.x, y: p.y - 2, w });
    if (this.pts.length > 15) this.pts.shift();
    this.trail.clear();
    const n = this.pts.length;
    if (n > 3) {
      const tint = this.spirit || rich > 0.2 ? 0xffcf7a : 0x8deaff;
      const L: number[] = [],
        Q: number[] = [];
      for (let i = 0; i < n; i++) {
        const q = this.pts[i],
          b = this.pts[Math.min(n - 1, i + 1)],
          c = this.pts[Math.max(0, i - 1)];
        const l = Math.hypot(b.x - c.x, b.y - c.y) || 1;
        const r = (q.w * i) / n;
        L.push(q.x - ((b.y - c.y) / l) * r, q.y + ((b.x - c.x) / l) * r);
        Q.unshift(q.x + ((b.y - c.y) / l) * r, q.y - ((b.x - c.x) / l) * r);
      }
      if (this.pts.some((q) => q.w > 0)) this.trail.poly([...L, ...Q]).fill({ color: tint, alpha: 0.32 });
    }
  }
  get box() {
    return CAT_BOX;
  }
}
