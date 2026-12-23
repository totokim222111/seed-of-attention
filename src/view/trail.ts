import { Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';
import { damp } from '../core/math';
import { bend, light, num, prog, vec } from './shaders';

const TRAIL = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; in float vFade;
out vec4 finalColor;
uniform vec3 uHue; uniform float uAmt;
void main(){
  float q = vUV.x;
  float body = max(0.0, exp(-q*q*4.4) - 0.0123);
  float core = exp(-q*q*44.0);
  float a = vFade*vFade*uAmt;
  finalColor = vec4((uHue*body*0.62 + mix(uHue, vec3(1.0), 0.5)*core*0.42*vFade)*a, 0.0);
}`;
const N = 40;

/** A ribbon of light behind something that moves: bright along its spine, gone at its edges and gone at its end. */
export class Trail {
  readonly mesh: Mesh<any, any>;
  private group = new UniformGroup({ uHue: vec([1, 1, 1]), uAmt: num(0) });
  private pts: { x: number; y: number; w: number; t: number }[] = [];
  private t = 0;
  private wide = 0;
  /** `keep` is how long a place is remembered in seconds, `reach` how far back the ribbon may run, `leap` what counts as another place. */
  constructor(readonly keep: number, readonly reach: number, readonly leap: number) {
    const uv = new Float32Array(N * 4),
      idx: number[] = [];
    for (let i = 0; i < N; i++) {
      uv.set([-1, i / (N - 1), 1, i / (N - 1)], i * 4);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    const geometry = new Geometry({
      attributes: { aPosition: { buffer: new Float32Array(N * 4), format: 'float32x2' }, aUV: { buffer: uv, format: 'float32x2' }, aFade: { buffer: new Float32Array(N * 2), format: 'float32' } },
      indexBuffer: new Uint32Array(idx),
    });
    this.mesh = new Mesh({ geometry, shader: new Shader({ glProgram: prog('trail', TRAIL), resources: { light, bend: bend(0), trail: this.group } }) });
    this.mesh.blendMode = 'add';
    this.mesh.visible = false;
  }
  clear() {
    this.pts.length = 0;
    this.mesh.visible = false;
  }
  /** `w` is half the width right now. */
  frame(x: number, y: number, w: number, hue: number, amt: number, dt: number) {
    this.t += dt;
    const { pts, t } = this;
    const last = pts[pts.length - 1];
    if (last && Math.hypot(last.x - x, last.y - y) > this.leap) pts.length = this.wide = 0;
    this.wide = damp(this.wide, w, w > this.wide ? 26 : 12, dt);
    pts.push({ x, y, w: this.wide, t });
    while (pts.length > N || pts[0].t < t - this.keep) pts.shift();
    let s = pts.length - 1,
      run = 0,
      wide = 0;
    while (s > 0 && run < this.reach) {
      run += Math.hypot(pts[s].x - pts[s - 1].x, pts[s].y - pts[s - 1].y);
      wide = Math.max(wide, pts[s].w);
      s--;
    }
    const m = pts.length - s;
    this.mesh.visible = m > 3 && amt > 0.01 && wide > 0.3 && run > 6;
    if (!this.mesh.visible) return;
    const pos = this.mesh.geometry.getBuffer('aPosition'),
      fade = this.mesh.geometry.getBuffer('aFade');
    const P = pos.data as Float32Array,
      F = fade.data as Float32Array;
    for (let i = 0; i < N; i++) {
      const k = Math.min(i, m - 1),
        q = pts[s + k],
        b = pts[Math.min(pts.length - 1, s + k + 1)],
        c = pts[Math.max(s, s + k - 1)];
      const l = Math.hypot(b.x - c.x, b.y - c.y) || 1;
      // Where it turns back on itself it runs thin, so light never lies on light.
      const l0 = Math.hypot(q.x - c.x, q.y - c.y) || 1,
        l1 = Math.hypot(b.x - q.x, b.y - q.y) || 1;
      const turn = ((q.x - c.x) * (b.x - q.x) + (q.y - c.y) * (b.y - q.y)) / (l0 * l1);
      const u = k / (m - 1),
        r = q.w * (0.3 + 0.7 * u) * (turn < 0.6 ? Math.max(0.1, 0.4 + turn) : 1);
      const nx = (-(b.y - c.y) / l) * r,
        ny = ((b.x - c.x) / l) * r;
      P.set([q.x + nx, q.y + ny, q.x - nx, q.y - ny], i * 4);
      F[i * 2] = F[i * 2 + 1] = u * Math.min(1, q.w / 6);
    }
    pos.update();
    fade.update();
    (this.group.uniforms.uHue as Float32Array).set([((hue >> 16) & 255) / 255, ((hue >> 8) & 255) / 255, (hue & 255) / 255]);
    this.group.uniforms.uAmt = amt;
  }
}
