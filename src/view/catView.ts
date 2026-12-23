import { CanvasSource, Container, Mesh, Shader, Sprite, Texture, UniformGroup } from 'pixi.js';
import { damp } from '../core/math';
import type { Actor } from '../core/sim';
import { CAT_BOX, CatRig, LOOK_CAT, LOOK_SPIRIT } from './cat';
import { stamp } from './fx';
import { bend, light, prog, quad, vec } from './shaders';
import type { Stage } from './stage';
import { Trail } from './trail';

/**
 * How light falls on the cat. The drawing gives its shape; this gives it a body: the underside of every form turns to
 * the dark, the upper side to the sky, and the light beside it lies on the fur as a fine warm rim. A dark line no wider
 * than a hair keeps it apart from anything that is as bright as itself.
 */
const COAT = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform sampler2D uTex; uniform vec4 uLamp; uniform vec3 uShade; uniform vec3 uAir; uniform vec4 uLine; uniform vec4 uMix; uniform vec4 uTint;
float A(vec2 d){ return texture(uTex, vUV + d*uMix.z).a; }
void main(){
  vec4 t = texture(uTex, vUV, -0.6);
  vec3 c = t.rgb*0.95;
  float low = 1.0 - (A(vec2(0.0, 2.2)) + A(vec2(0.8, 4.6)) + A(vec2(-0.8, 7.4)) + A(vec2(0.0, 10.6)))*0.25;
  float high = 1.0 - (A(vec2(0.0, -1.3)) + A(vec2(0.0, -3.0)))*0.5;
  c = mix(c, uShade*t.a, low*low*0.62);
  c += uAir*t.a*high*(1.0 - low*0.6)*0.2;
  float rim = ((1.0 - A(uLamp.xy*1.4))*0.62 + (1.0 - A(uLamp.xy*3.6))*0.38)*uLamp.z*t.a;
  c = mix(c, vec3(1.0, 0.72, 0.32)*t.a, rim*0.62) + vec3(1.0, 0.72, 0.34)*rim*0.34;
  float n = 0.0, in1 = 1.0;
  for (int i = 0; i < 8; i++) { float a = float(i)*0.7853982, q = A(vec2(cos(a), sin(a))*uLamp.w); n = max(n, q); in1 = min(in1, q); }
  float o = max(0.0, n - t.a)*uLine.a;
  // While nothing can hurt it, it flickers into its own shadow with a lit edge: dark on a pale guardian, bright in a dark wood.
  // The edge is lit from above and fades under the belly.
  float sky = 0.24 + 0.76*(1.0 - (A(vec2(0.0, -2.4)) + A(vec2(0.0, -5.0)))*0.5), out1 = max(0.0, n - t.a);
  vec3 line = mix(uLine.rgb*o, vec3(0.56, 0.94, 0.92)*out1*sky, uMix.w);
  o = mix(o, out1*0.9, uMix.w);
  c = mix(c, vec3(0.012, 0.1, 0.15)*t.a + c*0.13 + vec3(0.56, 0.94, 0.92)*t.a*(1.0 - in1)*0.62*sky, uMix.w);
  vec4 p = vec4(c*uTint.rgb + line + t.rgb*uMix.y, t.a + o);
  // In front of something as pale as itself it carries a soft dark of its own shape.
  if (uTint.a > 0.01) {
    float s = 0.0;
    for (int i = 0; i < 10; i++) { float a = float(i)*0.6283185; vec2 d = vec2(cos(a), sin(a)); s += A(d*4.5) + A(d*8.5 + vec2(0.0, -1.0)) + A(d*13.0 + vec2(0.0, -1.5)); }
    s = min(1.0, s*0.062)*uTint.a*(1.0 - p.a);
    p += vec4(vec3(0.004, 0.07, 0.1)*s, s);
  }
  finalColor = p*uMix.x;
}`;
const rgb = (v: string) => [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);

export class CatView {
  readonly root = new Container();
  readonly rig: CatRig;
  private source: CanvasSource;
  private coat: Mesh<any, any>;
  private group: UniformGroup;
  private halo = new Sprite(stamp('glow'));
  private dark = new Sprite(stamp('glow'));
  private trail = new Trail(0.25, 230, 150);
  private flash = 0;
  private seen = 1;
  private gold = 0;
  private front = 0;
  /** 1 while something as bright as the cat stands right behind it. */
  before = 0;
  tint = 0xffffff;
  constructor(readonly spirit: boolean, readonly stage: Stage, scale = 3) {
    const look = spirit ? LOOK_SPIRIT : LOOK_CAT;
    this.rig = new CatRig(look, scale);
    this.source = new CanvasSource({ resource: this.rig.canvas, alphaMode: 'premultiply-alpha-on-upload', autoGenerateMipmaps: true });
    const t = new Texture({ source: this.source });
    this.group = new UniformGroup({
      uLamp: vec([0, -1, 0, 1.25]), uShade: vec(rgb(look.shade).map((v) => v * 0.72)), uAir: vec([1, 1, 1]), uLine: vec([0.01, 0.1, 0.14, 0.3]), uMix: vec([1, 0, 1 / CAT_BOX, 0]), uTint: vec([1, 1, 1, 0]),
    });
    const h = CAT_BOX / 2;
    this.coat = new Mesh({ geometry: quad(-h, -h, h, h), shader: new Shader({ glProgram: prog('coat', COAT), resources: { light, bend: bend(0), uTex: this.source, coat: this.group } }) });
    for (const s of [this.halo, this.dark]) s.anchor.set(0.5);
    this.halo.tint = parseInt(look.shade.slice(1), 16);
    this.halo.scale.set(1.2);
    this.dark.tint = 0x01131b;
    this.dark.scale.set(2.3, 2);
    this.root.addChild(this.trail.mesh, this.dark, this.halo, this.coat);
    this.root.once('destroyed', () => t.destroy(true));
  }
  /** The ribbon behind the cat turns to gold for a moment. */
  gild(t: number) {
    this.gold = Math.max(this.gold, t);
  }
  hitFlash(a = 1) {
    this.flash = a;
  }
  frame(a: Actor, p: { x: number; y: number }, g: number, dt: number, lamp: { x: number; y: number } | null = null) {
    const { rig, group, halo, dark } = this;
    const shown = { ...a, x: p.x, y: p.y };
    rig.lamp(lamp && !this.spirit ? lamp.x - p.x : 0, lamp && !this.spirit ? lamp.y - p.y : 0, !!lamp && !this.spirit, dt);
    rig.sky = this.stage.pal.sky;
    rig.update(shown, Math.max(1e-4, g || (a.bashT >= 0 ? dt : 0)));
    rig.draw(shown);
    this.source.update();
    this.coat.position.set(p.x, p.y);
    halo.position.set(p.x, p.y - 4);
    dark.position.set(p.x, p.y - 2);
    this.flash = Math.max(0, this.flash - dt * 5);
    this.front = damp(this.front, this.before, 9, dt);
    const hidden = a.dead || a.warp > 0.12;
    this.seen += ((hidden ? 0 : 1) - this.seen) * Math.min(1, dt * 12);
    const blinkOff = a.inv > 0.05 && !a.dead && a.stun <= 0 && a.launchT <= 0 && a.dashT <= 0 && Math.floor(a.inv * 14) % 2 === 0;
    const al = this.seen;
    const u = group.uniforms as Record<string, Float32Array>;
    const l = Math.hypot(rig.lx, rig.ly) || 1;
    u.uLamp.set([rig.lx / l, rig.ly / l, rig.lk]);
    u.uAir.set(rig.sky);
    u.uLine[3] = 0.32 + 0.42 * this.front;
    u.uMix[0] = al;
    u.uMix[1] = this.flash;
    u.uMix[3] = blinkOff ? 0.92 : 0;
    u.uTint.set([((this.tint >> 16) & 255) / 255, ((this.tint >> 8) & 255) / 255, (this.tint & 255) / 255, 0.86 * this.front]);
    group.update();
    halo.alpha = al * (0.6 * (1 - 0.75 * this.front) + this.flash * 0.35);
    dark.alpha = al * 0.6 * this.front;
    dark.visible = dark.alpha > 0.01;
    // ribbon of light behind fast movement
    const v = Math.hypot(a.vx, a.vy);
    this.gold = Math.max(0, this.gold - dt);
    const rich = Math.min(1, this.gold * 2);
    const w = (hidden ? 0 : a.dashT > 0 || a.launchT > 0 ? 21 : v > 420 ? 12 : v > 250 ? 7 : 0) * (1 + rich * 0.6);
    this.trail.frame(p.x, p.y - 2, w, this.spirit || rich > 0.2 ? 0xffc766 : 0x7fe4ff, 0.85, dt);
  }
  get box() {
    return CAT_BOX;
  }
}
