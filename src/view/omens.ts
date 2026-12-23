import { Container, Mesh, Shader, UniformGroup } from 'pixi.js';
import { clamp } from '../core/math';
import type { Shot, Sim } from '../core/sim';
import { bend, light, NOISE, num, prog, quad, setQuad, vec } from './shaders';
import type { Stage } from './stage';

/**
 * Everything that says "not here" before it hurts, and the blow itself. One hand draws them all, so the eye learns one
 * language: coral light gathers, closes, and strikes. What is painted is exactly as wide and as high as what hurts.
 */
const CORAL = [1, 0.4, 0.5];
const HEAD = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform float uTime; uniform vec3 uHue; uniform vec4 uK;
${NOISE}`;

/** A closing ring, flat on the ground or upright in the air. uK: half width, half height, progress, 1 = in the air. */
const SIGIL = `${HEAD}
void main(){
  vec2 R = uK.xy; float u = uK.z; float air = uK.w;
  vec2 p = vW/R;
  float d = max(length(p), 0.0001);
  float g = d/max(length(p/R), 0.0001);
  float edge = (d - 1.0)*g;
  float ang = atan(p.y, p.x);
  float lit = 0.35 + 0.65*u;
  float c = exp(-edge*edge/5.0)*lit*1.05;
  float far = 1.0 + (1.0 - u)*(air > 0.5 ? 1.4 : 0.75);
  float e2 = (d - far)*g;
  c += exp(-e2*e2/7.0)*(0.25 + 0.6*u)*smoothstep(1.0, 0.86, 1.0 - u + 0.0001 < 0.0 ? 1.0 : 1.0 - u)*(0.55 + 0.45*sin(ang*(air > 0.5 ? 3.0 : 2.0)*2.0 + uTime*5.0));
  float inside = 1.0 - smoothstep(0.9, 1.0, d);
  c += inside*(0.10 + 0.26*u*u)*(0.7 + 0.5*noise(vW/vec2(17.0, air > 0.5 ? 17.0 : 5.0) + uTime*vec2(0.6, 1.4)));
  c += inside*(1.0 - smoothstep(u - 0.12, u, d))*0.22;
  if (air < 0.5) {
    // The ground breathes light upward, higher the closer the blow is.
    float h = -vW.y;
    float side = 1.0 - smoothstep(0.72, 1.0, abs(p.x));
    c += step(0.0, h)*side*exp(-h/(8.0 + 52.0*u*u))*(0.16 + 0.5*u*u)*(0.45 + 0.8*noise(vec2(vW.x/11.0, h/34.0 - uTime*2.6)));
  }
  vec3 col = uHue*c + vec3(1.0, 0.9, 0.9)*exp(-edge*edge/1.3)*0.45*u;
  finalColor = vec4(col, 0.0);
}`;

/** A wall of pressure running outward. uK: radius, strength, seed, reach of the glow behind it. */
const PULSE = `${HEAD}
void main(){
  float r0 = length(vW);
  vec2 dir = vW/max(r0, 1.0);
  float n = noise(dir*3.4 + uK.z + uTime*1.1)*0.6 + noise(dir*9.0 - uTime*2.2 + uK.z)*0.4;
  float d = r0 - uK.x + (n - 0.5)*13.0;
  float line = exp(-d*d/15.0);
  float body = exp(-d*d/230.0);
  float back = step(d, 0.0)*exp(d/uK.w);
  float rays = noise(dir*26.0 + uK.z*3.0);
  float str = back*(0.16 + 0.5*smoothstep(0.42, 0.9, rays))*(0.5 + 0.5*n);
  vec3 c = uHue*(body*0.85 + str*0.62) + vec3(1.0, 0.9, 0.86)*line*(0.7 + 0.5*n);
  finalColor = vec4(c*uK.y, 0.0);
}`;

/** Where something big will cross. uK: half height, direction, progress, end of the fade. */
const LANE = `${HEAD}
void main(){
  float y = vW.y/uK.x; float dir = uK.y; float u = uK.z;
  float a = abs(y);
  float band = 1.0 - smoothstep(0.78, 1.0, a);
  float rim = exp(-pow((a - 0.95)*uK.x/3.4, 2.0));
  float flow = noise(vec2(vW.x/230.0 - uTime*4.6*dir, y*4.0)) ;
  float thin = noise(vec2(vW.x/420.0 - uTime*7.0*dir, y*15.0 + 3.0));
  float streak = smoothstep(0.5, 0.95, flow)*0.34 + smoothstep(0.66, 0.96, thin)*0.6;
  float k = fract(vW.x*dir/210.0 + a*0.27 - uTime*(1.5 + u));
  float head = smoothstep(0.62, 0.97, k)*(1.0 - smoothstep(0.97, 1.0, k))*(1.0 - smoothstep(0.55, 0.86, a));
  float c = band*(0.10 + 0.13*u) + band*streak*(0.35 + 0.65*u) + rim*(0.35 + 0.5*u) + head*(0.42 + 0.4*u);
  finalColor = vec4(uHue*c*uK.w + vec3(1.0, 0.92, 0.92)*head*head*0.3*uK.w, 0.0);
}`;

/** Water thrown out of the ground. uK: half width that hurts, age 0..1, seed, height that hurts. */
const SPOUT = `${HEAD}
void main(){
  float h = -vW.y; float q = uK.y; float s = uK.z;
  float grow = 1.0 - pow(1.0 - clamp(q/0.13, 0.0, 1.0), 3.0);
  float fall = clamp((q - 0.2)/0.8, 0.0, 1.0);
  float hot = 1.0 - smoothstep(0.14, 0.27, q);
  float H = uK.w*1.42*grow*(1.0 - 0.5*fall*fall);
  float y = h/max(H, 1.0);
  float wob = (noise(vec2(h/52.0 - uTime*7.0, s)) - 0.5)*0.3*(0.4 + y);
  float x = vW.x/uK.x + wob;
  float w = mix(1.0, 0.62, smoothstep(0.0, 0.3, y)) + 0.62*smoothstep(0.55, 1.0, y) + fall*0.3;
  float e = abs(x)/w;
  float s1 = noise(vec2(x*4.2 + s, h/76.0 - uTime*8.0));
  float s2 = noise(vec2(x*11.0 - s, h/34.0 - uTime*11.0));
  float body = 1.0 - smoothstep(0.62 + s2*0.2, 1.0, e);
  float head = 1.0 - smoothstep(0.7, 1.04, y + (s1 - 0.5)*0.42);
  float a = clamp(body*head*(1.0 - fall*(0.25 + 1.1*s1)), 0.0, 1.0)*(1.0 - fall*fall);
  float foam = smoothstep(0.38, 0.8, s1*0.55 + s2*0.55);
  vec3 c = mix(vec3(0.05, 0.40, 0.50), vec3(0.80, 0.98, 1.0), clamp(foam*0.8 + 0.42*exp(-e*e*4.0) + 0.3*smoothstep(0.6, 1.0, y), 0.0, 1.0));
  c = mix(c, uHue*1.2, hot*smoothstep(0.5, 1.0, e)*0.8);
  c += hot*vec3(1.0, 0.94, 0.94)*exp(-e*e*7.0)*(0.12 + 0.3*foam);
  a *= smoothstep(-3.0, 3.0, h);
  finalColor = vec4(c*a, a*0.9);
}`;

/** A spear of light that lands where the cat was expected to be. uK: radius that hurts, age 0..1, seed, length. */
const LANCE = `${HEAD}
void main(){
  float q = uK.y; float r = uK.x;
  float on = 1.0 - smoothstep(0.3, 1.0, q);
  float d = length(vW);
  float up = -vW.y;
  float w = 15.0 + 26.0*exp(-up/90.0) + 10.0*q;
  float shaft = step(0.0, up)*exp(-vW.x*vW.x/(w*w))*(1.0 - smoothstep(uK.w*0.4, uK.w, up));
  float str = 0.55 + 0.6*noise(vec2(vW.x/7.0 + uK.z, up/120.0 + uTime*6.0));
  float core = step(0.0, up)*exp(-vW.x*vW.x/(w*w*0.09))*(1.0 - smoothstep(uK.w*0.3, uK.w*0.9, up));
  float e = d - r*(0.55 + 0.75*(1.0 - pow(1.0 - min(1.0, q*1.6), 3.0)));
  float ring = exp(-e*e/34.0);
  float ball = exp(-d*d/(r*r*0.42));
  vec3 c = uHue*(shaft*str*0.95 + ring*0.9 + ball*0.9) + vec3(1.0, 0.95, 0.92)*(core*0.95 + ball*ball*0.9 + ring*ring*0.4);
  finalColor = vec4(c*on, 0.0);
}`;

interface One {
  mesh: Mesh<any, any>; group: UniformGroup;
}
class Pool {
  private all: One[] = [];
  private n = 0;
  constructor(readonly name: string, readonly fragment: string, readonly to: () => Container, readonly add = true) {}
  begin() {
    this.n = 0;
  }
  next(x: number, y: number, box: [number, number, number, number], k: [number, number, number, number]) {
    let o = this.all[this.n];
    if (!o) {
      const group = new UniformGroup({ uHue: vec(CORAL), uK: vec([0, 0, 0, 0]) });
      const mesh = new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: prog(this.name, this.fragment), resources: { light, bend: bend(0), omen: group } }) });
      if (this.add) mesh.blendMode = 'add';
      this.to().addChild(mesh);
      this.all[this.n] = o = { mesh, group };
    }
    this.n++;
    o.mesh.visible = true;
    o.mesh.position.set(x, y);
    setQuad(o.mesh.geometry, ...box);
    (o.group.uniforms.uK as Float32Array).set(k);
    o.group.update();
  }
  end() {
    for (let i = this.n; i < this.all.length; i++) this.all[i].mesh.visible = false;
  }
}

export class Omens {
  readonly root = new Container();
  private sigils = new Pool('sigil', SIGIL, () => this.root);
  private pulses = new Pool('pulse', PULSE, () => this.root);
  private lanes = new Pool('lane', LANE, () => this.root);
  private spouts = new Pool('spout', SPOUT, () => this.root, false);
  private lances = new Pool('lance', LANCE, () => this.root);
  /** Blows that already fell keep falling apart for a moment after they stopped hurting. */
  private after: { x: number; y: number; r: number; h: number; t: number; seed: number; water: boolean }[] = [];
  private fell = new WeakSet<Shot>();
  constructor(readonly stage: Stage) {}

  begin() {
    for (const p of [this.sigils, this.pulses, this.lanes, this.spouts, this.lances]) p.begin();
  }
  /** A place on the ground that will be struck. u runs from the first sign to the blow. */
  mark(x: number, y: number, r: number, u: number) {
    const k = clamp(u, 0, 1);
    const w = r * 1.9;
    this.sigils.next(x, y - 3, [-w, -150, w, 26], [r, Math.max(8, r * 0.19), k, 0]);
  }
  lane(y: number, half: number, dir: number, u: number) {
    const { cam, viewW } = this.stage;
    const w = viewW / 2 + 40;
    this.lanes.next(0, y, [cam.x - w, -half * 1.12, cam.x + w, half * 1.12], [half, dir, clamp(u, 0, 1), clamp(u * 5, 0, 1)]);
  }
  /** Returns true when the shot is one of those that belong to this hand. */
  shot(s: Shot, sim: Sim) {
    const B = sim.L.boss;
    if (s.k === 6) {
      const r = s.t * s.tx;
      const floor = (B?.floor ?? 1e6) - s.y;
      const R = r + 60;
      // It stops at the ground instead of running on through the rock.
      this.pulses.next(s.x, s.y, [-R, -R, R, Math.min(R, floor + 6)], [r, clamp(s.life, 0, 1) * clamp(s.t * 6, 0, 1), (s.x * 0.37) % 9, 58]);
      const dy = floor - 6;
      if (r > dy) {
        const dx = Math.sqrt(r * r - dy * dy);
        for (const side of [-1, 1])
          if (Math.random() < 0.55) this.stage.fx.put('spark', s.x + side * dx, s.y + dy, { vx: side * 220 + (Math.random() - 0.5) * 120, vy: -120 - Math.random() * 240, g: 700, aim: true, life: 0.42, s0: 0.5, s1: 0.1, tint: 0xffb8a8 });
      }
      return true;
    }
    if (s.k !== 7) return false;
    const water = sim.boss?.k === 'leviathan';
    if (s.t < s.tx) {
      const u = clamp(s.t / s.tx, 0, 1);
      if (water) {
        this.mark(s.x, B!.floor, s.r, 0.55 + 0.45 * u);
        if (Math.random() < 0.5) this.stage.fx.put('drop', s.x + (Math.random() - 0.5) * s.r * 1.5, B!.floor - 6, { vx: (Math.random() - 0.5) * 90, vy: -120 - 260 * u * Math.random(), g: 1100, aim: true, life: 0.5, s0: 0.3, s1: 0.16, a: 0.85, tint: 0xc4f8ff });
      } else {
        const w = s.r * 2.7;
        this.sigils.next(s.x, s.y, [-w, -w, w, w], [s.r, s.r, u, 1]);
      }
    } else if (!this.fell.has(s)) {
      this.fell.add(s);
      const y = water ? B!.floor : s.y;
      this.after.push({ x: s.x, y, r: s.r, h: water ? 112 : 900, t: 0, seed: Math.random() * 40, water });
      this.burst(s.x, y, s.r, water);
    }
    return true;
  }
  private burst(x: number, y: number, r: number, water: boolean) {
    const { fx } = this.stage;
    if (water) {
      for (let i = 0; i < 13; i++) fx.put('drop', x + (Math.random() - 0.5) * r, y - 20 - Math.random() * 120, { vx: (Math.random() - 0.5) * 420, vy: -260 - Math.random() * 420, g: 1300, aim: true, life: 0.95, s0: 0.5, s1: 0.2, a: 0.95, tint: 0xd2fbff });
      for (let i = 0; i < 4; i++) fx.put('smoke', x + (Math.random() - 0.5) * r * 1.6, y - 10, { add: false, vx: (Math.random() - 0.5) * 220, vy: -30 - Math.random() * 90, drag: 2.4, life: 0.9, s0: 0.3, s1: 1, a: 0.34, tint: 0xd4f6f8 });
    } else {
      fx.burst('spark', x, y, 16, 560, { aim: true, life: 0.34, s0: 0.8, s1: 0.1, tint: 0xffc4cc });
      fx.put('ring', x, y, { s0: 0.4, s1: 1.9, life: 0.3, tint: 0xff8aa0 });
    }
    if (Math.abs(x - this.stage.cam.x) < this.stage.viewW / 2) this.stage.shake(water ? 4 : 5, 0.18);
  }
  end(g: number) {
    for (const q of this.after) {
      q.t += g / (q.water ? 0.8 : 0.42);
      if (q.t >= 1) continue;
      if (q.water) this.spouts.next(q.x, q.y, [-q.r * 2, -q.h * 1.7, q.r * 2, 6], [q.r, q.t, q.seed, q.h]);
      else this.lances.next(q.x, q.y, [-q.r * 2.4, -q.h, q.r * 2.4, q.r * 2.4], [q.r, q.t, q.seed, q.h]);
    }
    this.after = this.after.filter((q) => q.t < 1);
    for (const p of [this.sigils, this.pulses, this.lanes, this.spouts, this.lances]) p.end();
  }
}
