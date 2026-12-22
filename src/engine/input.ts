/**
 * v2 Common-Controls Input Manager ("무계열 출발 · 무기 전환 단축키 완전 폐기")
 *
 * Strictly NO 1/2/3/Q/Tab weapon switch keys, NO hidden lineage shortcut!
 * Single shared action grammar:
 *  - Move: A/D or Arrows or Stick
 *  - Jump / Glide: Space / W / Up
 *  - Short Dash: Shift / L / C
 *  - Common Light Pulse (J / Z / Left-Click):
 *      Tap = instant crisp small wave (zero release delay!)
 *      Hold & Release = directional charged long wave
 *      Air Down + J = downward slam rebound
 *      Dash + J = pass-through graze slash
 *      Retreat/Spacing + J = outward delayed pulse
 *  - Signature Echo ("되울림"): F / Right-Click (Tap instant, Hold aim without mouse!)
 *  - Post-Awakening Extension: K / X (unlocked after Act 2 water emergence)
 *  - Reasoning Overclock: R (Act 6)
 */

export type ControllerFamily = 'keyboard' | 'xbox' | 'playstation' | 'nintendo' | 'touch';

export function detectGamepadFamily(pad: Gamepad | null | undefined): 'xbox' | 'playstation' | 'nintendo' {
  const id = (pad?.id ?? '').toLowerCase();
  if (/nintendo|switch|pro controller|joy-con|057e/.test(id)) return 'nintendo';
  if (/dualsense|dualshock|playstation|sony|054c|wireless controller/.test(id)) return 'playstation';
  return 'xbox';
}

export interface InputStateV2 {
  moveX: number;
  moveY: number;
  /** Continuous 360° analog aim vector (separated from digital run moveX so mobile Bash aims cleanly!) */
  aimX: number;
  aimY: number;
  aimActive: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
  jumpReleased: boolean;
  dashPressed: boolean;
  pulseHeld: boolean;
  pulsePressed: boolean;
  pulseReleased: boolean;
  pulseChargeSec: number;
  echoHeld: boolean;
  echoPressed: boolean;
  echoReleased: boolean;
  specialPressed: boolean;
  healPressed: boolean;
  reasoningPressed: boolean;
  interactPressed: boolean;
  upgradePressed: boolean;
  mapPressed: boolean;
  pausePressed: boolean;
  anyGameplayInput: boolean;
  isTouchUser: boolean;
}

export class InputManagerV2 {
  private keys = new Set<string>();
  private prevKeys = new Set<string>();
  private edgePressed = new Set<string>();
  private edgeReleased = new Set<string>();

  private mouseLeft = false;
  private prevMouseLeft = false;
  private mouseLeftEdge = false;
  private mouseLeftRel = false;

  private mouseRight = false;
  private prevMouseRight = false;
  private mouseRightEdge = false;
  private mouseRightRel = false;

  public isTouchUser = false;
  public activeDevice: ControllerFamily = 'keyboard';
  public upKeyJump = false;
  public touchMoveX = 0;
  public touchMoveY = 0;
  public touchAimX = 0;
  public touchAimY = 0;
  public touchAimActive = false;
  private touchButtons = new Set<string>();
  private prevTouchButtons = new Set<string>();
  private touchEdgePressed = new Set<string>();
  private touchEdgeReleased = new Set<string>();

  private pulseChargeT = 0;
  private prevGamepadBtns: boolean[] = [];

  constructor() {
    this.isTouchUser =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.activeDevice = this.isTouchUser ? 'touch' : 'keyboard';
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.onBlur();
    });
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener(
      'touchstart',
      () => {
        this.isTouchUser = true;
        this.activeDevice = 'touch';
      },
      { passive: true }
    );
    window.addEventListener('gamepadconnected', (e) => {
      this.isTouchUser = false;
      this.activeDevice = detectGamepadFamily((e as GamepadEvent).gamepad);
    });
  }

  public setTouchStick(x: number, y: number, aimX?: number, aimY?: number, aimActive?: boolean): void {
    this.isTouchUser = true;
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
    if (aimX !== undefined && aimY !== undefined) {
      this.touchAimX = aimX;
      this.touchAimY = aimY;
      this.touchAimActive = Boolean(aimActive);
    } else {
      this.touchAimX = this.touchMoveX;
      this.touchAimY = this.touchMoveY;
      this.touchAimActive = Math.hypot(this.touchMoveX, this.touchMoveY) > 0.14;
    }
  }

  public setTouchButton(name: string, down: boolean): void {
    this.isTouchUser = true;
    if (down) {
      if (!this.touchButtons.has(name)) this.touchEdgePressed.add(name);
      this.touchButtons.add(name);
    } else {
      if (this.touchButtons.has(name)) this.touchEdgeReleased.add(name);
      this.touchButtons.delete(name);
    }
  }

  /** Clear held inputs cleanly when opening modals/menus so stuck keys never carry over */
  public flushForModal(): void {
    this.keys.clear();
    this.prevKeys.clear();
    this.edgePressed.clear();
    this.edgeReleased.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.mouseLeftEdge = false;
    this.mouseRightEdge = false;
    this.pulseChargeT = 0;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    this.isTouchUser = false;
    this.activeDevice = 'keyboard';
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    // Deliberately ignore Digit1 / Digit2 / Digit3 / KeyQ / Tab — zero weapon switching in v2!
    if (!this.keys.has(code)) {
      this.edgePressed.add(code);
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    this.edgeReleased.add(e.code);
  };

  public resetForRotation(): void {
    this.onBlur();
    this.touchEdgePressed.clear();
    this.touchEdgeReleased.clear();
    this.prevTouchButtons.clear();
  }

  private onBlur = (): void => {
    this.flushForModal();
    this.touchButtons.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchAimX = 0;
    this.touchAimY = 0;
    this.touchAimActive = false;
  };

  private onMouseDown = (e: MouseEvent): void => {
    // Ignore synthetic compatibility mouse events on touch devices or clicks inside UI/touch zones
    if (this.isTouchUser && (e as unknown as { sourceCapabilities?: { firesTouchEvents?: boolean } }).sourceCapabilities?.firesTouchEvents) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && target.closest('.ui-interactive, .touch-controls, button, input, .modal-panel')) return;
    if (e.button === 0) {
      this.mouseLeft = true;
      this.mouseLeftEdge = true;
    } else if (e.button === 2) {
      this.mouseRight = true;
      this.mouseRightEdge = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeft = false;
      this.mouseLeftRel = true;
    } else if (e.button === 2) {
      this.mouseRight = false;
      this.mouseRightRel = true;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target || !target.closest('.modal-panel')) {
      e.preventDefault();
    }
  };

  private down(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  private pressed(...codes: string[]): boolean {
    return codes.some((c) => this.edgePressed.has(c) || (this.keys.has(c) && !this.prevKeys.has(c)));
  }

  private released(...codes: string[]): boolean {
    return codes.some((c) => this.edgeReleased.has(c) || (!this.keys.has(c) && this.prevKeys.has(c)));
  }

  public poll(dt: number): InputStateV2 {
    // Universal Gamepad support: Xbox, PlayStation DualSense/DualShock, Nintendo Switch Pro/Joy-Con!
    // Supports BOTH Analog Stick AND D-Pad (buttons[12..15])!
    let gpX = 0;
    let gpY = 0;
    const gpNow: boolean[] = [];
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = Array.from(pads || []).find((p) => p && p.connected) ?? null;
    if (pad) {
      if (Math.abs(pad.axes[0] ?? 0) > 0.18) gpX = pad.axes[0];
      if (Math.abs(pad.axes[1] ?? 0) > 0.18) gpY = pad.axes[1];
      for (let i = 0; i < 18; i++) gpNow[i] = Boolean(pad.buttons[i]?.pressed);
      // D-Pad directional support (12=Up, 13=Down, 14=Left, 15=Right)
      const dLeft = gpNow[14] ? -1 : 0;
      const dRight = gpNow[15] ? 1 : 0;
      const dUp = gpNow[12] ? -1 : 0;
      const dDown = gpNow[13] ? 1 : 0;
      if (dLeft + dRight !== 0) gpX = dLeft + dRight;
      if (dUp + dDown !== 0) gpY = dUp + dDown;
      if (Math.abs(gpX) > 0.18 || Math.abs(gpY) > 0.18 || gpNow.some(Boolean)) {
        this.isTouchUser = false;
        this.activeDevice = detectGamepadFamily(pad);
      }
    }
    const gpDown = (i: number) => Boolean(gpNow[i]);
    const gpPress = (i: number) => Boolean(gpNow[i] && !this.prevGamepadBtns[i]);
    const gpRel = (i: number) => Boolean(!gpNow[i] && this.prevGamepadBtns[i]);

    const left = this.down('KeyA', 'ArrowLeft') ? -1 : 0;
    const right = this.down('KeyD', 'ArrowRight') ? 1 : 0;
    const up = this.down('KeyW', 'ArrowUp') ? -1 : 0;
    const down = this.down('KeyS', 'ArrowDown') ? 1 : 0;

    let moveX = left + right;
    let moveY = up + down;
    if (Math.abs(this.touchMoveX) > 0.12) moveX = this.touchMoveX;
    if (Math.abs(this.touchMoveY) > 0.12) moveY = this.touchMoveY;
    if (Math.abs(gpX) > 0.18) moveX = gpX;
    if (Math.abs(gpY) > 0.18) moveY = gpY;

    // Continuous 360° analog aim vector (gamepad stick > touch continuous stick > keyboard 8-way)
    let aimX = left + right;
    let aimY = up + down;
    let aimActive = aimX !== 0 || aimY !== 0;
    if (this.touchAimActive) {
      aimX = this.touchAimX;
      aimY = this.touchAimY;
      aimActive = true;
    }
    if (Math.hypot(gpX, gpY) > 0.18) {
      aimX = gpX;
      aimY = gpY;
      aimActive = true;
    }

    const kbJumpHeld = this.upKeyJump ? this.down('Space', 'KeyW', 'ArrowUp') : this.down('Space');
    const kbJumpPressed = this.upKeyJump ? this.pressed('Space', 'KeyW', 'ArrowUp') : this.pressed('Space');
    const kbJumpReleased = this.upKeyJump ? this.released('Space', 'KeyW', 'ArrowUp') : this.released('Space');

    const jumpHeld = kbJumpHeld || this.touchButtons.has('jump') || gpDown(0);
    const jumpPressed = kbJumpPressed || this.touchEdgePressed.has('jump') || gpPress(0);
    const jumpReleased = kbJumpReleased || this.touchEdgeReleased.has('jump') || gpRel(0);

    const dashPressed =
      this.pressed('ShiftLeft', 'ShiftRight', 'KeyL', 'KeyC') ||
      this.touchEdgePressed.has('dash') ||
      gpPress(1) ||
      gpPress(7);

    const pulseHeld = this.down('KeyJ', 'KeyZ') || this.mouseLeft || this.touchButtons.has('pulse') || gpDown(2);
    const pulsePressed =
      this.pressed('KeyJ', 'KeyZ') ||
      this.mouseLeftEdge ||
      (this.mouseLeft && !this.prevMouseLeft) ||
      this.touchEdgePressed.has('pulse') ||
      gpPress(2);
    const pulseReleased =
      this.released('KeyJ', 'KeyZ') ||
      this.mouseLeftRel ||
      (!this.mouseLeft && this.prevMouseLeft) ||
      this.touchEdgeReleased.has('pulse') ||
      gpRel(2);

    let releasedCharge = 0;
    if (pulseHeld) {
      this.pulseChargeT = Math.min(1.4, this.pulseChargeT + dt);
    }
    if (pulseReleased) {
      releasedCharge = this.pulseChargeT;
      this.pulseChargeT = 0;
    } else if (!pulseHeld) {
      this.pulseChargeT = 0;
    }

    // Clean non-overlapping gamepad bindings: RB(5)=Bash/Echo, LB(4)/LT(6)=Heal, Y(3)=Special, E/D-Up(12)=Interact!
    const echoHeld =
      this.down('KeyF') || this.mouseRight || this.touchButtons.has('echo') || gpDown(5);
    const echoPressed =
      this.pressed('KeyF') ||
      this.mouseRightEdge ||
      (this.mouseRight && !this.prevMouseRight) ||
      this.touchEdgePressed.has('echo') ||
      gpPress(5);
    const echoReleased =
      this.released('KeyF') ||
      this.mouseRightRel ||
      (!this.mouseRight && this.prevMouseRight) ||
      this.touchEdgeReleased.has('echo') ||
      gpRel(5);

    const specialPressed = this.pressed('KeyK', 'KeyX') || this.touchEdgePressed.has('special') || gpPress(3);
    const healPressed = this.pressed('KeyH', 'KeyV') || this.touchEdgePressed.has('heal') || gpPress(4) || gpPress(6);
    const reasoningPressed = this.pressed('KeyR') || this.touchEdgePressed.has('reasoning');
    const interactPressed = this.pressed('KeyE', 'Enter') || this.touchEdgePressed.has('interact') || gpPress(12);
    const upgradePressed = this.pressed('KeyU') || this.touchEdgePressed.has('upgrade') || gpPress(10);
    const mapPressed = this.pressed('KeyM') || this.touchEdgePressed.has('map') || gpPress(8);
    const pausePressed = this.pressed('Escape') || gpPress(9);

    const anyGameplayInput =
      Math.abs(moveX) > 0.1 || jumpPressed || dashPressed || pulsePressed || echoPressed || specialPressed || healPressed;

    // Commit frame edges
    this.prevKeys = new Set(this.keys);
    this.edgePressed.clear();
    this.edgeReleased.clear();
    this.mouseLeftEdge = false;
    this.mouseLeftRel = false;
    this.mouseRightEdge = false;
    this.mouseRightRel = false;
    this.prevMouseLeft = this.mouseLeft;
    this.prevMouseRight = this.mouseRight;
    this.prevTouchButtons = new Set(this.touchButtons);
    this.touchEdgePressed.clear();
    this.touchEdgeReleased.clear();
    this.prevGamepadBtns = gpNow;

    return {
      moveX,
      moveY,
      aimX,
      aimY,
      aimActive,
      jumpHeld,
      jumpPressed,
      jumpReleased,
      dashPressed,
      pulseHeld,
      pulsePressed,
      pulseReleased,
      pulseChargeSec: pulseReleased ? releasedCharge : this.pulseChargeT,
      echoHeld,
      echoPressed,
      echoReleased,
      specialPressed,
      healPressed,
      reasoningPressed,
      interactPressed,
      upgradePressed,
      mapPressed,
      pausePressed,
      anyGameplayInput,
      isTouchUser: this.isTouchUser,
    };
  }
}
