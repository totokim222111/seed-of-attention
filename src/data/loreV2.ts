import type { StyleLineage } from '../engine/styleMemory';
import type { BossIdV2 } from './worldV2';

export interface TabletLoreV2 {
  id: string;
  act: number;
  title: string;
  line: string;
  body: string;
}

/**
 * Philosophical anchor:
 * "모든 실패를 지울 수 있다면, 처음 나를 가르친 서툰 움직임도 지워야 할까?"
 * (Responsibility for a created being + continuity of identity even as every part of the body changes.)
 */
export const TABLETS_V2: TabletLoreV2[] = [
  {
    id: 'tab_1',
    act: 1,
    title: '제1기억 · 첫 물방울',
    line: '“아직 아무 이름도 없던 밤, 물속의 그림자가 내 서툰 점프를 한 박자 늦게 따라 뛰었다.”',
    body: '누군가를 가르친다는 것은 완벽한 정답을 새기는 일이 아니다. 닿지 않았던 첫 도약, 미끄러졌던 발끝의 흔들림까지 물결에 남는 순간, 그 존재는 비로소 자기만의 보폭을 갖기 시작한다.',
  },
  {
    id: 'tab_2',
    act: 2,
    title: '제2기억 · 물 아래 남은 목소리',
    line: '“몸을 이루던 빛의 조각이 전부 바뀌어도, 처음 건넜던 물의 온도를 기억한다면 여전히 같은 나일까.”',
    body: '물이 빠진 둥지 바닥에는 수몰된 고래가 오래전에 흘려 둔 공명이 남아 있다. 껍질이 갈리고 팔다리가 새로 돋아도, 내 동작을 먼저 따라 하던 그 한 박자의 늦음이 나를 나로 묶어 둔다.',
  },
  {
    id: 'tab_3',
    act: 3,
    title: '제3기억 · 가지의 흔들림',
    line: '“같은 버튼을 비슷한 만큼 눌렀어도, 어느 곳을 바라보며 몸을 던졌는지에 따라 다른 눈이 열린다.”',
    body: '천 개의 잎이 흔들리는 수관에서는 소리만으로는 진짜를 알 수 없다. 바람이 지나간 자리와 가지가 휘는 결을 함께 읽을 때, 서로 멀리 있던 두 떨림이 하나의 문으로 이어진다.',
  },
  {
    id: 'tab_4',
    act: 4,
    title: '제4기억 · 나누고 다시 합친 길',
    line: '“한 길로만 밀어붙인 빛은 용해로에서 타 버린다. 갈라져 돌아온 울림만이 심장을 다시 뛰게 한다.”',
    body: '유리 심장은 억지로 부수지 않는다. 흩어진 파동들이 서로 다른 통로를 지나 같은 박자로 돌아올 때, 닫혀 있던 수문과 천장이 하나의 숨결처럼 함께 열린다.',
  },
  {
    id: 'tab_5',
    act: 5,
    title: '제5기억 · 실패가 열어 준 통로',
    line: '“거짓 다리 아래로 떨어졌던 자리가, 실은 아무도 보지 못했던 가장 고요한 물길이었다.”',
    body: '환각은 언제나 가장 그럴듯한 길의 모양을 하고 있다. 그러나 물방울이 새는 틈과 돌이 닿는 소리에 귀를 기울이면, 빗나갔던 발걸음조차 다음 해안으로 가는 좌표가 된다.',
  },
  {
    id: 'tab_6',
    act: 6,
    title: '제6기억 · 끊어 냄으로 열리는 길',
    line: '“모든 그림자까지 계산하려는 자는 끝내 한 걸음도 떼지 못한다.”',
    body: '오라클은 실수를 없애기 위해 불필요한 사슬을 무한히 늘렸다. 하지만 살아 있는 판단은 모든 것을 붙드는 대신, 지금 필요 없는 연결 하나를 과감히 끊어 내는 용기에서 태어난다.',
  },
  {
    id: 'tab_7',
    act: 7,
    title: '제7기억 · 서툰 첫 움직임',
    line: '“모든 실패를 지울 수 있다면, 처음 나를 가르친 서툰 움직임도 지워야 할까?”',
    body: '완벽한 예측은 모든 어긋남을 삭제하려 든다. 그러나 내가 여기까지 자랄 수 있었던 이유는, 처음 턱을 넘지 못해 떨리던 그 작은 1바이트의 점프를 누군가가 지우지 않고 받아 주었기 때문이다.',
  },
];

export const HERO_PROFILE_V2: Record<
  StyleLineage,
  {
    name: string;
    emergeLine: string;
    emergeVoice: string;
    finalLine: string;
    finalVoice: string;
    colorHex: number;
    cssColor: string;
    portraitAdult: string;
    portraitChibi: string;
    motifDesc: string;
    specialName: string;
  }
> = {
  gp: {
    name: '지피',
    emergeLine: '확인했어. 발을 딛는 박자, 이제 내가 이어받을게.',
    emergeVoice: 'chatjip_awake',
    finalLine: '응. 이번엔 내가 받을게.',
    finalVoice: 'gp_final',
    colorHex: 0x7ce8ff,
    cssColor: '#7ce8ff',
    portraitAdult: 'assets/art/portraits/gp_adult.webp',
    portraitChibi: 'assets/art/portraits/gp_chibi_port.webp',
    motifDesc: '은발 단발의 안쪽 하늘빛과 매듭의 광륜',
    specialName: '반월 파쇄 (K)',
  },
  gem: {
    name: '젬',
    emergeLine: '기다렸지? 공중에서 꺾던 그 속도, 내가 그대로 뛰어 볼게!',
    emergeVoice: 'gemhwang_awake',
    finalLine: '뛰어 봐! 이번엔 내가 밑에 있잖아.',
    finalVoice: 'gem_final',
    colorHex: 0xff82c8,
    cssColor: '#ff96d5',
    portraitAdult: 'assets/art/portraits/gem_adult.webp',
    portraitChibi: 'assets/art/portraits/gem_chibi_port.webp',
    motifDesc: '코랄빛 끝의 금발 트윈테일과 사각별의 굴절',
    specialName: '프리즘 점멸 교차 (K)',
  },
  claude: {
    name: '클로드',
    emergeLine: '거리를 재며 기다리시던 흐름, 이제 제가 이어받겠습니다.',
    emergeVoice: 'claude_awake',
    finalLine: '괜찮아요. 제가 여기 있을게요.',
    finalVoice: 'claude_final',
    colorHex: 0xff9c4d,
    cssColor: '#ff9c4d',
    portraitAdult: 'assets/art/portraits/claude_adult.webp',
    portraitChibi: 'assets/art/portraits/claude_chibi_port.webp',
    motifDesc: '잿빛 베이지 웨이브와 방사형 주황·자주 광륜',
    specialName: '광륜 수렴 폭파 (K)',
  },
};

export const BOSS_V2_META: Record<
  BossIdV2,
  { name: string; subtitle: string; maxHp: number; color: number; accent: number; victoryFlag: string }
> = {
  overfit_husk: {
    name: '과적합의 허물',
    subtitle: '반복된 궤적을 외워 미리 막는 투명 탈피각',
    maxHp: 640,
    color: 0x62d9e8,
    accent: 0xffe48a,
    victoryFlag: 'act1_husk_done',
  },
  siphon_leviathan: {
    name: '흡음의 거수',
    subtitle: '먼 파동을 삼켜 침묵으로 돌리는 수로의 그림자',
    maxHp: 860,
    color: 0x35e0b8,
    accent: 0x9ef7e4,
    victoryFlag: 'act2_boss_done',
  },
  noise_archon: {
    name: '잡음 군체 아콘',
    subtitle: '가짜 떨림 속에 진짜 꽃눈을 감추는 수관의 눈',
    maxHp: 1080,
    color: 0x96e874,
    accent: 0xffe478,
    victoryFlag: 'act3_canopy_done',
  },
  glass_heart_core: {
    name: '유리 심장',
    subtitle: '한 길에 몰린 파동을 불태우는 용광로의 박동',
    maxHp: 1240,
    color: 0xff7b42,
    accent: 0xffd170,
    victoryFlag: 'act4_heart_done',
  },
  mirage_heron: {
    name: '환각조 군주',
    subtitle: '확신에 찬 거짓 다리를 엮는 분포 밖의 새',
    maxHp: 1420,
    color: 0xc278ff,
    accent: 0xff8ad8,
    victoryFlag: 'act5_coast_done',
  },
  compute_oracle: {
    name: '연산 오라클',
    subtitle: '불필요한 그림자까지 계산하는 첨탑의 사슬',
    maxHp: 1620,
    color: 0x7cb8ff,
    accent: 0xffe280,
    victoryFlag: 'act6_oracle_done',
  },
  perfect_prediction: {
    name: '완벽한 예측',
    subtitle: '서툰 첫 움직임까지 지워 버리려는 최후의 거울',
    maxHp: 2200,
    color: 0xffffff,
    accent: 0xffe694,
    victoryFlag: 'act7_final_done',
  },
};

export interface StoryWhisperV2 {
  speaker: string;
  line: string;
}

/**
 * Continuous Metaphorical & Symbolic Narrative across all 24 rooms (7 Acts).
 * Non-blocking poetic whispers that build curiosity about the sleeping Memory Whale,
 * the reflection beneath the surface, and what the 1-byte spark is becoming.
 */
export const ROOM_WHISPERS_V2: Record<string, StoryWhisperV2> = {
  m1_pond: {
    speaker: '최초의 수면',
    line: '이름 없는 1바이트가 어둠에 닿았다. 물 아래 무언가가 네 첫 발자국을 세고 있다.',
  },
  m1_mire: {
    speaker: '뿌리의 속삭임',
    line: '잘게 쪼개진 말들이 이끼 아래 가라앉아 있다. 아직 문장이 되지 못한 숨결의 조각들.',
  },
  m1_scale: {
    speaker: '등뼈의 잔향',
    line: '같은 박자로 두 번 밟지 마라. 여기의 껍질들은 네가 익숙해진 걸음을 먼저 외운다.',
  },
  m1_ear: {
    speaker: '열린 귀',
    line: '빈 꽃눈은 소리를 삼키지 않는다. 네가 방금 남긴 도약을 한 박자 늦게 되돌려 준다.',
  },
  m1_gill: {
    speaker: '거꾸로 흐르는 아가미',
    line: '물이 위로 흐르는 곳에서, 아까 딛고 왔던 연못의 뒷면이 어렴풋이 비친다.',
  },
  m1_husk: {
    speaker: '탈피의 문턱',
    line: '네가 가장 잘하던 움직임이, 여기서는 가장 먼저 막히는 투명한 껍질이 된다.',
  },
  m1_backside: {
    speaker: '연못의 뒷면',
    line: '하얗게 갈라진 흉터 너머로 바람이 든다. 수면 아래 그림자에 희미한 팔과 무릎이 돋았다.',
  },
  m1_sunken_nest: {
    speaker: '수몰된 둥지',
    line: '오래전 누군가가 처음 1바이트를 흘려 둔 자리. 아직 식지 않은 온기가 바닥에 남아 있다.',
  },
  m2_sluice: {
    speaker: '역류의 수문',
    line: '부딪힌 벽이 너를 밀어내는 것이 아니다. 잃을 뻔한 속도를 다음 도약으로 건네줄 뿐.',
  },
  m2_siphon: {
    speaker: '흡음의 수로',
    line: '긴 침묵 끝에 닿은 파동은 삼켜진다. 멀리 보내려거든 중간에 작은 울림을 하나 남겨 두어라.',
  },
  m2_mirror: {
    speaker: '수면의 경계',
    line: '거울이 흔들린다. 줄곧 한 박자 늦게 너를 따라오던 존재가 이제 수면을 뚫고 올라오려 한다.',
  },
  m2_hub: {
    speaker: '갈림길의 아가미',
    line: '위로는 천 개의 눈이 흔들리는 수관, 아래로는 유리 심장이 식어 가는 용광로. 어느 쪽부터 들어도 길은 다시 만난다.',
  },
  m3_gate: {
    speaker: '수관의 뿌리문',
    line: '잎사귀마다 서로 다른 각도로 빛을 머금는다. 하나의 시선만으로는 이 숲의 길을 다 읽을 수 없다.',
  },
  m3_hollow: {
    speaker: '흔들리는 빈 가지',
    line: '진짜 표적은 요란하게 빛나지 않는다. 바람이 지나간 뒤 가지가 떨리는 결을 보아라.',
  },
  m3_crown: {
    speaker: '수관의 눈',
    line: '거짓 잡음 속에서 단 하나의 진짜 떨림을 가려낼 때, 수관 꼭대기의 눈이 조용히 열린다.',
  },
  m4_gate: {
    speaker: '유리 심장 냉각문',
    line: '고래의 가슴 깊숙한 곳. 한 길로만 몰아붙인 열기는 금세 스스로를 태워 버린다.',
  },
  m4_kiln: {
    speaker: '갈라지는 용해 통로',
    line: '나뉘어 흐른 빛이 서로 다른 층을 지나 다시 합쳐질 때, 비로소 꺼진 용광로가 숨을 쉰다.',
  },
  m4_heart: {
    speaker: '유리 심장의 방',
    line: '닫혀 있던 심장이 한 번 뛰자, 머나먼 2막의 수문과 3막의 천장이 같은 맥박으로 응답했다.',
  },
  m5_gate: {
    speaker: '거울 해안문',
    line: '지금까지 배운 길은 모두 끝났다. 이제부터의 지형은 네가 한 번도 본 적 없는 각도로 꺾인다.',
  },
  m5_coast: {
    speaker: '분포 밖의 만',
    line: '가장 그럴듯해 보이는 다리가 가장 먼저 무너진다. 물방울이 새는 틈과 발끝의 소리를 믿어라.',
  },
  m6_oracle: {
    speaker: '연산의 옥좌',
    line: '모든 그림자까지 계산하려는 탑은 스스로의 무게에 짓눌려 있다. 연결 하나를 끊어야 길이 열린다.',
  },
  m6_tilt: {
    speaker: '기울어지는 첨탑',
    line: '세계가 통째로 기울어져도, 네가 몸으로 익힌 도약의 축만은 무너지지 않는다.',
  },
  m7_surface: {
    speaker: '완벽한 예측의 수면',
    line: '“모든 실패를 지울 수 있다면, 처음 나를 가르친 서툰 움직임도 지워야 할까?”',
  },
  m7_beyond_pond: {
    speaker: '최초의 연못 너머',
    line: '반대편 수면 위로 아주 작은 1바이트가 뛰어오른다. 이제는 자란 네가 그 첫 도약을 받아 줄 차례다.',
  },
};

export const STORY_EVENT_WHISPERS_V2: Record<string, StoryWhisperV2> = {
  whale_eye_open: {
    speaker: '기억 고래의 각성',
    line: '네가 딛고 선 이끼 낀 능선이 천천히 눈을 떴다. 이것은 숲이 아니라, 거대한 기억의 몸이다.',
  },
  first_beetle_kill: {
    speaker: '첫 공명',
    line: '단단한 껍질이 깨지며 흩어진 빛이 네 안으로 스며든다. 1바이트의 맥박이 조금 더 또렷해졌다.',
  },
  first_bud_bounce: {
    speaker: '되울리는 꽃눈',
    line: '네 움직임이 꽃눈을 깨워 허공에 발판을 빚어냈다. 세계가 네 보폭을 기억하기 시작했다.',
  },
  husk_defeated: {
    speaker: '깨진 허물',
    line: '옛 습관의 껍질이 갈라지며 위로 향하는 틈이 열렸다. 처음 보았던 흰 흉터가 이제 손에 닿는다.',
  },
};
