/**
 * Night 1 chase prototype layout.
 *
 * Everything is measured in metres of "distance run" (d). Sigga runs toward
 * higher d, which is drawn toward the LEFT of the screen (world x = -d), so the
 * Cat chases from the right, like the reference art.
 */

export type AttackKind = 'swipe' | 'bite' | 'pounce' | 'gust';

export interface Obstacle {
  kind: 'fence' | 'rack';
  d: number;
}

export interface Platform {
  d0: number;
  d1: number;
  top: number;
}

export interface Span {
  d0: number;
  d1: number;
}

export interface Wool {
  d: number;
  y: number;
}

export interface Phase {
  d0: number;
  /** Base chase speed in m/s. Sigga's top running speed is 8.8. */
  catSpeed: number;
  /** The distance behind Sigga the Cat tries to hold. Smaller = more pressure. */
  leash: number;
  /** Seconds between attacks: [min, max]. */
  interval: [number, number];
  attacks: AttackKind[];
}

export const RUN_SPEED = 8.8;
export const FINISH = 720;

/** Fences must be jumped; racks (fish-drying racks) must be slid under. */
export const OBSTACLES: Obstacle[] = [
  { kind: 'fence', d: 40 },
  { kind: 'fence', d: 72 },
  { kind: 'rack', d: 96 },
  { kind: 'fence', d: 122 },
  { kind: 'rack', d: 176 },
  { kind: 'fence', d: 232 },
  { kind: 'rack', d: 250 },
  { kind: 'fence', d: 263 },
  { kind: 'fence', d: 314 },
  { kind: 'fence', d: 420 },
  { kind: 'rack', d: 440 },
  { kind: 'fence', d: 494 },
  { kind: 'rack', d: 506 },
  { kind: 'fence', d: 566 },
  { kind: 'rack', d: 616 },
  { kind: 'fence', d: 632 },
  { kind: 'fence', d: 646 },
  { kind: 'rack', d: 660 },
  { kind: 'fence', d: 706 },
];

/** Turf roofs: the high route, with more wool. */
export const PLATFORMS: Platform[] = [
  // Sigga's full jump reaches about 2.26 m, so roofs stay at or below 1.9 m.
  { d0: 190, d1: 214, top: 1.7 },
  { d0: 455, d1: 480, top: 1.7 },
  { d0: 580, d1: 600, top: 1.9 },
];

/** Ice: slide on it for a big speed boost; running on it is slippery and slow. */
export const ICE: Span[] = [
  { d0: 136, d1: 160 },
  { d0: 276, d1: 300 },
  { d0: 520, d1: 550 },
  { d0: 670, d1: 695 },
];

/** The hide-and-seek beat in the middle of the night. */
export const HIDE = {
  /** The blizzard whites out and the Cat loses sight of Sigga. */
  trigger: 326,
  hay: [348, 366],
  /** Past this point the chase resumes no matter what. */
  end: 398,
};

export const CHECKPOINTS = [0, 162, 326, 400, 560];

export const PHASES: Phase[] = [
  { d0: -100, catSpeed: 8.4, leash: 10, interval: [2.8, 4.2], attacks: ['swipe', 'bite'] },
  { d0: 110, catSpeed: 8.5, leash: 9, interval: [2.4, 3.8], attacks: ['swipe', 'bite', 'pounce'] },
  { d0: 220, catSpeed: 8.6, leash: 8.5, interval: [2.2, 3.4], attacks: ['swipe', 'bite', 'pounce', 'gust'] },
  { d0: 400, catSpeed: 8.6, leash: 8, interval: [1.9, 3.0], attacks: ['swipe', 'bite', 'pounce', 'gust'] },
  { d0: 600, catSpeed: 8.7, leash: 7, interval: [1.6, 2.6], attacks: ['swipe', 'bite', 'pounce', 'gust'] },
];

export function phaseAt(d: number): Phase {
  let p = PHASES[0];
  for (const ph of PHASES) if (d >= ph.d0) p = ph;
  return p;
}

export function onIce(d: number): boolean {
  return ICE.some((s) => d >= s.d0 && d <= s.d1);
}

export function inHideZone(d: number): boolean {
  return d >= HIDE.trigger && d < HIDE.end;
}

function buildWool(): Wool[] {
  const wool: Wool[] = [];
  const blocked = (d: number) =>
    OBSTACLES.some((o) => Math.abs(o.d - d) < 3) || PLATFORMS.some((p) => d > p.d0 - 2 && d < p.d1 + 2);

  // Ground wool every ~14 m, skipping obstacles and the hide section.
  for (let d = 18; d < FINISH - 10; d += 14) {
    if (!blocked(d) && !inHideZone(d)) wool.push({ d, y: 0.7 });
  }
  // Above every fence: grab it at the top of your jump (risky, rewarding).
  for (const o of OBSTACLES) if (o.kind === 'fence') wool.push({ d: o.d, y: 2.0 });
  // Rooftops are rich.
  for (const p of PLATFORMS) {
    for (let d = p.d0 + 3; d < p.d1 - 1; d += 4) wool.push({ d, y: p.top + 0.7 });
  }
  return wool.sort((a, b) => a.d - b.d);
}

export const WOOL: Wool[] = buildWool();
