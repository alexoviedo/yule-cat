/** Tracks which kind of input the player is using, so prompts show the right controls. */
export type Device = 'keyboard' | 'touch' | 'gamepad';
export type Action = 'jump' | 'slide' | 'brace' | 'decoy' | 'sprint' | 'knit' | 'boon1' | 'boon2';

let current: Device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
const listeners = new Set<(d: Device) => void>();

export const getDevice = (): Device => current;

export function markDevice(d: Device): void {
  if (d === current) return;
  current = d;
  document.documentElement.dataset.device = d;
  for (const fn of listeners) fn(d);
}

export function onDeviceChange(fn: (d: Device) => void): void {
  listeners.add(fn);
}

document.documentElement.dataset.device = current;
addEventListener(
  'pointerdown',
  (e) => markDevice(e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'keyboard'),
  { capture: true, passive: true }
);
addEventListener('keydown', () => markDevice('keyboard'), { capture: true, passive: true });

const LABELS: Record<Action, Record<Device, string>> = {
  jump: { keyboard: 'SPACE', gamepad: 'A', touch: '' },
  slide: { keyboard: 'S', gamepad: 'B', touch: '' },
  brace: { keyboard: 'HOLD S', gamepad: 'HOLD B', touch: '' },
  decoy: { keyboard: 'E', gamepad: 'X', touch: '' },
  sprint: { keyboard: 'D', gamepad: 'RB', touch: '' },
  knit: { keyboard: 'Q', gamepad: 'Y', touch: '' },
  boon1: { keyboard: '1', gamepad: 'LB', touch: '' },
  boon2: { keyboard: '2', gamepad: 'RB', touch: '' }
};

/** The button/key label for an action on the current device ('' on touch: use the on-screen buttons). */
export const keyFor = (a: Action, d: Device = current): string => LABELS[a][d];

/** An HTML keycap (round for gamepad buttons), or '' when the device has no label. */
export function cap(a: Action, d: Device = current): string {
  const k = LABELS[a][d];
  if (!k) return '';
  const pad = d === 'gamepad' && k.length <= 2 ? ' pad' : '';
  return `<kbd class="keycap${pad}">${k}</kbd>`;
}

/** One-line controls reminder for the hub and the first seconds of a run. */
export function controlsWhisper(d: Device = current, includeSprint = true): string {
  if (d === 'touch') return '';
  const row = (a: Action, label: string) => `${cap(a, d)} ${label}`;
  const items = [row('jump', 'Jump'), row('slide', 'Slide')];
  if (includeSprint) items.push(row('sprint', 'Surge'));
  items.push(row('decoy', 'Decoy'), row('knit', 'Knit'));
  return items.join(' &nbsp;·&nbsp; ');
}
