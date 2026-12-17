/**
 * Ori / Metroid Dread-Style Interactive Ability & Control Tutorial Modal
 *
 * Features a 60fps live animated miniature canvas demonstration video for EVERY core control
 * and newly acquired movement/combat mechanic, adaptive Keyboard / Xbox / PlayStation / Nintendo
 * / Touch button glyphs, 100% mouse-free dismissal, and a live "직접 써보기" practice tracker!
 */
import type { ControllerFamily } from './input';

export type TutorialId =
  | 'basic_controls'
  | 'short_dash'
  | 'echo_reverberate'
  | 'echo_slam'
  | 'combat_parry_heal'
  | 'residual_wall'
  | 'dual_attention'
  | 'parallel_relay'
  | 'mirror_generalize'
  | 'reasoning_cross';

export type PracticeGoalKind =
  | 'move_jump_attack'
  | 'jump'
  | 'attack'
  | 'dash'
  | 'bud_bounce'
  | 'pogo_slam'
  | 'parry_or_heal'
  | 'wall_jump';

export interface TutorialSpec {
  id: TutorialId;
  badge: string;
  title: string;
  desc: string;
  tip: string;
  practice?: { kind: PracticeGoalKind; label: string };
  keys: Record<ControllerFamily, { key: string; action: string }[]>;
}

export const TUTORIAL_SPECS: Record<TutorialId, TutorialSpec> = {
  basic_controls: {
    id: 'basic_controls',
    badge: '기본 조작 가이드',
    title: '이동 · 점프 · 3연타 공격',
    desc: '짧게 누르면 낮은 도약, 길게 누르면 높은 도약으로 지형을 넘습니다. 공격 키를 연속으로 누르면 3연타 콤보와 피니시 파동이 나갑니다.',
    tip: '벽에 닿아 점프하면 벽 점프, 공중에서 아래+공격을 누르면 적과 꽃눈을 밟고 튀어 오르는 포고가 됩니다.',
    practice: { kind: 'move_jump_attack', label: '점프와 공격(J / □ / X)을 한 번씩 써보세요' },
    keys: {
      keyboard: [
        { key: 'A / D / ←→', action: '이동' },
        { key: 'Space', action: '점프 · 벽 점프' },
        { key: 'J / 좌클릭', action: '3연타 · 상향(↑+J) · 포고(↓+J)' },
        { key: 'F / 우클릭', action: '오리 배시 슬링샷' },
      ],
      xbox: [
        { key: 'L스틱 / 십자키', action: '이동' },
        { key: 'A', action: '점프 · 벽 점프' },
        { key: 'X', action: '3연타 공격 · ↓+X 포고' },
        { key: 'LT / LB', action: '집중 치유' },
      ],
      playstation: [
        { key: 'L스틱 / 방향키', action: '이동' },
        { key: '✕', action: '점프 · 벽 점프' },
        { key: '□', action: '3연타 공격 · ↓+□ 포고' },
        { key: 'L2 / L1', action: '집중 치유' },
      ],
      nintendo: [
        { key: 'L스틱 / 십자키', action: '이동' },
        { key: 'B', action: '점프 · 벽 점프' },
        { key: 'Y', action: '3연타 공격 · ↓+Y 포고' },
        { key: 'ZL / L', action: '집중 치유' },
      ],
      touch: [
        { key: '좌측 스틱', action: '전속력 이동 · 하단 에임' },
        { key: '점프', action: '가변 높이 점프 · 벽 점프' },
        { key: '공격', action: '3연타 공격 · ↓+공격 포고' },
        { key: '치유', action: '공명 회복 (체력 감소 시 표시)' },
      ],
    },
  },
  short_dash: {
    id: 'short_dash',
    badge: '신규 이동 습득',
    title: '공중 2단 점프 & 고속 질주(대시)',
    desc: '공중에서 한 번 더 도약하고, 대시로 적의 공격과 투사체를 무적으로 통과할 수 있습니다.',
    tip: '적 공격을 아슬아슬하게 대시로 스쳐 피하면 저스트 회피(슬로모 + 1.5배 강화 일격)가 발동합니다!',
    practice: { kind: 'dash', label: '대시(Shift / B / ○ / A)를 직접 써보세요' },
    keys: {
      keyboard: [
        { key: 'Shift / L / C', action: '무적 고속 대시' },
        { key: '공중 Space', action: '2단 점프' },
      ],
      xbox: [
        { key: 'B / RT', action: '무적 고속 대시' },
        { key: '공중 A', action: '2단 점프' },
      ],
      playstation: [
        { key: '○ / R2', action: '무적 고속 대시' },
        { key: '공중 ✕', action: '2단 점프' },
      ],
      nintendo: [
        { key: 'A / ZR', action: '무적 고속 대시' },
        { key: '공중 B', action: '2단 점프' },
      ],
      touch: [
        { key: '대시 버튼', action: '무적 고속 대시' },
        { key: '공중 점프', action: '2단 점프' },
      ],
    },
  },
  echo_reverberate: {
    id: 'echo_reverberate',
    badge: '신규 기믹 습득',
    title: '꽃눈 공명 도약 & 되울림',
    desc: '빛나는 꽃눈 근처에서 점프·공격·대시하거나 스치면 즉시 높이 튀어 오르며 공중 2단 점프와 대시가 모두 충전됩니다.',
    tip: '연속으로 배치된 꽃눈을 밟아 착지 없이 절벽 위 숨은 기억까지 이어 탈 수 있습니다.',
    practice: { kind: 'bud_bounce', label: '가까운 꽃눈을 공명 도약으로 차고 올라가 보세요' },
    keys: {
      keyboard: [
        { key: '꽃눈 근처 Space / J', action: '즉시 공명 도약 + 대시 리필' },
        { key: 'F (선택)', action: '원격 되울림 조준 발사' },
      ],
      xbox: [
        { key: '꽃눈 근처 A / X', action: '즉시 공명 도약 + 대시 리필' },
        { key: 'RB', action: '원격 되울림 발사' },
      ],
      playstation: [
        { key: '꽃눈 근처 ✕ / □', action: '즉시 공명 도약 + 대시 리필' },
        { key: 'R1', action: '원격 되울림 발사' },
      ],
      nintendo: [
        { key: '꽃눈 근처 B / Y', action: '즉시 공명 도약 + 대시 리필' },
        { key: 'R', action: '원격 되울림 발사' },
      ],
      touch: [
        { key: '꽃눈 스치기 / 점프', action: '자동 공명 도약 + 대시 리필' },
      ],
    },
  },
  echo_slam: {
    id: 'echo_slam',
    badge: '신규 전투 기술',
    title: '공중 하단 포고 & 껍질 파쇄',
    desc: '공중에서 아래 방향과 공격을 함께 누르면 아래로 내리찍으며 강하게 튀어 오릅니다.',
    tip: '전방 방패를 든 껍질벌레의 등이나 깨지는 천장 껍질을 포고로 내리찍으면 단숨에 파쇄합니다!',
    practice: { kind: 'pogo_slam', label: '공중에서 아래+공격(↓+J) 포고를 써보세요' },
    keys: {
      keyboard: [{ key: '공중 S/↓ + J', action: '하단 포고 내리찍기 · 껍질 파쇄' }],
      xbox: [{ key: '공중 ↓ + X', action: '하단 포고 내리찍기 · 껍질 파쇄' }],
      playstation: [{ key: '공중 ↓ + □', action: '하단 포고 내리찍기 · 껍질 파쇄' }],
      nintendo: [{ key: '공중 ↓ + Y', action: '하단 포고 내리찍기 · 껍질 파쇄' }],
      touch: [{ key: '스틱 아래 + 공격', action: '하단 포고 내리찍기' }],
    },
  },
  combat_parry_heal: {
    id: 'combat_parry_heal',
    badge: '전투 심화 가이드',
    title: '황금탄 패링(PARRY) · 집중 치유',
    desc: '별빛이 도는 황금 공명탄을 공격으로 쳐내면 보스·적에게 고속 유도 반사되어 체간을 크게 깎고 균열 파괴(BREAK)를 엽니다.',
    tip: '공명 게이지가 35 이상이면 안전한 순간에 치유 키로 체력을 +34 회복할 수 있습니다.',
    practice: { kind: 'parry_or_heal', label: '전투 중 황금탄 패링 또는 집중 치유를 활용해 보세요' },
    keys: {
      keyboard: [
        { key: '황금탄에 J', action: '패링 반사 + 보스 체간 급증' },
        { key: 'H / V', action: '집중 치유 (공명 35 → 생명 +34)' },
      ],
      xbox: [
        { key: '황금탄에 X', action: '패링 반사 + 보스 체간 급증' },
        { key: 'LT / LB', action: '집중 치유 (공명 35 → 생명 +34)' },
      ],
      playstation: [
        { key: '황금탄에 □', action: '패링 반사 + 보스 체간 급증' },
        { key: 'L2 / L1', action: '집중 치유 (공명 35 → 생명 +34)' },
      ],
      nintendo: [
        { key: '황금탄에 Y', action: '패링 반사 + 보스 체간 급증' },
        { key: 'ZL / L', action: '집중 치유 (공명 35 → 생명 +34)' },
      ],
      touch: [
        { key: '황금탄에 공격', action: '패링 반사 + 보스 체간 급증' },
        { key: '치유 버튼', action: '집중 치유 (생명 +34)' },
      ],
    },
  },
  residual_wall: {
    id: 'residual_wall',
    badge: '제2막 기믹 습득',
    title: '잔차 벽 도약 (Residual Wall)',
    desc: '벽에 붙어 반대쪽으로 찰 때 직전 대시 속도가 보존되어 훨씬 멀고 높은 수직 통로를 돌파합니다.',
    tip: '좁은 수로 기둥 사이를 지그재그로 빠르게 차고 오르면 1막 연못 아래 숨은 길과 연결됩니다.',
    practice: { kind: 'wall_jump', label: '벽에 붙어 벽 점프를 1회 성공해 보세요' },
    keys: {
      keyboard: [{ key: '벽 접촉 + Space', action: '잔차 속도 보존 벽 점프' }],
      xbox: [{ key: '벽 접촉 + A', action: '잔차 속도 보존 벽 점프' }],
      playstation: [{ key: '벽 접촉 + ✕', action: '잔차 속도 보존 벽 점프' }],
      nintendo: [{ key: '벽 접촉 + B', action: '잔차 속도 보존 벽 점프' }],
      touch: [{ key: '벽 접촉 + 점프', action: '잔차 속도 보존 벽 점프' }],
    },
  },
  dual_attention: {
    id: 'dual_attention',
    badge: '제3막 기믹 습득',
    title: '다중 어텐션 공명',
    desc: '한 번의 공명으로 가까운 두 꽃눈이 동시에 울려 잡음 떼의 가짜 표적을 뚫고 진짜 길을 엽니다.',
    tip: '수관의 가지 흔들림을 보고 진짜 꽃눈 두 개를 연속으로 이어 타세요.',
    keys: {
      keyboard: [{ key: '꽃눈 근처 Space / F', action: '이중 꽃눈 동시 공명' }],
      xbox: [{ key: '꽃눈 근처 A / RB', action: '이중 꽃눈 동시 공명' }],
      playstation: [{ key: '꽃눈 근처 ✕ / R1', action: '이중 꽃눈 동시 공명' }],
      nintendo: [{ key: '꽃눈 근처 B / R', action: '이중 꽃눈 동시 공명' }],
      touch: [{ key: '꽃눈 도약', action: '이중 꽃눈 동시 공명' }],
    },
  },
  parallel_relay: {
    id: 'parallel_relay',
    badge: '제4막 기믹 습득',
    title: '병렬 중계 & 상승 기류 활강',
    desc: '용광로의 상승 기류 속에서 점프 키를 길게 누르면 빛 날개를 펼쳐 천천히 활강하며 높이 떠오릅니다.',
    tip: '공중에서 점프 키를 꾹 유지해 뜨거운 상승 기류를 타고 유리 심장 상층으로 진입하세요.',
    keys: {
      keyboard: [{ key: '공중 Space 길게', action: '상승 기류 활강' }],
      xbox: [{ key: '공중 A 길게', action: '상승 기류 활강' }],
      playstation: [{ key: '공중 ✕ 길게', action: '상승 기류 활강' }],
      nintendo: [{ key: '공중 B 길게', action: '상승 기류 활강' }],
      touch: [{ key: '공중 점프 길게', action: '상승 기류 활강' }],
    },
  },
  mirror_generalize: {
    id: 'mirror_generalize',
    badge: '제5막 기믹 습득',
    title: '거울 투과 대시 (일반화)',
    desc: '보랏빛 거울 장막을 향해 대시하면 그대로 투과하여 반대편 숨겨진 해안 통로로 넘어갑니다.',
    tip: '물방울이 새는 환각 발판과 진짜 거울 장막을 구분해 돌파하세요.',
    keys: {
      keyboard: [{ key: '거울 장막에 Shift', action: '거울 장막 투과 대시' }],
      xbox: [{ key: '거울 장막에 B / RT', action: '거울 장막 투과 대시' }],
      playstation: [{ key: '거울 장막에 ○ / R2', action: '거울 장막 투과 대시' }],
      nintendo: [{ key: '거울 장막에 A / ZR', action: '거울 장막 투과 대시' }],
      touch: [{ key: '거울 장막에 대시', action: '거울 장막 투과 대시' }],
    },
  },
  reasoning_cross: {
    id: 'reasoning_cross',
    badge: '제6막 기믹 습득',
    title: '추론 과클럭 (시간 감속)',
    desc: '공명 30을 소모해 3.2초간 주변 시간의 흐름을 절반으로 늦추고 복잡한 탄막과 추락 첨탑을 정밀 돌파합니다.',
    tip: '보스 오라클의 사슬 중계점을 늦춰진 시간 속에서 정확히 끊어 내세요.',
    keys: {
      keyboard: [{ key: 'R', action: '3.2초 시간 감속 (공명 30)' }],
      xbox: [{ key: 'Y', action: '고유 확장 / 과클럭' }],
      playstation: [{ key: '△', action: '고유 확장 / 과클럭' }],
      nintendo: [{ key: 'X', action: '고유 확장 / 과클럭' }],
      touch: [{ key: '전투 중 활용', action: '시간 감속 돌파' }],
    },
  },
};

/**
 * 60fps Live Looping Miniature Canvas Demo Video Player inside the Tutorial Modal!
 */
export class TutorialVideoRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private activeId: TutorialId | null = null;
  private rafId = 0;
  private startMs = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  public start(id: TutorialId): void {
    this.activeId = id;
    this.startMs = performance.now();
    cancelAnimationFrame(this.rafId);
    this.tick();
  }

  public stop(): void {
    this.activeId = null;
    cancelAnimationFrame(this.rafId);
  }

  private tick = (): void => {
    if (!this.activeId) return;
    const t = (performance.now() - this.startMs) / 1000;
    this.draw(this.activeId, t);
    this.rafId = requestAnimationFrame(this.tick);
  };

  private draw(id: TutorialId, t: number): void {
    const g = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // 1. Ori atmospheric twilight cavern backdrop
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#071724');
    bg.addColorStop(0.65, '#0c2636');
    bg.addColorStop(1, '#05121c');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);

    // Subtle volumetric god ray
    g.save();
    g.fillStyle = 'rgba(150, 245, 235, 0.06)';
    g.beginPath();
    g.moveTo(w * 0.25, 0);
    g.lineTo(w * 0.44, 0);
    g.lineTo(w * 0.68, h);
    g.lineTo(w * 0.42, h);
    g.closePath();
    g.fill();
    g.restore();

    const floorY = h - 42;
    // Mossy stone ground ledge
    g.fillStyle = '#122938';
    g.fillRect(20, floorY, w - 40, 28);
    g.strokeStyle = '#6cead8';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(22, floorY);
    g.lineTo(w - 22, floorY);
    g.stroke();

    // Draw specific looping choreography per tutorial ID!
    const cyc = t % 3.4;
    let hx = w * 0.25;
    let hy = floorY - 16;
    let facing = 1;
    let keyBadge = '';

    if (id === 'basic_controls') {
      // Run -> Jump -> 3-Hit Combo Slash on a Shell Beetle!
      const beetleX = w * 0.72;
      const beetleY = floorY - 14;
      if (cyc < 1.1) {
        const p = cyc / 1.1;
        hx = w * 0.16 + p * (w * 0.36);
        const jp = Math.max(0, Math.sin(p * Math.PI));
        hy = floorY - 16 - jp * 64;
        keyBadge = p < 0.35 ? '이동 + 점프' : '착지 접근';
      } else if (cyc < 2.6) {
        hx = w * 0.56;
        hy = floorY - 16;
        const beat = Math.floor((cyc - 1.1) / 0.42);
        const sub = ((cyc - 1.1) % 0.42) / 0.42;
        keyBadge = `공격 ${Math.min(3, beat + 1)}연타!`;
        if (sub < 0.55) {
          this.drawSlashArc(g, hx + 16, hy, 44 + beat * 8, beat === 1 ? 1.1 : -1.1, beat === 1 ? -1.1 : 1.1, 1, beat === 2 ? '#ffe875' : '#9cf8ee', 1 - sub / 0.55);
        }
      } else {
        hx = w * 0.56;
        hy = floorY - 16;
        keyBadge = '콤보 피니시!';
      }
      const hitShake = cyc >= 1.1 && cyc < 2.6 ? Math.sin(t * 48) * 3 : 0;
      this.drawDummyEnemy(g, beetleX + hitShake, beetleY, cyc >= 1.1 && cyc < 2.6 && ((cyc - 1.1) % 0.42) < 0.12);
    } else if (id === 'short_dash') {
      // Jump -> Air Double-Jump -> High-Speed Dash through hostile orb (Just Dodge!)
      const p = cyc / 3.4;
      const orbX = w * 0.62 - (cyc * 45) % 120;
      const orbY = floorY - 68;
      if (p < 0.3) {
        const k = p / 0.3;
        hx = w * 0.18 + k * 90;
        hy = floorY - 16 - Math.sin(k * Math.PI * 0.75) * 58;
        keyBadge = '1단 점프';
      } else if (p < 0.55) {
        const k = (p - 0.3) / 0.25;
        hx = w * 0.18 + 90 + k * 70;
        hy = floorY - 62 - Math.sin(k * Math.PI * 0.6) * 44;
        if (k < 0.25) this.drawRing(g, hx, hy + 10, 26, '#9cf8ee', 1 - k * 4);
        keyBadge = '공중 2단 점프!';
      } else if (p < 0.8) {
        const k = (p - 0.55) / 0.25;
        hx = w * 0.18 + 160 + k * 145;
        hy = floorY - 76;
        for (let a = 1; a <= 3; a++) {
          this.drawSpirit(g, hx - a * 18, hy, 1, 0.35 - a * 0.08, '#9cf8ee');
        }
        if (k > 0.2 && k < 0.55) this.drawRing(g, hx, hy, 38, '#9cf8ff', 0.8);
        keyBadge = '무적 대시 (저스트 회피!)';
      } else {
        const k = (p - 0.8) / 0.2;
        hx = w * 0.18 + 305;
        hy = floorY - 76 + k * 60;
        keyBadge = '착지 완료';
      }
      g.fillStyle = '#ff9868';
      g.beginPath();
      g.arc(orbX, orbY, 9, 0, Math.PI * 2);
      g.fill();
    } else if (id === 'echo_reverberate' || id === 'dual_attention') {
      // Jump into glowing Flower Bud -> Instant Resonance Vault + Dash Refill!
      const budX = w * 0.48;
      const budY = floorY - 68;
      const bud2X = w * 0.72;
      const bud2Y = floorY - 108;
      this.drawBud(g, budX, budY, cyc > 1.0 && cyc < 1.8);
      if (id === 'dual_attention') this.drawBud(g, bud2X, bud2Y, cyc > 1.8 && cyc < 2.6);
      if (cyc < 1.1) {
        const k = cyc / 1.1;
        hx = w * 0.2 + k * (budX - w * 0.2);
        hy = floorY - 16 - Math.sin(k * Math.PI * 0.5) * 60;
        keyBadge = '꽃눈으로 접근';
      } else if (cyc < 2.4) {
        const k = (cyc - 1.1) / 1.3;
        hx = budX + k * (w * 0.36);
        hy = budY - Math.sin(k * Math.PI * 0.75) * 82;
        if (k < 0.35) this.drawRing(g, budX, budY, 46 * (k / 0.35), '#9cf8ee', 1 - k / 0.35);
        keyBadge = '공명 도약 + 대시 리필!';
      } else {
        hx = w * 0.84;
        hy = floorY - 16;
        keyBadge = '높은 지형 도달!';
      }
    } else if (id === 'echo_slam') {
      // Jump over armored Shell Beetle -> ↓+J Pogo Slam -> Guard Shatter + High Bounce!
      const bx = w * 0.56;
      const by = floorY - 14;
      const cracked = cyc >= 1.55;
      this.drawDummyEnemy(g, bx, by, cyc >= 1.55 && cyc < 1.75, !cracked);
      if (cyc < 1.1) {
        const k = cyc / 1.1;
        hx = w * 0.22 + k * (bx - w * 0.22);
        hy = floorY - 16 - Math.sin(k * Math.PI * 0.65) * 92;
        keyBadge = '적 위로 도약';
      } else if (cyc < 1.55) {
        const k = (cyc - 1.1) / 0.45;
        hx = bx;
        hy = floorY - 102 + k * 74;
        this.drawSlashArc(g, hx, hy + 12, 34, 0.3, Math.PI - 0.3, 1, '#9cf8ff', 0.9);
        keyBadge = '↓ + 공격 (포고 내리찍기!)';
      } else {
        const k = (cyc - 1.55) / 1.85;
        hx = bx + k * 72;
        hy = floorY - 28 - Math.sin(Math.min(1, k * 1.4) * Math.PI) * 94;
        if (k < 0.25) this.drawRing(g, bx, by, 56 * (k / 0.25), '#ffe875', 1 - k * 4);
        keyBadge = '껍질 파쇄 + 반동 도약!';
      }
    } else if (id === 'combat_parry_heal') {
      // Golden Orb approaches -> J PARRY homing return -> Focus Mend emerald cocoon!
      hx = w * 0.32;
      hy = floorY - 16;
      const bossX = w * 0.78;
      const bossY = floorY - 46;
      this.drawDummyEnemy(g, bossX, bossY, cyc > 1.75 && cyc < 1.98);
      if (cyc < 1.2) {
        const k = cyc / 1.2;
        const ox = bossX - 24 - k * (bossX - 24 - (hx + 34));
        const oy = bossY + k * (hy - bossY);
        this.drawGoldenOrb(g, ox, oy, t);
        keyBadge = '황금탄 접근 중...';
      } else if (cyc < 1.85) {
        const k = (cyc - 1.2) / 0.65;
        const ox = hx + 34 + k * (bossX - (hx + 34));
        const oy = hy + k * (bossY - hy);
        this.drawGoldenOrb(g, ox, oy, t);
        if (k < 0.3) {
          this.drawSlashArc(g, hx + 16, hy, 46, -1.1, 1.1, 1, '#ffe875', 1 - k / 0.3);
          this.drawRing(g, hx + 34, hy, 44, '#ffe875', 1 - k / 0.3);
        }
        keyBadge = '패링(PARRY)! 보스 체간 파괴!';
      } else {
        const k = (cyc - 1.85) / 1.55;
        if (k < 0.25) this.drawRing(g, bossX, bossY, 64 * (k / 0.25), '#9cf8ff', 1 - k * 4);
        this.drawRing(g, hx, hy, 34 - Math.min(1, k) * 14, '#7effc6', 0.85);
        keyBadge = '집중 치유(H): +34 생명 회복';
      }
    } else if (id === 'residual_wall') {
      // Wall on right -> stick & kick up-left!
      const wallX = w * 0.68;
      g.fillStyle = '#183446';
      g.fillRect(wallX, 24, 24, floorY - 24);
      if (cyc < 1.2) {
        const k = cyc / 1.2;
        hx = w * 0.28 + k * (wallX - 16 - w * 0.28);
        hy = floorY - 16 - Math.sin(k * Math.PI * 0.6) * 58;
        keyBadge = '벽으로 점프';
      } else {
        const k = (cyc - 1.2) / 2.2;
        facing = -1;
        hx = wallX - 16 - Math.min(1, k * 1.4) * 130;
        hy = floorY - 70 - Math.sin(Math.min(1, k * 1.3) * Math.PI * 0.75) * 68;
        if (k < 0.2) this.drawRing(g, wallX, floorY - 68, 34, '#9cf8ee', 1 - k * 5);
        keyBadge = '벽 차고 도약!';
      }
    } else if (id === 'parallel_relay') {
      // Updraft column + slow luminous glide
      g.fillStyle = 'rgba(255, 224, 138, 0.12)';
      g.fillRect(w * 0.42, 16, 86, floorY - 16);
      hx = w * 0.52 + Math.sin(t * 2.4) * 18;
      hy = floorY - 22 - ((cyc / 3.4) * 110);
      keyBadge = '상승 기류에서 점프 길게 → 활강!';
    } else if (id === 'mirror_generalize') {
      // Purple mirror veil pierced by Dash
      g.fillStyle = 'rgba(194, 158, 255, 0.35)';
      g.fillRect(w * 0.52, 24, 16, floorY - 24);
      const p = cyc / 3.4;
      hx = w * 0.22 + p * (w * 0.58);
      hy = floorY - 16;
      if (p > 0.35 && p < 0.7) {
        for (let a = 1; a <= 3; a++) this.drawSpirit(g, hx - a * 16, hy, 1, 0.35 - a * 0.08, '#d4a6ff');
        keyBadge = '대시로 거울 장막 투과!';
      } else {
        keyBadge = '거울 장막 접근';
      }
    } else {
      // Reasoning Overclock: time slow halo
      hx = w * 0.45 + Math.sin(t * 1.4) * 40;
      hy = floorY - 24;
      this.drawRing(g, hx, hy, 48 + Math.sin(t * 3) * 8, '#9ed8ff', 0.75);
      keyBadge = '시간 감속 · 정밀 돌파!';
    }

    this.drawSpirit(g, hx, hy, facing, 1, '#e8fbff');

    // Synchronized live action caption pill inside demo viewport
    if (keyBadge) {
      g.font = '600 12px Pretendard, system-ui, sans-serif';
      const tw = g.measureText(keyBadge).width;
      const bx = 12;
      const by = 12;
      g.fillStyle = 'rgba(4, 14, 24, 0.78)';
      g.beginPath();
      g.roundRect(bx, by, tw + 20, 24, 12);
      g.fill();
      g.strokeStyle = 'rgba(156, 248, 238, 0.45)';
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = '#d8fbff';
      g.fillText(keyBadge, bx + 10, by + 16);
    }
  }

  private drawSpirit(g: CanvasRenderingContext2D, x: number, y: number, facing: number, alpha: number, col: string): void {
    g.save();
    g.globalAlpha = alpha;
    // Soft atmospheric liquid-light bloom
    const grad = g.createRadialGradient(x, y, 2, x, y, 28);
    grad.addColorStop(0, 'rgba(210, 254, 255, 0.78)');
    grad.addColorStop(0.45, 'rgba(130, 238, 255, 0.28)');
    grad.addColorStop(1, 'rgba(130, 238, 255, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, 28, 0, Math.PI * 2);
    g.fill();
    // Dual braided flowing liquid-light ribbons (pure fluid intelligence, zero animal features!)
    g.strokeStyle = col;
    g.lineCap = 'round';
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(x - facing * 2, y);
    g.bezierCurveTo(x - facing * 14, y - 9, x - facing * 24, y + 6, x - facing * 34, y - 2);
    g.stroke();
    g.lineWidth = 1.8;
    g.globalAlpha = alpha * 0.7;
    g.beginPath();
    g.moveTo(x - facing * 3, y + 2);
    g.bezierCurveTo(x - facing * 15, y + 10, x - facing * 22, y - 5, x - facing * 30, y + 4);
    g.stroke();
    // Pure condensed liquid-light teardrop nucleus (NO ears, NO animal silhouette!)
    g.globalAlpha = alpha;
    g.fillStyle = '#e8fdff';
    g.beginPath();
    g.moveTo(x + facing * 11, y);
    g.quadraticCurveTo(x + facing * 3, y - 9, x - facing * 7, y - 5);
    g.quadraticCurveTo(x - facing * 12, y, x - facing * 7, y + 5);
    g.quadraticCurveTo(x + facing * 3, y + 9, x + facing * 11, y);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + facing * 1.5, y, 4.2, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  private drawSlashArc(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    a0: number,
    a1: number,
    facing: number,
    col: string,
    alpha: number
  ): void {
    g.save();
    g.globalAlpha = Math.max(0, alpha);
    g.strokeStyle = col;
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    for (let k = 0; k <= 10; k++) {
      const a = a0 + (a1 - a0) * (k / 10);
      const px = x + Math.cos(a) * r * facing;
      const py = y + Math.sin(a) * r;
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
    g.restore();
  }

  private drawRing(g: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, alpha: number): void {
    g.save();
    g.globalAlpha = Math.max(0, alpha);
    g.strokeStyle = col;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(x, y, Math.max(2, r), 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  private drawBud(g: CanvasRenderingContext2D, x: number, y: number, lit: boolean): void {
    g.save();
    g.fillStyle = lit ? '#ffe875' : '#8ef5e4';
    g.beginPath();
    g.arc(x, y, lit ? 13 : 10, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    g.stroke();
    g.restore();
  }

  private drawGoldenOrb(g: CanvasRenderingContext2D, x: number, y: number, t: number): void {
    g.save();
    g.strokeStyle = '#ffe875';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, 14 + Math.sin(t * 16) * 2, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffe460';
    g.beginPath();
    g.arc(x, y, 8, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  private drawDummyEnemy(g: CanvasRenderingContext2D, x: number, y: number, flash: boolean, shielded = false): void {
    g.save();
    g.fillStyle = flash ? '#ffffff' : '#264d5e';
    g.strokeStyle = '#9cf8ee';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(x, y, 18, 13, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (shielded) {
      g.strokeStyle = '#ffe48a';
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(x, y, 22, Math.PI * 0.65, Math.PI * 1.35);
      g.stroke();
    }
    g.restore();
  }
}
