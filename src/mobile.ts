/**
 * Phone play: no zoom, no scroll, multi-touch safe, fullscreen + landscape lock,
 * and an iOS "Add to Home Screen" hint (iPhone Safari has no element fullscreen).
 */

import { settings } from './settings';

const ua = navigator.userAgent;
export const isIOS =
  /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone =
  (navigator as unknown as { standalone?: boolean }).standalone === true ||
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches;

type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };

export function fullscreenSupported(): boolean {
  const el = document.documentElement as FsEl;
  return !!(el.requestFullscreen || el.webkitRequestFullscreen);
}

export function isFullscreen(): boolean {
  const d = document as FsDoc;
  return !!(document.fullscreenElement || d.webkitFullscreenElement);
}

export async function enterFullscreen(): Promise<void> {
  const el = document.documentElement as FsEl;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
  } catch {
    /* refused: stay windowed */
  }
  try {
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    /* orientation lock is not available everywhere */
  }
}

export async function exitFullscreen(): Promise<void> {
  const d = document as FsDoc;
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else if (d.webkitExitFullscreen) await d.webkitExitFullscreen();
  } catch {
    /* ignore */
  }
}

export function toggleFullscreen(): void {
  if (isFullscreen()) void exitFullscreen();
  else void enterFullscreen();
}

export function vibrate(pattern: number | number[]): void {
  if (!settings.vibration) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

/** Blocks double-tap zoom, pinch, context menus, rubber-banding and page scroll. */
export function installTouchGuards(): void {
  const stop = (e: Event) => e.preventDefault();
  for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu', 'selectstart']) {
    document.addEventListener(t, stop, { passive: false });
  }
  let lastEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = performance.now();
      // Never swallow a touch that ends on a control: preventDefault here also cancels the click,
      // which made quick repeated presses (or a tap right after releasing a held button) do nothing.
      const t = e.target as Element | null;
      const onControl = !!t?.closest?.('button, a, input, select, label, .interactive, [data-hold], [role=button], .overlay-modal');
      if (!onControl && now - lastEnd < 350) e.preventDefault();
      lastEnd = now;
    },
    { passive: false }
  );
  // The game never scrolls; stop the browser from trying (but let real scroll areas work).
  document.addEventListener(
    'touchmove',
    (e) => {
      const t = e.target as HTMLElement | null;
      if (e.touches.length > 1 || !t?.closest('.scrollable, .hub-drawer, [data-scroll]')) e.preventDefault();
    },
    { passive: false }
  );
  addEventListener('scroll', () => scrollTo(0, 0));
}

/** Shows the rotate hint in portrait (CSS) and a one-time Add-to-Home-Screen hint on iPhone. */
export function installPhoneHints(): void {
  if (!isTouch()) return;
  if (isIOS && !isStandalone && !fullscreenSupported() && !localStorage.getItem('laststitch.a2hs')) {
    const el = document.createElement('div');
    el.className = 'a2hs';
    el.innerHTML =
      'To play fullscreen: tap <b>Share</b> then <b>Add to Home Screen</b>.<button type="button">Got it</button>';
    el.querySelector('button')!.addEventListener('click', () => {
      localStorage.setItem('laststitch.a2hs', '1');
      el.remove();
    });
    document.body.appendChild(el);
  }
}

/** Multi-touch hold buttons that survive the UI re-rendering underneath a held finger. */
export function bindHoldDelegate(
  root: HTMLElement,
  map: Record<string, (held: boolean) => void>
): void {
  const active = new Map<number, string>();
  const find = (t: EventTarget | null) => {
    const el = (t as HTMLElement | null)?.closest?.<HTMLElement>('[data-hold]');
    return el?.dataset.hold ?? null;
  };
  root.addEventListener('pointerdown', (e) => {
    const key = find(e.target);
    if (!key || !map[key]) return;
    e.preventDefault();
    // The HUD is rebuilt often; a touch stays bound to the button it began on, so if that button is
    // replaced the release never reaches us and the hold sticks. Capture on the persistent root instead.
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      /* not capturable (synthetic pointer) */
    }
    active.set(e.pointerId, key);
    map[key](true);
    vibrate(8);
  });
  const release = (e: PointerEvent) => {
    const key = active.get(e.pointerId);
    if (!key) return;
    active.delete(e.pointerId);
    // Another finger may still hold the same button.
    if (![...active.values()].includes(key)) map[key](false);
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  root.addEventListener('lostpointercapture', release);
  // Safety net: when every finger is off the screen nothing can still be held.
  const releaseAll = (e: TouchEvent) => {
    if (e.touches.length > 0) return;
    for (const [id, key] of [...active]) {
      active.delete(id);
      map[key](false);
    }
  };
  addEventListener('touchend', releaseAll, { passive: true });
  addEventListener('touchcancel', releaseAll, { passive: true });
  addEventListener('blur', () => {
    for (const [id, key] of active) {
      active.delete(id);
      map[key](false);
    }
  });
}
