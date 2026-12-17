/**
 * Ori-Style Illustrated Interactive World Map ("worldMapRenderer.ts")
 *
 * Replaces flat rectangular boxes with:
 *  1. Hand-painted Nano Banana 3 Memory Whale cross-section world atlas (`world_map_art.webp`).
 *  2. Organic soft Fog-of-War cutout mask revealing painted art ONLY around visited rooms & corridors.
 *  3. True scaled-down room terrain silhouettes (actual platforms, slopes, waterlines, portals!) layered
 *     seamlessly on top of the painted atlas so every climbable ledge, water channel, and exit is readable!
 *  4. Luminous curved connections between actual portal coordinates + unexplored dotted pathways +
 *     seen obstacles + shrine lotus markers + live pulsing player position.
 *  5. Full Pan & Zoom navigation: Mouse drag + wheel zoom + Mobile 1-finger drag + 2-finger pinch zoom
 *     + Tap/Click room inspection + Fast-travel from discovered Water-Mirror Shrines!
 */
import { WORLD_V2_ROOMS, getRoomV2, type RoomDefV2 } from '../data/worldV2';
import { ROOM_WHISPERS_V2 } from '../data/loreV2';
import type { SaveStateV2 } from './saveSystem';

export interface AtlasRoomLayout {
  roomId: string;
  /** Normalized atlas coordinates (0..1 on the 1920x1080 painted Memory Whale world map!) */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

/**
 * Hand-crafted alignment placing all 24 rooms onto their exact matching painted landmarks
 * on `world_map_art.webp` (Pond/Mire left -> Sluice/Aqueducts under belly -> Canopy above spine ->
 * Glass Heart Furnace inside chest -> Mirror Coast right cavern -> Spire above clouds -> Starry Horizon)!
 */
const ATLAS_LAYOUT: Record<string, { nx: number; ny: number; nw: number; nh: number }> = {
  // Act 1: Primeval Pond, Willow Root Mire, Whale-Scale Corridor, Ear, Gill, Husk, Backside, Sunken Nest
  m1_pond:        { nx: 0.055, ny: 0.575, nw: 0.115, nh: 0.088 },
  m1_mire:        { nx: 0.115, ny: 0.725, nw: 0.102, nh: 0.105 },
  m1_sunken_nest: { nx: 0.050, ny: 0.835, nw: 0.088, nh: 0.072 },
  m1_scale:       { nx: 0.228, ny: 0.650, nw: 0.105, nh: 0.072 },
  m1_ear:         { nx: 0.240, ny: 0.495, nw: 0.095, nh: 0.078 },
  m1_gill:        { nx: 0.175, ny: 0.375, nw: 0.078, nh: 0.112 },
  m1_husk:        { nx: 0.268, ny: 0.365, nw: 0.088, nh: 0.082 },
  m1_backside:    { nx: 0.092, ny: 0.235, nw: 0.105, nh: 0.080 },

  // Act 2: Flooded Aqueducts beneath the Whale's Spine
  m2_sluice:      { nx: 0.320, ny: 0.695, nw: 0.095, nh: 0.085 },
  m2_siphon:      { nx: 0.355, ny: 0.815, nw: 0.110, nh: 0.078 },
  m2_mirror:      { nx: 0.425, ny: 0.665, nw: 0.098, nh: 0.082 },
  m2_hub:         { nx: 0.480, ny: 0.535, nw: 0.088, nh: 0.098 },

  // Act 3: Emerald Canopy towering above the Whale's Spine
  m3_gate:        { nx: 0.420, ny: 0.315, nw: 0.098, nh: 0.082 },
  m3_hollow:      { nx: 0.510, ny: 0.195, nw: 0.102, nh: 0.084 },
  m3_crown:       { nx: 0.625, ny: 0.225, nw: 0.105, nh: 0.090 },

  // Act 4: Obsidian Glass Heart Furnace glowing inside the Whale's Chest
  m4_gate:        { nx: 0.538, ny: 0.620, nw: 0.088, nh: 0.082 },
  m4_kiln:        { nx: 0.562, ny: 0.728, nw: 0.095, nh: 0.082 },
  m4_heart:       { nx: 0.628, ny: 0.605, nw: 0.098, nh: 0.088 },

  // Act 5: Violet Crystal Mirror Coastline on the Far-Right Cavern
  m5_gate:        { nx: 0.730, ny: 0.495, nw: 0.102, nh: 0.085 },
  m5_coast:       { nx: 0.835, ny: 0.475, nw: 0.108, nh: 0.088 },

  // Act 6: Celestial Ruined Spire ascending into Starry Clouds
  m6_oracle:      { nx: 0.820, ny: 0.295, nw: 0.095, nh: 0.085 },
  m6_tilt:        { nx: 0.855, ny: 0.165, nw: 0.072, nh: 0.125 },

  // Act 7: Starry Horizon Beyond the Primeval Pond
  m7_surface:     { nx: 0.735, ny: 0.085, nw: 0.105, nh: 0.082 },
  m7_beyond_pond: { nx: 0.852, ny: 0.058, nw: 0.112, nh: 0.082 },
};

const ATLAS_W = 1920;
const ATLAS_H = 1080;

const ACT_COLORS: Record<number, { stroke: string; fill: string; glow: string }> = {
  1: { stroke: '#8ef5e4', fill: 'rgba(64, 188, 178, 0.24)', glow: 'rgba(130, 245, 232, 0.45)' },
  2: { stroke: '#62e8ff', fill: 'rgba(42, 168, 212, 0.24)', glow: 'rgba(98, 232, 255, 0.45)' },
  3: { stroke: '#a8f285', fill: 'rgba(84, 184, 96, 0.24)', glow: 'rgba(168, 242, 133, 0.45)' },
  4: { stroke: '#ffaa5c', fill: 'rgba(218, 108, 48, 0.26)', glow: 'rgba(255, 170, 92, 0.48)' },
  5: { stroke: '#d6a4ff', fill: 'rgba(148, 92, 218, 0.26)', glow: 'rgba(214, 164, 255, 0.48)' },
  6: { stroke: '#b8dcff', fill: 'rgba(98, 152, 226, 0.24)', glow: 'rgba(184, 220, 255, 0.48)' },
  7: { stroke: '#fff2b8', fill: 'rgba(246, 224, 148, 0.24)', glow: 'rgba(255, 242, 184, 0.5)' },
};

export interface WorldMapCallbacks {
  onSelectRoom?: (info: {
    room: RoomDefV2;
    whisper: string;
    canFastTravel: boolean;
    shrineName?: string;
  } | null) => void;
}

export class OriWorldMapController {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private atlasImg: HTMLImageElement;
  private atlasReady = false;
  private maskCanvas: HTMLCanvasElement;
  private maskCtx: CanvasRenderingContext2D;

  // Pan & Zoom viewport state in Atlas pixel coordinates (ATLAS_W x ATLAS_H)
  public camX = ATLAS_W * 0.22;
  public camY = ATLAS_H * 0.62;
  public zoom = 1.6;
  public readonly minZoom = 0.62;
  public readonly maxZoom = 3.6;

  private activeSave: SaveStateV2 | null = null;
  private playerX = 200;
  private playerY = 640;
  private selectedRoomId: string | null = null;
  private rafId: number | null = null;
  private open = false;
  private callbacks: WorldMapCallbacks;

  // Multi-touch / Mouse Pan & Pinch state
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number; moved: boolean } | null = null;
  private pinchDist = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: WorldMapCallbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.callbacks = callbacks;

    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = 960;
    this.maskCanvas.height = 540;
    this.maskCtx = this.maskCanvas.getContext('2d')!;

    this.atlasImg = new Image();
    this.atlasImg.src = 'assets/art/ui/world_map_art.webp';
    this.atlasImg.onload = () => {
      this.atlasReady = true;
      if (this.open) this.draw();
    };

    this.bindInteractions();
  }

  public getRoomRect(roomId: string): { x: number; y: number; w: number; h: number } {
    const spec = ATLAS_LAYOUT[roomId];
    if (spec) {
      return {
        x: spec.nx * ATLAS_W,
        y: spec.ny * ATLAS_H,
        w: spec.nw * ATLAS_W,
        h: spec.nh * ATLAS_H,
      };
    }
    const r = getRoomV2(roomId);
    return {
      x: 120 + r.gridX * 72,
      y: 320 + r.gridY * 95,
      w: Math.max(120, r.mapW * 74),
      h: Math.max(76, r.mapH * 66),
    };
  }

  public openWith(save: SaveStateV2, playerX: number, playerY: number): void {
    this.activeSave = save;
    this.playerX = playerX;
    this.playerY = playerY;
    this.selectedRoomId = save.currentRoomId;
    this.open = true;
    this.resizeCanvasToDisplay();
    this.centerOnCurrentRoom(true);
    this.emitSelection(save.currentRoomId);
    this.startLoop();
  }

  public close(): void {
    this.open = false;
    this.pointers.clear();
    this.dragStart = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public centerOnCurrentRoom(resetZoom = false): void {
    if (!this.activeSave) return;
    const rect = this.getRoomRect(this.activeSave.currentRoomId);
    const curRoom = getRoomV2(this.activeSave.currentRoomId);
    const px = rect.x + (this.playerX / Math.max(1, curRoom.width)) * rect.w;
    const py = rect.y + (this.playerY / Math.max(1, curRoom.height)) * rect.h;
    this.camX = px;
    this.camY = py;
    if (resetZoom) {
      const vw = this.canvas.clientWidth || 900;
      // Zoom comfortably close on current region while showing adjacent explored paths!
      this.zoom = vw < 600 ? 1.15 : 1.55;
    }
    this.clampCamera();
    if (this.open) this.draw();
  }

  public zoomBy(factor: number, screenPivotX?: number, screenPivotY?: number): void {
    const oldZoom = this.zoom;
    const nextZoom = Math.max(this.minZoom, Math.min(this.maxZoom, oldZoom * factor));
    if (Math.abs(nextZoom - oldZoom) < 0.001) return;

    const cw = this.canvas.clientWidth || 900;
    const ch = this.canvas.clientHeight || 520;
    const sx = screenPivotX ?? cw * 0.5;
    const sy = screenPivotY ?? ch * 0.5;
    const worldBeforeX = this.camX + (sx - cw * 0.5) / oldZoom;
    const worldBeforeY = this.camY + (sy - ch * 0.5) / oldZoom;

    this.zoom = nextZoom;
    this.camX = worldBeforeX - (sx - cw * 0.5) / nextZoom;
    this.camY = worldBeforeY - (sy - ch * 0.5) / nextZoom;
    this.clampCamera();
    if (this.open) this.draw();
  }

  public panByScreenDelta(dx: number, dy: number): void {
    this.camX -= dx / this.zoom;
    this.camY -= dy / this.zoom;
    this.clampCamera();
    if (this.open) this.draw();
  }

  private clampCamera(): void {
    this.camX = Math.max(60, Math.min(ATLAS_W - 60, this.camX));
    this.camY = Math.max(50, Math.min(ATLAS_H - 50, this.camY));
  }

  private resizeCanvasToDisplay(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(300, this.canvas.clientWidth || 900);
    const ch = Math.max(220, this.canvas.clientHeight || 520);
    const tw = Math.round(cw * dpr);
    const th = Math.round(ch * dpr);
    if (this.canvas.width !== tw || this.canvas.height !== th) {
      this.canvas.width = tw;
      this.canvas.height = th;
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    const tick = () => {
      if (!this.open) return;
      this.resizeCanvasToDisplay();
      this.draw();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private screenToAtlas(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: this.camX + (sx - rect.width * 0.5) / this.zoom,
      y: this.camY + (sy - rect.height * 0.5) / this.zoom,
    };
  }

  private emitSelection(roomId: string | null): void {
    if (!this.callbacks.onSelectRoom) return;
    if (!roomId || !this.activeSave) {
      this.callbacks.onSelectRoom(null);
      return;
    }
    const room = getRoomV2(roomId);
    const whisper = ROOM_WHISPERS_V2[roomId]?.line ?? room.purpose;
    const hasShrine = Boolean(room.shrine && this.activeSave.discoveredShrines.includes(room.shrine.id));
    this.callbacks.onSelectRoom({
      room,
      whisper,
      canFastTravel: hasShrine && room.id !== this.activeSave.currentRoomId,
      shrineName: room.shrine?.name,
    });
  }

  private bindInteractions(): void {
    const c = this.canvas;
    c.addEventListener(
      'wheel',
      (e) => {
        if (!this.open) return;
        e.preventDefault();
        const rect = c.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1.16 : 0.86;
        this.zoomBy(factor, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false }
    );

    c.addEventListener('pointerdown', (e) => {
      if (!this.open) return;
      e.preventDefault();
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic pointer events
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragStart = { x: e.clientX, y: e.clientY, moved: false };
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        this.pinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (this.dragStart) this.dragStart.moved = true;
      }
    });

    c.addEventListener('pointermove', (e) => {
      if (!this.open || !this.pointers.has(e.pointerId)) return;
      e.preventDefault();
      const prev = this.pointers.get(e.pointerId)!;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        if (this.dragStart && Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y) > 6) {
          this.dragStart.moved = true;
        }
        this.panByScreenDelta(dx, dy);
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const rect = c.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
        const midY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
        if (this.pinchDist > 12 && newDist > 12) {
          this.zoomBy(newDist / this.pinchDist, midX, midY);
        }
        this.pinchDist = newDist;
      }
    });

    const onUp = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return;
      const wasClick = this.pointers.size === 1 && this.dragStart && !this.dragStart.moved;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchDist = 0;
      if (wasClick && this.activeSave) {
        const pt = this.screenToAtlas(e.clientX, e.clientY);
        const visitedSet = new Set(this.activeSave.visitedRooms);
        let picked: string | null = null;
        for (const r of WORLD_V2_ROOMS) {
          if (r.isGym || !visitedSet.has(r.id)) continue;
          const b = this.getRoomRect(r.id);
          if (pt.x >= b.x - 16 && pt.x <= b.x + b.w + 16 && pt.y >= b.y - 16 && pt.y <= b.y + b.h + 16) {
            picked = r.id;
            break;
          }
        }
        if (picked) {
          this.selectedRoomId = picked;
          this.emitSelection(picked);
        }
      }
      if (this.pointers.size === 0) this.dragStart = null;
    };
    c.addEventListener('pointerup', onUp);
    c.addEventListener('pointercancel', onUp);
  }

  /** Step room selection cleanly via Keyboard Arrows or Gamepad D-Pad (zero-mouse fast-travel selection!). */
  public selectAdjacentVisitedRoom(dx: number, dy: number): void {
    const save = this.activeSave;
    if (!save) return;
    const visitedSet = new Set(save.visitedRooms);
    const visited = WORLD_V2_ROOMS.filter((r) => !r.isGym && visitedSet.has(r.id));
    if (visited.length === 0) return;

    const curId = this.selectedRoomId && visitedSet.has(this.selectedRoomId) ? this.selectedRoomId : save.currentRoomId;
    const curRect = this.getRoomRect(curId);
    const cx = curRect.x + curRect.w * 0.5;
    const cy = curRect.y + curRect.h * 0.5;

    let bestId: string | null = null;
    let bestScore = Infinity;
    for (const r of visited) {
      if (r.id === curId) continue;
      const b = this.getRoomRect(r.id);
      const vx = b.x + b.w * 0.5 - cx;
      const vy = b.y + b.h * 0.5 - cy;
      const proj = vx * dx + vy * dy;
      if (proj <= 10) continue;
      const perp = Math.abs(vx * dy - vy * dx);
      const score = proj + perp * 2.1;
      if (score < bestScore) {
        bestScore = score;
        bestId = r.id;
      }
    }
    // Wrap gracefully through visited rooms if at outer map edge
    if (!bestId && visited.length > 1) {
      const idx = visited.findIndex((r) => r.id === curId);
      const step = dx + dy >= 0 ? 1 : -1;
      bestId = visited[(Math.max(0, idx) + step + visited.length) % visited.length].id;
    }
    if (bestId) {
      this.selectedRoomId = bestId;
      const b = this.getRoomRect(bestId);
      this.camX = b.x + b.w * 0.5;
      this.camY = b.y + b.h * 0.5;
      this.clampCamera();
      if (this.open) this.draw();
      this.emitSelection(bestId);
    }
  }

  public draw(): void {
    const save = this.activeSave;
    if (!save) return;

    const ctx = this.ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = this.canvas.width / dpr;
    const ch = this.canvas.height / dpr;
    const t = performance.now() / 1000;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#030a12';
    ctx.fillRect(0, 0, cw, ch);

    const visitedSet = new Set(save.visitedRooms);
    const visitedRooms = WORLD_V2_ROOMS.filter((r) => !r.isGym && visitedSet.has(r.id));

    // Apply Pan & Zoom camera transform into 1920x1080 Painted World Atlas space
    ctx.save();
    ctx.translate(cw * 0.5, ch * 0.5);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // -------------------------------------------------------------------------
    // LAYER 1: Shrouded Unexplored World Atlas (misty dark Memory Whale silhouette!)
    // -------------------------------------------------------------------------
    if (this.atlasReady) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.drawImage(this.atlasImg, 0, 0, ATLAS_W, ATLAS_H);
      ctx.restore();
    }
    // Deep ink fog overlay softening unexplored territory
    ctx.fillStyle = 'rgba(3, 10, 18, 0.58)';
    ctx.fillRect(0, 0, ATLAS_W, ATLAS_H);

    // -------------------------------------------------------------------------
    // LAYER 2: Organic Soft Fog-of-War Cutout revealing vivid Nano Banana 3 Art!
    // -------------------------------------------------------------------------
    if (this.atlasReady && visitedRooms.length > 0) {
      const mctx = this.maskCtx;
      const mw = this.maskCanvas.width;
      const mh = this.maskCanvas.height;
      const sx = mw / ATLAS_W;
      const sy = mh / ATLAS_H;

      mctx.clearRect(0, 0, mw, mh);
      mctx.globalCompositeOperation = 'source-over';
      // Paint soft organic luminous blobs over every visited room + discovered passage!
      for (const r of visitedRooms) {
        const b = this.getRoomRect(r.id);
        const cx = (b.x + b.w * 0.5) * sx;
        const cy = (b.y + b.h * 0.5) * sy;
        const rad = Math.max(b.w * sx, b.h * sy) * 0.96;
        const grad = mctx.createRadialGradient(cx, cy, rad * 0.28, cx, cy, rad);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.64, 'rgba(255,255,255,0.88)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        mctx.fillStyle = grad;
        mctx.beginPath();
        mctx.arc(cx, cy, rad, 0, Math.PI * 2);
        mctx.fill();
      }
      // Clip vivid world_map_art inside the soft organic fog cutouts!
      mctx.globalCompositeOperation = 'source-in';
      mctx.drawImage(this.atlasImg, 0, 0, mw, mh);
      mctx.globalCompositeOperation = 'source-over';

      ctx.drawImage(this.maskCanvas, 0, 0, ATLAS_W, ATLAS_H);
    }

    // -------------------------------------------------------------------------
    // LAYER 3: Luminous Traversable Portal Pathways (Actual portal-to-portal curves!)
    // -------------------------------------------------------------------------
    const drawnEdges = new Set<string>();
    for (const edge of save.seenExits) {
      const [fromId, toId] = edge.split('->');
      if (!visitedSet.has(fromId)) continue;
      const pairKey = [fromId, toId].sort().join('<->');
      const fromR = getRoomV2(fromId);
      const portal = fromR.portals.find((p) => p.targetRoomId === toId);
      if (!portal) continue;

      const fb = this.getRoomRect(fromId);
      const px0 = fb.x + (Math.max(0, Math.min(fromR.width, portal.x + portal.w * 0.5)) / fromR.width) * fb.w;
      const py0 = fb.y + (Math.max(0, Math.min(fromR.height, portal.y + portal.h * 0.5)) / fromR.height) * fb.h;

      if (visitedSet.has(toId)) {
        if (drawnEdges.has(pairKey)) continue;
        drawnEdges.add(pairKey);
        const toR = getRoomV2(toId);
        const tb = this.getRoomRect(toId);
        const px1 = tb.x + (Math.max(0, Math.min(toR.width, portal.targetX)) / toR.width) * tb.w;
        const py1 = tb.y + (Math.max(0, Math.min(toR.height, portal.targetY)) / toR.height) * tb.h;
        const midX = (px0 + px1) * 0.5;
        const midY = (py0 + py1) * 0.5 - 12;

        // Soft glowing trail connecting actual doorway to actual arrival point!
        ctx.save();
        ctx.strokeStyle = 'rgba(136, 244, 232, 0.34)';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px0, py0);
        ctx.quadraticCurveTo(midX, midY, px1, py1);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(220, 254, 255, 0.85)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(px0, py0);
        ctx.quadraticCurveTo(midX, midY, px1, py1);
        ctx.stroke();

        // Tiny bright doorway nodes at both ends
        ctx.fillStyle = '#e8ffff';
        ctx.beginPath();
        ctx.arc(px0, py0, 3.2, 0, Math.PI * 2);
        ctx.arc(px1, py1, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Unexplored discovered passage extending organically into the fog!
        const dx = portal.dir === 'right' ? 42 : portal.dir === 'left' ? -42 : 0;
        const dy = portal.dir === 'down' ? 38 : portal.dir === 'up' ? -38 : 0;
        ctx.save();
        ctx.strokeStyle = 'rgba(164, 246, 255, 0.82)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(px0, py0);
        ctx.lineTo(px0 + dx, py0 + dy);
        ctx.stroke();
        ctx.setLineDash([]);
        // Small luminous arrow tip pointing into unexplored fog
        const ang = Math.atan2(dy, dx);
        const tx = px0 + dx;
        const ty = py0 + dy;
        ctx.fillStyle = '#c8fbff';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - Math.cos(ang - 0.5) * 9, ty - Math.sin(ang - 0.5) * 9);
        ctx.lineTo(tx - Math.cos(ang + 0.5) * 9, ty - Math.sin(ang + 0.5) * 9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // -------------------------------------------------------------------------
    // LAYER 4: True Scaled-Down Room Terrain Silhouettes (Actual Ledges, Water, Shrines — ZERO BOXES!)
    // -------------------------------------------------------------------------
    const flagSet = new Set(save.worldFlags);
    const collectedSet = new Set(save.collectedIds);

    for (const r of visitedRooms) {
      const b = this.getRoomRect(r.id);
      const theme = ACT_COLORS[r.act] ?? ACT_COLORS[1];
      const isCur = r.id === save.currentRoomId;
      const isSel = r.id === this.selectedRoomId;

      ctx.save();
      // Subtle organic luminous chamber halo (NO harsh rectangular box border!)
      const rad = Math.max(b.w, b.h) * 0.65;
      const halo = ctx.createRadialGradient(b.x + b.w * 0.5, b.y + b.h * 0.5, 4, b.x + b.w * 0.5, b.y + b.h * 0.5, rad);
      halo.addColorStop(0, isCur ? 'rgba(156, 248, 240, 0.24)' : isSel ? 'rgba(255, 232, 162, 0.2)' : theme.fill);
      halo.addColorStop(1, 'rgba(4, 14, 24, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.ellipse(b.x + b.w * 0.5, b.y + b.h * 0.5, b.w * 0.62, b.h * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();

      // Scaled-down room waterline (translucent cerulean pool plane)
      if (r.waterY !== null) {
        const wy = b.y + (r.waterY / r.height) * b.h;
        const wh = Math.max(4, b.y + b.h - wy);
        ctx.fillStyle = 'rgba(54, 198, 218, 0.24)';
        ctx.fillRect(b.x + 2, wy, b.w - 4, wh);
        ctx.strokeStyle = 'rgba(158, 246, 248, 0.55)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(b.x + 2, wy);
        ctx.lineTo(b.x + b.w - 2, wy);
        ctx.stroke();
      }

      // True scaled-down physical platforms & walkable ledges inside this room!
      for (const p of r.platforms) {
        if (p.openWhenFlag && flagSet.has(p.openWhenFlag)) continue;
        if (p.appearWhenFlag && !flagSet.has(p.appearWhenFlag)) continue;
        if (p.w <= 48 && p.h > 300) continue; // skip invisible side walls
        if (p.y <= 4 && p.h <= 64) continue;  // skip top ceiling cap

        const px = b.x + (p.x / r.width) * b.w;
        const py = b.y + (p.y / r.height) * b.h;
        const pw = Math.max(4, (p.w / r.width) * b.w);
        const ph = Math.max(2.2, Math.min(10, (p.h / r.height) * b.h));

        if (p.kind === 'hazard_bramble') {
          ctx.strokeStyle = 'rgba(248, 108, 134, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + pw, py);
          ctx.stroke();
        } else if (p.kind === 'oneway' || p.kind === 'sleeping_root') {
          const yL = p.slopeLeftY !== undefined ? b.y + (p.slopeLeftY / r.height) * b.h : py;
          const yR = p.slopeRightY !== undefined ? b.y + (p.slopeRightY / r.height) * b.h : py;
          ctx.strokeStyle = isCur ? '#d8ffff' : theme.stroke;
          ctx.lineWidth = 2.0;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px, yL);
          ctx.lineTo(px + pw, yR);
          ctx.stroke();
        } else {
          // Solid terrain island rendered as a smooth rounded dark silhouette with glowing walkable crest!
          ctx.fillStyle = 'rgba(6, 22, 34, 0.86)';
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, 2.5);
          ctx.fill();
          ctx.strokeStyle = isCur ? '#ffffff' : theme.stroke;
          ctx.lineWidth = isCur ? 2.1 : 1.5;
          ctx.beginPath();
          ctx.moveTo(px + 1, py + 0.5);
          ctx.lineTo(px + pw - 1, py + 0.5);
          ctx.stroke();
        }
      }

      // Discovered Water-Mirror Shrine lotus beacon
      if (r.shrine && save.discoveredShrines.includes(r.shrine.id)) {
        const sx = b.x + (r.shrine.x / r.width) * b.w;
        const sy = b.y + (r.shrine.y / r.height) * b.h - 3;
        ctx.fillStyle = '#9cf8ee';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 7);
        ctx.lineTo(sx + 5.5, sy);
        ctx.lineTo(sx, sy + 5);
        ctx.lineTo(sx - 5.5, sy);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Uncollected Relic or Memory Tablet subtle golden twinkle inside visited room
      for (const pk of r.pickups) {
        if (collectedSet.has(pk.id)) continue;
        if (pk.kind !== 'ability' && pk.kind !== 'tablet') continue;
        const kx = b.x + (pk.x / r.width) * b.w;
        const ky = b.y + (pk.y / r.height) * b.h;
        ctx.fillStyle = '#ffe68c';
        ctx.beginPath();
        ctx.arc(kx, ky, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clean room title label anchored calmly above the terrain silhouette
      ctx.font = `${isCur || isSel ? '700' : '600'} 12px Pretendard, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(3, 10, 18, 0.82)';
      const lblW = ctx.measureText(r.name).width + 14;
      ctx.beginPath();
      ctx.roundRect(b.x + b.w * 0.5 - lblW * 0.5, b.y - 20, lblW, 18, 9);
      ctx.fill();
      ctx.fillStyle = isCur ? '#ffffff' : isSel ? '#ffe89c' : '#d6f2fa';
      ctx.fillText(r.name, b.x + b.w * 0.5, b.y - 7);

      // Live pulsing player spirit position inside current room!
      if (isCur) {
        const px = b.x + (Math.max(0, Math.min(r.width, this.playerX)) / r.width) * b.w;
        const py = b.y + (Math.max(0, Math.min(r.height, this.playerY)) / r.height) * b.h - 2;
        const ringR = 7 + ((t * 14) % 14);
        const ringA = Math.max(0, 1 - (ringR - 7) / 14);
        ctx.strokeStyle = `rgba(184, 252, 248, ${(ringA * 0.85).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, ringR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // LAYER 5: Directly Seen Obstacles (live-synced against current worldFlags!)
    // -------------------------------------------------------------------------
    for (const obs of save.seenObstacles) {
      if (!visitedSet.has(obs.roomId)) continue;
      const rDef = WORLD_V2_ROOMS.find((rm) => rm.id === obs.roomId);
      let isOpened = Boolean(obs.opened);
      if (!isOpened && rDef) {
        if (obs.id.startsWith('obs_scar_') && rDef.whiteScar && flagSet.has(rDef.whiteScar.flag)) {
          isOpened = true;
        } else if (obs.id.startsWith('obs_pt_')) {
          const ptId = obs.id.slice('obs_pt_'.length);
          const pt = rDef.portals.find((p) => p.id === ptId);
          if (
            pt &&
            (!pt.requiresFlag || flagSet.has(pt.requiresFlag)) &&
            (!pt.requiresFlags || pt.requiresFlags.every((f) => flagSet.has(f)))
          ) {
            isOpened = true;
          }
        }
      }
      const b = this.getRoomRect(obs.roomId);
      const ox = b.x + obs.xRatio * b.w;
      const oy = b.y + obs.yRatio * b.h;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = isOpened ? 'rgba(142, 232, 223, 0.55)' : '#ffd88a';
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.restore();
      ctx.font = '600 10.5px Pretendard, sans-serif';
      ctx.fillStyle = isOpened ? '#98d2d8' : '#ffeaa8';
      ctx.textAlign = 'left';
      ctx.fillText(isOpened ? `${obs.label} (열림)` : obs.label, ox + 9, oy + 4);
    }

    ctx.restore();

    // Subtle dark vignette frame inside map viewport
    const vig = ctx.createRadialGradient(cw * 0.5, ch * 0.5, Math.min(cw, ch) * 0.35, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2, 7, 14, 0.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, cw, ch);

    ctx.restore();
  }
}
