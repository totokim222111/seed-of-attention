import type { CommonAbilityId } from '../engine/saveSystem';
import type { EchoMediumKind } from '../engine/echoSystem';
import type { BiomeTheme } from '../engine/terrainArt';

export interface PlatformV2 {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind?:
    | 'solid'
    | 'oneway'
    | 'slope'
    | 'sleeping_root'  // First 90s: lifted by reflection's jump height!
    | 'breakable_shell' // Broken by slam / husk echo
    | 'secret_wall'    // Discoverable cracked wall shattered with J revealing hidden treasure!
    | 'fake_mirage'     // Act 5: mirage bridge verified by water drip / pebble
    | 'phase_mirror'    // Act 5: mirror wall crossed with generalize
    | 'crumble'
    | 'moving'
    | 'hazard_bramble';
  slopeLeftY?: number;
  slopeRightY?: number;
  moveX?: number;
  moveY?: number;
  moveSpeed?: number;
  /** Gate disappears when this worldFlag is set */
  openWhenFlag?: string;
  /** Platform appears only when this worldFlag is set (e.g., Act 2 drained lake / Act 4 heart pulse) */
  appearWhenFlag?: string;
  surface?: 'moss' | 'water' | 'scale' | 'glass' | 'stone';
}

export interface MediumSpawnV2 {
  id: string;
  kind: EchoMediumKind;
  x: number;
  y: number;
  earlyAssist?: boolean;
  bellPitch?: number;
  reflectAngle?: number;
  /** Optional flag triggered when resonance wave hits this flower/scar */
  triggersFlag?: string;
}

export interface EnemySpawnV2 {
  id: string;
  oppId: string;
  kind:
    | 'shell_beetle'    // Act 1: pushes grass telegraph, shell cracks inward on hit
    | 'damselfly'       // Act 1: aims down at water from above
    | 'absorber_eel'    // Act 2: swallows distant pulse at end of long lane -> bypass via echo
    | 'noise_swarm'     // Act 3: spawns decoy target among branches
    | 'bandwidth_kiln'  // Act 4: burns single-lane waves -> split & rejoin
    | 'mirage_bird'     // Act 5: builds confident false paths
    | 'shadow_calc';    // Act 6: over-calculates shadows
  x: number;
  y: number;
  patrol?: number;
}

export interface PickupV2 {
  id: string;
  x: number;
  y: number;
  kind: 'byte_drop' | 'seed_husk' | 'ability' | 'tablet' | 'charm' | 'vital_dew';
  bytes?: string; // Exact integer string (BigInt safe!)
  dust?: number;
  abilityId?: CommonAbilityId;
  tabletId?: string;
  charmId?: string;
  /** Optional worldFlag required before this pickup can be collected (prevents bypass grabs!) */
  requiresFlag?: string;
  label?: string;
}

export interface PortalV2 {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  targetRoomId: string;
  targetX: number;
  targetY: number;
  dir: 'left' | 'right' | 'up' | 'down';
  requiresFlag?: string;
  requiresFlags?: string[];
  obstacleLabel?: string;
  label: string;
}

export interface OpportunityZoneV2 {
  oppId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  freeChoices: boolean;
  label: string;
}

export type BossIdV2 =
  | 'overfit_husk'       // Act 1 gatekeeper: learns player's last 2 attack paths, blocks 1, opens 2; slam breaks ceiling!
  | 'siphon_leviathan'   // Act 2: vanishing gradient abyssal eel
  | 'noise_archon'       // Act 3: multi-eye canopy swarm queen
  | 'glass_heart_core'   // Act 4: parallel transformer kiln heart
  | 'mirage_heron'       // Act 5: out-of-distribution mirror sovereign
  | 'compute_oracle'     // Act 6: sever one link to open the way!
  | 'perfect_prediction';// Act 7: copies your familiar route, cannot predict another being stepping in!

export interface RoomDefV2 {
  id: string;
  act: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  biome: BiomeTheme;
  name: string;
  purpose: string;
  firstSight: string;
  primaryInput: string;
  optionalRoute: string;
  returnReason: string;
  gridX: number;
  gridY: number;
  mapW: number; // proportional room width on Fog-of-War map
  mapH: number; // proportional room height on Fog-of-War map
  width: number;
  height: number;
  bgKey: string;
  bgm: 'act1' | 'act2_3' | 'act4' | 'act5' | 'act6_7' | 'boss';
  waterY: number | null;
  whaleEye?: { x: number; y: number };
  whiteScar?: { x: number; y: number; w: number; h: number; flag: string };
  darkFin?: { x: number; y: number; w: number; h: number };
  reeds?: { x0: number; x1: number; y: number; count: number; color?: number }[];
  updrafts?: { x: number; y: number; w: number; h: number; power: number }[];
  platforms: PlatformV2[];
  mediums: MediumSpawnV2[];
  enemies: EnemySpawnV2[];
  pickups: PickupV2[];
  opportunities: OpportunityZoneV2[];
  portals: PortalV2[];
  shrine?: { id: string; x: number; y: number; name: string };
  bossId?: BossIdV2;
  bossPos?: { x: number; y: number };
  isTiltEscape?: boolean;
  isWaterEmergeScene?: boolean;
  isFinalPondScene?: boolean;
  isGym?: boolean;
  openLeft?: boolean;
  openRight?: boolean;
  openTop?: boolean;
  openBottom?: boolean;
}

function wrapRoom(cfg: Omit<RoomDefV2, 'platforms'> & { platforms: PlatformV2[] }): RoomDefV2 {
  const W = cfg.width;
  const H = cfg.height;
  const T = 44;
  const bounds: PlatformV2[] = [];
  if (!cfg.openLeft) bounds.push({ x: 0, y: 0, w: T, h: H, kind: 'solid', surface: 'stone' });
  if (!cfg.openRight) bounds.push({ x: W - T, y: 0, w: T, h: H, kind: 'solid', surface: 'stone' });
  if (!cfg.openTop) bounds.push({ x: 0, y: 0, w: W, h: T, kind: 'solid', surface: 'stone' });
  if (!cfg.openBottom) bounds.push({ x: 0, y: H - T, w: W, h: T, kind: 'solid', surface: 'moss' });
  return { ...cfg, platforms: [...bounds, ...cfg.platforms] };
}

export const WORLD_V2_ROOMS: RoomDefV2[] = [
  // =========================================================================
  // ACT 1 · 침묵의 전처리 습지 (First 90s -> First 12-15m Complete Loop!)
  // =========================================================================
  wrapRoom({
    id: 'm1_pond',
    act: 1,
    biome: 1,
    name: '태초의 연못',
    purpose: '첫 90초 핵심 서사: 1 B 물방울, 반영의 첫 따라 뛰기, 잠든 뿌리 기울기, 기억 고래의 눈 개안, 첫 껍질벌레 교전, 흰 흉터 암시',
    firstSight: '어두운 이끼 위 1 B 빛점, 우측 상단 흰 흉터 사선광, 수면 반사, 멀리 잠든 고래 등',
    primaryInput: '좌우 이동, 짧은/긴 점프, 공통 빛 펄스(J)',
    optionalRoute: '긴 점프 씨껍질 보상, 고래 등지느러미 끝 숙련 도약, 우측 상단 흰 흉터 귀환로',
    returnReason: '1막 보스 격파 후 흰 흉터 위 귀환 + 2막 배수 후 연못 아래 수중 둥지 + 3막 수관 바깥 연결',
    gridX: 0,
    gridY: 3,
    mapW: 2.2,
    mapH: 1.2,
    width: 2480,
    height: 920,
    bgKey: 'bg_v2_pond_a',
    bgm: 'act1',
    waterY: 796,
    whaleEye: { x: 1270, y: 704 },
    whiteScar: { x: 1860, y: 92, w: 46, h: 175, flag: 'act1_scar_returned' },
    darkFin: { x: 1580, y: 515, w: 170, h: 195 },
    openRight: true,
    openBottom: true,
    shrine: { id: 'shrine_m1_pond', x: 190, y: 726, name: '연못 물거울' },
    reeds: [
      { x0: 120, x1: 420, y: 726, count: 16, color: 0x4ca68d },
      { x0: 470, x1: 720, y: 668, count: 12, color: 0x5ab89b },
      { x0: 1750, x1: 2150, y: 742, count: 16, color: 0x459985 },
    ],
    platforms: [
      // Left mossy shore (generous launch ledge & Water-Mirror Shrine)
      { x: 44, y: 726, w: 366, h: 194, kind: 'solid', surface: 'moss' },
      // Cliff Gap 1 (100px: 410->510) -> Stepped mossy island + high optional husk ledge
      { x: 510, y: 668, w: 300, h: 252, kind: 'solid', surface: 'moss' },
      { x: 575, y: 572, w: 165, h: 26, kind: 'oneway', surface: 'moss' },
      // Cliff Gap 2 (105px: 810->915) -> Sleeping Root slope rising onto Whale Spine terrace!
      { id: 'pond_sleeping_root', x: 915, y: 652, w: 235, h: 32, kind: 'sleeping_root', slopeLeftY: 652, slopeRightY: 594, surface: 'moss' },
      { x: 1145, y: 596, w: 320, h: 204, kind: 'solid', surface: 'scale' },
      // Cliff Gap 3 (100px: 1465->1565) -> Moving mossy island (with true player carry!) + dorsal fin upper ledge
      { x: 1565, y: 626, w: 190, h: 26, kind: 'moving', moveX: 34, moveY: 0, moveSpeed: 1.25, surface: 'moss' },
      { x: 1580, y: 496, w: 190, h: 26, kind: 'oneway', surface: 'scale' },
      // Cliff Gap 4 (110px: 1755->1865) -> First combat terrace with floor bramble & Shell Beetle!
      { x: 1865, y: 710, w: 380, h: 210, kind: 'solid', surface: 'scale' },
      { x: 1962, y: 694, w: 54, h: 16, kind: 'hazard_bramble', surface: 'stone' },
      // Cliff Gap 5 (95px: 2245->2340) -> Exit shore toward Token Mire!
      { x: 2340, y: 656, w: 140, h: 264, kind: 'solid', surface: 'moss' },
      // Upper White Scar return gallery (12-15m return from Act 1 Backside!)
      { x: 1660, y: 310, w: 440, h: 34, kind: 'oneway', surface: 'scale' },
      { id: 'pond_scar_bridge', x: 1120, y: 360, w: 460, h: 28, kind: 'oneway', surface: 'moss', appearWhenFlag: 'act1_scar_returned' },
      // Submerged drain seal (opens in Act 2 for Sunken Nest return loop)
      { id: 'pond_drain_seal', x: 920, y: 876, w: 240, h: 44, kind: 'solid', openWhenFlag: 'act2_drained', surface: 'scale' },
    ],
    mediums: [
      { id: 'med_pond_1', kind: 'bud', x: 2265, y: 610, earlyAssist: true, bellPitch: 0 },
      { id: 'med_pond_scar', kind: 'scar', x: 1860, y: 260 },
    ],
    enemies: [
      { id: 'en_pond_beetle', oppId: 'opp_pond_first_beetle', kind: 'shell_beetle', x: 2105, y: 688, patrol: 85 },
    ],
    pickups: [
      { id: 'pk_pond_husk', x: 595, y: 536, kind: 'seed_husk', bytes: '16', dust: 15, label: '높은 씨껍질' },
      { id: 'pk_pond_fin', x: 1645, y: 458, kind: 'byte_drop', bytes: '24', dust: 20, label: '등지느러미 기억' },
      { id: 'pk_pond_tab1', x: 1760, y: 268, kind: 'tablet', tabletId: 'tab_1', bytes: '120', requiresFlag: 'act1_scar_returned', label: '제1기억 · 첫 물방울' },
    ],
    opportunities: [
      { oppId: 'opp_pond_first_beetle', x: 1500, y: 500, w: 620, h: 300, freeChoices: true, label: '연못 첫 껍질벌레' },
    ],
    portals: [
      { id: 'pt_pond_to_mire', x: 2436, y: 460, w: 44, h: 220, targetRoomId: 'm1_mire', targetX: 90, targetY: 220, dir: 'right', label: '토큰의 늪지' },
      { id: 'pt_pond_to_sunken', x: 930, y: 868, w: 220, h: 52, targetRoomId: 'm1_sunken', targetX: 280, targetY: 160, dir: 'down', requiresFlag: 'act2_drained', obstacleLabel: '물 아래 잠긴 틈', label: '수몰된 둥지' },
      { id: 'pt_pond_to_back', x: 2040, y: 150, w: 60, h: 170, targetRoomId: 'm1_backside', targetX: 160, targetY: 540, dir: 'right', requiresFlag: 'act1_scar_returned', obstacleLabel: '닿지 않는 흰 흉터', label: '연못의 뒷면' },
    ],
  }),

  wrapRoom({
    id: 'm1_mire',
    act: 1,
    biome: 2,
    name: '토큰의 늪지',
    purpose: '시점이 뿌리 아래로 내려가는 세로 공간. 굽은 갈대의 탄성과 자유로운 짧은 대시 습득',
    firstSight: '천장을 덮은 거대한 젖은 뿌리들과 수중 아래에서 올라오는 청록 역광',
    primaryInput: '낙하 제어, 짧은 대시(Shift)',
    optionalRoute: '상단 대시 연속 물길 보상 vs 아래 안전 둥지 복귀',
    returnReason: '되울림(F) 획득 후 중앙 수직 갈래 상단 보물 회수',
    gridX: 2,
    gridY: 3,
    mapW: 1.6,
    mapH: 1.6,
    width: 1960,
    height: 1180,
    bgKey: 'bg_v2_mire',
    bgm: 'act1',
    waterY: 1090,
    openLeft: true,
    openRight: true,
    reeds: [
      { x0: 120, x1: 420, y: 980, count: 14, color: 0x3eb89c },
      { x0: 840, x1: 1180, y: 890, count: 12, color: 0x45cca8 },
    ],
    platforms: [
      // Entry high root shelf
      { x: 44, y: 280, w: 320, h: 36, kind: 'solid', surface: 'moss' },
      // Stepping descending & return mossy ledges (bi-directional climb back to m1_pond guaranteed!)
      { x: 220, y: 380, w: 220, h: 26, kind: 'oneway', surface: 'moss' },
      { x: 440, y: 470, w: 280, h: 30, kind: 'oneway', surface: 'moss' },
      { x: 450, y: 580, w: 210, h: 26, kind: 'oneway', surface: 'moss' },
      { x: 140, y: 690, w: 300, h: 32, kind: 'oneway', surface: 'moss' },
      { x: 320, y: 830, w: 220, h: 26, kind: 'oneway', surface: 'moss' },
      // Flooded safe nest at bottom-left + secret cave
      { x: 44, y: 980, w: 516, h: 200, kind: 'solid', surface: 'water' },
      // Discoverable cracked root-wall & sealed alcove roof hiding a secret Vital Dew on the far-left nest!
      { x: 44, y: 856, w: 156, h: 28, kind: 'solid', surface: 'moss' },
      { id: 'secret_mire_wall', x: 168, y: 884, w: 32, h: 96, kind: 'secret_wall', openWhenFlag: 'secret_mire_broken', surface: 'moss' },
      // v15.2 Fair Rhythmic Cliff & Moving-Platform Gauntlet (98..112px leaps + true player carry!)
      { x: 660, y: 906, w: 335, h: 274, kind: 'solid', surface: 'moss' },
      { x: 785, y: 890, w: 52, h: 16, kind: 'hazard_bramble', surface: 'stone' },
      { x: 1095, y: 842, w: 190, h: 26, kind: 'moving', moveX: 28, moveY: 16, moveSpeed: 1.2, surface: 'glass' },
      { x: 1385, y: 784, w: 255, h: 396, kind: 'solid', surface: 'moss' },
      { x: 1740, y: 740, w: 220, h: 440, kind: 'solid', surface: 'scale' },
      // Upper skilled dash water-path!
      { x: 860, y: 510, w: 260, h: 28, kind: 'oneway', surface: 'moss' },
      { x: 1280, y: 470, w: 280, h: 28, kind: 'oneway', surface: 'moss' },
    ],
    mediums: [
      { id: 'med_mire_high', kind: 'bud', x: 690, y: 620 },
      { id: 'med_mire_top', kind: 'bud', x: 1150, y: 460 },
    ],
    enemies: [
      { id: 'en_mire_1', oppId: 'opp_mire_nest', kind: 'shell_beetle', x: 895, y: 880, patrol: 55 },
      { id: 'en_mire_2', oppId: 'opp_mire_exit', kind: 'damselfly', x: 1510, y: 625, patrol: 120 },
    ],
    pickups: [
      { id: 'ab_short_dash', x: 420, y: 932, kind: 'ability', abilityId: 'short_dash', bytes: '64', label: '공중 2단 점프 & 질주 공명' },
      { id: 'pk_mire_upper', x: 1410, y: 426, kind: 'seed_husk', bytes: '48', dust: 35, label: '뿌리 천장 씨껍질' },
      { id: 'pk_mire_b1', x: 920, y: 466, kind: 'byte_drop', bytes: '28', dust: 15 },
      { id: 'pk_mire_secret_dew', x: 98, y: 938, kind: 'vital_dew', bytes: '96', dust: 60, requiresFlag: 'secret_mire_broken', label: '비밀 뿌리 동굴의 이슬 (최대 생명 +20)' },
    ],
    opportunities: [
      { oppId: 'opp_mire_nest', x: 700, y: 650, w: 500, h: 340, freeChoices: true, label: '늪지 중앙 돌파' },
      { oppId: 'opp_mire_exit', x: 1200, y: 420, w: 660, h: 440, freeChoices: true, label: '늪지 상하 갈래' },
    ],
    portals: [
      { id: 'pt_mire_to_pond', x: 0, y: 120, w: 44, h: 190, targetRoomId: 'm1_pond', targetX: 2360, targetY: 600, dir: 'left', label: '태초의 연못' },
      { id: 'pt_mire_to_scale', x: 1916, y: 550, w: 44, h: 210, targetRoomId: 'm1_scale', targetX: 90, targetY: 660, dir: 'right', label: '비늘 회랑' },
    ],
  }),

  wrapRoom({
    id: 'm1_scale',
    act: 1,
    biome: 1,
    name: '비늘 회랑',
    purpose: '3스타일 자유 교전장: 껍질벌레(지상)와 실잠자리(공중) 조합. 끝에서 내 습관의 첫 흔적(파문/꼬리/위성)이 나타남',
    firstSight: '수평으로 겹겹이 밀려드는 거대 고래 비늘 아치와 틈새의 은빛 물줄기',
    primaryInput: '점프 + 대시 + 공통 펄스(탭/모으기/내리찍기/스치기/원격)',
    optionalRoute: '적을 밟아 상단 비늘 아치를 가로질러 전투 우회 가능',
    returnReason: '되울림(F)으로 회랑 상단 비늘 틈 비밀 기억 회수',
    gridX: 4,
    gridY: 3,
    mapW: 2.0,
    mapH: 1.0,
    width: 2240,
    height: 880,
    bgKey: 'bg_v2_scale',
    bgm: 'act1',
    waterY: 822,
    openLeft: true,
    openRight: true,
    platforms: [
      // v15.2 Fair Stepped Scale Cliffs + Moving Platforms (with player carry) + Floor Brambles!
      { x: 44, y: 716, w: 332, h: 164, kind: 'solid', surface: 'scale' },
      { x: 478, y: 664, w: 312, h: 216, kind: 'solid', surface: 'scale' },
      { x: 892, y: 620, w: 195, h: 26, kind: 'moving', moveX: 30, moveY: 0, moveSpeed: 1.25, surface: 'glass' },
      { x: 1190, y: 682, w: 365, h: 198, kind: 'solid', surface: 'scale' },
      { x: 1326, y: 666, w: 54, h: 16, kind: 'hazard_bramble', surface: 'stone' },
      { x: 1660, y: 634, w: 190, h: 26, kind: 'moving', moveX: 0, moveY: 24, moveSpeed: 1.3, surface: 'glass' },
      { x: 1955, y: 658, w: 285, h: 222, kind: 'solid', surface: 'scale' },
      // Mid-air scale ledges enabling aerial chains, slam drops, AND spacing lines!
      { x: 420, y: 505, w: 220, h: 26, kind: 'oneway', surface: 'scale' },
      { x: 960, y: 466, w: 240, h: 26, kind: 'oneway', surface: 'scale' },
      { x: 1460, y: 505, w: 240, h: 26, kind: 'oneway', surface: 'scale' },
      // High secret scale alcove guarded by a sealed roof + cracked crystal-scale wall!
      { x: 1860, y: 486, w: 330, h: 26, kind: 'oneway', surface: 'scale' },
      { x: 1995, y: 364, w: 245, h: 28, kind: 'solid', surface: 'scale' },
      { id: 'secret_scale_wall', x: 1995, y: 392, w: 32, h: 94, kind: 'secret_wall', openWhenFlag: 'secret_scale_broken', surface: 'scale' },
    ],
    mediums: [
      { id: 'med_scale_1', kind: 'husk', x: 840, y: 530 },
      { id: 'med_scale_2', kind: 'bud', x: 1360, y: 560 },
    ],
    enemies: [
      { id: 'en_scale_1', oppId: 'opp_scale_1', kind: 'shell_beetle', x: 635, y: 636, patrol: 95 },
      { id: 'en_scale_2', oppId: 'opp_scale_1', kind: 'damselfly', x: 560, y: 530, patrol: 120 },
      { id: 'en_scale_4', oppId: 'opp_scale_2', kind: 'damselfly', x: 1030, y: 505, patrol: 130 },
      { id: 'en_scale_5', oppId: 'opp_scale_3', kind: 'shell_beetle', x: 1455, y: 658, patrol: 65 },
      { id: 'en_scale_6', oppId: 'opp_scale_3', kind: 'damselfly', x: 1580, y: 545, patrol: 140 },
    ],
    pickups: [
      { id: 'pk_scale_1', x: 1080, y: 424, kind: 'byte_drop', bytes: '60', dust: 25 },
      { id: 'pk_scale_2', x: 1580, y: 464, kind: 'vital_dew', bytes: '80', dust: 30, label: '비늘 이슬 (최대 생명 +20)' },
      { id: 'pk_scale_secret', x: 2110, y: 440, kind: 'seed_husk', bytes: '180', dust: 75, requiresFlag: 'secret_scale_broken', label: '숨겨진 비늘 틈 기억 (공명 가루 +75)' },
    ],
    opportunities: [
      { oppId: 'opp_scale_1', x: 240, y: 400, w: 420, h: 360, freeChoices: true, label: '비늘 회랑 초입 교전' },
      { oppId: 'opp_scale_2', x: 680, y: 360, w: 480, h: 360, freeChoices: true, label: '비늘 회랑 중앙 교전' },
      { oppId: 'opp_scale_3', x: 1180, y: 400, w: 540, h: 360, freeChoices: true, label: '비늘 회랑 종반 교전' },
    ],
    portals: [
      { id: 'pt_scale_to_mire', x: 0, y: 540, w: 44, h: 200, targetRoomId: 'm1_mire', targetX: 1840, targetY: 680, dir: 'left', label: '토큰의 늪지' },
      { id: 'pt_scale_to_ear', x: 2196, y: 480, w: 44, h: 200, targetRoomId: 'm1_ear', targetX: 90, targetY: 660, dir: 'right', label: '귀가 열린 방' },
    ],
  }),

  wrapRoom({
    id: 'm1_ear',
    act: 1,
    biome: 2,
    name: '귀가 열린 방',
    purpose: '대표 동작 되울림(F) 습득! 작은 방울 세 개가 내 도약 높이에 맞춰 울리고 첫 직접 물거울 재생 수행',
    firstSight: '고요한 동굴 수면 위 세 개의 유리 방울과 꽃눈 매개체',
    primaryInput: '점프 새기기 → F 되울림 → 솟는 등 올라타기(맞물리기 대시 회복)',
    optionalRoute: '한 번에 세 방울 높이를 맞추면 우측 상단 옆길 보상 개방',
    returnReason: '성소 물거울에서 최근 행동 잔상 감상 및 빠른 이동',
    gridX: 6,
    gridY: 3,
    mapW: 1.7,
    mapH: 1.1,
    width: 2040,
    height: 920,
    bgKey: 'bg_v2_pond_b',
    bgm: 'act1',
    waterY: 834,
    openLeft: true,
    openRight: true,
    shrine: { id: 'shrine_m1_ear', x: 260, y: 730, name: '귀의 물거울 성소' },
    platforms: [
      { x: 44, y: 730, w: 526, h: 190, kind: 'solid', surface: 'moss' },
      // v15.2 Fair Stepped Moving & Cliff Islands alongside the 3 bell buds (trains exact Endless Trial leaping!)
      { x: 672, y: 686, w: 195, h: 26, kind: 'moving', moveX: 0, moveY: 20, moveSpeed: 1.25, surface: 'glass' },
      { x: 970, y: 638, w: 230, h: 282, kind: 'solid', surface: 'scale' },
      { x: 1300, y: 662, w: 190, h: 26, kind: 'moving', moveX: 28, moveY: 0, moveSpeed: 1.25, surface: 'glass' },
      { x: 1595, y: 650, w: 445, h: 270, kind: 'solid', surface: 'scale' },
      // Skilled 1-shot bonus upper shelf!
      { x: 1520, y: 400, w: 300, h: 28, kind: 'oneway', surface: 'moss' },
    ],
    mediums: [
      { id: 'med_ear_b1', kind: 'bud', x: 730, y: 675, earlyAssist: true, bellPitch: 0 },
      { id: 'med_ear_b2', kind: 'bud', x: 960, y: 625, earlyAssist: true, bellPitch: 1 },
      { id: 'med_ear_b3', kind: 'bud', x: 1190, y: 580, earlyAssist: true, bellPitch: 2 },
      { id: 'med_ear_high', kind: 'bud', x: 1410, y: 470, bellPitch: 3 },
    ],
    enemies: [],
    pickups: [
      { id: 'ab_echo', x: 470, y: 680, kind: 'ability', abilityId: 'echo_reverberate', bytes: '256', label: '꽃눈 공명 도약 (공중 Space · J · Shift)' },
      { id: 'pk_ear_bonus', x: 1670, y: 356, kind: 'charm', charmId: 'charm_bell_echo', bytes: '180', dust: 60, label: '방울 잔향 (배시 조준 시간 연장 · 되울림 유지 +0.4초)' },
    ],
    opportunities: [
      { oppId: 'opp_ear_bells', x: 640, y: 420, w: 800, h: 400, freeChoices: true, label: '세 방울 되울림 도약' },
    ],
    portals: [
      { id: 'pt_ear_to_scale', x: 0, y: 550, w: 44, h: 200, targetRoomId: 'm1_scale', targetX: 2150, targetY: 600, dir: 'left', label: '비늘 회랑' },
      { id: 'pt_ear_to_gill', x: 1996, y: 480, w: 44, h: 200, targetRoomId: 'm1_gill', targetX: 110, targetY: 1160, dir: 'right', label: '거꾸로 흐르는 아가미' },
    ],
  }),

  wrapRoom({
    id: 'm1_gill',
    act: 1,
    biome: 2,
    name: '거꾸로 흐르는 아가미',
    purpose: '낙하 도중 매개체 두 개를 이어 위로 역주행! 첫 연못 수면을 아래에서 올려다보는 경이로운 수직 구간',
    firstSight: '머리 위에서 은빛으로 일렁이는 첫 연못의 수면 뒷면과 수직 아가미 기둥',
    primaryInput: '낙하 → 매개체 1 되울림 → 맞물림 대시 회복 → 매개체 2 역주행',
    optionalRoute: '숙련자는 착지 없이 논스톱 통과, 실패 시 아래 나선 수로가 즉시 출발점으로 복귀',
    returnReason: '2막 잔차 연결 습득 후 좌측 숨은 아가미 틈 탐험',
    gridX: 6,
    gridY: 2,
    mapW: 1.2,
    mapH: 1.9,
    width: 1520,
    height: 1380,
    bgKey: 'bg_v2_mire',
    bgm: 'act1',
    waterY: 1296,
    openLeft: true,
    openRight: true,
    platforms: [
      // Bottom entry & spiral recovery floor
      { x: 44, y: 1220, w: 460, h: 160, kind: 'solid', surface: 'scale' },
      { x: 504, y: 1270, w: 972, h: 110, kind: 'solid', surface: 'water' },
      // Mid ascent shelves
      { x: 960, y: 1020, w: 280, h: 28, kind: 'oneway', surface: 'scale' },
      { x: 240, y: 820, w: 300, h: 28, kind: 'oneway', surface: 'scale' },
      { x: 920, y: 620, w: 320, h: 28, kind: 'oneway', surface: 'scale' },
      // Top boss-approach balcony
      { x: 1080, y: 390, w: 440, h: 38, kind: 'solid', surface: 'scale' },
      // Overhead translucent pond ceiling visual reference
      { x: 180, y: 210, w: 420, h: 24, kind: 'oneway', surface: 'water' },
    ],
    mediums: [
      { id: 'med_gill_1', kind: 'bud', x: 740, y: 1090, earlyAssist: true },
      { id: 'med_gill_2', kind: 'bud', x: 640, y: 890, earlyAssist: true },
      { id: 'med_gill_3', kind: 'bud', x: 680, y: 680 },
      { id: 'med_gill_4', kind: 'bud', x: 860, y: 470 },
    ],
    enemies: [
      { id: 'en_gill_1', oppId: 'opp_gill_mid', kind: 'damselfly', x: 760, y: 760, patrol: 180 },
      { id: 'en_gill_2', oppId: 'opp_gill_top', kind: 'shell_beetle', x: 1060, y: 594, patrol: 120 },
    ],
    pickups: [
      { id: 'pk_gill_top', x: 380, y: 168, kind: 'seed_husk', bytes: '320', dust: 50, label: '수면 뒷면 씨껍질' },
    ],
    opportunities: [
      { oppId: 'opp_gill_mid', x: 220, y: 620, w: 940, h: 360, freeChoices: true, label: '아가미 중층 역주행' },
      { oppId: 'opp_gill_top', x: 620, y: 340, w: 680, h: 340, freeChoices: true, label: '아가미 상층 돌파' },
    ],
    portals: [
      { id: 'pt_gill_to_ear', x: 0, y: 1040, w: 44, h: 200, targetRoomId: 'm1_ear', targetX: 1940, targetY: 600, dir: 'left', label: '귀가 열린 방' },
      { id: 'pt_gill_to_husk', x: 1476, y: 210, w: 44, h: 200, targetRoomId: 'm1_husk', targetX: 110, targetY: 680, dir: 'right', label: '과적합의 허물' },
    ],
  }),

  wrapRoom({
    id: 'm1_husk',
    act: 1,
    biome: 1,
    name: '과적합의 허물',
    purpose: '첫 수문장 보스! 1단계 3패턴 → 2단계 직전 2회 공격 경로를 허물로 미리 막고 나머지 2길 개방 → 마지막 천장 파괴 귀환로',
    firstSight: '거대한 투명 탈피각 안에서 과거의 빛 궤적이 돌고 있는 고요한 수면 아레나',
    primaryInput: '공통 이동 + 공통 펄스 + 되울림(F) — 어느 성향의 해결법도 유효',
    optionalRoute: '마지막 내려찍기로 허물을 유도해 천장을 깨거나 정공법 격파 모두 동일한 귀환로 개방',
    returnReason: '바로 앞에서 2초 내 재도전(연출 생략), 격파 시 천장 틈으로 연못의 뒷면 진입',
    gridX: 7,
    gridY: 2,
    mapW: 1.5,
    mapH: 1.2,
    width: 1640,
    height: 880,
    bgKey: 'bg_v2_scale',
    bgm: 'act1',
    waterY: 822,
    openLeft: true,
    openTop: true,
    bossId: 'overfit_husk',
    bossPos: { x: 1120, y: 660 },
    platforms: [
      { x: 0, y: 0, w: 640, h: 44, kind: 'solid', surface: 'scale' },
      { id: 'husk_ceiling_shell', x: 640, y: 0, w: 360, h: 44, kind: 'breakable_shell', openWhenFlag: 'act1_husk_done', surface: 'scale' },
      { x: 1000, y: 0, w: 640, h: 44, kind: 'solid', surface: 'scale' },
      { x: 44, y: 740, w: 1552, h: 140, kind: 'solid', surface: 'scale' },
      { x: 260, y: 560, w: 240, h: 24, kind: 'oneway', surface: 'scale' },
      { x: 700, y: 440, w: 240, h: 24, kind: 'oneway', surface: 'scale' },
      { x: 1140, y: 560, w: 240, h: 24, kind: 'oneway', surface: 'scale' },
      // Post-victory climb shelf up through broken shell!
      { x: 660, y: 240, w: 320, h: 24, kind: 'oneway', surface: 'moss', appearWhenFlag: 'act1_husk_done' },
    ],
    mediums: [
      { id: 'med_husk_l', kind: 'husk', x: 490, y: 470 },
      { id: 'med_husk_r', kind: 'husk', x: 1150, y: 470 },
      { id: 'med_husk_top', kind: 'bud', x: 820, y: 330 },
    ],
    enemies: [],
    pickups: [],
    opportunities: [
      { oppId: 'opp_husk_phase1', x: 100, y: 300, w: 1440, h: 480, freeChoices: true, label: '과적합의 허물 1단계' },
      { oppId: 'opp_husk_phase2', x: 100, y: 300, w: 1440, h: 480, freeChoices: true, label: '과적합의 허물 2단계' },
    ],
    portals: [
      { id: 'pt_husk_to_gill', x: 0, y: 560, w: 44, h: 190, targetRoomId: 'm1_gill', targetX: 1380, targetY: 330, dir: 'left', label: '거꾸로 흐르는 아가미' },
      { id: 'pt_husk_to_backside', x: 660, y: 0, w: 320, h: 52, targetRoomId: 'm1_backside', targetX: 820, targetY: 700, dir: 'up', requiresFlag: 'act1_husk_done', obstacleLabel: '천장을 받치는 허물', label: '연못의 뒷면' },
    ],
  }),

  wrapRoom({
    id: 'm1_backside',
    act: 1,
    biome: 1,
    name: '연못의 뒷면',
    purpose: '12-15분 귀환 클라이맥스! 첫 방 위쪽 흰 흉터를 아래에서 열어 영구 지름길 개방 + 물거울에 팔과 무릎이 생김 + 2막 입구',
    firstSight: '흰 흉터에서 쏟아지는 은빛 물줄기와 물속 반영에 팔·무릎이 싹트는 물거울',
    primaryInput: '흰 흉터 개방, 물거울 교감',
    optionalRoute: '첫 방 상단 제1기억 석판 회수 + 첫 저장점으로 낙하하는 영구 지름길',
    returnReason: '1막·2막을 잇는 중심 귀환 허브',
    gridX: 5,
    gridY: 1,
    mapW: 1.8,
    mapH: 1.1,
    width: 1920,
    height: 880,
    bgKey: 'bg_v2_pond_b',
    bgm: 'act1',
    waterY: 782,
    openLeft: true,
    openRight: true,
    openBottom: true,
    shrine: { id: 'shrine_m1_back', x: 960, y: 690, name: '뒷면 물거울' },
    platforms: [
      { x: 0, y: 836, w: 680, h: 44, kind: 'solid', surface: 'moss' },
      { x: 960, y: 836, w: 960, h: 44, kind: 'solid', surface: 'moss' },
      { x: 44, y: 620, w: 560, h: 36, kind: 'solid', surface: 'moss' },
      { x: 680, y: 690, w: 580, h: 38, kind: 'oneway', surface: 'scale' },
      { x: 1340, y: 640, w: 580, h: 40, kind: 'solid', surface: 'scale' },
    ],
    mediums: [{ id: 'med_back_scar', kind: 'scar', x: 260, y: 540, triggersFlag: 'act1_scar_returned' }],
    enemies: [],
    pickups: [
      { id: 'pk_back_mem', x: 960, y: 636, kind: 'byte_drop', bytes: '18000', dust: 80, label: '고래 첫 숨결 기억 (18 KB)' },
    ],
    opportunities: [],
    portals: [
      { id: 'pt_back_to_pond', x: 0, y: 430, w: 48, h: 210, targetRoomId: 'm1_pond', targetX: 1960, targetY: 260, dir: 'left', label: '태초의 연못 (흰 흉터 위)' },
      { id: 'pt_back_to_husk', x: 700, y: 828, w: 240, h: 52, targetRoomId: 'm1_husk', targetX: 820, targetY: 160, dir: 'down', label: '과적합의 허물' },
      { id: 'pt_back_to_act2', x: 1876, y: 450, w: 44, h: 210, targetRoomId: 'm2_sluice', targetX: 90, targetY: 660, dir: 'right', label: '제2막 · 역류하는 기억 수로' },
    ],
  }),

  // Sunken Nest unlocked when Act 2 drains the lake! (Physical Act 2 -> Act 1 reward loop)
  wrapRoom({
    id: 'm1_sunken',
    act: 1,
    biome: 2,
    name: '수몰된 둥지',
    purpose: '2막 배수문 개방 시 1막 연못 아래 드러나는 귀환 보상 구역 (고래의 잊힌 목소리 + 영구 강화)',
    firstSight: '물이 빠지며 드러난 고래의 오래된 공명 둥지',
    primaryInput: '자유 탐험 및 되울림 회수',
    optionalRoute: '고래의 잊힌 노래 조각 획득',
    returnReason: '2막 배수 사건의 물리적 세계 변화 보상',
    gridX: 1,
    gridY: 4,
    mapW: 1.4,
    mapH: 1.0,
    width: 1460,
    height: 780,
    bgKey: 'bg_v2_mire',
    bgm: 'act2_3',
    waterY: 710,
    // Return current under the opening. A jump starts a guided lift from either landing.
    updrafts: [{ x: 218, y: 44, w: 180, h: 588, power: 2620 }],
    openTop: true,
    platforms: [
      { x: 0, y: 0, w: 180, h: 44, kind: 'solid', surface: 'scale' },
      { x: 420, y: 0, w: 1040, h: 44, kind: 'solid', surface: 'scale' },
      { x: 220, y: 610, w: 1020, h: 36, kind: 'solid', surface: 'moss' },
      { x: 220, y: 360, w: 260, h: 26, kind: 'oneway', surface: 'moss' },
    ],
    mediums: [{ id: 'med_sunken_1', kind: 'bud', x: 320, y: 480 }],
    enemies: [],
    pickups: [
      { id: 'pk_sunken_tab2', x: 960, y: 560, kind: 'tablet', tabletId: 'tab_2', bytes: '64000', label: '제2기억 · 물 아래 남은 목소리' },
      { id: 'pk_sunken_charm', x: 740, y: 560, kind: 'charm', charmId: 'charm_sunken_reach', bytes: '32000', dust: 100, label: '고래의 잔향 (배시 · 되울림 사거리 +25%)' },
    ],
    opportunities: [],
    portals: [
      { id: 'pt_sunken_to_pond', x: 190, y: 0, w: 220, h: 52, targetRoomId: 'm1_pond', targetX: 1300, targetY: 548, dir: 'up', label: '태초의 연못' },
    ],
  }),

  // =========================================================================
  // ACT 2 · 역류하는 기억 수로 (Residual Wall, Absorber Eel, WATER EMERGENCE!)
  // =========================================================================
  wrapRoom({
    id: 'm2_sluice',
    act: 2,
    biome: 2,
    name: '역류의 수문',
    purpose: '잔차 연결(밀려나기 전 속도를 회수해 벽에서 다시 튕김) 습득 및 2막 진입',
    firstSight: '수직 수문 벽면 사이로 거꾸로 솟는 에메랄드 물보라',
    primaryInput: '벽 접촉 + Space(잔차 벽도약)',
    optionalRoute: '연속 벽 반동으로 상단 수문 틈 보상 회수',
    returnReason: '4막 냉각구 귀환 연결점',
    gridX: 7,
    gridY: 1,
    mapW: 1.7,
    mapH: 1.3,
    width: 1920,
    height: 1080,
    bgKey: 'bg_act2_cavern',
    bgm: 'act2_3',
    waterY: 1000,
    openLeft: true,
    openRight: true,
    shrine: { id: 'shrine_m2_sluice', x: 260, y: 740, name: '역류 수문 물거울' },
    platforms: [
      { x: 44, y: 740, w: 500, h: 340, kind: 'solid', surface: 'scale' },
      // Vertical residual wall chimney (open arched entrance y=660..840 below left pillar, right pillar flush with upper terrace y=420!)
      { x: 640, y: 200, w: 48, h: 460, kind: 'solid', surface: 'scale' },
      { x: 900, y: 420, w: 48, h: 420, kind: 'solid', surface: 'scale' },
      { x: 948, y: 420, w: 420, h: 36, kind: 'solid', surface: 'scale' },
      { x: 1420, y: 540, w: 500, h: 540, kind: 'solid', surface: 'scale' },
      { x: 688, y: 840, w: 212, h: 24, kind: 'oneway', surface: 'water' },
    ],
    mediums: [{ id: 'med_m2_1', kind: 'bud', x: 790, y: 600 }],
    enemies: [
      { id: 'en_m2_s1', oppId: 'opp_m2_sluice', kind: 'absorber_eel', x: 1160, y: 370, patrol: 140 },
    ],
    pickups: [
      { id: 'ab_residual_wall', x: 470, y: 690, kind: 'ability', abilityId: 'residual_wall', bytes: '120000', label: '잔차 벽도약 (벽 속도 회수 반동)' },
      { id: 'pk_m2_s1', x: 1160, y: 370, kind: 'byte_drop', bytes: '80000', dust: 60 },
    ],
    opportunities: [
      { oppId: 'opp_m2_sluice', x: 900, y: 240, w: 600, h: 340, freeChoices: true, label: '수문 상단 돌파' },
    ],
    portals: [
      { id: 'pt_m2s_to_back', x: 0, y: 560, w: 44, h: 200, targetRoomId: 'm1_backside', targetX: 1810, targetY: 580, dir: 'left', label: '연못의 뒷면' },
      { id: 'pt_m2s_to_eel', x: 1876, y: 360, w: 44, h: 200, targetRoomId: 'm2_eel', targetX: 90, targetY: 660, dir: 'right', label: '흡음의 수로' },
    ],
  }),

  wrapRoom({
    id: 'm2_eel',
    act: 2,
    biome: 2,
    name: '흡음의 수로',
    purpose: '기울기 소실을 형상화한 흡음 장어가 긴 경로 끝 파동을 삼킴 → 중간에 되울림 잔향을 놓아 우회!',
    firstSight: '긴 수로 끝에서 파동을 빨아들이는 투명한 흡음 장어와 중간 꽃눈',
    primaryInput: '중간 꽃눈 되울림 중계 + 자유 전투 2기회',
    optionalRoute: '상단 벽 반동 루트 또는 수면 펄스 중계',
    returnReason: '4막 유리 심장 박동 시 수문이 열려 숨은 샛길 개방',
    gridX: 9,
    gridY: 1,
    mapW: 2.0,
    mapH: 1.1,
    width: 2180,
    height: 920,
    bgKey: 'bg_act2_cavern',
    bgm: 'act2_3',
    waterY: 840,
    openLeft: true,
    openRight: true,
    platforms: [
      { x: 44, y: 720, w: 540, h: 200, kind: 'solid', surface: 'scale' },
      { x: 640, y: 660, w: 440, h: 260, kind: 'solid', surface: 'scale' },
      { x: 1140, y: 720, w: 480, h: 200, kind: 'solid', surface: 'scale' },
      { x: 1680, y: 680, w: 500, h: 240, kind: 'solid', surface: 'scale' },
      { x: 480, y: 490, w: 260, h: 24, kind: 'oneway', surface: 'scale' },
      { x: 1160, y: 470, w: 280, h: 24, kind: 'oneway', surface: 'scale' },
      // Act 4 Heart pulse unlocks upper secret bridge!
      { x: 820, y: 330, w: 280, h: 24, kind: 'oneway', surface: 'glass', appearWhenFlag: 'act4_heart_done' },
    ],
    mediums: [
      { id: 'med_eel_mid1', kind: 'bud', x: 860, y: 530 },
      { id: 'med_eel_mid2', kind: 'bud', x: 1420, y: 540 },
    ],
    enemies: [
      { id: 'en_eel_1', oppId: 'opp_m2_eel1', kind: 'absorber_eel', x: 860, y: 600, patrol: 150 },
      { id: 'en_eel_2', oppId: 'opp_m2_eel1', kind: 'damselfly', x: 1020, y: 500, patrol: 140 },
      { id: 'en_eel_3', oppId: 'opp_m2_eel2', kind: 'absorber_eel', x: 1420, y: 660, patrol: 160 },
      { id: 'en_eel_4', oppId: 'opp_m2_eel2', kind: 'shell_beetle', x: 1840, y: 654, patrol: 120 },
    ],
    pickups: [
      { id: 'pk_eel_b1', x: 1280, y: 426, kind: 'byte_drop', bytes: '450000', dust: 70 },
      { id: 'pk_eel_heart_bonus', x: 960, y: 286, kind: 'vital_dew', bytes: '1200000', dust: 120, label: '심장 공명 이슬 (+20 생명)' },
    ],
    opportunities: [
      { oppId: 'opp_m2_eel1', x: 520, y: 380, w: 620, h: 380, freeChoices: true, label: '흡음 수로 전단 교전' },
      { oppId: 'opp_m2_eel2', x: 1120, y: 380, w: 780, h: 380, freeChoices: true, label: '흡음 수로 후단 교전' },
    ],
    portals: [
      { id: 'pt_eel_to_sluice', x: 0, y: 540, w: 44, h: 200, targetRoomId: 'm2_sluice', targetX: 1820, targetY: 480, dir: 'left', label: '역류의 수문' },
      { id: 'pt_eel_to_mirror', x: 2136, y: 500, w: 44, h: 200, targetRoomId: 'm2_mirror', targetX: 90, targetY: 660, dir: 'right', label: '수면의 경계' },
    ],
  }),

  wrapRoom({
    id: 'm2_mirror',
    act: 2,
    biome: 2,
    name: '수면의 경계',
    purpose: '가장 중요한 장면!! 물속의 아이가 내가 반복한 버릇을 먼저 따라 한 뒤 수면을 뚫고 올라와 내 입력과 속도를 끊김 없이 이어받는다(이름 첫 공개!)',
    firstSight: '끝없이 고요한 은빛 수면과 발밑에서 나와 똑같은 자세로 먼저 움직이는 아이',
    primaryInput: '달리기 유지! 수면 돌파 순간에도 속도와 방향이 1프레임도 끊기지 않음',
    optionalRoute: '배수 밸브 개방(1막 연못 수중 둥지 개방!)',
    returnReason: '2막 보스 격파 후 배수 완료 & 3/4막 갈림길 진입',
    gridX: 11,
    gridY: 1,
    mapW: 2.0,
    mapH: 1.1,
    width: 2120,
    height: 880,
    bgKey: 'bg_v2_pond_a',
    bgm: 'act2_3',
    waterY: 736,
    openLeft: true,
    openRight: true,
    isWaterEmergeScene: true,
    bossId: 'siphon_leviathan',
    bossPos: { x: 1620, y: 600 },
    platforms: [
      // Continuous smooth reflective shallow pond runway so running speed carries straight through water emergence!
      { x: 44, y: 736, w: 2032, h: 144, kind: 'solid', surface: 'water' },
      { x: 960, y: 570, w: 260, h: 24, kind: 'oneway', surface: 'scale' },
      { x: 1460, y: 520, w: 260, h: 24, kind: 'oneway', surface: 'scale' },
    ],
    mediums: [
      { id: 'med_m2_drain_valve', kind: 'scar', x: 1920, y: 650, triggersFlag: 'act2_drained' },
      { id: 'med_m2_boss_l', kind: 'bud', x: 1260, y: 480 },
    ],
    enemies: [],
    pickups: [
      { id: 'pk_m2_emerge', x: 1920, y: 688, kind: 'byte_drop', bytes: '4800000', dust: 120, label: '배수 수로의 기억 (4.8 MB)' },
    ],
    opportunities: [
      { oppId: 'opp_m2_leviathan', x: 920, y: 340, w: 960, h: 420, freeChoices: true, label: '흡음 리바이어던 교전' },
    ],
    portals: [
      { id: 'pt_mir_to_eel', x: 0, y: 540, w: 44, h: 210, targetRoomId: 'm2_eel', targetX: 2070, targetY: 620, dir: 'left', label: '흡음의 수로' },
      { id: 'pt_mir_to_hub', x: 2076, y: 540, w: 44, h: 210, targetRoomId: 'm2_hub', targetX: 110, targetY: 640, dir: 'right', requiresFlag: 'act2_boss_done', obstacleLabel: '수면 수호자의 봉인', label: '갈림길의 아가미' },
    ],
  }),

  wrapRoom({
    id: 'm2_hub',
    act: 2,
    biome: 2,
    name: '갈림길의 아가미',
    purpose: '비선형 분기 허브! 위로 3막(천 개의 눈 수관), 아래로 4막(유리 심장 용광로) — 어느 쪽부터 먼저 끝내도 완벽 지원!',
    firstSight: '위쪽 초록 수관의 빛줄기와 아래쪽 호박빛 용광로 증기가 동시에 비치는 거대 교차로',
    primaryInput: '자유 분기 선택 (3막 우선 또는 4막 우선)',
    optionalRoute: '5막 합류 해안문 입구(3+4 능력 모두 필요)',
    returnReason: '3막·4막·5막을 잇는 중앙 물거울 허브',
    gridX: 13,
    gridY: 1,
    mapW: 1.5,
    mapH: 1.5,
    width: 1760,
    height: 1020,
    bgKey: 'bg_act2_cavern',
    bgm: 'act2_3',
    waterY: 946,
    openLeft: true,
    openRight: true,
    openTop: true,
    openBottom: true,
    shrine: { id: 'shrine_m2_hub', x: 880, y: 690, name: '갈림길 물거울' },
    platforms: [
      { x: 0, y: 0, w: 720, h: 44, kind: 'solid', surface: 'scale' },
      { x: 1040, y: 0, w: 720, h: 44, kind: 'solid', surface: 'scale' },
      { x: 0, y: 976, w: 720, h: 44, kind: 'solid', surface: 'scale' },
      { x: 1040, y: 976, w: 720, h: 44, kind: 'solid', surface: 'scale' },
      { x: 44, y: 690, w: 1672, h: 36, kind: 'oneway', surface: 'scale' },
      { x: 740, y: 450, w: 280, h: 26, kind: 'oneway', surface: 'moss' },
      { x: 740, y: 230, w: 280, h: 26, kind: 'oneway', surface: 'moss' },
    ],
    mediums: [
      { id: 'med_hub_up', kind: 'bud', x: 880, y: 340 },
      { id: 'med_hub_up2', kind: 'bud', x: 880, y: 140 },
    ],
    enemies: [],
    pickups: [],
    opportunities: [],
    portals: [
      { id: 'pt_hub_to_mir', x: 0, y: 500, w: 44, h: 210, targetRoomId: 'm2_mirror', targetX: 2010, targetY: 680, dir: 'left', label: '수면의 경계' },
      { id: 'pt_hub_to_act3', x: 730, y: 0, w: 300, h: 52, targetRoomId: 'm3_gate', targetX: 260, targetY: 740, dir: 'up', label: '제3막 · 천 개의 눈을 가진 수관' },
      { id: 'pt_hub_to_act4', x: 730, y: 968, w: 300, h: 52, targetRoomId: 'm4_gate', targetX: 260, targetY: 180, dir: 'down', label: '제4막 · 유리 심장 용광로' },
      { id: 'pt_hub_to_act5', x: 1716, y: 500, w: 44, h: 210, targetRoomId: 'm5_trial', targetX: 90, targetY: 660, dir: 'right', requiresFlags: ['act3_canopy_done', 'act4_heart_done'], obstacleLabel: '수관과 용광로의 이중 봉인', label: '제5막 · 거울 해안 (합류 시험)' },
    ],
  }),

  // =========================================================================
  // ACT 3 · 천 개의 눈을 가진 수관 (Dual Attention — Independent of Act 4!)
  // =========================================================================
  wrapRoom({
    id: 'm3_gate',
    act: 3,
    biome: 3,
    name: '수관의 뿌리문',
    purpose: '3막 입구 독립 능력: 다중 어텐션(두 꽃눈이 같은 동작을 서로 다른 각도로 동시 재생!)',
    firstSight: '황금빛 햇살이 쏟아지는 거대한 수관 가지와 빛나는 두 쌍의 꽃눈',
    primaryInput: 'F 다중 어텐션 동시 되울림',
    optionalRoute: '상단 나뭇가지 숨은 석판',
    returnReason: '1막 흰 흉터 바깥 연결 지름길',
    gridX: 13,
    gridY: 0,
    mapW: 1.8,
    mapH: 1.1,
    width: 2040,
    height: 920,
    bgKey: 'bg_act3_canopy',
    bgm: 'act2_3',
    waterY: null,
    openBottom: true,
    openRight: true,
    shrine: { id: 'shrine_m3_gate', x: 420, y: 790, name: '수관 물거울' },
    platforms: [
      { x: 0, y: 876, w: 160, h: 44, kind: 'solid', surface: 'moss' },
      { x: 420, y: 876, w: 1620, h: 44, kind: 'solid', surface: 'moss' },
      { x: 160, y: 790, w: 540, h: 32, kind: 'oneway', surface: 'moss' },
      { x: 800, y: 660, w: 320, h: 28, kind: 'oneway', surface: 'moss' },
      { x: 1220, y: 560, w: 320, h: 28, kind: 'oneway', surface: 'moss' },
      { x: 1600, y: 680, w: 440, h: 40, kind: 'solid', surface: 'moss' },
      { x: 760, y: 380, w: 300, h: 26, kind: 'oneway', surface: 'moss' },
    ],
    mediums: [
      { id: 'med_m3_1a', kind: 'bud', x: 960, y: 540 },
      { id: 'med_m3_1b', kind: 'bud', x: 1120, y: 490 },
    ],
    enemies: [
      { id: 'en_m3_1', oppId: 'opp_m3_gate', kind: 'noise_swarm', x: 1080, y: 580, patrol: 180 },
      { id: 'en_m3_2', oppId: 'opp_m3_gate', kind: 'shell_beetle', x: 1740, y: 654, patrol: 120 },
    ],
    pickups: [
      { id: 'ab_dual_attn', x: 600, y: 740, kind: 'ability', abilityId: 'dual_attention', bytes: '18000000', label: '다중 어텐션 (두 꽃눈 동시 되울림)' },
      { id: 'pk_m3_tab3', x: 910, y: 336, kind: 'tablet', tabletId: 'tab_3', bytes: '24000000', label: '제3기억 · 가지의 흔들림' },
    ],
    opportunities: [
      { oppId: 'opp_m3_gate', x: 780, y: 360, w: 880, h: 420, freeChoices: true, label: '수관 잡음 떼 교전' },
    ],
    portals: [
      { id: 'pt_m3g_to_hub', x: 170, y: 868, w: 240, h: 52, targetRoomId: 'm2_hub', targetX: 640, targetY: 640, dir: 'down', label: '갈림길의 아가미' },
      { id: 'pt_m3g_to_hollow', x: 1996, y: 490, w: 44, h: 200, targetRoomId: 'm3_hollow', targetX: 90, targetY: 660, dir: 'right', label: '흔들리는 빈 가지' },
    ],
  }),

  wrapRoom({
    id: 'm3_hollow',
    act: 3,
    biome: 3,
    name: '흔들리는 빈 가지',
    purpose: '3막 숨 돌림 & 직전 잔차 벽도약 + 새 다중 어텐션 혼합 구간 + 5막 반사면 귀환 도착지',
    firstSight: '바람이 지날 때마다 잎 그림자가 두 갈래로 흔들리는 고요한 수관 중간 가지',
    primaryInput: '벽 반동 + 두 꽃눈 동시 되울림 혼합',
    optionalRoute: '상단 가지 숨은 공명 이슬 (4막 심장 박동 후 추가 발판 개방!)',
    returnReason: '5막 깨진 반사면에서 직접 연결되는 물리 귀환점',
    gridX: 14,
    gridY: -1,
    mapW: 1.6,
    mapH: 1.1,
    width: 1880,
    height: 900,
    bgKey: 'bg_act3_canopy',
    bgm: 'act2_3',
    waterY: null,
    openLeft: true,
    openRight: true,
    platforms: [
      { x: 44, y: 720, w: 460, h: 180, kind: 'solid', surface: 'moss' },
      { x: 640, y: 580, w: 260, h: 26, kind: 'oneway', surface: 'moss' },
      { x: 1020, y: 470, w: 280, h: 26, kind: 'oneway', surface: 'moss' },
      { x: 1400, y: 680, w: 480, h: 220, kind: 'solid', surface: 'moss' },
      // Act 4 Glass Heart beat shifts ceiling branch into permanent bonus bridge!
      { x: 760, y: 310, w: 320, h: 24, kind: 'oneway', surface: 'moss', appearWhenFlag: 'act4_heart_done' },
    ],
    mediums: [
      { id: 'med_m3h_1', kind: 'bud', x: 560, y: 540 },
      { id: 'med_m3h_2', kind: 'bud', x: 960, y: 410 },
      { id: 'med_m3h_3', kind: 'bud', x: 1320, y: 440 },
    ],
    enemies: [
      { id: 'en_m3h_1', oppId: 'opp_m3_hollow', kind: 'noise_swarm', x: 1120, y: 420, patrol: 160 },
    ],
    pickups: [
      { id: 'pk_m3h_dew', x: 920, y: 268, kind: 'vital_dew', bytes: '48000000', dust: 110, label: '수관 천장 이슬 (+20 생명)' },
    ],
    opportunities: [
      { oppId: 'opp_m3_hollow', x: 600, y: 260, w: 840, h: 460, freeChoices: true, label: '빈 가지 공중 돌파' },
    ],
    portals: [
      { id: 'pt_m3h_to_gate', x: 0, y: 520, w: 44, h: 200, targetRoomId: 'm3_gate', targetX: 1940, targetY: 620, dir: 'left', label: '수관의 뿌리문' },
      { id: 'pt_m3h_to_crown', x: 1836, y: 490, w: 44, h: 200, targetRoomId: 'm3_crown', targetX: 110, targetY: 660, dir: 'right', label: '수관의 눈' },
    ],
  }),

  wrapRoom({
    id: 'm3_crown',
    act: 3,
    biome: 3,
    name: '수관의 눈',
    purpose: '3막 절정: 잡음 군체 아콘 격파 + 높은 나뭇가지로 1막 태초의 연못 흰 흉터 바깥 물리 직통 연결!',
    firstSight: '나뭇잎에 비친 길이 실제 공중 발판으로 이어지는 거대 영혼수 꼭대기',
    primaryInput: '다중 어텐션 공명 + 보스전',
    optionalRoute: '격파 시 1막 연못 상단 영구 직통 귀환로 개방',
    returnReason: '5막 반사면 귀환 지점',
    gridX: 15,
    gridY: 0,
    mapW: 1.7,
    mapH: 1.2,
    width: 1760,
    height: 880,
    bgKey: 'bg_act3_canopy',
    bgm: 'act2_3',
    waterY: null,
    openLeft: true,
    bossId: 'noise_archon',
    bossPos: { x: 1200, y: 540 },
    platforms: [
      { x: 44, y: 740, w: 1672, h: 140, kind: 'solid', surface: 'moss' },
      { x: 260, y: 570, w: 260, h: 24, kind: 'oneway', surface: 'moss' },
      { x: 740, y: 450, w: 280, h: 24, kind: 'oneway', surface: 'moss' },
      { x: 1220, y: 570, w: 260, h: 24, kind: 'oneway', surface: 'moss' },
    ],
    mediums: [
      { id: 'med_m3c_1', kind: 'bud', x: 540, y: 440 },
      { id: 'med_m3c_2', kind: 'bud', x: 1200, y: 440 },
    ],
    enemies: [],
    pickups: [
      { id: 'pk_m3_clear', x: 1520, y: 690, kind: 'byte_drop', bytes: '420000000', dust: 150, label: '천 개의 눈 기억 (420 MB)' },
    ],
    opportunities: [
      { oppId: 'opp_m3_archon', x: 120, y: 280, w: 1520, h: 480, freeChoices: true, label: '잡음 군체 아콘 결전' },
    ],
    portals: [
      { id: 'pt_m3c_to_gate', x: 0, y: 550, w: 44, h: 200, targetRoomId: 'm3_hollow', targetX: 1780, targetY: 620, dir: 'left', label: '흔들리는 빈 가지' },
      { id: 'pt_m3c_to_pond_scar', x: 1620, y: 310, w: 80, h: 120, targetRoomId: 'm1_pond', targetX: 1760, targetY: 260, dir: 'right', requiresFlag: 'act3_canopy_done', obstacleLabel: '수관 바람 문', label: '태초의 연못 (흰 흉터 바깥)' },
    ],
  }),

  // =========================================================================
  // ACT 4 · 유리 심장 용광로 (Parallel Transformer & Updraft Glide — Independent of Act 3!)
  // =========================================================================
  wrapRoom({
    id: 'm4_gate',
    act: 4,
    biome: 4,
    name: '유리 심장 냉각문',
    purpose: '4막 입구 독립 능력: 병렬 릴레이 & 열기류 활공! 3막 없이도 4막 완주 가능',
    firstSight: '어두운 청동 갈비뼈 사이로 흐르는 호박빛 용암과 수직 열기류',
    primaryInput: '공중 Space 유지 활공 + 병렬 릴레이 되울림',
    optionalRoute: '2막 역류의 수문으로 통하는 냉각구 귀환 지름길',
    returnReason: '6막 낙하 통로 연결 지점',
    gridX: 13,
    gridY: 2,
    mapW: 1.8,
    mapH: 1.2,
    width: 2040,
    height: 980,
    bgKey: 'bg_act4_foundry',
    bgm: 'act4',
    waterY: null,
    openTop: true,
    openRight: true,
    shrine: { id: 'shrine_m4_gate', x: 340, y: 790, name: '냉각구 물거울' },
    updrafts: [
      { x: 180, y: 60, w: 200, h: 740, power: 1560 },
      { x: 1020, y: 180, w: 220, h: 680, power: 1620 },
    ],
    platforms: [
      { x: 0, y: 0, w: 160, h: 44, kind: 'solid', surface: 'stone' },
      { x: 420, y: 0, w: 1620, h: 44, kind: 'solid', surface: 'stone' },
      { x: 44, y: 790, w: 620, h: 190, kind: 'solid', surface: 'stone' },
      { x: 760, y: 690, w: 240, h: 28, kind: 'oneway', surface: 'glass' },
      { x: 1320, y: 560, w: 300, h: 28, kind: 'oneway', surface: 'glass' },
      { x: 1640, y: 680, w: 400, h: 300, kind: 'solid', surface: 'stone' },
    ],
    mediums: [
      { id: 'med_m4_r1', kind: 'relay', x: 920, y: 560 },
      { id: 'med_m4_r2', kind: 'relay', x: 1460, y: 460 },
    ],
    enemies: [
      { id: 'en_m4_1', oppId: 'opp_m4_gate', kind: 'bandwidth_kiln', x: 880, y: 650, patrol: 120 },
      { id: 'en_m4_2', oppId: 'opp_m4_gate', kind: 'bandwidth_kiln', x: 1460, y: 520, patrol: 130 },
    ],
    pickups: [
      { id: 'ab_parallel', x: 520, y: 740, kind: 'ability', abilityId: 'parallel_relay', bytes: '22000000', label: '병렬 릴레이 & 열기류 활공' },
      { id: 'pk_m4_tab4', x: 1460, y: 310, kind: 'tablet', tabletId: 'tab_4', bytes: '36000000', label: '제4기억 · 나누고 다시 합친 길' },
    ],
    opportunities: [
      { oppId: 'opp_m4_gate', x: 720, y: 360, w: 960, h: 420, freeChoices: true, label: '용광로 대역폭 교전' },
    ],
    portals: [
      { id: 'pt_m4g_to_hub', x: 170, y: 0, w: 240, h: 52, targetRoomId: 'm2_hub', targetX: 1140, targetY: 640, dir: 'up', label: '갈림길의 아가미' },
      { id: 'pt_m4g_to_conduit', x: 1996, y: 500, w: 44, h: 200, targetRoomId: 'm4_conduit', targetX: 90, targetY: 660, dir: 'right', label: '갈라지는 용해 통로' },
    ],
  }),

  wrapRoom({
    id: 'm4_conduit',
    act: 4,
    biome: 4,
    name: '갈라지는 용해 통로',
    purpose: '4막 숨 돌림 & 병렬 분기 통로(한 길에 몰린 파동을 태우는 용해로를 상·하로 나누어 돌파)',
    firstSight: '호박빛 용해로 위아래로 나뉜 두 유리 관로와 고요한 냉각 수증기',
    primaryInput: '열기류 활공 + 병렬 릴레이 교차',
    optionalRoute: '상·하단 통로 중 자유 선택 + 숨은 공명 가루',
    returnReason: '4막 심장 박동 전후 통로 변화 확인',
    gridX: 14,
    gridY: 3,
    mapW: 1.6,
    mapH: 1.1,
    width: 1880,
    height: 920,
    bgKey: 'bg_act4_foundry',
    bgm: 'act4',
    waterY: null,
    openLeft: true,
    openRight: true,
    updrafts: [{ x: 860, y: 180, w: 200, h: 640, power: 1580 }],
    platforms: [
      { x: 44, y: 720, w: 460, h: 200, kind: 'solid', surface: 'stone' },
      { x: 560, y: 420, w: 300, h: 26, kind: 'oneway', surface: 'glass' },
      { x: 560, y: 740, w: 300, h: 26, kind: 'oneway', surface: 'stone' },
      { x: 1080, y: 420, w: 300, h: 26, kind: 'oneway', surface: 'glass' },
      { x: 1080, y: 740, w: 300, h: 26, kind: 'oneway', surface: 'stone' },
      { x: 1440, y: 700, w: 440, h: 220, kind: 'solid', surface: 'stone' },
    ],
    mediums: [
      { id: 'med_m4c_1', kind: 'relay', x: 710, y: 560 },
      { id: 'med_m4c_2', kind: 'relay', x: 1220, y: 560 },
    ],
    enemies: [
      { id: 'en_m4c_1', oppId: 'opp_m4_conduit', kind: 'bandwidth_kiln', x: 1220, y: 700, patrol: 120 },
    ],
    pickups: [
      { id: 'pk_m4c_b', x: 710, y: 376, kind: 'byte_drop', bytes: '85000000', dust: 90, label: '냉각관 기억' },
    ],
    opportunities: [
      { oppId: 'opp_m4_conduit', x: 520, y: 340, w: 920, h: 460, freeChoices: true, label: '병렬 용해 통로 돌파' },
    ],
    portals: [
      { id: 'pt_m4c_to_gate', x: 0, y: 520, w: 44, h: 200, targetRoomId: 'm4_gate', targetX: 1940, targetY: 620, dir: 'left', label: '유리 심장 냉각문' },
      { id: 'pt_m4c_to_heart', x: 1836, y: 510, w: 44, h: 200, targetRoomId: 'm4_heart', targetX: 110, targetY: 660, dir: 'right', label: '유리 심장의 방' },
    ],
  }),

  wrapRoom({
    id: 'm4_heart',
    act: 4,
    biome: 4,
    name: '유리 심장의 방',
    purpose: '4막 절정: 유리 심장이 박동하며 2막 수문과 3막 천장이 함께 움직인다! (영구 월드 변화)',
    firstSight: '거대한 반투명 유리 심장이 붉은 빛으로 박동하는 용광로 중심 성소',
    primaryInput: '열기류 활공 + 병렬 릴레이 + 보스전',
    optionalRoute: '냉각구 지름길로 2막 수로 즉시 귀환',
    returnReason: '심장 박동으로 2막 수로 상단 보물 해방',
    gridX: 15,
    gridY: 2,
    mapW: 1.7,
    mapH: 1.2,
    width: 1760,
    height: 880,
    bgKey: 'bg_act4_foundry',
    bgm: 'act4',
    waterY: null,
    openLeft: true,
    bossId: 'glass_heart_core',
    bossPos: { x: 1180, y: 540 },
    updrafts: [{ x: 760, y: 200, w: 220, h: 520, power: 1540 }],
    platforms: [
      { x: 44, y: 740, w: 1672, h: 140, kind: 'solid', surface: 'glass' },
      { x: 260, y: 560, w: 250, h: 24, kind: 'oneway', surface: 'glass' },
      { x: 1240, y: 560, w: 250, h: 24, kind: 'oneway', surface: 'glass' },
    ],
    mediums: [
      { id: 'med_m4h_1', kind: 'relay', x: 520, y: 450 },
      { id: 'med_m4h_2', kind: 'relay', x: 1220, y: 450 },
    ],
    enemies: [],
    pickups: [
      { id: 'pk_m4_clear', x: 1520, y: 690, kind: 'byte_drop', bytes: '580000000', dust: 160, label: '유리 심장 박동 기억 (580 MB)' },
    ],
    opportunities: [
      { oppId: 'opp_m4_heart', x: 120, y: 280, w: 1520, h: 480, freeChoices: true, label: '유리 심장 결전' },
    ],
    portals: [
      { id: 'pt_m4h_to_gate', x: 0, y: 550, w: 44, h: 200, targetRoomId: 'm4_conduit', targetX: 1780, targetY: 640, dir: 'left', label: '갈라지는 용해 통로' },
      { id: 'pt_m4h_to_eel', x: 1620, y: 310, w: 80, h: 120, targetRoomId: 'm2_eel', targetX: 960, targetY: 260, dir: 'right', requiresFlag: 'act4_heart_done', obstacleLabel: '냉각구 봉인', label: '흡음의 수로 (냉각구 귀환)' },
    ],
  }),

  // =========================================================================
  // ACT 5 · 분포 밖의 거울 해안 (Act 3 + Act 4 Convergence Trial & Generalization)
  // =========================================================================
  wrapRoom({
    id: 'm5_trial',
    act: 5,
    biome: 5,
    name: '합류의 거울 해안문',
    purpose: '3막(다중 어텐션)과 4막(활공·병렬 릴레이) 두 능력을 모두 시험하는 유일한 합류 관문 + 일반화 습득',
    firstSight: '자수정 거울 기둥과 열기류·쌍둥이 꽃눈이 나란히 놓인 신비로운 해안',
    primaryInput: '열기류 활공 + 다중 어텐션 → 일반화(반사면) 각성',
    optionalRoute: '초반 실패 경로(아래 물길)가 실은 숨은 석판 통로!',
    returnReason: '3막 빈 가지 귀환 연결',
    gridX: 15,
    gridY: 1,
    mapW: 2.0,
    mapH: 1.2,
    width: 2200,
    height: 980,
    bgKey: 'bg_act5_mirage',
    bgm: 'act5',
    waterY: 910,
    openLeft: true,
    openRight: true,
    shrine: { id: 'shrine_m5_trial', x: 240, y: 740, name: '거울 해안 물거울' },
    updrafts: [{ x: 640, y: 200, w: 220, h: 680, power: 1600 }],
    platforms: [
      { x: 44, y: 740, w: 520, h: 240, kind: 'solid', surface: 'glass' },
      // Requires Act 3 Dual Attention + Act 4 Glide to cross cleanly!
      { x: 960, y: 440, w: 300, h: 28, kind: 'oneway', surface: 'glass' },
      // Fake mirage path (cracks when stepped without verification!) vs solid mirror rock
      { x: 1340, y: 660, w: 260, h: 26, kind: 'fake_mirage', surface: 'glass' },
      { x: 1680, y: 620, w: 520, h: 360, kind: 'solid', surface: 'glass' },
      // Hidden under-path turning early fall into secret Tablet #5!
      { x: 860, y: 860, w: 680, h: 40, kind: 'solid', surface: 'water' },
    ],
    mediums: [
      { id: 'med_m5_a', kind: 'mirror', x: 1080, y: 360, reflectAngle: -0.35 },
      { id: 'med_m5_b', kind: 'mirror', x: 1420, y: 470, reflectAngle: -0.25 },
    ],
    enemies: [
      { id: 'en_m5_1', oppId: 'opp_m5_shore', kind: 'mirage_bird', x: 1320, y: 460, patrol: 180 },
      { id: 'en_m5_2', oppId: 'opp_m5_shore', kind: 'mirage_bird', x: 1820, y: 500, patrol: 160 },
    ],
    pickups: [
      { id: 'ab_mirror_gen', x: 1110, y: 396, kind: 'ability', abilityId: 'mirror_generalize', bytes: '18000000000', label: '일반화 (반사면·거울 위상 통과)' },
      { id: 'pk_m5_tab5', x: 1180, y: 816, kind: 'tablet', tabletId: 'tab_5', bytes: '25000000000', label: '제5기억 · 실패가 열어 준 통로' },
    ],
    opportunities: [
      { oppId: 'opp_m5_shore', x: 900, y: 300, w: 1100, h: 520, freeChoices: true, label: '거울 해안 환각조 교전' },
    ],
    portals: [
      { id: 'pt_m5t_to_hub', x: 0, y: 550, w: 44, h: 200, targetRoomId: 'm2_hub', targetX: 1660, targetY: 630, dir: 'left', label: '갈림길의 아가미' },
      { id: 'pt_m5t_to_m3_hollow', x: 1020, y: 240, w: 90, h: 120, targetRoomId: 'm3_hollow', targetX: 940, targetY: 420, dir: 'up', requiresFlag: 'act5_coast_done', obstacleLabel: '깨진 반사면 (3막 빈 가지 귀환)', label: '흔들리는 빈 가지 (반사 귀환)' },
      { id: 'pt_m5t_to_boss', x: 2156, y: 430, w: 44, h: 200, targetRoomId: 'm5_sovereign', targetX: 110, targetY: 680, dir: 'right', label: '분포 밖의 만' },
    ],
  }),

  wrapRoom({
    id: 'm5_sovereign',
    act: 5,
    biome: 5,
    name: '분포 밖의 만',
    purpose: '5막 절정: 환각조 군주 격파 + 6막 첨탑 진입',
    firstSight: '수면과 하늘이 거울처럼 마주 보며 반전된 자수정 만',
    primaryInput: '거울 반사 되울림 + 3계열 성숙 동작',
    optionalRoute: '거울 반사파로 보스 경직 유발',
    returnReason: '6막 입구 연결',
    gridX: 17,
    gridY: 1,
    mapW: 1.6,
    mapH: 1.2,
    width: 1740,
    height: 880,
    bgKey: 'bg_act5_mirage',
    bgm: 'act5',
    waterY: 822,
    openLeft: true,
    openTop: true,
    bossId: 'mirage_heron',
    bossPos: { x: 1180, y: 520 },
    platforms: [
      { x: 0, y: 0, w: 680, h: 44, kind: 'solid', surface: 'glass' },
      { id: 'm5_top_gate', x: 680, y: 0, w: 360, h: 44, kind: 'solid', openWhenFlag: 'act5_coast_done', surface: 'glass' },
      { x: 1040, y: 0, w: 700, h: 44, kind: 'solid', surface: 'glass' },
      { x: 44, y: 740, w: 1652, h: 140, kind: 'solid', surface: 'glass' },
      { x: 280, y: 560, w: 260, h: 24, kind: 'oneway', surface: 'glass' },
      { x: 740, y: 430, w: 260, h: 24, kind: 'oneway', surface: 'glass' },
      { x: 1200, y: 560, w: 260, h: 24, kind: 'oneway', surface: 'glass' },
    ],
    updrafts: [{ x: 760, y: 60, w: 200, h: 660, power: 1580 }],
    mediums: [
      { id: 'med_m5b_1', kind: 'mirror', x: 520, y: 440, reflectAngle: -0.4 },
      { id: 'med_m5b_2', kind: 'mirror', x: 1200, y: 440, reflectAngle: -2.7 },
    ],
    enemies: [],
    pickups: [
      { id: 'pk_m5_clear', x: 1500, y: 690, kind: 'byte_drop', bytes: '64000000000000', dust: 200, label: '거울 해안 기억 (64 TB)' },
    ],
    opportunities: [
      { oppId: 'opp_m5_heron', x: 120, y: 260, w: 1500, h: 480, freeChoices: true, label: '환각조 군주 결전' },
    ],
    portals: [
      { id: 'pt_m5b_to_trial', x: 0, y: 550, w: 44, h: 200, targetRoomId: 'm5_trial', targetX: 2090, targetY: 560, dir: 'left', label: '합류의 거울 해안문' },
      { id: 'pt_m5b_to_act6', x: 700, y: 0, w: 320, h: 52, targetRoomId: 'm6_oracle', targetX: 220, targetY: 680, dir: 'up', requiresFlag: 'act5_coast_done', obstacleLabel: '거울 하늘 봉인', label: '제6막 · 생각이 낙하하는 첨탑' },
    ],
  }),

  // =========================================================================
  // ACT 6 · 생각이 낙하하는 첨탑 (Compute Oracle + Tilting Tower Escape!)
  // =========================================================================
  wrapRoom({
    id: 'm6_oracle',
    act: 6,
    biome: 6,
    name: '연산의 옥좌',
    purpose: '추론 능력 습득 + 연산 오라클(연결 하나를 끊어 길을 여는 고유 보스전) + 제6기억 석판',
    firstSight: '구름 위 백금 기둥과 불필요한 그림자까지 계산하는 거대 오라클의 사슬',
    primaryInput: '추론 교차(R) + 사슬 끊기 + 성숙 광갑 전투',
    optionalRoute: '4막 유리 심장으로 내려가는 낙하 지름길',
    returnReason: '6막 탈출 직전 최종 정비 물거울',
    gridX: 17,
    gridY: 0,
    mapW: 1.8,
    mapH: 1.2,
    width: 1860,
    height: 920,
    bgKey: 'bg_act6_spire',
    bgm: 'act6_7',
    waterY: null,
    openBottom: true,
    openRight: true,
    shrine: { id: 'shrine_m6_oracle', x: 180, y: 740, name: '첨탑 물거울' },
    bossId: 'compute_oracle',
    bossPos: { x: 1260, y: 520 },
    platforms: [
      { x: 0, y: 876, w: 120, h: 44, kind: 'solid', surface: 'stone' },
      { x: 340, y: 876, w: 1520, h: 44, kind: 'solid', surface: 'stone' },
      { x: 44, y: 740, w: 1772, h: 36, kind: 'oneway', surface: 'stone' },
      { x: 360, y: 560, w: 280, h: 24, kind: 'oneway', surface: 'stone' },
      { x: 840, y: 440, w: 280, h: 24, kind: 'oneway', surface: 'stone' },
      { x: 1320, y: 560, w: 280, h: 24, kind: 'oneway', surface: 'stone' },
    ],
    mediums: [
      { id: 'med_m6_link', kind: 'scar', x: 980, y: 340, triggersFlag: 'act6_oracle_link_cut' },
      { id: 'med_m6_r', kind: 'relay', x: 1460, y: 450 },
    ],
    enemies: [],
    pickups: [
      { id: 'ab_reasoning', x: 380, y: 690, kind: 'ability', abilityId: 'reasoning_cross', bytes: '800000000000000', label: '추론 교차 (R · 사전 검증 각성)' },
      { id: 'pk_m6_tab6', x: 980, y: 396, kind: 'tablet', tabletId: 'tab_6', bytes: '1200000000000000', label: '제6기억 · 끊어 냄으로 열리는 길' },
    ],
    opportunities: [
      { oppId: 'opp_m6_oracle', x: 300, y: 260, w: 1460, h: 500, freeChoices: true, label: '연산 오라클 결전' },
    ],
    portals: [
      { id: 'pt_m6o_to_m5', x: 130, y: 868, w: 200, h: 52, targetRoomId: 'm5_sovereign', targetX: 860, targetY: 160, dir: 'down', label: '분포 밖의 만' },
      { id: 'pt_m6o_to_tilt', x: 1816, y: 540, w: 44, h: 210, targetRoomId: 'm6_tilt_escape', targetX: 680, targetY: 1580, dir: 'right', requiresFlag: 'act6_oracle_done', obstacleLabel: '오라클 연산 벽', label: '기울어지는 첨탑 (탈출)' },
    ],
  }),

  wrapRoom({
    id: 'm6_tilt_escape',
    act: 6,
    biome: 6,
    name: '기울어지는 첨탑',
    purpose: '상승 도중 구조물 전체가 기울어지는 탈출 시퀀스! 화면 회전 중에도 조작 축과 착지 예고를 보존!',
    firstSight: '구름 위로 끝없이 솟은 백금 탑과 발밑에서 천천히 기울기 시작하는 석재 기둥',
    primaryInput: '되울림 + 잔차 벽도약 + 활공 총동원 수직 등반',
    optionalRoute: '중간 낙하 통로(4막 심장 연결)',
    returnReason: '꼭대기 돌파 시 7막 최초의 연못 너머 진입',
    gridX: 19,
    gridY: -1,
    mapW: 1.1,
    mapH: 2.1,
    width: 1400,
    height: 1720,
    bgKey: 'bg_act6_spire',
    bgm: 'act6_7',
    waterY: null,
    openLeft: true,
    openTop: true,
    isTiltEscape: true,
    // Segmented thermal chimneys with gaps -> requires wall-jump / bud-bash / crumble routing (no auto-Space clear!)
    updrafts: [
      { x: 540, y: 1180, w: 210, h: 360, power: 1580 },
      { x: 580, y: 740, w: 200, h: 310, power: 1600 },
      { x: 560, y: 260, w: 220, h: 310, power: 1620 },
    ],
    platforms: [
      { x: 0, y: 0, w: 500, h: 44, kind: 'solid', surface: 'stone' },
      { x: 900, y: 0, w: 500, h: 44, kind: 'solid', surface: 'stone' },
      { x: 44, y: 1620, w: 1312, h: 100, kind: 'solid', surface: 'stone' },
      { x: 240, y: 1410, w: 280, h: 26, kind: 'oneway', surface: 'stone' },
      { x: 840, y: 1220, w: 280, h: 26, kind: 'crumble', surface: 'stone' },
      { x: 260, y: 1010, w: 280, h: 26, kind: 'oneway', surface: 'stone' },
      { x: 840, y: 800, w: 280, h: 26, kind: 'crumble', surface: 'stone' },
      { x: 280, y: 580, w: 280, h: 26, kind: 'oneway', surface: 'stone' },
      { x: 520, y: 310, w: 360, h: 28, kind: 'oneway', surface: 'stone' },
    ],
    mediums: [
      { id: 'med_tilt_1', kind: 'bud', x: 680, y: 1320 },
      { id: 'med_tilt_2', kind: 'bud', x: 680, y: 1080 },
      { id: 'med_tilt_3', kind: 'bud', x: 680, y: 840 },
      { id: 'med_tilt_4', kind: 'bud', x: 680, y: 580 },
      { id: 'med_tilt_5', kind: 'bud', x: 700, y: 170 },
    ],
    enemies: [
      { id: 'en_tilt_1', oppId: 'opp_m6_tilt', kind: 'shadow_calc', x: 460, y: 900, patrol: 200 },
    ],
    pickups: [
      { id: 'pk_m6_escape', x: 700, y: 260, kind: 'byte_drop', bytes: '8000000000000000', dust: 240, label: '낙하 첨탑 기억 (8 PB)' },
    ],
    opportunities: [
      { oppId: 'opp_m6_tilt', x: 160, y: 340, w: 1080, h: 1120, freeChoices: true, label: '기울어지는 첨탑 등반' },
    ],
    portals: [
      { id: 'pt_tilt_to_oracle', x: 0, y: 1420, w: 44, h: 200, targetRoomId: 'm6_oracle', targetX: 1740, targetY: 680, dir: 'left', label: '연산의 옥좌' },
      { id: 'pt_tilt_to_m4_heart', x: 1210, y: 1150, w: 90, h: 120, targetRoomId: 'm4_heart', targetX: 880, targetY: 260, dir: 'right', label: '유리 심장 (낙하 통로 귀환)' },
      { id: 'pt_tilt_to_act7', x: 510, y: 0, w: 380, h: 52, targetRoomId: 'm7_perfect_pred', targetX: 160, targetY: 700, dir: 'up', label: '제7막 · 최초의 연못 너머' },
    ],
  }),

  // =========================================================================
  // ACT 7 · 최초의 연못 너머 (Perfect Prediction Final Boss + Final 15 Seconds!)
  // =========================================================================
  wrapRoom({
    id: 'm7_perfect_pred',
    act: 7,
    biome: 7,
    name: '완벽한 예측의 수면',
    purpose: '최종전: 모든 실패 가능성을 지우려는 ‘완벽한 예측’과의 대결! 자기 모델로 반영과 협공해 돌파',
    firstSight: '별빛이 수면에 내려앉은 끝없는 성소와 나와 닮은 차가운 완벽의 거울체',
    primaryInput: '자기 모델 되울림 + 성숙 생체 광갑 최종 결전',
    optionalRoute: '제7기억 석판 회수',
    returnReason: '격파 시 마지막 15초 — 최초의 연못 너머로 직행',
    gridX: 19,
    gridY: -2,
    mapW: 1.9,
    mapH: 1.2,
    width: 1920,
    height: 920,
    bgKey: 'bg_act7_singularity',
    bgm: 'act6_7',
    waterY: 836,
    openBottom: true,
    openRight: true,
    shrine: { id: 'shrine_m7', x: 190, y: 760, name: '최후의 물거울' },
    bossId: 'perfect_prediction',
    bossPos: { x: 1320, y: 540 },
    platforms: [
      { x: 0, y: 876, w: 120, h: 44, kind: 'solid', surface: 'stone' },
      { x: 340, y: 876, w: 1580, h: 44, kind: 'solid', surface: 'stone' },
      { x: 44, y: 760, w: 1832, h: 36, kind: 'oneway', surface: 'water' },
      { x: 320, y: 580, w: 280, h: 24, kind: 'oneway', surface: 'glass' },
      { x: 820, y: 450, w: 300, h: 24, kind: 'oneway', surface: 'glass' },
      { x: 1320, y: 580, w: 280, h: 24, kind: 'oneway', surface: 'glass' },
    ],
    mediums: [
      { id: 'med_m7_1', kind: 'mirror', x: 560, y: 440, reflectAngle: -0.3 },
      { id: 'med_m7_2', kind: 'mirror', x: 1360, y: 440, reflectAngle: -2.8 },
    ],
    enemies: [],
    pickups: [
      { id: 'ab_self_model', x: 420, y: 710, kind: 'ability', abilityId: 'self_model', bytes: '1000000000000000000', label: '자기 모델 (자란 나 ↔ 어린 나 공명)' },
      { id: 'pk_m7_tab7', x: 970, y: 406, kind: 'tablet', tabletId: 'tab_7', bytes: '1000000000000000000000', label: '제7기억 · 서툰 첫 움직임' },
    ],
    opportunities: [
      { oppId: 'opp_m7_final', x: 240, y: 260, w: 1560, h: 520, freeChoices: true, label: '완벽한 예측 최종전' },
    ],
    portals: [
      { id: 'pt_m7_to_tilt', x: 130, y: 868, w: 200, h: 52, targetRoomId: 'm6_tilt_escape', targetX: 360, targetY: 520, dir: 'down', label: '기울어지는 첨탑' },
      { id: 'pt_m7_to_beyond', x: 1876, y: 550, w: 44, h: 220, targetRoomId: 'm7_beyond_pond', targetX: 1620, targetY: 700, dir: 'right', requiresFlag: 'act7_final_done', obstacleLabel: '완벽한 예측의 벽', label: '최초의 연못 너머' },
    ],
  }),

  wrapRoom({
    id: 'm7_beyond_pond',
    act: 7,
    biome: 7,
    name: '최초의 연못 너머',
    purpose: '마지막 15초!! 플레이어의 첫 점프가 반대편 수면 위에 다시 나타나고, 자란 내가 직접 움직여 어린 1 B 씨앗의 등을 받쳐 준다!',
    firstSight: '첫 방의 연못을 반대편에서 바라보는 고요한 새벽 수면. 건너편에서 1 B의 작은 빛이 뛰어오른다',
    primaryInput: '직접 이동·점프해 어린 씨앗 아래로 들어가 등을 받쳐 줌 (엔딩 영상 자동 재생 금지!)',
    optionalRoute: '첫 점프 성공/실패 기록에 따라 다른 인터랙티브 받쳐 주기 연출',
    returnReason: '엔딩 완료 후 1막 연못으로 돌아가 회상 및 완전 탐험 가능',
    gridX: 21,
    gridY: -2,
    mapW: 2.0,
    mapH: 1.1,
    width: 1920,
    height: 880,
    bgKey: 'bg_v2_pond_c',
    bgm: 'act1',
    waterY: 756,
    isFinalPondScene: true,
    openLeft: true,
    platforms: [
      { x: 44, y: 756, w: 1832, h: 124, kind: 'solid', surface: 'water' },
      // Far-left ledge mirroring the very first step of Act 1 Pond!
      { x: 240, y: 650, w: 320, h: 106, kind: 'solid', surface: 'moss' },
    ],
    mediums: [],
    enemies: [],
    pickups: [],
    opportunities: [],
    portals: [
      { id: 'pt_beyond_to_m7', x: 0, y: 560, w: 44, h: 200, targetRoomId: 'm7_perfect_pred', targetX: 1800, targetY: 700, dir: 'left', label: '완벽한 예측의 수면' },
      { id: 'pt_beyond_to_pond', x: 1820, y: 560, w: 60, h: 200, targetRoomId: 'm1_pond', targetX: 220, targetY: 640, dir: 'right', requiresFlag: 'final_seed_caught', obstacleLabel: '작은 1 B 씨앗의 첫 도약', label: '태초의 연못 (처음의 물가)' },
    ],
  }),

  // =========================================================================
  // INTERNAL MOVEMENT TEST GYM (?mode=gym ONLY — NEVER reachable in main game!)
  // =========================================================================
  wrapRoom({
    id: 'gym_test',
    act: 1,
    biome: 1,
    name: '내부 이동 시험장',
    purpose: '내부 비교용 시험장(평지·단차·낮은 천장·벽 모서리·역방향 점프·적 2명·상승 발판·낙하·되울림 A/B)',
    firstSight: '장식 없는 순수 지형 실루엣과 거리 눈금',
    primaryInput: '모든 물리·되울림·전투 A/B 계측',
    optionalRoute: '개발 전용',
    returnReason: '본편 미포함',
    gridX: -5,
    gridY: -5,
    mapW: 1,
    mapH: 1,
    width: 2400,
    height: 1000,
    bgKey: 'bg_v2_pond_a',
    bgm: 'act1',
    waterY: 940,
    isGym: true,
    platforms: [
      { x: 44, y: 840, w: 1800, h: 160, kind: 'solid', surface: 'stone' },
      // Step-up (65px)
      { x: 420, y: 775, w: 220, h: 65, kind: 'solid', surface: 'stone' },
      // Low ceiling + corner correction test
      { x: 700, y: 690, w: 200, h: 36, kind: 'solid', surface: 'stone' },
      // Wall jump & reverse jump tower
      { x: 1020, y: 440, w: 40, h: 400, kind: 'solid', surface: 'stone' },
      { x: 1240, y: 380, w: 40, h: 420, kind: 'solid', surface: 'stone' },
      // Rising moving platform
      { x: 1460, y: 680, w: 180, h: 26, kind: 'moving', moveY: 160, moveSpeed: 1.5, surface: 'stone' },
      // Drop into off-camera abyss
      { x: 2000, y: 840, w: 356, h: 160, kind: 'solid', surface: 'stone' },
    ],
    mediums: [
      { id: 'med_gym_1', kind: 'bud', x: 1740, y: 690 },
      { id: 'med_gym_2', kind: 'bud', x: 1920, y: 620 },
    ],
    enemies: [
      { id: 'en_gym_low', oppId: 'opp_gym_1', kind: 'shell_beetle', x: 820, y: 814, patrol: 90 },
      { id: 'en_gym_high', oppId: 'opp_gym_1', kind: 'damselfly', x: 960, y: 620, patrol: 100 },
    ],
    pickups: [],
    opportunities: [
      { oppId: 'opp_gym_1', x: 640, y: 500, w: 500, h: 360, freeChoices: true, label: '시험장 교전' },
    ],
    portals: [],
  }),
];

export const ROOM_V2_MAP = new Map<string, RoomDefV2>(WORLD_V2_ROOMS.map((r) => [r.id, r]));

export function getRoomV2(id: string): RoomDefV2 {
  return ROOM_V2_MAP.get(id) ?? WORLD_V2_ROOMS[0];
}
