import type { Difficulty } from './types';

export type Quality = 'auto' | 'high' | 'medium' | 'low';

export interface Settings {
  vibration: boolean;
  reduceMotion: boolean;
  bigTouch: boolean;
  leftHanded: boolean;
  actionPrompts: boolean;
  quality: Quality;
  difficulty: Difficulty;
  /** Whole-game speed (Celeste-style assist): 0.5 to 1. */
  gameSpeed: number;
}

const KEY = 'last_stitch_settings_v1';
const DEFAULTS: Settings = {
  vibration: true,
  reduceMotion: false,
  bigTouch: false,
  leftHanded: false,
  actionPrompts: true,
  quality: 'auto',
  difficulty: 'cozy',
  gameSpeed: 1
};

export const settings: Settings = { ...DEFAULTS };
const listeners = new Set<() => void>();

try {
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
} catch {
  /* corrupt value: keep defaults */
}
if (settings.difficulty !== 'cozy' && settings.difficulty !== 'classic' && settings.difficulty !== 'hard') {
  settings.difficulty = 'classic';
}
if (typeof settings.gameSpeed !== 'number' || !(settings.gameSpeed >= 0.5 && settings.gameSpeed <= 1)) {
  settings.gameSpeed = 1;
}
if (typeof settings.actionPrompts !== 'boolean') {
  settings.actionPrompts = true;
}

/** Mirrors the toggles onto <html> classes that the stylesheet reads. */
export function applySettings(): void {
  const c = document.documentElement.classList;
  c.toggle('big-touch', settings.bigTouch);
  c.toggle('lefty', settings.leftHanded);
  c.toggle('reduce-motion', settings.reduceMotion);
}

export function updateSettings(patch: Partial<Settings>): void {
  Object.assign(settings, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage may be full or blocked */
  }
  applySettings();
  for (const fn of listeners) fn();
}

export const onSettingsChange = (fn: () => void): void => {
  listeners.add(fn);
};

applySettings();

/** The quality tier auto-quality last settled on (remembered between visits). */
const TIER_KEY = 'last_stitch_tier_v1';
export const loadAutoTier = (): 'high' | 'medium' | 'low' | null => {
  const v = localStorage.getItem(TIER_KEY);
  return v === 'high' || v === 'medium' || v === 'low' ? v : null;
};
export const saveAutoTier = (t: 'high' | 'medium' | 'low'): void => {
  try {
    localStorage.setItem(TIER_KEY, t);
  } catch {
    /* ignore */
  }
};
