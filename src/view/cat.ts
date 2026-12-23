import { clamp, damp, lerp } from '../core/math';
import { ATK_T, R, type Actor } from '../core/sim';

/**
 * The cat is drawn from a skeleton every frame, so there are no sprite frames to pop between.
 * Spine, two bone legs, ears and an eight point tail all follow the simulation's velocity.
 */
export interface CatLook {
  body: string;
  shade: string;
  rim: string;
  eye: string;
}
export const LOOK_CAT: CatLook = { body: '#e8f7f6', shade: '#7cc6dc', rim: '#ffffff', eye: '#0f5a6b' };
export const LOOK_SPIRIT: CatLook = { body: '#fff3cf', shade: '#e7a95a', rim: '#fffdf2', eye: '#7a3c12' };

const S = 160; // half size of the drawing surface in world units * scale
export const CAT_BOX = 176;

type P = [number, number];

export class CatRig {
  readonly canvas: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private gait = 0;
  private lean = 0;
  private squash = 0;
  private squashV = 0;
  private crouch = 0;
  private head = 0;
  private tail: { x: number; y: number }[] = [];
  private blink = 2;
  private t = 0;
  private lastX = 0;
  private lastY = 0;
  private idle = 0;
  private spin = 0;
  private stretch = 0;
  private earV = 0;
  /** Curled up and asleep until something wakes it. */
  rest = 0;
  /** The warm light beside it: direction, and how much of it reaches the fur. */
  private lx = 0;
  private ly = -1;
  private lk = 0;
  /** Where the eyes are. They follow the light whenever nothing else needs them. */
  private gx = 0;
  private gy = 0;
  sky = [0.6, 0.9, 1];
  constructor(readonly look: CatLook = LOOK_CAT, readonly scale = 2) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = CAT_BOX * scale;
    this.c = this.canvas.getContext('2d')!;
  }
  lamp(dx: number, dy: number, on: boolean, dt: number) {
    const d = Math.hypot(dx, dy) || 1;
    const near = on ? clamp(1 - (d - 40) / 230, 0, 1) : 0;
    this.lk = damp(this.lk, near, 7, dt);
    if (on) {
      this.lx = damp(this.lx, dx / d, 9, dt);
      this.ly = damp(this.ly, dy / d, 9, dt);
    }
    const see = on && d < 620 ? 1 : 0;
    this.gx = damp(this.gx, see * (dx / d), 8, dt);
    this.gy = damp(this.gy, see * (dy / d), 8, dt);
  }
  land(v: number) {
    this.squashV -= clamp(v / 90, 1.5, 8);
  }
  jump() {
    this.squashV += 5.2;
  }

  update(a: Actor, dt: number) {
    this.t += dt;
    const jumped = Math.hypot(a.x - this.lastX, a.y - this.lastY) > 140;
    if (jumped || !this.tail.length) {
      this.tail = Array.from({ length: 11 }, (_, i) => ({ x: a.x - a.face * (14 + i * 5), y: a.y - 4 - i * 2 }));
    }
    const moved = a.x - this.lastX;
    this.lastX = a.x;
    this.lastY = a.y;
    const speed = Math.abs(a.vx);
    if (a.ground) this.gait += Math.abs(moved) / 96;
    this.idle = a.ground && speed < 12 && a.atkT < 0 && !this.rest ? this.idle + dt : 0;
    // squash spring
    this.squashV += (-this.squash * 190 - this.squashV * 17) * dt;
    this.squash = clamp(this.squash + this.squashV * dt, -0.32, 0.3);
    const wantStretch = a.dashT > 0 ? 0.42 : a.ground ? 0 : clamp(Math.abs(a.vy) / 2600, 0, 0.22);
    this.stretch = damp(this.stretch, wantStretch, a.dashT > 0 ? 40 : 14, dt);
    const slope = a.ground ? Math.atan2(a.nx, -a.ny) * a.face : 0;
    let want = slope;
    if (a.dashT > 0) want = 0;
    else if (a.wall !== 0 && !a.ground) want = -1.16;
    else if (!a.ground) want = clamp(a.vy / 900, -0.72, 0.62) * (speed > 40 ? 1 : 0.55);
    this.lean = damp(this.lean, want, a.ground ? 22 : 13, dt);
    this.crouch = this.rest ? 1 : damp(this.crouch, this.idle > 7 ? 1 : 0, 3.5, dt);
    this.head = damp(this.head, a.atkT >= 0 ? 0.24 : a.ground && speed > 40 ? 0.1 : 0, 14, dt);
    this.earV = damp(this.earV, clamp(speed / 420 + Math.max(0, a.vy) / 1500, 0, 1), 9, dt);
    if (a.bashT >= 0) this.spin += dt * 13;
    else if (a.launchT > 0) this.spin += dt * 24;
    else this.spin = damp(this.spin - Math.round(this.spin / (Math.PI * 2)) * Math.PI * 2, 0, 16, dt);
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.6 + ((this.t * 7.3) % 3.4);
    this.stepTail(a, dt);
  }

  private stepTail(a: Actor, dt: number) {
    const [hx, hy] = this.world(a, -15.5, -2.5);
    const n = this.tail.length;
    this.tail[0].x = hx;
    this.tail[0].y = hy;
    const seg = 5.3;
    const rest = a.ground && Math.abs(a.vx) < 20;
    const running = a.ground && !rest;
    for (let i = 1; i < n; i++) {
      const p = this.tail[i],
        q = this.tail[i - 1];
      const u = i / (n - 1);
      // Where a relaxed tail would like to be: a soft S that sways.
      const sway = Math.sin(this.t * (rest ? 1.7 : 5) - u * 2.6) * (rest ? 0.34 : 0.22);
      let ang = rest ? 0.25 + Math.sin(u * 2.5) * 1.35 - u * u * 0.9 + sway : running ? 0.05 + Math.sin(u * 3.1) * 0.75 + sway + Math.sin(this.gait * Math.PI * 2 - u * 2) * 0.24 : clamp(a.vy / 700, -0.9, 1.25) + 0.12 + sway;
      if (this.crouch > 0.4) ang = lerp(ang, -0.35 + u * 1.3, this.crouch);
      if (a.wall !== 0 && !a.ground) ang = -1.2 + sway;
      const tx = q.x - a.face * Math.cos(ang) * seg,
        ty = q.y - Math.sin(ang) * seg;
      const k = 1 - Math.exp(-(rest ? 11 : 19 - u * 9) * dt);
      p.x += (tx - p.x) * k;
      p.y += (ty - p.y) * k;
      const dx = p.x - q.x,
        dy = p.y - q.y;
      const l = Math.hypot(dx, dy) || 1;
      p.x = q.x + (dx / l) * seg;
      p.y = q.y + (dy / l) * seg;
    }
  }

  /** Body space (facing right, feet at y = R) to world. */
  private world(a: Actor, x: number, y: number): P {
    const c = Math.cos(this.lean),
      s = Math.sin(this.lean);
    return [a.x + (x * c - y * s) * a.face, a.y + x * s + y * c];
  }

  draw(a: Actor, glow = 1) {
    const { c, scale, look } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const mid = CAT_BOX / 2;
    c.setTransform(scale, 0, 0, scale, mid * scale, mid * scale);
    c.lineCap = c.lineJoin = 'round';

    const speed = Math.abs(a.vx);
    const run = a.ground ? clamp(speed / 300, 0, 1) : 0;
    const air = !a.ground;
    const wall = air && a.wall !== 0;
    const g = this.gait * Math.PI * 2;
    const atk = a.atkT >= 0 ? a.atkT / ATK_T : -1;
    const sx = 1 - this.squash * 0.7 + this.stretch,
      sy = 1 + this.squash - this.stretch * 0.62;

    // -- tail first, in world space so it keeps its own momentum
    const tail = this.tail.map((p) => [p.x - a.x, p.y - a.y] as P);

    const body = () => {
      c.scale(a.face, 1);
      if (Math.abs(this.spin) > 0.02) c.rotate(this.spin);
      c.translate(0, R);
      c.scale(sx, sy);
      c.translate(0, -R);
      c.rotate(this.lean);
    };

    const bob = run * Math.sin(g * 2) * 1.8 + (run < 0.05 ? Math.sin(this.t * 2.1) * 0.5 : 0);
    const cr = this.crouch;
    // Gallop: the back rounds when legs gather and flattens when they reach.
    const arch = run * Math.cos(g) * 4.6;
    const hip: P = [-13.5 - run * Math.cos(g) * 1.6, -1.5 + bob + cr * 7 + (atk >= 0 ? 1 : 0)];
    const chest: P = [11.5 + run * Math.cos(g) * 2.2 + (atk >= 0 && a.atkDir === 0 ? 4 * Math.sin(Math.min(1, atk * 1.6) * Math.PI) : 0), -3.5 - bob * 0.6 + cr * 6.5];
    const back: P = [(hip[0] + chest[0]) / 2, (hip[1] + chest[1]) / 2 - 6.4 - arch * 0.7];

    const legs = this.legs(a, run, g, atk, hip, chest, wall);

    // 2. far legs, slightly blue
    c.save();
    body();
    c.strokeStyle = c.fillStyle = look.shade;
    for (const l of legs) if (l.far) this.leg(l);
    c.restore();

    // 3. tail
    this.ribbon(tail, 6.4, 5, look.body);

    // 4. torso, near legs, head as one silhouette
    c.save();
    body();
    c.fillStyle = look.body;
    this.torso(hip, back, chest);
    const [hx, hy, tilt] = this.headAt(a, chest, atk, run);
    this.taper(chest[0] + 0.5, chest[1] - 0.5, hx - 2.4, hy + 2, 8, 6.6);
    c.strokeStyle = look.body;
    for (const l of legs) if (!l.far) this.leg(l);
    // belly shade
    c.save();
    c.globalCompositeOperation = 'source-atop';
    const sh = c.createLinearGradient(0, -8, 0, 15);
    sh.addColorStop(0, look.shade + '00');
    sh.addColorStop(0.5, look.shade + '26');
    sh.addColorStop(1, look.shade + 'cc');
    c.fillStyle = sh;
    c.fillRect(-36, -12, 72, 36);
    c.restore();
    this.drawHead(hx, hy, tilt);
    c.restore();

    // 5. the place lights the fur: the sky from above, and its companion from wherever it is
    c.save();
    c.globalCompositeOperation = 'source-atop';
    const [sr, sg, sb] = this.sky.map((v) => Math.round(v * 255));
    const over = c.createLinearGradient(0, 18, 0, -26);
    over.addColorStop(0, `rgba(${sr},${sg},${sb},.30)`);
    over.addColorStop(0.45, `rgba(${sr},${sg},${sb},0)`);
    c.fillStyle = over;
    c.fillRect(-S / 2, -S / 2, S, S);
    if (this.lk > 0.01) {
      const l = Math.hypot(this.lx, this.ly) || 1;
      const ux = this.lx / l,
        uy = this.ly / l;
      const warm = c.createLinearGradient(ux * 30, uy * 26, -ux * 12, -uy * 12);
      warm.addColorStop(0, `rgba(255,206,112,${0.78 * this.lk})`);
      warm.addColorStop(0.55, `rgba(255,222,160,${0.24 * this.lk})`);
      warm.addColorStop(1, 'rgba(255,230,180,0)');
      c.fillStyle = warm;
      c.fillRect(-S / 2, -S / 2, S, S);
    }
    c.restore();

    // 6. eyes and nose last, so that no light ever hides where it is looking
    c.save();
    body();
    this.drawFace(a, hx, hy, tilt, atk);
    c.restore();

    // 7. halo goes beneath everything already painted
    c.save();
    c.globalCompositeOperation = 'destination-over';
    c.globalAlpha = 0.5 * glow;
    const halo = c.createRadialGradient(0, -4, 6, 0, -4, 76);
    halo.addColorStop(0, look.shade);
    halo.addColorStop(0.3, look.shade + '66');
    halo.addColorStop(0.62, look.shade + '1f');
    halo.addColorStop(1, look.shade + '00');
    c.fillStyle = halo;
    c.fillRect(-S / 2, -S / 2, S, S);
    c.restore();
  }

  private torso(hip: P, back: P, chest: P) {
    const c = this.c;
    // belly line follows the spine with a tucked waist
    c.beginPath();
    c.moveTo(hip[0] - 7.4, hip[1] + 1.5);
    c.bezierCurveTo(hip[0] - 7.6, hip[1] - 7.2, back[0] - 8, back[1] - 1.2, back[0] + 1, back[1] - 0.4);
    c.bezierCurveTo(back[0] + 8, back[1] + 0.2, chest[0] + 1, chest[1] - 9.2, chest[0] + 6.4, chest[1] - 4);
    c.bezierCurveTo(chest[0] + 9.6, chest[1] + 1.5, chest[0] + 6, chest[1] + 8.6, chest[0] - 0.5, chest[1] + 8.8);
    c.bezierCurveTo(back[0] + 3, back[1] + 15.4, back[0] - 3, back[1] + 13.2, hip[0] + 5, hip[1] + 8.4);
    c.bezierCurveTo(hip[0] - 2, hip[1] + 9.6, hip[0] - 7, hip[1] + 7.6, hip[0] - 7.4, hip[1] + 1.5);
    c.fill();
  }

  private legs(a: Actor, run: number, g: number, atk: number, hip: P, chest: P, wall: boolean) {
    const out: { root: P; foot: P; bend: number; far: boolean; front: boolean }[] = [];
    const ground = R - 0.5;
    const cr = this.crouch;
    const air = !a.ground;
    for (const front of [false, true])
      for (const far of [true, false]) {
        const root: P = front ? [chest[0] + (far ? 1.5 : -1.5), chest[1] + 4.4] : [hip[0] + (far ? 3 : -0.5), hip[1] + 3.4];
        const base = front ? chest[0] + (far ? 4.2 : 0) : hip[0] + (far ? 2 : -2.6);
        let foot: P;
        if (a.dashT > 0) foot = front ? [chest[0] + 16 + (far ? 3 : 0), chest[1] + 3 + (far ? 1 : 4)] : [hip[0] - 17 - (far ? 4 : 0), hip[1] + 5 + (far ? 0 : 3)];
        else if (wall) {
          // Pads pressed on the wall. In body space the wall is below the feet.
          const reach = Math.sin(this.t * 9 + (far ? 1 : 0)) * (a.vy > 40 ? 0.6 : 0.1);
          foot = front ? [chest[0] + (far ? 8 : 3) + reach, ground - 2] : [hip[0] + (far ? 5 : -2), ground - 1];
        } else if (air) {
          const up = clamp(-a.vy / 620, -1, 1);
          foot = front
            ? up > 0
              ? [chest[0] + 6 + up * 7 + (far ? 3 : 0), chest[1] + 9.5 - up * 5 + (far ? 2 : 0)]
              : [chest[0] + 6 - up * 4 + (far ? 3 : 0), chest[1] + 13 - up * 2.5]
            : up > 0
              ? [hip[0] - 5 - up * 8 - (far ? 3 : 0), hip[1] + 12 + up * 2]
              : [hip[0] - 1 + up * 2 + (far ? 6 : 0), hip[1] + 11 + up * 1.5];
        } else if (run > 0.06) {
          const ph = g + (front ? Math.PI * 0.94 : 0) + (far ? 0.72 : 0);
          const st = lerp(9, 17.5, run);
          foot = [base + (front ? 4 : -2) + Math.cos(ph) * st, ground - Math.max(0, Math.sin(ph)) * lerp(4, 9.5, run)];
        } else foot = [base, ground];
        if (cr > 0.02 && !air && run < 0.06) foot = [lerp(foot[0], front ? chest[0] + 7 + (far ? 3 : 0) : hip[0] + 7, cr), ground];
        // the claw
        if (atk >= 0 && front && !far) {
          const s = Math.sin(clamp(atk * 1.35, 0, 1) * Math.PI);
          const wind = atk < 0.16 ? atk / 0.16 : 1;
          if (a.atkDir === 0) foot = a.combo % 2 === 0 ? [chest[0] + lerp(-4, 23, s * wind), chest[1] - 13 + atk * 27] : [chest[0] + lerp(-2, 24, s * wind), chest[1] + 12 - atk * 24];
          else if (a.atkDir === 1) foot = [chest[0] + 9 - atk * 6, chest[1] - lerp(4, 25, s)];
          else foot = [chest[0] + 3 - atk * 6, chest[1] + lerp(10, 25, s)];
        }
        out.push({ root, foot, bend: front ? -1 : 1, far, front });
      }
    return out;
  }

  private leg(l: { root: P; foot: P; bend: number; front: boolean }) {
    const c = this.c;
    const [x0, y0] = l.root,
      [x1, y1] = l.foot;
    const dx = x1 - x0,
      dy = y1 - y0;
    const d = Math.hypot(dx, dy) || 1;
    const upper = l.front ? 9 : 9.8,
      lower = l.front ? 9.6 : 9.6;
    const k = Math.min(d, upper + lower - 0.2);
    const along = (upper * upper - lower * lower + k * k) / (2 * k);
    const h = Math.sqrt(Math.max(0, upper * upper - along * along));
    const ux = dx / d,
      uy = dy / d;
    const kx = x0 + ux * along - uy * h * l.bend * -1,
      ky = y0 + uy * along + ux * h * l.bend * -1;
    const fx = x0 + ux * k,
      fy = y0 + uy * k;
    // thigh, shin, paw with real taper
    this.taper(x0, y0, kx, ky, l.front ? 5 : 6.6, 3.1);
    this.taper(kx, ky, fx, fy, 3.1, 2.3);
    c.beginPath();
    c.ellipse(fx + 1.5, fy - 1, 3.5, 2.3, 0, 0, Math.PI * 2);
    c.fill();
  }
  private taper(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number) {
    const c = this.c;
    const a = Math.atan2(y1 - y0, x1 - x0);
    c.beginPath();
    c.arc(x0, y0, r0, a + Math.PI / 2, a - Math.PI / 2);
    c.arc(x1, y1, r1, a - Math.PI / 2, a + Math.PI / 2);
    c.closePath();
    c.fill();
  }

  private ribbon(p: P[], w0: number, w1: number, color: string) {
    const c = this.c;
    const L: P[] = [],
      Q: P[] = [];
    const n = p.length;
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)],
        b = p[Math.min(n - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l,
        ny = (b[0] - a[0]) / l;
      const u = i / (n - 1);
      const w = lerp(w0, w1, u) * 0.5 * Math.min(1, 0.7 + u * 0.8) * (u > 0.86 ? 1 - (u - 0.86) * 3.2 : 1);
      L.push([p[i][0] + nx * w, p[i][1] + ny * w]);
      Q.push([p[i][0] - nx * w, p[i][1] - ny * w]);
    }
    const curve = (q: P[], start: boolean) => {
      if (start) c.moveTo(q[0][0], q[0][1]);
      else c.lineTo(q[0][0], q[0][1]);
      for (let i = 1; i < q.length - 1; i++) c.quadraticCurveTo(q[i][0], q[i][1], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2);
      c.lineTo(q[q.length - 1][0], q[q.length - 1][1]);
    };
    c.fillStyle = color;
    c.beginPath();
    curve(L, true);
    curve(Q.reverse(), false);
    c.closePath();
    c.fill();
    c.beginPath();
    c.arc(p[n - 1][0], p[n - 1][1], w1 * 0.27, 0, 7);
    c.fill();
  }

  private headAt(a: Actor, chest: P, atk: number, run: number): [number, number, number] {
    const cr = this.crouch;
    const nod = run * Math.sin(this.gait * Math.PI * 4) * 0.9;
    let hx = chest[0] + 8.6 + run * 3 - cr * 1.5,
      hy = chest[1] - 13.6 + nod + run * 3.4 + cr * 5;
    let tilt = -this.lean * 0.62 + this.head * 0.5;
    if (a.dashT > 0) {
      hx += 5;
      hy += 7;
      tilt = 0.1;
    } else if (!a.ground && a.wall !== 0) {
      hx -= 1;
      tilt = 0.7;
    } else if (!a.ground) hy += clamp(a.vy / 700, -1, 1) * 1.5;
    if (atk >= 0 && a.atkDir === 1) tilt -= 0.5;
    else if (a.ground && atk < 0 && a.dashT <= 0) tilt += clamp(this.gy, -1, 0.6) * (0.34 - run * 0.26) * (1 - cr);
    return [hx, hy, tilt];
  }

  private drawHead(hx: number, hy: number, tilt: number) {
    const { c, look } = this;
    c.fillStyle = look.body;
    c.save();
    c.translate(hx, hy);
    c.rotate(tilt);
    c.scale(1.12, 1.12);
    const ear = this.earV;
    const tw = this.idle > 2 && this.t % 3.7 < 0.16 ? 0.24 : 0;
    // far ear
    c.fillStyle = look.shade;
    this.ear(2.6, -6.6, 0.16 - ear * 0.8 + tw, 0.92);
    c.fillStyle = look.body;
    // skull: wide cheeks, short muzzle
    c.beginPath();
    c.moveTo(-9.4, 0.2);
    c.bezierCurveTo(-9.8, -6.8, -4.6, -9.6, 0.6, -9.5);
    c.bezierCurveTo(6, -9.4, 9.4, -6.2, 9.8, -2);
    c.bezierCurveTo(11.2, -1.2, 11.9, 0, 11.4, 1.6);
    c.bezierCurveTo(10.8, 4.2, 7.6, 5.8, 4.6, 6.6);
    c.bezierCurveTo(-0.6, 8, -8.8, 7.4, -9.4, 0.2);
    c.fill();
    this.ear(-4.8, -6, -0.3 - ear * 0.86 + tw, 1.04);
    // inner ear
    c.save();
    c.translate(-4.8, -6);
    c.rotate(-0.3 - ear * 0.86 + tw);
    c.fillStyle = look.shade;
    c.beginPath();
    c.moveTo(-2, -1);
    c.quadraticCurveTo(-1.8, -6.6, -0.2, -8.8);
    c.quadraticCurveTo(2.6, -6, 2.8, -1.6);
    c.closePath();
    c.globalAlpha = 0.75;
    c.fill();
    c.restore();
    // cheek shade
    c.save();
    c.globalCompositeOperation = 'source-atop';
    const sh = c.createRadialGradient(-1, 11, 1, -1, 9, 11);
    sh.addColorStop(0, look.shade + 'cc');
    sh.addColorStop(1, look.shade + '00');
    c.fillStyle = sh;
    c.fillRect(-12, -3, 26, 12);
    c.restore();
    c.restore();
  }
  private drawFace(a: Actor, hx: number, hy: number, tilt: number, atk: number) {
    const { c, look } = this;
    const cr = this.crouch;
    c.save();
    c.translate(hx, hy);
    c.rotate(tilt);
    c.scale(1.12, 1.12);
    // eye
    const closed = this.blink < 0 || cr > 0.9 || a.stun > 0;
    c.fillStyle = c.strokeStyle = look.eye;
    const fierce = atk >= 0 || a.dashT > 0;
    if (closed) {
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(4.9, -1.9, 2.7, 0.25, Math.PI - 0.25);
      c.stroke();
    } else {
      const ex = fierce ? 0 : this.gx * a.face * 0.95,
        ey = fierce ? 0 : this.gy * 0.8;
      c.beginPath();
      c.ellipse(5 + ex * 0.6, -2.2 + ey * 0.5, 2.35, fierce ? 2.3 : 3.5, 0.1, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#63f0e4';
      c.beginPath();
      c.ellipse(5.1 + ex * 1.1, -1.1 + ey, 1.55, fierce ? 1 : 1.8, 0.1, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(5.9 + ex * 0.5, -3.6 + ey * 0.4, 1, 0, 7);
      c.fill();
    }
    // nose
    c.fillStyle = look.eye;
    c.globalAlpha = 0.7;
    c.beginPath();
    c.ellipse(11, 0.2, 1, 0.75, 0.3, 0, 7);
    c.fill();
    c.restore();
  }
  private ear(x: number, y: number, rot: number, k: number) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.scale(k, k);
    c.beginPath();
    c.moveTo(-5.2, 1.6);
    c.quadraticCurveTo(-4.6, -7.4, -0.4, -11.4);
    c.quadraticCurveTo(4.6, -7, 5.2, 1);
    c.closePath();
    c.fill();
    c.restore();
  }
}
