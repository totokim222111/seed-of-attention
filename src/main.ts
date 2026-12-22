import * as PIXI from 'pixi.js';
import './style.css';
import './title.css';
import './petals.css';
import './pace.css';
import './landscape.css';
import { installLandscape } from './landscape';
import { showPace, stopPace } from './paceView';
import { dressLabels, lettering, mountLettering } from './lettering';
import { mountSpiritFrames } from './engine/spiritFrame';
import { GameV2, type EndlessRunSummary, type HudSnapshotV2 } from './engine/gameV2';
import type { ControllerFamily } from './engine/input';
import type { DreamReport, TrialFailureDiagnosis } from './ai/aiBridge';
import type { TrialDifficulty } from './ai/proceduralTrial';
import {
  downloadSharedBrain,
  fetchLeaderboard,
  getDailyBoardInfo,
  getSavedNickname,
  submitLeaderboardRun,
  type LeaderboardRunEntry,
} from './ai/leaderboardClient';
import { backupPrevSaveBeforeOverwrite, formatIntegerBytesSI, type SaveStateV2 } from './engine/saveSystem';
import {
  TUTORIAL_SPECS,
  TutorialVideoRenderer,
  type PracticeGoalKind,
  type TutorialId,
} from './engine/tutorialModal';
import { UniversalUiNavigator } from './engine/uiNav';
import { OriWorldMapController } from './engine/worldMapRenderer';
import { getRoomV2, WORLD_V2_ROOMS } from './data/worldV2';
import { HERO_PROFILE_V2, TABLETS_V2 } from './data/loreV2';

async function bootstrap() {
  mountLettering();
  mountSpiritFrames();
  const mount = document.getElementById('canvas-mount')!;
  const app = new PIXI.Application();
  await app.init({
    resizeTo: mount,
    backgroundColor: 0x040b14,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  });
  mount.appendChild(app.canvas);
  const syncCanvasViewport = () => {
    try {
      app.resize();
    } catch {
      // ignore
    }
  };
  window.addEventListener('orientationchange', () => setTimeout(syncCanvasViewport, 120));
  window.visualViewport?.addEventListener('resize', syncCanvasViewport);
  const mobileView = installLandscape(syncCanvasViewport);
  const pondReturn = document.getElementById('pond-return')!;

  // DOM Elements
  const titleOverlay = document.getElementById('title-overlay')!;
  const titleContinueMeta = document.getElementById('title-continue-meta')!;
  const btnContinue = document.getElementById('btn-continue') as HTMLButtonElement;
  const btnNewGame = document.getElementById('btn-new-game') as HTMLButtonElement;
  const btnTitleEndless = document.getElementById('btn-title-endless') as HTMLButtonElement;
  const btnTitleLeaderboard = document.getElementById('btn-title-leaderboard') as HTMLButtonElement;
  const btnTitleSettings = document.getElementById('btn-title-settings')!;
  const btnTitleLoadBrain = document.getElementById('btn-title-load-brain') as HTMLButtonElement;
  const brainFileInput = document.getElementById('brain-file-input') as HTMLInputElement;
  const btnActRecall = document.getElementById('btn-act-recall')!;
  const btnDevGym = document.getElementById('btn-dev-gym')!;
  const recallDrawer = document.getElementById('recall-drawer')!;
  const recallGrid = document.getElementById('recall-grid')!;
  const titleContent = titleOverlay.querySelector<HTMLElement>('.title-content')!;
  const titleHome = document.getElementById('title-home')!;
  const titleChallenges = document.getElementById('title-challenges')!;
  const btnChallenges = document.getElementById('btn-title-challenges')!;
  const titleImported = document.getElementById('title-imported')!;

  const hud = document.getElementById('hud')!;
  const hudHpFill = document.getElementById('hud-hp-fill')!;
  const hudFocusFill = document.getElementById('hud-focus-fill')!;
  const hudJepaRing = document.getElementById('hud-jepa-ring');
  const hudBytes = document.getElementById('hud-bytes')!;
  const hudHeroName = document.getElementById('hud-hero-name')!;
  const hudRoom = document.getElementById('hud-room')!;
  const hudAiPill = document.getElementById('hud-ai-pill')!;
  const hudJepaPulse = document.getElementById('hud-jepa-pulse')!;
  const jepaLatentCanvas = document.getElementById('jepa-latent-canvas') as HTMLCanvasElement;
  const jepaPulsePct = document.getElementById('jepa-pulse-pct')!;
  const jepaPulseSpec = document.getElementById('jepa-pulse-spec')!;
  const indEndingReveal = document.getElementById('ind-ending-reveal')!;
  const btnHudMap = document.getElementById('btn-hud-map') as HTMLButtonElement;
  const btnHudPause = document.getElementById('btn-hud-pause') as HTMLButtonElement;
  const hudMinimapWrap = document.getElementById('hud-minimap-wrap')!;
  const hudMinimapCanvas = document.getElementById('hud-minimap') as HTMLCanvasElement;
  const minimapRoomLabel = document.getElementById('minimap-room-label')!;
  const hudBriefHint = document.getElementById('hud-brief-hint')!;
  const hudHealCue = document.getElementById('hud-heal-cue')!;
  const hudBashCue = document.getElementById('hud-bash-cue')!;
  const trialLiveBar = document.getElementById('trial-live-bar')!;
  const trialLiveBadge = document.getElementById('trial-live-badge')!;
  const trialLiveMeta = document.getElementById('trial-live-meta')!;
  const trialHandoverOverlay = document.getElementById('trial-handover-overlay')!;
  const trialHandoverLine = document.getElementById('trial-handover-line')!;
  const trialFailModal = document.getElementById('trial-fail-modal')!;
  const trialFailKicker = document.getElementById('trial-fail-kicker')!;
  const trialFailTitle = document.getElementById('trial-fail-title')!;
  const trialFailSub = document.getElementById('trial-fail-sub')!;
  const trialFailDetail = document.getElementById('trial-fail-detail')!;
  const trialScoreStrip = document.getElementById('trial-score-strip')!;
  const lbNicknameInput = document.getElementById('lb-nickname-input') as HTMLInputElement;
  const lbShareBrainCheck = document.getElementById('lb-share-brain-check') as HTMLInputElement;
  const btnLbSubmit = document.getElementById('btn-lb-submit') as HTMLButtonElement;
  const lbSubmitMsg = document.getElementById('lb-submit-msg')!;
  const leaderboardModal = document.getElementById('leaderboard-modal')!;
  const lbHeaderSub = document.getElementById('lb-header-sub')!;
  const lbList = document.getElementById('lb-list')!;
  const lbFooterStatus = document.getElementById('lb-footer-status')!;
  const btnLbPlayDaily = document.getElementById('btn-lb-play-daily') as HTMLButtonElement;
  const pauseHeading = document.getElementById('pause-heading')!;
  const pauseControlsSummary = document.getElementById('pause-controls-summary')!;
  const btnPauseTrialRestart = document.getElementById('btn-pause-trial-restart') as HTMLButtonElement;
  const btnPauseTrialBack = document.getElementById('btn-pause-trial-back') as HTMLButtonElement;
  const btnPauseIndependence = document.getElementById('btn-pause-independence') as HTMLButtonElement;
  const btnPauseLeaderboard = document.getElementById('btn-pause-leaderboard') as HTMLButtonElement;
  const btnPauseDream = document.getElementById('btn-pause-dream') as HTMLButtonElement;
  const btnPauseMap = document.getElementById('btn-pause-map') as HTMLButtonElement;
  const btnPauseRecover = document.getElementById('btn-pause-recover') as HTMLButtonElement;
  const indEndingModal = document.getElementById('independence-ending-modal')!;
  const indEndingSub = document.getElementById('ind-ending-sub')!;
  const indEndingGrid = document.getElementById('ind-ending-grid')!;
  const hudCombo = document.getElementById('hud-combo')!;
  const hudBoss = document.getElementById('hud-boss')!;
  const bossCinemaBanner = document.getElementById('boss-cinema-banner')!;
  const bossCinemaAct = document.getElementById('boss-cinema-act')!;
  const bossCinemaName = document.getElementById('boss-cinema-name')!;
  const bossCinemaSub = document.getElementById('boss-cinema-sub')!;
  const bossName = document.getElementById('boss-name')!;
  const bossStatus = document.getElementById('boss-status')!;
  const bossHpFill = document.getElementById('boss-hp-fill')!;
  const bossPoiseFill = document.getElementById('boss-poise-fill')!;
  const bossHint = document.getElementById('boss-hint')!;
  const hudBottomCue = document.getElementById('hud-bottom-cue')!;

  const zoneBanner = document.getElementById('zone-banner')!;
  const zoneAct = document.getElementById('zone-act')!;
  const zoneTitle = document.getElementById('zone-title')!;
  const storyWhisper = document.getElementById('story-whisper')!;
  const whisperSpeaker = document.getElementById('whisper-speaker')!;
  const whisperLine = document.getElementById('whisper-line')!;
  const transientToast = document.getElementById('transient-toast')!;
  const toastMain = document.getElementById('toast-main')!;
  const toastSub = document.getElementById('toast-sub')!;

  const shrineModal = document.getElementById('shrine-modal')!;
  const shrineTitle = document.getElementById('shrine-title')!;
  const shrineBody = document.getElementById('shrine-body')!;
  const mapModal = document.getElementById('map-modal')!;
  const mapSummary = document.getElementById('map-summary')!;
  const mapCanvas = document.getElementById('map-canvas') as HTMLCanvasElement;
  const mapSelName = document.getElementById('map-sel-name')!;
  const mapSelWhisper = document.getElementById('map-sel-whisper')!;
  const btnMapTravel = document.getElementById('btn-map-travel') as HTMLButtonElement;
  const tabletModal = document.getElementById('tablet-modal')!;
  const tabletTitle = document.getElementById('tablet-title')!;
  const tabletLine = document.getElementById('tablet-line')!;
  const tabletBody = document.getElementById('tablet-body')!;
  const settingsModal = document.getElementById('settings-modal')!;
  const newGameConfirmModal = document.getElementById('newgame-confirm-modal')!;
  const newGameConfirmMeta = document.getElementById('newgame-confirm-meta')!;
  const btnNewGameCancel = document.getElementById('btn-newgame-cancel') as HTMLButtonElement;
  const btnNewGameConfirm = document.getElementById('btn-newgame-confirm') as HTMLButtonElement;
  const pauseModal = document.getElementById('pause-modal')!;
  const tutorialModal = document.getElementById('tutorial-modal')!;
  const tutorialBadge = document.getElementById('tutorial-badge')!;
  const tutorialDevice = document.getElementById('tutorial-device')!;
  const tutorialTitle = document.getElementById('tutorial-title')!;
  const tutorialVideoCanvas = document.getElementById('tutorial-video') as HTMLCanvasElement;
  const tutorialDesc = document.getElementById('tutorial-desc')!;
  const tutorialKeys = document.getElementById('tutorial-keys')!;
  const tutorialTip = document.getElementById('tutorial-tip')!;
  const btnCloseTutorial = document.getElementById('btn-close-tutorial')!;
  const practicePill = document.getElementById('practice-pill')!;
  const practiceBadge = document.getElementById('practice-badge')!;
  const practiceText = document.getElementById('practice-text')!;
  const endingModal = document.getElementById('ending-modal')!;
  const endingTitle = document.getElementById('ending-title')!;
  const endingLine = document.getElementById('ending-line')!;
  const endingStats = document.getElementById('ending-stats')!;
  const touchControls = document.getElementById('touch-controls')!;
  const touchStickZone = document.getElementById('touch-stick-zone')!;
  const stickBase = document.getElementById('stick-base')!;
  const stickKnob = document.getElementById('stick-knob')!;
  const touchTarget = document.getElementById('touch-target')!;
  const tbtnInteract = document.getElementById('tbtn-interact')!;
  const tbtnBash = document.getElementById('tbtn-bash')!;
  const tbtnHeal = document.getElementById('tbtn-heal')!;
  const tbtnDash = document.querySelector<HTMLButtonElement>('.tbtn-dash')!;
  const introOverlay = document.getElementById('intro-overlay')!;
  const introSlides = [
    document.getElementById('intro-slide-1')!,
    document.getElementById('intro-slide-2')!,
    document.getElementById('intro-slide-3')!,
  ];
  const introDots = [
    document.getElementById('intro-dot-1')!,
    document.getElementById('intro-dot-2')!,
    document.getElementById('intro-dot-3')!,
  ];
  const introLine = document.getElementById('intro-line')!;

  // Strict Mobile Touch Hardening: zero accidental text selection, zero double-tap zoom, zero iOS callout/pinch!
  document.addEventListener('selectstart', (e) => {
    const t = e.target as HTMLElement | null;
    if (!t || !t.closest('input, textarea, select')) e.preventDefault();
  });
  document.addEventListener('dragstart', (e) => e.preventDefault());
  document.addEventListener(
    'dblclick',
    (e) => {
      e.preventDefault();
    },
    { passive: false }
  );
  let lastTouchEndMs = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.modal-panel, #title-overlay, #turn-phone, #pond-return, input, select')) return;
      const now = Date.now();
      if (now - lastTouchEndMs < 320 && e.cancelable) {
        e.preventDefault();
      }
      lastTouchEndMs = now;
    },
    { passive: false }
  );
  window.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false } as AddEventListenerOptions);
  window.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false } as AddEventListenerOptions);

  let toastTimer: number | null = null;
  let zoneTimer: number | null = null;
  let whisperTimer: number | null = null;
  let activeShrineTab = 'dream';
  let activeLbBoard: 'endless' | 'daily' = 'endless';
  let mapTravelTargetRoomId: string | null = null;
  let lastDreamReport: DreamReport | null = null;
  const dreamMessage = (report: DreamReport) => {
    if (report.rolledBack) return '복습 뒤 예측이 불안정해져 이전 상태로 돌아갔어요.';
    if (report.improved) return '복습을 마쳤어요. 연습 점수가 올랐어요.';
    if (report.beforeVal.latentMse === report.afterVal.latentMse &&
        report.beforeVal.hazardBce === report.afterVal.hazardBce &&
        report.beforeVal.bcAcc === report.afterVal.bcAcc) {
      return '아직 변화가 없어요. 발판을 몇 번 뛰어넘은 뒤 다시 복습해 보세요.';
    }
    return '복습을 마쳤어요. 연습 점수는 오르지 않았어요.';
  };
  let lastRenderedDevice: ControllerFamily | null = null;
  let briefHintTimer: number | null = null;
  let lastFailedDiag: TrialFailureDiagnosis | null = null;
  let lastEndlessSummary: EndlessRunSummary | null = null;
  let lastTrialSeedForCompare: number | null = null;
  let brainImportContext: 'title' | 'shrine' | 'compare' = 'shrine';

  const worldMap = new OriWorldMapController(mapCanvas, {
    onSelectRoom: (info) => {
      if (!info) return;
      mapSelName.textContent = `제${info.room.act}막 · ${info.room.name}`;
      mapSelWhisper.textContent = info.whisper;
      mapTravelTargetRoomId = info.canFastTravel ? info.room.id : null;
      btnMapTravel.classList.toggle('hidden', !info.canFastTravel);
      if (info.shrineName) {
        btnMapTravel.textContent = `${info.shrineName}(으)로 이동`;
      }
    },
  });

  const tutorialVideo = new TutorialVideoRenderer(tutorialVideoCanvas);
  let activeTutorialId: TutorialId | null = null;
  let activePracticeGoal: { kind: PracticeGoalKind; label: string } | null = null;
  let practiceDidJump = false;
  let practiceDidAttack = false;
  let practiceHideTimer: number | null = null;
  let settingsOpenedFromPause = false;

  const deviceLabelKo: Record<ControllerFamily, string> = {
    keyboard: '키보드 · 마우스',
    xbox: 'Xbox 컨트롤러 감지됨',
    playstation: 'PlayStation 컨트롤러 감지됨',
    nintendo: 'Nintendo 컨트롤러 감지됨',
    touch: '모바일 터치 조작',
  };

  const renderTutorialContent = (id: TutorialId, device: ControllerFamily) => {
    const spec = TUTORIAL_SPECS[id];
    tutorialBadge.textContent = spec.badge;
    tutorialDevice.textContent = deviceLabelKo[device];
    tutorialTitle.textContent = spec.title;
    tutorialDesc.textContent = spec.desc;
    tutorialTip.textContent = spec.tip;
    const keyList = spec.keys[device] ?? spec.keys.keyboard;
    tutorialKeys.innerHTML = keyList
      .map((k) => `<div class="tutorial-key-chip"><kbd>${k.key}</kbd><span>${k.action}</span></div>`)
      .join('');
    const confirmGlyph =
      device === 'playstation'
        ? '✕'
        : device === 'nintendo'
          ? 'A / B'
          : device === 'xbox'
            ? 'A'
            : device === 'touch'
              ? '터치'
              : 'Space / Enter';
    btnCloseTutorial.textContent = `직접 써보기 (${confirmGlyph})`;
  };

  const openTutorialModal = (id: TutorialId) => {
    activeTutorialId = id;
    const dev = game.input.activeDevice;
    renderTutorialContent(id, dev);
    tutorialModal.classList.remove('hidden');
    tutorialVideo.start(id);
    uiNav.syncFocus();
  };

  const closeTutorialAndStartPractice = () => {
    if (!activeTutorialId) return;
    const spec = TUTORIAL_SPECS[activeTutorialId];
    activeTutorialId = null;
    tutorialVideo.stop();
    tutorialModal.classList.add('hidden');
    game.setPaused(false);
    if (spec.practice) {
      activePracticeGoal = spec.practice;
      practiceDidJump = false;
      practiceDidAttack = false;
      practiceBadge.textContent = '직접 써보기';
      practiceText.textContent =
        game.input.isTouchUser && spec.practice.kind === 'move_jump_attack'
          ? '점프와 공격 버튼을 한 번씩 눌러 보세요'
          : spec.practice.label;
      practicePill.classList.remove('hidden', 'done');
      if (practiceHideTimer) window.clearTimeout(practiceHideTimer);
      practiceHideTimer = window.setTimeout(() => {
        practicePill.classList.add('hidden');
        activePracticeGoal = null;
      }, 14000);
    }
  };

  const paceModal = document.getElementById('pace-modal')!;
  const closeAllModals = () => {
    stopPace();
    paceModal.classList.add('hidden');
    shrineModal.classList.add('hidden');
    leaderboardModal.classList.add('hidden');
    mapModal.classList.add('hidden');
    worldMap.close();
    tabletModal.classList.add('hidden');
    settingsModal.classList.add('hidden');
    newGameConfirmModal.classList.add('hidden');
    settingsOpenedFromPause = false;
    pauseModal.classList.add('hidden');
    tutorialModal.classList.add('hidden');
    tutorialVideo.stop();
    activeTutorialId = null;
    endingModal.classList.add('hidden');
    trialFailModal.classList.add('hidden');
    indEndingModal.classList.add('hidden');
    document.querySelectorAll('.ui-focus').forEach((n) => n.classList.remove('ui-focus'));
    document.body.classList.remove('ui-modal-open', 'ui-nav-kbd');
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) {
      try {
        active.blur();
      } catch {
        // ignore
      }
    }
  };

  const showStoryWhisper = (speaker: string, line: string) => {
    if (document.body.classList.contains('is-mobile-hud')) return;
    whisperSpeaker.textContent = speaker;
    whisperLine.textContent = line;
    storyWhisper.classList.remove('hidden');
    requestAnimationFrame(() => storyWhisper.classList.add('show'));
    if (whisperTimer) window.clearTimeout(whisperTimer);
    whisperTimer = window.setTimeout(() => {
      storyWhisper.classList.remove('show');
      window.setTimeout(() => storyWhisper.classList.add('hidden'), 620);
    }, 4800);
  };

  const showToast = (text: string, sub?: string, color = '#e6fbff', durationMs = 2400) => {
    toastMain.textContent = text;
    toastMain.style.color = color;
    toastSub.textContent = sub ?? '';
    toastSub.classList.toggle('hidden', !sub);
    transientToast.classList.remove('hidden');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      transientToast.classList.add('hidden');
    }, durationMs);
  };

  const showZoneBanner = (act: number, roomName: string) => {
    zoneAct.textContent = `제${act}막`;
    zoneTitle.textContent = roomName;
    zoneBanner.classList.remove('hidden');
    requestAnimationFrame(() => zoneBanner.classList.add('show'));
    if (zoneTimer) window.clearTimeout(zoneTimer);
    zoneTimer = window.setTimeout(() => {
      zoneBanner.classList.remove('show');
      window.setTimeout(() => zoneBanner.classList.add('hidden'), 450);
    }, 2400);
  };

  /** Minimalist Controller-Aware Hints (Zero permanent bottom webpage bar; fades cleanly after 8s!) */
  const formatControlSummary = (dev: ControllerFamily): string => {
    if (dev === 'xbox') return 'LS 이동 · A 점프(2단) · B/RT 대시 · X 공격/패링 · ↓+X 포고 · RB 배시 · View 지도 · Menu 일시정지';
    if (dev === 'playstation') return 'LS 이동 · ✕ 점프(2단) · ○/R2 대시 · □ 공격/패링 · ↓+□ 포고 · R1 배시 · Share 지도 · Options 일시정지';
    if (dev === 'nintendo') return 'LS 이동 · B 점프(2단) · A/ZR 대시 · Y 공격/패링 · ↓+Y 포고 · R 배시 · − 지도 · + 일시정지';
    return 'A/D 이동 · Space 점프(2단) · Shift 대시 · J 공격/황금탄 패링 · ↓+J 포고 · F 배시 · M 지도 · Esc 메뉴';
  };

  const flashBriefControlsWhisper = (dev: ControllerFamily) => {
    if (dev === 'touch' || game.save.settings.touchControls === 'on') {
      hudBriefHint.classList.add('hidden');
      return;
    }
    hudBriefHint.textContent = formatControlSummary(dev);
    hudBriefHint.classList.remove('hidden');
    hudBriefHint.style.opacity = '1';
    if (briefHintTimer) window.clearTimeout(briefHintTimer);
    briefHintTimer = window.setTimeout(() => {
      hudBriefHint.style.opacity = '0';
      window.setTimeout(() => hudBriefHint.classList.add('hidden'), 650);
    }, 7500);
  };

  const renderDevicePrompts = (dev: ControllerFamily, _isTrialRunning: boolean) => {
    const mapKey = dev === 'xbox' ? 'View' : dev === 'playstation' ? 'Share' : dev === 'nintendo' ? '−' : 'M';
    const menuKey = dev === 'xbox' ? 'Menu' : dev === 'playstation' ? 'Opt' : dev === 'nintendo' ? '+' : 'Esc';
    // Preserve bespoke SVG icon glyphs inside desktop minimap buttons — update accessible tooltips only!
    btnHudMap.title = `전체 지도 (${mapKey})`;
    btnHudMap.setAttribute('aria-label', `전체 지도 (${mapKey})`);
    btnHudPause.title = `일시정지 메뉴 (${menuKey})`;
    btnHudPause.setAttribute('aria-label', `일시정지 메뉴 (${menuKey})`);
    pauseControlsSummary.textContent = formatControlSummary(dev);
  };

  const jepaLatentCtx = jepaLatentCanvas.getContext('2d');
  const renderLatentWave = (bins: number[], isAuto: boolean) => {
    if (!jepaLatentCtx) return;
    const W = jepaLatentCanvas.width;
    const H = jepaLatentCanvas.height;
    jepaLatentCtx.clearRect(0, 0, W, H);
    const mid = H * 0.5;
    jepaLatentCtx.fillStyle = 'rgba(156, 240, 230, 0.14)';
    jepaLatentCtx.fillRect(0, mid, W, 1);
    const barW = Math.floor(W / 16) - 1;
    for (let i = 0; i < 16; i++) {
      const v = Math.max(-1.8, Math.min(1.8, bins[i] ?? 0));
      const h = Math.max(1.5, (Math.abs(v) / 1.8) * (mid - 1));
      const x = i * (barW + 1);
      jepaLatentCtx.fillStyle = isAuto
        ? v >= 0 ? '#ffe885' : '#80ffdb'
        : v >= 0 ? '#80ffdb' : '#74b8ff';
      jepaLatentCtx.fillRect(x, v >= 0 ? mid - h : mid, barW, h);
    }
  };

  /** Always-On Top-Right Live Mini-Map Canvas Renderer (terrain, water, hazards, shrine, exits, enemies, boss & live hero!) */
  const minimapCtx = hudMinimapCanvas.getContext('2d');
  const renderLiveMinimap = () => {
    if (!minimapCtx || !game.inGame || game.room.isGym) return;
    const ms = game.getMinimapState();
    const W = hudMinimapCanvas.width;
    const H = hudMinimapCanvas.height;
    const r = ms.room;
    const pad = 6;
    const sx = (W - pad * 2) / Math.max(1, r.width);
    const sy = (H - pad * 2) / Math.max(1, r.height);
    const toX = (wx: number) => pad + wx * sx;
    const toY = (wy: number) => pad + wy * sy;

    minimapCtx.clearRect(0, 0, W, H);
    minimapCtx.fillStyle = 'rgba(4, 14, 24, 0.92)';
    minimapCtx.fillRect(0, 0, W, H);

    // Water band
    if (ms.activeWaterY !== null) {
      const wy = toY(ms.activeWaterY);
      minimapCtx.fillStyle = 'rgba(46, 178, 210, 0.24)';
      minimapCtx.fillRect(pad, wy, W - pad * 2, H - pad - wy);
    }

    // Platforms & Hazards
    for (const p of ms.activePlatforms) {
      if (p.openWhenFlag && ms.worldFlags.has(p.openWhenFlag)) continue;
      if (p.appearWhenFlag && !ms.worldFlags.has(p.appearWhenFlag)) continue;
      if (p.kind === 'fake_mirage') continue;
      const x = toX(p.x);
      const y = toY(p.y);
      const w = Math.max(2, p.w * sx);
      const h = Math.max(2, p.h * sy);
      if (p.kind === 'hazard_bramble') {
        minimapCtx.fillStyle = 'rgba(255, 92, 126, 0.85)';
      } else if (p.kind === 'moving') {
        minimapCtx.fillStyle = 'rgba(255, 224, 130, 0.78)';
      } else if (p.kind === 'oneway' || p.kind === 'sleeping_root') {
        minimapCtx.fillStyle = 'rgba(130, 232, 224, 0.62)';
      } else {
        minimapCtx.fillStyle = 'rgba(72, 126, 148, 0.68)';
      }
      minimapCtx.fillRect(x, y, w, Math.min(h, p.kind === 'oneway' ? 3 : h));
    }

    // Portals (Exits)
    for (const pt of r.portals) {
      const locked =
        (pt.requiresFlag && !ms.worldFlags.has(pt.requiresFlag)) ||
        (pt.requiresFlags && !pt.requiresFlags.every((f) => ms.worldFlags.has(f)));
      minimapCtx.fillStyle = locked ? 'rgba(255, 118, 128, 0.72)' : 'rgba(128, 255, 219, 0.92)';
      minimapCtx.fillRect(toX(pt.x) - 2, toY(pt.y) - 2, Math.max(4, pt.w * sx), Math.max(4, pt.h * sy));
    }

    // Shrine Lotus Beacon
    if (r.shrine) {
      minimapCtx.fillStyle = '#9cf8ee';
      minimapCtx.beginPath();
      minimapCtx.arc(toX(r.shrine.x), toY(r.shrine.y - 10), 3.6, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Enemies
    for (const e of ms.enemies) {
      if (e.dead) continue;
      minimapCtx.fillStyle = '#ff7b8a';
      minimapCtx.beginPath();
      minimapCtx.arc(toX(e.x), toY(e.y), 2.4, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Boss / THE UNKNOWN
    const activeB =
      ms.boss && !ms.boss.dead
        ? { x: ms.boss.x, y: ms.boss.y }
        : ms.unknownBoss && !ms.unknownBoss.dead
          ? { x: ms.unknownBoss.x, y: ms.unknownBoss.y }
          : null;
    if (activeB) {
      minimapCtx.fillStyle = '#ffe875';
      minimapCtx.beginPath();
      minimapCtx.arc(toX(activeB.x), toY(activeB.y), 4.2, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Live Player Dot + subtle ring
    const px = toX(ms.playerX);
    const py = toY(ms.playerY - 16);
    minimapCtx.strokeStyle = 'rgba(156, 248, 255, 0.7)';
    minimapCtx.lineWidth = 1.3;
    minimapCtx.beginPath();
    minimapCtx.arc(px, py, 5.2, 0, Math.PI * 2);
    minimapCtx.stroke();
    minimapCtx.fillStyle = '#ffffff';
    minimapCtx.beginPath();
    minimapCtx.arc(px, py, 2.8, 0, Math.PI * 2);
    minimapCtx.fill();

    minimapRoomLabel.textContent = r.name;
  };

  /** Global Cloudflare D1 Leaderboard & Shared .brain Battle Modal Renderer */
  const renderLeaderboardEntries = (runs: LeaderboardRunEntry[], online: boolean, dailySeed: number) => {
    const daily = getDailyBoardInfo();
    lbList.textContent = '';
    if (runs.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'lb-empty';
      emptyEl.textContent = '첫 기록의 주인공이 되어 보세요.';
      lbList.appendChild(emptyEl);
    } else {
      runs.forEach((r, idx) => {
        const rank = idx + 1;
        const row = document.createElement('div');
        row.className = rank <= 3 ? 'lb-row is-top' : 'lb-row';

        const rankEl = document.createElement('span');
        rankEl.className = 'lb-rank';
        rankEl.textContent = `#${rank}`;

        const nickEl = document.createElement('span');
        nickEl.className = 'lb-nick';
        nickEl.textContent = r.nickname;

        const metaEl = document.createElement('span');
        metaEl.className = 'lb-meta';
        metaEl.textContent = `${r.sectors}구역 돌파 · ${r.distance_m}m · 보스 ${r.bosses}`;

        const scoreEl = document.createElement('span');
        scoreEl.className = 'lb-score';
        scoreEl.textContent = `${r.score.toLocaleString()}점`;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lb-battle-btn';

        if (r.has_brain) {
          btn.textContent = '관전하기';
          btn.dataset.battleRun = r.id;
          btn.dataset.battleSeed = String(r.seed);
          btn.dataset.battleNick = r.nickname;
          btn.onclick = async () => {
            const runId = btn.dataset.battleRun!;
            void mobileView.enter();
            const seed = Number(btn.dataset.battleSeed) || dailySeed;
            const nick = btn.dataset.battleNick || '랭커';
            btn.disabled = true;
            btn.textContent = '불러오는 중...';
            const dl = await downloadSharedBrain(runId);
            if (!dl.ok || !dl.bytes) {
              btn.disabled = false;
              btn.textContent = '실패';
              showToast('두뇌 다운로드 실패', dl.error, '#ff7a90', 2400);
              return;
            }
            // Ephemeral Spectator Mode: NEVER overwrites the player's own IndexedDB trained brain!
            const imp = await game.ai.loadSpectatorBrainBytes(dl.bytes);
            if (!imp.ok) {
              btn.disabled = false;
              btn.textContent = '오류';
              showToast('두뇌 검증 실패', imp.error, '#ff7a90', 2400);
              return;
            }
            closeAllModals();
            titleOverlay.classList.add('hidden');
            showToast(`${nick}의 고양이 관전`, '내 고양이가 배운 내용은 그대로 유지돼요.', '#80ffdb', 2600);
            game.startGraduationTrial(seed, 'standard', false, {
              endless: true,
              boardKey: activeLbBoard === 'daily' ? daily.boardKey : 'endless',
            });
          };
        } else {
          btn.textContent = '같은 길 도전';
          btn.dataset.raceSeed = String(r.seed);
          btn.onclick = () => {
            const seed = Number(btn.dataset.raceSeed) || dailySeed;
            void mobileView.enter();
            closeAllModals();
            titleOverlay.classList.add('hidden');
            game.startGraduationTrial(seed, 'standard', false, {
              endless: true,
              boardKey: activeLbBoard === 'daily' ? daily.boardKey : 'endless',
            });
          };
        }

        row.append(rankEl, nickEl, metaEl, scoreEl, btn);
        lbList.appendChild(row);
      });
    }

    lbFooterStatus.textContent = online
      ? (runs.some(r => r.has_brain) ? '훈련을 공유한 고양이만 관전할 수 있어요.' : '')
      : '지금은 이 기기에 저장된 기록만 보여요.';
  };

  let boardRequest = 0;
  const openLeaderboardModal = async (board: 'endless' | 'daily' = activeLbBoard) => {
    const request = ++boardRequest;
    activeLbBoard = board;
    const today = board === 'daily';
    btnLbPlayDaily.classList.toggle('hidden', !today);
    document.getElementById('btn-lb-play-endless')!.classList.toggle('hidden', today);
    lbHeaderSub.textContent = today
      ? '모두 같은 길을 달려요. 한국 시간 자정에 길이 바뀌어요.'
      : '구역 돌파와 보스 격파, 이동 거리로 점수를 겨뤄요.';
    lbFooterStatus.textContent = '';
    document.querySelectorAll<HTMLButtonElement>('[data-lb-board]').forEach((b) => {
      b.classList.toggle('active', b.dataset.lbBoard === activeLbBoard);
      b.setAttribute('aria-selected', String(b.dataset.lbBoard === activeLbBoard));
    });
    lbList.innerHTML = `<div class="lb-empty">랭킹 불러오는 중...</div>`;
    leaderboardModal.classList.remove('hidden');
    uiNav.syncFocus();
    const res = await fetchLeaderboard(activeLbBoard, 30);
    if (request !== boardRequest || leaderboardModal.classList.contains('hidden')) return;
    renderLeaderboardEntries(res.runs, res.online, res.dailySeed);
    uiNav.syncFocus();
  };

  /** Unified Pause Overlay (Works cleanly during Main Exploration AND Endless Autonomous Trial!) */
  const routeButton = document.getElementById('btn-pause-follow')!;
  const openPauseOverlay = () => {
    const goal = game.suggestedDestination();
    routeButton.classList.toggle('hidden', !goal);
    if (goal) {
      const side = Math.abs(goal.dx) < 42 ? '' : goal.dx < 0 ? '왼쪽' : '오른쪽';
      const level = goal.dy < -38 ? ' 위' : goal.dy > 38 ? ' 아래' : '';
      const direction = (side + level).trim() || '이 길';
      const destination = goal.local ? `${direction} · ${goal.support}번 도착` : `${direction} · 비슷한 길`;
      routeButton.querySelector('small')!.textContent = destination;
    }
    const inTrial = game.trialMode !== 'none';
    document.getElementById('btn-pause-pace')!.classList.toggle('hidden', inTrial || game.ai.isSpectatingSharedBrain);
    lettering(pauseHeading, '일시정지', inTrial ? ` · ${game.trialSector}구역` : '');
    btnPauseTrialRestart.classList.toggle('hidden', !inTrial);
    btnPauseTrialBack.classList.toggle('hidden', !inTrial);
    btnPauseIndependence.classList.toggle('hidden', inTrial);
    btnPauseDream.querySelector('small')!.textContent = '잠든 동안 내 점프와 대시를 다시 연습해요.';
    btnPauseDream.classList.toggle('hidden', inTrial);
    btnPauseMap.classList.toggle('hidden', inTrial || Boolean(game.room.isGym));
    btnPauseRecover.classList.toggle('hidden', inTrial || Boolean(game.room.isGym));
    pauseControlsSummary.classList.toggle('hidden', !inTrial && game.input.isTouchUser);
    pauseControlsSummary.textContent = inTrial
      ? '제자리에서 15초간 진행이 없으면 이번 도전이 끝나요.'
      : formatControlSummary(game.input.activeDevice);
    pauseModal.classList.remove('hidden');
    uiNav.syncFocus();
  };

  const renderHud = (h: HudSnapshotV2) => {
    hud.classList.toggle('hidden', !h.inGame);
    pondReturn.classList.toggle('hidden', !h.inGame || h.paused || h.roomId !== 'm1_sunken');
    const isMobileHud =
      h.activeDevice === 'touch' ||
      game.input.isTouchUser ||
      window.innerWidth <= 960 ||
      window.innerHeight <= 540;
    document.body.classList.toggle('is-mobile-hud', isMobileHud);
    if (!h.inGame) return;

    hudHpFill.style.width = `${Math.max(0, Math.min(100, (h.hp / Math.max(1, h.maxHp)) * 100))}%`;
    hudFocusFill.style.width = `${Math.max(0, Math.min(100, (h.focus / Math.max(1, h.maxFocus)) * 100))}%`;
    hudBytes.textContent = h.bytesText;
    hudRoom.textContent = h.roomName;

    // Frameless 1-line Live JEPA Neural Pulse (Zero web dashboard box!)
    if (h.ai.ready && !h.isGym) {
      const isAuto = h.ai.trialMode === 'running' || h.ai.partialAutonomy;
      hudJepaPulse.classList.remove('hidden');
      const routes = game.ai.goals.learnedRoutes;
      jepaPulsePct.textContent = isAuto ? '혼자 달리는 중' : routes ? `익힌 길 ${routes}곳` : '길을 배우는 중';
      jepaPulsePct.classList.toggle('is-ready', routes > 0 || isAuto);
      if (hudJepaRing) {
        const ringCirc = 110;
        const pctClamped = Math.max(0, Math.min(100, h.ai.readinessPct));
        hudJepaRing.style.strokeDashoffset = String(ringCirc * (1 - pctClamped / 100));
        hudJepaRing.classList.toggle('is-ready', h.ai.readinessTier === 'ready' || isAuto);
      }
      const msTxt =
        h.ai.lastPlanMs > 0.01
          ? `${h.ai.lastPlanMs.toFixed(1)}ms`
          : h.ai.lastEncodeMs > 0.01
            ? `${h.ai.lastEncodeMs.toFixed(1)}ms`
            : '로컬';
      jepaPulseSpec.textContent = isAuto ? `판단 ${msTxt}` : `도착 예측 ${game.ai.goals.verified}/${game.ai.goals.tested}`;
      renderLatentWave(h.ai.latentPreview16, isAuto);

      if (isAuto) {
        hudAiPill.textContent = h.ai.trialMode === 'running' ? `구역 ${h.ai.trialSector} 자율`
          : game.ai.goals.active ? '익힌 길 따라가기' : '부분 자율';
        hudAiPill.classList.add('is-auto');
        hudAiPill.classList.remove('hidden');
      } else {
        hudAiPill.classList.add('hidden');
      }
    } else {
      hudJepaPulse.classList.add('hidden');
      hudAiPill.classList.add('hidden');
    }

    // Minimal translucent Top-Right Live Mini-Map
    const showMinimap = !h.isGym && game.save.settings.showMinimap !== false;
    hudMinimapWrap.classList.toggle('hidden', !showMinimap);
    if (showMinimap) {
      renderLiveMinimap();
    }

    // Auto-sync controller button labels (Keyboard / Xbox / PS / Nintendo)
    if (lastRenderedDevice !== h.activeDevice) {
      lastRenderedDevice = h.activeDevice;
      renderDevicePrompts(h.activeDevice, h.ai.trialMode === 'running');
      if (h.ai.trialMode === 'none') {
        flashBriefControlsWhisper(h.activeDevice);
      }
    }

    // Independence Handover & Endless Trial Scoreboard Ribbon
    if (h.ai.trialMode === 'handover') {
      storyWhisper.classList.remove('show');
      storyWhisper.classList.add('hidden');
      transientToast.classList.add('hidden');
      const course = trialHandoverOverlay.querySelector('.trial-handover-sub')!;
      const courseName = h.ai.trialBoardKey.startsWith('daily:') ? '오늘의 도전' : '무한 도전';
      if (course.textContent !== courseName || !course.firstElementChild) lettering(course, courseName);
      trialHandoverLine.textContent = h.ai.trialHandoverLine ?? '이제 무엇을 해야 하는지 알려주지 않아도 됩니다.';
      trialHandoverOverlay.classList.remove('hidden');
    } else {
      trialHandoverOverlay.classList.add('hidden');
    }

    const idle = h.ai.idleSecondsLeft;
    trialLiveBar.classList.toggle('idle-warning', idle !== null);
    if (h.ai.trialMode === 'running' || h.ai.trialMode === 'drill') {
      trialLiveBar.classList.remove('hidden');
      if (h.ai.trialMode === 'drill') {
        trialLiveBadge.textContent = `집중 훈련 (${h.ai.drillRemainingSec}초)`;
        trialLiveMeta.textContent = `경험 ${h.ai.playerTransitions} · 오차 ${h.ai.latentPredMse}`;
      } else {
        const msTxt = h.ai.lastPlanMs > 0.01 ? `${h.ai.lastPlanMs.toFixed(1)}ms` : '로컬';
        const boardTag = h.ai.trialBoardKey.startsWith('daily:') ? '오늘의 도전' : '무한 도전';
        trialLiveBadge.textContent = `${boardTag} · 0.11M (${msTxt})`;
        trialLiveMeta.textContent = idle !== null
          ? `진행 정체 · ${idle}초 후 종료`
          : isMobileHud
          ? `구역 ${h.ai.trialSector} · ${h.ai.trialDistanceM}m · ${msTxt}`
          : `구역 ${h.ai.trialSector} · ${h.ai.trialDistanceM}m · 보스 ${h.ai.trialBossesDefeated} · ${h.ai.trialScore.toLocaleString()}점`;
      }
    } else {
      trialLiveBar.classList.add('hidden');
    }

    if (h.heroName) {
      hudHeroName.textContent = h.heroName;
      hudHeroName.classList.remove('hidden');
    } else {
      hudHeroName.classList.add('hidden');
    }

    if (h.combo >= 3) {
      hudCombo.textContent = `${h.combo} 연격`;
      hudCombo.classList.remove('hidden');
    } else {
      hudCombo.classList.add('hidden');
    }

    hud.classList.toggle('boss-cinema', Boolean(h.bossCinema));
    if (h.bossCinema) {
      bossCinemaAct.textContent = `제${h.bossCinema.act}막 수문장`;
      bossCinemaName.textContent = h.bossCinema.name;
      bossCinemaSub.textContent = h.bossCinema.subtitle;
      bossCinemaBanner.classList.remove('hidden');
      bossCinemaBanner.classList.add('show');
    } else {
      bossCinemaBanner.classList.remove('show');
      bossCinemaBanner.classList.add('hidden');
    }

    hud.classList.toggle('has-boss', Boolean(h.boss));
    if (h.boss) {
      storyWhisper.classList.remove('show');
      storyWhisper.classList.add('hidden');
      zoneBanner.classList.remove('show');
      zoneBanner.classList.add('hidden');
      hudBoss.classList.remove('hidden');
      bossName.textContent = h.boss.phase > 1 ? `${h.boss.name} · ${h.boss.phase}단계` : h.boss.name;
      bossHpFill.style.width = `${Math.max(0, Math.min(100, (h.boss.hp / Math.max(1, h.boss.maxHp)) * 100))}%`;
      const poisePct = h.boss.broken ? 100 : Math.max(0, Math.min(100, (h.boss.poise / Math.max(1, h.boss.maxPoise)) * 100));
      bossPoiseFill.style.width = `${poisePct}%`;
      bossPoiseFill.classList.toggle('is-broken', h.boss.broken);

      if (h.boss.broken) {
        bossStatus.textContent = '균열 파괴! BREAK';
        bossStatus.classList.add('is-broken');
        bossStatus.classList.remove('hidden');
      } else if (h.boss.blockedLane) {
        const laneKo: Record<string, string> = {
          ground_close: '지상 근접 허물 차단',
          air_dive: '공중 낙하 허물 차단',
          ranged_far: '원거리 사선 허물 차단',
        };
        bossStatus.textContent = laneKo[h.boss.blockedLane] ?? '경로 차단';
        bossStatus.classList.remove('is-broken');
        bossStatus.classList.remove('hidden');
      } else {
        bossStatus.classList.remove('is-broken');
        bossStatus.classList.add('hidden');
      }

      if (h.boss.tacticalHint) {
        bossHint.textContent = h.boss.tacticalHint;
        bossHint.classList.remove('hidden');
      } else {
        bossHint.classList.add('hidden');
      }
    } else {
      hudBoss.classList.add('hidden');
    }

    const touchMode = game.save.settings.touchControls ?? 'auto';
    const isAutonomousSpectate = h.ai.trialMode === 'running' || h.ai.trialMode === 'handover';
    const showTouch =
      h.inGame &&
      !h.paused &&
      !isAutonomousSpectate &&
      (touchMode === 'on' || (touchMode === 'auto' && game.input.isTouchUser));

    const touchPrompt = showTouch && h.interactPrompt;
    if (touchPrompt) {
      const target = touchPrompt.replace(/^(확인|E|↑)\s*·\s*/u, '');
      if (touchTarget.textContent !== target) {
        touchTarget.textContent = target;
        tbtnInteract.setAttribute('aria-label', target + ' 확인');
      }
    }
    const cue = touchPrompt || h.paused ? null : h.interactPrompt ?? h.contextualHint;
    if (cue) {
      hudBottomCue.textContent = cue;
      hudBottomCue.classList.remove('hidden');
      hudBriefHint.classList.add('is-suppressed');
    } else {
      hudBottomCue.classList.add('hidden');
      hudBriefHint.classList.remove('is-suppressed');
    }

    touchControls.classList.toggle('hidden', !showTouch);
    tbtnInteract.classList.toggle('hidden', !h.interactPrompt);
    const fKind = h.fActionKind;
    tbtnBash.classList.toggle('hidden', !fKind || Boolean(h.interactPrompt));
    const bashLbl = tbtnBash.querySelector('.tbtn-lbl');
    if (bashLbl) bashLbl.textContent = fKind === 'echo' ? '되울림' : '배시';
    tbtnHeal.classList.toggle('hidden', !h.canHeal);
    const healKey = h.activeDevice === 'xbox' ? 'LB' : h.activeDevice === 'playstation' ? 'L1' : h.activeDevice === 'nintendo' ? 'L' : 'H';
    const bashKey = h.activeDevice === 'xbox' ? 'RB' : h.activeDevice === 'playstation' ? 'R1' : h.activeDevice === 'nintendo' ? 'R' : 'F';
    hudHealCue.textContent = `${healKey} · 집중 치유`;
    hudHealCue.classList.toggle('hidden', !h.canHeal || showTouch);
    hudBashCue.textContent = fKind === 'echo' ? `${bashKey} · 되울림 연결` : `${bashKey} · 배시 슬링샷`;
    hudBashCue.classList.toggle('hidden', !fKind || showTouch || Boolean(h.bossCinema));
    tbtnDash.classList.toggle('on-cooldown', !game.body.dashReady && game.body.dashCd > 0.02);
  };

  // Streamlined 2-Tab Water-Mirror Sanctuary (Zero charm shop, zero skilltree!)
  const renderShrineTab = (save: SaveStateV2) => {
    document.querySelectorAll('#shrine-modal [data-tab]').forEach((b) => {
      const active = b.getAttribute('data-tab') === activeShrineTab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });

    if (activeShrineTab === 'dream') {
      const m = game.ai.metrics;
      const fp = m.styleFingerprint;
      const planTime = game.ai.visual.lastPlanMs;
      const dreamHtml = lastDreamReport
        ? `<strong>꿈속 복습</strong><br/>${dreamMessage(lastDreamReport)}`
        : `<strong>익힌 길 ${game.ai.goals.learnedRoutes}곳 · 도착 예측 ${game.ai.goals.verified}/${game.ai.goals.tested}</strong><br/>${game.ai.goals.learnedRoutes ? '성장 비교에서 예전 고양이와 함께 달려 보세요.' : '같은 발판으로 두 번 건너면 고양이가 길을 기억해요.'}`;

      shrineBody.innerHTML = `
        <div class="dream-studio">
          <div class="dream-result-box" role="status">${dreamHtml}</div>
          <div class="dream-actions-row">
            <button type="button" id="btn-shrine-dream-sleep" class="btn-primary">꿈속 복습<small class="menu-note">잠든 동안 내 점프와 대시를 다시 연습해요.</small></button>
            <button type="button" id="btn-shrine-start-trial" class="btn-primary">무한 도전<small class="menu-note">고양이가 혼자 달리며 보스와 싸워요.</small></button>
            <button type="button" id="btn-shrine-daily-trial" class="btn-ghost">오늘의 도전<small class="menu-note">매일 바뀌는 공통 코스에서 점수를 겨뤄요.</small></button>
            <button type="button" id="btn-shrine-open-lb" class="btn-ghost">세계 순위<small class="menu-note">점수를 비교하고 같은 길에 도전해요.</small></button>
          </div>
          <details class="training-details">
            <summary tabindex="0">훈련 파일과 학습 기록</summary>
            <div class="dream-actions-row">
              <button type="button" id="btn-shrine-export-brain" class="btn-ghost">훈련 저장<small class="menu-note">배운 내용을 .brain 파일로 내려받아요.</small></button>
              <button type="button" id="btn-shrine-import-brain" class="btn-ghost">훈련 불러오기<small class="menu-note">파일을 열어 지금까지 배운 내용을 교체해요.</small></button>
            </div>
            <p>${game.ai.goals.tested > 0 ? `지난 시범에서 고양이가 도착지를 미리 맞힌 횟수는 ${game.ai.goals.tested}번 중 ${game.ai.goals.verified}번이에요. ` : ''}같은 곳에서 같은 발판으로 두 번 이상 건너 보세요. 길을 익히면 출발점의 일시정지 메뉴에서 고양이에게 맡길 수 있어요.</p>
            <p>고양이는 발판과의 거리, 속도 같은 단서를 모아 점프하면 어디에 착지할지 예상해요. 이 게임에서는 이런 단서를 압축해 다음 순간의 특징을 예측하는 데 JEPA를 써요.</p>
            <p>성장 비교는 적이 없는 같은 코스에서 옛 기록과 지금의 점프를 비교해요. 멀리 뛰어도 착지하지 못한 발판은 세지 않아요.</p>
            <div class="ai-metrics-grid">
              <div class="ai-stat-cell"><span>학습한 동작 / 학습 횟수</span><strong>${m.playerTransitions}개 · ${m.trainSteps}회</strong></div>
              <div class="ai-stat-cell"><span>점프 / 대시 / 공격 비율</span><strong>${(fp.jumpRate * 100).toFixed(0)}% · ${(fp.dashRate * 100).toFixed(0)}% · ${(fp.attackRate * 100).toFixed(0)}%</strong></div>
              <div class="ai-stat-cell"><span>예측 오차 / 순서를 섞은 경우</span><strong>${m.latentPredMse.toFixed(3)} / ${m.shuffleMse.toFixed(3)}</strong></div>
              <div class="ai-stat-cell"><span>매개변수 수 / 판단 시간</span><strong>${m.trainableParams.toLocaleString()}개 · ${planTime > 0 ? planTime.toFixed(1) + 'ms' : '측정 전'}</strong></div>
            </div>
          </details>
        </div>
      `;

      const records = shrineBody.querySelector<HTMLDetailsElement>('.training-details')!;
      records.ontoggle = () => {
        if (records.open) records.scrollIntoView({ block: 'nearest' });
      };
      dressLabels(shrineBody);
      const sleepBtn = document.getElementById('btn-shrine-dream-sleep') as HTMLButtonElement;
      sleepBtn.onclick = async () => {
        sleepBtn.disabled = true;
        sleepBtn.textContent = '꿈속에서 기억 복습 중...';
        game.audio.playDropletNote(1, 0.85);
        lastDreamReport = await game.ai.runDreamTraining(55);
        game.audio.playDropletNote(3, 0.9);
        renderShrineTab(save);
        uiNav.syncFocus(document.getElementById('btn-shrine-dream-sleep'));
        game.emitHud();
      };
      document.getElementById('btn-shrine-start-trial')!.onclick = () => {
        closeAllModals();
        game.startGraduationTrial(undefined, 'standard', false, { endless: true, boardKey: 'endless' });
      };
      document.getElementById('btn-shrine-daily-trial')!.onclick = () => {
        const daily = getDailyBoardInfo();
        closeAllModals();
        game.startGraduationTrial(daily.seed, 'standard', false, { endless: true, boardKey: daily.boardKey });
      };
      document.getElementById('btn-shrine-open-lb')!.onclick = () => {
        shrineModal.classList.add('hidden');
        void openLeaderboardModal('endless');
      };
      document.getElementById('btn-shrine-export-brain')!.onclick = async () => {
        const info = await game.ai.downloadBrainFile('SEED_CAT_0001');
        showToast(`${info.filename} 저장 완료`, `체크섬 ${info.checksumHex.slice(0, 8)} · ${(info.bytesLen / 1024).toFixed(0)} KB`, '#80ffdb', 2600);
      };
      document.getElementById('btn-shrine-import-brain')!.onclick = () => {
        brainImportContext = 'shrine';
        brainFileInput.value = '';
        brainFileInput.click();
      };
    } else {
      const shrines = WORLD_V2_ROOMS.filter((r) => r.shrine && save.discoveredShrines.includes(r.shrine.id));
      const notes = save.styleMemory.memoryNotes.slice(-4).reverse();
      shrineBody.innerHTML = `
        <div class="dream-studio">
          <p class="modal-sub">발견한 물거울을 선택하면 그곳으로 바로 이동해요. 아래에서 최근 기억도 볼 수 있어요.</p>
          ${shrines
            .map(
              (r) => `
              <div class="item-row">
                <div class="item-row-info">
                  <strong>${r.shrine!.name}</strong>
                  <span>제${r.act}막 · ${r.name}</span>
                </div>
                <button type="button" class="btn-primary" data-travel-room="${r.id}">이동</button>
              </div>`
            )
            .join('')}
          ${notes.length > 0 ? `<ul class="memory-note-list">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
        </div>
      `;
      shrineBody.querySelectorAll<HTMLButtonElement>('[data-travel-room]').forEach((btn) => {
        btn.onclick = () => {
          const r = getRoomV2(btn.dataset.travelRoom!);
          closeAllModals();
          game.setPaused(false);
          game.loadRoom(r.id, r.shrine!.x, r.shrine!.y - 10, true);
        };
      });
    }
  };

  // Ori-Style Illustrated Pan/Zoom World Map opener (zero rectangular boxes!)
  const openIllustratedWorldMap = (save: SaveStateV2) => {
    const visitedCount = WORLD_V2_ROOMS.filter((r) => !r.isGym && save.visitedRooms.includes(r.id)).length;
    mapSummary.textContent = `발견한 구역 ${visitedCount}/${WORLD_V2_ROOMS.filter((r) => !r.isGym).length} · 드래그로 탐색 · 휠/핀치로 확대`;
    mapModal.classList.remove('hidden');
    worldMap.openWith(save, game.body.x, game.body.y);
  };

  const game = new GameV2(app, {
    onHudUpdate: renderHud,
    onTransientToast: showToast,
    onStoryWhisper: showStoryWhisper,
    onZoneBanner: showZoneBanner,
    onOpenShrine: (name, save) => {
      lastDreamReport = null;
      lettering(shrineTitle, name);
      activeShrineTab = 'dream';
      renderShrineTab(save);
      shrineModal.classList.remove('hidden');
      uiNav.syncFocus();
    },
    onOpenMap: (save) => {
      uiNav.suppressGamepadButtons(8, 9);
      openIllustratedWorldMap(save);
    },
    onOpenTablet: (tabletId) => {
      const tab = TABLETS_V2.find((t) => t.id === tabletId);
      if (!tab) return;
      tabletTitle.textContent = tab.title;
      tabletLine.textContent = tab.line;
      tabletBody.textContent = tab.body;
      tabletModal.classList.remove('hidden');
      uiNav.syncFocus();
    },
    onShowTutorial: (id) => {
      openTutorialModal(id);
    },
    onPracticeAction: (kind) => {
      if (!activePracticeGoal) return;
      if (activePracticeGoal.kind === 'move_jump_attack') {
        if (kind === 'jump') practiceDidJump = true;
        else if (kind === 'attack') practiceDidAttack = true;
        else if (kind === 'move_jump_attack') {
          practiceDidJump = true;
          practiceDidAttack = true;
        } else {
          return;
        }
        if (!practiceDidJump || !practiceDidAttack) {
          const touch = game.input.isTouchUser;
          practiceText.textContent = practiceDidJump
            ? touch
              ? '점프 ✓ · 이제 공격 버튼을 눌러 보세요'
              : '점프 ✓ · 이제 공격(J / □ / X)을 써보세요'
            : touch
              ? '공격 ✓ · 이제 점프 버튼을 눌러 보세요'
              : '공격 ✓ · 이제 점프(Space / A)를 써보세요';
          return;
        }
      } else if (activePracticeGoal.kind !== kind) {
        return;
      }
      activePracticeGoal = null;
      practiceBadge.textContent = '실습 완료! ✓';
      practicePill.classList.add('done');
      game.audio.playDropletNote(2, 0.65);
      if (practiceHideTimer) window.clearTimeout(practiceHideTimer);
      practiceHideTimer = window.setTimeout(() => {
        practicePill.classList.add('hidden');
        practicePill.classList.remove('done');
      }, 1800);
    },
    onOpenPause: () => {
      uiNav.suppressGamepadButtons(8, 9);
      openPauseOverlay();
    },
    onFinalSequenceComplete: (lin, line, save) => {
      game.setPaused(true);
      endingTitle.textContent = lin ? `${HERO_PROFILE_V2[lin].name} · 최초의 연못 너머` : '빛의 고양이 · 최초의 연못 너머';
      endingLine.textContent = line;
      const mins = Math.max(1, Math.round(save.playtimeSec / 60));
      endingStats.textContent = `누적 학습량 ${formatIntegerBytesSI(save.learningBytes, save.settings.scaleUnit)} · 방문 공간 ${save.visitedRooms.length}곳 · 플레이 ${mins}분`;
      endingModal.classList.remove('hidden');
    },
    onReturnTitle: () => {
      mobileView.leave();
      closeAllModals();
      trialLiveBar.classList.add('hidden');
      trialHandoverOverlay.classList.add('hidden');
      game.inGame = false;
      game.paused = false;
      refreshTitleButtons();
      titleOverlay.classList.remove('hidden', 'fading');
      hud.classList.add('hidden');
      uiNav.syncFocus();
    },
    onTrialFailed: (diag, seed, _difficulty, summary) => {
      lastFailedDiag = diag;
      lastEndlessSummary = summary ?? game.buildEndlessSummary();
      lastTrialSeedForCompare = seed;
      const sum = lastEndlessSummary;
      const isDaily = sum.boardKey.startsWith('daily:');
      lbShareBrainCheck.checked = false;
      lettering(trialFailKicker, isDaily ? '오늘의 도전' : '무한 도전');
      lettering(document.getElementById('btn-trial-other-course')!, isDaily ? '무한 도전' : '오늘의 도전');
      const endings: Record<typeof diag.cause, string> = {
        pitfall: '발판을 놓쳤어요', hazard: '장애물에 닿았어요',
        boss_projectile: '보스의 탄환에 맞았어요', boss_lunge: '보스의 돌진에 맞았어요',
        enemy_contact: '적과 부딪혔어요', stalled: '15초간 진행이 없어 종료됐어요',
        timeout: '제한 시간이 끝났어요',
      };
      trialFailTitle.textContent = `${sum.sectorsCleared + 1}구역 · ${endings[diag.cause]}`;
      trialFailModal.querySelectorAll('details').forEach(detail => { detail.open = false; });
      trialFailSub.textContent = `코스 #${sum.baseSeed} · 0.11M (107,744) 파라미터 · 평균 ${sum.avgPlanMs.toFixed(1)}ms 판단 · 외부 서버 0회 · ${sum.totalElapsedSec}초 생존`;
      trialScoreStrip.innerHTML = `
        <div class="score-pill"><span>돌파 구역</span><strong>${sum.sectorsCleared}</strong></div>
        <div class="score-pill"><span>자율 거리</span><strong>${sum.distanceM}m</strong></div>
        <div class="score-pill"><span>보스 격파</span><strong>${sum.bossesDefeated}</strong></div>
        <div class="score-pill is-gold"><span>종합 점수</span><strong>${sum.score.toLocaleString()}</strong></div>
      `;
      trialFailDetail.textContent = diag.cause === 'stalled'
        ? `구역 ${sum.sectorsCleared + 1} · ${diag.causeDetail}`
        : `${diag.causeDetail} (약점: ${diag.weakestSkillLabel})`;
      lbNicknameInput.value = getSavedNickname();
      btnLbSubmit.disabled = false;
      btnLbSubmit.textContent = '랭킹 등록';
      lbSubmitMsg.classList.add('hidden');
      document.querySelector('#btn-trial-drill > span')!.firstChild!.textContent = `약점 훈련 · ${diag.weakestSkillLabel}`;
      trialFailModal.classList.remove('hidden');
      trialFailModal.querySelector('.trial-modal-panel')!.scrollTop = 0;
      uiNav.syncFocus(document.getElementById('btn-trial-retry-same'));
    },
    onTrialVictory: (info) => {
      lastTrialSeedForCompare = info.seed;
      const m = game.ai.metrics;
      const fp = m.styleFingerprint;
      const checksum = game.ai.getWeightChecksumHex();
      const kb = Math.round((m.totalStoredWeights * 4) / 1024);
      const planMs = game.ai.visual.lastPlanMs > 0.01 ? game.ai.visual.lastPlanMs : 2.1;
      indEndingSub.textContent = `미학습 시드 #${info.seed} · ${info.bossName} 격파 (${info.elapsedSec.toFixed(1)}초) · 조작 없는 완전 자율 돌파`;
      indEndingReveal.innerHTML = `
        <div class="jepa-reveal-stat">방금 자율 돌파한 지능: 단 ${m.trainableParams.toLocaleString()} 파라미터 (0.11M · ${kb} KB) · 평균 ${planMs.toFixed(1)}ms 판단 · 외부 서버 0회</div>
        <p class="jepa-reveal-note">수백억 파라미터 LLM처럼 글자나 픽셀을 한 칸씩 생성하지 않았습니다. 1M의 1/9도 안 되는 초경량 JEPA 세계 모델이 세상을 48차원 물리 잠재 공간으로 압축해, 매 순간 0.4초 앞 미래 10갈래를 ${planMs.toFixed(1)}ms 만에 시뮬레이션하며 당신에게 배운 움직임으로 스스로 길을 찾았습니다.</p>
      `;
      document.getElementById('btn-ind-download-brain')!.textContent = `내 신경망 소장하기 (SEED_0001.brain · ${kb} KB)`;
      indEndingGrid.innerHTML = `
        <div class="ai-stat-cell"><span>신경망 규모 (1M 미만 · 사진 1장 크기)</span><strong>${m.trainableParams.toLocaleString()} (0.11M) · ${kb} KB</strong></div>
        <div class="ai-stat-cell"><span>브라우저 단독 실시간 판단 속도</span><strong>${planMs.toFixed(1)}ms / 10갈래 예측 · 서버 0%</strong></div>
        <div class="ai-stat-cell"><span>48D 잠재 예측 오차 (vs 셔플)</span><strong>MSE ${m.latentPredMse.toFixed(3)} / ${m.shuffleMse.toFixed(3)}</strong></div>
        <div class="ai-stat-cell"><span>당신의 교육 기록 · 체크섬</span><strong>${m.playerTransitions} 전이 · 적응 ${m.onlineAdaptSteps}회 · #${checksum.slice(0, 6)}</strong></div>
      `;
      indEndingModal.classList.remove('hidden');
      uiNav.syncFocus();
    },
    onTrialDrillDone: () => {
      showToast('훈련과 복습을 마쳤어요.', '같은 길에 다시 도전해요.', '#80ffdb', 2600);
      game.startGraduationTrial(lastTrialSeedForCompare ?? undefined, game.trialDifficulty, false);
    },
  });

  // Universal Keyboard + Xbox/PlayStation/Nintendo Gamepad UI & Popup Navigator!
  const uiNav = new UniversalUiNavigator({
    onCancelTopOverlay: () => {
      if (!paceModal.classList.contains('hidden')) {
        document.getElementById('btn-close-pace')!.click();
        return true;
      }
      if (!newGameConfirmModal.classList.contains('hidden')) {
        newGameConfirmModal.classList.add('hidden');
        uiNav.syncFocus(btnContinue.classList.contains('hidden') ? btnNewGame : btnContinue);
        return true;
      }
      if (!tutorialModal.classList.contains('hidden')) {
        closeTutorialAndStartPractice();
        return true;
      }
      if (!settingsModal.classList.contains('hidden')) {
        settingsModal.classList.add('hidden');
        if (settingsOpenedFromPause && game.inGame) {
          settingsOpenedFromPause = false;
          pauseModal.classList.remove('hidden');
          uiNav.syncFocus(document.getElementById('btn-pause-settings'));
        } else if (game.inGame && pauseModal.classList.contains('hidden')) {
          game.setPaused(false);
        }
        return true;
      }
      if (!tabletModal.classList.contains('hidden')) {
        tabletModal.classList.add('hidden');
        game.setPaused(false);
        return true;
      }
      if (!leaderboardModal.classList.contains('hidden')) {
        leaderboardModal.classList.add('hidden');
        if (game.inGame && trialFailModal.classList.contains('hidden') && pauseModal.classList.contains('hidden')) {
          game.setPaused(false);
        } else {
          uiNav.syncFocus();
        }
        return true;
      }
      if (!shrineModal.classList.contains('hidden') || !mapModal.classList.contains('hidden') || !pauseModal.classList.contains('hidden')) {
        closeAllModals();
        game.setPaused(false);
        return true;
      }
      if (!introOverlay.classList.contains('hidden')) {
        cancelIntroToTitle();
        return true;
      }
      if (!titleOverlay.classList.contains('hidden') && titleHome.classList.contains('hidden')) {
        backToTitleHome();
        return true;
      }
      return false;
    },
    onMapPan: (dx, dy) => worldMap.panByScreenDelta(dx, dy),
    onMapSelectStep: (dx, dy) => worldMap.selectAdjacentVisitedRoom(dx, dy),
    onMapZoom: (factor) => worldMap.zoomBy(factor),
    onMapCenter: () => worldMap.centerOnCurrentRoom(true),
    onDeviceChange: (dev) => {
      game.input.activeDevice = dev;
      renderDevicePrompts(dev, game.trialMode === 'running');
      if (activeTutorialId && !tutorialModal.classList.contains('hidden')) {
        renderTutorialContent(activeTutorialId, dev);
      }
      if (game.inGame) game.emitHud();
    },
    onFocusMoveSfx: () => game.audio.playSfx('byte_pickup', 0.06, 0.28),
  });

  // 3-Beat Atmospheric Illustrated Intro (Space/Click advances 1 beat; Esc returns safely to Title without overwriting save!)
  let introTimers: number[] = [];
  let introActive = false;
  let introBeat: 0 | 1 | 2 = 0;
  const INTRO_LINES: [string, string, string] = [
    '어둠이 내려앉은 연못 위로, 아무 이름도 없는 1바이트의 빛이 떨어졌다.',
    '수면 아래 잠든 존재는 네가 내딛는 보폭과 싸우는 박자를 한 박자 늦게 따라 배운다.',
    '무기를 고르지 마라. 네가 뛰고 싸운 방식이 곧 네 모습이 된다.',
  ];

  const clearIntroTimers = () => {
    for (const id of introTimers) window.clearTimeout(id);
    introTimers = [];
  };

  const cancelIntroToTitle = () => {
    mobileView.leave();
    clearIntroTimers();
    introActive = false;
    introOverlay.classList.add('hidden');
    introOverlay.classList.remove('fading');
    refreshTitleButtons();
    titleOverlay.classList.remove('hidden', 'fading');
    uiNav.syncFocus(btnContinue.classList.contains('hidden') ? btnNewGame : btnContinue);
  };

  const finishIntroIntoLiveGame = () => {
    clearIntroTimers();
    introActive = false;
    introOverlay.classList.add('fading');
    window.setTimeout(() => {
      introOverlay.classList.add('hidden');
      introOverlay.classList.remove('fading');
    }, 420);
    game.startNewGame();
  };

  const showIntroBeat = (idx: 0 | 1 | 2) => {
    clearIntroTimers();
    introBeat = idx;
    introSlides.forEach((s, i) => s.classList.toggle('active', i === idx));
    introDots.forEach((d, i) => d.classList.toggle('active', i === idx));
    introLine.textContent = INTRO_LINES[idx];
    game.audio.playDropletNote(idx, idx === 0 ? 0.95 : 0.92);
    introTimers.push(
      window.setTimeout(function nextBeat() {
        if (!introActive) return;
        if (mobileView.blocked()) {
          introTimers.push(window.setTimeout(nextBeat, 180));
          return;
        }
        if (idx < 2) showIntroBeat((idx + 1) as 0 | 1 | 2);
        else finishIntroIntoLiveGame();
      }, 2800)
    );
  };

  const advanceIntroBeat = () => {
    if (!introActive) return;
    if (introBeat < 2) showIntroBeat((introBeat + 1) as 0 | 1 | 2);
    else finishIntroIntoLiveGame();
  };

  const playOpeningIntro = () => {
    void mobileView.enter();
    const skipParam = new URLSearchParams(window.location.search).get('skipIntro') === '1';
    titleOverlay.classList.add('fading');
    if (skipParam) {
      window.setTimeout(() => {
        if (game.inGame) titleOverlay.classList.add('hidden');
      }, 420);
      game.startNewGame();
      return;
    }

    game.audio.unlock();
    introActive = true;
    introOverlay.classList.remove('hidden', 'fading');
    showIntroBeat(0);
    introTimers.push(
      window.setTimeout(() => {
        if (introActive) titleOverlay.classList.add('hidden');
      }, 420)
    );
  };

  const hasExistingProgress = () =>
    game.hadExistingSave && (game.save.playtimeSec > 1 || game.save.learningBytes !== '1' || game.migratedFromV1);

  function setTitleView(view: 'home' | 'challenge' | 'recall', focus?: HTMLElement) {
    titleContent.dataset.view = view;
    titleHome.classList.toggle('hidden', view !== 'home');
    titleChallenges.classList.toggle('hidden', view !== 'challenge');
    recallDrawer.classList.toggle('hidden', view !== 'recall');
    if (focus) uiNav.syncFocus(focus);
  }
  function backToTitleHome() {
    setTitleView('home', titleContent.dataset.view === 'recall' ? btnActRecall : btnChallenges);
  }
  btnChallenges.onclick = () => setTitleView('challenge', btnTitleEndless);
  document.getElementById('btn-challenge-back')!.onclick = backToTitleHome;
  document.getElementById('btn-recall-back')!.onclick = backToTitleHome;
  const refreshTitleButtons = () => {
    setTitleView('home');
    titleImported.classList.add('hidden');
    const canContinue = hasExistingProgress();
    btnContinue.classList.toggle('hidden', !canContinue);
    btnContinue.classList.toggle('title-link-primary', canContinue);
    btnNewGame.classList.toggle('title-link-primary', !canContinue);
    lettering(btnNewGame.querySelector('.voyage-label')!, canContinue ? '새 여정' : '여정 시작');
    if (canContinue) {
      const r = getRoomV2(game.save.currentRoomId);
      titleContinueMeta.textContent = `${r.act}막 · ${r.name}`;
    }

    const allowRecall = game.save.clearedOnce || game.isDevMode;
    btnActRecall.classList.toggle('hidden', !allowRecall);
    btnDevGym.classList.toggle('hidden', !game.isDevMode);
    document.getElementById('dev-settings-block')!.classList.toggle('hidden', !game.isDevMode);

    if (allowRecall) {
      const currentAct = getRoomV2(game.save.currentRoomId).act;
      recallGrid.innerHTML = [1, 2, 3, 4, 5, 6, 7]
        .map((act) => {
          const start = WORLD_V2_ROOMS.find((room) => room.act === act && !room.isGym);
          return `<button type="button" data-recall-act="${act}" aria-current="${act === currentAct ? 'location' : 'false'}"><span>${act}막</span>${start?.name ?? ''}</button>`;
        }).join('');
      recallGrid.querySelectorAll<HTMLButtonElement>('[data-recall-act]').forEach((b) => {
        b.onclick = () => {
          titleOverlay.classList.add('hidden');
          void mobileView.enter();
          game.jumpToActRecall(Number(b.dataset.recallAct));
        };
      });
    }
    if (!titleOverlay.classList.contains('hidden')) {
      uiNav.syncFocus(canContinue ? btnContinue : btnNewGame);
    }
  };

  let appReady = false;
  btnNewGame.disabled = true;
  btnContinue.disabled = true;

  introOverlay.onclick = () => {
    if (introActive) advanceIntroBeat();
  };

  btnNewGame.onclick = () => {
    if (!appReady) return;
    if (hasExistingProgress()) {
      const r = getRoomV2(game.save.currentRoomId);
      const mins = Math.max(1, Math.round(game.save.playtimeSec / 60));
      newGameConfirmModal.querySelector('.confirm-note')!.textContent = game.keepImportedBrainOnNewGame
        ? '기존 여정은 백업하고 불러온 고양이와 출발해요.'
        : '기존 여정은 백업하고 고양이는 처음부터 다시 배워요.';
      newGameConfirmMeta.textContent = `${r.act}막 · ${r.name} · 약 ${mins}분`;
      newGameConfirmModal.classList.remove('hidden');
      uiNav.syncFocus(btnNewGameCancel);
      return;
    }
    playOpeningIntro();
  };
  btnNewGameCancel.onclick = () => {
    newGameConfirmModal.classList.add('hidden');
    uiNav.syncFocus(hasExistingProgress() ? btnContinue : btnNewGame);
  };
  btnNewGameConfirm.onclick = () => {
    newGameConfirmModal.classList.add('hidden');
    backupPrevSaveBeforeOverwrite(window.localStorage);
    playOpeningIntro();
  };
  btnContinue.onclick = () => {
    if (!appReady) return;
    void mobileView.enter();
    titleOverlay.classList.add('fading');
    window.setTimeout(() => titleOverlay.classList.add('hidden'), 420);
    game.continueGame();
  };

  pondReturn.onclick = () => game.returnFromNest();
  await game.init();
  appReady = true;
  btnNewGame.disabled = false;
  btnContinue.disabled = false;
  renderDevicePrompts(game.input.activeDevice, false);
  refreshTitleButtons();

  // Sync Settings Inputs
  const setBgm = document.getElementById('set-bgm') as HTMLInputElement;
  const setSfx = document.getElementById('set-sfx') as HTMLInputElement;
  const setVoice = document.getElementById('set-voice') as HTMLInputElement;
  const setDmg = document.getElementById('set-dmg') as HTMLInputElement;
  const setShake = document.getElementById('set-shake') as HTMLInputElement;
  const setFlash = document.getElementById('set-flash') as HTMLInputElement;
  const setContrast = document.getElementById('set-contrast') as HTMLInputElement;
  const setUpJump = document.getElementById('set-up-jump') as HTMLInputElement;
  const setQuality = document.getElementById('set-quality') as HTMLSelectElement;
  const setUnit = document.getElementById('set-unit') as HTMLSelectElement;
  const setTouch = document.getElementById('set-touch') as HTMLSelectElement;
  const setEchoMode = document.getElementById('set-echo-mode') as HTMLSelectElement;
  const setTuning = document.getElementById('set-tuning') as HTMLSelectElement;

  const volumeInputs = [setBgm, setSfx, setVoice];
  const paintVolume = () => volumeInputs.forEach(el => el.style.setProperty('--volume', el.value + '%'));
  volumeInputs.forEach(el => el.addEventListener('input', paintVolume));

  const syncSettingsDom = () => {
    const s = game.save.settings;
    setBgm.value = String(Math.round(s.bgmVolume * 100));
    setSfx.value = String(Math.round(s.sfxVolume * 100));
    setVoice.value = String(Math.round(s.voiceVolume * 100));
    paintVolume();
    setDmg.checked = s.showDamageNumbers;
    setShake.checked = s.screenShake;
    setFlash.checked = s.flashReduction;
    setContrast.checked = s.highContrast;
    setUpJump.checked = Boolean(s.upKeyJump);
    setQuality.value = s.qualityTier;
    setUnit.value = s.scaleUnit ?? 'byte';
    setTouch.value = s.touchControls ?? 'auto';
    document.body.classList.toggle('high-contrast', s.highContrast);
  };
  syncSettingsDom();

  setBgm.oninput = () => game.applySettings({ bgmVolume: Number(setBgm.value) / 100 });
  setSfx.oninput = () => game.applySettings({ sfxVolume: Number(setSfx.value) / 100 });
  setVoice.oninput = () => game.applySettings({ voiceVolume: Number(setVoice.value) / 100 });
  setDmg.onchange = () => game.applySettings({ showDamageNumbers: setDmg.checked });
  setShake.onchange = () => game.applySettings({ screenShake: setShake.checked });
  setFlash.onchange = () => game.applySettings({ flashReduction: setFlash.checked });
  setContrast.onchange = () => {
    game.applySettings({ highContrast: setContrast.checked });
    document.body.classList.toggle('high-contrast', setContrast.checked);
  };
  setUpJump.onchange = () => game.applySettings({ upKeyJump: setUpJump.checked });
  setQuality.onchange = () => game.applySettings({ qualityTier: setQuality.value as 'high' | 'medium' | 'low' });
  setUnit.onchange = () => {
    game.applySettings({ scaleUnit: setUnit.value as 'byte' | 'param' });
    game.emitHud();
  };
  setTouch.onchange = () => {
    game.applySettings({ touchControls: setTouch.value as 'auto' | 'on' | 'off' });
    game.emitHud();
  };
  setEchoMode.onchange = () => game.setEchoMode(setEchoMode.value as 'A' | 'B');
  setTuning.onchange = () => game.setTuningPreset(setTuning.value as 'v2' | 'era10');

  const playEndless = () => {
    void mobileView.enter();
    closeAllModals();
    titleOverlay.classList.add('hidden');
    game.startGraduationTrial(undefined, 'standard', false, { endless: true, boardKey: 'endless' });
  };
  btnTitleEndless.onclick = playEndless;
  document.getElementById('btn-lb-play-endless')!.onclick = playEndless;
  btnTitleLeaderboard.onclick = () => {
    void openLeaderboardModal('endless');
  };
  document.getElementById('btn-close-lb')!.onclick = () => {
    leaderboardModal.classList.add('hidden');
    if (game.inGame && trialFailModal.classList.contains('hidden') && pauseModal.classList.contains('hidden')) {
      game.setPaused(false);
    } else {
      uiNav.syncFocus();
    }
  };
  document.querySelectorAll<HTMLButtonElement>('[data-lb-board]').forEach((btn) => {
    btn.onclick = () => {
      const b = btn.dataset.lbBoard === 'daily' ? 'daily' : 'endless';
      void openLeaderboardModal(b);
    };
  });
  const playToday = () => {
    void mobileView.enter();
    const daily = getDailyBoardInfo();
    closeAllModals();
    titleOverlay.classList.add('hidden');
    game.startGraduationTrial(daily.seed, 'standard', false, { endless: true, boardKey: daily.boardKey });
  };
  btnLbPlayDaily.onclick = playToday;
  document.getElementById('btn-title-daily')!.onclick = playToday;
  btnLbSubmit.onclick = async () => {
    const sum = lastEndlessSummary ?? game.buildEndlessSummary();
    const nick = lbNicknameInput.value.trim() || '빛의고양이';
    btnLbSubmit.disabled = true;
    btnLbSubmit.textContent = '등록 중...';
    let rawBytes: Uint8Array | undefined;
    if (lbShareBrainCheck.checked && !game.ai.isSpectatingSharedBrain) {
      // Compact Int16-quantized v2 .brain (~220-255 KB gzipped -> reliably fits D1 upload budget!)
      rawBytes = game.ai.exportShareBrainBytes(nick);
    }
    const res = await submitLeaderboardRun({
      board: sum.boardKey,
      nickname: nick,
      sectors: sum.sectorsCleared,
      distanceM: sum.distanceM,
      bosses: sum.bossesDefeated,
      elapsedSec: sum.totalElapsedSec,
      seed: sum.baseSeed,
      trainSteps: sum.trainSteps,
      playerTransitions: sum.playerTransitions,
      avgPlanMs: sum.avgPlanMs,
      checksum: sum.checksum,
      brainRawBytes: rawBytes,
    });
    lbSubmitMsg.classList.remove('hidden');
    if (res.ok) {
      btnLbSubmit.textContent = `#${res.rank} 등록 완료 ✓`;
      const shareTag = res.brainSaved
        ? ' · .brain 공유 저장됨'
        : res.brainNote
          ? ` · ${res.brainNote}`
          : '';
      lbSubmitMsg.textContent = res.online
        ? `글로벌 #${res.rank}위 등록 완료 (${res.score.toLocaleString()}점${shareTag})`
        : `로컬 #${res.rank}위 저장됨 (라이브 배포에서 글로벌 연동)`;
    } else {
      btnLbSubmit.disabled = false;
      btnLbSubmit.textContent = '다시 등록';
      lbSubmitMsg.textContent = res.error ?? '등록 실패';
    }
  };

  btnTitleSettings.onclick = () => {
    settingsOpenedFromPause = false;
    syncSettingsDom();
    settingsModal.classList.remove('hidden');
    uiNav.syncFocus();
  };
  btnActRecall.onclick = () => setTitleView('recall', recallGrid.querySelector('button') ?? undefined);
  btnDevGym.onclick = () => {
    void mobileView.enter();
    titleOverlay.classList.add('hidden');
    game.startTestGym();
  };

  // Minimal Corner HUD & Modal Buttons
  hudMinimapWrap.onclick = (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    document.getElementById('btn-hud-map')!.click();
  };
  const blurBtn = (ev?: Event) => {
    const el = (ev?.currentTarget ?? document.activeElement) as HTMLElement | null;
    try {
      el?.blur();
    } catch {
      // ignore
    }
  };
  document.getElementById('btn-hud-map')!.onclick = (e) => {
    blurBtn(e);
    if (!game.inGame || game.room.isGym) return;
    if (game.trialMode !== 'none') {
      showToast('도전 진행 중', '전체 지도는 본편에서 열 수 있어요.', '#ffe88c', 1800);
      return;
    }
    game.setPaused(true);
    openIllustratedWorldMap(game.save);
  };
  document.getElementById('btn-map-zoom-in')!.onclick = () => worldMap.zoomBy(1.28);
  document.getElementById('btn-map-zoom-out')!.onclick = () => worldMap.zoomBy(0.78);
  document.getElementById('btn-map-center')!.onclick = () => worldMap.centerOnCurrentRoom(true);
  btnMapTravel.onclick = () => {
    if (!mapTravelTargetRoomId) return;
    const r = getRoomV2(mapTravelTargetRoomId);
    if (!r.shrine) return;
    closeAllModals();
    game.setPaused(false);
    game.loadRoom(r.id, r.shrine.x, r.shrine.y - 10, true);
  };
  const btnHudMute = document.getElementById('btn-hud-mute')!;
  btnHudMute.classList.toggle('is-muted', game.audio.isMuted());
  btnHudMute.onclick = (e) => {
    blurBtn(e);
    const next = !game.audio.isMuted();
    game.applySettings({ muted: next });
    btnHudMute.classList.toggle('is-muted', next);
  };
  document.getElementById('btn-hud-pause')!.onclick = (e) => {
    blurBtn(e);
    game.setPaused(true);
    openPauseOverlay();
  };
  document.getElementById('btn-mobile-map')!.onclick = (e) => {
    blurBtn(e);
    if (!game.inGame || game.room.isGym) return;
    if (game.trialMode !== 'none') {
      showToast('도전 진행 중', '전체 지도는 본편에서 열 수 있어요.', '#ffe88c', 1800);
      return;
    }
    game.setPaused(true);
    openIllustratedWorldMap(game.save);
  };
  document.getElementById('btn-mobile-pause')!.onclick = (e) => {
    blurBtn(e);
    game.setPaused(true);
    openPauseOverlay();
  };

  let paceSource: HTMLElement | null = null;
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.pace-open')) {
    btn.onclick = () => {
      paceSource = btn;
      btn.closest('.modal-backdrop')!.classList.add('hidden');
      paceModal.classList.remove('hidden');
      uiNav.syncFocus(document.getElementById('btn-close-pace'));
      void showPace(game.ai);
    };
  }
  document.getElementById('btn-close-pace')!.onclick = () => {
    stopPace();
    paceModal.classList.add('hidden');
    paceSource?.closest('.modal-backdrop')?.classList.remove('hidden');
    uiNav.syncFocus(paceSource);
  };
  document.getElementById('btn-close-shrine')!.onclick = () => {
    closeAllModals();
    game.setPaused(false);
  };
  document.getElementById('btn-close-map')!.onclick = () => {
    closeAllModals();
    game.setPaused(false);
  };
  document.getElementById('btn-close-tablet')!.onclick = () => {
    closeAllModals();
    game.setPaused(false);
  };
  document.getElementById('btn-close-settings')!.onclick = () => {
    settingsModal.classList.add('hidden');
    if (settingsOpenedFromPause && game.inGame) {
      settingsOpenedFromPause = false;
      openPauseOverlay();
    } else if (game.inGame && pauseModal.classList.contains('hidden')) {
      game.setPaused(false);
    }
  };
  btnCloseTutorial.onclick = () => {
    closeTutorialAndStartPractice();
  };
  btnPauseTrialRestart.onclick = () => {
    const base = game.trialBaseSeed || game.trialSeed || undefined;
    const boardKey = game.trialBoardKey;
    closeAllModals();
    game.startGraduationTrial(base, 'standard', false, { endless: true, boardKey });
  };
  btnPauseTrialBack.onclick = () => {
    closeAllModals();
    game.exitGraduationTrialToShrine();
  };
  btnPauseIndependence.onclick = () => {
    closeAllModals();
    game.startGraduationTrial(undefined, 'standard', false, { endless: true, boardKey: 'endless' });
  };
  btnPauseLeaderboard.onclick = () => {
    pauseModal.classList.add('hidden');
    void openLeaderboardModal('endless');
  };
  btnPauseDream.onclick = async () => {
    btnPauseDream.disabled = true;
    const label = btnPauseDream.querySelector('span')!.firstChild!;
    const busy = document.createTextNode('꿈속 복습 중…');
    label.replaceWith(busy);
    lastDreamReport = await game.ai.runDreamTraining(55);
    btnPauseDream.disabled = false;
    busy.replaceWith(label);
    btnPauseDream.querySelector('small')!.textContent = dreamMessage(lastDreamReport);
    game.audio.playDropletNote(3, 0.9);
    showToast(
      '꿈속 복습 결과',
      dreamMessage(lastDreamReport),
      '#80ffdb',
      2400
    );
    game.emitHud();
  };
  document.getElementById('btn-ending-independence')!.onclick = () => {
    closeAllModals();
    game.startGraduationTrial(undefined, 'standard', false, { endless: true, boardKey: 'endless' });
  };

  // Endless Autonomous Trial Live Ribbon & Guaranteed Main Menu Escape!
  trialHandoverOverlay.onclick = () => game.skipTrialHandover();
  document.getElementById('btn-trial-pause')!.onclick = () => {
    game.setPaused(true);
    openPauseOverlay();
  };
  document.getElementById('btn-trial-abort')!.onclick = () => {
    closeAllModals();
    game.exitGraduationTrialToShrine();
  };
  document.getElementById('btn-trial-mainmenu')!.onclick = () => {
    game.exitToMainMenu();
  };

  // Reveal the new fields below the fold on short landscape screens.
  trialFailModal.querySelectorAll('details').forEach(detail => {
    detail.addEventListener('toggle', () => {
      if (detail.open) detail.scrollIntoView({ block: 'nearest' });
    });
  });
  // Endless Run Result Overlay Buttons
  document.getElementById('btn-trial-drill')!.onclick = () => {
    closeAllModals();
    game.startFocusedRetrainingDrill(lastFailedDiag?.weakestSkill ?? 'jump_timing', game.trialBaseSeed || 70001);
  };
  document.getElementById('btn-trial-retry-same')!.onclick = () => {
    const base = game.trialBaseSeed || game.trialSeed || undefined;
    const boardKey = game.trialBoardKey;
    closeAllModals();
    game.startGraduationTrial(base, 'standard', false, { endless: true, boardKey });
  };
  document.getElementById('btn-trial-other-course')!.onclick = () => {
    if (game.trialBoardKey.startsWith('daily:')) {
      closeAllModals();
      game.startGraduationTrial(undefined, 'standard', false, { endless: true, boardKey: 'endless' });
      return;
    }
    const daily = getDailyBoardInfo();
    closeAllModals();
    game.startGraduationTrial(daily.seed, 'standard', false, { endless: true, boardKey: daily.boardKey });
  };
  document.getElementById('btn-trial-open-lb')!.onclick = () => {
    void openLeaderboardModal(game.trialBoardKey.startsWith('daily:') ? 'daily' : 'endless');
  };
  document.getElementById('btn-trial-exit')!.onclick = () => {
    closeAllModals();
    game.exitGraduationTrialToShrine();
  };
  document.getElementById('btn-trial-mainmenu-fail')!.onclick = () => {
    game.exitToMainMenu();
  };
  document.getElementById('btn-ind-mainmenu')!.onclick = () => {
    game.exitToMainMenu();
  };

  // Independence Ending & Sovereign .brain Ownership Buttons
  document.getElementById('btn-ind-download-brain')!.onclick = async () => {
    const info = await game.ai.downloadBrainFile('SEED_0001');
    showToast(`${info.filename} 소장 완료!`, `체크섬 ${info.checksumHex.slice(0, 8)} · ${(info.bytesLen / 1024).toFixed(0)} KB`, '#ffe885', 3200);
  };
  document.getElementById('btn-ind-compare-brain')!.onclick = () => {
    brainImportContext = 'compare';
    brainFileInput.value = '';
    brainFileInput.click();
  };
  document.getElementById('btn-ind-new-seed')!.onclick = () => {
    closeAllModals();
    game.startGraduationTrial(undefined, game.trialDifficulty, false);
  };
  document.getElementById('btn-ind-explore')!.onclick = () => {
    closeAllModals();
    game.exitGraduationTrialToShrine();
  };

  // Title & Universal Pure-Data .brain File Importer
  btnTitleLoadBrain.onclick = () => {
    brainImportContext = 'title';
    brainFileInput.value = '';
    brainFileInput.click();
  };
  brainFileInput.onchange = async () => {
    const file = brainFileInput.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const res = await game.ai.importBrainBytes(new Uint8Array(buf));
    if (!res.ok) {
      if (brainImportContext === 'title') {
        titleImported.textContent = '불러오지 못했어요. .brain 파일을 확인하세요.';
        titleImported.classList.remove('hidden');
      } else {
        showToast('훈련 불러오기 실패', res.error, '#ff7a90', 3400);
      }
      return;
    }
    showToast(
      `${res.meta?.seedLabel ?? file.name} 복원 완료`,
      `학습 ${res.meta?.metrics.trainSteps ?? 0} 스텝 · 체크섬 ${(res.meta?.checksumHex ?? '').slice(0, 8)}`,
      '#80ffdb',
      3200
    );
    if (brainImportContext === 'title') {
      game.keepImportedBrainOnNewGame = true;
      titleImported.textContent = `${res.meta?.seedLabel ?? file.name} · 훈련을 불러왔어요`;
      titleImported.classList.remove('hidden');
    } else if (brainImportContext === 'compare') {
      closeAllModals();
      game.startGraduationTrial(lastTrialSeedForCompare ?? undefined, game.trialDifficulty, false);
    } else if (!shrineModal.classList.contains('hidden')) {
      renderShrineTab(game.save);
    }
    game.emitHud();
  };

  // Global keyboard shortcuts for Partial Autonomy (T) and Handover instant launch (Space)
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (game.inGame && !game.paused && game.trialMode === 'handover' && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault();
      game.skipTrialHandover();
      return;
    }
    if (game.inGame && !game.paused && game.trialMode === 'none' && e.code === 'KeyT') {
      game.togglePartialAutonomy();
      return;
    }
  });
  routeButton.onclick = () => {
    if (!game.followSuggestedDestination()) { openPauseOverlay(); return; }
    closeAllModals();
    game.setPaused(false);
  };
  document.getElementById('btn-resume')!.onclick = () => {
    void mobileView.enter();
    closeAllModals();
    game.setPaused(false);
  };
  document.getElementById('btn-pause-recover')!.onclick = () => {
    closeAllModals();
    game.setPaused(false);
    game.recoverToSafeCheckpoint();
  };
  document.getElementById('btn-pause-map')!.onclick = () => {
    pauseModal.classList.add('hidden');
    openIllustratedWorldMap(game.save);
  };
  document.getElementById('btn-pause-settings')!.onclick = () => {
    settingsOpenedFromPause = true;
    pauseModal.classList.add('hidden');
    syncSettingsDom();
    settingsModal.classList.remove('hidden');
    uiNav.syncFocus();
  };
  document.getElementById('btn-pause-title')!.onclick = () => {
    game.exitToMainMenu();
  };
  document.getElementById('btn-ending-explore')!.onclick = () => {
    closeAllModals();
    game.setPaused(false);
    game.loadRoom('m1_pond', 220, 640, true);
  };
  document.getElementById('btn-ending-title')!.onclick = () => {
    game.exitToMainMenu();
  };

  // Shrine Tabs
  document.querySelectorAll<HTMLButtonElement>('#shrine-modal [data-tab]').forEach((btn) => {
    btn.onclick = () => {
      activeShrineTab = btn.dataset.tab ?? 'mirror';
      renderShrineTab(game.save);
    };
  });

  // Dynamic Follow-Center + Instant Swipe-Reversal Full-Speed Mobile Joystick
  // (Zero slow-walk tier! 10px push = 100% full speed, 14px counter-swipe = instant reversal!)
  let stickPointerId: number | null = null;
  let stickOriginX = 0;
  let stickOriginY = 0;
  let stickPeakX = 0;
  let stickDirX: -1 | 0 | 1 = 0;
  const STICK_MAX_R = 36;
  const STICK_DEAD_X = 10;
  const STICK_REV_SWIPE = 14;

  const resetStick = () => {
    stickPointerId = null;
    stickDirX = 0;
    stickBase.classList.remove('active', 'pogo-aim');
    stickBase.style.left = '';
    stickBase.style.bottom = '';
    stickBase.style.top = '';
    stickBase.style.marginTop = '';
    stickKnob.style.transform = 'translate3d(0px, 0px, 0)';
    game.input.setTouchStick(0, 0);
  };

  const updateStickFromClient = (cx: number, cy: number) => {
    const zoneRect = touchStickZone.getBoundingClientRect();
    const aimingFreeze = game.bash.active || game.echo.aiming;

    if (!aimingFreeze) {
      if (stickDirX === 1) {
        if (cx > stickPeakX) stickPeakX = cx;
        else if (stickPeakX - cx >= STICK_REV_SWIPE) {
          stickOriginX = Math.max(zoneRect.left + 44, Math.min(zoneRect.right - 44, cx + STICK_DEAD_X + 2));
          stickPeakX = cx;
          stickBase.style.left = `${stickOriginX - zoneRect.left}px`;
        }
      } else if (stickDirX === -1) {
        if (cx < stickPeakX) stickPeakX = cx;
        else if (cx - stickPeakX >= STICK_REV_SWIPE) {
          stickOriginX = Math.max(zoneRect.left + 44, Math.min(zoneRect.right - 44, cx - STICK_DEAD_X - 2));
          stickPeakX = cx;
          stickBase.style.left = `${stickOriginX - zoneRect.left}px`;
        }
      }
    }

    let dx = cx - stickOriginX;
    let dy = cy - stickOriginY;
    const dist = Math.hypot(dx, dy);

    if (!aimingFreeze && dist > STICK_MAX_R) {
      const pull = dist - STICK_MAX_R;
      const ux = dx / dist;
      const uy = dy / dist;
      stickOriginX = Math.max(zoneRect.left + 44, Math.min(zoneRect.right - 44, stickOriginX + ux * pull));
      stickOriginY = Math.max(zoneRect.top + 44, Math.min(zoneRect.bottom - 44, stickOriginY + uy * pull));
      stickBase.style.left = `${stickOriginX - zoneRect.left}px`;
      stickBase.style.top = `${stickOriginY - zoneRect.top}px`;
      dx = cx - stickOriginX;
      dy = cy - stickOriginY;
    }

    const d2 = Math.hypot(dx, dy);
    const clamped = Math.min(STICK_MAX_R, d2);
    const ang = Math.atan2(dy, dx);
    const kx = d2 > 0.5 ? Math.cos(ang) * clamped : 0;
    const ky = d2 > 0.5 ? Math.sin(ang) * clamped : 0;
    stickKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;

    const aimActive = d2 >= 9;
    const aimX = aimActive ? dx / d2 : 0;
    const aimY = aimActive ? dy / d2 : 0;

    const moveX: -1 | 0 | 1 = Math.abs(dx) >= STICK_DEAD_X ? (dx > 0 ? 1 : -1) : 0;
    if (moveX !== stickDirX) {
      stickDirX = moveX;
      stickPeakX = cx;
    }
    const intentionalVert = Math.abs(dy) >= 22 && Math.abs(dy) > Math.abs(dx) * 0.72;
    const moveY = intentionalVert ? (dy > 0 ? 1 : -1) : 0;
    game.input.setTouchStick(moveX, moveY, aimX, aimY, aimActive);
    stickBase.classList.toggle('pogo-aim', moveY > 0.5);
  };

  touchStickZone.addEventListener('pointerdown', (e) => {
    if (stickPointerId !== null) return;
    e.preventDefault();
    game.audio.unlock();
    stickPointerId = e.pointerId;
    try {
      touchStickZone.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events without active pointer
    }
    const zoneRect = touchStickZone.getBoundingClientRect();
    const localX = Math.max(54, Math.min(zoneRect.width - 54, e.clientX - zoneRect.left));
    const localY = Math.max(54, Math.min(zoneRect.height - 54, e.clientY - zoneRect.top));
    stickOriginX = zoneRect.left + localX;
    stickOriginY = zoneRect.top + localY;
    stickBase.style.left = `${localX}px`;
    stickBase.style.top = `${localY}px`;
    stickBase.style.bottom = 'auto';
    stickBase.style.marginTop = '-59px';
    stickBase.classList.add('active');
    updateStickFromClient(e.clientX, e.clientY);
  });

  touchStickZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickPointerId) return;
    e.preventDefault();
    updateStickFromClient(e.clientX, e.clientY);
  });

  const endStickIfMatches = (e: PointerEvent) => {
    if (e.pointerId !== stickPointerId) return;
    e.preventDefault();
    resetStick();
  };
  touchStickZone.addEventListener('pointerup', endStickIfMatches);
  touchStickZone.addEventListener('pointercancel', endStickIfMatches);

  // Thumb-Arc Multi-Touch Action Pads (Non-focusable div[role=button], independent pointerId capture!)
  const resetPads: (() => void)[] = [];
  document.querySelectorAll<HTMLElement>('[data-touch]').forEach((btn) => {
    const act = btn.dataset.touch!;
    const activeIds = new Set<number>();

    const syncBtn = () => {
      const down = activeIds.size > 0;
      btn.classList.toggle('pressed', down);
      game.input.setTouchButton(act, down);
    };
    resetPads.push(() => {
      activeIds.clear();
      syncBtn();
    });

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      game.audio.unlock();
      activeIds.add(e.pointerId);
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }
      syncBtn();
    });

    const releaseBtn = (e: PointerEvent) => {
      if (!activeIds.has(e.pointerId)) return;
      e.preventDefault();
      activeIds.delete(e.pointerId);
      syncBtn();
    };
    btn.addEventListener('pointerup', releaseBtn);
    btn.addEventListener('pointercancel', releaseBtn);
    btn.addEventListener('lostpointercapture', releaseBtn);
  });

  window.addEventListener('seed-orientation-change', () => {
    resetStick();
    resetPads.forEach((reset) => reset());
    game.setOrientationBlocked(mobileView.blocked());
  });
  game.setOrientationBlocked(mobileView.blocked());
  window.addEventListener('blur', () => resetStick());

  // If URL opens directly into ?mode=gym, hide title overlay cleanly
  if (new URLSearchParams(window.location.search).get('mode') === 'gym') {
    titleOverlay.classList.add('hidden');
  }

  // Expose read/QA harness on window for automated Playwright verification
  (window as unknown as { __ORI_V2__: unknown }).__ORI_V2__ = {
    version: '2.0.0-overhaul',
    game,
    getDiagnostics: () => game.getDiagnostics(),
    setRenderDebug: (f: Parameters<typeof game.setRenderDebug>[0]) => game.setRenderDebug(f),
    setEchoMode: (m: 'A' | 'B') => game.setEchoMode(m),
    setTuningPreset: (p: 'v2' | 'era10') => game.setTuningPreset(p),
    stepFixedForQa: (inp: Parameters<typeof game.stepFixedForQa>[0], steps: number) => game.stepFixedForQa(inp, steps),
    loadRoom: (id: string, x: number, y: number) => {
      titleOverlay.classList.add('hidden');
      game.inGame = true;
      game.paused = false;
      game.loadRoom(id, x, y, false);
    },
    openMap: () => {
      game.setPaused(true);
      openIllustratedWorldMap(game.save);
    },
    worldMap,
    openShrine: () => {
      game.setPaused(true);
      activeShrineTab = 'mirror';
      renderShrineTab(game.save);
      shrineModal.classList.remove('hidden');
    },
    closeModals: () => {
      closeAllModals();
      game.setPaused(false);
    },
    skipIntro: () => {
      if (introActive) finishIntroIntoLiveGame();
    },
    previewGrowthForm: (lineage: 'gp' | 'gem' | 'claude' | null, tier: 0 | 1 | 2 | 3 | 4 | 5 | 6) => {
      game.save.styleMemory.manifestedLineage = lineage;
      game.save.growthTier = tier;
      game.emitHud();
    },
    startGraduationTrial: (seed?: number, difficulty: TrialDifficulty = 'standard', skipHandover = true) => {
      titleOverlay.classList.add('hidden');
      closeAllModals();
      game.startGraduationTrial(seed, difficulty, skipHandover);
    },
    runDreamTraining: (steps = 30) => game.ai.runDreamTraining(steps),
    exportBrainBytes: (label = 'SEED_0001') => game.ai.exportBrainBytes(label),
    importBrainBytes: (bytes: Uint8Array) => game.ai.importBrainBytes(bytes),
    togglePartialAutonomy: (force?: boolean) => game.togglePartialAutonomy(force),
    openShrineTab: (tab: string) => {
      game.setPaused(true);
      activeShrineTab = tab;
      renderShrineTab(game.save);
      shrineModal.classList.remove('hidden');
    },
    openLeaderboard: (board: 'endless' | 'daily' = 'endless') => openLeaderboardModal(board),
    openPause: () => {
      game.setPaused(true);
      openPauseOverlay();
    },
    exitToMainMenu: () => game.exitToMainMenu(),
  };
}

void bootstrap();
