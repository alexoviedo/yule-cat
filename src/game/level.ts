/**
 * The night's layout, rebuilt from a seed every night ("Last Stitch").
 *
 * A night is three stops; each stop is a road chase (short chunks shuffled by
 * the seed) that ends at a farm door. Everything is measured in metres of
 * "distance run" (d). Sigga runs toward higher d, drawn toward the LEFT of the
 * screen (world x = -d), so the Cat chases from the right, like the reference.
 */
import { rng } from '../paint/brush';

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

// The arrays below are filled in place by buildNight(), so imports stay live.
/** Fences must be jumped; racks (fish-drying racks) must be slid under. */
export const OBSTACLES: Obstacle[] = [];
/** Turf roofs: the high route, with more wool. */
export const PLATFORMS: Platform[] = [];
/** Ice: slide on it for a big speed boost; running on it is slippery and slow. */
export const ICE: Span[] = [];
export const WOOL: Wool[] = [];
export const PHASES: Phase[] = [];
/** The old hide-and-seek beat is not part of Last Stitch: the zone is unreachable. */
export const HIDE = { trigger: Infinity, hay: [] as number[], end: Infinity };

export interface Stop {
  index: number;
  roadStart: number;
  /** The farm door. Reaching farmD - 3 starts the farm stop. */
  farmD: number;
  child: string;
}
export const STOPS: Stop[] = [];
export const NIGHT = { seed: 1, length: 0 };

/** Road chunks: [kind, offset] obstacles, optional roof and ice, and the chunk length. */
interface Chunk {
  len: number;
  obs: Array<[Obstacle['kind'], number]>;
  roof?: [number, number, number];
  ice?: [number, number];
}
const CHUNKS: Chunk[] = [
  { len: 78, obs: [['fence', 12], ['fence', 44], ['rack', 66]] },
  { len: 76, obs: [['fence', 10], ['rack', 64]], ice: [24, 48] },
  { len: 88, obs: [['fence', 50], ['rack', 68], ['fence', 81]], roof: [10, 34, 1.7] },
  { len: 74, obs: [['fence', 10], ['rack', 30], ['fence', 46], ['rack', 60]] },
  { len: 72, obs: [['rack', 46], ['fence', 60]], roof: [10, 35, 1.8] },
  { len: 84, obs: [['fence', 8], ['fence', 22], ['rack', 36]], ice: [52, 76] },
  { len: 70, obs: [['fence', 14], ['rack', 27], ['fence', 40], ['fence', 58]] },
];

const STOP_PHASES: Array<Omit<Phase, 'd0'>> = [
  { catSpeed: 8.4, leash: 10, interval: [2.6, 4.0], attacks: ['swipe', 'bite'] },
  { catSpeed: 8.5, leash: 9, interval: [2.3, 3.6], attacks: ['swipe', 'bite', 'pounce'] },
  { catSpeed: 8.6, leash: 8, interval: [2.0, 3.2], attacks: ['swipe', 'bite', 'pounce', 'gust'] },
];

const CHILDREN = ['Anna', 'Óli', 'Gunna', 'Stína', 'Palli', 'Dísa'];
export const CHUNKS_PER_ROAD = 3;

/** Lays out a whole night from a seed. */
export function buildNight(seed: number) {
  const r = rng(seed * 7919 + 13);
  NIGHT.seed = seed;
  for (const arr of [OBSTACLES, PLATFORMS, ICE, WOOL, PHASES, STOPS] as unknown[][]) arr.length = 0;
  const order = CHUNKS.map((_, i) => i).sort(() => r() - 0.5);
  const names = CHILDREN.slice().sort(() => r() - 0.5);
  let d = 0;
  let next = 0;
  for (let k = 0; k < 3; k++) {
    const roadStart = d;
    PHASES.push({ d0: k === 0 ? -100 : roadStart, ...STOP_PHASES[k] });
    d += 18; // runway
    for (let c = 0; c < CHUNKS_PER_ROAD; c++) {
      const ch = CHUNKS[order[next++ % order.length]];
      for (const [kind, off] of ch.obs) OBSTACLES.push({ kind, d: d + off });
      if (ch.roof) PLATFORMS.push({ d0: d + ch.roof[0], d1: d + ch.roof[1], top: ch.roof[2] });
      if (ch.ice) ICE.push({ d0: d + ch.ice[0], d1: d + ch.ice[1] });
      d += ch.len;
    }
    const farmD = d + 14;
    STOPS.push({ index: k, roadStart, farmD, child: names[k] });
    d = farmD + 8;
  }
  NIGHT.length = d;
  buildWool();
}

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

function buildWool() {
  const blocked = (d: number) =>
    OBSTACLES.some((o) => Math.abs(o.d - d) < 3) ||
    PLATFORMS.some((p) => d > p.d0 - 2 && d < p.d1 + 2) ||
    STOPS.some((s) => d > s.farmD - 16 && d < s.farmD + 10);
  // Ground wool every ~14 m, skipping obstacles and farms.
  for (let d = 18; d < NIGHT.length - 10; d += 14) if (!blocked(d)) WOOL.push({ d, y: 0.7 });
  // Above every fence: grab it at the top of your jump (risky, rewarding).
  for (const o of OBSTACLES) if (o.kind === 'fence') WOOL.push({ d: o.d, y: 2.0 });
  // Rooftops are rich.
  for (const p of PLATFORMS) for (let d = p.d0 + 3; d < p.d1 - 1; d += 4) WOOL.push({ d, y: p.top + 0.7 });
  WOOL.sort((a, b) => a.d - b.d);
}

buildNight(1);
