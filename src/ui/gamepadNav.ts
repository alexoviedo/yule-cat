import { markDevice } from '../device';

/**
 * Xbox / gamepad navigation for menus: the D-pad or left stick moves a focus ring between
 * visible buttons, A presses, B closes. Active only when a menu is showing (the caller decides).
 */
export function createGamepadNav(opts: { active: () => boolean; root: () => HTMLElement | null; onBack?: () => void }) {
  let prev: boolean[] = [];
  let focus: HTMLElement | null = null;
  let repeatAt = 0;
  let lastDir = '';

  const candidates = (): HTMLElement[] => {
    const root = opts.root();
    if (!root) return [];
    return [...root.querySelectorAll<HTMLElement>('button:not([disabled]), input, select')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    });
  };

  const setFocus = (el: HTMLElement | null) => {
    focus?.classList.remove('pad-focus');
    focus = el;
    if (el) {
      el.classList.add('pad-focus');
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const move = (dx: number, dy: number) => {
    const all = candidates();
    if (!all.length) return;
    if (!focus || !focus.isConnected || !all.includes(focus)) {
      setFocus(all[0]);
      return;
    }
    // Sliders use left/right for their value.
    if (focus instanceof HTMLInputElement && focus.type === 'range' && dx) {
      focus.value = String(Math.max(0, Math.min(100, Number(focus.value) + dx * 5)));
      focus.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (focus instanceof HTMLSelectElement && dx) {
      const n = focus.options.length;
      focus.selectedIndex = (focus.selectedIndex + dx + n) % n;
      focus.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    const a = focus.getBoundingClientRect();
    const ax = a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const el of all) {
      if (el === focus) continue;
      const r = el.getBoundingClientRect();
      const vx = r.left + r.width / 2 - ax;
      const vy = r.top + r.height / 2 - ay;
      const along = vx * dx + vy * dy;
      if (along <= 4) continue;
      const across = Math.abs(dx ? vy : vx);
      const score = along + across * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) setFocus(best);
  };

  return {
    poll(now: number): void {
      const pad = navigator.getGamepads?.()[0];
      if (!pad) return;
      const b = pad.buttons.map((x) => x.pressed || x.value > 0.5);
      const pressed = (i: number) => b[i] && !prev[i];
      if (b.some((v, i) => v && !prev[i])) markDevice('gamepad');
      const active = opts.active();
      if (!active) {
        if (focus) setFocus(null);
        prev = b;
        return;
      }
      let dir = '';
      const [ax, ay] = [pad.axes[0] ?? 0, pad.axes[1] ?? 0];
      if (b[12] || ay < -0.6) dir = 'u';
      else if (b[13] || ay > 0.6) dir = 'd';
      else if (b[14] || ax < -0.6) dir = 'l';
      else if (b[15] || ax > 0.6) dir = 'r';
      if (dir && (dir !== lastDir || now > repeatAt)) {
        move(dir === 'l' ? -1 : dir === 'r' ? 1 : 0, dir === 'u' ? -1 : dir === 'd' ? 1 : 0);
        repeatAt = now + (dir === lastDir ? 140 : 340);
      }
      lastDir = dir;
      if (!focus || !focus.isConnected) {
        const all = candidates();
        if (all.length) setFocus(all[0]);
      }
      if (pressed(0) && focus) {
        if (focus instanceof HTMLInputElement && focus.type === 'checkbox') focus.click();
        else if (!(focus instanceof HTMLInputElement) && !(focus instanceof HTMLSelectElement)) focus.click();
      }
      if (pressed(1)) opts.onBack?.();
      prev = b;
    },
    clear: () => setFocus(null)
  };
}
