import type { ObstacleKind, RoadObstacle, WoolPickup } from '../types';

interface ChunkBlueprint {
  name: string;
  length: number;
  minStop: number;
  obstacles: Array<{
    kind: ObstacleKind;
    dx: number;
    width: number;
    height: number;
    y: number;
  }>;
  pickups: Array<{
    dx: number;
    y: number;
    value: number;
    highRoute?: boolean;
  }>;
}

/**
 * Hand-authored road chunks shuffled each stop so every Christmas Eve night feels
 * fresh, rhythmic, and fair (with high wool routes for Mittens & doors for Hurðaskellir).
 */
const CHUNK_LIBRARY: ChunkBlueprint[] = [
  {
    name: 'Snowdrift Fence',
    length: 26,
    minStop: 1,
    obstacles: [
      { kind: 'fence', dx: 11, width: 1.75, height: 1.25, y: 0 },
      { kind: 'snow_drift', dx: 20, width: 2.2, height: 0.75, y: 0 }
    ],
    pickups: [
      { dx: 7, y: 1.0, value: 1 },
      { dx: 11, y: 2.4, value: 1 },
      { dx: 17, y: 1.0, value: 1 }
    ]
  },
  {
    name: 'Low Barn Eaves',
    length: 28,
    minStop: 1,
    obstacles: [
      { kind: 'eaves', dx: 12, width: 3.1, height: 1.4, y: 1.28 },
      { kind: 'fence', dx: 23, width: 1.75, height: 1.2, y: 0 }
    ],
    pickups: [
      { dx: 12, y: 0.65, value: 1 },
      { dx: 18, y: 1.05, value: 1 },
      { dx: 23, y: 2.35, value: 1 }
    ]
  },
  {
    name: 'Turf Shed Roof',
    length: 30,
    minStop: 1,
    obstacles: [
      { kind: 'roof_ledge', dx: 14, width: 4.8, height: 1.65, y: 0 },
      { kind: 'fence', dx: 25, width: 1.75, height: 1.25, y: 0 }
    ],
    pickups: [
      { dx: 12.5, y: 2.55, value: 2, highRoute: true },
      { dx: 15.5, y: 2.55, value: 2, highRoute: true },
      { dx: 20, y: 1.05, value: 1 }
    ]
  },
  {
    name: 'Frozen Mill Gate',
    length: 28,
    minStop: 1,
    obstacles: [
      { kind: 'barn_door', dx: 13, width: 1.6, height: 2.6, y: 0 },
      { kind: 'eaves', dx: 22, width: 2.8, height: 1.35, y: 1.28 }
    ],
    pickups: [
      { dx: 9, y: 1.1, value: 1 },
      { dx: 15.5, y: 1.1, value: 1 },
      { dx: 22, y: 0.65, value: 1 }
    ]
  },
  {
    name: 'Wool Line Sprint',
    length: 26,
    minStop: 1,
    obstacles: [{ kind: 'snow_drift', dx: 14, width: 2.4, height: 0.75, y: 0 }],
    pickups: [
      { dx: 7, y: 1.05, value: 1 },
      { dx: 11, y: 1.65, value: 1 },
      { dx: 14, y: 2.1, value: 1 },
      { dx: 19, y: 1.05, value: 1 }
    ]
  },
  {
    name: 'Double Timber Hurdle',
    length: 30,
    minStop: 2,
    obstacles: [
      { kind: 'fence', dx: 10, width: 1.75, height: 1.25, y: 0 },
      { kind: 'eaves', dx: 20, width: 3.1, height: 1.35, y: 1.28 },
      { kind: 'barn_door', dx: 27, width: 1.6, height: 2.6, y: 0 }
    ],
    pickups: [
      { dx: 10, y: 2.45, value: 1 },
      { dx: 20, y: 0.65, value: 1 },
      { dx: 25, y: 1.1, value: 1 }
    ]
  },
  {
    name: 'Icicle Overpass',
    length: 30,
    minStop: 2,
    obstacles: [
      { kind: 'roof_ledge', dx: 12, width: 4.8, height: 1.65, y: 0 },
      { kind: 'eaves', dx: 23, width: 3.2, height: 1.35, y: 1.28 }
    ],
    pickups: [
      { dx: 11, y: 2.55, value: 2, highRoute: true },
      { dx: 14, y: 2.55, value: 2, highRoute: true },
      { dx: 23, y: 0.65, value: 1 }
    ]
  },
  {
    name: 'Slam-Door Alley',
    length: 28,
    minStop: 1,
    obstacles: [
      { kind: 'fence', dx: 9, width: 1.75, height: 1.2, y: 0 },
      { kind: 'barn_door', dx: 18, width: 1.6, height: 2.6, y: 0 },
      { kind: 'snow_drift', dx: 24, width: 2.1, height: 0.72, y: 0 }
    ],
    pickups: [
      { dx: 14, y: 1.1, value: 1 },
      { dx: 21, y: 1.1, value: 1 }
    ]
  }
];

export class RoadChunkSpawner {
  private nextId = 1;
  private cursorX = 18;
  private deck: ChunkBlueprint[] = [];
  private rng: () => number;

  constructor(rng: () => number) {
    this.rng = rng;
  }

  public reset(startX: number): void {
    this.cursorX = startX + 16;
    this.deck = [];
  }

  public fillAhead(
    playerX: number,
    stopIndex: number,
    obstacles: RoadObstacle[],
    pickups: WoolPickup[]
  ): void {
    while (this.cursorX < playerX + 64) {
      if (this.deck.length === 0) {
        this.deck = CHUNK_LIBRARY.filter((c) => c.minStop <= stopIndex);
        // Fisher-Yates shuffle
        for (let i = this.deck.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          const tmp = this.deck[i];
          this.deck[i] = this.deck[j];
          this.deck[j] = tmp;
        }
      }
      const chunk = this.deck.pop()!;
      const baseX = this.cursorX;

      for (const o of chunk.obstacles) {
        obstacles.push({
          id: this.nextId++,
          kind: o.kind,
          x: baseX + o.dx,
          width: o.width,
          height: o.height,
          y: o.y,
          triggered: false,
          slammed: false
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

      this.cursorX += chunk.length;
    }

    // Prune entities far behind Sigga
    while (obstacles.length > 0 && obstacles[0].x < playerX - 24) {
      obstacles.shift();
    }
    while (pickups.length > 0 && pickups[0].x < playerX - 20) {
      pickups.shift();
    }
  }
}
