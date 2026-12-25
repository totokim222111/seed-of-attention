/**
 * On a phone every touch belongs to the game.
 *
 * Browsers keep some touches for themselves: two quick taps or two fingers enlarge the page, a tap held after a tap
 * opens a magnifier and picks up words, a long press opens a menu. A double jump IS a tap held after a tap, so none of
 * them may happen. Three layers say no, because each one alone has a hole:
 *
 * - the viewport tag in index.html: Safari lets people enlarge past it, but it stops the zoom into a text field,
 * - `touch-action` in the styles: Safari starts over inside anything that scrolls, and the magnifier never asks it,
 * - this file, which refuses the gestures themselves.
 *
 * `npm run build` fails when one of them goes missing (scripts/check_touch.mjs).
 */

/** Fingers play here. These places listen to pointers, so nothing is lost when the touch itself is refused. */
const PLAY = '#canvas-mount, #touch';
/** Typing a name and dragging a dial need everything the phone brings along. */
const FIELD = 'input, select, textarea';
const TAPPED = 'button, label, a, #prompt, #tale';
/** Two taps this close in time and place are one double tap to a phone, with some room to spare. */
const TWICE_MS = 450,
  TWICE_PX = 60;
/** A finger that stays longer or wanders further was not tapping. */
const TAP_MS = 700,
  TAP_PX = 14;

interface Finger {
  x: number;
  y: number;
  t: number;
  on: Element | null;
  /** The browser was told to keep out of this touch. */
  taken: boolean;
  /** A refused touch makes no click of its own, so the button is owed one. */
  owed: boolean;
}

export function guardTouch() {
  const root = document.documentElement;
  const listen = { capture: true, passive: false } as const;
  const within = (e: Event, what: string) => e.target instanceof Element && !!e.target.closest(what);
  const thing = (e: Element | null) => e?.closest(TAPPED) ?? e;
  /** Whether a touched thing is still there. A pressed button shrinks a little, so at its rim what lies around it counts too. */
  const there = (x: number, y: number, on: Element | null) => {
    const at = document.elementFromPoint(x, y);
    return !!on && !!at && on.getClientRects().length > 0 && (thing(at) === on || at.contains(on));
  };

  // A page can be large all the same, from an earlier visit or by a setting. Then the guard steps aside until two fingers have
  // brought it back; the game itself plays on. Both signs together: some phones count a chosen text size as scale.
  const view = window.visualViewport;
  const grown = () => !!view && view.scale > 1.02 && view.width < root.clientWidth * 0.98;
  const look = () => root.classList.toggle('grown', grown());
  view?.addEventListener('resize', look);
  window.addEventListener('resize', look);
  look();

  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    document.addEventListener(type, (e) => !grown() && e.cancelable && e.preventDefault(), listen);
  for (const type of ['dblclick', 'selectstart', 'dragstart', 'contextmenu'])
    document.addEventListener(type, (e) => !within(e, FIELD) && e.preventDefault(), listen);
  document.addEventListener('touchmove', (e) => e.touches.length > 1 && e.cancelable && !grown() && e.preventDefault(), listen);

  // Array.from, not for…of: Safari does not promise that a list of touches can be walked.
  const down = new Map<number, Finger>();
  const last = { x: 0, y: 0, t: -1e6, on: null as Element | null };
  document.addEventListener(
    'touchstart',
    (e) => {
      if (grown() || within(e, FIELD)) return;
      const play = within(e, PLAY);
      const p = e.changedTouches[0];
      const again = e.timeStamp - last.t < TWICE_MS && Math.hypot(p.clientX - last.x, p.clientY - last.y) < TWICE_PX;
      const taken = e.cancelable && (play || again || e.touches.length > 1);
      if (taken) e.preventDefault();
      // When the first tap has already turned the page, the second was never meant for whatever has come up under the finger.
      const turned = again && !there(last.x, last.y, last.on);
      for (const q of Array.from(e.changedTouches))
        down.set(q.identifier, { x: q.clientX, y: q.clientY, t: e.timeStamp, on: thing(q.target as Element), taken, owed: taken && !play && !turned });
    },
    listen,
  );
  const up = (e: TouchEvent) => {
    for (const q of Array.from(e.changedTouches)) {
      const f = down.get(q.identifier);
      down.delete(q.identifier);
      if (!f || e.type !== 'touchend' || e.timeStamp - f.t > TAP_MS || Math.hypot(q.clientX - f.x, q.clientY - f.y) > TAP_PX) continue;
      Object.assign(last, { x: q.clientX, y: q.clientY, t: e.timeStamp, on: f.on });
      const on = there(q.clientX, q.clientY, f.on);
      if (f.owed && on && f.on instanceof HTMLElement) f.on.click();
      // The page turned under a resting finger: the click that would follow was not meant for what has come up.
      else if (!f.taken && !on && e.cancelable) e.preventDefault();
    }
  };
  document.addEventListener('touchend', up, listen);
  document.addEventListener('touchcancel', up, listen);
}
