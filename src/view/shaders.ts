import { BufferImageSource, type Container, Geometry, GlProgram, Mesh, Shader, Texture, UniformGroup, type TextureSource } from 'pixi.js';
import type { Level } from '../core/level';
import type { Pal } from './art';

/** One light rig shared by ground, moss and props, so the cat really lights the place it walks through. */
export const light = new UniformGroup({
  uTime: { value: 0, type: 'f32' },
  /** x, y, radius, strength */
  uL0: { value: new Float32Array([0, 0, 260, 1]), type: 'vec4<f32>' },
  uL1: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' },
  uC0: { value: new Float32Array([0.62, 0.95, 1]), type: 'vec3<f32>' },
  uC1: { value: new Float32Array([1, 0.8, 0.4]), type: 'vec3<f32>' },
  /** x, y, speed, radius of the thing that bends the grass */
  uPush: { value: new Float32Array([0, 0, 0, 70]), type: 'vec4<f32>' },
  /** x, y, radius and strength of the wave that wakes a region once its guardian has fallen */
  uWake: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
  /** the same wave seen by the painted layers behind, which live in the space of the frame */
  uFar: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
});

const VERT = `#version 300 es
in vec2 aPosition;
in vec2 aUV;
in float aFade;
out vec2 vUV;
out vec2 vW;
out float vFade;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uTime;
uniform vec4 uPush;
uniform float uBend;
void main(){
  vec2 p = aPosition;
  if (uBend > 0.0) {
    float tip = clamp(aFade - 1.0, 0.0, 1.0);
    p.x += tip * (sin(uTime*1.5 + aPosition.x*0.013) + 0.6*sin(uTime*2.7 + aPosition.x*0.031)) * 2.4;
    vec2 d = aPosition - uPush.xy;
    float k = max(0.0, 1.0 - length(d*vec2(1.0,0.8))/uPush.w);
    p += tip * k * vec2(sign(d.x)*9.0 + uPush.z*0.02, 7.0*k);
  }
  vUV = aUV; vW = p; vFade = aFade;
  gl_Position = vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(p,1.0)).xy, 0.0, 1.0);
}`;

const LIT = `
uniform vec4 uL0; uniform vec4 uL1; uniform vec3 uC0; uniform vec3 uC1; uniform float uTime;
vec3 lamps(vec2 w){
  float a = max(0.0, 1.0 - length(w-uL0.xy)/uL0.z); float b = max(0.0, 1.0 - length(w-uL1.xy)/uL1.z);
  return uC0*a*a*uL0.w + uC1*b*b*uL1.w;
}
uniform vec4 uWake;
/** x: already awake, y: the bright front of the wave */
vec2 wake(vec2 w){
  float r = length(w - uWake.xy);
  float f = (r - uWake.z + 120.0)/120.0;
  return vec2(1.0 - smoothstep(uWake.z - 420.0, uWake.z, r), exp(-f*f)*step(uWake.z, 50000.0))*uWake.w;
}`;

const GROUND = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform sampler2D uSdf; uniform sampler2D uTex; uniform vec2 uGrid; uniform vec3 uRim; uniform vec3 uDeep; uniform vec3 uSky; uniform vec3 uTrunk; uniform float uTile; uniform float uWater; uniform vec3 uSunk;
${LIT}
vec2 S(vec2 p){ return texture(uSdf, (p/8.0 + 1.5)/uGrid).rg; }
float D(vec2 p){ return (S(p).r*255.0 - 128.0)*0.5; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){
  float d = D(vW);
  vec2 e = vec2(9.0, 0.0);
  vec2 n = vec2(D(vW+e.xy)-D(vW-e.xy), D(vW+e.yx)-D(vW-e.yx));
  n = n / max(length(n), 0.001);
  // Sheer faces crumble a little. The walkable top stays exactly where the feet are.
  float sheer = smoothstep(0.55, 0.9, abs(n.x));
  d += sheer * ((noise(vW/vec2(15.0,21.0)) - 0.5)*9.0 + (noise(vW/6.0) - 0.5)*3.0);
  float px = max(fwidth(vW.x), 0.35);
  float a = clamp(0.5 - d/px, 0.0, 1.0);
  if (a <= 0.0) discard;
  float depth = max(0.0, -d);
  float wood = S(vW).g;
  vec3 rock = texture(uTex, vW/uTile).rgb;
  vec3 bark = texture(uTex, vW.yx*vec2(0.55,1.7)/uTile).rgb * uTrunk * 1.5;
  vec3 t = mix(rock, bark, wood);
  float inner = smoothstep(2.0, 62.0, depth + (noise(vW/26.0)-0.5)*16.0);
  vec3 col = mix(t*1.12, uDeep + t*0.2, inner);
  float up = max(0.0, -n.y);
  float side = max(0.0, dot(n, normalize(vec2(0.75,-0.65))));
  float shell = exp(-depth/4.2);
  float broad = exp(-depth/19.0);
  float brk = 0.55 + 0.75*noise(vW/vec2(19.0,13.0));
  col += uSky*t*broad*side*1.25*brk;
  col += uRim*shell*(up*0.5 + side*0.13*brk)*brk;
  col += uRim*0.05*broad*up;
  col *= 1.0 - 0.55*max(0.0,n.y)*exp(-depth/26.0);
  vec3 L = lamps(vW);
  col += L*(t*2.1*exp(-depth/44.0) + shell*0.4);
  vec2 wk = wake(vW);
  col += uRim*wk.x*up*(shell*0.42 + broad*0.10 + 0.5*smoothstep(0.80,0.95,noise(vW/6.0))*exp(-depth/16.0));
  col += uRim*wk.y*(shell*1.6 + broad*0.7 + 0.06);
  float sunk = smoothstep(-2.0, 150.0, vW.y - uWater);
  col = mix(col, uSunk, sunk*0.9);
  finalColor = vec4(col*a, a);
}`;

const STRIP = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform sampler2D uTex; uniform vec3 uTone;
${LIT}
void main(){
  vec4 t = texture(uTex, vUV);
  float f = min(1.0, vFade > 1.0 ? 2.0 - 0.0*vFade : vFade);
  vec2 wk = wake(vW);
  vec3 c = t.rgb*(uTone*(1.0 + wk.x*0.2 + wk.y*1.4) + lamps(vW)*0.95);
  finalColor = vec4(c, t.a)*clamp(f,0.0,1.0);
}`;

const PLANE = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform sampler2D uTex; uniform vec4 uFog; uniform float uGain; uniform vec2 uEdge; uniform vec4 uFar;
void main(){
  vec4 t = texture(uTex, vUV);
  float v = vFade;
  float r = length(vW - uFar.xy);
  float on = uFar.w*(1.0 - smoothstep(uFar.z - 620.0, uFar.z, r));
  float q = (r - uFar.z + 170.0)/190.0;
  float crest = uFar.w*exp(-q*q)*step(uFar.z, 50000.0);
  vec3 c = mix(t.rgb*uGain, uFog.rgb*t.a, uFog.a*mix(uEdge.x, uEdge.y, v)*(1.0 - on*0.4));
  // An awake forest is clearer and a little warmer, never brighter than the path in front of it.
  c *= 1.0 + on*vec3(0.24, 0.17, 0.10) + crest*vec3(1.1, 1.0, 0.8);
  finalColor = vec4(c, t.a);
}`;

const LIQUID = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uLow; uniform float uMist; uniform float uRise; uniform vec4 uRip[4]; uniform float uClear;
${LIT}
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){
  float y = vUV.y;
  float x = vW.x;
  if (uMist > 0.5) {
    float h = noise(vec2(x/310.0 + uTime*0.03, 3.0))*90.0 + noise(vec2(x/90.0 - uTime*0.05, 7.0))*34.0;
    float d = y + 40.0 - h;
    float a = smoothstep(-70.0, 190.0, d)*0.94;
    vec3 c = mix(uTop, uMid, smoothstep(0.0, 210.0, d));
    c = mix(c, uLow, smoothstep(180.0, 420.0, d));
    c *= 0.86 + 0.22*noise(vec2(x/120.0 + uTime*0.04, y/42.0 - uTime*0.02));
    finalColor = vec4(c*a, a); return;
  }
  float w = sin(x*0.021 + uTime*1.3)*2.4 + sin(x*0.047 - uTime*1.9)*1.5;
  // A splash is a pair of waves running apart, its height given in pixels. No water ever stands up like a post.
  for (int i=0;i<4;i++){ float q = abs(x-uRip[i].x); float r = uRip[i].z; w += uRip[i].w*exp(-r*1.9)*smoothstep(0.0,0.1,r)*sin((q - r*230.0)*0.042)*exp(-pow((q - r*230.0)/105.0,2.0)); }
  w /= 1.0 + abs(w)/64.0;
  float d = y - w;
  if (d < -1.0) discard;
  float a = smoothstep(-1.0, 1.0, d);
  float deep = smoothstep(0.0, 250.0, d);
  vec3 c = mix(uMid, uLow, deep);
  float glint = noise(vec2(x/52.0 + uTime*0.25, d/7.0 - uTime*0.3)) * noise(vec2(x/21.0 - uTime*0.4, d/4.0));
  c += uTop*smoothstep(0.42, 0.8, glint)*exp(-d/75.0)*0.8;
  c += uTop*exp(-d/2.6)*0.95 + uTop*exp(-d/22.0)*0.2;
  c += lamps(vW)*0.3*exp(-d/60.0);
  float al = mix(uClear, 0.97, smoothstep(0.0, 130.0, d));
  al = max(al, exp(-d/3.0));
  finalColor = vec4(c*al*a, al*a);
}`;

const RAY = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform vec3 uHue; uniform float uOn; uniform float uCharge; uniform float uTime; uniform float uLen;
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){
  float x = vUV.x*2.0-1.0;
  float s = vUV.y*uLen;
  float ends = smoothstep(0.0, 26.0, s)*smoothstep(0.0, 26.0, uLen - s);
  float wob = (noise(vec2(s/34.0, uTime*6.0))-0.5)*0.16;
  float q = abs(x + wob);
  float core = exp(-q*q*170.0);
  float halo = exp(-q*q*11.0)*(0.5 + 0.5*noise(vec2(s/60.0 - uTime*5.0, x*3.0)));
  float dash = step(0.5, fract(s/22.0 - uTime*0.8));
  float thin = exp(-x*x*900.0)*(0.18 + 0.5*uCharge)*mix(dash,1.0,uCharge);
  vec3 c = uHue*halo*0.85*uOn + vec3(1.0,0.96,0.9)*core*uOn + uHue*thin*(1.0-uOn);
  c += uHue*exp(-x*x*24.0)*uCharge*0.32;
  finalColor = vec4(c*ends, 0.0);
}`;

/** Warm air or spray that carries the cat upward. */
const DRAFT = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform vec3 uHue; uniform float uTime; uniform vec2 uSize;
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){
  float x = vUV.x*2.0-1.0;
  float y = vUV.y*uSize.y;
  float sway = (noise(vec2(y/190.0 + uTime*0.9, 2.0))-0.5)*0.22;
  float side = 1.0 - smoothstep(0.62, 1.0, abs(x + sway));
  float ends = smoothstep(0.0, 0.2, vUV.y)*smoothstep(0.0, 0.05, 1.0-vUV.y);
  float px = vUV.x*uSize.x;
  float a = noise(vec2((px + sway*60.0)/15.0, y/210.0 + uTime*2.3));
  float b = noise(vec2((px - sway*40.0)/38.0 + 9.0, y/330.0 + uTime*1.5));
  float streak = smoothstep(0.62, 0.95, a)*0.55 + smoothstep(0.4, 0.95, b)*0.34;
  float rim = smoothstep(0.5, 0.82, abs(x + sway))*side*0.22;
  float k = (streak + rim + 0.07)*side*ends;
  finalColor = vec4(uHue*k, k*0.12);
}`;

/** Value noise used by everything that flickers or flows. */
export const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`;

const progs = new Map<string, GlProgram>();
export const prog = (name: string, fragment: string) => {
  let p = progs.get(name);
  if (!p) progs.set(name, (p = GlProgram.from({ vertex: VERT, fragment, name })));
  return p;
};

export function quad(x0: number, y0: number, x1: number, y1: number, uv: [number, number, number, number] = [0, 0, 1, 1]) {
  return new Geometry({
    attributes: {
      aPosition: { buffer: new Float32Array([x0, y0, x1, y0, x1, y1, x0, y1]), format: 'float32x2' },
      aUV: { buffer: new Float32Array([uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]]), format: 'float32x2' },
      aFade: { buffer: new Float32Array([0, 0, 1, 1]), format: 'float32' },
    },
    indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
}
export function setQuad(g: Geometry, x0: number, y0: number, x1: number, y1: number, uv?: [number, number, number, number]) {
  const p = g.getBuffer('aPosition');
  (p.data as Float32Array).set([x0, y0, x1, y0, x1, y1, x0, y1]);
  p.update();
  if (uv) {
    const q = g.getBuffer('aUV');
    (q.data as Float32Array).set([uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]]);
    q.update();
  }
}
/** Takes something away for good. Pixi keeps the shape of a mesh, although it was made for that mesh alone, unless it is told. */
export function raze(c: Container) {
  // Two meshes may wear the same shape, a body and the glow over it.
  const shapes = new Set<Geometry>();
  const walk = (k: Container) => {
    if (k instanceof Mesh) shapes.add(k.geometry);
    for (const q of k.children) walk(q);
  };
  walk(c);
  c.destroy({ children: true });
  for (const g of shapes) g.destroy(true);
}
export const bend = (v: number) => new UniformGroup({ uBend: { value: v, type: 'f32' } });
export const vec = (v: number[]) => ({ value: new Float32Array(v), type: (v.length === 2 ? 'vec2<f32>' : v.length === 3 ? 'vec3<f32>' : 'vec4<f32>') as 'vec3<f32>' });
export const num = (value: number) => ({ value, type: 'f32' as const });

/** Distance field and surface character, one texel per cell. */
function fieldTexture(L: Level): TextureSource {
  const { cols, rows, d, cell } = L.sdf;
  const px = new Uint8Array(cols * rows * 4).fill(255);
  for (let i = 0; i < d.length; i++) px[i * 4] = Math.max(0, Math.min(255, Math.round(128 + d[i] * 2)));
  for (let i = 0; i < d.length; i++) px[i * 4 + 1] = 0;
  for (const p of L.polys) {
    if (p.look !== 'trunk') continue;
    const xs = p.pts.map((q) => q[0]),
      ys = p.pts.map((q) => q[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs) / cell)),
      x1 = Math.min(cols - 1, Math.ceil(Math.max(...xs) / cell) + 2),
      y0 = Math.max(0, Math.floor(Math.min(...ys) / cell)),
      y1 = Math.min(rows - 1, Math.ceil(Math.max(...ys) / cell) + 2);
    for (let gy = y0; gy <= y1; gy++)
      for (let gx = x0; gx <= x1; gx++) {
        const x = (gx - 1) * cell,
          y = (gy - 1) * cell;
        let inside = false;
        for (let i = 0, j = p.pts.length - 1; i < p.pts.length; j = i++) {
          const [ax, ay] = p.pts[i],
            [bx, by] = p.pts[j];
          if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
        }
        if (inside) px[(gy * cols + gx) * 4 + 1] = 255;
      }
  }
  return new BufferImageSource({ resource: px, width: cols, height: rows, format: 'rgba8unorm', scaleMode: 'linear', addressMode: 'clamp-to-edge', alphaMode: 'no-premultiply-alpha' });
}

export function groundMesh(L: Level, tex: Texture, pal: Pal) {
  const field = fieldTexture(L);
  const shader = new Shader({
    glProgram: prog('ground', GROUND),
    resources: {
      light, bend: bend(0), uSdf: field, uTex: tex.source,
      ground: { uGrid: vec([L.sdf.cols, L.sdf.rows]), uRim: vec(pal.rim), uDeep: vec(pal.deep), uSky: vec(pal.sky), uTrunk: vec(pal.trunk), uTile: num(620), uWater: num(pal.mist || !L.water.length ? 1e6 : L.water[0].y), uSunk: vec(pal.liquid[2].map((v, i) => v * 0.7 + pal.liquid[1][i] * 0.12)) },
    },
  });
  const mesh = new Mesh({ geometry: quad(-400, -400, L.w + 400, L.h + 400), shader });
  mesh.once('destroyed', () => field.destroy());
  return mesh;
}

export function stripMesh(geometry: Geometry, tex: Texture, tone: number[]) {
  return new Mesh({ geometry, shader: new Shader({ glProgram: prog('strip', STRIP), resources: { light, bend: bend(1), uTex: tex.source, strip: { uTone: vec(tone) } } }) });
}

export function planeMesh(tex: Texture, fog: number[], gain = 1, edge: [number, number] = [0.6, 1]) {
  const group = new UniformGroup({ uFog: vec(fog), uGain: num(gain), uEdge: vec(edge) });
  return new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: prog('plane', PLANE), resources: { light, bend: bend(0), uTex: tex.source, plane: group } }) });
}

export function liquidMesh(pal: Pal) {
  const group = new UniformGroup({
    uTop: vec(pal.liquid[0]), uMid: vec(pal.liquid[1]), uLow: vec(pal.liquid[2]), uMist: num(pal.mist ? 1 : 0), uRise: num(0), uClear: num(0.62),
    uRip: { value: new Float32Array(16), type: 'vec4<f32>', size: 4 },
  });
  const mesh = new Mesh({ geometry: quad(0, 0, 1, 1), shader: new Shader({ glProgram: prog('liquid', LIQUID), resources: { light, bend: bend(0), liquid: group } }) });
  return { mesh, group };
}

export function draftMesh(hue: number[], x: number, y: number, w: number, h: number) {
  const mesh = new Mesh({ geometry: quad(x, y, x + w, y + h), shader: new Shader({ glProgram: prog('draft', DRAFT), resources: { light, bend: bend(0), draft: new UniformGroup({ uHue: vec(hue), uSize: vec([w, h]) }) } }) });
  mesh.blendMode = 'add';
  return mesh;
}

export function rayMesh(hue: number[], w: number, len: number, vertical: boolean) {
  const group = new UniformGroup({ uHue: vec(hue), uOn: num(0), uCharge: num(0), uLen: num(len) });
  const g = quad(-w / 2, 0, w / 2, len);
  const mesh = new Mesh({ geometry: g, shader: new Shader({ glProgram: prog('ray', RAY), resources: { light, bend: bend(0), ray: group } }) });
  mesh.blendMode = 'add';
  if (!vertical) mesh.rotation = -Math.PI / 2;
  return { mesh, group };
}
