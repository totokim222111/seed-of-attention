// Keep the game, dialogs and touch controls in the same fullscreen subtree.
type WebKitRoot = HTMLElement & { webkitRequestFullscreen?: () => void | Promise<void> };
type WebKitDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type Lockable = ScreenOrientation & { lock?: (direction: 'landscape') => Promise<void> };

export function installLandscape(resize: () => void) {
  const root = document.documentElement as WebKitRoot;
  const doc = document as WebKitDoc;
  const app = document.getElementById('app')!;
  const veil = document.getElementById('turn-phone')!;
  const rotate = document.getElementById('enter-landscape')!;
  const hint = document.getElementById('turn-hint')!;
  const mobile =
    navigator.maxTouchPoints > 0 &&
    (matchMedia('(pointer: coarse)').matches ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      navigator.platform === 'MacIntel');
  const portrait = matchMedia('(orientation: portrait)');
  const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
  const orientation = screen.orientation as Lockable | undefined;
  const current = () => doc.fullscreenElement ?? doc.webkitFullscreenElement;
  let wanted = false,
    owned = false,
    busy = false,
    locked = false;
  const canExpand = !!((doc.fullscreenEnabled && root.requestFullscreen) || root.webkitRequestFullscreen);

  function sync() {
    const block = mobile && portrait.matches;
    if (app.inert !== block) {
      app.inert = block;
      window.dispatchEvent(new Event('seed-orientation-change'));
    }
    veil.hidden = !block;
    rotate.hidden = busy || !canExpand || !!current() || installed.matches || !orientation?.lock;
    requestAnimationFrame(resize);
  }
  function leave() {
    wanted = false;
    if (locked) {
      try {
        orientation?.unlock();
      } catch {
        /* platform already released it */
      }
      locked = false;
    }
    if (owned && current() === root) {
      if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {});
      else doc.webkitExitFullscreen?.();
    }
    owned = false;
  }
  async function enter() {
    if (!mobile || busy) return;
    wanted = true;
    busy = true;
    try {
      if (!current() && !installed.matches && canExpand) {
        owned = true;
        if (root.requestFullscreen && doc.fullscreenEnabled) await root.requestFullscreen({ navigationUI: 'hide' });
        else await root.webkitRequestFullscreen?.();
      }
    } catch {
      owned = false;
    }
    try {
      if (wanted && !locked && orientation?.lock) {
        await orientation.lock('landscape');
        locked = true;
      }
    } catch {
      /* Web views without orientation control use the rotation guide. */
    } finally {
      busy = false;
      if (!wanted) leave();
      sync();
    }
  }
  rotate.onclick = () => {
    void enter();
    hint.textContent = '화면이 그대로라면 회전 잠금을 풀고 기기를 돌려 주세요.';
  };
  const changed = () => {
    if (!current()) {
      owned = false;
      locked = false;
    } else if (!wanted && owned) leave();
    sync();
  };
  if (mobile) {
    window.addEventListener('resize', sync);
    window.addEventListener('pageshow', sync);
    portrait.addEventListener?.('change', sync);
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('webkitfullscreenchange', changed);
    window.addEventListener(
      'keydown',
      (e) => {
        if (app.inert && e.target !== rotate) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true,
    );
  }
  sync();
  return { enter, leave, blocked: () => app.inert };
}
