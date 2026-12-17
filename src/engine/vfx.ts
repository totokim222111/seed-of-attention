import * as PIXI from 'pixi.js';

export interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: number;
  size: number;
  additive: boolean;
  gravity: number;
  drag: number;
  streak: boolean;
}

export interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: number;
  lineW: number;
}

export interface SlashArcFx {
  x: number;
  y: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  facing: number;
  color: number;
  coreColor: number;
  life: number;
  maxLife: number;
  thickness: number;
  rainbow?: boolean;
}

export interface AfterimageFx {
  x: number;
  y: number;
  facing: number;
  scaleX: number;
  scaleY: number;
  color: number;
  life: number;
  maxLife: number;
  radius: number;
}

export interface FloatingTextFx {
  text: PIXI.Text;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface ScarfNode {
  x: number;
  y: number;
}

export interface MagneticOrbFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  color: number;
  size: number;
}

export interface ImpactFlareFx {
  x: number;
  y: number;
  angle: number;
  len: number;
  color: number;
  life: number;
  maxLife: number;
  cross: boolean;
}

export interface ShardFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  color: number;
  life: number;
  maxLife: number;
}

export class VfxSystem {
  public particles: FxParticle[] = [];
  public rings: ShockRing[] = [];
  public slashes: SlashArcFx[] = [];
  public afterimages: AfterimageFx[] = [];
  public floatingTexts: FloatingTextFx[] = [];
  public scarf: ScarfNode[] = [];
  public orbs: MagneticOrbFx[] = [];
  public flares: ImpactFlareFx[] = [];
  public shards: ShardFx[] = [];
  public screenFlashAlpha = 0;
  public screenFlashColor = 0xffffff;

  private fxLayer: PIXI.Container;
  private textLayer: PIXI.Container;
  private gfx: PIXI.Graphics;
  private glowPool: PIXI.Sprite[] = [];
  private glowCursor = 0;
  private glowTex: PIXI.Texture;

  constructor(fxLayer: PIXI.Container, textLayer: PIXI.Container) {
    this.fxLayer = fxLayer;
    this.textLayer = textLayer;
    this.gfx = new PIXI.Graphics();
    this.fxLayer.addChild(this.gfx);
    this.glowTex = this.createGlowTexture();
    for (let i = 0; i < 16; i++) {
      this.scarf.push({ x: 0, y: 0 });
    }
  }

  private createGlowTexture(): PIXI.Texture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.28, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    return PIXI.Texture.from(c);
  }

  public getGlowTexture(): PIXI.Texture {
    return this.glowTex;
  }

  public resetScarf(x: number, y: number): void {
    for (const n of this.scarf) {
      n.x = x;
      n.y = y;
    }
  }

  public clearRoomFx(): void {
    this.particles.length = 0;
    this.rings.length = 0;
    this.slashes.length = 0;
    this.afterimages.length = 0;
    this.orbs.length = 0;
    this.flares.length = 0;
    this.shards.length = 0;
    this.screenFlashAlpha = 0;
    for (const f of this.floatingTexts) {
      this.textLayer.removeChild(f.text);
      f.text.destroy();
    }
    this.floatingTexts.length = 0;
  }

  public pushGlow(x: number, y: number, radius: number, color: number, alpha: number): void {
    let sp: PIXI.Sprite;
    if (this.glowCursor < this.glowPool.length) {
      sp = this.glowPool[this.glowCursor];
    } else {
      sp = new PIXI.Sprite(this.glowTex);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      this.fxLayer.addChild(sp);
      this.glowPool.push(sp);
    }
    this.glowCursor++;
    sp.visible = true;
    sp.position.set(x, y);
    const scale = radius / 32;
    sp.scale.set(scale);
    sp.tint = color;
    sp.alpha = Math.max(0, Math.min(1, alpha));
  }

  public spawnBurst(
    x: number,
    y: number,
    count: number,
    color: number,
    speedMin = 60,
    speedMax = 280,
    size = 4,
    life = 0.42,
    gravity = 180,
    streak = true
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: life * (0.65 + Math.random() * 0.55),
        maxLife: life,
        color,
        size: size * (0.6 + Math.random() * 0.7),
        additive: true,
        gravity,
        drag: 0.94,
        streak,
      });
    }
  }

  public spawnDirectionalSparks(
    x: number,
    y: number,
    dirAngle: number,
    spread: number,
    count: number,
    color: number,
    speed = 420
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = dirAngle + (Math.random() * 2 - 1) * spread;
      const spd = speed * (0.45 + Math.random() * 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.24 + Math.random() * 0.22,
        maxLife: 0.42,
        color,
        size: 3 + Math.random() * 3.5,
        additive: true,
        gravity: 220,
        drag: 0.91,
        streak: true,
      });
    }
  }

  public spawnRing(x: number, y: number, maxR: number, color: number, life = 0.3, lineW = 4): void {
    this.rings.push({ x, y, r: 8, maxR, life, maxLife: life, color, lineW });
  }

  public spawnSlash(fx: SlashArcFx): void {
    this.slashes.push(fx);
  }

  public spawnAfterimage(x: number, y: number, facing: number, color: number, radius = 22, life = 0.22): void {
    this.afterimages.push({
      x,
      y,
      facing,
      scaleX: 1,
      scaleY: 1,
      color,
      life,
      maxLife: life,
      radius,
    });
  }

  public spawnDamageNumber(x: number, y: number, label: string, color: string, crit = false): void {
    const text = new PIXI.Text({
      text: label,
      style: {
        fontFamily: 'Pretendard, system-ui, sans-serif',
        fontSize: crit ? 23 : 17,
        fontWeight: '800',
        fill: color,
        stroke: { color: '#050914', width: 4 },
      },
    });
    text.anchor.set(0.5);
    const spawnX = x + (Math.random() - 0.5) * 14;
    let spawnY = y - 14;
    // Prevent combat callouts & damage numbers from stacking on top of each other!
    for (let pass = 0; pass < 4; pass++) {
      const collides = this.floatingTexts.some((f) => Math.abs(f.x - spawnX) < 130 && Math.abs(f.y - spawnY) < 28);
      if (!collides) break;
      spawnY -= 28;
    }
    text.position.set(spawnX, spawnY);
    this.textLayer.addChild(text);
    this.floatingTexts.push({
      text,
      x: text.x,
      y: text.y,
      vy: crit ? -92 : -66,
      life: crit ? 0.82 : 0.64,
      maxLife: crit ? 0.82 : 0.64,
    });
  }

  public updateScarf(anchorX: number, anchorY: number, facing: number, elapsed: number, dt: number): void {
    if (this.scarf.length === 0) return;
    this.scarf[0].x = anchorX;
    this.scarf[0].y = anchorY;
    const segLen = 5.4;
    for (let i = 1; i < this.scarf.length; i++) {
      const prev = this.scarf[i - 1];
      const cur = this.scarf[i];
      // Gentle Ori-like trailing breeze
      cur.x -= facing * 52 * dt;
      cur.y += (Math.sin(elapsed * 7.5 - i * 0.48) * 32 - 8) * dt;
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const d = Math.hypot(dx, dy) || 0.001;
      if (d > segLen) {
        cur.x = prev.x + (dx / d) * segLen;
        cur.y = prev.y + (dy / d) * segLen;
      }
    }
  }

  public spawnMagneticOrbs(x: number, y: number, count: number, color = 0x9cf8ee): void {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
      const spd = 130 + Math.random() * 190;
      this.orbs.push({
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 90,
        vy: Math.sin(ang) * spd - 45,
        age: 0,
        maxAge: 2.2,
        color: i % 3 === 0 ? 0xffe494 : color,
        size: 3.4 + Math.random() * 2.2,
      });
    }
  }

  public spawnImpactFlare(x: number, y: number, color = 0xffe88c, len = 95, angle = 0, cross = true): void {
    this.flares.push({ x, y, angle, len, color, life: 0.2, maxLife: 0.2, cross });
  }

  /** v13 Visceral Hit-Crunch Combo: dark contrast snap + white razor flare + conical sparks! */
  public spawnHitCrunch(x: number, y: number, dirAngle: number, color: number, heavy = false): void {
    this.rings.push({ x, y, r: 6, maxR: heavy ? 84 : 48, life: heavy ? 0.24 : 0.16, maxLife: heavy ? 0.24 : 0.16, color: 0x050a14, lineW: heavy ? 7 : 5 });
    this.rings.push({ x, y, r: 10, maxR: heavy ? 112 : 64, life: heavy ? 0.28 : 0.18, maxLife: heavy ? 0.28 : 0.18, color: heavy ? 0xffffff : color, lineW: heavy ? 4.5 : 3 });
    this.flares.push({ x, y, angle: dirAngle + (Math.random() - 0.5) * 0.45, len: heavy ? 128 : 74, color: heavy ? 0xffe88c : color, life: heavy ? 0.22 : 0.14, maxLife: heavy ? 0.22 : 0.14, cross: heavy });
    this.spawnDirectionalSparks(x, y, dirAngle, heavy ? 0.85 : 0.58, heavy ? 18 : 10, heavy ? 0xffe88c : color, heavy ? 490 : 380);
  }

  public spawnShards(x: number, y: number, count: number, color = 0x9cf4ee): void {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.1 - Math.random() * Math.PI * 0.8;
      const spd = 160 + Math.random() * 280;
      this.shards.push({
        x: x + (Math.random() - 0.5) * 16,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 110,
        vy: Math.sin(ang) * spd - 60,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        size: 4 + Math.random() * 4.5,
        color,
        life: 0.48 + Math.random() * 0.28,
        maxLife: 0.72,
      });
    }
  }

  public triggerFlash(color = 0xffffff, alpha = 0.22): void {
    this.screenFlashColor = color;
    this.screenFlashAlpha = Math.max(this.screenFlashAlpha, alpha);
  }

  public updateAndRender(
    dt: number,
    elapsed: number,
    scarfColor: number,
    scarfCoreColor: number,
    drawScarf: boolean,
    targetX = 0,
    targetY = 0,
    onOrbAbsorb?: () => void
  ): void {
    if (this.screenFlashAlpha > 0) {
      this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 2.6);
    }
    // Reset glow sprite pool
    for (let i = 0; i < this.glowCursor; i++) {
      this.glowPool[i].visible = false;
    }
    this.glowCursor = 0;
    this.gfx.clear();

    // 1. Afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.afterimages.splice(i, 1);
        continue;
      }
      const t = a.life / a.maxLife;
      this.gfx.circle(a.x, a.y, a.radius * (0.7 + 0.3 * t)).fill({ color: a.color, alpha: t * 0.35 });
      this.pushGlow(a.x, a.y, a.radius * 2.1, a.color, t * 0.32);
    }

    // 2. Flowing luminous 16-segment Ori scarf
    if (drawScarf && this.scarf.length > 2) {
      for (let i = 1; i < this.scarf.length; i++) {
        const p0 = this.scarf[i - 1];
        const p1 = this.scarf[i];
        const frac = 1 - i / this.scarf.length;
        const w = 1.5 + frac * 7.5;
        this.gfx
          .moveTo(p0.x, p0.y)
          .lineTo(p1.x, p1.y)
          .stroke({ width: w, color: scarfColor, alpha: 0.45 * frac + 0.15, cap: 'round' });
        this.gfx
          .moveTo(p0.x, p0.y)
          .lineTo(p1.x, p1.y)
          .stroke({ width: w * 0.42, color: scarfCoreColor, alpha: 0.72 * frac, cap: 'round' });
      }
    }

    // 3. Tapered Sword / Blade / Arcane Slash Arcs
    const rainbowPalette = [0xff5ea8, 0xffd15c, 0x4ef2a1, 0x4cc9ff, 0xa87cff];
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.slashes.splice(i, 1);
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      const alpha = Math.pow(1 - p, 1.35);
      const col = s.rainbow ? rainbowPalette[Math.floor((elapsed * 22 + i) % rainbowPalette.length)] : s.color;
      const steps = 14;
      const sweep = s.endAngle - s.startAngle;
      // 3. High-Contrast Razor-Sharp Tapered Blade Arcs (dark contrast rim -> vibrant body -> blazing white core!)
      for (let k = 0; k < steps; k++) {
        const f0 = k / steps;
        const f1 = (k + 1) / steps;
        const a0 = s.startAngle + sweep * f0;
        const a1 = s.startAngle + sweep * f1;
        const r = s.radius * (0.92 + p * 0.16);
        const taper = Math.pow(Math.sin(f0 * Math.PI), 0.78);
        const w = Math.max(2.0, s.thickness * 1.28 * taper * (1 - p * 0.32));
        const x0 = s.x + Math.cos(a0) * r * s.facing;
        const y0 = s.y + Math.sin(a0) * r;
        const x1 = s.x + Math.cos(a1) * r * s.facing;
        const y1 = s.y + Math.sin(a1) * r;
        const segCol = s.rainbow ? rainbowPalette[(k + Math.floor(elapsed * 25)) % rainbowPalette.length] : col;
        // High-contrast ink backing makes every slash slice cleanly off painterly backdrops!
        this.gfx.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: w * 1.85, color: 0x040b16, alpha: alpha * 0.36, cap: 'round' });
        this.gfx.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: w * 1.38, color: segCol, alpha: alpha * 0.68, cap: 'round' });
        this.gfx.moveTo(x0, y0).lineTo(x1, y1).stroke({ width: w * 0.56, color: s.coreColor, alpha: alpha * 0.98, cap: 'round' });
      }
      const midA = s.startAngle + sweep * 0.55;
      this.pushGlow(s.x + Math.cos(midA) * s.radius * s.facing, s.y + Math.sin(midA) * s.radius, s.radius * 0.9, col, alpha * 0.42);
    }

    // 4. Shockwave Rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.life -= dt;
      if (ring.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const p = 1 - ring.life / ring.maxLife;
      const ease = 1 - Math.pow(1 - p, 3);
      ring.r = 8 + (ring.maxR - 8) * ease;
      const alpha = (1 - p) * 0.85;
      this.gfx.circle(ring.x, ring.y, ring.r).stroke({ width: Math.max(1, ring.lineW * (1 - p * 0.65)), color: ring.color, alpha });
      this.pushGlow(ring.x, ring.y, ring.r * 0.9, ring.color, alpha * 0.28);
    }

    // 5. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      const prevX = pt.x;
      const prevY = pt.y;
      pt.vy += pt.gravity * dt;
      const dragPow = Math.pow(pt.drag, dt * 60);
      pt.vx *= dragPow;
      pt.vy *= dragPow;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      const alpha = Math.min(1, (pt.life / pt.maxLife) * 1.25);
      if (pt.streak) {
        const tailX = prevX - pt.vx * 0.025;
        const tailY = prevY - pt.vy * 0.025;
        this.gfx.moveTo(tailX, tailY).lineTo(pt.x, pt.y).stroke({ width: pt.size, color: pt.color, alpha: alpha * 0.85, cap: 'round' });
        this.gfx.circle(pt.x, pt.y, pt.size * 0.48).fill({ color: 0xffffff, alpha: alpha * 0.9 });
      } else {
        this.gfx.circle(pt.x, pt.y, pt.size).fill({ color: pt.color, alpha: alpha * 0.82 });
      }
    }

    // 5b. Homing Magnetic Memory Orbs (pop out on enemy defeat, curve gracefully into player!)
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const ob = this.orbs[i];
      ob.age += dt;
      if (ob.age >= ob.maxAge) {
        this.orbs.splice(i, 1);
        continue;
      }
      if (ob.age < 0.24) {
        ob.vy += 420 * dt;
        ob.vx *= Math.pow(0.92, dt * 60);
      } else {
        const dx = targetX - ob.x;
        const dy = targetY - ob.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 26) {
          this.spawnRing(targetX, targetY, 26, ob.color, 0.16, 1.8);
          this.orbs.splice(i, 1);
          if (onOrbAbsorb) onOrbAbsorb();
          continue;
        }
        const pull = Math.min(1850, 720 + (ob.age - 0.24) * 1400);
        ob.vx += (dx / d) * pull * dt;
        ob.vy += (dy / d) * pull * dt;
        const spd = Math.hypot(ob.vx, ob.vy);
        if (spd > 760) {
          ob.vx = (ob.vx / spd) * 760;
          ob.vy = (ob.vy / spd) * 760;
        }
      }
      const prevX = ob.x;
      const prevY = ob.y;
      ob.x += ob.vx * dt;
      ob.y += ob.vy * dt;
      this.gfx.moveTo(prevX, prevY).lineTo(ob.x, ob.y).stroke({ width: ob.size * 1.15, color: ob.color, alpha: 0.72, cap: 'round' });
      this.gfx.circle(ob.x, ob.y, ob.size).fill({ color: ob.color, alpha: 0.92 });
      this.gfx.circle(ob.x, ob.y, ob.size * 0.48).fill({ color: 0xffffff, alpha: 1 });
      this.pushGlow(ob.x, ob.y, ob.size * 5.2, ob.color, 0.45);
    }

    // 5c. Crisp Directional Impact Flares (Parry / Critical / Stagger Break Starbursts!)
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const fl = this.flares[i];
      fl.life -= dt;
      if (fl.life <= 0) {
        this.flares.splice(i, 1);
        continue;
      }
      const p = 1 - fl.life / fl.maxLife;
      const a = Math.pow(1 - p, 1.4);
      const curLen = fl.len * (0.45 + p * 0.75);
      const thick = Math.max(1.2, (1 - p) * 6.5);
      const angles = fl.cross ? [fl.angle, fl.angle + Math.PI * 0.5, fl.angle + Math.PI * 0.25, fl.angle - Math.PI * 0.25] : [fl.angle];
      for (let k = 0; k < angles.length; k++) {
        const ang = angles[k];
        const l = k < 2 ? curLen : curLen * 0.56;
        const dx = Math.cos(ang) * l;
        const dy = Math.sin(ang) * l;
        this.gfx.moveTo(fl.x - dx, fl.y - dy).lineTo(fl.x + dx, fl.y + dy).stroke({ width: thick * 1.9, color: fl.color, alpha: a * 0.52, cap: 'round' });
        this.gfx.moveTo(fl.x - dx * 0.85, fl.y - dy * 0.85).lineTo(fl.x + dx * 0.85, fl.y + dy * 0.85).stroke({ width: thick * 0.65, color: 0xffffff, alpha: a * 0.96, cap: 'round' });
      }
      this.pushGlow(fl.x, fl.y, curLen * 0.95, fl.color, a * 0.58);
    }

    // 5d. Tumbling Physical Shell / Crystal Shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        this.shards.splice(i, 1);
        continue;
      }
      sh.vy += 680 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.vrot * dt;
      const a = Math.min(1, (sh.life / sh.maxLife) * 1.6);
      const c = Math.cos(sh.rot);
      const s = Math.sin(sh.rot);
      const r = sh.size;
      this.gfx
        .poly([
          sh.x + c * r, sh.y + s * r,
          sh.x - s * r * 0.65, sh.y + c * r * 0.65,
          sh.x - c * r * 0.9, sh.y - s * r * 0.9,
          sh.x + s * r * 0.5, sh.y - c * r * 0.5,
        ])
        .fill({ color: sh.color, alpha: a * 0.9 })
        .stroke({ width: 1, color: 0xffffff, alpha: a * 0.7 });
    }

    // 6. Floating Damage & Event Numbers
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.textLayer.removeChild(f.text);
        f.text.destroy();
        this.floatingTexts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= Math.pow(0.92, dt * 60);
      f.text.y = f.y;
      f.text.alpha = Math.min(1, (f.life / f.maxLife) * 1.8);
    }
  }
}
