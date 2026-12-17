import type {
  BoonDef,
  BoonId,
  CatAttackType,
  Difficulty,
  GarmentDef,
  GarmentId,
  LoomUpgradeDef,
  LoomUpgradeId
} from '../types';

export const GARMENTS: Record<GarmentId, GarmentDef> = {
  socks: {
    id: 'socks',
    name: 'Wool Socks',
    icelandic: 'Ullarsokkar',
    shortAbility: 'Longer, faster slide',
    description: 'Slide 45% faster and 40% further through snowdrifts and under barn eaves.',
    color: '#c84b31',
    accent: '#f0d8b0'
  },
  pompom_hat: {
    id: 'pompom_hat',
    name: 'Pompom Hat',
    icelandic: 'Skúfhúfa',
    shortAbility: 'Throws Cat decoy',
    description: 'Start with a knitted pompom decoy that auto-recharges; the Cat stops to bat it.',
    color: '#dc2638',
    accent: '#f4f7fa'
  },
  mittens: {
    id: 'mittens',
    name: 'Knit Mittens',
    icelandic: 'Vettlingar',
    shortAbility: 'Climb ledges & roofs',
    description: 'Grip snow-slick ledges and turf roofs to collect high wool skeins safely.',
    color: '#2c6e7a',
    accent: '#f2c14e'
  },
  scarf: {
    id: 'scarf',
    name: 'Long Scarf',
    icelandic: 'Trefill',
    shortAbility: 'Glide on gusts',
    description: 'Catch the Yule Cat’s icy gusts to glide forward instead of being blown back.',
    color: '#b83245',
    accent: '#e8b956'
  },
  sweater: {
    id: 'sweater',
    name: 'Lopapeysa Sweater',
    icelandic: 'Lopapeysa',
    shortAbility: 'Extra 4th heart',
    description: 'Thick Icelandic yoke wool grants a 4th Warmth Heart that shreds on a direct Cat strike.',
    color: '#8f332c',
    accent: '#e7d7bf'
  }
};

export const GARMENT_LIST: GarmentId[] = [
  'pompom_hat',
  'socks',
  'mittens',
  'scarf',
  'sweater'
];

export const BOONS: Record<BoonId, BoonDef> = {
  hurdaskellir: {
    id: 'hurdaskellir',
    ladName: 'Hurðaskellir',
    title: 'Door-Slammer',
    shortTag: 'Doors slam & stall Cat',
    description: 'Barn doors slam shut behind you and stay shut: a solid wall the Cat must climb, stalling it and pushing it back. Farm door stalls last much longer.',
    accent: '#d9822b'
  },
  gluggagaegir: {
    id: 'gluggagaegir',
    ladName: 'Gluggagægir',
    title: 'Window-Peeper',
    shortTag: 'Early attack tells',
    description: 'Spot the Yule Cat’s next attack +0.15s earlier with a glowing window rune, even through snow whiteouts.',
    accent: '#f2c14e'
  },
  bjugnakraekir: {
    id: 'bjugnakraekir',
    ladName: 'Bjúgnakrækir',
    title: 'Sausage-Swiper',
    shortTag: 'Orbiting sausage guard',
    description: 'A sausage circles Sigga and snatches one swipe per stop. Your decoys hold the Cat 35% longer.',
    accent: '#c95c38'
  },
  stufur: {
    id: 'stufur',
    ladName: 'Stúfur',
    title: 'Stubby',
    shortTag: 'Smaller hitbox',
    description: 'Shrinks Sigga by 32% so swipes miss, and lets her slide cleanly under the Cat’s pounce.',
    accent: '#6fb4c7'
  },
  stekkjarstaur: {
    id: 'stekkjarstaur',
    ladName: 'Stekkjarstaur',
    title: 'Sheep-Cote Clod',
    shortTag: 'Double jump',
    description: 'Springy stiff legs: tap jump again in mid-air for a second leap. Clears tall hazards and reaches high wool.',
    accent: '#d6cda0'
  },
  thvorusleikir: {
    id: 'thvorusleikir',
    ladName: 'Þvörusleikir',
    title: 'Spoon-Licker',
    shortTag: 'Slippery wool trail',
    description: 'Every slide leaves a slick trail of wool. When the Cat reaches it, it skids and loses ground (once every few seconds).',
    accent: '#a096e1'
  }
};

export const ALL_BOON_IDS: BoonId[] = [
  'hurdaskellir',
  'gluggagaegir',
  'bjugnakraekir',
  'stufur',
  'stekkjarstaur',
  'thvorusleikir'
];

export const LOOM_UPGRADES: Record<LoomUpgradeId, LoomUpgradeDef> = {
  wool_bag: {
    id: 'wool_bag',
    name: 'Deep Wool Satchel',
    description: '+3 starting wool and +6 max satchel capacity per rank.',
    maxLevel: 3,
    baseCost: 12,
    costStep: 10
  },
  knit_rhythm: {
    id: 'knit_rhythm',
    name: 'Birchwood Needles',
    description: 'Wider clean-stitch timing window and 12% faster farm knitting per rank.',
    maxLevel: 3,
    baseCost: 14,
    costStep: 12
  },
  warm_hearth: {
    id: 'warm_hearth',
    name: 'Peat-Fire Courage',
    description: 'Start each night with a calmer Cat leash (+0.05) and +1 emergency decoy at rank 2+.',
    maxLevel: 3,
    baseCost: 16,
    costStep: 14
  },
  sturdy_yarn: {
    id: 'sturdy_yarn',
    name: 'Carded Fleece',
    description: 'Gain +1 bonus wool every third skein picked up on the road.',
    maxLevel: 2,
    baseCost: 18,
    costStep: 16
  }
};

export const FARM_STOPS = [
  { farmName: 'Brekka Homestead', childName: 'Jónas' },
  { farmName: 'Hlíð Turf-Farm', childName: 'Katrín' },
  { farmName: 'Skógar Millhouse', childName: 'Einar' }
] as const;

export const SIM_CONFIG = {
  // Run pacing: 3 stops (26-38s road + ~10s farm) + 44s midnight = ~3-3.5 min full run
  roadDurations: [26, 31, 38] as const,
  midnightDuration: 44,

  // Warmth Hearts
  maxHearts: 3,

  // Physics
  gravity: 34,
  jumpVelocity: 13.8,
  baseRunSpeed: 10.6,
  socksSlideMultiplier: 1.45,
  socksSlideDurationBonus: 0.28,
  baseSlideDuration: 0.62,
  quickKnitSlowFactor: 0.72,
  quickKnitDuration: 1.05,
  quickKnitWoolCost: 2,

  // Economy
  baseStartWool: 5,
  baseMaxWool: 18,
  farmKnitWoolCost: 5,
  decoyRechargeSeconds: 16.0,

  // Leash & Cat AI (Classic baseline)
  stopTargetLeash: [0.80, 0.70, 0.60, 0.50] as const, // Stop 1, 2, 3, Midnight
  leashDriftRate: 0.068,
  minTelegraphSeconds: 0.75, // Strict fairness floor from spec
  stopTelegraphBase: [2.0, 1.97, 1.95, 1.95] as const,
  stopAttackCooldownBase: [4.5, 3.85, 3.45, 2.65] as const,
  gluggagaegirBonusTelegraph: 0.15,

  // Adaptive help (triggers after 2 catches in a row on the same stop)
  adaptiveHelpTelegraphBonus: 0.15,
  adaptiveHelpLeashReliefBonus: 0.02,
  adaptiveHelpTargetLeashBonus: 0.08,
  adaptiveHelpHitScale: 0.80,
  adaptiveHelpFarmPawMult: 1.18,
  adaptiveHelpFarmWindowBonus: 0.05,

  // Damage / Leash penalties (Classic baseline)
  obstacleLeashHit: 0.10,
  catAttackLeashHit: 0.18,
  gustUnbracedLeashHit: 0.14,
  cleanDodgeLeashRelief: 0.08,
  doorSlamLeashRelief: 0.07,
  doorSlamStallSeconds: 0.75,
  decoyPompomStallRoad: 2.5,
  decoySausageMultiplier: 1.15,
  decoyLeashRelief: 0.13,
  decoySausageLeashRelief: 0.14,

  // Farm Beat (~5s rhythm knit + paw track tension)
  farmBasePawInterval: [1.55, 1.40, 1.25] as const,
  farmMaxPawPrints: 10,
  farmBeatPeriod: 0.84, // ~6 beats = ~5.0 seconds
  farmDoorStallBase: 2.5,
  farmDoorStallHurdaskellir: 4.5,
  farmDecoyStallBase: 3.3,
  farmDecoyStallSausage: 3.8
};

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  description: string;
  maxHearts: number;
  roadSpeedMult: number;
  /** Minimum seconds between two press moments on the SAME button / on different buttons (obstacles and Cat attacks alike). */
  inputGapSame: number;
  inputGapDiff: number;
  stopTargetLeash: readonly [number, number, number, number];
  cleanDodgeLeashRelief: number;
  catAttackLeashHit: number;
  gustUnbracedLeashHit: number;
  obstacleLeashHit: number;
  stopTelegraphBase: readonly [number, number, number, number];
  stopAttackCooldownBase: readonly [number, number, number, number];
  farmCleanWindowBonus: number;
  farmPawIntervalMult: number;
  slideDurationBonus: number;
  /** Share of an obstacle's footprint that can hurt Sigga (1 = full sprite). Gentler modes forgive clipping. */
  hitReach: number;
  /** Share of the full clearance height a jump must reach. */
  clearScale: number;
  attackActiveGrace: number;
  decoyRechargeSeconds: number;
  sprintEnabled: boolean;
  sprintDuration: number;
  sprintCooldown: number;
  sprintSpeedMult: number;
  sprintLeashBoost: number;
  sprintPhaseProgressMult: number;
  maxRetries: number;
  farmHeartRefill: 'full' | 1 | 2;
}

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  cozy: {
    id: 'cozy',
    label: 'Cozy',
    description: 'A gentle stroll: slow pace, long warnings, 4 Warmth Hearts, timing cues, Surge boost and unlimited retries.',
    maxHearts: 4,
    roadSpeedMult: 0.54,
    inputGapSame: 2.7,
    inputGapDiff: 1.8,
    stopTargetLeash: [0.9, 0.86, 0.82, 0.76],
    cleanDodgeLeashRelief: 0.12,
    catAttackLeashHit: 0.09,
    gustUnbracedLeashHit: 0.07,
    obstacleLeashHit: 0.04,
    stopTelegraphBase: [2.4, 2.35, 2.3, 2.3],
    stopAttackCooldownBase: [10.5, 9.5, 8.5, 7.5],
    farmCleanWindowBonus: 0.2,
    farmPawIntervalMult: 1.75,
    slideDurationBonus: 0.45,
    hitReach: 0.6,
    clearScale: 0.6,
    attackActiveGrace: 0.14,
    decoyRechargeSeconds: 12.0,
    sprintEnabled: true,
    sprintDuration: 1.35,
    sprintCooldown: 6.5,
    sprintSpeedMult: 1.22,
    sprintLeashBoost: 0.16,
    sprintPhaseProgressMult: 1.35,
    maxRetries: Infinity,
    farmHeartRefill: 'full'
  },
  classic: {
    id: 'classic',
    label: 'Classic',
    description: 'Fair picture-book chase with 3 Warmth Hearts, Warmth Surge boost, and 2 stop retries.',
    maxHearts: 3,
    roadSpeedMult: 1.0,
    inputGapSame: 1.4,
    inputGapDiff: 1.0,
    stopTargetLeash: SIM_CONFIG.stopTargetLeash,
    cleanDodgeLeashRelief: SIM_CONFIG.cleanDodgeLeashRelief,
    catAttackLeashHit: SIM_CONFIG.catAttackLeashHit,
    gustUnbracedLeashHit: SIM_CONFIG.gustUnbracedLeashHit,
    obstacleLeashHit: SIM_CONFIG.obstacleLeashHit,
    stopTelegraphBase: SIM_CONFIG.stopTelegraphBase,
    stopAttackCooldownBase: [3.8, 3.3, 3.0, 2.3],
    farmCleanWindowBonus: 0.0,
    farmPawIntervalMult: 1.0,
    slideDurationBonus: 0.12,
    hitReach: 0.8,
    clearScale: 0.8,
    attackActiveGrace: 0.06,
    decoyRechargeSeconds: SIM_CONFIG.decoyRechargeSeconds,
    sprintEnabled: true,
    sprintDuration: 1.15,
    sprintCooldown: 13.0,
    sprintSpeedMult: 1.22,
    sprintLeashBoost: 0.06,
    sprintPhaseProgressMult: 1.0,
    maxRetries: 2,
    farmHeartRefill: 'full'
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    description: 'Fierce winter hunt: tighter warnings, no Surge boost, no stop retries, 1 heart per farm.',
    maxHearts: 3,
    roadSpeedMult: 1.18,
    inputGapSame: 0.7,
    inputGapDiff: 0.5,
    stopTargetLeash: [0.74, 0.62, 0.52, 0.42],
    cleanDodgeLeashRelief: 0.06,
    catAttackLeashHit: 0.21,
    gustUnbracedLeashHit: 0.16,
    obstacleLeashHit: 0.12,
    stopTelegraphBase: [1.6, 1.58, 1.55, 1.55],
    stopAttackCooldownBase: [4.30, 3.70, 3.30, 2.52],
    farmCleanWindowBonus: 0.0,
    farmPawIntervalMult: 0.95,
    slideDurationBonus: 0,
    hitReach: 1,
    clearScale: 1,
    attackActiveGrace: 0.06,
    decoyRechargeSeconds: SIM_CONFIG.decoyRechargeSeconds,
    sprintEnabled: false,
    sprintDuration: 0,
    sprintCooldown: 0,
    sprintSpeedMult: 1.0,
    sprintLeashBoost: 0,
    sprintPhaseProgressMult: 1.0,
    maxRetries: 0,
    farmHeartRefill: 1
  }
};

export const ATTACK_COLORS: Record<CatAttackType, number> = {
  swipe: 0xffca3a,
  bite: 0xff4f5e,
  gust: 0x5ce1ff,
  pounce: 0xd67bff
};

export const ATTACK_TUTORIAL_HINTS: Record<CatAttackType, string> = {
  swipe: 'Low claw swipe — wait for JUMP NOW, then leap over it!',
  bite: 'High snapping jaws — wait for SLIDE NOW, then duck under!',
  gust: 'Freezing gale — HOLD SLIDE to brace against the wind!',
  pounce: 'Shadow pounce — KEEP RUNNING! Do not slide or quick-knit.'
};
