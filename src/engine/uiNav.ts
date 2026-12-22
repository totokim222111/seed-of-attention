/**
 * Universal Zero-Mouse UI & Popup Navigator:
 * Full Keyboard (WASD / Arrows / Enter / Space / Esc / Tab / Q-E) AND
 * Universal Gamepad (Xbox / PlayStation DualSense-DualShock / Nintendo Switch Pro-JoyCon:
 * Analog Stick + D-Pad + Confirm/Cancel + LB/RB tab switch + LT/RT map zoom)!
 */
import { detectGamepadFamily, type ControllerFamily } from './input';

export interface UiNavCallbacks {
  onCancelTopOverlay: () => boolean;
  onMapPan: (dx: number, dy: number) => void;
  onMapSelectStep?: (dx: number, dy: number) => void;
  onMapZoom: (factor: number) => void;
  onMapCenter: () => void;
  onDeviceChange?: (device: ControllerFamily) => void;
  onFocusMoveSfx?: () => void;
}

const OVERLAY_PRIORITY = [
  '#pace-modal',
  '#newgame-confirm-modal',
  '#leaderboard-modal',
  '#trial-fail-modal',
  '#independence-ending-modal',
  '#upgrade-modal',
  '#tutorial-modal',
  '#ending-modal',
  '#tablet-modal',
  '#settings-modal',
  '#shrine-modal',
  '#map-modal',
  '#pause-modal',
  '#intro-overlay',
  '#title-overlay',
];

export class UniversalUiNavigator {
  private callbacks: UiNavCallbacks;
  private focusedEl: HTMLElement | null = null;
  private lastOverlayId = '';
  private prevGpBtns: boolean[] = [];
  private stickRepeatT = 0;
  private rafId = 0;
  private lastMs = 0;
  public activeDevice: ControllerFamily = 'keyboard';
  private heldNavKeys = new Set<string>();
  private suppressedGpBtns = new Set<number>();

  constructor(callbacks: UiNavCallbacks) {
    this.callbacks = callbacks;
    window.addEventListener('keydown', this.onKeyDown, { capture: true });
    window.addEventListener('keyup', this.onKeyUp, { capture: true });
    window.addEventListener('pointerdown', this.onPointerDown, { passive: true, capture: true });
    window.addEventListener('mousemove', this.onMouseMove, { passive: true });
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.lastMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  /** Suppress specific gamepad buttons until physically released (prevents same-frame open->instant-close!). */
  public suppressGamepadButtons(...btnIndices: number[]): void {
    for (const idx of btnIndices) {
      this.suppressedGpBtns.add(idx);
      this.prevGpBtns[idx] = true;
    }
  }

  private onWindowBlur = (): void => {
    this.heldNavKeys.clear();
    this.stickRepeatT = 0;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.onWindowBlur();
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown, { capture: true });
    window.removeEventListener('keyup', this.onKeyUp, { capture: true });
    window.removeEventListener('pointerdown', this.onPointerDown, { capture: true });
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  public getTopOverlay(): HTMLElement | null {
    for (const sel of OVERLAY_PRIORITY) {
      const el = document.querySelector<HTMLElement>(sel);
      if (el && !el.classList.contains('hidden') && !el.classList.contains('fading')) return el;
    }
    return null;
  }

  public isOverlayActive(): boolean {
    return this.getTopOverlay() !== null;
  }

  public syncFocus(preferred?: HTMLElement | null): void {
    const overlay = this.getTopOverlay();
    document.body.classList.toggle('ui-modal-open', Boolean(overlay));
    if (!overlay) {
      this.clearFocus();
      this.lastOverlayId = '';
      return;
    }
    const focusables = this.getFocusables(overlay);
    if (focusables.length === 0) {
      this.clearFocus();
      return;
    }
    if (preferred && overlay.contains(preferred) && focusables.includes(preferred)) {
      this.setFocus(preferred, false);
      return;
    }
    if (!this.focusedEl || !overlay.contains(this.focusedEl) || !focusables.includes(this.focusedEl)) {
      this.setFocus(focusables[0], false);
    }
  }

  private getFocusables(root: HTMLElement): HTMLElement[] {
    const raw = Array.from(
      root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')
    );
    return raw.filter((el) => {
      if (el.classList.contains('hidden')) return false;
      if (el.closest('.hidden')) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  private clearFocus(): void {
    document.querySelectorAll('.ui-focus').forEach((node) => node.classList.remove('ui-focus'));
    this.focusedEl = null;
    document.body.classList.remove('ui-nav-kbd');
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && active.tagName !== 'INPUT') {
      try {
        active.blur();
      } catch {
        // ignore
      }
    }
  }

  private setFocus(el: HTMLElement | null, playSfx = true): void {
    if (this.focusedEl === el) return;
    if (this.focusedEl) this.focusedEl.classList.remove('ui-focus');
    this.focusedEl = el;
    if (el) {
      el.classList.add('ui-focus');
      try {
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        // ignore
      }
      if (playSfx) {
        document.body.classList.add('ui-nav-kbd');
        this.callbacks.onFocusMoveSfx?.();
      }
    }
  }

  private moveFocus(dir: 1 | -1): void {
    const overlay = this.getTopOverlay();
    if (!overlay) return;
    const list = this.getFocusables(overlay);
    if (list.length === 0) return;
    const idx = this.focusedEl ? list.indexOf(this.focusedEl) : -1;
    const next = idx < 0 ? 0 : (idx + dir + list.length) % list.length;
    this.setFocus(list[next], true);
  }

  private adjustFocusedControl(dir: -1 | 1): boolean {
    const overlay = this.getTopOverlay();
    const activeDom = document.activeElement instanceof HTMLElement && overlay?.contains(document.activeElement)
      ? document.activeElement
      : null;
    if (activeDom && activeDom !== this.focusedEl) {
      this.setFocus(activeDom, false);
    }
    const el = this.focusedEl;
    if (!el) return false;
    if (el instanceof HTMLInputElement && el.type === 'range') {
      const min = Number(el.min || 0);
      const max = Number(el.max || 100);
      const rawStep = Number(el.step);
      const step = max >= 10 ? Math.max(5, rawStep > 0 ? rawStep : 5) : rawStep > 0 ? rawStep : 0.05;
      const val = Math.max(min, Math.min(max, Number(el.value) + dir * step));
      el.value = String(max >= 10 ? Math.round(val) : Number(val.toFixed(3)));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      this.callbacks.onFocusMoveSfx?.();
      return true;
    }
    if (el instanceof HTMLSelectElement) {
      const nextIdx = (el.selectedIndex + dir + el.options.length) % el.options.length;
      el.selectedIndex = nextIdx;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      this.callbacks.onFocusMoveSfx?.();
      return true;
    }
    return false;
  }

  private switchOverlayTab(dir: -1 | 1): boolean {
    const overlay = this.getTopOverlay();
    if (!overlay) return false;
    const tabs = Array.from(overlay.querySelectorAll<HTMLButtonElement>('.tab-btn:not(.hidden)'));
    if (tabs.length < 2) return false;
    const cur = tabs.findIndex((t) => t.classList.contains('active'));
    const next = tabs[(Math.max(0, cur) + dir + tabs.length) % tabs.length];
    next.click();
    this.syncFocus();
    this.callbacks.onFocusMoveSfx?.();
    return true;
  }

  private activateFocused(): void {
    const overlay = this.getTopOverlay();
    if (!overlay) return;
    if (overlay.id === 'intro-overlay') {
      overlay.click();
      return;
    }
    this.syncFocus();
    const el = this.focusedEl;
    if (!el) return;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      el.checked = !el.checked;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      this.callbacks.onFocusMoveSfx?.();
      return;
    }
    if (el instanceof HTMLSelectElement) {
      this.adjustFocusedControl(1);
      return;
    }
    el.click();
    // Refresh focus after click in case tabs/buttons re-rendered
    requestAnimationFrame(() => this.syncFocus());
  }

  private onPointerDown = (e: PointerEvent): void => {
    document.body.classList.remove('ui-nav-kbd');
    if (!this.getTopOverlay()) {
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== 'INPUT') {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active !== document.body) {
          try {
            active.blur();
          } catch {
            // ignore
          }
        }
      }
    }
  };

  private onMouseMove = (): void => {
    // Allow mouse hover freely without fighting keyboard focus ring
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.heldNavKeys.delete(e.code);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.setDevice('keyboard');
    const overlay = this.getTopOverlay();
    if (!overlay) return;
    if (e.target instanceof HTMLInputElement && e.target.type === 'text' && !['Tab', 'Escape'].includes(e.code)) {
      // Nicknames can include game hotkeys. Leave editing and IME composition to the browser.
      e.stopPropagation();
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
      document.body.classList.add('ui-nav-kbd');
    }

    const code = e.code;
    this.heldNavKeys.add(code);

    // Ignore key-repeat on discrete confirm/cancel/tab actions so closing a popup never leaks double presses!
    if (e.repeat && ['Space', 'Enter', 'Escape', 'Backspace', 'KeyJ', 'KeyE', 'KeyQ', 'KeyM'].includes(code)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Intro overlay: Space/Enter/J advances 1 beat cleanly; Esc cancels back to Title WITHOUT overwriting save!
    if (overlay.id === 'intro-overlay') {
      if (code === 'Escape' || code === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onCancelTopOverlay();
        return;
      }
      if (['Space', 'Enter', 'KeyJ', 'KeyE'].includes(code)) {
        e.preventDefault();
        e.stopPropagation();
        overlay.click();
      }
      return;
    }

    // World Map keyboard navigation (Arrows select visited rooms/shrines, WASD pans, +/- zoom, C center, Enter travel, Esc/M close)
    if (overlay.id === 'map-modal') {
      if (code === 'Escape' || code === 'KeyM' || code === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onCancelTopOverlay();
        return;
      }
      if (code === 'ArrowRight') {
        e.preventDefault();
        this.callbacks.onMapSelectStep?.(1, 0);
        return;
      }
      if (code === 'ArrowLeft') {
        e.preventDefault();
        this.callbacks.onMapSelectStep?.(-1, 0);
        return;
      }
      if (code === 'ArrowDown') {
        e.preventDefault();
        this.callbacks.onMapSelectStep?.(0, 1);
        return;
      }
      if (code === 'ArrowUp') {
        e.preventDefault();
        this.callbacks.onMapSelectStep?.(0, -1);
        return;
      }
      if (code === 'Equal' || code === 'NumpadAdd') {
        e.preventDefault();
        this.callbacks.onMapZoom(1.22);
        return;
      }
      if (code === 'Minus' || code === 'NumpadSubtract') {
        e.preventDefault();
        this.callbacks.onMapZoom(0.82);
        return;
      }
      if (code === 'KeyC') {
        e.preventDefault();
        this.callbacks.onMapCenter();
        return;
      }
      if (code === 'Enter' || code === 'Space') {
        const btnTravel = document.getElementById('btn-map-travel') as HTMLButtonElement | null;
        if (btnTravel && !btnTravel.classList.contains('hidden')) {
          e.preventDefault();
          e.stopPropagation();
          btnTravel.click();
        }
        return;
      }
      return;
    }

    // Tutorial & Tablet 1-button popups: Space / Enter / J / E / Esc all confirm & close effortlessly!
    if (overlay.id === 'tutorial-modal' || overlay.id === 'tablet-modal') {
      if (['Space', 'Enter', 'Escape', 'KeyJ', 'KeyE'].includes(code)) {
        e.preventDefault();
        e.stopPropagation();
        this.activateFocused();
      }
      return;
    }

    // Universal Modal & Title Keyboard Navigation
    if (code === 'Escape' || code === 'Backspace') {
      if (this.callbacks.onCancelTopOverlay() || overlay.id !== 'title-overlay') {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (code === 'KeyQ' || code === 'BracketLeft') {
      if (this.switchOverlayTab(-1)) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if (code === 'KeyE' || code === 'BracketRight') {
      if (this.switchOverlayTab(1)) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (code === 'ArrowDown' || code === 'KeyS') {
      e.preventDefault();
      e.stopPropagation();
      this.moveFocus(1);
      return;
    }
    if (code === 'ArrowUp' || code === 'KeyW') {
      e.preventDefault();
      e.stopPropagation();
      this.moveFocus(-1);
      return;
    }
    if (code === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      this.moveFocus(e.shiftKey ? -1 : 1);
      return;
    }
    if (code === 'ArrowLeft' || code === 'KeyA') {
      e.preventDefault();
      e.stopPropagation();
      if (!this.adjustFocusedControl(-1)) this.moveFocus(-1);
      return;
    }
    if (code === 'ArrowRight' || code === 'KeyD') {
      e.preventDefault();
      e.stopPropagation();
      if (!this.adjustFocusedControl(1)) this.moveFocus(1);
      return;
    }
    if (code === 'Enter' || code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      this.activateFocused();
    }
  };

  private setDevice(d: ControllerFamily): void {
    if (this.activeDevice !== d) {
      this.activeDevice = d;
      this.callbacks.onDeviceChange?.(d);
    }
  }

  private loop = (nowMs: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;

    const overlay = this.getTopOverlay();
    const curId = overlay?.id ?? '';
    if (curId !== this.lastOverlayId) {
      this.lastOverlayId = curId;
      this.syncFocus();
    }
    if (!overlay && document.body.classList.contains('ui-modal-open')) {
      document.body.classList.remove('ui-modal-open', 'ui-nav-kbd');
      this.clearFocus();
    }

    // Continuous Keyboard WASD panning inside World Map modal (Arrows step cleanly between visited nodes!)
    if (overlay && overlay.id === 'map-modal') {
      const kx = (this.heldNavKeys.has('KeyD') ? 1 : 0) - (this.heldNavKeys.has('KeyA') ? 1 : 0);
      const ky = (this.heldNavKeys.has('KeyS') ? 1 : 0) - (this.heldNavKeys.has('KeyW') ? 1 : 0);
      if (kx !== 0 || ky !== 0) {
        this.callbacks.onMapPan(-kx * 460 * dt, -ky * 460 * dt);
      }
    }

    // Universal Gamepad UI Navigation (works even while game is paused or on Title Screen!)
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = Array.from(pads || []).find((p) => p && p.connected) ?? null;
    if (pad) {
      const family = detectGamepadFamily(pad);
      const btns = Array.from({ length: 18 }, (_, i) => Boolean(pad.buttons[i]?.pressed));
      // Release suppression only once a button is physically lifted!
      for (const idx of Array.from(this.suppressedGpBtns)) {
        if (!btns[idx]) this.suppressedGpBtns.delete(idx);
      }
      const pressed = (i: number) => Boolean(btns[i] && !this.prevGpBtns[i] && !this.suppressedGpBtns.has(i));
      const axX = Math.abs(pad.axes[0] ?? 0) > 0.35 ? pad.axes[0] : 0;
      const axY = Math.abs(pad.axes[1] ?? 0) > 0.35 ? pad.axes[1] : 0;

      if (btns.some(Boolean) || axX !== 0 || axY !== 0) {
        this.setDevice(family);
      }

      if (overlay) {
        // Nintendo Switch swaps physical A(East=1)/B(South=0); Xbox & PlayStation use South=0 Confirm, East=1 Cancel!
        const confirmIdx = family === 'nintendo' ? 1 : 0;
        const cancelIdx = family === 'nintendo' ? 0 : 1;
        const confirmPressed =
          pressed(confirmIdx) ||
          (overlay.id === 'tutorial-modal' && pressed(cancelIdx)) ||
          (overlay.id === 'intro-overlay' && pressed(confirmIdx));
        const cancelPressed = pressed(cancelIdx) || pressed(9);

        if (overlay.id === 'map-modal') {
          // D-Pad selects visited rooms/shrines; Left Analog Stick pans smoothly!
          if (pressed(15)) this.callbacks.onMapSelectStep?.(1, 0);
          else if (pressed(14)) this.callbacks.onMapSelectStep?.(-1, 0);
          else if (pressed(13)) this.callbacks.onMapSelectStep?.(0, 1);
          else if (pressed(12)) this.callbacks.onMapSelectStep?.(0, -1);
          if (Math.abs(axX) > 0.2 || Math.abs(axY) > 0.2) {
            this.callbacks.onMapPan(-axX * 480 * dt, -axY * 480 * dt);
          }
          if (btns[7]) this.callbacks.onMapZoom(1 + 1.1 * dt); // RT / R2 / ZR zoom in
          if (btns[6]) this.callbacks.onMapZoom(1 - 0.85 * dt); // LT / L2 / ZL zoom out
          if (pressed(3)) this.callbacks.onMapCenter();
          if (confirmPressed) {
            const btnTravel = document.getElementById('btn-map-travel') as HTMLButtonElement | null;
            if (btnTravel && !btnTravel.classList.contains('hidden')) btnTravel.click();
          }
          if (cancelPressed || pressed(8)) {
            this.callbacks.onCancelTopOverlay();
          }
        } else {
          // D-Pad & Stick navigation with comfortable repeat
          if (this.stickRepeatT > 0) this.stickRepeatT -= dt;
          const navDown = pressed(13) || (axY > 0.55 && this.stickRepeatT <= 0);
          const navUp = pressed(12) || (axY < -0.55 && this.stickRepeatT <= 0);
          const navRight = pressed(15) || (axX > 0.55 && this.stickRepeatT <= 0);
          const navLeft = pressed(14) || (axX < -0.55 && this.stickRepeatT <= 0);

          if (navDown) {
            this.moveFocus(1);
            this.stickRepeatT = 0.22;
          } else if (navUp) {
            this.moveFocus(-1);
            this.stickRepeatT = 0.22;
          } else if (navRight) {
            if (!this.adjustFocusedControl(1)) this.moveFocus(1);
            this.stickRepeatT = 0.22;
          } else if (navLeft) {
            if (!this.adjustFocusedControl(-1)) this.moveFocus(-1);
            this.stickRepeatT = 0.22;
          }

          if (pressed(4)) this.switchOverlayTab(-1); // LB / L1 / L
          if (pressed(5)) this.switchOverlayTab(1);  // RB / R1 / R

          if (confirmPressed) {
            this.activateFocused();
          } else if (cancelPressed) {
            this.callbacks.onCancelTopOverlay();
          }
        }
      }

      this.prevGpBtns = btns;
    }

    this.rafId = requestAnimationFrame(this.loop);
  };
}
