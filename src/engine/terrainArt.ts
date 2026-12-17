/**
 * Organic Painterly Terrain & Living Environment Renderer ("terrainArt.ts")
 *
 * Eliminates all flat rectangular bars, neon borders, and uniform triangle spikes.
 * Extends test_evoland era10's offscreen painted `forestLedge()` architecture across
 * all 7 Memory Whale biomes:
 *  - Biome 1: Whale-back wet moss, submerged dark slate scales, drooping willow roots
 *  - Biome 2: Flooded root-cavern rock, turquoise water-line glow, barnacle ridges
 *  - Biome 3: Living canopy boughs, prism dew leaves, hanging luminous moss
 *  - Biome 4: Obsidian volcanic glass-heart ribs, molten amber veins
 *  - Biome 5: Refracted mirror-coast basalt, silver salt-crystal edges
 *  - Biome 6: Weathered platinum celestial masonry, golden fracture lines
 *  - Biome 7: Primordial memory-whale spine & starry water reflection
 */
import * as PIXI from 'pixi.js';

export type BiomeTheme = 1 | 2 | 3 | 4 | 5 | 6 | 7;

interface BiomeTerrainPalette {
  soilTop: string;
  soilMid: string;
  soilDeep: string;
  rootColors: string[];
  rootRim: string;
  grassColors: string[];
  dewColor: string;
  wetEdge: string;
}

const BIOME_PALETTES: Record<BiomeTheme, BiomeTerrainPalette> = {
  1: {
    soilTop: '#1d494b',
    soilMid: '#0d2631',
    soilDeep: '#05131c',
    rootColors: ['#0d242c', '#071721', '#14333a', '#183d41'],
    rootRim: 'rgba(104, 214, 198, 0.36)',
    grassColors: ['#214d43', '#2e6b5b', '#4d8a6f', '#184448', '#6fb087'],
    dewColor: '#b7f7e8',
    wetEdge: 'rgba(150, 240, 224, 0.48)',
  },
  2: {
    soilTop: '#15474e',
    soilMid: '#09252e',
    soilDeep: '#04121a',
    rootColors: ['#0b2630', '#061a24', '#103540', '#16454e'],
    rootRim: 'rgba(66, 232, 198, 0.42)',
    grassColors: ['#1b5759', '#2b7b72', '#4aa892', '#124249', '#7ef2d4'],
    dewColor: '#7cf7dc',
    wetEdge: 'rgba(108, 246, 218, 0.52)',
  },
  3: {
    soilTop: '#2c583c',
    soilMid: '#163125',
    soilDeep: '#0a1b16',
    rootColors: ['#1a3526', '#10241b', '#23422c', '#2c4f31'],
    rootRim: 'rgba(164, 236, 132, 0.38)',
    grassColors: ['#2d633d', '#44874d', '#7eb565', '#21543d', '#c9ec8c'],
    dewColor: '#fff0a3',
    wetEdge: 'rgba(195, 248, 152, 0.48)',
  },
  4: {
    soilTop: '#4c2620',
    soilMid: '#291214',
    soilDeep: '#130709',
    rootColors: ['#2c1315', '#1b0b0d', '#3e1a18', '#52221c'],
    rootRim: 'rgba(255, 148, 78, 0.44)',
    grassColors: ['#5c281c', '#853922', '#bd562b', '#421a19', '#ff9b54'],
    dewColor: '#ffd480',
    wetEdge: 'rgba(255, 168, 96, 0.5)',
  },
  5: {
    soilTop: '#2b2248',
    soilMid: '#17112c',
    soilDeep: '#0b0818',
    rootColors: ['#1e1638', '#110c24', '#2c204e', '#382a61'],
    rootRim: 'rgba(210, 156, 255, 0.42)',
    grassColors: ['#3b2c63', '#563e8a', '#7c5db5', '#2c2252', '#c8a6ff'],
    dewColor: '#e8d4ff',
    wetEdge: 'rgba(218, 178, 255, 0.5)',
  },
  6: {
    soilTop: '#2b3d5c',
    soilMid: '#162238',
    soilDeep: '#0a1120',
    rootColors: ['#1c2b44', '#111b2e', '#263857', '#32486b'],
    rootRim: 'rgba(168, 212, 255, 0.42)',
    grassColors: ['#344e73', '#496a96', '#7294bf', '#283d5e', '#d6eaff'],
    dewColor: '#ffe79e',
    wetEdge: 'rgba(198, 228, 255, 0.52)',
  },
  7: {
    soilTop: '#2a2e4a',
    soilMid: '#14172b',
    soilDeep: '#080a16',
    rootColors: ['#1b1e38', '#101224', '#262a4a', '#353a61'],
    rootRim: 'rgba(255, 240, 184, 0.42)',
    grassColors: ['#3b4166', '#565e8a', '#8c94bf', '#2b3052', '#fff0b8'],
    dewColor: '#ffffff',
    wetEdge: 'rgba(255, 246, 214, 0.56)',
  },
};

const ledgeCache = new Map<string, PIXI.Texture>();

export function clearTerrainCache(): void {
  for (const tex of ledgeCache.values()) {
    tex.destroy(true);
  }
  ledgeCache.clear();
}

/**
 * Generate a cached, painterly 2x organic ledge texture aligned cleanly to collision top (y = 0)
 * and exact collision width (x = 0..width), with organic soil underside, roots, moss, and wet sheen.
 */
export function buildOrganicLedgeTexture(
  width: number,
  height: number,
  biome: BiomeTheme,
  salt: number,
  isOneWay = false,
  slopeLeftY = 0,
  slopeRightY = 0
): PIXI.Texture {
  const key = `${biome}_${Math.round(width)}_${Math.round(height)}_${salt}_${isOneWay ? 1 : 0}_${Math.round(slopeLeftY)}_${Math.round(slopeRightY)}`;
  const existing = ledgeCache.get(key);
  if (existing) return existing;

  const padX = 24;
  const padTop = 36;
  const extraBot = isOneWay ? 76 : 64;
  const minSlope = Math.min(slopeLeftY, slopeRightY);
  const maxSlope = Math.max(slopeLeftY, slopeRightY);
  const slopeSpan = maxSlope - minSlope;

  const cw = Math.max(64, Math.ceil(width + padX * 2));
  const ch = Math.max(64, Math.ceil(height + padTop + extraBot + slopeSpan));
  const scale = cw > 1400 ? 1 : 1.5;

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(cw * scale);
  canvas.height = Math.ceil(ch * scale);
  const g = canvas.getContext('2d')!;
  g.scale(scale, scale);
  g.translate(padX, padTop - minSlope);

  let seed = (Math.floor(salt * 31 + width * 7 + biome * 997) >>> 0) || 1337;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const pal = BIOME_PALETTES[biome];
  const topYAt = (x: number) => {
    const t = Math.max(0, Math.min(1, x / Math.max(1, width)));
    return slopeLeftY + (slopeRightY - slopeLeftY) * t;
  };

  // 1. Sculpted painterly mossy rock cliff profile (organic terraced overhang & beveled flanks, ZERO boxy slabs!)
  const body = new Path2D();
  body.moveTo(0, topYAt(0) + 2);
  const topSegs = Math.max(8, Math.min(48, Math.floor(width / 26)));
  for (let i = 1; i <= topSegs; i++) {
    const x = (width * i) / topSegs;
    const ripple = Math.sin(x * 0.08 + salt) * 1.4;
    body.lineTo(x, topYAt(x) + 2 + ripple);
  }
  // Organic craggy right flank curving softly inward
  const effH = isOneWay ? Math.min(height, 44) : Math.min(height, 170);
  const flankPull = isOneWay ? Math.min(26, width * 0.14) : Math.min(42, effH * 0.28);
  body.bezierCurveTo(
    width + 6, topYAt(width) + effH * 0.22,
    width - flankPull * 0.4, topYAt(width) + effH * 0.62,
    width - flankPull, topYAt(width) + effH * 0.88
  );
  const botSegs = Math.max(10, Math.min(40, Math.floor(width / 28)));
  for (let i = 1; i < botSegs; i++) {
    const k = i / botSegs;
    const x = (width - flankPull) * (1 - k) + flankPull * k;
    const arch = isOneWay ? 0.45 + 0.55 * Math.sin(k * Math.PI) : 0.72 + 0.28 * Math.sin(k * Math.PI);
    const crag = Math.sin(k * Math.PI * 5 + salt) * 9 + (rand() - 0.5) * 12;
    body.lineTo(x, topYAt(x) + effH * arch + crag);
  }
  // Organic craggy left flank curving back up to mossy lip
  body.bezierCurveTo(
    flankPull * 0.4, topYAt(0) + effH * 0.62,
    -6, topYAt(0) + effH * 0.22,
    0, topYAt(0) + 2
  );
  body.closePath();

  const grad = g.createLinearGradient(0, minSlope, 0, maxSlope + effH + 14);
  grad.addColorStop(0, pal.soilTop);
  grad.addColorStop(0.28, pal.soilMid);
  grad.addColorStop(0.74, pal.soilDeep);
  grad.addColorStop(1, 'rgba(3, 10, 18, 0.04)');
  g.fillStyle = grad;
  g.fill(body);

  // 2. Painterly stone facets, recessed cracks, and warm/cool rim bounce light inside the rock
  g.save();
  g.clip(body);
  const facetCount = Math.min(34, Math.max(6, Math.floor(width / 34)));
  for (let i = 0; i < facetCount; i++) {
    const sx = rand() * width;
    const sy = topYAt(sx) + 10 + rand() * (effH * 0.65);
    const rw = 18 + rand() * 44;
    const rh = 6 + rand() * 14;
    g.beginPath();
    g.moveTo(sx - rw, sy);
    g.quadraticCurveTo(sx, sy - rh, sx + rw, sy + (rand() - 0.5) * 6);
    g.quadraticCurveTo(sx, sy + rh * 0.8, sx - rw, sy);
    g.fillStyle = i % 3 === 0 ? 'rgba(210,250,245,0.065)' : i % 3 === 1 ? 'rgba(0,0,0,0.28)' : 'rgba(18,54,68,0.22)';
    g.fill();
  }
  // Soft deep underside rim glow (matches cavern underwater backlight!)
  const underGrad = g.createLinearGradient(0, minSlope + effH * 0.5, 0, maxSlope + effH + 12);
  underGrad.addColorStop(0, 'rgba(0,0,0,0)');
  underGrad.addColorStop(1, pal.rootRim);
  g.fillStyle = underGrad;
  g.fillRect(-10, minSlope + effH * 0.5, width + 20, effH * 0.6);
  g.restore();

  // 3. Soft organic curved trailing vines & moss clusters (NO stiff straight vertical wires!)
  const vineCount = Math.min(18, Math.max(3, Math.floor(width / 52)));
  for (let i = 0; i < vineCount; i++) {
    const x = 16 + rand() * Math.max(8, width - 32);
    const ty = topYAt(x) + 12;
    const k = x / Math.max(1, width);
    const depth = effH * (0.45 + Math.sin(k * Math.PI) * 0.45) + 8 + rand() * (isOneWay ? 28 : 18);
    const sway1 = (rand() - 0.5) * 26;
    const sway2 = -sway1 * 0.65;
    g.beginPath();
    g.moveTo(x, ty);
    g.bezierCurveTo(x + sway1, ty + depth * 0.35, x + sway2, ty + depth * 0.72, x + sway1 * 0.4, ty + depth);
    g.lineWidth = 2.0 + rand() * 2.2;
    g.lineCap = 'round';
    g.strokeStyle = pal.rootColors[i % pal.rootColors.length];
    g.globalAlpha = 0.78;
    g.stroke();

    // Small organic leaf buds along the vine
    g.fillStyle = pal.grassColors[i % pal.grassColors.length];
    g.globalAlpha = 0.68;
    for (let l = 1; l <= 2; l++) {
      const lx = x + sway1 * (l * 0.32);
      const ly = ty + depth * (l * 0.36);
      g.beginPath();
      g.ellipse(lx, ly, 4.2, 2.1, (l % 2 === 0 ? 0.5 : -0.5), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  // 4. Continuous painterly undulating moss turf hugging the top rock lip (ZERO bead-like separate ellipses!)
  const mossPath = new Path2D();
  mossPath.moveTo(-2, topYAt(0) + 1);
  const mossSegs = Math.max(10, Math.floor(width / 16));
  for (let i = 1; i <= mossSegs; i++) {
    const x = (width * i) / mossSegs;
    mossPath.lineTo(x, topYAt(x) - 1 + Math.sin(x * 0.14 + salt) * 1.6);
  }
  for (let i = mossSegs; i >= 0; i--) {
    const x = (width * i) / mossSegs;
    const droop = 7 + Math.abs(Math.sin(x * 0.09 + salt * 1.7)) * 9 + (rand() * 3);
    mossPath.lineTo(x, topYAt(x) + droop);
  }
  mossPath.closePath();

  const mossGrad = g.createLinearGradient(0, minSlope - 2, 0, maxSlope + 18);
  mossGrad.addColorStop(0, pal.grassColors[2]);
  mossGrad.addColorStop(0.5, pal.grassColors[1]);
  mossGrad.addColorStop(1, pal.grassColors[0]);
  g.fillStyle = mossGrad;
  g.fill(mossPath);

  // Soft natural underside crevice shadow beneath the overhanging moss turf
  g.beginPath();
  g.moveTo(2, topYAt(2) + 10);
  for (let i = 1; i <= mossSegs; i++) {
    const x = (width * i) / mossSegs;
    const droop = 9 + Math.abs(Math.sin(x * 0.09 + salt * 1.7)) * 9;
    g.lineTo(x, topYAt(x) + droop);
  }
  g.strokeStyle = 'rgba(2, 9, 15, 0.58)';
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.stroke();

  // 5. Delicate small grass tufts & occasional tiny bioluminescent mushroom caps
  const tuftCount = Math.min(88, Math.max(8, Math.floor(width / 13)));
  for (let i = 0; i < tuftCount; i++) {
    const x = 6 + rand() * Math.max(4, width - 12);
    const ty = topYAt(x);
    const h = 4 + rand() * 8;
    const lean = (rand() - 0.5) * 9;
    g.beginPath();
    g.moveTo(x - 1.4, ty + 2);
    g.quadraticCurveTo(x + lean * 0.5, ty - h * 0.6, x + lean, ty - h);
    g.quadraticCurveTo(x + 1.8, ty - h * 0.4, x + 1.4, ty + 2);
    g.fillStyle = pal.grassColors[i % pal.grassColors.length];
    g.fill();

    if (i % 15 === 0) {
      g.fillStyle = pal.dewColor;
      g.globalAlpha = 0.78;
      g.beginPath();
      g.arc(x, ty - 3, 2.8, Math.PI, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
  }

  // 6. Clean sunlit wet walkable top rim (unmistakable honest collision edge!)
  g.beginPath();
  g.moveTo(4, topYAt(4));
  for (let i = 1; i <= topSegs; i++) {
    const x = Math.min(width - 4, (width * i) / topSegs);
    g.lineTo(x, topYAt(x));
  }
  g.strokeStyle = pal.wetEdge;
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.stroke();

  const tex = PIXI.Texture.from(canvas);
  ledgeCache.set(key, tex);
  return tex;
}

export interface ReactiveReed {
  x: number;
  y: number;
  h: number;
  baseLean: number;
  bend: number;
  bendVel: number;
  color: number;
}

export function createRoomReeds(x0: number, x1: number, y: number, count: number, color = 0x4ea892): ReactiveReed[] {
  const out: ReactiveReed[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    out.push({
      x: x0 + t * (x1 - x0) + (Math.sin(i * 19.3) * 8),
      y,
      h: 24 + ((i * 17) % 24),
      baseLean: (Math.sin(i * 7.1) - 0.15) * 0.24,
      bend: 0,
      bendVel: 0,
      color,
    });
  }
  return out;
}

export function updateAndDrawReeds(
  g: PIXI.Graphics,
  reeds: ReactiveReed[],
  px: number,
  py: number,
  pvx: number,
  elapsed: number,
  dt: number
): void {
  for (const r of reeds) {
    const dx = px - r.x;
    const dy = py - r.y;
    // Only reeds near the player lean organically when brushed!
    if (Math.abs(dx) < 38 && Math.abs(dy) < 42) {
      const push = (pvx !== 0 ? Math.sign(pvx) : -Math.sign(dx || 1)) * (1 - Math.abs(dx) / 38) * 1.15;
      r.bendVel += (push - r.bend) * 28 * dt;
    }
    const wind = Math.sin(elapsed * 2.1 + r.x * 0.03) * 0.08;
    const target = r.baseLean + wind;
    // Spring-damper recovery
    r.bendVel += (target - r.bend) * 32 * dt;
    r.bendVel *= Math.pow(0.84, dt * 60);
    r.bend += r.bendVel * dt;

    const tipX = r.x + Math.sin(r.bend) * r.h;
    const tipY = r.y - Math.cos(r.bend) * r.h;
    const ctrlX = r.x + Math.sin(r.bend * 0.45) * r.h * 0.55;
    const ctrlY = r.y - r.h * 0.55;
    g.moveTo(r.x, r.y)
      .quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
      .stroke({ width: 2.2, color: r.color, alpha: 0.78, cap: 'round' });
    g.circle(tipX, tipY, 1.4).fill({ color: 0xdffef5, alpha: 0.5 });
  }
}

export interface WaterRipple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: number;
  thickness: number;
}

/**
 * Draw shallow reflective water surface, Memory Whale landmarks (sleeping eye, white scar, dark fin),
 * subtle water ripples, and mirror reflection of the player & echo spirit beneath the waterline!
 */
export function drawWaterAndWhaleLandmarks(
  g: PIXI.Graphics,
  waterY: number | null,
  roomW: number,
  roomH: number,
  elapsed: number,
  ripples: WaterRipple[],
  whaleEye?: { x: number; y: number; openness: number },
  whiteScar?: { x: number; y: number; w: number; h: number; opened: boolean },
  darkFin?: { x: number; y: number; w: number; h: number },
  playerRef?: { x: number; y: number; radius: number; color: number; hasLimbs: boolean },
  echoRef?: { x: number; y: number; visible: boolean; color: number; hasLimbs: boolean; alpha: number }
): void {
  // 1. Upper-right White Scar landmark (thin silver-white fissure spilling diagonal light onto wet scales)
  if (whiteScar) {
    const sx = whiteScar.x;
    const sy = whiteScar.y;
    const openGlow = whiteScar.opened ? 1.45 : 0.85 + 0.15 * Math.sin(elapsed * 2.4);
    // Soft diagonal shaft grazing down-left
    g.poly([
      sx - 10,
      sy,
      sx + whiteScar.w + 10,
      sy,
      sx - 190,
      sy + 440,
      sx - 270,
      sy + 440,
    ]).fill({ color: 0xe6f8ff, alpha: whiteScar.opened ? 0.14 : 0.085 });
    // Slender silver fissure itself
    g.poly([
      sx,
      sy,
      sx + whiteScar.w * 0.45,
      sy + whiteScar.h * 0.48,
      sx + whiteScar.w,
      sy + whiteScar.h,
      sx + whiteScar.w * 0.52,
      sy + whiteScar.h * 0.62,
    ]).fill({ color: 0xffffff, alpha: Math.min(1, 0.88 * openGlow) });
  }

  // 2. Dark Whale Dorsal Fin & 3. Colossal Memory Whale Eye are now rendered as
  //    hand-painted Nano Banana 3 environment sprites inside rendererV2.ts (ZERO crude 2D vector triangles/cartoons!).
  void darkFin;
  void whaleEye;

  // 4. Shallow Mirror Water Plane & Reflections
  if (waterY !== null) {
    const waterH = Math.max(40, roomH - waterY);
    g.rect(0, waterY, roomW, waterH).fill({ color: 0x051822, alpha: 0.56 });

    // Subtle shimmer streaks on surface
    for (let i = 0; i < 18; i++) {
      const wx = ((i * 155 + Math.sin(elapsed * 0.6 + i) * 30) % roomW + roomW) % roomW;
      const wy = waterY + 4 + (i % 5) * 9;
      const wl = 28 + (i % 4) * 18;
      g.moveTo(wx, wy).lineTo(wx + wl, wy).stroke({ width: 1.4, color: 0x9ef2eb, alpha: 0.14 });
    }

    // Player live mirror reflection beneath surface
    if (playerRef && playerRef.y <= waterY + 26) {
      const distAbove = Math.max(0, waterY - playerRef.y);
      const refY = waterY + 14 + distAbove * 0.72;
      const fade = Math.max(0.08, 0.44 - distAbove * 0.0014);
      const wobble = Math.sin(elapsed * 6.5) * 2.5;
      g.ellipse(playerRef.x + wobble, refY, playerRef.radius * 1.15, playerRef.radius * 0.72).fill({
        color: playerRef.color,
        alpha: fade,
      });
      if (playerRef.hasLimbs) {
        // Subtle arms & knees forming beneath water (12-15m return milestone!)
        g.moveTo(playerRef.x - 5 + wobble, refY + 4)
          .lineTo(playerRef.x - 11 + wobble, refY + 18)
          .moveTo(playerRef.x + 5 + wobble, refY + 4)
          .lineTo(playerRef.x + 11 + wobble, refY + 18)
          .stroke({ width: 3, color: 0xdcfbff, alpha: fade * 0.9, cap: 'round' });
      }
    }

    // Delayed underwater mirroring echo ("한 박자 늦게 따라 뛰는 물속의 아이"!)
    if (echoRef && echoRef.visible) {
      const wobble = Math.sin(elapsed * 8) * 2;
      g.circle(echoRef.x + wobble, echoRef.y, 12).fill({ color: echoRef.color, alpha: 0.55 * echoRef.alpha });
      g.circle(echoRef.x + wobble, echoRef.y, 6).fill({ color: 0xffffff, alpha: 0.9 * echoRef.alpha });
      if (echoRef.hasLimbs) {
        g.moveTo(echoRef.x - 4, echoRef.y + 7).lineTo(echoRef.x - 9, echoRef.y + 20)
          .moveTo(echoRef.x + 4, echoRef.y + 7).lineTo(echoRef.x + 9, echoRef.y + 20)
          .moveTo(echoRef.x - 7, echoRef.y + 2).lineTo(echoRef.x - 15, echoRef.y + 9)
          .moveTo(echoRef.x + 7, echoRef.y + 2).lineTo(echoRef.x + 15, echoRef.y + 9)
          .stroke({ width: 2.8, color: 0xffffff, alpha: 0.72 * echoRef.alpha, cap: 'round' });
      }
    }

    // Waterline highlight
    g.moveTo(0, waterY).lineTo(roomW, waterY).stroke({ width: 1.8, color: 0xaef7ee, alpha: 0.36 });

    // Expanding elliptical surface ripples
    for (const rp of ripples) {
      const t = rp.life / rp.maxLife;
      const ease = 1 - Math.pow(1 - (1 - t), 2.2);
      const rx = 8 + (rp.maxR - 8) * ease;
      const ry = Math.max(2.5, rx * 0.24);
      g.ellipse(rp.x, rp.y, rx, ry).stroke({ width: rp.thickness * t, color: rp.color, alpha: t * 0.72 });
    }
  }
}
