/**
 * Phone and tablet plumbing: no zoom gestures, no page scroll, fullscreen with
 * a landscape lock where the browser allows it, and the iOS "Add to Home Screen"
 * hint where it doesn't (iPhone Safari has no element fullscreen).
 */

type FsDoc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

const doc = document as FsDoc;

export const isIOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone =
  matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const fullscreenSupported = () => !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
export const isFullscreen = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);

export async function enterFullscreen() {
  const el = document.documentElement as FsEl;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else el.webkitRequestFullscreen?.();
  } catch {
    /* refused: keep playing windowed */
  }
  try {
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    /* not allowed here (desktop, iOS): fine */
  }
}

export function exitFullscreen() {
  if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {});
  else doc.webkitExitFullscreen?.();
}

/** A tap that still fires when the double-tap guard has eaten the click. */
export function onTap(el: HTMLElement, fn: () => void) {
  let down = -1;
  el.addEventListener('pointerdown', (e) => {
    down = e.pointerId;
  });
  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== down) return;
    down = -1;
    e.preventDefault();
    fn();
  });
  el.addEventListener('pointercancel', () => (down = -1));
  // Keyboard activation (Enter / Space on a focused button).
  el.addEventListener('click', (e) => {
    if (e.detail === 0) fn();
  });
}

/** Runs `fn` once, inside the first real user gesture (unlocks audio on iOS). */
export function onFirstGesture(fn: () => void) {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    fn();
    for (const ev of ['pointerup', 'touchend', 'keydown']) removeEventListener(ev, once, true);
  };
  for (const ev of ['pointerup', 'touchend', 'keydown']) addEventListener(ev, once, true);
}

export function installTouchGuards() {
  const stop = (e: Event) => e.preventDefault();
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu', 'selectstart']) {
    document.addEventListener(ev, stop, { passive: false });
  }
  // A second tap within 350 ms would zoom on some browsers.
  let lastEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = performance.now();
      if (now - lastEnd < 350) e.preventDefault();
      lastEnd = now;
    },
    { passive: false },
  );
  // No page scroll or pinch, ever.
  document.addEventListener('touchmove', stop, { passive: false });
  addEventListener('scroll', () => scrollTo(0, 0));
}

const HINT_KEY = 'yule.a2hs-hint';

/** One-time hint on iOS Safari, where the only fullscreen is a home-screen web app. */
export function maybeShowHomeScreenHint() {
  if (!isIOS || isStandalone || fullscreenSupported()) return;
  try {
    if (localStorage.getItem(HINT_KEY)) return;
    localStorage.setItem(HINT_KEY, '1');
  } catch {
    /* private mode */
  }
  const el = document.createElement('div');
  el.className = 'a2hs';
  el.innerHTML = 'For fullscreen: tap <b>Share</b> then <b>Add to Home Screen</b>, and play from the icon.<span>OK</span>';
  document.body.appendChild(el);
  onTap(el, () => el.remove());
  setTimeout(() => el.remove(), 9000);
}
