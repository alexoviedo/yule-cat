import type { ObstacleKind, RoadObstacle, SetPieceKind, WoolPickup } from '../types';

export type ChunkTheme = 'any' | 'village' | 'birch' | 'fell';

interface ChunkObstacle {
  kind: ObstacleKind;
  dx: number;
  width: number;
  height: number;
  y: number;
  vx?: number;
}

interface ChunkPickup {
  dx: number;
  y: number;
  value: number;
  highRoute?: boolean;
}

interface ChunkBlueprint {
  name: string;
  length: number;
  minStop: number;
  theme: ChunkTheme;
  /** 1 = gentle, 2 = medium, 3 = busy. Used to ease stops in. */
  difficulty: 1 | 2 | 3;
  /** Safe for the head-on midnight corridor (only uses obstacle kinds it can draw). */
  midnightOk: boolean;
  obstacles: ChunkObstacle[];
  pickups: ChunkPickup[];
}

const ob = (
  kind: ObstacleKind,
  dx: number,
  width: number,
  height: number,
  y = 0,
  vx?: number
): ChunkObstacle => ({ kind, dx, width, height, y, vx });
const pk = (dx: number, y: number, value = 1, highRoute = false): ChunkPickup => ({
  dx,
  y,
  value,
  highRoute
});

const FENCE = (dx: number) => ob('fence', dx, 1.75, 1.25);
const DRIFT = (dx: number) => ob('snow_drift', dx, 2.2, 0.75);
const EAVES = (dx: number) => ob('eaves', dx, 3.1, 1.4, 1.28);
const STREAM = (dx: number, w = 4.2) => ob('frozen_stream', dx, w, 0.12);
const SNOWBALL = (dx: number) => ob('snowball', dx, 1.5, 1.05, 0, -3.2);
const SHEEP = (dx: number) => ob('sheep', dx, 1.7, 0.95, 0, 0.9);
const LOG = (dx: number) => ob('log_sled', dx, 2.1, 1.1);
const BRANCH = (dx: number) => ob('pine_branch', dx, 2.8, 1.35, 1.28);

/**
 * Hand-authored road chunks. Each stop draws a shuffled deck from its theme (plus 'any'), so a
 * chunk never repeats within a stop, and every stop plays differently:
 *   Stop 1 = village at dusk, Stop 2 = birch forest, Stop 3 = open fell in a blizzard.
 * Obstacles are spaced at least ~8 units apart so every one has a readable, fair answer.
 */
const CHUNK_LIBRARY: ChunkBlueprint[] = [
  // ---- Shared ------------------------------------------------------------------------------
  {
    name: 'Snowdrift Fence', length: 26, minStop: 1, theme: 'any', difficulty: 1, midnightOk: true,
    obstacles: [FENCE(11), DRIFT(20)],
    pickups: [pk(7, 1.0), pk(11, 2.4), pk(17, 1.0)]
  },
  {
    name: 'Wool Line Sprint', length: 26, minStop: 1, theme: 'any', difficulty: 1, midnightOk: true,
    obstacles: [ob('snow_drift', 14, 2.4, 0.75)],
    pickups: [pk(7, 1.05), pk(11, 1.65), pk(14, 2.1), pk(19, 1.05)]
  },
  {
    name: 'Double Timber Hurdle', length: 30, minStop: 2, theme: 'any', difficulty: 2, midnightOk: true,
    obstacles: [FENCE(10), ob('eaves', 20, 3.1, 1.35, 1.28), ob('barn_door', 27, 1.6, 2.6)],
    pickups: [pk(10, 2.45), pk(20, 0.65), pk(25, 1.1)]
  },
  {
    name: 'Slam-Door Alley', length: 28, minStop: 1, theme: 'any', difficulty: 1, midnightOk: true,
    obstacles: [ob('fence', 9, 1.75, 1.2), ob('barn_door', 18, 1.6, 2.6), ob('snow_drift', 24, 2.1, 0.72)],
    pickups: [pk(14, 1.1), pk(21, 1.1)]
  },

  // ---- Village at dusk (stop 1, also fair game at stops 2 and 3 only via 'any') ---------------
  {
    name: 'Low Barn Eaves', length: 28, minStop: 1, theme: 'village', difficulty: 1, midnightOk: true,
    obstacles: [ob('eaves', 12, 3.1, 1.4, 1.28), ob('fence', 23, 1.75, 1.2)],
    pickups: [pk(12, 0.65), pk(18, 1.05), pk(23, 2.35)]
  },
  {
    name: 'Turf Shed Roof', length: 30, minStop: 1, theme: 'village', difficulty: 1, midnightOk: true,
    obstacles: [ob('roof_ledge', 14, 4.8, 1.65), FENCE(25)],
    pickups: [pk(12.5, 2.55, 2, true), pk(15.5, 2.55, 2, true), pk(20, 1.05)]
  },
  {
    name: 'Frozen Mill Gate', length: 28, minStop: 1, theme: 'village', difficulty: 2, midnightOk: true,
    obstacles: [ob('barn_door', 13, 1.6, 2.6), ob('eaves', 22, 2.8, 1.35, 1.28)],
    pickups: [pk(9, 1.1), pk(15.5, 1.1), pk(22, 0.65)]
  },
  {
    name: 'Icicle Overpass', length: 30, minStop: 1, theme: 'village', difficulty: 2, midnightOk: true,
    obstacles: [ob('roof_ledge', 12, 4.8, 1.65), ob('eaves', 23, 3.2, 1.35, 1.28)],
    pickups: [pk(11, 2.55, 2, true), pk(14, 2.55, 2, true), pk(23, 0.65)]
  },
  {
    name: 'Sheep Pen Crossing', length: 28, minStop: 1, theme: 'village', difficulty: 1, midnightOk: false,
    obstacles: [SHEEP(12), FENCE(23)],
    pickups: [pk(9, 1.05), pk(12, 2.0), pk(18, 1.05)]
  },
  {
    name: 'Frozen Pond Edge', length: 30, minStop: 1, theme: 'village', difficulty: 2, midnightOk: false,
    obstacles: [STREAM(12), FENCE(24)],
    pickups: [pk(9, 1.05), pk(12, 0.55), pk(17, 0.55), pk(24, 2.4)]
  },
  {
    name: 'Rolling Drift', length: 30, minStop: 1, theme: 'village', difficulty: 2, midnightOk: false,
    obstacles: [SNOWBALL(14), EAVES(25)],
    pickups: [pk(10, 1.05), pk(14, 2.3), pk(25, 0.65)]
  },
  {
    name: 'Cart Track', length: 28, minStop: 1, theme: 'village', difficulty: 1, midnightOk: false,
    obstacles: [LOG(11), ob('eaves', 22, 3.1, 1.4, 1.28)],
    pickups: [pk(11, 2.4), pk(17, 1.05), pk(22, 0.65)]
  },
  {
    name: 'Hay Wagon Lane', length: 30, minStop: 1, theme: 'village', difficulty: 2, midnightOk: false,
    obstacles: [LOG(10), SHEEP(20), DRIFT(27)],
    pickups: [pk(10, 2.4), pk(16, 1.05), pk(27, 1.8)]
  },

  // ---- Birch forest at night (stop 2) --------------------------------------------------------
  {
    name: 'Fallen Birch', length: 28, minStop: 2, theme: 'birch', difficulty: 1, midnightOk: false,
    obstacles: [LOG(11), BRANCH(22)],
    pickups: [pk(11, 2.4), pk(17, 1.05), pk(22, 0.65)]
  },
  {
    name: 'Branch Tunnel', length: 32, minStop: 2, theme: 'birch', difficulty: 2, midnightOk: false,
    obstacles: [BRANCH(10), BRANCH(20), SNOWBALL(29)],
    pickups: [pk(10, 0.65), pk(20, 0.65), pk(29, 2.2)]
  },
  {
    name: 'Frozen Brook', length: 30, minStop: 2, theme: 'birch', difficulty: 2, midnightOk: false,
    obstacles: [STREAM(11), LOG(24)],
    pickups: [pk(11, 0.55), pk(16, 1.05), pk(24, 2.4)]
  },
  {
    name: 'Rolling Birch Run', length: 34, minStop: 2, theme: 'birch', difficulty: 3, midnightOk: false,
    obstacles: [SNOWBALL(11), SNOWBALL(23), BRANCH(31)],
    pickups: [pk(11, 2.3), pk(23, 2.3), pk(31, 0.65)]
  },
  {
    name: 'Sheep in the Wood', length: 30, minStop: 2, theme: 'birch', difficulty: 1, midnightOk: false,
    obstacles: [SHEEP(11), BRANCH(23)],
    pickups: [pk(8, 1.05), pk(11, 2.0), pk(23, 0.65)]
  },
  {
    name: 'Stump Hop', length: 28, minStop: 2, theme: 'birch', difficulty: 1, midnightOk: false,
    obstacles: [LOG(10), FENCE(19), BRANCH(27)],
    pickups: [pk(10, 2.4), pk(19, 2.4), pk(27, 0.65)]
  },
  {
    name: 'Lantern Glade', length: 32, minStop: 2, theme: 'birch', difficulty: 2, midnightOk: false,
    obstacles: [STREAM(10, 3.6), BRANCH(22)],
    pickups: [pk(10, 0.55), pk(16, 1.05, 2), pk(22, 0.65)]
  },
  {
    name: 'Twin Logs', length: 30, minStop: 2, theme: 'birch', difficulty: 2, midnightOk: false,
    obstacles: [LOG(10), SNOWBALL(21)],
    pickups: [pk(10, 2.4), pk(21, 2.3), pk(26, 1.05)]
  },
  {
    name: 'Thicket Weave', length: 36, minStop: 2, theme: 'birch', difficulty: 3, midnightOk: false,
    obstacles: [BRANCH(10), LOG(19), SNOWBALL(28), BRANCH(35)],
    pickups: [pk(10, 0.65), pk(19, 2.4), pk(28, 2.3)]
  },
  {
    name: 'Deer Track', length: 26, minStop: 2, theme: 'birch', difficulty: 1, midnightOk: false,
    obstacles: [ob('snow_drift', 16, 2.2, 0.75)],
    pickups: [pk(7, 1.05), pk(10, 1.6), pk(13, 2.1), pk(16, 2.2), pk(20, 1.05)]
  },

  // ---- Open fell in a blizzard (stop 3) ------------------------------------------------------
  {
    name: 'Wind Ridge', length: 30, minStop: 3, theme: 'fell', difficulty: 2, midnightOk: false,
    obstacles: [SNOWBALL(11), STREAM(23)],
    pickups: [pk(11, 2.3), pk(23, 0.55), pk(28, 1.05)]
  },
  {
    name: 'Blizzard Drifts', length: 32, minStop: 3, theme: 'fell', difficulty: 2, midnightOk: false,
    obstacles: [DRIFT(10), DRIFT(19), FENCE(28)],
    pickups: [pk(10, 1.8), pk(19, 1.8), pk(28, 2.4)]
  },
  {
    name: 'Frozen Lake Crossing', length: 34, minStop: 3, theme: 'fell', difficulty: 2, midnightOk: false,
    obstacles: [STREAM(12, 6.0), LOG(26)],
    pickups: [pk(10, 0.55), pk(14, 0.55), pk(18, 0.55), pk(26, 2.4)]
  },
  {
    name: 'Cairn Run', length: 30, minStop: 3, theme: 'fell', difficulty: 2, midnightOk: false,
    obstacles: [LOG(10), SNOWBALL(21)],
    pickups: [pk(10, 2.4), pk(21, 2.3), pk(27, 1.05)]
  },
  {
    name: 'Whiteout Gap', length: 32, minStop: 3, theme: 'fell', difficulty: 3, midnightOk: false,
    obstacles: [FENCE(10), BRANCH(19), LOG(28)],
    pickups: [pk(10, 2.4), pk(19, 0.65), pk(28, 2.4)]
  },
  {
    name: 'Sheepfold Wall', length: 28, minStop: 3, theme: 'fell', difficulty: 1, midnightOk: false,
    obstacles: [SHEEP(11), FENCE(22)],
    pickups: [pk(8, 1.05), pk(11, 2.0), pk(22, 2.4)]
  },
  {
    name: 'Glide Ridge', length: 30, minStop: 3, theme: 'fell', difficulty: 1, midnightOk: false,
    obstacles: [DRIFT(14)],
    // High wool arc: a scarf glide on a gust (or a double jump) reaches the top row
    pickups: [pk(8, 1.05), pk(11, 2.1), pk(14, 3.0, 2, true), pk(17, 3.0, 2, true), pk(20, 2.1), pk(24, 1.05)]
  },
  {
    name: 'Avalanche Roll', length: 34, minStop: 3, theme: 'fell', difficulty: 3, midnightOk: false,
    obstacles: [SNOWBALL(10), SNOWBALL(21), DRIFT(31)],
    pickups: [pk(10, 2.3), pk(21, 2.3), pk(31, 1.8)]
  },
  {
    name: 'Rime Steps', length: 34, minStop: 3, theme: 'fell', difficulty: 3, midnightOk: false,
    obstacles: [STREAM(10, 3.6), DRIFT(21), LOG(30)],
    pickups: [pk(10, 0.55), pk(21, 1.8), pk(30, 2.4)]
  },
  {
    name: 'Sled Track', length: 30, minStop: 3, theme: 'fell', difficulty: 2, midnightOk: false,
    obstacles: [LOG(11), LOG(22)],
    pickups: [pk(11, 2.4), pk(17, 1.05), pk(22, 2.4)]
  }
];

/** Number of chunks in the library (exported for tests / balance reports). */
export const CHUNK_COUNT = CHUNK_LIBRARY.length;

export function themeForStop(stopIndex: number): ChunkTheme {
  if (stopIndex === 2) return 'birch';
  if (stopIndex === 3) return 'fell';
  return 'village';
}

/** Set-piece segment recorded by the spawner so the simulation can react to it. */
export interface SetPieceSegment {
  kind: SetPieceKind;
  startX: number;
  endX: number;
}

function buildSetPieceChunk(kind: SetPieceKind): ChunkBlueprint {
  switch (kind) {
    case 'plank_bridge':
      return {
        name: 'Collapsing Plank Bridge', length: 40, minStop: 1, theme: 'any', difficulty: 2, midnightOk: false,
        obstacles: [ob('plank_bridge', 18, 14, 0.2), FENCE(34)],
        pickups: [pk(14, 1.1), pk(17, 1.1), pk(20, 1.1), pk(23, 1.1), pk(26, 1.1), pk(34, 2.4)]
      };
    case 'sled_ride':
      return {
        name: 'Downhill Sled Ride', length: 44, minStop: 1, theme: 'any', difficulty: 2, midnightOk: false,
        obstacles: [LOG(17), SNOWBALL(26), LOG(35)],
        pickups: [pk(12, 1.3), pk(17, 2.5), pk(22, 1.3), pk(26, 2.4), pk(31, 1.3), pk(35, 2.5), pk(40, 1.3)]
      };
    case 'rooftop_run':
      return {
        name: 'Rooftop Run', length: 40, minStop: 1, theme: 'any', difficulty: 2, midnightOk: false,
        obstacles: [ob('roof_ledge', 12, 4.8, 1.65), ob('roof_ledge', 22, 4.8, 1.65), FENCE(33)],
        pickups: [pk(11, 2.55, 2, true), pk(14, 2.55, 2, true), pk(21, 2.55, 2, true), pk(24, 2.55, 2, true), pk(33, 2.4)]
      };
    case 'barn_hide':
    default:
      return {
        name: 'Hide in the Barn', length: 32, minStop: 1, theme: 'any', difficulty: 1, midnightOk: false,
        obstacles: [],
        pickups: [pk(12, 1.1, 2), pk(14, 1.1, 2), pk(16, 1.1, 2)]
      };
  }
}

/** Segment (dx range) of each set piece within its chunk. */
const SET_PIECE_RANGE: Record<SetPieceKind, [number, number]> = {
  plank_bridge: [11, 25],
  sled_ride: [8, 40],
  rooftop_run: [8, 30],
  barn_hide: [10, 20]
};

/** Which button an obstacle asks for (null = no press needed). */
function pressButton(kind: ObstacleKind): 'J' | 'S' | null {
  switch (kind) {
    case 'fence':
    case 'snow_drift':
    case 'snowball':
    case 'log_sled':
      return 'J';
    case 'eaves':
    case 'pine_branch':
    case 'frozen_stream':
      return 'S';
    default:
      return null;
  }
}

export class RoadChunkSpawner {
  private nextId = 1;
  private cursorX = 18;
  private deck: ChunkBlueprint[] = [];
  private usedThisStop = new Set<string>();
  private placedChunks = 0;
  private pendingSetPiece: SetPieceKind | null = null;
  private rng: () => number;
  // Input-spacing rule: obstacles are only placed if the player has had time to finish the previous press
  private spaceSpeed = 8;
  private gapSame = 2;
  private gapDiff = 1.4;
  private lastEvent: { front: number; btn: 'J' | 'S' } | null = null;

  /** Called every frame: how fast Sigga runs and how many seconds each kind of press needs after the last one. */
  public setSpacing(speed: number, gapSame: number, gapDiff: number): void {
    this.spaceSpeed = Math.max(4, speed);
    this.gapSame = gapSame;
    this.gapDiff = gapDiff;
  }

  constructor(rng: () => number) {
    this.rng = rng;
  }

  public reset(startX: number): void {
    this.cursorX = startX + 16;
    this.deck = [];
    this.usedThisStop.clear();
    this.placedChunks = 0;
    this.pendingSetPiece = null;
    this.lastEvent = null;
  }

  /** Schedule a set piece to appear a few chunks into this stop. */
  public queueSetPiece(kind: SetPieceKind | null): void {
    this.pendingSetPiece = kind;
  }

  private buildDeck(stopIndex: number): ChunkBlueprint[] {
    const theme = themeForStop(stopIndex);
    const pool =
      stopIndex >= 4
        ? CHUNK_LIBRARY.filter((c) => c.midnightOk)
        : CHUNK_LIBRARY.filter(
            (c) => c.minStop <= stopIndex && (c.theme === 'any' || c.theme === theme)
          );
    // Never repeat a chunk within a stop: prefer chunks not yet used
    const fresh = pool.filter((c) => !this.usedThisStop.has(c.name));
    const deck = fresh.length > 0 ? fresh : pool;
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    // Ease in: the very first chunk of a stop is always a gentle one
    if (this.placedChunks === 0) {
      const gentle = deck.findIndex((c) => c.difficulty === 1);
      if (gentle >= 0) {
        const g = deck.splice(gentle, 1)[0];
        deck.push(g); // pop() takes from the end
      }
    }
    return deck;
  }

  public fillAhead(
    playerX: number,
    stopIndex: number,
    obstacles: RoadObstacle[],
    pickups: WoolPickup[],
    segments?: SetPieceSegment[]
  ): void {
    while (this.cursorX < playerX + 64) {
      let chunk: ChunkBlueprint;
      let setKind: SetPieceKind | null = null;
      if (this.pendingSetPiece && this.placedChunks >= 3 && stopIndex <= 3) {
        setKind = this.pendingSetPiece;
        this.pendingSetPiece = null;
        chunk = buildSetPieceChunk(setKind);
      } else {
        if (this.deck.length === 0) this.deck = this.buildDeck(stopIndex);
        chunk = this.deck.pop()!;
        this.usedThisStop.add(chunk.name);
      }
      const baseX = this.cursorX;

      const isSet = setKind !== null;
      for (const o of chunk.obstacles) {
        if (!isSet) {
          const btn = pressButton(o.kind);
          if (btn) {
            // Where Sigga actually meets it: obstacles that roll toward her (snowballs) arrive sooner
            const closing = o.vx && o.vx < 0 ? -o.vx : 0;
            const rawFront = baseX + o.dx - o.width * 0.5;
            const front = playerX + ((rawFront - playerX) * this.spaceSpeed) / (this.spaceSpeed + closing);
            const last = this.lastEvent;
            if (last) {
              const need = (last.btn === btn ? this.gapSame : this.gapDiff) * this.spaceSpeed;
              if (front - last.front < need) continue; // too soon after the last press: leave this one out
            }
            this.lastEvent = { front, btn };
          }
        }
        obstacles.push({
          id: this.nextId++,
          kind: o.kind,
          x: baseX + o.dx,
          width: o.width,
          height: o.height,
          y: o.y,
          triggered: false,
          slammed: false,
          vx: o.vx
        });
      }

      for (const p of chunk.pickups) {
        pickups.push({
          id: this.nextId++,
          x: baseX + p.dx,
          y: p.y,
          value: p.value,
          collected: false,
          highRoute: Boolean(p.highRoute)
        });
      }

      if (setKind && segments) {
        const [a, b] = SET_PIECE_RANGE[setKind];
        segments.push({ kind: setKind, startX: baseX + a, endX: baseX + b });
      }

      this.placedChunks += 1;
      this.cursorX += chunk.length;
    }

    // Prune entities far behind Sigga
    while (obstacles.length > 0 && obstacles[0].x < playerX - 24) {
      obstacles.shift();
    }
    while (pickups.length > 0 && pickups[0].x < playerX - 20) {
      pickups.shift();
    }
    if (segments) {
      while (segments.length > 0 && segments[0].endX < playerX - 30) segments.shift();
    }
  }
}
