import { DIFFICULTY_CONFIGS, SIM_CONFIG } from './config';
import type { Difficulty, RoadObstacle } from '../types';
import type { DifficultyConfig } from './config';

/**
 * One source of truth for "when must the player press?". The simulation's hit rules, the on-screen cue
 * (ring, bar, button glow) and the autopilot all use these functions, so what the HUD shows is exactly
 * what the physics will accept.
 */

export const PLAYER_HALF_W = 0.44;

export type PressKind = 'jump' | 'slide';

/** Half the length (world units) of the stretch where an obstacle can actually hurt Sigga. */
export function hitReach(obs: Pick<RoadObstacle, 'width'>, diff: Difficulty, hitboxScale = 1): number {
  return (obs.width * 0.46 + PLAYER_HALF_W * hitboxScale) * DIFFICULTY_CONFIGS[diff].hitReach;
}

/** Height Sigga's feet must be above to clear a jump obstacle, or null when jumping does not clear it. */
export function clearHeight(obs: Pick<RoadObstacle, 'kind' | 'height'>, diff: Difficulty): number | null {
  const k = DIFFICULTY_CONFIGS[diff].clearScale;
  switch (obs.kind) {
    case 'fence':
    case 'snowball':
    case 'log_sled':
      return obs.height * 0.78 * k;
    case 'snow_drift':
      return 0.42 * k;
    case 'frozen_stream':
      return 0.3;
    default:
      return null;
  }
}

/** Which button the obstacle asks for. */
export function pressKindFor(kind: RoadObstacle['kind'], _hasSocks = false): PressKind | null {
  switch (kind) {
    // Things low on the ground you leap over; things overhead you duck under.
    case 'fence':
    case 'snowball':
    case 'log_sled':
    case 'snow_drift':
    case 'frozen_stream':
      return 'jump';
    case 'eaves':
    case 'pine_branch':
      return 'slide';
    default:
      return null;
  }
}

export function slideDuration(diff: Difficulty | DifficultyConfig, hasSocks: boolean): number {
  const cfg = typeof diff === 'string' ? DIFFICULTY_CONFIGS[diff] : diff;
  return (
    SIM_CONFIG.baseSlideDuration +
    cfg.slideDurationBonus +
    (hasSocks ? SIM_CONFIG.socksSlideDurationBonus : 0)
  );
}

/** Seconds, counted from now, between which pressing the button is guaranteed to get Sigga past. */
export interface PressWindow {
  open: number;
  close: number;
}

/** First and last moment (seconds after take-off) Sigga's feet are above `y`. */
function airSpan(y: number): { t1: number; t2: number } | null {
  const jv = SIM_CONFIG.jumpVelocity;
  const g = SIM_CONFIG.gravity;
  const disc = jv * jv - 2 * g * y;
  if (disc <= 0) return null;
  const r = Math.sqrt(disc);
  return { t1: (jv - r) / g, t2: (jv + r) / g };
}

export function obstacleWindow(
  obs: Pick<RoadObstacle, 'kind' | 'x' | 'width' | 'height' | 'vx'>,
  playerX: number,
  speed: number,
  diff: Difficulty,
  press: PressKind,
  hasSocks: boolean,
  hitboxScale = 1
): PressWindow | null {
  const closing = Math.max(3, speed) - (obs.vx ?? 0); // a snowball rolling toward Sigga adds to the closing speed
  const dist = obs.x - playerX;
  const reach = hitReach(obs, diff, hitboxScale);
  const tEntry = (dist - reach) / closing;
  const tExit = (dist + reach) / closing;
  if (press === 'jump') {
    const y = clearHeight(obs, diff);
    if (y === null) return null;
    const span = airSpan(y);
    if (!span) return null;
    const open = tExit - span.t2;
    const close = tEntry - span.t1;
    return open <= close ? { open, close } : { open: (open + close) / 2, close: (open + close) / 2 };
  }
  const dur = slideDuration(diff, hasSocks);
  const open = tExit - dur;
  const close = tEntry - 0.03;
  return open <= close ? { open, close } : { open: close, close };
}

/** Cat attacks: seconds before the strike at which the button press starts to count. */
export function attackOpenOffset(type: 'swipe' | 'bite' | 'gust', diff: Difficulty | DifficultyConfig, hasSocks: boolean): number {
  if (type === 'swipe') {
    const span = airSpan(0.85);
    return span ? span.t2 * 0.92 : 0.65;
  }
  if (type === 'bite') return Math.max(0.5, slideDuration(diff, hasSocks) - 0.08);
  return 0.65; // gust: hold slide through the gale
}
