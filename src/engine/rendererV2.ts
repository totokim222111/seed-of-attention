/**
 * v2 Multi-Layer Living World Renderer ("rendererV2.ts")
 *
 * Implements the exact artistic contract:
 *  - 6 depth layers: Distant Backdrop -> Atmosphere/God-Rays -> Midground Whale Landmarks ->
 *    Offscreen Painted Organic Terrain (`buildOrganicLedgeTexture`) + Reactive Reeds + Mirror Water ->
 *    Animated 6-Frame Hero Sprite Atlas (or developmental Seed/Wisp/Logos forms) + Echo Tethers/Replays ->
 *    Subtle Foreground Silhouette Framing.
 *  - ZERO flat neon rectangle bars, ZERO uniform triangle spikes, ZERO single-frame image spin!
 *  - Supports Debug/Comparison toggles: hideBackground, hideEffects, showCollisionWireframe, grayscaleCheck.
 */
import * as PIXI from 'pixi.js';
import type { RoomDefV2, PlatformV2 } from '../data/worldV2';
import type { ActiveBossV2, ActiveEnemyV2, EnemyBoltV2, PlayerWaveV2 } from './enemiesV2';
import type { EchoMedium, EchoState } from './echoSystem';
import type { StyleLineage } from './styleMemory';
import type { VfxSystem } from './vfx';
import type { AiVisualState } from '../ai/aiBridge';
import type { ActiveUnknownBoss } from '../ai/unknownBoss';
import {
  buildOrganicLedgeTexture,
  createRoomReeds,
  drawWaterAndWhaleLandmarks,
  updateAndDrawReeds,
  type ReactiveReed,
  type WaterRipple,
} from './terrainArt';

export type HeroAnimState = 'idle' | 'run' | 'jump' | 'fall' | 'attack' | 'dash';

export interface PlayerVisualV2 {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  growthTier: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  manifestedLineage: StyleLineage | null;
  earlyHints: Record<StyleLineage, number>;
  animState: HeroAnimState;
  animTime: number;
  squashX: number;
  squashY: number;
  invulnT: number;
  chargeRatio: number;
  overclockT: number;
  gliding: boolean;
  waterEmergingT: number; // >0 during Act 2 water emergence climax!
  wallDir?: -1 | 0 | 1;
  healRatio?: number;
  comboStep?: number;
  slamming?: boolean;
}

export interface RenderDebugFlags {
  hideBackground: boolean;
  hideParticles: boolean;
  showCollision: boolean;
  grayscale: boolean;
}

export class WorldRendererV2 {
  public app: PIXI.Application;
  public bgLayer = new PIXI.Container();
  public midLayer = new PIXI.Container();
  public worldPivot = new PIXI.Container();
  public worldLayer = new PIXI.Container();
  public terrainSpritesLayer = new PIXI.Container();
  public landmarkGfx = new PIXI.Graphics();
  public dynamicLevelGfx = new PIXI.Graphics();
  public entityLayer = new PIXI.Container();
  public entityGfx = new PIXI.Graphics();
  public fxLayer = new PIXI.Container();
  public overEntityGfx = new PIXI.Graphics();
  public textLayer = new PIXI.Container();
  public fgLayer = new PIXI.Container();

  private bgSprite: PIXI.Sprite | null = null;
  private mistOverlay = new PIXI.Graphics();
  private godRayGfx = new PIXI.Graphics();
  private sporeGfx = new PIXI.Graphics();
  private fgGfx = new PIXI.Graphics();
  private fgVignetteSprite = new PIXI.Sprite();
  private flashGfx = new PIXI.Graphics();
  private heroSprite = new PIXI.Sprite();
  private heroHolder = new PIXI.Container();
  private propSpriteLayer = new PIXI.Container();
  private whaleEyeSprite = new PIXI.Sprite();
  private whaleFinSprite = new PIXI.Sprite();
  private shrineSprite = new PIXI.Sprite();
  private mediumSprites = new Map<string, PIXI.Sprite>();
  private pickupSprites = new Map<string, PIXI.Sprite>();
  private enemySpriteLayer = new PIXI.Container();
  private enemySprites = new Map<string, PIXI.Sprite>();
  private ghostLayer = new PIXI.Container();
  private ghosts: { sp: PIXI.Sprite; life: number; maxLife: number; baseAlpha: number }[] = [];
  private bossDecoyLayer = new PIXI.Container();
  private bossDecoyPool: PIXI.Sprite[] = [];
  private bossSprite = new PIXI.Sprite();
  private worldHintLayer = new PIXI.Container();
  private worldHints: {
    x: number;
    y: number;
    holder: PIXI.Container;
    text: PIXI.Text;
    bg: PIXI.Graphics;
    pcLabel: string;
    touchLabel: string;
    hideWhen?: (p: PlayerVisualV2, enemies: ActiveEnemyV2[]) => boolean;
  }[] = [];

  private textures = new Map<string, PIXI.Texture>();
  private stripFrames = new Map<StyleLineage, PIXI.Texture[]>();
  private youngStrips = new Map<StyleLineage, PIXI.Texture[]>();
  private armorStrips = new Map<StyleLineage, PIXI.Texture[]>();
  private extStrips = new Map<StyleLineage, PIXI.Texture[]>();
  private spiritFrames: PIXI.Texture[] = [];
  private spiritRun8: PIXI.Texture[] = [];
  private spiritActions4: PIXI.Texture[] = [];
  private spiritStates4: PIXI.Texture[] = [];
  private catRun4: PIXI.Texture[] = [];
  private catActions4: PIXI.Texture[] = [];
  private lastHeroFrameTag = 'init';
  private beetleFrames: PIXI.Texture[] = [];
  private currentRoomId = '';
  private ledgeSprites: { platIdx: number; node: PIXI.Container; offsetX: number; offsetY: number }[] = [];
  private reeds: ReactiveReed[] = [];
  private spores: { x: number; y: number; r: number; sy: number; ph: number; d: number }[] = [];
  private hitFlashFilters: PIXI.Filter[] = [];
  private bgDofFilter: PIXI.BlurFilter;
  private fgBokehFilter: PIXI.BlurFilter;
  private fluidTailA: { x: number; y: number }[] = [];
  private fluidTailB: { x: number; y: number }[] = [];
  private fluidInit = false;
  public debug: RenderDebugFlags = {
    hideBackground: false,
    hideParticles: false,
    showCollision: false,
    grayscale: false,
  };

  constructor(app: PIXI.Application) {
    this.app = app;
    this.app.stage.addChild(this.bgLayer);
    this.app.stage.addChild(this.midLayer);
    this.midLayer.addChild(this.mistOverlay);
    this.midLayer.addChild(this.godRayGfx);
    this.midLayer.addChild(this.sporeGfx);

    this.app.stage.addChild(this.worldPivot);
    this.worldPivot.addChild(this.worldLayer);
    this.worldLayer.addChild(this.landmarkGfx);
    this.whaleFinSprite.anchor.set(0.5, 0.88);
    this.whaleFinSprite.visible = false;
    this.worldLayer.addChild(this.whaleFinSprite);
    this.whaleEyeSprite.anchor.set(0.5, 0.5);
    this.whaleEyeSprite.visible = false;
    this.worldLayer.addChild(this.whaleEyeSprite);
    this.worldLayer.addChild(this.terrainSpritesLayer);
    this.worldLayer.addChild(this.worldHintLayer);
    this.worldLayer.addChild(this.dynamicLevelGfx);
    this.worldLayer.addChild(this.propSpriteLayer);
    this.shrineSprite.anchor.set(0.5, 0.78);
    this.shrineSprite.visible = false;
    this.propSpriteLayer.addChild(this.shrineSprite);
    this.worldLayer.addChild(this.entityLayer);
    this.entityLayer.addChild(this.entityGfx);
    this.entityLayer.addChild(this.enemySpriteLayer);
    this.entityLayer.addChild(this.ghostLayer);
    this.entityLayer.addChild(this.bossDecoyLayer);
    this.bossSprite.anchor.set(0.5, 0.54);
    this.bossSprite.visible = false;
    this.entityLayer.addChild(this.bossSprite);
    this.heroSprite.anchor.set(0.5, 0.95);
    this.heroHolder.addChild(this.heroSprite);
    this.entityLayer.addChild(this.heroHolder);
    this.worldLayer.addChild(this.fxLayer);
    this.worldLayer.addChild(this.overEntityGfx);
    this.worldLayer.addChild(this.textLayer);

    this.app.stage.addChild(this.fgLayer);
    this.fgLayer.addChild(this.fgGfx);
    // True photographic radial gradient lens vignette (ZERO rectangular edge seams!)
    const vc = document.createElement('canvas');
    vc.width = 256;
    vc.height = 256;
    const vctx = vc.getContext('2d')!;
    const vgrad = vctx.createRadialGradient(128, 128, 62, 128, 128, 148);
    vgrad.addColorStop(0, 'rgba(255,255,255,0)');
    vgrad.addColorStop(0.58, 'rgba(255,255,255,0.06)');
    vgrad.addColorStop(0.84, 'rgba(255,255,255,0.34)');
    vgrad.addColorStop(1, 'rgba(255,255,255,0.72)');
    vctx.fillStyle = vgrad;
    vctx.fillRect(0, 0, 256, 256);
    this.fgVignetteSprite.texture = PIXI.Texture.from(vc);
    this.fgVignetteSprite.alpha = 0.65;
    this.fgLayer.addChild(this.fgVignetteSprite);
    this.fgLayer.addChild(this.flashGfx);

    const flashFilter = new PIXI.ColorMatrixFilter();
    flashFilter.brightness(1.85, false);
    this.hitFlashFilters = [flashFilter];

    // v13 Cinematic Depth-of-Field Soft Focus on distant backdrop + foreground bokeh framing!
    // Eliminates upscaled background crispness fighting with foreground units and grounds every scene in lush atmosphere.
    this.bgDofFilter = new PIXI.BlurFilter({ strength: 3.4, quality: 3 });
    this.bgLayer.filters = [this.bgDofFilter];
    this.fgBokehFilter = new PIXI.BlurFilter({ strength: 1.8, quality: 2 });
    this.fgGfx.filters = [this.fgBokehFilter];

    for (let i = 0; i < 14; i++) {
      this.fluidTailA.push({ x: 0, y: 0 });
      this.fluidTailB.push({ x: 0, y: 0 });
    }

    for (let i = 0; i < 46; i++) {
      this.spores.push({
        x: Math.random() * 1920,
        y: Math.random() * 1080,
        r: 1.2 + Math.random() * 2.2,
        sy: 8 + Math.random() * 18,
        ph: Math.random() * Math.PI * 2,
        d: 0.3 + Math.random() * 0.7,
      });
    }
  }

  public async preloadAssets(): Promise<void> {
    const bgUrls: Record<string, string> = {
      bg_v2_pond_a: 'assets/art/bg/bg_v2_pond_a.webp',
      bg_v2_pond_b: 'assets/art/bg/bg_v2_pond_b.webp',
      bg_v2_pond_c: 'assets/art/bg/bg_v2_pond_c.webp',
      bg_v2_mire: 'assets/art/bg/bg_v2_mire.webp',
      bg_v2_scale: 'assets/art/bg/bg_v2_scale.webp',
      bg_act2_cavern: 'assets/art/bg/bg_act2_cavern.webp',
      bg_act3_canopy: 'assets/art/bg/bg_act3_canopy.webp',
      bg_act4_foundry: 'assets/art/bg/bg_act4_foundry.webp',
      bg_act5_mirage: 'assets/art/bg/bg_act5_mirage.webp',
      bg_act6_spire: 'assets/art/bg/bg_act6_spire.webp',
      bg_act7_singularity: 'assets/art/bg/bg_act7_singularity.webp',
      hero_gp_chibi: 'assets/art/sprites/hero_gp_chibi.png',
      hero_gem_chibi: 'assets/art/sprites/hero_gem_chibi.png',
      hero_claude_chibi: 'assets/art/sprites/hero_claude_chibi.png',
      hero_gp_metroid: 'assets/art/sprites/hero_gp_metroid.png',
      hero_gem_metroid: 'assets/art/sprites/hero_gem_metroid.png',
      hero_claude_metroid: 'assets/art/sprites/hero_claude_metroid.png',
      // Painted Nano Banana 3 enemy & boss sprites (zero plain ovals/circles!)
      en_damselfly: 'assets/art/enemies/damselfly.png',
      en_absorber_eel: 'assets/art/enemies/absorber_eel.png',
      en_noise_swarm: 'assets/art/enemies/noise_swarm.png',
      en_mirage_bird: 'assets/art/enemies/mirage_bird.png',
      en_bandwidth_kiln: 'assets/art/enemies/bandwidth_kiln.png',
      en_shadow_calc: 'assets/art/enemies/shadow_calc.png',
      boss_overfit_husk: 'assets/art/bosses/overfit_husk.png',
      boss_siphon_leviathan: 'assets/art/bosses/siphon_leviathan.png',
      boss_noise_archon: 'assets/art/bosses/noise_archon.png',
      boss_glass_heart_core: 'assets/art/bosses/glass_heart_core.png',
      boss_mirage_heron: 'assets/art/bosses/mirage_heron.png',
      boss_compute_oracle: 'assets/art/bosses/compute_oracle.png',
      boss_perfect_prediction: 'assets/art/bosses/perfect_prediction.png',
      // v4 Nano Banana 3 Painted Terrain Tiles & Collectibles / Props (ZERO flat vectors!)
      terrain_moss: 'assets/art/terrain/ledge_moss.png',
      terrain_branch: 'assets/art/terrain/ledge_branch.png',
      terrain_crystal: 'assets/art/terrain/ledge_crystal.png',
      terrain_obsidian: 'assets/art/terrain/ledge_obsidian.png',
      prop_flower_bud: 'assets/art/props/flower_bud.png',
      prop_seed_husk: 'assets/art/props/seed_husk.png',
      prop_vital_dew: 'assets/art/props/vital_dew.png',
      prop_ability_relic: 'assets/art/props/ability_relic.png',
      prop_shrine_lotus: 'assets/art/props/shrine_lotus.png',
      prop_memory_tablet: 'assets/art/props/memory_tablet.png',
      prop_whale_eye: 'assets/art/props/whale_eye.png',
      prop_whale_fin: 'assets/art/props/whale_fin.png',
    };

    await Promise.all(
      Object.entries(bgUrls).map(async ([k, url]) => {
        try {
          const tex = await PIXI.Assets.load<PIXI.Texture>(url);
          this.textures.set(k, tex);
        } catch {
          // fallback handled
        }
      })
    );

    // Load 4-frame luminous Ori-style light spirit strip (0=idle, 1=run, 2=jump, 3=attack)
    try {
      const spSheet = await PIXI.Assets.load<PIXI.Texture>('assets/art/strips/hero_spirit_4f.png');
      if (spSheet && spSheet.source) {
        const fw = Math.floor(spSheet.width / 4);
        const fh = spSheet.height;
        this.spiritFrames = [];
        for (let i = 0; i < 4; i++) {
          this.spiritFrames.push(new PIXI.Texture({ source: spSheet.source, frame: new PIXI.Rectangle(i * fw, 0, fw, fh) }));
        }
      }
    } catch {
      // fallback
    }

    // Load v12 extended Light Spirit strips (8-frame Ori sprint + 4f Combo/Glide/Wall + 4f Dash/Heal/Hurt/Slam = 20 frames total!)
    const loadStripSlice = async (url: string, count: number): Promise<PIXI.Texture[]> => {
      try {
        const sheet = await PIXI.Assets.load<PIXI.Texture>(url);
        if (sheet && sheet.source) {
          const fw = Math.floor(sheet.width / count);
          const fh = sheet.height;
          const out: PIXI.Texture[] = [];
          for (let i = 0; i < count; i++) {
            out.push(new PIXI.Texture({ source: sheet.source, frame: new PIXI.Rectangle(i * fw, 0, fw, fh) }));
          }
          return out;
        }
      } catch {
        // fallback handled gracefully
      }
      return [];
    };
    const [run8, act4, st4, catRun, catAct] = await Promise.all([
      loadStripSlice('assets/art/strips/hero_spirit_run_8f.png', 8),
      loadStripSlice('assets/art/strips/hero_spirit_actions_4f.png', 4),
      loadStripSlice('assets/art/strips/hero_spirit_states_4f.png', 4),
      loadStripSlice('assets/art/strips/hero_cat_run_4f.png', 4),
      loadStripSlice('assets/art/strips/hero_cat_actions_4f.png', 4),
    ]);
    this.spiritRun8 = run8;
    this.spiritActions4 = act4;
    this.spiritStates4 = st4;
    this.catRun4 = catRun;
    this.catActions4 = catAct;

    // Load 4-frame animated Shell Beetle strip (0=walkA, 1=walkB, 2=amber telegraph, 3=cracked recoil)
    try {
      const bSheet = await PIXI.Assets.load<PIXI.Texture>('assets/art/enemies/beetle_4f.png');
      if (bSheet && bSheet.source) {
        const fw = Math.floor(bSheet.width / 4);
        const fh = bSheet.height;
        this.beetleFrames = [];
        for (let i = 0; i < 4; i++) {
          this.beetleFrames.push(new PIXI.Texture({ source: bSheet.source, frame: new PIXI.Rectangle(i * fw, 0, fw, fh) }));
        }
      }
    } catch {
      // fallback
    }

    // Load painterly 4-frame growth strips + v12 4-frame action extensions (= 8 distinct frames per awakened heroine!)
    for (const lin of ['gp', 'gem', 'claude'] as StyleLineage[]) {
      for (const [tierKey, map] of [
        ['young', this.youngStrips],
        ['armor', this.armorStrips],
        ['ext', this.extStrips],
      ] as const) {
        const frames = await loadStripSlice(`assets/art/strips/hero_${lin}_${tierKey}_4f.png`, 4);
        if (frames.length === 4) {
          map.set(lin, frames);
        }
      }
      // Keep legacy 6-frame strip as secondary fallback only
      const frames6 = await loadStripSlice(`assets/art/strips/hero_${lin}_6f.png`, 6);
      if (frames6.length === 6) {
        this.stripFrames.set(lin, frames6);
      }
    }
  }

  public getV12VisualDebugInfo(): {
    spiritRun8: number;
    spiritActions4: number;
    spiritStates4: number;
    extStrips: Record<StyleLineage, number>;
    lastHeroFrameTag: string;
  } {
    return {
      spiritRun8: this.spiritRun8.length,
      spiritActions4: this.spiritActions4.length,
      spiritStates4: this.spiritStates4.length,
      extStrips: {
        gp: this.extStrips.get('gp')?.length ?? 0,
        gem: this.extStrips.get('gem')?.length ?? 0,
        claude: this.extStrips.get('claude')?.length ?? 0,
      },
      lastHeroFrameTag: this.lastHeroFrameTag,
    };
  }

  public getBgPosition(): { x: number; y: number } | null {
    if (!this.bgSprite) return null;
    return { x: this.bgSprite.position.x, y: this.bgSprite.position.y };
  }

  public spawnHeroGhost(x: number, y: number, facing: number, tint: number): void {
    if (!this.heroHolder.visible || !this.heroSprite.texture || this.debug.hideParticles) return;
    if (this.ghosts.length >= 24) {
      const old = this.ghosts.shift();
      old?.sp.destroy();
    }
    const sp = new PIXI.Sprite(this.heroSprite.texture);
    sp.anchor.set(this.heroSprite.anchor.x, this.heroSprite.anchor.y);
    sp.position.set(x, y + 4);
    sp.scale.set(Math.abs(this.heroSprite.scale.x) * (facing >= 0 ? 1 : -1), this.heroSprite.scale.y);
    sp.rotation = this.heroSprite.rotation;
    sp.tint = tint;
    sp.alpha = 0.62;
    sp.blendMode = 'add';
    this.ghostLayer.addChild(sp);
    this.ghosts.push({ sp, life: 0.24, maxLife: 0.24, baseAlpha: 0.62 });
  }

  public spawnBossGhost(x: number, y: number, tint: number): void {
    if (!this.bossSprite.visible || !this.bossSprite.texture || this.debug.hideParticles) return;
    if (this.ghosts.length >= 24) {
      const old = this.ghosts.shift();
      old?.sp.destroy();
    }
    const sp = new PIXI.Sprite(this.bossSprite.texture);
    sp.anchor.set(this.bossSprite.anchor.x, this.bossSprite.anchor.y);
    sp.position.set(x, y);
    sp.scale.set(this.bossSprite.scale.x, this.bossSprite.scale.y);
    sp.rotation = this.bossSprite.rotation;
    sp.tint = tint;
    sp.alpha = 0.56;
    sp.blendMode = 'add';
    this.ghostLayer.addChild(sp);
    this.ghosts.push({ sp, life: 0.34, maxLife: 0.34, baseAlpha: 0.56 });
  }

  /** v13 Unified Biome Atmospheric Grading Palette — unifies backdrop, terrain, units, shadows & mist! */
  private getBiomePalette(biome: number): {
    bgTint: number;
    terrainTint: number;
    unitTint: number;
    hazeCol: number;
    rimCol: number;
    vignetteCol: number;
  } {
    if (biome === 2) {
      return { bgTint: 0xcce2ee, terrainTint: 0xc9e4f0, unitTint: 0xd8effa, hazeCol: 0x071b2a, rimCol: 0x62e2ff, vignetteCol: 0x030e18 };
    }
    if (biome === 3) {
      return { bgTint: 0xd6e8d0, terrainTint: 0xd0e8c8, unitTint: 0xe2f5da, hazeCol: 0x0a2016, rimCol: 0xa8f58c, vignetteCol: 0x05120b };
    }
    if (biome === 4) {
      return { bgTint: 0xe6cbbd, terrainTint: 0xe8ccbe, unitTint: 0xfaddc8, hazeCol: 0x240f0a, rimCol: 0xffa652, vignetteCol: 0x160705 };
    }
    if (biome === 5) {
      return { bgTint: 0xdccce8, terrainTint: 0xd8c8ec, unitTint: 0xebdaf8, hazeCol: 0x180e28, rimCol: 0xdca0ff, vignetteCol: 0x0e0718 };
    }
    if (biome === 6) {
      return { bgTint: 0xe2dec8, terrainTint: 0xe0d8c4, unitTint: 0xf4ecd6, hazeCol: 0x12182a, rimCol: 0xffe494, vignetteCol: 0x0a0e1a };
    }
    if (biome === 7) {
      return { bgTint: 0xcad6f0, terrainTint: 0xcdd8f2, unitTint: 0xe0eaff, hazeCol: 0x0b0e24, rimCol: 0x9ed4ff, vignetteCol: 0x050714 };
    }
    return { bgTint: 0xcce0e8, terrainTint: 0xcce2e8, unitTint: 0xdcf4f8, hazeCol: 0x071d28, rimCol: 0x7ef2e6, vignetteCol: 0x030d14 };
  }

  /** Cast straight down from (x, y) to find the real supporting floor Y for height-attenuated grounded contact shadows! */
  private findFloorYBelow(x: number, y: number, platforms: PlatformV2[], worldFlags: Set<string>, roomH: number): number {
    let bestY = roomH - 140;
    for (const p of platforms) {
      if (p.openWhenFlag && worldFlags.has(p.openWhenFlag)) continue;
      if (p.appearWhenFlag && !worldFlags.has(p.appearWhenFlag)) continue;
      if (p.kind === 'hazard_bramble' || p.kind === 'fake_mirage') continue;
      if (x >= p.x - 10 && x <= p.x + p.w + 10) {
        const surfY =
          p.slopeLeftY !== undefined && p.slopeRightY !== undefined
            ? p.slopeLeftY + ((x - p.x) / Math.max(1, p.w)) * (p.slopeRightY - p.slopeLeftY)
            : p.y;
        if (surfY >= y - 14 && surfY < bestY) {
          bestY = surfY;
        }
      }
    }
    return bestY;
  }

  public mountRoomVisuals(room: RoomDefV2, platforms: PlatformV2[]): void {
    this.currentRoomId = room.id;
    this.fluidInit = false;
    for (const g of this.ghosts) g.sp.destroy();
    this.ghosts = [];
    this.ghostLayer.removeChildren();

    // 1. Backdrop (soft atmospheric biome tint + DoF bokeh separates distant world from crisp playable foreground!)
    this.bgLayer.removeChildren();
    const bgTex = this.textures.get(room.bgKey) ?? this.textures.get('bg_v2_pond_a');
    const pal = this.getBiomePalette(room.biome);
    if (bgTex) {
      const sp = new PIXI.Sprite(bgTex);
      sp.anchor.set(0.5);
      sp.tint = pal.bgTint;
      this.bgLayer.addChild(sp);
      this.bgSprite = sp;
    } else {
      this.bgSprite = null;
    }

    // 2. Build Nano Banana 3 hand-painted rock/branch terrain platforms (seamless with painterly backgrounds!)
    this.terrainSpritesLayer.removeChildren();
    this.ledgeSprites = [];
    const pickTerrainTex = (isOneWay: boolean, biome: number): PIXI.Texture | undefined => {
      if (isOneWay) {
        // Biome-authentic one-way ledges (ZERO green forest branches in Lava / Mirage / Spire / Cosmos!)
        if (biome <= 3) return this.textures.get('terrain_branch');
        if (biome === 4 || biome === 6) return this.textures.get('terrain_obsidian');
        return this.textures.get('terrain_crystal');
      }
      if (biome === 2 || biome === 5 || biome === 7) return this.textures.get('terrain_crystal');
      if (biome === 4 || biome === 6) return this.textures.get('terrain_obsidian');
      return this.textures.get('terrain_moss');
    };

    platforms.forEach((p, idx) => {
      // Skip ONLY true outer room boundary walls/ceiling/bottom-abyss (NEVER hide internal wall-jump pillars!)
      const isOuterLeft = p.x <= 2 && p.w <= 48 && p.h >= room.height - 20;
      const isOuterRight = p.x + p.w >= room.width - 2 && p.w <= 48 && p.h >= room.height - 20;
      const isOuterTop = p.y <= 2 && p.h <= 48 && p.w >= room.width * 0.9;
      const isOuterBottom = p.y >= room.height - 50 && p.w >= room.width * 0.85;
      if (isOuterLeft || isOuterRight || isOuterTop || isOuterBottom) return;
      if (p.kind === 'hazard_bramble' || p.kind === 'fake_mirage' || p.kind === 'phase_mirror' || p.kind === 'breakable_shell') return;
      if (room.isGym) return;

      // Painted weathered rock pillar for discoverable Secret Cracked Walls (ZERO geometric rectangles!)
      if (p.kind === 'secret_wall') {
        const rockTex = this.textures.get(room.biome === 2 ? 'terrain_crystal' : 'terrain_moss');
        if (rockTex) {
          const holder = new PIXI.Container();
          const sp = new PIXI.Sprite(rockTex);
          sp.anchor.set(0.5);
          sp.rotation = Math.PI * 0.5;
          sp.scale.set((p.h * 1.18) / Math.max(1, rockTex.width), (p.w * 2.2) / Math.max(1, rockTex.height));
          sp.position.set(p.w * 0.5, p.h * 0.5);
          sp.tint = 0x7aa4b8;
          holder.addChild(sp);
          holder.position.set(p.x, p.y);
          this.terrainSpritesLayer.addChild(holder);
          this.ledgeSprites.push({ platIdx: idx, node: holder, offsetX: 0, offsetY: 0 });
        }
        return;
      }

      const isOne = p.kind === 'oneway' || p.kind === 'moving' || p.kind === 'sleeping_root' || p.kind === 'crumble';

      // Dedicated Painterly Vertical Wall-Jump Pillar (e.g., m2_sluice chimney columns — 100% visible & unmistakably climbable!)
      if (!isOne && p.h > p.w * 1.6 && p.w <= 110) {
        const colTex = pickTerrainTex(false, room.biome);
        const holder = new PIXI.Container();
        const core = new PIXI.Graphics();
        const coreCol = room.biome === 4 ? 0x1e1418 : room.biome === 5 ? 0x17142a : 0x0f2230;
        const rimCol = room.biome === 4 ? 0xffb37a : room.biome === 5 ? 0xd2b3ff : 0x8ef5e4;
        core.roundRect(2, 2, p.w - 4, p.h - 4, 8).fill({ color: coreCol, alpha: 0.94 });
        holder.addChild(core);
        if (colTex) {
          const segH = 140;
          const segs = Math.max(1, Math.ceil(p.h / segH));
          const stepH = p.h / segs;
          for (let s = 0; s < segs; s++) {
            const sp = new PIXI.Sprite(colTex);
            sp.anchor.set(0.5);
            sp.rotation = s % 2 === 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
            const scX = (stepH * 1.24) / Math.max(1, colTex.width);
            const scY = (p.w * 1.45) / Math.max(1, colTex.height);
            sp.scale.set(scX, scY);
            sp.position.set(p.w * 0.5, (s + 0.5) * stepH);
            sp.tint = 0xbadce6;
            holder.addChild(sp);
          }
        }
        // Subtle luminous climbable-edge grip veins along left & right wall faces!
        const grip = new PIXI.Graphics();
        grip
          .moveTo(2, 12)
          .lineTo(2, p.h - 12)
          .moveTo(p.w - 2, 12)
          .lineTo(p.w - 2, p.h - 12)
          .stroke({ width: 2.2, color: rimCol, alpha: 0.52, cap: 'round' });
        holder.addChild(grip);
        holder.position.set(p.x, p.y);
        this.terrainSpritesLayer.addChild(holder);
        this.ledgeSprites.push({ platIdx: idx, node: holder, offsetX: 0, offsetY: 0 });
        return;
      }
      const sL = p.slopeLeftY !== undefined ? p.slopeLeftY - p.y : 0;
      const sR = p.slopeRightY !== undefined ? p.slopeRightY - p.y : 0;
      const paintedTex = pickTerrainTex(isOne, room.biome);

      if (paintedTex) {
        const holder = new PIXI.Container();
        const isSloped = Math.abs(sR - sL) > 2;
        const spanLen = isSloped ? Math.hypot(p.w, sR - sL) : p.w;
        // Continuous bedrock ONLY for true full-width bottom room floors (w >= 900 touching bottom), never floating shelves over water!
        const isContinuousGround = !isOne && !isSloped && p.w >= 900 && p.y + p.h >= room.height - 20;
        const maxSegW = isOne ? 290 : isContinuousGround ? 235 : 300;
        const segCount = Math.max(1, Math.ceil(spanLen / maxSegW));
        const segW = spanLen / segCount;
        // Flush painted edges: overlap ONLY interior seams, NEVER fake +22px overhanging ledges past collision!
        const drawW = isContinuousGround
          ? segW * 1.46
          : segCount > 1
            ? segW * 1.08
            : Math.max(spanLen * 1.01, 64);
        const naturalRatio = paintedTex.height / Math.max(1, paintedTex.width);
        const targetH = isOne
          ? room.biome <= 3
            ? Math.max(46, Math.min(82, drawW * naturalRatio * 0.92))
            : Math.max(38, Math.min(58, drawW * naturalRatio * 0.62))
          : isContinuousGround
            ? Math.max(115, Math.min(185, drawW * naturalRatio * 0.92))
            : Math.max(76, Math.min(Math.max(115, p.h * 1.12), Math.min(220, drawW * naturalRatio * 1.05)));

        const underwater = room.waterY !== null && p.y > room.waterY + 18;
        const biomeTint = underwater ? 0x3b7a85 : pal.terrainTint;

        // Grounded continuous tapered bedrock mass underneath wide solid floors (eliminates V-shaped gaps AND flat box corners!)
        if (isContinuousGround) {
          const bedrockCol =
            room.biome === 4
              ? 0x1a1216
              : room.biome === 5
                ? 0x131124
                : room.biome === 6
                  ? 0x101726
                  : 0x0b1a24;
          const midRibCol =
            room.biome === 4
              ? 0x2c1b22
              : room.biome === 5
                ? 0x221b3d
                : 0x152d3c;
          const base = new PIXI.Graphics();
          const bh = Math.min(p.h + 18, Math.max(145, targetH * 1.05));
          base
            .poly([
              26, 22,
              p.w - 26, 22,
              p.w - 6, 58,
              p.w - 2, bh,
              2, bh,
              6, 58,
            ])
            .fill({ color: bedrockCol, alpha: underwater ? 0.56 : 0.96 });
          // Organic layered rock strata ribs for rich hand-painted geological depth
          const ribCount = Math.max(3, Math.floor(p.w / 150));
          for (let r = 0; r < ribCount; r++) {
            const rx = 24 + (r + 0.5) * ((p.w - 48) / ribCount);
            const rw = 52 + ((r * 37 + idx * 19) % 44);
            const ry = 42 + ((r * 23) % 34);
            base.ellipse(rx, ry, rw, 16).fill({ color: midRibCol, alpha: 0.42 });
          }
          holder.addChild(base);
        } else if (!isOne && !isSloped && p.h > 130) {
          // Seamless solid cliff/wall mass (ZERO floating rock-island gaps that look like invisible walls!)
          const cliffCol =
            room.biome === 4
              ? 0x1d1216
              : room.biome === 5
                ? 0x151128
                : room.biome === 6
                  ? 0x111a2b
                  : 0x0b1c26;
          const edgeCol =
            room.biome === 4
              ? 0xffa86b
              : room.biome === 5
                ? 0xcfa8ff
                : room.biome === 6
                  ? 0xd8ecff
                  : 0x7be0d4;
          const cliffGfx = new PIXI.Graphics();
          const isTallClimbWall = p.h > 280 && p.w < 260;
          // Organic tapered dark shadow bedrock underneath floating islands (ZERO neon wireframe cyan box lines!)
          cliffGfx
            .poly([
              6, 18,
              p.w - 6, 18,
              p.w - (isTallClimbWall ? 3 : 12), p.h - 4,
              isTallClimbWall ? 3 : 12, p.h - 4,
            ])
            .fill({ color: cliffCol, alpha: underwater ? 0.45 : isTallClimbWall ? 0.92 : 0.72 });
          if (isTallClimbWall) {
            // Subtle bioluminescent grip veins ONLY on genuinely tall wall-jump columns
            cliffGfx
              .moveTo(4, 24)
              .lineTo(4, p.h - 14)
              .moveTo(p.w - 4, 24)
              .lineTo(p.w - 4, p.h - 14)
              .stroke({ width: 1.6, color: edgeCol, alpha: underwater ? 0.14 : 0.24, cap: 'round' });
          }
          holder.addChild(cliffGfx);
          const strataStep = 115;
          for (let dy = 88; dy < p.h - 28; dy += strataStep) {
            const depthRatio = Math.min(1, dy / Math.max(1, p.h));
            for (let s = 0; s < segCount; s++) {
              const sub = new PIXI.Sprite(paintedTex);
              sub.anchor.set(0.5, 0.25);
              const flip = (idx + s + Math.floor(dy / strataStep)) % 2 === 0 ? -1 : 1;
              sub.scale.set((drawW * 0.96 / Math.max(1, paintedTex.width)) * flip, (targetH * 0.92) / Math.max(1, paintedTex.height));
              const subPosX =
                segCount === 1
                  ? spanLen * 0.5
                  : drawW * 0.48 + (s / (segCount - 1)) * Math.max(0, spanLen - drawW * 0.96);
              sub.position.set(subPosX, dy);
              sub.tint = depthRatio > 0.5 ? 0x3b5866 : 0x527585;
              sub.alpha = underwater ? 0.44 : 0.85;
              holder.addChild(sub);
            }
          }
        }

        for (let s = 0; s < segCount; s++) {
          const sp = new PIXI.Sprite(paintedTex);
          // Align painted flat mossy top surface right onto physical collision y = 0!
          sp.anchor.set(0.5, isOne ? 0.28 : 0.2);
          const seedVar = Math.sin((idx * 17 + s * 31) * 1.37);
          const wVar = isContinuousGround ? 1 + seedVar * 0.08 : 1;
          const hVar = isContinuousGround ? 1 + Math.cos(idx * 13 + s * 29) * 0.09 : 1;
          const sx = (drawW * wVar) / Math.max(1, paintedTex.width);
          const sy = (targetH * hVar) / Math.max(1, paintedTex.height);
          const flip = (idx + s) % 2 === 1 && segCount > 1 ? -1 : 1;
          sp.scale.set(sx * flip, sy);
          const yOff = isContinuousGround ? seedVar * 2.4 : 0;
          const posX = isContinuousGround
            ? (s + 0.5) * segW
            : segCount === 1
              ? spanLen * 0.5
              : drawW * 0.5 + (s / (segCount - 1)) * Math.max(0, spanLen - drawW);
          sp.position.set(posX, yOff);
          sp.tint = biomeTint;
          if (underwater) sp.alpha = 0.52;
          holder.addChild(sp);
        }

        // Subtle continuous surface moss/stone rim highlight tying adjacent floor segments into one unified silhouette!
        if (isContinuousGround && !underwater) {
          const rimCol = room.biome === 4 ? 0xffb37a : room.biome === 5 ? 0xd2b3ff : 0x8ef5e4;
          const rim = new PIXI.Graphics();
          rim
            .moveTo(14, 1)
            .lineTo(p.w - 14, 1)
            .stroke({ width: 2.2, color: rimCol, alpha: 0.22, cap: 'round' });
          holder.addChild(rim);
        }

        const offsetX = 0;
        const offsetY = sL;
        holder.position.set(p.x + offsetX, p.y + offsetY);
        if (isSloped) {
          holder.rotation = Math.atan2(sR - sL, p.w);
        }
        this.terrainSpritesLayer.addChild(holder);
        this.ledgeSprites.push({ platIdx: idx, node: holder, offsetX, offsetY });
      } else {
        const tex = buildOrganicLedgeTexture(p.w, Math.min(p.h, 190), room.biome, idx * 97 + p.x, isOne, sL, sR);
        const sp = new PIXI.Sprite(tex);
        const scale = p.w > 1400 ? 1 : 1 / 1.5;
        sp.scale.set(scale);
        const offsetX = -24;
        const offsetY = -36 + Math.min(sL, sR);
        sp.position.set(p.x + offsetX, p.y + offsetY);
        this.terrainSpritesLayer.addChild(sp);
        this.ledgeSprites.push({ platIdx: idx, node: sp, offsetX, offsetY });
      }
    });

    // 3. Reactive reeds & reset prop/enemy/boss sprite pools cleanly
    this.reeds = [];
    if (room.reeds) {
      for (const r of room.reeds) {
        this.reeds.push(...createRoomReeds(r.x0, r.x1, r.y, r.count, r.color ?? 0x4ea892));
      }
    }

    // Reset prop sprites cleanly for new room
    for (const sp of this.mediumSprites.values()) this.propSpriteLayer.removeChild(sp);
    this.mediumSprites.clear();
    for (const sp of this.pickupSprites.values()) this.propSpriteLayer.removeChild(sp);
    this.pickupSprites.clear();
    this.shrineSprite.visible = false;

    this.enemySpriteLayer.removeChildren();
    this.enemySprites.clear();
    this.bossSprite.visible = false;

    // 5. Diegetic In-World Carved Glass Tutorial Badges (auto-switches between Keyboard & Mobile Touch!)
    this.worldHintLayer.removeChildren();
    this.worldHints = [];
    const addGlyph = (
      x: number,
      y: number,
      pcLabel: string,
      touchLabel: string,
      hideWhen?: (p: PlayerVisualV2, enemies: ActiveEnemyV2[]) => boolean
    ) => {
      const holder = new PIXI.Container();
      holder.position.set(x, y);
      const bg = new PIXI.Graphics();
      const txt = new PIXI.Text({
        text: pcLabel,
        style: {
          fontFamily: 'Pretendard, system-ui, sans-serif',
          fontSize: 13.5,
          fontWeight: '600',
          fill: '#e6fbff',
          letterSpacing: 0.6,
        },
      });
      txt.anchor.set(0.5);
      holder.addChild(bg);
      holder.addChild(txt);
      this.worldHintLayer.addChild(holder);
      this.worldHints.push({ x, y, holder, text: txt, bg, pcLabel, touchLabel, hideWhen });
    };

    if (room.id === 'm1_pond') {
      addGlyph(
        265,
        626,
        '← → 이동  ·  Space 점프  ·  Shift 대시',
        '좌측 조이스틱 이동  ·  점프  ·  대시',
        (p) => p.x > 640
      );
      addGlyph(
        1650,
        622,
        'J 3연타 공격  ·  공중 ↓+J 내려찍기 반동',
        '공격 버튼 3연타  ·  공중 아래+공격 반동',
        (_, ens) => ens.every((e) => e.dead)
      );
    } else if (room.id === 'm1_mire') {
      addGlyph(
        420,
        858,
        '공중 2단 점프  ·  벽 점프  ·  Shift 질주',
        '공중 2단 점프  ·  벽 점프  ·  대시로 돌파',
        (p) => p.x > 840
      );
    } else if (room.id === 'm1_ear') {
      addGlyph(
        680,
        566,
        '꽃눈 가까이서 Space · J · Shift → 공명 도약 & 대시 충전',
        '꽃눈 가까이서 점프 · 공격 · 대시 → 공명 도약',
        (p) => p.x > 1340
      );
    }
  }

  public renderFrame(
    room: RoomDefV2,
    camX: number,
    camY: number,
    shakeX: number,
    shakeY: number,
    worldScale: number,
    viewW: number,
    viewH: number,
    elapsed: number,
    dt: number,
    player: PlayerVisualV2,
    platforms: PlatformV2[],
    worldFlags: Set<string>,
    collectedIds: Set<string>,
    mediums: EchoMedium[],
    echo: EchoState,
    enemies: ActiveEnemyV2[],
    enemyBolts: EnemyBoltV2[],
    playerWaves: PlayerWaveV2[],
    boss: ActiveBossV2 | null,
    ripples: WaterRipple[],
    whaleEyeOpenness: number,
    underwaterEcho: { x: number; y: number; visible: boolean; alpha: number; hasLimbs: boolean },
    finalYoungSeed: { active: boolean; x: number; y: number; noteRang: boolean } | null,
    tiltAngleRad: number,
    vfx: VfxSystem,
    isTouchUser = false,
    zoomPulse = 0,
    roomFadeAlpha = 0,
    lowHpRatio = 0,
    healRatio = 0,
    speedLineT = 0,
    cinemaFrac = 0,
    bashVisual: { anchorX: number; anchorY: number; aimX: number; aimY: number; holdFrac: number } | null = null,
    aiVisual: AiVisualState | null = null,
    unknownBoss: ActiveUnknownBoss | null = null,
    activeDevice: 'keyboard' | 'xbox' | 'playstation' | 'nintendo' | 'touch' = 'keyboard'
  ): void {
    // Tick & fade painted hero/boss sprite ghost trails
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      g.life -= dt;
      if (g.life <= 0) {
        g.sp.destroy();
        this.ghosts.splice(i, 1);
      } else {
        const f = g.life / g.maxLife;
        g.sp.alpha = g.baseAlpha * f * f;
      }
    }

    // Grayscale readability inspection mode
    if (this.debug.grayscale) {
      this.app.canvas.style.filter = 'grayscale(100%)';
    } else {
      this.app.canvas.style.filter = '';
    }

    const virtW = viewW / worldScale;
    const virtH = viewH / worldScale;

    // Act 6 Tilting Escape preserves control axes while gently tilting the world around viewport center!
    // Apply capped hit-shake & subtle zoomPulse ONLY to worldLayer — NEVER to distant background parallax!
    this.worldPivot.position.set(viewW * 0.5, viewH * 0.5);
    this.worldPivot.scale.set(worldScale * (1 + zoomPulse));
    this.worldPivot.rotation = tiltAngleRad;
    this.worldLayer.position.set(
      Math.round(-camX - virtW * 0.5 + shakeX),
      Math.round(-camY - virtH * 0.5 + shakeY)
    );

    // Layer 1: Distant Parallax Backdrop (strictly <=12% of world camera motion -> ZERO 1440p over-speed & ZERO hit flip!)
    this.bgLayer.visible = !this.debug.hideBackground && !room.isGym;
    if (this.bgSprite && this.bgSprite.texture && this.bgLayer.visible) {
      const sc = Math.max((viewW * 1.14) / this.bgSprite.texture.width, (viewH * 1.14) / this.bgSprite.texture.height);
      this.bgSprite.scale.set(sc);
      const maxShiftX = Math.max(0, (this.bgSprite.texture.width * sc - viewW) * 0.45);
      const maxShiftY = Math.max(0, (this.bgSprite.texture.height * sc - viewH) * 0.45);
      const centerCamX = Math.max(0, (room.width - virtW) * 0.5);
      const centerCamY = Math.max(0, (room.height - virtH) * 0.5);
      const px = Math.max(-maxShiftX, Math.min(maxShiftX, -(camX - centerCamX) * 0.12));
      const py = Math.max(-maxShiftY, Math.min(maxShiftY, -(camY - centerCamY) * 0.08));
      this.bgSprite.position.set(viewW * 0.5 + px, viewH * 0.5 + py);
    }

    // Layer 2: Multi-Band Atmospheric Depth Haze + Volumetric God Rays + Floating Bioluminescent Spores!
    this.mistOverlay.clear();
    this.godRayGfx.clear();
    this.sporeGfx.clear();
    const pal = this.getBiomePalette(room.biome);
    const bossStorm = Boolean(boss && boss.engaged && !boss.dead && boss.phase >= 2 && !this.debug.hideBackground && !room.isGym);
    if (!this.debug.hideBackground && !room.isGym) {
      if (bossStorm) {
        const stormTint =
          room.biome === 4 ? 0x200a08 : room.biome === 5 ? 0x160a26 : room.biome === 7 ? 0x120d26 : 0x061626;
        const stormAlpha = boss!.phase >= 3 ? 0.34 : 0.26;
        this.mistOverlay.rect(0, 0, viewW, viewH).fill({ color: stormTint, alpha: stormAlpha });
      } else {
        // Multi-band depth mist: deep cool upper canopy shadow -> soft mid-air haze -> rising bottom ground mist!
        this.mistOverlay.rect(0, 0, viewW, viewH).fill({ color: pal.hazeCol, alpha: 0.22 });
        this.mistOverlay.rect(0, 0, viewW, viewH * 0.26).fill({ color: pal.vignetteCol, alpha: 0.22 });
        this.mistOverlay.rect(0, viewH * 0.66, viewW, viewH * 0.34).fill({ color: pal.hazeCol, alpha: 0.16 });
        this.mistOverlay.rect(0, viewH * 0.78, viewW, viewH * 0.22).fill({ color: pal.rimCol, alpha: 0.045 });
      }
      const rayColor = pal.rimCol;
      if (!this.debug.hideParticles) {
        for (let i = 0; i < 5; i++) {
          const baseX = ((viewW * (0.14 + i * 0.21) - camX * (0.12 + i * 0.02)) % (viewW + 260) + (viewW + 260)) % (viewW + 260) - 130;
          const sway = Math.sin(elapsed * 0.45 + i * 1.4) * 26;
          const topW = 46 + (i % 3) * 28;
          const botW = topW * 2.55;
          const slant = 165 + (i % 2) * 55;
          const alpha = 0.032 + 0.018 * Math.sin(elapsed * 0.9 + i * 1.8);
          this.godRayGfx
            .poly([
              baseX + sway,
              -20,
              baseX + topW + sway,
              -20,
              baseX + topW + slant + sway * 0.5,
              viewH + 30,
              baseX + slant - (botW - topW) * 0.45 + sway * 0.5,
              viewH + 30,
            ])
            .fill({ color: rayColor, alpha });
        }
        for (const sp of this.spores) {
          const sx = (((sp.x - camX * sp.d * 0.4 + Math.sin(elapsed * 0.7 + sp.ph) * 18) % viewW) + viewW) % viewW;
          const sy = (((sp.y - elapsed * sp.sy - camY * sp.d * 0.3) % viewH) + viewH) % viewH;
          this.sporeGfx.circle(sx, sy, sp.r).fill({ color: rayColor, alpha: 0.2 + 0.16 * Math.sin(elapsed * 2 + sp.ph) });
        }
      }
    }

    // Layer 3: Memory Whale Landmarks & Shallow Mirror Water Plane
    this.landmarkGfx.clear();
    this.overEntityGfx.clear();
    const domColor =
      player.manifestedLineage === 'gp'
        ? 0x7ce8ff
        : player.manifestedLineage === 'gem'
          ? 0xff82c8
          : player.manifestedLineage === 'claude'
            ? 0xff9c4d
            : 0xe6fbff;

    drawWaterAndWhaleLandmarks(
      this.landmarkGfx,
      room.waterY,
      room.width,
      room.height,
      elapsed,
      ripples,
      undefined,
      room.whiteScar ? { ...room.whiteScar, opened: worldFlags.has(room.whiteScar.flag) } : undefined,
      room.darkFin,
      { x: player.x, y: player.y, radius: player.growthTier === 0 ? 11 : 15, color: domColor, hasLimbs: player.growthTier >= 2 },
      { ...underwaterEcho, color: domColor }
    );

    // Sync moving/conditional/crumbling/rising sleeping-root organic ledge sprites dynamically!
    for (const item of this.ledgeSprites) {
      const p = platforms[item.platIdx];
      if (!p) continue;
      const hidden = Boolean(
        (p.openWhenFlag && worldFlags.has(p.openWhenFlag)) ||
          (p.appearWhenFlag && !worldFlags.has(p.appearWhenFlag)) ||
          p.y < -500
      );
      item.node.visible = !hidden && !this.debug.hideBackground;
      if (p.kind === 'sleeping_root' && p.slopeLeftY !== undefined && p.slopeRightY !== undefined) {
        item.node.position.set(p.x, p.slopeLeftY);
        item.node.rotation = Math.atan2(p.slopeRightY - p.slopeLeftY, p.w);
      } else {
        item.node.position.set(p.x + item.offsetX, p.y + item.offsetY);
      }
    }

    // Hand-painted Nano Banana 3 Memory Whale Dorsal Fin & Awakening Eye (ZERO flat 2D vector cartoons!)
    const finTex = this.textures.get('prop_whale_fin');
    if (room.darkFin && finTex && !this.debug.hideBackground && !room.isGym) {
      this.whaleFinSprite.visible = true;
      this.whaleFinSprite.texture = finTex;
      const sc = 248 / Math.max(1, finTex.height);
      this.whaleFinSprite.scale.set(sc);
      this.whaleFinSprite.position.set(room.darkFin.x + room.darkFin.w * 0.55, room.darkFin.y + room.darkFin.h + 24);
      this.whaleFinSprite.alpha = 0.92;
      this.whaleFinSprite.tint = 0xd4eef5;
    } else {
      this.whaleFinSprite.visible = false;
    }

    const eyeTex = this.textures.get('prop_whale_eye');
    if (room.whaleEye && eyeTex && whaleEyeOpenness > 0.02 && !this.debug.hideBackground && !room.isGym) {
      this.whaleEyeSprite.visible = true;
      this.whaleEyeSprite.texture = eyeTex;
      const sc = 138 / Math.max(1, eyeTex.height);
      const op = Math.max(0, Math.min(1, whaleEyeOpenness));
      this.whaleEyeSprite.scale.set(sc, sc * (0.28 + op * 0.72));
      this.whaleEyeSprite.position.set(room.whaleEye.x, room.whaleEye.y + 8);
      this.whaleEyeSprite.alpha = Math.min(0.94, op * 1.15);
      if (!this.debug.hideParticles) vfx.pushGlow(room.whaleEye.x, room.whaleEye.y + 8, 120 * op, 0x62e2eb, 0.32 * op);
    } else {
      this.whaleEyeSprite.visible = false;
    }

    // Layer 4: Dynamic Terrain (Sleeping Root, Breakable Shell, Secret Wall, Fake Mirage, Reeds, Mediums, Pickups)
    this.dynamicLevelGfx.clear();

    // Updraft light threads
    if (room.updrafts) {
      for (const u of room.updrafts) {
        this.dynamicLevelGfx.rect(u.x, u.y, u.w, u.h).fill({ color: 0xffd98a, alpha: 0.06 });
        for (let k = 0; k < 4; k++) {
          const lx = u.x + ((k + 0.5) / 4) * u.w;
          const off = (elapsed * 220 + k * 95) % u.h;
          const ly = u.y + u.h - off;
          const seg = Math.min(64, ly - u.y);
          if (seg > 8) this.dynamicLevelGfx.moveTo(lx, ly).lineTo(lx, ly - seg).stroke({ width: 1.8, color: 0xffeeb8, alpha: 0.34 });
        }
      }
    }

    for (const p of platforms) {
      if (p.openWhenFlag && worldFlags.has(p.openWhenFlag)) continue;
      if (p.appearWhenFlag && !worldFlags.has(p.appearWhenFlag)) continue;

      if (room.isGym || this.debug.hideBackground) {
        // White-box test gym mode: crisp neutral gray/white blocks for pure kinesthetic inspection!
        this.dynamicLevelGfx.rect(p.x, p.y, p.w, p.h).fill({ color: p.kind === 'oneway' ? 0x3b4d63 : 0x243142, alpha: 0.92 });
        this.dynamicLevelGfx.moveTo(p.x, p.y).lineTo(p.x + p.w, p.y).stroke({ width: 2.5, color: 0xd8e6f5 });
        continue;
      }

      if (p.kind === 'sleeping_root') {
        // Painted branch sprite handles the organic mossy root visual; add a subtle glowing vein along walkable crest!
        const yL = p.slopeLeftY ?? p.y;
        const yR = p.slopeRightY ?? p.y;
        this.dynamicLevelGfx
          .moveTo(p.x + 8, yL + 2)
          .lineTo(p.x + p.w - 8, yR + 2)
          .stroke({ width: 2.2, color: 0x8ef5e4, alpha: 0.42, cap: 'round' });
      } else if (p.kind === 'secret_wall') {
        // Organic pulsing bioluminescent fracture veins glowing right through the painted stone pillar!
        const pulse = 0.5 + 0.42 * Math.sin(elapsed * 3.8 + p.x * 0.02);
        const cx = p.x + p.w * 0.5;
        this.dynamicLevelGfx
          .moveTo(cx - 5, p.y + 8)
          .lineTo(cx + 6, p.y + p.h * 0.32)
          .lineTo(cx - 6, p.y + p.h * 0.62)
          .lineTo(cx + 5, p.y + p.h - 8)
          .stroke({ width: 2.6, color: 0xffe88c, alpha: pulse, cap: 'round' });
        this.dynamicLevelGfx
          .moveTo(cx + 6, p.y + p.h * 0.32)
          .lineTo(cx + 12, p.y + p.h * 0.44)
          .moveTo(cx - 6, p.y + p.h * 0.62)
          .lineTo(cx - 12, p.y + p.h * 0.72)
          .stroke({ width: 1.6, color: 0x9cf8ee, alpha: pulse * 0.85, cap: 'round' });
        if (!this.debug.hideParticles) vfx.pushGlow(cx, p.y + p.h * 0.5, 48, 0xffe88c, 0.3 * pulse);
      } else if (p.kind === 'breakable_shell') {
        // Organic luminous whale-husk fissure veins (zero blocky rectangle behind boss HUD!)
        const pulse = 0.52 + 0.32 * Math.sin(elapsed * 3.4);
        this.dynamicLevelGfx
          .moveTo(p.x + 12, p.y + p.h - 2)
          .quadraticCurveTo(p.x + p.w * 0.5, p.y + p.h + 10, p.x + p.w - 12, p.y + p.h - 2)
          .stroke({ width: 3.2, color: 0xffe494, alpha: pulse, cap: 'round' });
        for (let k = 1; k <= 4; k++) {
          const cx = p.x + (p.w * k) / 5;
          this.dynamicLevelGfx
            .moveTo(cx, p.y + p.h * 0.45)
            .lineTo(cx + 6, p.y + p.h * 0.75)
            .lineTo(cx - 5, p.y + p.h + 1)
            .stroke({ width: 1.8, color: 0xfff0b8, alpha: pulse * 0.9, cap: 'round' });
        }
      } else if (p.kind === 'crumble' && p.y > -500) {
        // Luminous amber stress fissures signaling crumbling spire slabs!
        const pulse = 0.48 + 0.35 * Math.sin(elapsed * 5.2 + p.x * 0.03);
        this.dynamicLevelGfx
          .moveTo(p.x + 14, p.y + 3)
          .lineTo(p.x + p.w * 0.35, p.y + 10)
          .lineTo(p.x + p.w * 0.65, p.y + 4)
          .lineTo(p.x + p.w - 14, p.y + 11)
          .stroke({ width: 2.2, color: 0xffd27a, alpha: pulse, cap: 'round' });
      } else if (p.kind === 'fake_mirage') {
        // Mirage bridge: shimmers slightly & leaks water droplets underneath as its honest tell!
        this.dynamicLevelGfx
          .roundRect(p.x, p.y, p.w, p.h, 6)
          .fill({ color: 0x5c428a, alpha: 0.45 + 0.15 * Math.sin(elapsed * 7) })
          .stroke({ width: 1.5, color: 0xd9b8ff, alpha: 0.55 });
        const dripY = p.y + p.h + ((elapsed * 90) % 48);
        this.dynamicLevelGfx.circle(p.x + p.w * 0.5, dripY, 2.5).fill({ color: 0xaef7ff, alpha: 0.65 });
      } else if (p.kind === 'phase_mirror') {
        // Vertical mirror veil (Act 5): ripples vertically with silver-violet sheen
        this.dynamicLevelGfx
          .rect(p.x, p.y, p.w, p.h)
          .fill({ color: 0xc29eff, alpha: 0.28 + 0.1 * Math.sin(elapsed * 4) })
          .stroke({ width: 2, color: 0xf0e4ff, alpha: 0.78 });
      } else if (p.kind === 'hazard_bramble') {
        if (room.biome === 4) {
          // Biome 4 Foundry: Blazing molten magma slag vent with rising ember plumes (100% cohesive with obsidian lava!)
          const pulse = 0.72 + 0.28 * Math.sin(elapsed * 7.5 + p.x * 0.02);
          this.dynamicLevelGfx
            .roundRect(p.x, p.y + p.h * 0.42, p.w, p.h * 0.62, 6)
            .fill({ color: 0xff5418, alpha: 0.78 * pulse })
            .stroke({ width: 2, color: 0xffd268, alpha: 0.92 });
          this.dynamicLevelGfx
            .roundRect(p.x + 6, p.y + p.h * 0.56, Math.max(8, p.w - 12), p.h * 0.32, 4)
            .fill({ color: 0xfff3b8, alpha: 0.92 });
          const plumes = Math.max(3, Math.floor(p.w / 26));
          for (let k = 0; k < plumes; k++) {
            const fx = p.x + (k + 0.5) * (p.w / plumes);
            const rise = (elapsed * 38 + k * 17) % 24;
            const sway = Math.sin(elapsed * 6 + k * 2.1) * 5;
            this.dynamicLevelGfx
              .moveTo(fx - 7, p.y + p.h * 0.52)
              .quadraticCurveTo(fx + sway, p.y - 6 - (k % 2) * 8, fx + 7, p.y + p.h * 0.52)
              .fill({ color: 0xff8a30, alpha: 0.62 * pulse });
            this.dynamicLevelGfx
              .circle(fx + sway * 0.8, p.y + p.h * 0.35 - rise, 2.4)
              .fill({ color: 0xffe885, alpha: (1 - rise / 24) * 0.92 });
          }
          if (!this.debug.hideParticles) {
            vfx.pushGlow(p.x + p.w * 0.5, p.y + p.h * 0.5, Math.max(90, p.w * 0.75), 0xff6b24, 0.52 * pulse);
          }
        } else if (room.biome === 7) {
          // Biome 7 Singularity / Graduation Trial: Glowing void-crystal fissure with drifting anomaly sparks!
          const pulse = 0.74 + 0.26 * Math.sin(elapsed * 6.5 + p.x * 0.03);
          this.dynamicLevelGfx
            .roundRect(p.x - 4, p.y + p.h * 0.48, p.w + 8, p.h * 0.54, 6)
            .fill({ color: 0x3a0f32, alpha: 0.85 })
            .stroke({ width: 1.8, color: 0xff6b94, alpha: 0.8 * pulse });
          const shards = Math.max(4, Math.floor(p.w / 18));
          for (let k = 0; k < shards; k++) {
            const bx = p.x + (k + 0.5) * (p.w / shards);
            const hShard = 11 + ((k * 7) % 9);
            const lean = ((k % 3) - 1) * 4 + Math.sin(elapsed * 3.4 + k) * 2;
            this.dynamicLevelGfx
              .poly([bx - 6, p.y + p.h, bx + lean, p.y + p.h - hShard, bx + 6, p.y + p.h])
              .fill({ color: 0x621642, alpha: 0.9 })
              .stroke({ width: 1.5, color: 0xff8ab4, alpha: 0.88 * pulse });
            const sparkRise = (elapsed * 28 + k * 11) % 20;
            this.dynamicLevelGfx
              .circle(bx + lean * 0.5, p.y + p.h - 4 - sparkRise, 1.8)
              .fill({ color: 0xffc2d8, alpha: (1 - sparkRise / 20) * 0.85 });
          }
          if (!this.debug.hideParticles) {
            vfx.pushGlow(p.x + p.w * 0.5, p.y + p.h * 0.5, Math.max(68, p.w * 0.8), 0xff5a8a, 0.42 * pulse);
          }
        } else {
          // Organic shaded coral/thorn thicket (layered deep crimson fill + luminous thorn rim!)
          const segs = Math.max(3, Math.floor(p.w / 24));
          for (let k = 0; k < segs; k++) {
            const bx = p.x + (k + 0.5) * (p.w / segs);
            const sway = Math.sin(elapsed * 2.2 + k * 1.3) * 3;
            this.dynamicLevelGfx
              .moveTo(bx - 12, p.y + p.h)
              .quadraticCurveTo(bx - 4 + sway, p.y + p.h * 0.3, bx + 2 + sway, p.y + 1)
              .quadraticCurveTo(bx + 11, p.y + p.h * 0.5, bx + 13, p.y + p.h)
              .closePath()
              .fill({ color: 0x421022, alpha: 0.9 })
              .stroke({ width: 2.2, color: 0xe65c78, alpha: 0.86, cap: 'round' });
          }
        }
      }

      if (this.debug.showCollision) {
        this.dynamicLevelGfx.rect(p.x, p.y, p.w, p.h).stroke({ width: 1.2, color: 0x00ff88, alpha: 0.85 });
      }
    }

    // Reactive reeds bending organically where player walks!
    if (!room.isGym) {
      updateAndDrawReeds(this.dynamicLevelGfx, this.reeds, player.x, player.y, player.vx, elapsed, dt);
    }

    // Water-Mirror Shrine (Nano Banana 3 Painted Crystal Lotus Altar!)
    if (room.shrine && !this.debug.hideBackground && !room.isGym) {
      const sx = room.shrine.x;
      const sy = room.shrine.y;
      const pulse = 0.94 + 0.06 * Math.sin(elapsed * 2.6);
      const lotusTex = this.textures.get('prop_shrine_lotus');
      if (lotusTex) {
        this.shrineSprite.visible = true;
        this.shrineSprite.texture = lotusTex;
        const sc = 86 / Math.max(1, lotusTex.width);
        this.shrineSprite.scale.set(sc * pulse, sc * (1.02 - (pulse - 0.94)));
        this.shrineSprite.position.set(sx, sy + 2);
      } else {
        this.shrineSprite.visible = false;
        this.dynamicLevelGfx.ellipse(sx, sy - 1, 56 * pulse, 9).fill({ color: 0x9cf5ee, alpha: 0.28 });
      }
      if (!this.debug.hideParticles) vfx.pushGlow(sx, sy - 16, 94 * pulse, 0x8ef5e8, 0.44);
    } else {
      this.shrineSprite.visible = false;
    }

    // Resonant Flower Buds (Nano Banana 3 Painted Lotus Buds — clean 3-button proximity ring, NO clutter tether!)
    const activeMedIds = new Set<string>();
    for (const m of mediums) {
      activeMedIds.add(m.id);
      const distP = Math.hypot(m.x - player.x, m.y - (player.y - 20));
      const inRange = distP < 168;
      const isAiming = echo.aiming && (echo.tetheredId === m.id || echo.secondaryTetherId === m.id);
      const bob = Math.sin(elapsed * 3.0 + m.x * 0.03) * 4.5;
      const my = m.y + bob;
      const col =
        m.kind === 'scar'
          ? 0xffffff
          : m.kind === 'mirror'
            ? 0xd69eff
            : m.kind === 'husk'
              ? 0xffe48a
              : 0x96f7e0;

      if (inRange) {
        // Gentle inviting resonance ring signaling instant Space / J / Shift bounce!
        const rr = 28 + Math.sin(elapsed * 6.5) * 3.5;
        this.dynamicLevelGfx.circle(m.x, my, rr).stroke({ width: 2.2, color: 0xbefcf5, alpha: 0.78 });
      }
      if (isAiming) {
        const arrowLen = 84;
        const tipX = m.x + echo.aimDirX * arrowLen;
        const tipY = my + echo.aimDirY * arrowLen;
        this.dynamicLevelGfx
          .moveTo(m.x, my)
          .lineTo(tipX, tipY)
          .stroke({ width: 4, color: 0xffe894, alpha: 0.92, cap: 'round' });
      }

      const budTex = this.textures.get('prop_flower_bud');
      let msp = this.mediumSprites.get(m.id);
      if (budTex && !this.debug.hideBackground && !room.isGym) {
        if (!msp) {
          msp = new PIXI.Sprite(budTex);
          msp.anchor.set(0.5);
          this.propSpriteLayer.addChild(msp);
          this.mediumSprites.set(m.id, msp);
        }
        msp.visible = true;
        const baseScale = 46 / Math.max(1, budTex.height);
        const swell = (inRange ? 1.16 : 1) + m.pulse * 0.25 + Math.sin(elapsed * 3.6 + m.x) * 0.04;
        msp.scale.set(baseScale * swell);
        msp.position.set(m.x, my);
        msp.alpha = m.cooldown > 0 ? 0.45 : 1;
        msp.tint = m.kind === 'mirror' ? 0xe4c2ff : m.kind === 'husk' ? 0xfff0b8 : 0xffffff;
      } else {
        if (msp) msp.visible = false;
        this.dynamicLevelGfx
          .poly([m.x, my - 13, m.x + 9, my - 2, m.x, my + 12, m.x - 9, my - 2])
          .fill({ color: col, alpha: m.cooldown > 0 ? 0.35 : 0.88 });
      }

      if (m.bellPitch !== undefined) {
        const br = 12 + m.pulse * 14;
        this.dynamicLevelGfx
          .moveTo(m.x - br, my - 22)
          .arc(m.x, my - 22, br, Math.PI, Math.PI * 2)
          .stroke({ width: 1.8, color: 0xffe89e, alpha: 0.65 + m.pulse * 0.35 });
      }
      if (!this.debug.hideParticles) vfx.pushGlow(m.x, my, 52 + m.pulse * 40, col, inRange ? 0.58 : 0.34);
    }
    for (const [id, sp] of this.mediumSprites) {
      if (!activeMedIds.has(id)) sp.visible = false;
    }

    // Active Echo Replays (Wide 140px solid glowing springboard, bright directional stream, shockwaves!)
    for (const rep of echo.replays) {
      const alpha = Math.min(1, (rep.life / rep.maxLife) * 2.4);
      if (rep.kind === 'jump' || rep.kind === 'dash') {
        const py = rep.y + rep.currentOffsetY + 6;
        // Solid wide glowing whale-back springboard (140px wide, unmistakable landing & bounce surface!)
        this.dynamicLevelGfx
          .moveTo(rep.x - 70, py + 12)
          .quadraticCurveTo(rep.x, py - 14, rep.x + 70, py + 12)
          .lineTo(rep.x + 56, py + 22)
          .quadraticCurveTo(rep.x, py + 4, rep.x - 56, py + 22)
          .closePath()
          .fill({ color: domColor, alpha: 0.42 * alpha });
        this.dynamicLevelGfx
          .moveTo(rep.x - 68, py + 10)
          .quadraticCurveTo(rep.x, py - 12, rep.x + 68, py + 10)
          .stroke({ width: 5, color: 0xffffff, alpha: 0.96 * alpha, cap: 'round' });
        // Animated upward bounce chevrons above springboard
        const liftBob = (elapsed * 28) % 16;
        this.dynamicLevelGfx
          .moveTo(rep.x - 10, py - 10 - liftBob)
          .lineTo(rep.x, py - 20 - liftBob)
          .lineTo(rep.x + 10, py - 10 - liftBob)
          .stroke({ width: 2.2, color: 0xffffff, alpha: 0.75 * alpha, cap: 'round' });
        if (rep.kind === 'dash') {
          const ex = rep.x + rep.dirX * rep.streamLen;
          this.dynamicLevelGfx.moveTo(rep.x, py).lineTo(ex, py).stroke({ width: 10, color: domColor, alpha: 0.45 * alpha, cap: 'round' });
        }
        if (!this.debug.hideParticles) vfx.pushGlow(rep.x, py, 86, domColor, 0.55 * alpha);
      } else {
        this.dynamicLevelGfx.circle(rep.x, rep.y, rep.waveRadius).stroke({ width: 3.5, color: domColor, alpha: 0.85 * alpha });
        this.dynamicLevelGfx.circle(rep.x, rep.y, rep.waveRadius * 0.72).stroke({ width: 1.5, color: 0xffffff, alpha: 0.65 * alpha });
      }
    }

    // Pickups (Nano Banana 3 Painted Collectibles — zero geometric diamonds/circles!)
    const activePickIds = new Set<string>();
    for (const pk of room.pickups) {
      if (collectedIds.has(pk.id)) continue;
      activePickIds.add(pk.id);
      const py = pk.y + Math.sin(elapsed * 3.3 + pk.x * 0.04) * 5;
      const texKey =
        pk.kind === 'ability'
          ? 'prop_ability_relic'
          : pk.kind === 'tablet'
            ? 'prop_memory_tablet'
            : pk.kind === 'vital_dew'
              ? 'prop_vital_dew'
              : 'prop_seed_husk';
      const targetSz = pk.kind === 'ability' ? 52 : pk.kind === 'tablet' ? 54 : pk.kind === 'vital_dew' ? 32 : 28;
      const glowCol = pk.kind === 'ability' || pk.kind === 'tablet' ? 0xffe694 : pk.kind === 'vital_dew' ? 0x56f2b8 : 0xa6f7ff;
      const tex = this.textures.get(texKey);
      let psp = this.pickupSprites.get(pk.id);

      if (tex && !this.debug.hideBackground && !room.isGym) {
        if (!psp) {
          psp = new PIXI.Sprite(tex);
          psp.anchor.set(0.5, pk.kind === 'tablet' ? 0.78 : 0.5);
          this.propSpriteLayer.addChild(psp);
          this.pickupSprites.set(pk.id, psp);
        }
        psp.visible = true;
        const sc = targetSz / Math.max(1, tex.height);
        const pulse = 1 + 0.06 * Math.sin(elapsed * 4.2 + pk.x);
        psp.scale.set(sc * pulse);
        psp.position.set(pk.x, pk.kind === 'tablet' ? pk.y + 8 : py);
        if (pk.kind === 'ability') {
          psp.rotation = Math.sin(elapsed * 1.6) * 0.14;
        }
        if (!this.debug.hideParticles) vfx.pushGlow(pk.x, py, targetSz * 1.45, glowCol, pk.kind === 'ability' ? 0.56 : 0.36);
      } else {
        if (psp) psp.visible = false;
        this.dynamicLevelGfx.ellipse(pk.x, py, 6, 8.5).fill({ color: glowCol, alpha: 0.92 });
      }
    }
    for (const [id, sp] of this.pickupSprites) {
      if (!activePickIds.has(id)) sp.visible = false;
    }

    // Layer 5: Entities (Painted Nano Banana 3 Enemies & Bosses, Waves, Final Young Seed, and Hero)
    this.entityGfx.clear();

    // Update clean glass-pill in-world tutorial hints (hidden on mobile/small screens to keep viewport clear!)
    const compactMobileView = isTouchUser || viewW < 960 || viewH < 540;
    this.worldHintLayer.visible = !compactMobileView;
    if (!compactMobileView) for (const h of this.worldHints) {
      const hidden = Boolean(this.debug.hideBackground || (h.hideWhen && h.hideWhen(player, enemies)));
      let desiredLabel = isTouchUser ? h.touchLabel : h.pcLabel;
      if (!isTouchUser && activeDevice !== 'keyboard' && activeDevice !== 'touch') {
        const gJump = activeDevice === 'playstation' ? '✕' : activeDevice === 'nintendo' ? 'B' : 'A';
        const gDash = activeDevice === 'playstation' ? '○/R2' : activeDevice === 'nintendo' ? 'A/ZR' : 'B/RT';
        const gAtk = activeDevice === 'playstation' ? '□' : activeDevice === 'nintendo' ? 'Y' : 'X';
        const gBash = activeDevice === 'playstation' ? 'R1' : activeDevice === 'nintendo' ? 'R' : 'RB';
        desiredLabel = desiredLabel
          .replace(/← →/g, 'LS/십자키')
          .replace(/Space/g, gJump)
          .replace(/Shift/g, gDash)
          .replace(/\bJ\b/g, gAtk)
          .replace(/\bF\b/g, gBash);
      }
      if (h.text.text !== desiredLabel) {
        h.text.text = desiredLabel;
      }
      const pw = Math.max(120, h.text.width + 26);
      const ph = 28;
      h.bg.clear();
      h.bg
        .roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 14)
        .fill({ color: 0x04101c, alpha: 0.62 })
        .stroke({ width: 1, color: 0x9cf0e6, alpha: 0.34 });
      const targetA = hidden ? 0 : 0.88;
      h.holder.alpha += (targetA - h.holder.alpha) * Math.min(1, dt * 6);
      h.holder.y = h.y + Math.sin(elapsed * 1.8) * 2.5;
      h.holder.visible = h.holder.alpha > 0.02;
    }

    // Track live enemy sprites so dead ones hide immediately
    const aliveIds = new Set<string>();
    for (const e of enemies) {
      if (e.dead) continue;
      aliveIds.add(e.id);
      const tele = e.telegraphT > 0;
      const flash = e.hitFlash > 0;
      const squash = tele ? 0.82 : e.shellIndentT > 0 ? 0.76 : 1;
      const stretch = tele ? 1.18 : e.shellIndentT > 0 ? 1.2 : 1;

      let sp = this.enemySprites.get(e.id);
      if (!sp) {
        sp = new PIXI.Sprite();
        sp.anchor.set(0.5, e.flying ? 0.5 : 0.88);
        this.enemySpriteLayer.addChild(sp);
        this.enemySprites.set(e.id, sp);
      }

      let tex: PIXI.Texture | undefined;
      let targetH = 56;
      if (e.kind === 'shell_beetle' && this.beetleFrames.length === 4) {
        const frameIdx =
          e.shellIndentT > 0
            ? 3
            : tele
              ? 2
              : Math.floor(elapsed * 7 + e.stateT) % 2;
        tex = this.beetleFrames[frameIdx];
        targetH = 62;
      } else {
        const keyMap: Record<string, [string, number]> = {
          damselfly: ['en_damselfly', 58],
          absorber_eel: ['en_absorber_eel', 58],
          noise_swarm: ['en_noise_swarm', 68],
          mirage_bird: ['en_mirage_bird', 76],
          bandwidth_kiln: ['en_bandwidth_kiln', 78],
          shadow_calc: ['en_shadow_calc', 72],
        };
        const spec = keyMap[e.kind];
        if (spec) {
          tex = this.textures.get(spec[0]);
          targetH = spec[1];
        }
      }

      if (tex && !this.debug.hideBackground) {
        sp.visible = true;
        sp.texture = tex;
        const sc = targetH / Math.max(1, tex.height);
        const bobY = e.flying ? Math.sin(elapsed * 8 + e.stateT) * 5 : 0;
        // Tactile hit-vibration shake ("멈칫-부르르!") during flash/stagger so hits feel razor-crunchy!
        const hitVibX = flash ? Math.sin(elapsed * 145 + e.x) * 4.5 : 0;
        const hitVibY = flash ? Math.cos(elapsed * 130 + e.y) * 2.5 : 0;
        sp.position.set(e.x + hitVibX, (e.flying ? e.y + bobY : e.y + e.h * 0.54) + hitVibY);
        sp.scale.set(sc * e.dir * stretch, sc * squash);
        sp.rotation = e.flying ? Math.max(-0.24, Math.min(0.24, e.vx * 0.0008)) : 0;
        // Biome ambient grading unifies enemy palette into the room's air (zero white sticker paste-on!)
        sp.tint = tele ? 0xffb27d : e.exposedT > 0 ? 0xd8fbff : pal.unitTint;
        sp.filters = flash ? this.hitFlashFilters : null;
        // Dynamic height-attenuated soft contact shadow directly on the supporting ledge below!
        const shadowFloorY = this.findFloorYBelow(e.x, e.y, platforms, worldFlags, room.height);
        const hAbove = Math.max(0, shadowFloorY - (e.y + e.h * 0.45));
        if (hAbove < 240) {
          const atten = Math.max(0.15, 1 - hAbove / 240);
          const sw = e.w * (0.52 + atten * 0.34);
          this.entityGfx.ellipse(e.x, shadowFloorY + 2, sw * 1.35, 6.5 * atten).fill({ color: pal.vignetteCol, alpha: 0.28 * atten });
          this.entityGfx.ellipse(e.x, shadowFloorY + 1, sw * 0.78, 3.8 * atten).fill({ color: 0x02060c, alpha: 0.52 * atten });
        }
        if (!this.debug.hideParticles) {
          // Soft ambient light-wrap behind unit to soften sprite border edges into background atmosphere!
          vfx.pushGlow(e.x, e.y, tele ? 76 : 56, tele ? 0xff8c48 : e.shellCracked ? 0x9cf8ff : pal.rimCol, tele ? 0.52 : 0.26);
        }
      } else {
        // White-box mode crisp silhouette
        sp.visible = false;
        this.entityGfx.ellipse(e.x, e.y, e.w * 0.5, e.h * 0.5).fill({ color: flash ? 0xffffff : tele ? 0xff9e75 : 0x26485a }).stroke({ width: 2, color: 0x9cf0e6 });
      }

      if (e.hp < e.maxHp) {
        const bw = 42;
        const by = e.y - targetH * 0.56 - 10;
        this.entityGfx.rect(e.x - bw * 0.5, by, bw, 4).fill({ color: 0x040914, alpha: 0.82 });
        this.entityGfx.rect(e.x - bw * 0.5, by, bw * Math.max(0, e.hp / e.maxHp), 4).fill({ color: 0x8ef5e4 });
      }

      // v7 Honest Tactical Telegraphs & Combat State Readability!
      if (tele) {
        const prog = 1 - Math.max(0, e.telegraphT / Math.max(0.05, e.telegraphDur));
        if (e.kind === 'damselfly') {
          // Aim-locked dive sightline + contracting lock reticle!
          this.entityGfx
            .moveTo(e.x, e.y)
            .lineTo(e.aimX, e.aimY)
            .stroke({ width: 1.8 + prog * 1.4, color: 0xffa875, alpha: 0.45 + prog * 0.42 });
          this.entityGfx
            .circle(e.aimX, e.aimY, 22 - prog * 12)
            .stroke({ width: 2, color: 0xffe48a, alpha: 0.55 + prog * 0.35 });
        } else if (e.kind === 'shell_beetle') {
          // Ground charge rush line ahead
          this.entityGfx
            .moveTo(e.x + e.dir * 18, e.y + 4)
            .lineTo(e.x + e.dir * (65 + prog * 115), e.y + 4)
            .stroke({ width: 3, color: 0xffb275, alpha: 0.5 + prog * 0.35, cap: 'round' });
        } else if (e.kind === 'absorber_eel' || e.kind === 'mirage_bird') {
          // Glowing golden charge core signaling incoming Parryable Golden Orb!
          const pr = 8 + Math.sin(elapsed * 22) * 2.5 + prog * 6;
          this.entityGfx.circle(e.x + e.dir * 16, e.y, pr).stroke({ width: 2.2, color: 0xffe870, alpha: 0.85 });
        } else if (e.kind === 'bandwidth_kiln') {
          // Ground shockwave warning brackets on both sides
          this.entityGfx
            .moveTo(e.x - 54, e.y + e.h * 0.44)
            .lineTo(e.x + 54, e.y + e.h * 0.44)
            .stroke({ width: 3.5, color: 0xff9d5c, alpha: 0.55 + prog * 0.4 });
        } else if (e.kind === 'shadow_calc') {
          // Vertical sky-pillar target beam lock
          this.entityGfx
            .moveTo(e.aimX, 40)
            .lineTo(e.aimX, room.height - 140)
            .stroke({ width: 1.5, color: 0xc8a4ff, alpha: 0.35 + prog * 0.35 });
        }
      }

      // Shell Beetle active frontal armor crescent (visually communicates: bounce front / pogo ↓+J or dash behind!)
      if (e.frontGuard && !e.shellCracked) {
        const ga = e.dir > 0 ? -0.95 : Math.PI - 0.95;
        const gb = e.dir > 0 ? 0.95 : Math.PI + 0.95;
        const gr = 28;
        this.entityGfx
          .moveTo(e.x + Math.cos(ga) * gr, e.y + Math.sin(ga) * gr)
          .arc(e.x, e.y, gr, ga, gb)
          .stroke({ width: 4.5, color: 0xffe48a, alpha: 0.84, cap: 'round' });
      }

      // Exposed recovery window aura (1.4x COUNTER opening after dodging dive/lunge!)
      if (e.exposedT > 0) {
        const pulse = 24 + Math.sin(elapsed * 24) * 3.5;
        this.entityGfx
          .circle(e.x, e.y, pulse)
          .stroke({ width: 2.4, color: 0xffe875, alpha: 0.85 });
      }
    }
    for (const [id, sp] of this.enemySprites) {
      if (!aliveIds.has(id)) sp.visible = false;
    }

    // Boss (Majestic Painted Nano Banana 3 Boss Sprite + Articulated Rigging + Bespoke Act 1~7 Mechanics!)
    if (boss && !boss.dead && boss.engaged) {
      this.renderBossV2(boss, elapsed, vfx, room.width, room.height, pal);
    } else {
      this.bossSprite.visible = false;
      for (const sp of this.bossDecoyPool) sp.visible = false;
    }

    // Enemy projectiles: Golden Parryable Orbs, Ground Shockwaves, Parabolic Scales & Telegraphed Sky Pillars!
    const floorY = room.height - 140;
    for (const eb of enemyBolts) {
      // 1. Telegraphed Vertical Sky-Beam Pillar
      if (eb.pillarDelayT !== undefined) {
        const pw = eb.pillarWidth ?? 50;
        if (eb.pillarDelayT > 0) {
          const warnPulse = 0.45 + 0.35 * Math.sin(elapsed * 26);
          this.entityGfx
            .moveTo(eb.x, 30)
            .lineTo(eb.x, floorY)
            .stroke({ width: 2.2, color: eb.color, alpha: warnPulse });
          this.entityGfx
            .ellipse(eb.x, floorY - 4, pw * 0.55, 8)
            .fill({ color: eb.color, alpha: 0.2 })
            .stroke({ width: 2, color: 0xffffff, alpha: 0.75 });
        } else {
          // Blazing active sky-beam column!
          this.entityGfx.rect(eb.x - pw * 0.5, 0, pw, floorY + 6).fill({ color: eb.color, alpha: 0.44 });
          this.entityGfx.rect(eb.x - pw * 0.22, 0, pw * 0.44, floorY + 6).fill({ color: 0xffffff, alpha: 0.88 });
          this.entityGfx.ellipse(eb.x, floorY - 2, pw * 0.7, 10).fill({ color: 0xffffff, alpha: 0.82 });
          if (!this.debug.hideParticles) vfx.pushGlow(eb.x, floorY - 24, pw * 2.2, eb.color, 0.7);
        }
        continue;
      }

      // 2a. Multi-Layered Painterly Ori Tidal Surge Wave (layered curl + inner swell + foam spray, NOT a flat fin!)
      if (eb.tallWave) {
        const dir = eb.vx >= 0 ? 1 : -1;
        const h = 92;
        const w = 54;
        const bx = eb.x;
        const by = eb.y + 46;
        const crestPulse = Math.sin(elapsed * 16 + bx * 0.04) * 5;
        // Deep water base swell
        this.entityGfx
          .moveTo(bx - dir * w * 1.45, by)
          .quadraticCurveTo(bx - dir * w * 0.5, by - h * 0.65, bx + dir * w * 0.35, by - h * 0.85)
          .quadraticCurveTo(bx + dir * w * 0.9, by - h * 0.45, bx + dir * w * 0.85, by)
          .closePath()
          .fill({ color: 0x0a384e, alpha: 0.72 });
        // Mid bioluminescent crest body
        this.entityGfx
          .moveTo(bx - dir * w * 1.05, by)
          .quadraticCurveTo(bx - dir * w * 0.25, by - h * 0.88, bx + dir * (w * 0.88 + crestPulse), by - h)
          .quadraticCurveTo(bx + dir * (w * 0.18), by - h * 0.56, bx + dir * w * 0.62, by)
          .closePath()
          .fill({ color: eb.color, alpha: 0.66 });
        // Layered white foam curl + forward spray beads
        this.entityGfx
          .moveTo(bx - dir * w * 0.55, by - 6)
          .quadraticCurveTo(bx + dir * 2, by - h * 0.78, bx + dir * (w * 0.84 + crestPulse), by - h)
          .stroke({ width: 4.0, color: 0xeaffff, alpha: 0.92, cap: 'round' });
        this.entityGfx
          .moveTo(bx - dir * w * 0.9, by - 4)
          .quadraticCurveTo(bx - dir * w * 0.2, by - h * 0.5, bx + dir * w * 0.32, by - h * 0.68)
          .stroke({ width: 2.2, color: 0xaef8ff, alpha: 0.62, cap: 'round' });
        for (let d = 0; d < 4; d++) {
          const sx = bx + dir * (w * 0.55 + d * 11 + crestPulse * 0.5);
          const sy = by - h * (0.84 - d * 0.14) + Math.sin(elapsed * 22 + d * 2) * 5;
          this.entityGfx.circle(sx, sy, 3.4 - d * 0.5).fill({ color: 0xffffff, alpha: 0.85 });
        }
        if (!this.debug.hideParticles) {
          vfx.pushGlow(bx, by - h * 0.45, 118, eb.color, 0.54);
        }
        continue;
      }

      // 2b. Low Jumpable Ground Shockwave Crest
      if (eb.groundWave) {
        const dir = eb.vx >= 0 ? 1 : -1;
        const r = eb.radius;
        this.entityGfx
          .moveTo(eb.x - dir * r * 1.4, eb.y + 8)
          .quadraticCurveTo(eb.x + dir * r * 0.3, eb.y - r * 1.85, eb.x + dir * r * 1.15, eb.y + 8)
          .closePath()
          .fill({ color: eb.color, alpha: 0.78 })
          .stroke({ width: 2.2, color: 0xffffff, alpha: 0.92 });
        if (!this.debug.hideParticles) vfx.pushGlow(eb.x, eb.y - 6, r * 2.6, eb.color, 0.45);
        continue;
      }

      // 3. Reflected Counter Comet (blazing homing return bolt!)
      if (eb.reflected) {
        const col = eb.parryable ? 0xffe875 : 0x80ffcb;
        const speed = Math.hypot(eb.vx, eb.vy) || 1;
        const tx = eb.x - (eb.vx / speed) * 34;
        const ty = eb.y - (eb.vy / speed) * 34;
        this.entityGfx.moveTo(tx, ty).lineTo(eb.x, eb.y).stroke({ width: eb.radius * 0.9, color: col, alpha: 0.55, cap: 'round' });
        this.entityGfx.circle(eb.x, eb.y, eb.radius).fill({ color: col, alpha: 0.95 });
        this.entityGfx.circle(eb.x, eb.y, eb.radius * 0.52).fill({ color: 0xffffff });
        if (!this.debug.hideParticles) vfx.pushGlow(eb.x, eb.y, eb.radius * 3.4, col, 0.75);
        continue;
      }

      // 4. PARRYABLE GOLDEN ORB (unmistakable radiant gold halo + rotating 4-point star glint!)
      if (eb.parryable) {
        const pulse = 1 + 0.18 * Math.sin(elapsed * 20);
        const r = eb.radius * pulse;
        const rot = elapsed * 5.2;
        this.entityGfx.circle(eb.x, eb.y, r * 1.55).stroke({ width: 2.4, color: 0xffe870, alpha: 0.78 });
        this.entityGfx.circle(eb.x, eb.y, r).fill({ color: 0xffd84a, alpha: 0.94 });
        this.entityGfx.circle(eb.x, eb.y, r * 0.54).fill({ color: 0xffffff });
        // Rotating crisp star glint cross
        for (let k = 0; k < 2; k++) {
          const a = rot + (k * Math.PI) * 0.5;
          const gl = r * 1.95;
          this.entityGfx
            .moveTo(eb.x - Math.cos(a) * gl, eb.y - Math.sin(a) * gl)
            .lineTo(eb.x + Math.cos(a) * gl, eb.y + Math.sin(a) * gl)
            .stroke({ width: 2, color: 0xfff8cc, alpha: 0.92, cap: 'round' });
        }
        if (!this.debug.hideParticles) vfx.pushGlow(eb.x, eb.y, r * 3.2, 0xffe46b, 0.72);
        continue;
      }

      // 5. Standard Hostile Orb / Parabolic Whale Scale
      this.entityGfx.circle(eb.x, eb.y, eb.radius).fill({ color: eb.color, alpha: 0.88 });
      this.entityGfx.circle(eb.x, eb.y, eb.radius * 0.45).fill({ color: 0xffffff });
      if (!this.debug.hideParticles) vfx.pushGlow(eb.x, eb.y, eb.radius * 2.2, eb.color, 0.36);
    }

    // Player Common Light Pulse Waves & Delayed Claude Zones
    for (const pw of playerWaves) {
      const alpha = Math.min(1, (pw.life / pw.maxLife) * 1.8);
      if (pw.delayedZone) {
        const armed = (pw.armedT ?? 0) <= 0;
        this.entityGfx.circle(pw.x, pw.y, pw.radius).stroke({ width: armed ? 3.2 : 1.6, color: pw.color, alpha: 0.85 * alpha });
        this.entityGfx.circle(pw.x, pw.y, pw.radius * (armed ? 0.55 : 0.25)).fill({ color: pw.color, alpha: (armed ? 0.24 : 0.1) * alpha });
      } else {
        this.entityGfx.circle(pw.x, pw.y, pw.radius).fill({ color: pw.color, alpha: 0.55 * alpha });
        this.entityGfx.circle(pw.x, pw.y, pw.radius * 0.5).fill({ color: 0xffffff, alpha: 0.92 * alpha });
      }
      if (!this.debug.hideParticles) vfx.pushGlow(pw.x, pw.y, pw.radius * 2.4, pw.color, 0.42 * alpha);
    }

    // Final 15 seconds: The tiny 1 B young seed leaping from the opposite side for the grown player to catch!
    if (finalYoungSeed && finalYoungSeed.active) {
      this.entityGfx.circle(finalYoungSeed.x, finalYoungSeed.y, 13).fill({ color: 0xaef7ff, alpha: 0.35 });
      this.entityGfx.circle(finalYoungSeed.x, finalYoungSeed.y, 7.5).fill({ color: 0xffffff });
      if (!this.debug.hideParticles) vfx.pushGlow(finalYoungSeed.x, finalYoungSeed.y, 58, 0xb8fbff, 0.72);
    }

    // Player Character across all 7 Developmental Tiers (Tier 0-3 = Pure Flowing Liquid Light; Tier 4-6 = Painterly Awakened!)
    const playerFloorY = this.findFloorYBelow(player.x, player.y, platforms, worldFlags, room.height);
    if (unknownBoss && !unknownBoss.dead) {
      this.drawUnknownBoss(unknownBoss, elapsed, vfx);
    }
    if (aiVisual && aiVisual.ready && !this.debug.hideBackground) {
      this.drawAiMindProjections(player, aiVisual, elapsed, domColor, vfx);
    }
    this.renderPlayerV2(player, echo, elapsed, dt, domColor, vfx, pal, playerFloorY);
    if (healRatio > 0.01) {
      const hr = 42 - healRatio * 18;
      this.entityGfx.circle(player.x, player.y - 22, hr).stroke({ width: 3, color: 0x7effc6, alpha: 0.55 + healRatio * 0.4 });
      this.entityGfx.circle(player.x, player.y - 22, 14 + healRatio * 18).fill({ color: 0x7effc6, alpha: 0.14 + healRatio * 0.16 });
      if (!this.debug.hideParticles) vfx.pushGlow(player.x, player.y - 22, 82, 0x7effc6, 0.55 + healRatio * 0.35);
    }

    // TRUE ORI BASH SLINGSHOT 360° GIANT COMPASS ARROW (hollow center so Orb & Player stay 100% clear!)
    if (bashVisual) {
      const { anchorX: ax, anchorY: ay, aimX, aimY, holdFrac } = bashVisual;
      const remArc = Math.max(0.05, 1 - holdFrac) * Math.PI * 2;
      // Crisp HOLLOW lock-on ring + remaining freeze-time radial meter (zero obscuring center disc!)
      this.overEntityGfx.circle(ax, ay, 28).stroke({ width: 1.8, color: 0x9cf8ee, alpha: 0.85 });
      this.overEntityGfx
        .moveTo(ax + Math.cos(-Math.PI * 0.5) * 35, ay + Math.sin(-Math.PI * 0.5) * 35)
        .arc(ax, ay, 35, -Math.PI * 0.5, -Math.PI * 0.5 + remArc)
        .stroke({ width: 3.8, color: 0xffe885, alpha: 0.96, cap: 'round' });

      // Primary Player Launch Arrow (LONG 128px twin-feathered cyan-white pointer — unmistakable from Return Arrow!)
      const launchLen = 128;
      const lx = ax + aimX * launchLen;
      const ly = ay + aimY * launchLen;
      const pxPerp = -aimY;
      const pyPerp = aimX;
      this.overEntityGfx
        .moveTo(ax + aimX * 32, ay + aimY * 32)
        .lineTo(lx, ly)
        .stroke({ width: 7.5, color: 0x62f4ff, alpha: 0.62, cap: 'round' });
      this.overEntityGfx
        .moveTo(ax + aimX * 32, ay + aimY * 32)
        .lineTo(lx, ly)
        .stroke({ width: 3.2, color: 0xffffff, alpha: 0.98, cap: 'round' });
      // Winged primary launch head + chevron feather for instant grayscale readability
      this.overEntityGfx
        .poly([
          lx + aimX * 18,
          ly + aimY * 18,
          lx - aimX * 14 + pxPerp * 18,
          ly - aimY * 14 + pyPerp * 18,
          lx - aimX * 4,
          ly - aimY * 4,
          lx - aimX * 14 - pxPerp * 18,
          ly - aimY * 14 - pyPerp * 18,
        ])
        .fill({ color: 0xffffff, alpha: 0.98 })
        .stroke({ width: 2, color: 0x62f4ff, alpha: 0.95 });

      // Opposite Slingshot Return Arrow (compact 84px dashed/diamond golden vector!)
      const retLen = 84;
      const rx = ax - aimX * retLen;
      const ry = ay - aimY * retLen;
      this.overEntityGfx
        .moveTo(ax - aimX * 32, ay - aimY * 32)
        .lineTo(rx, ry)
        .stroke({ width: 4.5, color: 0xffd862, alpha: 0.88, cap: 'round' });
      this.overEntityGfx
        .poly([
          rx - aimX * 14,
          ry - aimY * 14,
          rx + pxPerp * 10,
          ry + pyPerp * 10,
          rx + aimX * 10,
          ry + aimY * 10,
          rx - pxPerp * 10,
          ry - pyPerp * 10,
        ])
        .fill({ color: 0xffe875, alpha: 0.96 });

      if (!this.debug.hideParticles) {
        vfx.pushGlow(ax, ay, 82, 0x7ef8ff, 0.56);
        vfx.pushGlow(lx, ly, 58, 0xffffff, 0.56);
      }
    }

    // Layer 6: Foreground 1.24x Soft-Focus Framing + Smooth Photographic Radial Vignette (sandwiches units INSIDE world air!)
    this.fgGfx.clear();
    this.flashGfx.clear();
    this.fgVignetteSprite.visible = !this.debug.hideBackground && !room.isGym;
    if (!this.debug.hideBackground && !room.isGym) {
      // Smooth continuous radial lens vignette (ZERO straight rectangular border seams!)
      this.fgVignetteSprite.width = viewW;
      this.fgVignetteSprite.height = viewH;
      this.fgVignetteSprite.tint = pal.vignetteCol;
      this.fgVignetteSprite.alpha = bossStorm ? 0.78 : 0.62;
      // Subtle atmospheric air-wash in FRONT of sprites so units never feel pasted on top!
      this.fgGfx.rect(0, 0, viewW, viewH).fill({ color: pal.hazeCol, alpha: 0.05 });

      // Soft out-of-focus foreground bokeh dust motes drifting across the foreground lens plane!
      if (!this.debug.hideParticles) {
        const bSpan = viewW + 240;
        for (let i = 0; i < 10; i++) {
          const bx = (((i * 217 - camX * 1.32 + Math.sin(elapsed * 0.6 + i * 1.9) * 32) % bSpan) + bSpan) % bSpan - 120;
          const by = (((i * 131 - elapsed * (10 + (i % 4) * 5) - camY * 0.25) % (viewH + 120)) + (viewH + 120)) % (viewH + 120) - 60;
          const br = 4.5 + (i % 4) * 3.2;
          this.fgGfx.circle(bx, by, br).fill({ color: pal.rimCol, alpha: 0.075 + 0.035 * Math.sin(elapsed * 1.4 + i) });
        }
      }

      // Soft hanging foreground silhouette vines drifting faster than world camera (1.24x depth parallax!)
      const span = viewW + 320;
      for (let i = 0; i < 6; i++) {
        const vx = (((i * 290 - camX * 1.24) % span) + span) % span - 140;
        const vh = 48 + (i % 3) * 28;
        const sway = Math.sin(elapsed * 1.3 + i * 1.7) * 9;
        this.fgGfx
          .moveTo(vx, -6)
          .quadraticCurveTo(vx + sway * 0.6, vh * 0.55, vx + sway, vh)
          .stroke({ width: 2.6 + (i % 2) * 1.2, color: pal.vignetteCol, alpha: 0.42, cap: 'round' });
        this.fgGfx
          .moveTo(vx + sway * 0.7, vh * 0.68)
          .quadraticCurveTo(vx + sway + 10, vh * 0.78, vx + sway + 3, vh + 4)
          .quadraticCurveTo(vx + sway - 5, vh * 0.82, vx + sway * 0.7, vh * 0.68)
          .fill({ color: pal.vignetteCol, alpha: 0.42 });
      }
      // Subtle lower silhouette corner fronds grounding foreground depth
      for (let i = 0; i < 5; i++) {
        const bx = (((i * 360 + 90 - camX * 1.28) % span) + span) % span - 140;
        const bh = 36 + (i % 3) * 20;
        this.fgGfx
          .moveTo(bx - 22, viewH + 4)
          .quadraticCurveTo(bx - 4, viewH - bh, bx + 18, viewH + 4)
          .closePath()
          .fill({ color: pal.vignetteCol, alpha: 0.46 });
      }
    }

    // Phase 2/3 Boss Arena Environmental Storm Streaks (diagonal driving wind/sparks/rain!)
    if (bossStorm && !this.debug.hideParticles) {
      const stormCol =
        room.biome === 4 ? 0xffa65c : room.biome === 5 ? 0xd0a2ff : room.biome === 7 ? 0xffd888 : 0x8ef8f0;
      const streakSpeed = boss!.phase >= 3 ? 1150 : 880;
      const streakCount = boss!.phase >= 3 ? 52 : 42;
      for (let i = 0; i < streakCount; i++) {
        const seed = i * 97.31;
        const sx = (((seed * 13 - elapsed * streakSpeed * (0.82 + (i % 5) * 0.12)) % (viewW + 260)) + (viewW + 260)) % (viewW + 260) - 130;
        const sy = (((seed * 7.7 + elapsed * streakSpeed * 0.56 * (0.85 + (i % 4) * 0.11)) % (viewH + 220)) + (viewH + 220)) % (viewH + 220) - 110;
        const len = 36 + (i % 4) * 18;
        this.fgGfx
          .moveTo(sx, sy)
          .lineTo(sx - len * 0.78, sy + len * 0.48)
          .stroke({ width: 1.4 + (i % 2) * 0.8, color: stormCol, alpha: 0.24 + (i % 3) * 0.08, cap: 'round' });
      }
    }

    // Subtle dim backdrop during Ori Bash 0.07x time-freeze so slingshot compass pops cleanly
    if (bashVisual) {
      this.flashGfx.rect(0, 0, viewW, viewH).fill({ color: 0x030c18, alpha: 0.26 });
    }

    // Radial Impact Speed-Lines (Bash launch, Meteor Spirit Smash, Boss Phase Roar, Parry!)
    if (speedLineT > 0.01 && !this.debug.hideParticles) {
      const intensity = Math.min(1, speedLineT / 0.22);
      const cx = viewW * 0.5;
      const cy = viewH * 0.5;
      const outerR = Math.hypot(cx, cy) * 1.06;
      const innerR = outerR * (0.76 - intensity * 0.08);
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.07;
        const r0 = innerR + (i % 4) * 28;
        this.flashGfx
          .moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)
          .lineTo(cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR)
          .stroke({
            width: 1.6 + (i % 3) * 0.9,
            color: i % 2 === 0 ? 0xffffff : 0x9cf8ff,
            alpha: intensity * (0.32 + (i % 3) * 0.1),
            cap: 'round',
          });
      }
    }

    if (vfx.screenFlashAlpha > 0.01) {
      this.flashGfx.rect(0, 0, viewW, viewH).fill({ color: vfx.screenFlashColor, alpha: vfx.screenFlashAlpha });
    }
    // Atmospheric Low-HP pulsing crimson edge vignette (<= 25% HP tension cue!)
    if (lowHpRatio > 0.01 && !this.debug.hideBackground) {
      const pulse = 0.55 + 0.45 * Math.sin(elapsed * 5.6);
      const a = Math.min(0.32, (0.12 + lowHpRatio * 0.2) * pulse);
      const edge = Math.max(22, Math.min(48, Math.min(viewW, viewH) * 0.045));
      this.flashGfx.rect(0, 0, viewW, edge).fill({ color: 0xc82442, alpha: a });
      this.flashGfx.rect(0, viewH - edge, viewW, edge).fill({ color: 0xc82442, alpha: a });
      this.flashGfx.rect(0, edge, edge, viewH - edge * 2).fill({ color: 0xc82442, alpha: a * 0.85 });
      this.flashGfx.rect(viewW - edge, edge, edge, viewH - edge * 2).fill({ color: 0xc82442, alpha: a * 0.85 });
    }
    // Theatrical Boss Intro Cinematic Letterbox Bars (smoothly slides in/out over 1.45s reveal!)
    if (cinemaFrac > 0.005) {
      const ease = 1 - Math.pow(1 - Math.min(1, cinemaFrac), 2.2);
      const barH = Math.round(Math.min(viewH * 0.115, 74) * ease);
      this.flashGfx.rect(0, 0, viewW, barH).fill({ color: 0x02060c, alpha: 0.96 });
      this.flashGfx.rect(0, viewH - barH, viewW, barH).fill({ color: 0x02060c, alpha: 0.96 });
      this.flashGfx.rect(0, barH - 1.5, viewW, 1.5).fill({ color: 0xffe49c, alpha: 0.38 * ease });
      this.flashGfx.rect(0, viewH - barH, viewW, 1.5).fill({ color: 0xffe49c, alpha: 0.38 * ease });
    }
    // Silky Ori-style mist crossfade when transitioning through room portals!
    if (roomFadeAlpha > 0.01) {
      this.flashGfx.rect(0, 0, viewW, viewH).fill({ color: 0x030a14, alpha: Math.min(1, roomFadeAlpha) });
    }
  }

  private renderPlayerV2(
    p: PlayerVisualV2,
    echo: EchoState,
    elapsed: number,
    dt: number,
    domColor: number,
    vfx: VfxSystem,
    pal: { bgTint: number; terrainTint: number; unitTint: number; hazeCol: number; rimCol: number; vignetteCol: number },
    playerFloorY: number
  ): void {
    // Dynamic height-attenuated soft contact shadow + bounced bioluminescent ground light!
    // Physically anchors the protagonist to the terrain even mid-jump so sprites never look pasted-on!
    const hAbove = Math.max(0, playerFloorY - p.y);
    if (hAbove < 280) {
      const atten = Math.max(0.14, 1 - hAbove / 280);
      const baseW = p.growthTier >= 4 ? 22 : 17;
      this.entityGfx.ellipse(p.x, playerFloorY + 2, baseW * (0.75 + atten * 0.55), 5.6 * atten).fill({ color: pal.vignetteCol, alpha: 0.34 * atten });
      this.entityGfx.ellipse(p.x, playerFloorY + 1, baseW * 0.72 * atten, 3.2 * atten).fill({ color: 0x02060c, alpha: 0.56 * atten });
      if (!this.debug.hideParticles) {
        this.entityGfx.ellipse(p.x, playerFloorY, baseW * 1.45 * atten, 4.4 * atten).fill({ color: domColor, alpha: 0.2 * atten });
      }
    }

    const blinkHide = p.invulnT > 0 && Math.floor(elapsed * 20) % 2 === 0;
    const isWallSlide = !p.onGround && (p.wallDir ?? 0) !== 0 && p.vy > 20;
    const isHeal = (p.healRatio ?? 0) > 0.01;
    const isHitRecoil = p.invulnT > 0.78;

    // Subtle wind-wake glow under gliding spirit/heroine (v12 sprites already paint true feathered wings!)
    if (p.gliding && !blinkHide) {
      const wingSpread = 24 + Math.sin(elapsed * 16) * 4;
      this.entityGfx
        .moveTo(p.x - wingSpread, p.y - 26)
        .quadraticCurveTo(p.x, p.y - 18, p.x + wingSpread, p.y - 26)
        .stroke({ width: 2.2, color: 0xbefaff, alpha: 0.48, cap: 'round' });
    }
    // Emerald Focus-Heal Aura Ring while channeling Heal!
    if (isHeal && !blinkHide) {
      const hr = p.healRatio ?? 0;
      this.entityGfx
        .ellipse(p.x, p.y - 22, 18 + hr * 10, 26 + hr * 7)
        .fill({ color: 0x56f5b0, alpha: 0.14 + hr * 0.16 })
        .stroke({ width: 2.2, color: 0x9cffd6, alpha: 0.68 + hr * 0.25 });
    }
    // Wall-slide friction aura line against the gripped cliff face!
    if (isWallSlide && !blinkHide) {
      const wx = p.x + (p.wallDir ?? 1) * 12;
      this.entityGfx
        .moveTo(wx, p.y - 34)
        .lineTo(wx, p.y - 6)
        .stroke({ width: 2.4, color: 0x9cf8ee, alpha: 0.72, cap: 'round' });
    }

    // Charge aura ring (instant visual cue when holding J for a long directional wave)
    if (p.chargeRatio > 0.15) {
      this.entityGfx.circle(p.x, p.y - 20, 18 + p.chargeRatio * 14).stroke({ width: 2, color: domColor, alpha: 0.75 });
    }

    // Tail knot indicator for Echo Imprint ("저장된 방향과 종류는 꼬리 끝 매듭으로 알아본다")
    const imp = echo.history[echo.selectedIndex] ?? echo.history[0];
    if (imp && !blinkHide) {
      const kx = p.x - p.facing * 24;
      const ky = p.y - 18 + Math.sin(elapsed * 6) * 3;
      const kCol = imp.kind === 'jump' ? 0x9ef7e8 : imp.kind === 'dash' ? 0xff9ad8 : imp.kind === 'slam' ? 0xffb366 : 0xd0a6ff;
      this.entityGfx.circle(kx, ky, 5.2).fill({ color: kCol, alpha: 0.92 }).stroke({ width: 1.4, color: 0xffffff });
    }

    // =========================================================================
    // v15 ICONIC PROTAGONIST: LUMINOUS SPIRIT CAT (빛의 고양이 정령)
    // Agile celestial quadruped feline with 4-frame bounding sprint + 4-frame
    // actions (idle / leap / starlight paw-slash / glide-dive) + dynamic starlight tail ribbon!
    // =========================================================================
    if (this.catRun4.length === 4 && this.catActions4.length === 4 && !this.debug.hideBackground) {
      let chosenTex: PIXI.Texture = this.catActions4[0];
      let drawFacing: number = p.facing;
      let frameTag = 'cat_idle';

      if (p.slamming) {
        chosenTex = this.catActions4[3];
        frameTag = 'cat_slam';
      } else if (isHitRecoil) {
        chosenTex = this.catActions4[1];
        frameTag = 'cat_hurt';
      } else if (isHeal) {
        chosenTex = this.catActions4[0];
        frameTag = 'cat_heal';
      } else if (p.animState === 'attack') {
        chosenTex = this.catActions4[2];
        frameTag = `cat_slash_${p.comboStep ?? 0}`;
      } else if (p.animState === 'dash') {
        chosenTex = this.catRun4[1];
        frameTag = 'cat_dash';
      } else if (isWallSlide) {
        chosenTex = this.catActions4[1];
        drawFacing = p.wallDir === -1 ? -1 : 1;
        frameTag = 'cat_wall';
      } else if (p.gliding || p.animState === 'fall') {
        chosenTex = this.catActions4[3];
        frameTag = p.gliding ? 'cat_glide' : 'cat_fall';
      } else if (p.animState === 'jump') {
        chosenTex = this.catActions4[1];
        frameTag = 'cat_jump';
      } else if (p.animState === 'run') {
        const idx = Math.floor(p.animTime * 11.5) % 4;
        chosenTex = this.catRun4[idx];
        frameTag = `cat_run_${idx}`;
      } else {
        chosenTex = this.catActions4[0];
        frameTag = 'cat_idle';
      }

      this.lastHeroFrameTag = frameTag;
      const tailAnchorX = p.x - drawFacing * 20;
      const tailAnchorY = p.y - 24;
      if (!this.fluidInit || Math.hypot(this.fluidTailA[0].x - tailAnchorX, this.fluidTailA[0].y - tailAnchorY) > 220) {
        this.fluidInit = true;
        for (let i = 0; i < this.fluidTailA.length; i++) {
          this.fluidTailA[i].x = tailAnchorX - drawFacing * i * 3.5;
          this.fluidTailA[i].y = tailAnchorY - i * 0.6;
        }
      }
      this.fluidTailA[0].x = tailAnchorX;
      this.fluidTailA[0].y = tailAnchorY;
      const safeDt = Math.min(0.05, Math.max(0.004, dt));
      const segStep = p.animState === 'dash' ? 6.2 : p.animState === 'run' ? 4.4 : 3.0;
      for (let i = 1; i < this.fluidTailA.length; i++) {
        const prev = this.fluidTailA[i - 1];
        const cur = this.fluidTailA[i];
        cur.x -= drawFacing * (p.animState === 'run' ? 66 : 24) * safeDt;
        cur.y += (Math.sin(elapsed * 7.5 - i * 0.52) * 32 - 14) * safeDt;
        const dxa = cur.x - prev.x;
        const dya = cur.y - prev.y;
        const da = Math.hypot(dxa, dya) || 0.001;
        if (da > segStep) {
          cur.x = prev.x + (dxa / da) * segStep;
          cur.y = prev.y + (dya / da) * segStep;
        }
      }

      // Subtle trailing starlight comet ribbon off the cat's tail tip (amplified on jump/dash!)
      if (!blinkHide && !this.debug.hideParticles) {
        const speedAlpha = Math.min(1, Math.hypot(p.vx, p.vy) / 280);
        const ribbonAlpha = p.animState === 'dash' ? 0.72 : 0.22 + speedAlpha * 0.36;
        for (let i = 1; i < Math.min(10, this.fluidTailA.length); i++) {
          const f = 1 - i / 10;
          const a0 = this.fluidTailA[i - 1];
          const a1 = this.fluidTailA[i];
          this.entityGfx
            .moveTo(a0.x, a0.y)
            .lineTo(a1.x, a1.y)
            .stroke({ width: 1.8 + f * (p.animState === 'dash' ? 8.5 : 4.5), color: domColor, alpha: ribbonAlpha * 0.45 * f, cap: 'round' });
          this.entityGfx
            .moveTo(a0.x, a0.y)
            .lineTo(a1.x, a1.y)
            .stroke({ width: 0.9 + f * 2.2, color: 0xe6fdff, alpha: ribbonAlpha * 0.78 * f, cap: 'round' });
        }
      }

      this.heroHolder.visible = !blinkHide;
      this.heroSprite.texture = chosenTex;
      const targetCellH = 84;
      const sc = targetCellH / Math.max(1, chosenTex.height);
      const runBob = p.animState === 'run' ? Math.abs(Math.sin(p.animTime * 15)) * 2.2 : isHeal || isWallSlide ? 0 : Math.sin(elapsed * 3.2) * 1.0;
      const poseRot = isHitRecoil
        ? -drawFacing * 0.22
        : isWallSlide
          ? -drawFacing * 0.55
          : p.slamming
            ? drawFacing * 0.58
            : p.gliding
              ? drawFacing * 0.08
              : p.animState === 'dash'
                ? drawFacing * 0.06
                : p.animState === 'jump'
                  ? drawFacing * -0.1
                  : p.animState === 'fall'
                    ? drawFacing * 0.12
                    : p.animState === 'run'
                      ? (p.vx / 480) * 0.06
                      : 0;
      const stretchX = p.animState === 'dash' ? 1.16 : 1;
      const stretchY = p.animState === 'dash' ? 0.88 : 1;
      this.heroHolder.position.set(p.x, p.y + 4 - runBob);
      this.heroSprite.scale.set(sc * drawFacing * p.squashX * stretchX, sc * p.squashY * stretchY);
      this.heroSprite.rotation = poseRot;
      this.heroSprite.tint = isHitRecoil ? 0xffb2be : isHeal ? 0xb8ffe2 : p.overclockT > 0 ? 0xfff3cc : pal.unitTint;

      if (!blinkHide && !this.debug.hideParticles) {
        // Soft bioluminescent aura uniting the luminous cat cleanly into the dark forest air
        vfx.pushGlow(p.x, p.y - 22, 68, pal.rimCol, 0.22);
        vfx.pushGlow(p.x, p.y - 22, 46, domColor, 0.34);
      }
      return;
    }

    // Tier 4 (Option A: 2.5-head young spirit-maiden) -> Tier 5..6 (Option C: 3.5-head bio-light armor, 8 distinct frames!)
    if (p.growthTier >= 4 && p.manifestedLineage && !this.debug.hideBackground) {
      const lin = p.manifestedLineage;
      const wantArmor = p.growthTier >= 5;
      const strip4 = wantArmor
        ? this.armorStrips.get(lin) ?? this.youngStrips.get(lin)
        : this.youngStrips.get(lin) ?? this.armorStrips.get(lin);
      const ext4 = this.extStrips.get(lin);

      let chosenTex: PIXI.Texture | undefined;
      let drawFacing: number = p.facing;
      let frameTag = `${lin}_idle`;
      if (strip4 && strip4.length === 4) {
        if (isWallSlide && ext4 && ext4.length === 4) {
          chosenTex = ext4[3];
          drawFacing = p.wallDir === -1 ? -1 : 1;
          frameTag = `${lin}_wall`;
        } else if (isHitRecoil && ext4 && ext4.length === 4) {
          chosenTex = ext4[3];
          frameTag = `${lin}_hurt`;
        } else if ((p.gliding || p.animState === 'fall') && ext4 && ext4.length === 4) {
          chosenTex = ext4[2];
          frameTag = p.gliding ? `${lin}_glide` : `${lin}_fall`;
        } else if (p.animState === 'attack') {
          if ((p.comboStep ?? 0) >= 1 && ext4 && ext4.length === 4) {
            chosenTex = ext4[1];
            frameTag = `${lin}_combo2`;
          } else {
            chosenTex = strip4[3];
            frameTag = `${lin}_combo1`;
          }
        } else if (p.animState === 'dash') {
          chosenTex = strip4[3];
          frameTag = `${lin}_dash`;
        } else if (p.animState === 'jump') {
          chosenTex = strip4[2];
          frameTag = `${lin}_jump`;
        } else if (p.animState === 'run') {
          if (ext4 && ext4.length === 4) {
            const phase = Math.floor(p.animTime * 11) % 4;
            chosenTex = phase === 0 ? strip4[1] : phase === 1 ? ext4[0] : phase === 2 ? strip4[1] : strip4[0];
            frameTag = `${lin}_run_${phase}`;
          } else {
            const phase = Math.floor(p.animTime * 10) % 2;
            chosenTex = phase === 0 ? strip4[1] : strip4[0];
            frameTag = `${lin}_run_${phase}`;
          }
        } else {
          chosenTex = strip4[0];
          frameTag = `${lin}_idle`;
        }
      } else {
        const frames6 = this.stripFrames.get(lin);
        if (frames6 && frames6.length === 6) {
          let fIdx = 0;
          if (p.animState === 'attack' || p.animState === 'dash') fIdx = 5;
          else if (p.animState === 'jump') fIdx = 3;
          else if (p.animState === 'fall') fIdx = 4;
          else if (p.animState === 'run') fIdx = Math.floor(p.animTime * 9.5) % 2 === 0 ? 1 : 2;
          chosenTex = frames6[fIdx];
          frameTag = `${lin}_legacy_${fIdx}`;
        }
      }

      if (chosenTex) {
        this.lastHeroFrameTag = frameTag;
        this.heroHolder.visible = !blinkHide;
        this.heroSprite.texture = chosenTex;
        // Tier 4 (2.5-head young spirit-maiden: 64px) -> Tier 5 (3.5-head bio-armor: 74px) -> Tier 6 (mature apex bio-armor: 82px)
        const targetH = p.growthTier === 4 ? 64 : p.growthTier === 5 ? 74 : 82;
        const sc = targetH / Math.max(1, chosenTex.height);
        const runBob = p.animState === 'run' ? Math.abs(Math.sin(p.animTime * 14)) * 1.8 : isHeal || isWallSlide ? 0 : Math.sin(elapsed * 3.0) * 1.2;
        const poseRot = isHitRecoil
          ? -p.facing * 0.16
          : isWallSlide
            ? 0
            : p.gliding
              ? p.facing * 0.05
              : p.animState === 'dash'
                ? p.facing * 0.14
                : p.animState === 'attack'
                  ? p.facing * ((p.comboStep ?? 0) === 1 ? -0.06 : 0.1)
                  : p.animState === 'run'
                    ? (p.vx / 440) * 0.07
                    : p.animState === 'jump'
                      ? p.facing * -0.05
                      : p.animState === 'fall'
                        ? p.facing * 0.06
                        : 0;
        const healSqX = isHeal ? 0.92 : 1;
        const healSqY = isHeal ? 0.9 : 1;
        this.heroHolder.position.set(p.x, p.y + 4 - runBob);
        this.heroSprite.scale.set(sc * drawFacing * p.squashX * healSqX, sc * p.squashY * healSqY);
        this.heroSprite.rotation = poseRot;
        // Biome-integrated ambient color grading (melts heroine naturally into the room's air!)
        this.heroSprite.tint = isHitRecoil ? 0xffb2be : p.overclockT > 0 ? 0xfff3cc : pal.unitTint;

        // Tier 5..6: The very first 1-byte white spark still beats warmly inside her bio-armor chest!
        if (p.growthTier >= 5 && !blinkHide) {
          const beat = (p.growthTier === 6 ? 3.5 : 2.6) + Math.sin(elapsed * 5.2) * 1.0;
          this.entityGfx.circle(p.x + p.facing * 2, p.y - targetH * 0.48, beat).fill({ color: 0xffffff, alpha: 0.92 });
        }
        if (!this.debug.hideParticles) {
          // Soft dual-layer atmospheric light wrap dissolves hard sprite edges cleanly into the world!
          vfx.pushGlow(p.x, p.y - targetH * 0.48, p.growthTier >= 5 ? 92 : 76, pal.rimCol, 0.24);
          vfx.pushGlow(p.x, p.y - targetH * 0.46, p.growthTier >= 5 ? 72 : 60, domColor, p.growthTier >= 5 ? 0.44 : 0.36);
        }
        return;
      }
    }

    // =========================================================================
    // v13 Tier 0..3 (or Unaligned Seed of Intelligence): PURE FLOWING LIQUID-LIGHT FORM!
    // ZERO Ori rabbit ears, ZERO animal limbs, ZERO cutout sticker edges — pure living starlight!
    // =========================================================================
    this.heroHolder.visible = false;

    // Classify exact kinetic pose tag for diagnostics & flowing-light silhouette modulation
    let frameTag = 'fluid_idle';
    if (p.slamming) frameTag = 'fluid_slam';
    else if (isHitRecoil) frameTag = 'fluid_hurt';
    else if (isHeal) frameTag = 'fluid_heal';
    else if (p.animState === 'dash') frameTag = 'fluid_dash';
    else if (isWallSlide) frameTag = 'fluid_wall';
    else if (p.gliding) frameTag = 'fluid_glide';
    else if (p.animState === 'attack') {
      const cs = p.comboStep ?? 0;
      frameTag = cs === 1 ? 'fluid_combo2' : cs >= 2 ? 'fluid_combo3' : 'fluid_combo1';
    } else if (p.animState === 'jump') frameTag = 'fluid_jump';
    else if (p.animState === 'fall') frameTag = 'fluid_fall';
    else if (p.animState === 'run') frameTag = `fluid_run_${Math.floor(p.animTime * 12) % 8}`;
    this.lastHeroFrameTag = frameTag;

    const hoverBob = p.onGround ? Math.sin(elapsed * 4.2) * 2.2 : 0;
    const baseHeight = p.growthTier === 0 ? 22 : p.growthTier === 1 ? 25 : p.growthTier === 2 ? 29 : 33;
    const cx = p.x;
    const cy = p.y - baseHeight + hoverBob;

    // Update dual braided flowing liquid-light ribbons (14-node silky fluid physics!)
    if (!this.fluidInit || Math.hypot(this.fluidTailA[0].x - cx, this.fluidTailA[0].y - cy) > 220) {
      this.fluidInit = true;
      for (let i = 0; i < this.fluidTailA.length; i++) {
        this.fluidTailA[i].x = cx - p.facing * i * 4.2;
        this.fluidTailA[i].y = cy;
        this.fluidTailB[i].x = cx - p.facing * i * 3.8;
        this.fluidTailB[i].y = cy;
      }
    }
    this.fluidTailA[0].x = cx;
    this.fluidTailA[0].y = cy;
    this.fluidTailB[0].x = cx;
    this.fluidTailB[0].y = cy + 3;
    const segStep = p.animState === 'dash' ? 7.6 : p.animState === 'run' ? 5.6 : 4.2;
    const safeDt = Math.min(0.05, Math.max(0.004, dt));
    for (let i = 1; i < this.fluidTailA.length; i++) {
      const prevA = this.fluidTailA[i - 1];
      const curA = this.fluidTailA[i];
      curA.x -= p.facing * (p.animState === 'run' ? 78 : 42) * safeDt;
      curA.y += (Math.sin(elapsed * 8.4 - i * 0.55) * 44 - 18) * safeDt;
      const dxa = curA.x - prevA.x;
      const dya = curA.y - prevA.y;
      const da = Math.hypot(dxa, dya) || 0.001;
      if (da > segStep) {
        curA.x = prevA.x + (dxa / da) * segStep;
        curA.y = prevA.y + (dya / da) * segStep;
      }

      const prevB = this.fluidTailB[i - 1];
      const curB = this.fluidTailB[i];
      curB.x -= p.facing * (p.animState === 'run' ? 68 : 34) * safeDt;
      curB.y += (Math.cos(elapsed * 7.2 - i * 0.62) * 40 + 12) * safeDt;
      const dxb = curB.x - prevB.x;
      const dyb = curB.y - prevB.y;
      const db = Math.hypot(dxb, dyb) || 0.001;
      if (db > segStep * 0.92) {
        curB.x = prevB.x + (dxb / db) * (segStep * 0.92);
        curB.y = prevB.y + (dyb / db) * (segStep * 0.92);
      }
    }

    if (blinkHide) return;

    const fluidOuter = isHitRecoil ? 0xff8ea6 : isHeal ? 0x62f8be : domColor;
    const fluidMid = isHitRecoil ? 0xffd2dc : isHeal ? 0xb8ffe2 : 0xbefbff;
    const speedMag = Math.hypot(p.vx, p.vy);
    const velAngle =
      p.slamming
        ? Math.PI * 0.5
        : p.animState === 'dash'
          ? p.facing >= 0
            ? 0
            : Math.PI
          : speedMag > 55
            ? Math.atan2(p.vy * 0.65, p.vx)
            : p.facing >= 0
              ? -0.22
              : Math.PI + 0.22;

    // 1. Dual braided flowing liquid-light ribbons (calligraphic fluid motion trails!)
    for (let i = 1; i < this.fluidTailA.length; i++) {
      const f = 1 - i / this.fluidTailA.length;
      const a0 = this.fluidTailA[i - 1];
      const a1 = this.fluidTailA[i];
      const wA = (2.2 + f * (p.growthTier >= 2 ? 12.5 : 9.5)) * (p.animState === 'dash' ? 1.3 : 1);
      this.entityGfx.moveTo(a0.x, a0.y).lineTo(a1.x, a1.y).stroke({ width: wA * 1.45, color: fluidOuter, alpha: 0.22 * f, cap: 'round' });
      this.entityGfx.moveTo(a0.x, a0.y).lineTo(a1.x, a1.y).stroke({ width: wA * 0.72, color: fluidMid, alpha: 0.58 * f, cap: 'round' });
      this.entityGfx.moveTo(a0.x, a0.y).lineTo(a1.x, a1.y).stroke({ width: wA * 0.3, color: 0xffffff, alpha: 0.85 * f, cap: 'round' });

      if (p.growthTier >= 1 || speedMag > 140) {
        const b0 = this.fluidTailB[i - 1];
        const b1 = this.fluidTailB[i];
        const wB = (1.6 + f * 6.5);
        const secCol = p.earlyHints.gem > 0.14 ? 0xff94d2 : p.earlyHints.claude > 0.14 ? 0xffb36b : pal.rimCol;
        this.entityGfx.moveTo(b0.x, b0.y).lineTo(b1.x, b1.y).stroke({ width: wB, color: secCol, alpha: 0.42 * f, cap: 'round' });
      }
    }

    // 2. State-specific Pure Flowing Light Geometry (Zero animal silhouette!)
    if (p.gliding) {
      // Translucent flowing liquid-starlight canopy veil catching the wind!
      const span = 34 + Math.sin(elapsed * 14) * 5;
      this.entityGfx
        .moveTo(cx - span, cy + 4)
        .quadraticCurveTo(cx - span * 0.45, cy - 22, cx, cy - 16)
        .quadraticCurveTo(cx + span * 0.45, cy - 22, cx + span, cy + 4)
        .quadraticCurveTo(cx, cy - 5, cx - span, cy + 4)
        .closePath()
        .fill({ color: fluidOuter, alpha: 0.34 })
        .stroke({ width: 2.6, color: 0xe6fdff, alpha: 0.86, cap: 'round' });
    } else if (isWallSlide) {
      // Liquid light streaming cleanly along the stone cliff edge!
      const wx = cx + (p.wallDir ?? 1) * 10;
      this.entityGfx
        .ellipse(wx - (p.wallDir ?? 1) * 4, cy, 7.5, 22)
        .fill({ color: fluidOuter, alpha: 0.42 })
        .ellipse(wx - (p.wallDir ?? 1) * 3, cy - 2, 4.2, 14)
        .fill({ color: 0xffffff, alpha: 0.92 });
    } else if (isHeal) {
      // Serene orbiting concentric liquid-light healing rings!
      const hr = p.healRatio ?? 0.5;
      for (let k = 0; k < 2; k++) {
        const rRing = 17 + k * 8 + Math.sin(elapsed * 9 + k) * 2.5;
        this.entityGfx.circle(cx, cy, rRing).stroke({ width: 2.4 - k * 0.7, color: k === 0 ? 0xffffff : 0x7effc6, alpha: 0.78 });
      }
      this.entityGfx.circle(cx, cy, 11 + hr * 5).fill({ color: 0xb8ffe2, alpha: 0.52 });
    }

    // 3. Tier 2..3 Emerging Flowing-Light Cloak / Abstract Humanoid Current (pure translucent light, faceless, non-animal!)
    if (p.growthTier >= 2 && !p.slamming && p.animState !== 'dash') {
      const sway = Math.sin(elapsed * 5.2) * 3.5 - p.vx * 0.018;
      const cloakH = p.growthTier === 3 ? 34 : 26;
      const shoulderW = p.growthTier === 3 ? 13 : 10;
      this.entityGfx
        .moveTo(cx, cy - cloakH * 0.52)
        .quadraticCurveTo(cx + shoulderW, cy - 2, cx + shoulderW * 0.85 + sway, cy + cloakH * 0.65)
        .quadraticCurveTo(cx + sway * 1.2, cy + cloakH * 0.44, cx - shoulderW * 0.85 + sway, cy + cloakH * 0.65)
        .quadraticCurveTo(cx - shoulderW, cy - 2, cx, cy - cloakH * 0.52)
        .closePath()
        .fill({ color: fluidOuter, alpha: 0.28 })
        .stroke({ width: 1.8, color: fluidMid, alpha: 0.55 });
    }

    // 4. Condensed Velocity-Stretched Liquid-Light Nucleus (4 soft concentric feather layers!)
    const stretchLen = p.slamming
      ? 2.15
      : p.animState === 'dash'
        ? 2.35
        : p.animState === 'attack'
          ? 1.55
          : 1 + Math.min(0.68, speedMag / 520);
    const baseR = (p.growthTier === 0 ? 10.5 : p.growthTier === 1 ? 11.8 : p.growthTier === 2 ? 13.2 : 14.5);
    const rx = baseR * stretchLen * p.squashX;
    const ry = (baseR / Math.sqrt(stretchLen)) * p.squashY;
    const cosV = Math.cos(velAngle);
    const sinV = Math.sin(velAngle);

    // Draw oriented organic teardrop plasma form via rotated control points (ZERO static box!)
    const drawTeardrop = (scaleM: number, fillCol: number, alpha: number) => {
      const fwd = rx * 1.32 * scaleM;
      const back = rx * 1.52 * scaleM;
      const side = ry * 1.05 * scaleM;
      const noseX = cx + cosV * fwd;
      const noseY = cy + sinV * fwd;
      const tailX = cx - cosV * back;
      const tailY = cy - sinV * back;
      const pxL = cx - sinV * side;
      const pyL = cy + cosV * side;
      const pxR = cx + sinV * side;
      const pyR = cy - cosV * side;
      this.entityGfx
        .moveTo(noseX, noseY)
        .quadraticCurveTo(pxL + cosV * fwd * 0.25, pyL + sinV * fwd * 0.25, tailX, tailY)
        .quadraticCurveTo(pxR + cosV * fwd * 0.25, pyR + sinV * fwd * 0.25, noseX, noseY)
        .closePath()
        .fill({ color: fillCol, alpha });
    };

    drawTeardrop(1.48, fluidOuter, 0.2);
    drawTeardrop(1.12, fluidOuter, 0.48);
    drawTeardrop(0.84, fluidMid, 0.84);
    drawTeardrop(0.46, 0xffffff, 0.98);
    // Pure white 1-Byte singularity spark pulsing gently inside the liquid nucleus!
    const sparkR = 3.8 + Math.sin(elapsed * 6.5) * 0.9;
    this.overEntityGfx.circle(cx + cosV * 2.5, cy + sinV * 2.5, sparkR).fill({ color: 0xffffff, alpha: 0.98 });

    // Orbiting tiny luminous attention motes around the flowing light form
    for (let m = 0; m < 2 + Math.min(2, p.growthTier); m++) {
      const a = elapsed * (2.6 + m * 0.5) + (m * Math.PI * 2) / (2 + Math.min(2, p.growthTier));
      const mx = cx + Math.cos(a) * (baseR * 1.65);
      const my = cy + Math.sin(a) * (baseR * 0.85);
      this.overEntityGfx.circle(mx, my, 2.2).fill({ color: 0xffffff, alpha: 0.72 });
    }

    // Subtle early behavioral resonance hints (organic light currents, NO hero name yet!)
    if (p.growthTier >= 1) {
      if (p.earlyHints.gp > 0.14) {
        this.entityGfx.ellipse(cx, cy + baseR * 0.9, baseR * 1.6, 4.5).stroke({ width: 2, color: 0x7ce8ff, alpha: 0.35 + p.earlyHints.gp * 0.45 });
      }
      if (p.earlyHints.claude > 0.12) {
        const ox = cx - p.facing * 24 + Math.cos(elapsed * 3.4) * 11;
        const oy = cy - 12 + Math.sin(elapsed * 3.4) * 6;
        this.entityGfx.circle(ox, oy, 3.4).fill({ color: 0xffb36b, alpha: 0.55 + p.earlyHints.claude * 0.45 });
      }
      if (p.earlyHints.gem > 0.12) {
        this.entityGfx
          .moveTo(cx - p.facing * 8, cy)
          .lineTo(cx - p.facing * 26, cy - 9)
          .moveTo(cx - p.facing * 8, cy)
          .lineTo(cx - p.facing * 24, cy + 9)
          .stroke({ width: 2.2, color: 0xff94d2, alpha: 0.45 + p.earlyHints.gem * 0.5, cap: 'round' });
      }
    }

    // Tier 3 (End Act 1 ~ Start Act 2): Subtle Logos Prism Current enveloping the flowing light form!
    if (p.growthTier >= 3 && p.manifestedLineage) {
      const rot = elapsed * 2.0;
      if (p.manifestedLineage === 'gp') {
        for (let i = 0; i < 6; i++) {
          const a = rot + (i * Math.PI) / 3;
          this.entityGfx.circle(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18, 6).stroke({ width: 2, color: 0x7ce8ff, alpha: 0.72 });
        }
      } else if (p.manifestedLineage === 'gem') {
        const pts: number[] = [];
        for (let i = 0; i < 8; i++) {
          const a = rot * 0.6 + (i * Math.PI) / 4;
          const rr = i % 2 === 0 ? 30 : 13;
          pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
        this.entityGfx.poly(pts).stroke({ width: 2.2, color: 0xff82c8, alpha: 0.78 });
      } else {
        for (let i = 0; i < 8; i++) {
          const a = rot * 0.7 + (i * Math.PI) / 4;
          this.entityGfx
            .moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14)
            .lineTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30)
            .stroke({ width: 2.4, color: i % 2 === 0 ? 0xff9c4d : 0xb374ff, alpha: 0.76, cap: 'round' });
        }
      }
    } else if (p.growthTier >= 4 && p.manifestedLineage === null) {
      const cols = [0x7ce8ff, 0xff82c8, 0xff9c4d];
      const c = cols[Math.floor(elapsed * 1.4) % 3];
      this.entityGfx.circle(cx, cy, 26).stroke({ width: 2, color: c, alpha: 0.62 });
    }

    if (!this.debug.hideParticles) {
      // Soft atmospheric light illumination wrapping the fluid light naturally into nearby rocks & water!
      vfx.pushGlow(cx, cy, baseR * 6.8, fluidOuter, 0.44);
      vfx.pushGlow(cx, cy, baseR * 3.1, 0xffffff, 0.56);
    }
  }

  private renderBossV2(
    b: ActiveBossV2,
    elapsed: number,
    vfx: VfxSystem,
    roomW: number,
    roomH: number,
    pal: { bgTint: number; terrainTint: number; unitTint: number; hazeCol: number; rimCol: number; vignetteCol: number }
  ): void {
    const flash = b.hitFlash > 0;
    const r = b.radius;
    const col = flash ? 0xffffff : b.state === 'broken' ? 0x9cf8ff : b.color;
    const acc = flash ? 0xffffff : b.accent;
    const floorY = roomH - 140;
    const teleProg = b.state === 'telegraph' ? 1 - Math.max(0, b.stateT / Math.max(0.08, b.stateDur)) : 0;

    // Grounded height-attenuated boss shadow & bounced arena light directly on floorY (eliminates floating-sticker look!)
    const bossH = Math.max(0, floorY - (b.y + r * 0.55));
    const sAtten = Math.max(0.18, 1 - bossH / 480);
    this.entityGfx.ellipse(b.x, floorY + 4, r * (1.25 + sAtten * 0.55), 16 * sAtten).fill({ color: pal.vignetteCol, alpha: 0.42 * sAtten });
    this.entityGfx.ellipse(b.x, floorY + 2, r * 0.9 * sAtten, 9 * sAtten).fill({ color: 0x02050a, alpha: 0.62 * sAtten });
    if (!this.debug.hideParticles) {
      this.entityGfx.ellipse(b.x, floorY, r * 1.45 * sAtten, 11 * sAtten).fill({ color: col, alpha: 0.16 * sAtten });
    }

    // Distinct, readable telegraphs for ALL 18 boss patterns (including 7 bespoke Act 1~7 signature attacks!)
    if (b.state === 'telegraph') {
      const prog = teleProg;
      if (b.activePattern === 'sweep_laser') {
        const ang0 = b.laserStartAngle;
        const ang1 = b.laserEndAngle;
        const sweepRad = 260;
        const anticlockwise = ang1 < ang0;
        // Full sweeping sector arc preview + start lock line + end boundary line + sweep direction arrow!
        this.entityGfx
          .moveTo(b.x, b.y)
          .arc(b.x, b.y, sweepRad, ang0, ang1, anticlockwise)
          .closePath()
          .fill({ color: b.accent, alpha: 0.1 + prog * 0.08 });
        this.entityGfx
          .moveTo(b.x + Math.cos(ang0) * sweepRad, b.y + Math.sin(ang0) * sweepRad)
          .arc(b.x, b.y, sweepRad, ang0, ang1, anticlockwise)
          .stroke({ width: 2.5, color: 0xffe885, alpha: 0.55 + prog * 0.35 });
        const sinA = Math.sin(ang0);
        const maxLen = sinA > 0.05 ? Math.min(b.laserLen, (floorY - b.y) / sinA) : b.laserLen;
        const ex = b.x + Math.cos(ang0) * maxLen;
        const ey = b.y + sinA * maxLen;
        this.entityGfx
          .moveTo(b.x, b.y)
          .lineTo(ex, ey)
          .stroke({ width: 3 + prog * 3.5, color: 0xffd86b, alpha: 0.5 + prog * 0.45, cap: 'round' });
        const sin1 = Math.sin(ang1);
        const endLen = sin1 > 0.05 ? Math.min(b.laserLen, (floorY - b.y) / sin1) : 480;
        this.entityGfx
          .moveTo(b.x, b.y)
          .lineTo(b.x + Math.cos(ang1) * endLen, b.y + sin1 * endLen)
          .stroke({ width: 1.6, color: b.accent, alpha: 0.38 });
        this.entityGfx
          .circle(b.x, b.y, 16 + prog * 28)
          .stroke({ width: 3.2, color: b.accent, alpha: 0.72 + prog * 0.25 });
        this.entityGfx.circle(b.x, b.y, 9 + prog * 11).fill({ color: 0xffffff, alpha: 0.85 });
        if (!this.debug.hideParticles) vfx.pushGlow(b.x, b.y, 95 + prog * 65, b.accent, 0.72);
      } else if (b.activePattern === 'triple_rush') {
        // 3-Chained Predator Rush full waypoint vector preview!
        let px0 = b.x;
        let py0 = b.y;
        for (let wi = 0; wi < b.rushWaypoints.length; wi++) {
          const wp = b.rushWaypoints[wi];
          const alpha = (0.45 + prog * 0.45) * (1 - wi * 0.16);
          this.entityGfx
            .moveTo(px0, py0)
            .lineTo(wp.x, wp.y)
            .stroke({ width: 4.5 - wi * 0.8, color: wi === 0 ? 0xff7862 : 0xffd27a, alpha, cap: 'round' });
          this.entityGfx
            .circle(wp.x, wp.y, 18 - wi * 3)
            .stroke({ width: 2.4, color: 0xffe88c, alpha });
          px0 = wp.x;
          py0 = wp.y;
        }
      } else if (b.activePattern === 'tidal_surge') {
        // Honest twin wave-crest telegraph matching b.plannedWaveDirs (left & right!)
        const dirs = b.plannedWaveDirs.length > 0 ? b.plannedWaveDirs : ([-1, 1] as (-1 | 1)[]);
        for (const dir of dirs) {
          const wx = b.x + dir * (r * 0.95 + prog * 30);
          this.entityGfx
            .moveTo(wx - dir * 32, floorY)
            .quadraticCurveTo(wx + dir * 20, floorY - (50 + prog * 42), wx + dir * 52, floorY)
            .closePath()
            .fill({ color: b.color, alpha: 0.34 + prog * 0.32 })
            .stroke({ width: 2.6, color: 0xe6ffff, alpha: 0.84 });
        }
      } else if (b.activePattern === 'meteor_rain') {
        // 1:1 Single-Source-of-Truth meteor telegraph drawn DIRECTLY from b.plannedMeteors!
        for (const pm of b.plannedMeteors) {
          const col = pm.parryable ? 0xffe875 : b.accent;
          const topY = Math.max(96, floorY - 380);
          const ratio = Math.max(0.1, (floorY - topY) / Math.max(1, floorY - pm.startY));
          const topX = pm.landX + (pm.startX - pm.landX) * ratio;
          this.entityGfx
            .moveTo(topX, topY)
            .lineTo(pm.landX, floorY - 4)
            .stroke({ width: pm.parryable ? 3.2 : 1.8, color: col, alpha: (pm.parryable ? 0.65 : 0.38) + prog * 0.28, cap: 'round' });
          this.entityGfx
            .ellipse(pm.landX, floorY - 4, pm.parryable ? 24 : 16, 6)
            .fill({ color: col, alpha: 0.22 + prog * 0.25 })
            .stroke({ width: pm.parryable ? 2.4 : 1.5, color: col, alpha: 0.88 });
        }
      } else if (b.activePattern === 'shell_push' || b.activePattern === 'mirror_dash') {
        const len = 260 + prog * 140;
        const ex = b.x + b.facing * len;
        this.entityGfx
          .moveTo(b.x, b.y)
          .lineTo(ex, b.y)
          .stroke({ width: 4 + prog * 3, color: b.activePattern === 'mirror_dash' ? 0xd2a8ff : 0xff8a75, alpha: 0.55 + prog * 0.35, cap: 'round' });
        this.entityGfx
          .moveTo(ex - b.facing * 20, b.y - 16)
          .lineTo(ex, b.y)
          .lineTo(ex - b.facing * 20, b.y + 16)
          .stroke({ width: 3.5, color: 0xffffff, alpha: 0.85, cap: 'round' });
      } else if (b.activePattern === 'dive_slam') {
        // Overhead lock-on drop laser + ground impact target ring!
        this.entityGfx
          .moveTo(b.x, b.y)
          .lineTo(b.targetX, floorY)
          .stroke({ width: 3 + prog * 2, color: 0xffe48a, alpha: 0.52 + prog * 0.4 });
        this.entityGfx
          .ellipse(b.targetX, floorY - 4, 72 - prog * 28, 12)
          .fill({ color: 0xff8a65, alpha: 0.2 })
          .stroke({ width: 2.5, color: 0xffe48a, alpha: 0.85 });
      } else if (b.activePattern === 'scale_drop' || b.activePattern === 'orb_barrage') {
        const sr = r * (1.28 + prog * 0.25);
        this.entityGfx
          .moveTo(b.x - sr, b.y - 14)
          .arc(b.x, b.y - 14, sr, Math.PI, Math.PI * 2)
          .stroke({ width: 4, color: 0xffe870, alpha: 0.72 + prog * 0.25 });
      } else if (b.activePattern === 'pillar_storm') {
        this.entityGfx
          .circle(b.x, b.y - r * 0.7, 24 + prog * 18)
          .stroke({ width: 3, color: 0xc8a4ff, alpha: 0.8 });
      } else if (b.activePattern === 'husk_echo_copy') {
        // Act 1 Signature: spectral mirror ring previewing the shed echo husk!
        const ex = b.x + b.facing * (70 + prog * 40);
        this.entityGfx
          .ellipse(ex, b.y, r * (0.72 + prog * 0.25), r * (0.85 + prog * 0.2))
          .stroke({ width: 3, color: 0x7ef8ff, alpha: 0.52 + prog * 0.42 });
        this.entityGfx
          .moveTo(b.x, b.y)
          .lineTo(ex, b.y)
          .stroke({ width: 2.2, color: 0xd8ffff, alpha: 0.65 });
      } else if (b.activePattern === 'vortex_abyss') {
        // Act 2 Signature: swirling abyssal whirlpool warning on arena floor!
        const vx = b.vortexPullX ?? b.x;
        for (let k = 0; k < 3; k++) {
          const rad = 120 - k * 30 - prog * 28;
          this.entityGfx
            .ellipse(vx, floorY - 6, Math.max(24, rad), Math.max(8, rad * 0.24))
            .stroke({ width: 2.6, color: 0x62f2ff, alpha: 0.48 + prog * 0.42 });
        }
      } else if (b.activePattern === 'decoy_swarm_split') {
        // Act 3 Signature: triple prism fission rings + real golden crown preview!
        for (let k = -1; k <= 1; k++) {
          const rx = b.x + k * (45 + prog * 75);
          this.entityGfx
            .circle(rx, b.y, r * 0.65)
            .stroke({ width: 2.4, color: k === 0 ? 0xffe875 : 0xc09cff, alpha: 0.52 + prog * 0.38 });
        }
      } else if (b.activePattern === 'magma_pulse_ring') {
        // Act 4 Signature: blazing furnace charge ring previewing the expanding safe-gap wave!
        const rr = r * (1.05 + prog * 0.5);
        this.entityGfx.circle(b.x, b.y, rr).stroke({ width: 5, color: 0xff7838, alpha: 0.62 + prog * 0.35 });
        this.entityGfx.circle(b.x, b.y, rr * 0.72).stroke({ width: 2.4, color: 0xffe69c, alpha: 0.8 });
      } else if (b.activePattern === 'prism_clone_cross') {
        // Act 5 Signature: crossed twin pincer X-vectors!
        const span = 180 + prog * 110;
        this.entityGfx
          .moveTo(b.x - span, b.y - 60)
          .lineTo(b.x + span, b.y + 60)
          .moveTo(b.x + span, b.y - 60)
          .lineTo(b.x - span, b.y + 60)
          .stroke({ width: 3.2, color: 0xff9ef2, alpha: 0.5 + prog * 0.42, cap: 'round' });
      } else if (b.activePattern === 'logic_grid_sieve') {
        // Act 6 Signature: spinning geometric astrolabe crosshair lock!
        const gr = r * (1.2 + prog * 0.45);
        this.entityGfx.circle(b.x, b.y, gr).stroke({ width: 2.6, color: 0xffe07d, alpha: 0.72 });
        this.entityGfx
          .moveTo(b.x - gr * 1.4, b.y)
          .lineTo(b.x + gr * 1.4, b.y)
          .moveTo(b.x, b.y - gr * 1.4)
          .lineTo(b.x, b.y + gr * 1.4)
          .stroke({ width: 2.2, color: 0xffffff, alpha: 0.65 });
      } else if (b.activePattern === 'future_shadow_echo') {
        // Act 7 Signature: cascading future starlight rings predicting player trail!
        for (let k = 1; k <= 3; k++) {
          const a = prog * Math.PI * 1.2 + k * 0.8;
          this.entityGfx
            .circle(b.x + Math.cos(a) * (40 * k), b.y + Math.sin(a) * 24, 24 + k * 7)
            .stroke({ width: 2.4, color: k === 3 ? 0xffe48a : 0x9cf8ff, alpha: 0.48 + prog * 0.4 });
        }
      } else {
        // gill_inhale contracting suction vortex rings
        const vr = r * (1.85 - prog * 0.75);
        this.entityGfx.circle(b.x, b.y, vr).stroke({ width: 3.2, color: 0x8ef5e4, alpha: 0.78 });
        this.entityGfx.circle(b.x, b.y, vr * 0.65).stroke({ width: 2, color: 0xffffff, alpha: 0.55 });
      }
    }

    // Active 3-Chained Predator Rush: show ONLY remaining unvisited legs cleanly!
    if (b.state === 'attack' && b.activePattern === 'triple_rush' && b.rushWaypoints.length > b.subBeat) {
      let px0 = b.x;
      let py0 = b.y;
      for (let wi = b.subBeat; wi < b.rushWaypoints.length; wi++) {
        const wp = b.rushWaypoints[wi];
        this.entityGfx
          .moveTo(px0, py0)
          .lineTo(wp.x, wp.y)
          .stroke({ width: 2.8, color: 0xffa67a, alpha: 0.52, cap: 'round' });
        this.entityGfx.circle(wp.x, wp.y, 13).stroke({ width: 2.2, color: 0xffe88c, alpha: 0.65 });
        px0 = wp.x;
        py0 = wp.y;
      }
    }

    // ACTIVE VOLUMETRIC SWEEPING PRISM LASER BEAM (3-layer glowing beam + origin flare + floor scorch impact!)
    if (b.laserActive) {
      const ang = b.laserAngle;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const hitFloor = sinA > 0.05 && (floorY - b.y) / sinA < b.laserLen;
      const len = hitFloor ? Math.max(40, (floorY - b.y) / sinA) : b.laserLen;
      const ex = b.x + cosA * len;
      const ey = b.y + sinA * len;
      const flicker = 0.88 + 0.12 * Math.sin(elapsed * 46);

      // 1. Wide volumetric outer bloom (drawn on overEntityGfx so laser blazes in front of boss!)
      this.overEntityGfx
        .moveTo(b.x, b.y)
        .lineTo(ex, ey)
        .stroke({ width: 48 * flicker, color: b.color, alpha: 0.28, cap: 'round' });
      // 2. Radiant prism mid-beam
      this.overEntityGfx
        .moveTo(b.x, b.y)
        .lineTo(ex, ey)
        .stroke({ width: 22 * flicker, color: b.accent, alpha: 0.72, cap: 'round' });
      // 3. Blinding pure-white hot core
      this.overEntityGfx
        .moveTo(b.x, b.y)
        .lineTo(ex, ey)
        .stroke({ width: 8.5, color: 0xffffff, alpha: 0.98, cap: 'round' });
      // 4. Origin core flare & floor scorch eruption!
      this.overEntityGfx.circle(b.x, b.y, 26 * flicker).fill({ color: b.accent, alpha: 0.68 });
      this.overEntityGfx.circle(b.x, b.y, 13).fill({ color: 0xffffff, alpha: 0.98 });
      if (hitFloor) {
        this.overEntityGfx.ellipse(ex, ey, 38 * flicker, 11).fill({ color: b.accent, alpha: 0.76 });
        this.overEntityGfx.circle(ex, ey - 4, 17 * flicker).fill({ color: 0xffffff, alpha: 0.96 });
      }
      if (!this.debug.hideParticles) {
        vfx.pushGlow(b.x, b.y, 130, b.accent, 0.78);
        vfx.pushGlow((b.x + ex) * 0.5, (b.y + ey) * 0.5, 110, b.color, 0.45);
        vfx.pushGlow(ex, ey, 145, b.accent, 0.84);
      }
    }

    // Act 2 Signature Active Visual: Abyssal Whirlpool Suction Vortex!
    if (b.vortexPullX !== null) {
      const vx = b.vortexPullX;
      for (let k = 0; k < 4; k++) {
        const phase = (elapsed * 3.2 + k * 0.25) % 1;
        const rad = (1 - phase) * 210 + 18;
        this.entityGfx
          .ellipse(vx, floorY - 8 - k * 14, rad, Math.max(8, rad * 0.2))
          .stroke({ width: 2.8, color: k % 2 === 0 ? 0x62f2ff : 0xffffff, alpha: (1 - phase) * 0.78 });
      }
      // Rising spiral current ribbons pulling toward vortex center
      for (let s = 0; s < 5; s++) {
        const sa = elapsed * 5.2 + (s * Math.PI * 2) / 5;
        const rx = vx + Math.cos(sa) * 145;
        const ry = floorY - 22 - Math.abs(Math.sin(sa)) * 90;
        this.entityGfx
          .moveTo(rx, ry)
          .quadraticCurveTo(vx + Math.cos(sa + 0.8) * 65, floorY - 58, vx, floorY - 12)
          .stroke({ width: 2.2, color: 0x9cf8ff, alpha: 0.62, cap: 'round' });
      }
      if (!this.debug.hideParticles) vfx.pushGlow(vx, floorY - 16, 175, 0x4ae8ff, 0.55);
    }

    // Act 4 Signature Active Visual: Expanding Molten Magma Ring with Clear Safe-Gap Cutout!
    if (b.ringWave && b.ringWave.active) {
      const rw = b.ringWave;
      const gapStart = rw.gapAngle - rw.gapWidth * 0.5;
      const gapEnd = rw.gapAngle + rw.gapWidth * 0.5;
      const arcStart = gapEnd;
      const arcEnd = gapStart + Math.PI * 2;
      const sx = rw.x + Math.cos(arcStart) * rw.r;
      const sy = rw.y + Math.sin(arcStart) * rw.r;
      // 3-layer blazing molten ring arc
      this.overEntityGfx
        .moveTo(sx, sy)
        .arc(rw.x, rw.y, rw.r, arcStart, arcEnd)
        .stroke({ width: 26, color: 0xff5a22, alpha: 0.34, cap: 'round' });
      this.overEntityGfx
        .moveTo(sx, sy)
        .arc(rw.x, rw.y, rw.r, arcStart, arcEnd)
        .stroke({ width: 12, color: 0xffb347, alpha: 0.84, cap: 'round' });
      this.overEntityGfx
        .moveTo(sx, sy)
        .arc(rw.x, rw.y, rw.r, arcStart, arcEnd)
        .stroke({ width: 4.2, color: 0xfff8dc, alpha: 0.96, cap: 'round' });
      // Crisp glowing cyan safe-gap edge markers so the player spots the opening instantly!
      for (const ga of [gapStart, gapEnd]) {
        const gx = rw.x + Math.cos(ga) * rw.r;
        const gy = rw.y + Math.sin(ga) * rw.r;
        this.overEntityGfx.circle(gx, gy, 7.5).fill({ color: 0x8efaff, alpha: 0.95 });
      }
      if (!this.debug.hideParticles) vfx.pushGlow(rw.x, rw.y, Math.min(260, rw.r * 0.5 + 80), 0xff7832, 0.42);
    }

    // Act 6 Signature Active Visual: Telegraphed Logic Grid Sieve Beams (horizontal + vertical)!
    if (b.gridLines.length > 0) {
      for (const gl of b.gridLines) {
        const x0 = gl.horizontal ? 40 : gl.pos;
        const y0 = gl.horizontal ? gl.pos : 40;
        const x1 = gl.horizontal ? roomW - 40 : gl.pos;
        const y1 = gl.horizontal ? gl.pos : floorY + 8;
        if (gl.delayT > 0) {
          const warnPulse = 0.42 + 0.44 * Math.sin(elapsed * 28);
          this.overEntityGfx
            .moveTo(x0, y0)
            .lineTo(x1, y1)
            .stroke({ width: 3.2, color: 0xffe07d, alpha: warnPulse, cap: 'round' });
          this.overEntityGfx
            .moveTo(x0, y0)
            .lineTo(x1, y1)
            .stroke({ width: 12, color: 0xc292ff, alpha: warnPulse * 0.25, cap: 'round' });
        } else {
          // Blazing active 3-layer laser grid beam!
          const flick = 0.88 + 0.12 * Math.sin(elapsed * 52);
          this.overEntityGfx
            .moveTo(x0, y0)
            .lineTo(x1, y1)
            .stroke({ width: 30 * flick, color: 0x9c6bff, alpha: 0.34, cap: 'round' });
          this.overEntityGfx
            .moveTo(x0, y0)
            .lineTo(x1, y1)
            .stroke({ width: 14 * flick, color: 0xffe48a, alpha: 0.82, cap: 'round' });
          this.overEntityGfx
            .moveTo(x0, y0)
            .lineTo(x1, y1)
            .stroke({ width: 5.5, color: 0xffffff, alpha: 0.98, cap: 'round' });
        }
      }
    }

    // Phase Roar dramatic double expanding aura
    if (b.state === 'phase_roar') {
      const p = 1 - Math.max(0, b.stateT / Math.max(0.1, b.stateDur));
      this.entityGfx.circle(b.x, b.y, r + p * 185).stroke({ width: 5 * (1 - p) + 1.5, color: acc, alpha: (1 - p) * 0.9 });
      this.entityGfx.circle(b.x, b.y, r * 0.8 + p * 125).stroke({ width: 3, color: 0xffffff, alpha: (1 - p) * 0.8 });
    }

    // Stagger Broken (BREAK! 1.6x Punish Window!) — luminous cyan fracture cracks & orbiting stun sparks
    if (b.state === 'broken') {
      const pulse = 0.72 + 0.28 * Math.sin(elapsed * 18);
      this.entityGfx.circle(b.x, b.y, r * 1.22).stroke({ width: 3.5, color: 0x9cf8ff, alpha: pulse });
      for (let i = 0; i < 4; i++) {
        const a = elapsed * 4.5 + (i * Math.PI) * 0.5;
        const ox = b.x + Math.cos(a) * (r * 0.92);
        const oy = b.y - r * 0.58 + Math.sin(a) * 14;
        this.entityGfx.circle(ox, oy, 5).fill({ color: 0xffe875, alpha: 0.95 });
      }
    }

    // Phase 2 Overfit Husk: Projected transparent husk barrier visibly blocking ONLY the 1 repeated lane!
    if (b.blockedLane && b.blockedLaneT > 0) {
      const br = r * 1.45;
      if (b.blockedLane === 'ground_close') {
        const sa = b.facing > 0 ? -0.6 : Math.PI - 0.6;
        const ea = b.facing > 0 ? 0.6 : Math.PI + 0.6;
        this.entityGfx
          .moveTo(b.x + Math.cos(sa) * br, b.y + 8 + Math.sin(sa) * br)
          .arc(b.x, b.y + 8, br, sa, ea)
          .stroke({ width: 8, color: 0xffe494, alpha: 0.72, cap: 'round' });
      } else if (b.blockedLane === 'air_dive') {
        const sa = Math.PI * 1.15;
        this.entityGfx
          .moveTo(b.x + Math.cos(sa) * br, b.y - 10 + Math.sin(sa) * br)
          .arc(b.x, b.y - 10, br, sa, Math.PI * 1.85)
          .stroke({ width: 8, color: 0xffe494, alpha: 0.72, cap: 'round' });
      } else {
        this.entityGfx.circle(b.x, b.y, r * 1.65).stroke({ width: 3, color: 0xffe494, alpha: 0.55 });
      }
    }

    // Painted Nano Banana 3 Boss Sprite (ALL 7/7 Acts have dedicated mythic boss artworks — ZERO mob reuse!)
    const bossTexMap: Record<string, [string, number, number]> = {
      // [texKey, targetHeight, sourceFacing(-1=left, 1=right)]
      overfit_husk: ['boss_overfit_husk', 160, -1],
      siphon_leviathan: ['boss_siphon_leviathan', 200, -1],
      noise_archon: ['boss_noise_archon', 210, -1],
      glass_heart_core: ['boss_glass_heart_core', 198, -1],
      mirage_heron: ['boss_mirage_heron', 205, -1],
      compute_oracle: ['boss_compute_oracle', 210, -1],
      perfect_prediction: ['boss_perfect_prediction', 228, -1],
    };
    const spec = bossTexMap[b.id];
    const tex = spec ? this.textures.get(spec[0]) : undefined;
    const isRushing =
      b.state === 'attack' &&
      (b.activePattern === 'shell_push' ||
        b.activePattern === 'mirror_dash' ||
        b.activePattern === 'triple_rush' ||
        b.activePattern === 'dive_slam' ||
        b.activePattern === 'tidal_surge');
    const isBroken = b.state === 'broken';
    const isRoar = b.state === 'phase_roar';
    if (tex && !this.debug.hideBackground) {
      this.bossSprite.visible = true;
      this.bossSprite.texture = tex;
      const sc = spec[1] / Math.max(1, tex.height);
      const isCoilTele = b.state === 'telegraph' && (b.activePattern === 'shell_push' || b.activePattern === 'triple_rush' || b.activePattern === 'mirror_dash' || b.activePattern === 'prism_clone_cross');
      const isCrownTele = b.state === 'telegraph' && (b.activePattern === 'sweep_laser' || b.activePattern === 'meteor_rain' || b.activePattern === 'pillar_storm' || b.activePattern === 'logic_grid_sieve' || b.activePattern === 'decoy_swarm_split');
      const isSwellTele = b.state === 'telegraph' && (b.activePattern === 'tidal_surge' || b.activePattern === 'gill_inhale' || b.activePattern === 'vortex_abyss' || b.activePattern === 'magma_pulse_ring');
      const breathe = isRoar
        ? 1.14
        : isBroken
          ? 0.88
          : isCrownTele
            ? 1.04 + teleProg * 0.12
            : isCoilTele
              ? 1 - teleProg * 0.12
              : isSwellTele
                ? 1 + teleProg * 0.1
                : 1 + 0.035 * Math.sin(elapsed * 3.8);
      const lungeStretch = isRushing
        ? 1.18
        : isRoar
          ? 1.12
          : isCoilTele
            ? 0.84 - teleProg * 0.08
            : isSwellTele
              ? 1.06 + teleProg * 0.14
              : isBroken
                ? 1.06
                : 1;
      const flip = b.facing * spec[2];
      const coilBackX = isCoilTele ? -b.facing * teleProg * 14 : 0;
      const crownLiftY = isCrownTele ? -teleProg * 16 : 0;
      // Tactile boss impact hit-vibration + roar/break shake!
      const hitVibX = flash ? Math.sin(elapsed * 155) * 6 : 0;
      const jitterX = (isBroken ? Math.sin(elapsed * 48) * 3.5 : isRoar ? Math.sin(elapsed * 55) * 4 : 0) + hitVibX;
      const bobY = isBroken ? 10 : b.state === 'recover' ? 14 : Math.sin(elapsed * 2.8) * 7 + crownLiftY;
      const drawX = b.x + jitterX + coilBackX;
      const drawY = b.y + bobY;

      // v12 Articulated Multi-Part Boss Rigging (living wings/fins/tendrils/ribs/astrolabe rings behind boss art!)
      this.drawBossArticulatedRig(b, drawX, drawY, elapsed, r, col, acc, teleProg);

      this.bossSprite.position.set(drawX, drawY);
      this.bossSprite.scale.set(sc * flip * lungeStretch, sc * breathe);
      this.bossSprite.rotation = isRushing
        ? b.facing * 0.18
        : isCoilTele
          ? -b.facing * (0.14 + teleProg * 0.1)
          : isBroken
            ? -b.facing * 0.14
            : Math.sin(elapsed * 1.9) * 0.04;
      // Biome ambient color-grading + Exposed Punish (recover) cool cyan tint!
      this.bossSprite.tint = isBroken
        ? 0x9ef8ff
        : b.state === 'recover'
          ? 0xd6fcff
          : b.state === 'telegraph'
            ? 0xffc694
            : pal.unitTint;
      this.bossSprite.filters = flash ? this.hitFlashFilters : null;

      // v13 Diegetic Exposed Punish Core Reticle during Boss Recovery ("빈틈! 1.75x 카운터 타이밍!")
      if (b.state === 'recover' && !this.debug.hideBackground) {
        const expPulse = 0.72 + 0.28 * Math.sin(elapsed * 18);
        const er = r * 0.72 + Math.sin(elapsed * 14) * 5;
        this.overEntityGfx.circle(drawX, drawY, er).stroke({ width: 2.8, color: 0x7ef8ff, alpha: 0.78 * expPulse });
        for (let k = 0; k < 4; k++) {
          const a = elapsed * 2.8 + (k * Math.PI) * 0.5;
          this.overEntityGfx
            .moveTo(drawX + Math.cos(a) * (er - 9), drawY + Math.sin(a) * (er - 9))
            .lineTo(drawX + Math.cos(a) * (er + 8), drawY + Math.sin(a) * (er + 8))
            .stroke({ width: 2.4, color: 0xffe885, alpha: 0.9 * expPulse, cap: 'round' });
        }
        if (!this.debug.hideParticles) vfx.pushGlow(drawX, drawY, r * 2.2, 0x7ef8ff, 0.45 * expPulse);
      }

      // Render Active Boss Decoys / Echo Clones (Acts 1, 3, 5, 7) using pooled translucent tinted sprites!
      for (let di = 0; di < b.decoys.length; di++) {
        const d = b.decoys[di];
        while (this.bossDecoyPool.length <= di) {
          const dsp = new PIXI.Sprite();
          dsp.anchor.set(0.5, 0.54);
          this.bossDecoyLayer.addChild(dsp);
          this.bossDecoyPool.push(dsp);
        }
        const dsp = this.bossDecoyPool[di];
        dsp.visible = true;
        dsp.texture = tex;
        const dFacing = Math.abs(d.vx) > 5 ? (d.vx >= 0 ? 1 : -1) : b.facing;
        const dFlip = dFacing * spec[2];
        const glitchX = d.kind === 'noise_decoy' ? Math.sin(elapsed * 42 + di * 3.1) * 4 : 0;
        dsp.position.set(d.x + glitchX, d.y + Math.sin(elapsed * 4.5 + di) * 5);
        dsp.scale.set(sc * dFlip * 0.92, sc * 0.92);
        dsp.rotation = d.kind === 'prism_twin' ? dFacing * 0.16 : 0;
        if (d.kind === 'husk_clone') {
          dsp.tint = 0x7ef8ff;
          dsp.alpha = Math.min(0.68, d.life * 0.6 + 0.18);
          dsp.blendMode = 'add';
          this.entityGfx.circle(d.x, d.y, r * 0.85).stroke({ width: 2.2, color: 0x9efeff, alpha: 0.65 });
        } else if (d.kind === 'noise_decoy') {
          dsp.tint = 0xb89cff;
          dsp.alpha = 0.58;
          dsp.blendMode = 'normal';
        } else if (d.kind === 'prism_twin') {
          dsp.tint = 0xff9cf2;
          dsp.alpha = 0.72;
          dsp.blendMode = 'add';
          this.overEntityGfx
            .moveTo(d.x - dFacing * 44, d.y - 24)
            .lineTo(d.x + dFacing * 52, d.y + 24)
            .stroke({ width: 4, color: 0xffd2fa, alpha: 0.78, cap: 'round' });
        } else {
          // future_echo: starlight afterimage with crisp countdown detonation ring!
          const urgent = d.life < 0.35;
          dsp.tint = urgent ? 0xffa675 : 0x9ef0ff;
          dsp.alpha = urgent ? 0.8 : 0.55;
          dsp.blendMode = 'add';
          const frac = Math.max(0, Math.min(1, 1 - d.life / Math.max(0.1, d.maxLife)));
          this.overEntityGfx
            .circle(d.x, d.y, 26 + frac * 54)
            .stroke({ width: urgent ? 3.5 : 2, color: urgent ? 0xff7854 : 0xa6f2ff, alpha: 0.55 + frac * 0.4 });
        }
      }
      for (let di = b.decoys.length; di < this.bossDecoyPool.length; di++) {
        this.bossDecoyPool[di].visible = false;
      }

      // Act 3 Honest Visual Tell: Blazing Golden True-Core Crown hovering above the REAL Noise Archon during Decoy Split!
      if (b.decoys.some((d) => d.kind === 'noise_decoy')) {
        const cy = drawY - spec[1] * 0.54 - 14 + Math.sin(elapsed * 8) * 4;
        this.overEntityGfx
          .poly([drawX - 18, cy + 8, drawX - 11, cy - 10, drawX, cy + 1, drawX + 11, cy - 10, drawX + 18, cy + 8])
          .fill({ color: 0xffe875, alpha: 0.96 })
          .stroke({ width: 2, color: 0xffffff, alpha: 0.98 });
        if (!this.debug.hideParticles) vfx.pushGlow(drawX, cy, 76, 0xffe875, 0.72);
      }

      // Orbiting mythic energy sigil crown behind boss so its silhouette breathes & reacts to phase/telegraph!
      if (!this.debug.hideParticles) {
        const crownR = r * (0.95 + (b.phase - 1) * 0.14);
        const rotA = elapsed * (b.phase >= 2 ? 2.2 : 1.1);
        for (let k = 0; k < 2 + b.phase; k++) {
          const a = rotA + (k * Math.PI * 2) / (2 + b.phase);
          const ox = b.x + Math.cos(a) * crownR;
          const oy = b.y + Math.sin(a) * (crownR * 0.55);
          this.entityGfx.circle(ox, oy, 3.2 + (b.state === 'telegraph' ? 1.8 : 0)).fill({ color: acc, alpha: 0.55 });
        }
        vfx.pushGlow(b.x, b.y, r * (isRoar ? 3.4 : 2.7), col, isBroken || b.state === 'telegraph' ? 0.68 : 0.42);
      }
    } else {
      this.bossSprite.visible = false;
      for (const sp of this.bossDecoyPool) sp.visible = false;
      this.entityGfx.ellipse(b.x, b.y, r * 1.08, r * 0.86).fill({ color: 0x0b1826, alpha: 0.82 }).stroke({ width: 3, color: col, alpha: 0.9 });
      this.entityGfx.circle(b.x + b.facing * 12, b.y - 4, 11).fill({ color: acc, alpha: 0.92 });
    }
  }

  private drawBossArticulatedRig(
    b: ActiveBossV2,
    cx: number,
    cy: number,
    elapsed: number,
    r: number,
    col: number,
    acc: number,
    teleProg: number
  ): void {
    const isTele = b.state === 'telegraph';
    const isAtk = b.state === 'attack';
    const isBroken = b.state === 'broken';
    const isRoar = b.state === 'phase_roar';
    const energy = isBroken ? 0.25 : isRoar ? 1.55 : isTele ? 1.2 + teleProg * 0.5 : isAtk ? 1.35 : 0.85;
    const flapSpeed = isBroken ? 1.8 : isTele || isAtk ? 11.5 : 5.4;
    const flap = Math.sin(elapsed * flapSpeed);

    if (b.id === 'overfit_husk') {
      // Twin translucent spectral whale-fins + trailing dorsal filaments reacting to rush & echo!
      for (const s of [-1, 1]) {
        const span = r * (1.25 + energy * 0.32);
        const lift = (isBroken ? 28 : -22 - flap * 24 * energy);
        this.entityGfx
          .moveTo(cx + s * 14, cy - 8)
          .quadraticCurveTo(cx + s * span * 0.65, cy + lift - 20, cx + s * span, cy + lift + 12)
          .quadraticCurveTo(cx + s * span * 0.55, cy + 16, cx + s * 14, cy + 12)
          .closePath()
          .fill({ color: col, alpha: 0.24 + (isTele ? 0.22 : 0) })
          .stroke({ width: 2.2, color: acc, alpha: 0.62 });
      }
    } else if (b.id === 'siphon_leviathan') {
      // 4 undulating abyssal bioluminescent gill-tendrils curling behind the Leviathan!
      for (let i = 0; i < 4; i++) {
        const side = i < 2 ? -1 : 1;
        const idx = i % 2;
        const len = r * (1.45 + idx * 0.45) * (isTele ? 1.2 : 1);
        const wave = Math.sin(elapsed * (5.2 + idx * 1.4) + i * 1.5) * 26 * energy;
        const ex = cx - b.facing * (len * 0.72) + side * (22 + idx * 18);
        const ey = cy - 20 + idx * 34 + wave;
        this.entityGfx
          .moveTo(cx, cy - 8 + idx * 16)
          .quadraticCurveTo((cx + ex) * 0.5, cy + wave * 1.4, ex, ey)
          .stroke({ width: 4.5 - idx * 1.2, color: col, alpha: 0.56, cap: 'round' });
        this.entityGfx.circle(ex, ey, 4.5).fill({ color: acc, alpha: 0.85 });
      }
    } else if (b.id === 'noise_archon') {
      // Articulated double prism moth-wings flapping energetically (droop when broken!)
      for (const s of [-1, 1]) {
        const wSpan = r * (1.58 + energy * 0.25);
        const upperY = cy - 42 + (isBroken ? 44 : flap * 32 * energy);
        const lowerY = cy + 28 + (isBroken ? 22 : -flap * 16 * energy);
        this.entityGfx
          .moveTo(cx + s * 10, cy - 10)
          .quadraticCurveTo(cx + s * wSpan * 0.65, upperY - 26, cx + s * wSpan, upperY)
          .quadraticCurveTo(cx + s * wSpan * 0.8, cy + 6, cx + s * 10, cy + 6)
          .closePath()
          .fill({ color: 0xb68cff, alpha: 0.28 + (isTele ? 0.2 : 0) })
          .stroke({ width: 2.2, color: acc, alpha: 0.74 });
        this.entityGfx
          .moveTo(cx + s * 8, cy + 6)
          .quadraticCurveTo(cx + s * wSpan * 0.55, lowerY + 18, cx + s * wSpan * 0.72, lowerY)
          .closePath()
          .fill({ color: col, alpha: 0.22 })
          .stroke({ width: 1.8, color: 0xffd2f8, alpha: 0.55 });
      }
    } else if (b.id === 'glass_heart_core') {
      // Articulated obsidian furnace-ribs opening like petals to reveal the blazing molten heart!
      const openFrac = isBroken ? 1.25 : b.phase >= 2 || isTele ? 0.95 + teleProg * 0.35 : 0.45 + 0.15 * Math.sin(elapsed * 3.5);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + elapsed * (b.phase >= 2 ? 0.65 : 0.25);
        const dist = r * (0.85 + openFrac * 0.45);
        const px = cx + Math.cos(a) * dist;
        const py = cy + Math.sin(a) * dist;
        this.entityGfx
          .moveTo(cx + Math.cos(a) * (r * 0.4), cy + Math.sin(a) * (r * 0.4))
          .lineTo(px, py)
          .stroke({ width: 5.5, color: 0x3b242c, alpha: 0.85, cap: 'round' });
        this.entityGfx.circle(px, py, 5.5).fill({ color: acc, alpha: 0.88 });
      }
      this.overEntityGfx.circle(cx, cy, 12 + openFrac * 8).fill({ color: 0xffe49c, alpha: 0.45 + openFrac * 0.25 });
    } else if (b.id === 'mirage_heron') {
      // Articulated sweeping iridescent crane-wings (3 layered feather tips per side!)
      for (const s of [-1, 1]) {
        for (let f = 0; f < 3; f++) {
          const span = r * (1.7 - f * 0.22) * (isTele ? 1.15 : 1);
          const wy = cy - 26 + f * 18 + (isBroken ? 38 : Math.sin(elapsed * flapSpeed - f * 0.5) * 28 * energy);
          this.entityGfx
            .moveTo(cx + s * 10, cy - 8 + f * 6)
            .quadraticCurveTo(cx + s * span * 0.55, wy - 18, cx + s * span, wy)
            .stroke({ width: 4.5 - f * 0.9, color: f === 0 ? 0xffa6f0 : acc, alpha: 0.72 - f * 0.12, cap: 'round' });
        }
      }
    } else if (b.id === 'compute_oracle') {
      // Counter-rotating twin geometric astrolabe logic rings + 4 orbiting crystal nodes!
      const rot1 = elapsed * (isTele ? 2.8 : 1.1);
      const rot2 = -elapsed * (isTele ? 2.2 : 0.85);
      const r1 = r * 1.38;
      const r2 = r * 1.12;
      this.entityGfx.circle(cx, cy, r1).stroke({ width: 2.2, color: acc, alpha: 0.55 });
      this.entityGfx.ellipse(cx, cy, r2, r2 * 0.44).stroke({ width: 2, color: 0x9cf8ff, alpha: 0.5 });
      for (let k = 0; k < 4; k++) {
        const a1 = rot1 + (k * Math.PI) * 0.5;
        const a2 = rot2 + (k * Math.PI) * 0.5;
        this.entityGfx.circle(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, 5.5).fill({ color: 0xffe48a, alpha: 0.9 });
        this.entityGfx.circle(cx + Math.cos(a2) * r2, cy + Math.sin(a2) * r2 * 0.44, 4.2).fill({ color: 0xffffff, alpha: 0.85 });
      }
    } else {
      // perfect_prediction: 4-wing seraphic starlight rigging + rotating golden singularity halo + 1B seed core!
      for (const s of [-1, 1]) {
        for (const tier of [0, 1]) {
          const span = r * (tier === 0 ? 1.85 : 1.35) * (isRoar ? 1.2 : 1);
          const wy = cy + (tier === 0 ? -44 : 20) + (isBroken ? 32 : Math.sin(elapsed * flapSpeed + tier) * 26 * energy);
          this.entityGfx
            .moveTo(cx + s * 12, cy + (tier === 0 ? -12 : 10))
            .quadraticCurveTo(cx + s * span * 0.6, wy - 22, cx + s * span, wy)
            .quadraticCurveTo(cx + s * span * 0.55, cy + (tier === 0 ? 4 : 26), cx + s * 12, cy + (tier === 0 ? 4 : 22))
            .closePath()
            .fill({ color: tier === 0 ? 0xa6f6ff : 0xffe49c, alpha: 0.25 + (isTele ? 0.2 : 0) })
            .stroke({ width: 2.4, color: 0xffffff, alpha: 0.72 });
        }
      }
      this.entityGfx.circle(cx, cy - r * 0.92, r * 0.48).stroke({ width: 2.8, color: 0xffe885, alpha: 0.78 });
      const beat = 4.5 + Math.sin(elapsed * 6.4) * 1.4;
      this.overEntityGfx.circle(cx, cy - 6, beat).fill({ color: 0xffffff, alpha: 0.96 });
    }
  }

  /**
   * Real Model-Driven AI Growth Expressions (Section 6 — 100% bound to live JEPA+MPC outputs, ZERO fake progress bars!):
   *  - Orbiting Seed Spark: irregular flicker when uncertainty is high -> calm steady radiance as confidence grows
   *  - Translucent Future Ghost ("반투명 잔상") at predicted (dx, dy)
   *  - Chosen Action Light Trail ("빛의 궤적") along branches[0]
   *  - Branching Candidate Futures ("분기되는 잔상") along branches[1..2] (Act 6+ / Autonomy / Trial)
   *  - Red Prediction-Mismatch Ripple ("붉은 파동") when real latent surprise spikes
   *  - Online Adaptation Shimmer when test-time adaptation updates weights
   */
  private drawAiMindProjections(
    player: PlayerVisualV2,
    ai: AiVisualState,
    elapsed: number,
    domColor: number,
    vfx: VfxSystem
  ): void {
    const px = player.x;
    const py = player.y - 22;
    const conf = Math.max(0, Math.min(1, ai.confidence));
    const unc = Math.max(0.05, Math.min(1.8, ai.uncertainty));

    // 1. Companion JEPA Seed Spark (irregular jitter when uncertain -> steady halo when accurate!)
    const jitterAmp = (1 - conf) * 8.5 * Math.min(1.4, unc);
    const orbitAng = elapsed * (2.1 + (1 - conf) * 2.4);
    const ox = px - player.facing * 24 + Math.cos(orbitAng) * (10 + jitterAmp * 0.4) + Math.sin(elapsed * 23) * jitterAmp * 0.28;
    const oy = py - 24 + Math.sin(orbitAng * 1.3) * (6 + jitterAmp * 0.35) + Math.cos(elapsed * 19) * jitterAmp * 0.25;
    const flicker = conf < 0.35 ? 0.55 + 0.45 * Math.abs(Math.sin(elapsed * 18 + ox * 0.1)) : 0.92 + 0.08 * Math.sin(elapsed * 5);
    const sparkCol = ai.isAutonomyActive ? 0xffe885 : ai.isPartialAssist ? 0x80ffdb : domColor;
    this.overEntityGfx.circle(ox, oy, 7.5 + conf * 3.5).fill({ color: sparkCol, alpha: 0.24 * flicker });
    this.overEntityGfx.circle(ox, oy, 3.6 + conf * 1.4).fill({ color: 0xffffff, alpha: 0.92 * flicker });
    if (conf > 0.45) {
      this.overEntityGfx.circle(ox, oy, 11 + conf * 4).stroke({ width: 1.3, color: sparkCol, alpha: 0.45 * conf });
    }

    // 2. Branching Candidate Futures ("분기되는 잔상") & Chosen Light Trajectory ("빛의 궤적")
    const showBranches = ai.actStage >= 6 || ai.isAutonomyActive || ai.isPartialAssist;
    const showTrail = ai.actStage >= 3 || ai.isAutonomyActive || ai.isPartialAssist || ai.trainSteps >= 12;
    if (showTrail && ai.branches.length > 0) {
      const maxBranchCount = showBranches ? Math.min(3, ai.branches.length) : 1;
      for (let bIdx = maxBranchCount - 1; bIdx >= 0; bIdx--) {
        const br = ai.branches[bIdx];
        if (!br || br.points.length === 0) continue;
        const isMain = bIdx === 0;
        const baseAlpha = isMain ? (ai.isAutonomyActive ? 0.72 : 0.48) : 0.24;
        const width = isMain ? (ai.isAutonomyActive ? 3.2 : 2.2) : 1.5;

        let lx = px;
        let ly = py;
        for (let pIdx = 0; pIdx < br.points.length; pIdx++) {
          const pt = br.points[pIdx];
          const nx = px + pt.dx;
          const ny = py + pt.dy;
          const segCol = pt.hazard > 0.45 ? 0xff6b82 : isMain ? sparkCol : 0xa6e8ff;
          this.overEntityGfx
            .moveTo(lx, ly)
            .lineTo(nx, ny)
            .stroke({ width, color: segCol, alpha: baseAlpha * (1 - pIdx * 0.16), cap: 'round' });
          lx = nx;
          ly = ny;
        }
        // Translucent Future-State Ghost ("반투명 잔상") at trajectory endpoint!
        const endPt = br.points[br.points.length - 1];
        const gx = px + endPt.dx;
        const gy = py + endPt.dy;
        const ghostR = isMain ? 10 : 6.5;
        const ghostCol = endPt.hazard > 0.45 ? 0xff7088 : isMain ? 0xdffeff : 0x9cf0ff;
        this.overEntityGfx.circle(gx, gy, ghostR).fill({ color: ghostCol, alpha: isMain ? 0.24 : 0.14 });
        this.overEntityGfx.circle(gx, gy, ghostR * 0.55).stroke({ width: 1.5, color: 0xffffff, alpha: isMain ? 0.52 : 0.26 });
      }
    }

    // 3. Red Prediction-Mismatch Ripple ("붉은 파동" — fires ONLY on genuine latent prediction surprise!)
    if (ai.surprisePulseT > 0.02) {
      const f = ai.surprisePulseT;
      const rad = 18 + (1 - f) * 56;
      this.overEntityGfx.circle(px, py, rad).stroke({ width: 2.6 * f + 1, color: 0xff5a74, alpha: 0.75 * f });
      this.overEntityGfx.circle(px, py, rad * 0.72).stroke({ width: 1.4, color: 0xffb3c1, alpha: 0.45 * f });
    }

    // 4. Online Adaptation Neural Shimmer (live test-time weight update pulse during THE UNKNOWN!)
    if (ai.onlineAdaptPulseT > 0.02) {
      const f = ai.onlineAdaptPulseT;
      const rad = 26 + (1 - f) * 44;
      this.overEntityGfx.circle(px, py, rad).stroke({ width: 2.4, color: 0xffe875, alpha: 0.8 * f });
      for (let k = 0; k < 6; k++) {
        const a = elapsed * 4.5 + (k * Math.PI) / 3;
        this.overEntityGfx
          .circle(px + Math.cos(a) * rad * 0.82, py + Math.sin(a) * rad * 0.82, 3.2 * f + 1)
          .fill({ color: 0x9cf8ff, alpha: 0.9 * f });
      }
    }

    // 5. Autonomous Control / Partial Assist Radiant Ring
    if (ai.isAutonomyActive || ai.isPartialAssist) {
      const haloR = 32 + Math.sin(elapsed * 5.2) * 3;
      this.overEntityGfx
        .circle(px, py, haloR)
        .stroke({ width: ai.isAutonomyActive ? 2.2 : 1.5, color: ai.isAutonomyActive ? 0xffe885 : 0x7ef8e6, alpha: 0.52 });
      if (!this.debug.hideParticles) {
        vfx.pushGlow(ox, oy, 44, sparkCol, 0.35);
      }
    }
  }

  /**
   * Procedural "THE UNKNOWN" Graduation Trial Boss Renderer:
   * Every seed produces a distinct silhouette, color harmony, wing/ring count,
   * honest attack telegraph lines, and exposed recovery core reticle!
   */
  private drawUnknownBoss(b: ActiveUnknownBoss, elapsed: number, vfx: VfxSystem): void {
    const { spec } = b;
    const r = spec.radius;
    const isTele = b.state === 'telegraph';
    const isAtk = b.state === 'attack';
    const isExposed = b.state === 'recover' || b.state === 'broken';
    const teleProg = isTele ? Math.max(0, Math.min(1, 1 - b.stateT / Math.max(0.1, b.stateDur))) : 0;
    const flash = b.hitFlash > 0;
    const bodyCol = flash ? 0xffffff : isExposed ? 0xbef9ff : spec.color;
    const accCol = flash ? 0xffffff : isTele ? 0xff8c66 : spec.accent;
    const cx = b.x + (flash ? Math.sin(elapsed * 140) * 5 : 0);
    const cy = b.y + Math.sin(elapsed * 3.1) * (isExposed ? 4 : 8);

    // Honest Telegraph Geometry before active attacks so both player & AI visually perceive the threat!
    if (isTele) {
      const pulse = 0.55 + 0.45 * Math.sin(elapsed * 26);
      this.overEntityGfx.circle(cx, cy, r * (1.25 + teleProg * 0.45)).stroke({ width: 3.2, color: 0xff9a62, alpha: 0.72 * pulse });
      if (b.activeMove === 'lunge_charge') {
        const endX = cx + b.facing * 420;
        this.overEntityGfx
          .moveTo(cx, cy + 16)
          .lineTo(endX, cy + 16)
          .stroke({ width: 6 * teleProg + 2, color: 0xff6e7a, alpha: 0.52 * pulse, cap: 'round' });
      } else if (b.activeMove === 'ground_shockwave') {
        this.overEntityGfx
          .moveTo(cx - 280, cy + 44)
          .lineTo(cx + 280, cy + 44)
          .stroke({ width: 5, color: spec.accent, alpha: 0.65 * pulse });
      }
    }

    // Articulated wings / geometric fins / orbiting rings per procedural silhouette
    const wingSpan = r * (1.55 + (isTele ? teleProg * 0.3 : isAtk ? 0.2 : 0));
    const flap = Math.sin(elapsed * (isTele ? 12 : 4.2)) * (isExposed ? 10 : 24);
    for (let w = 0; w < spec.wingCount; w++) {
      const side = w % 2 === 0 ? -1 : 1;
      const tier = Math.floor(w / 2);
      if (spec.silhouette === 'seraph' || spec.silhouette === 'leviathan') {
        const wy = cy - 26 + tier * 24 + flap * (1 - tier * 0.2);
        this.entityGfx
          .moveTo(cx + side * r * 0.35, cy + tier * 8)
          .quadraticCurveTo(cx + side * wingSpan * 0.6, wy - 20, cx + side * wingSpan, wy)
          .quadraticCurveTo(cx + side * wingSpan * 0.55, cy + 18 + tier * 10, cx + side * r * 0.25, cy + 12 + tier * 8)
          .closePath()
          .fill({ color: bodyCol, alpha: 0.32 })
          .stroke({ width: 2.5, color: accCol, alpha: 0.85 });
      } else if (spec.silhouette === 'prism') {
        const ang = elapsed * (1.3 + tier * 0.4) * side + (w * Math.PI * 2) / spec.wingCount;
        const px1 = cx + Math.cos(ang) * (r * 1.48);
        const py1 = cy + Math.sin(ang) * (r * 1.48);
        this.entityGfx
          .poly([px1, py1 - 14, px1 + 11, py1, px1, py1 + 14, px1 - 11, py1])
          .fill({ color: accCol, alpha: 0.55 })
          .stroke({ width: 1.8, color: 0xffffff, alpha: 0.88 });
      } else {
        // monolith floating shards
        const ang = elapsed * 0.9 + (w * Math.PI * 2) / spec.wingCount;
        const sx = cx + Math.cos(ang) * (r * 1.38);
        const sy = cy + Math.sin(ang) * (r * 0.85);
        this.entityGfx
          .rect(sx - 6, sy - 16, 12, 32)
          .fill({ color: bodyCol, alpha: 0.5 })
          .stroke({ width: 1.8, color: accCol, alpha: 0.85 });
      }
    }

    // Core Silhouette Body
    if (spec.silhouette === 'prism') {
      const pts: number[] = [];
      for (let i = 0; i < 6; i++) {
        const a = elapsed * 0.8 + (i * Math.PI) / 3;
        pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      this.entityGfx.poly(pts).fill({ color: 0x0b1628, alpha: 0.86 }).stroke({ width: 3.2, color: bodyCol, alpha: 0.95 });
    } else if (spec.silhouette === 'monolith') {
      this.entityGfx
        .roundRect(cx - r * 0.72, cy - r * 1.05, r * 1.44, r * 2.1, 14)
        .fill({ color: 0x0b1628, alpha: 0.88 })
        .stroke({ width: 3.2, color: bodyCol, alpha: 0.95 });
    } else {
      this.entityGfx
        .circle(cx, cy, r)
        .fill({ color: 0x0b1628, alpha: 0.82 })
        .stroke({ width: 3.5, color: bodyCol, alpha: 0.96 });
      this.entityGfx.circle(cx, cy, r * 0.72).stroke({ width: 1.8, color: accCol, alpha: 0.75 });
    }

    // Living Inner Neural Eye / Singularity Core
    const coreR = r * (0.28 + (b.phase === 2 ? 0.08 : 0)) + Math.sin(elapsed * 8) * 3;
    this.overEntityGfx.circle(cx, cy, coreR * 1.5).fill({ color: accCol, alpha: 0.36 });
    this.overEntityGfx.circle(cx, cy, coreR).fill({ color: 0xffffff, alpha: 0.96 });

    // Exposed Punish Window Reticle!
    if (isExposed) {
      const er = r * 1.18 + Math.sin(elapsed * 16) * 4;
      this.overEntityGfx.circle(cx, cy, er).stroke({ width: 2.8, color: 0x7ef8ff, alpha: 0.84 });
    }

    if (!this.debug.hideParticles) {
      vfx.pushGlow(cx, cy, r * 2.8, isTele ? 0xff8c66 : bodyCol, isAtk ? 0.75 : 0.5);
    }
  }
}
