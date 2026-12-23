import { GlProgram, Mesh, RenderTexture, Shader, UniformGroup, type Application, type Container, type WebGLRenderer } from 'pixi.js';
import type { Biome } from '../core/level';
import { quad } from './shaders';
import type { Stage } from './stage';

/**
 * The last hand over the picture. The scene is painted into a buffer that can hold more light than a screen can show, so
 * overlapping glows keep their colour instead of burning out to white. What is brighter than the paper bleeds softly into
 * its surroundings, the edges of the frame sink a little, and a slow machine gets a smaller buffer instead of a stutter.
 */
const VERT = `#version 300 es
in vec2 aPosition;
out vec2 vUV;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix; uniform vec2 uSize;
void main(){
  vUV = aPosition;
  gl_Position = vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition*uSize, 1.0)).xy, 0.0, 1.0);
}`;
const PICK = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut;
vec3 pick(vec2 p){
  vec3 c = min(texture(uTex, p).rgb, vec3(5.0));
  float m = max(c.r, max(c.g, c.b));
  float s = clamp(m - uCut + 0.14, 0.0, 0.28);
  return c*max(s*s/0.56, m - uCut)/max(m, 0.0001);
}
void main(){
  vec3 c = pick(vUV)*4.0 + pick(vUV - uStep) + pick(vUV + uStep) + pick(vUV + vec2(uStep.x, -uStep.y)) + pick(vUV - vec2(uStep.x, -uStep.y));
  finalColor = vec4(c/8.0, 1.0);
}`;
const DOWN = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut;
void main(){
  vec3 c = texture(uTex, vUV).rgb*4.0 + texture(uTex, vUV - uStep).rgb + texture(uTex, vUV + uStep).rgb + texture(uTex, vUV + vec2(uStep.x, -uStep.y)).rgb + texture(uTex, vUV - vec2(uStep.x, -uStep.y)).rgb;
  finalColor = vec4(c/8.0 + uCut*0.0, 1.0);
}`;
const UP = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uTex; uniform vec2 uStep; uniform float uCut;
void main(){
  vec2 h = uStep;
  vec3 c = texture(uTex, vUV + vec2(-h.x*2.0, 0.0)).rgb + texture(uTex, vUV + vec2(h.x*2.0, 0.0)).rgb + texture(uTex, vUV + vec2(0.0, h.y*2.0)).rgb + texture(uTex, vUV + vec2(0.0, -h.y*2.0)).rgb;
  c += 2.0*(texture(uTex, vUV + vec2(-h.x, h.y)).rgb + texture(uTex, vUV + h).rgb + texture(uTex, vUV + vec2(h.x, -h.y)).rgb + texture(uTex, vUV - h).rgb);
  finalColor = vec4(c/12.0*uCut, 0.0);
}`;
const LAST = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uTex; uniform sampler2D uGlow; uniform float uTime; uniform float uAspect; uniform float uAmt; uniform float uVig; uniform float uSat; uniform vec3 uGain; uniform vec4 uWave[3]; uniform vec4 uLit[3];
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
void main(){
  vec2 uv = vUV;
  vec3 edge = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    if (uWave[i].w <= 0.0 && uLit[i].a <= 0.0) continue;
    vec2 d = (vUV - uWave[i].xy)*vec2(uAspect, 1.0);
    float r = length(d);
    float q = (r - uWave[i].z)/0.05;
    uv -= d/max(r, 0.001)/vec2(uAspect, 1.0)*exp(-q*q)*uWave[i].w;
    // The front of a wave catches the light: a fine line, uneven like breath, with a faint wake inside.
    float z = r - uWave[i].z;
    float seam = 0.72 + 0.28*sin(atan(d.y, d.x)*5.0 + uWave[i].z*11.0);
    edge += uLit[i].rgb*uLit[i].a*seam*(exp(-z*z/1.0e-5) + 0.2*exp(-z*z/3.0e-4) + (z < 0.0 ? 0.13*exp(z/0.05) : 0.0));
  }
  vec3 c = texture(uTex, uv).rgb + texture(uGlow, uv).rgb*uAmt;
  c = (c + edge)*uGain;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = max(vec3(0.0), mix(vec3(l), c, uSat));
  vec2 e = (vUV - 0.5)*vec2(1.0, 0.9);
  c *= 1.0 - uVig*smoothstep(0.34, 0.74, length(e));
  // Light beyond the paper keeps its hue at first and turns white only at its hot core.
  float m = max(c.r, max(c.g, c.b));
  if (m > 0.88) {
    float n = 0.88 + 0.12*(1.0 - exp(-(m - 0.88)/0.075));
    c = mix(c*(n/m), vec3(n), 0.86*smoothstep(1.1, 2.7, m));
  }
  c += (hash(gl_FragCoord.xy + fract(uTime)*61.0) - 0.5)/255.0;
  finalColor = vec4(c, 1.0);
}`;
const programs = new Map<string, GlProgram>();
const program = (name: string, fragment: string) => {
  let p = programs.get(name);
  if (!p) programs.set(name, (p = GlProgram.from({ vertex: VERT, fragment, name })));
  return p;
};
const GRADE: Record<Biome, { gain: number[]; sat: number; amt: number; cut: number }> = {
  pond: { gain: [1, 1.01, 1.02], sat: 1.04, amt: 0.38, cut: 0.6 }, sluice: { gain: [1, 1.01, 1.02], sat: 1.03, amt: 0.38, cut: 0.6 }, canopy: { gain: [1.02, 1, 0.98], sat: 1.03, amt: 0.3, cut: 0.78 },
  foundry: { gain: [1.02, 1, 0.98], sat: 1.03, amt: 0.34, cut: 0.66 }, spire: { gain: [1.01, 1, 1.02], sat: 1.03, amt: 0.3, cut: 0.74 },
};
/** Share of the full buffer, from fast machines to slow ones. */
const LADDER = [1, 0.8, 0.66, 0.54];

interface Pass {
  mesh: Mesh<any, any>; group: UniformGroup;
}
export class Look {
  private scene: RenderTexture;
  private small: RenderTexture[] = [];
  private pick!: Pass;
  private down: Pass[] = [];
  private up: Pass[] = [];
  private last: Pass;
  private step = 0;
  private slow = 0;
  private n = 0;
  private was = 0;
  private rest = 2;
  /** The machine is limited by something a smaller buffer cannot help with. */
  private fixed = false;
  auto = true;
  readonly grade = GRADE;
  private w = 1;
  private h = 1;

  constructor(readonly app: Application, readonly stage: Stage, readonly top: number) {
    const gl = (app.renderer as WebGLRenderer).gl as WebGL2RenderingContext;
    const deep = !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));
    const format = deep ? 'rgba16float' : 'rgba8unorm';
    const make = () => RenderTexture.create({ width: 8, height: 8, resolution: 1, format, antialias: false, scaleMode: 'linear', addressMode: 'clamp-to-edge' });
    this.scene = make();
    for (let i = 0; i < 5; i++) this.small.push(make());
    this.pick = this.pass('pick', PICK, this.scene);
    for (let i = 1; i < 5; i++) this.down.push(this.pass('down', DOWN, this.small[i - 1]));
    for (let i = 0; i < 4; i++) {
      const p = this.pass('up', UP, this.small[i + 1]);
      p.mesh.blendMode = 'add';
      p.group.uniforms.uCut = 0.92;
      this.up.push(p);
    }
    const group = new UniformGroup({
      uSize: { value: new Float32Array(2), type: 'vec2<f32>' }, uTime: { value: 0, type: 'f32' }, uAspect: { value: 1, type: 'f32' }, uAmt: { value: 0.2, type: 'f32' }, uVig: { value: 0.3, type: 'f32' }, uSat: { value: 1, type: 'f32' },
      uGain: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' }, uWave: { value: new Float32Array(12), type: 'vec4<f32>', size: 3 }, uLit: { value: new Float32Array(12), type: 'vec4<f32>', size: 3 },
    });
    this.last = { group, mesh: new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: program('last', LAST), resources: { uTex: this.scene.source, uGlow: this.small[0].source, last: group } }) }) };
    app.stage.removeChild(stage.root);
    app.stage.addChild(this.last.mesh);
  }
  private pass(name: string, fragment: string, from: RenderTexture): Pass {
    const group = new UniformGroup({ uSize: { value: new Float32Array(2), type: 'vec2<f32>' }, uStep: { value: new Float32Array(2), type: 'vec2<f32>' }, uCut: { value: 0.86, type: 'f32' } });
    return { group, mesh: new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: program(name, fragment), resources: { uTex: from.source, pass: group } }) }) };
  }

  resize(w = this.w, h = this.h) {
    this.w = w;
    this.h = h;
    const k = this.top * LADDER[this.step];
    this.scene.resize(w, h, k);
    let pw = this.scene.source.pixelWidth,
      ph = this.scene.source.pixelHeight;
    const set = (p: Pass, x: number, y: number, sx: number, sy: number) => {
      p.group.uniforms.uSize = new Float32Array([x, y]);
      p.group.uniforms.uStep = new Float32Array([sx, sy]);
    };
    this.small.forEach((t, i) => {
      const x = Math.max(4, Math.ceil(pw / 2)),
        y = Math.max(4, Math.ceil(ph / 2));
      t.resize(x, y, 1);
      set(i ? this.down[i - 1] : this.pick, x, y, 1 / pw, 1 / ph);
      if (i) set(this.up[i - 1], pw, ph, 0.5 / x, 0.5 / y);
      pw = x;
      ph = y;
    });
    this.last.group.uniforms.uSize = new Float32Array([w, h]);
    this.last.group.uniforms.uAspect = w / h;
  }

  /** Paints the scene. The final picture is drawn by the application itself afterwards. */
  render(dt: number) {
    const { stage } = this;
    if (!stage.L) return;
    this.pace(dt);
    const g = this.grade[stage.L.biome];
    const u = this.last.group.uniforms;
    u.uTime = ((u.uTime as number) + dt) % 100;
    u.uAmt = g.amt;
    u.uSat = g.sat;
    (u.uGain as Float32Array).set(g.gain);
    const waves = u.uWave as Float32Array,
      lit = u.uLit as Float32Array;
    waves.fill(0);
    lit.fill(0);
    stage.waves.forEach((q, i) => {
      if (i > 2 || q.t < 0) return;
      const [x, y] = stage.screen(q.x, q.y);
      const v = q.t / q.life;
      waves.set([x / this.w, y / this.h, (1 - (1 - v) ** 2) * q.r * (stage.cam.z / this.h), q.k * (1 - v) ** 1.5], i * 4);
      if (q.lit) lit.set([(q.lit >> 16) / 255, ((q.lit >> 8) & 255) / 255, (q.lit & 255) / 255, 0.95 * (1 - v) ** 1.6 * Math.min(1, v * 14)], i * 4);
    });
    this.last.group.update();
    this.pick.group.uniforms.uCut = g.cut;
    this.draw(stage.root, this.scene, true);
    this.draw(this.pick.mesh, this.small[0], true);
    this.down.forEach((p, i) => this.draw(p.mesh, this.small[i + 1], true));
    for (let i = 3; i >= 0; i--) this.draw(this.up[i].mesh, this.small[i], false);
  }
  private draw(container: Container, target: RenderTexture, clear: boolean) {
    this.app.renderer.render({ container, target, clear, clearColor: [0.012, 0.047, 0.078, 1] });
  }

  /** Watches the clock and gives up sharpness before it gives up smoothness. */
  private pace(dt: number) {
    if (!this.auto || this.fixed || document.hidden || dt > 0.12) return;
    if ((this.rest -= dt) > 0) return;
    this.slow += dt;
    if (++this.n < 80) return;
    const mean = this.slow / this.n;
    this.slow = this.n = 0;
    if (this.was && mean > this.was * 0.93) {
      // The last step bought nothing, so the sharper picture comes back for good.
      this.step--;
      this.fixed = true;
      this.resize();
      return;
    }
    this.was = 0;
    if (mean < 0.0215 || this.step >= LADDER.length - 1) return;
    this.was = mean;
    this.step++;
    this.rest = 0.6;
    this.resize();
  }
}
