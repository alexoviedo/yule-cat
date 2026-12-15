import type { BoonDef, BoonId, GarmentDef, GarmentId, LoomUpgradeDef, LoomUpgradeId } from '../types';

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
    shortAbility: 'Survive one bite',
    description: 'Thick Icelandic yoke wool absorbs one direct Cat strike or bite, shredding on impact.',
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
    description: 'Farm gates and doors slam shut behind you on the road, pushing the Cat back; farm door stalls last much longer.',
    accent: '#d9822b'
  },
  gluggagaegir: {
    id: 'gluggagaegir',
    ladName: 'Gluggagægir',
    title: 'Window-Peeper',
    shortTag: 'Early attack tells',
    description: 'Spot the Yule Cat’s next attack +0.45s earlier with a glowing window rune, even through snow whiteouts.',
    accent: '#f2c14e'
  },
  bjugnakraekir: {
    id: 'bjugnakraekir',
    ladName: 'Bjúgnakrækir',
    title: 'Sausage-Swiper',
    shortTag: 'Sausage decoys hold longer',
    description: 'Toss smoky sausages instead of pompoms (+1 decoy per stop) that distract the Cat 75% longer.',
    accent: '#c95c38'
  },
  stufur: {
    id: 'stufur',
    ladName: 'Stúfur',
    title: 'Stubby',
    shortTag: 'Smaller hitbox',
    description: 'Shrinks Sigga’s silhouette and hitbox by 32%, letting tight swipes, bites, and beams miss cleanly.',
    accent: '#6fb4c7'
  }
};

export const ALL_BOON_IDS: BoonId[] = [
  'hurdaskellir',
  'gluggagaegir',
  'bjugnakraekir',
  'stufur'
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
  // Run pacing: 3 stops (~34s road + ~18-24s farm) + ~38s midnight = ~3.1-3.6 min full run
  roadDurations: [32, 35, 36] as const,
  midnightDuration: 38,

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
  decoyRechargeSeconds: 12.5,

  // Leash & Cat AI
  stopTargetLeash: [0.72, 0.56, 0.46, 0.35] as const, // Stop 1, 2, 3, Midnight
  leashDriftRate: 0.068,
  minTelegraphSeconds: 0.75, // Strict fairness floor from spec
  stopTelegraphBase: [0.95, 0.84, 0.80, 0.76] as const,
  gluggagaegirBonusTelegraph: 0.45,

  // Damage / Leash penalties
  obstacleLeashHit: 0.17,
  catAttackLeashHit: 0.28,
  gustUnbracedLeashHit: 0.21,
  cleanDodgeLeashRelief: 0.042,
  doorSlamLeashRelief: 0.12,
  doorSlamStallSeconds: 1.75,
  decoyPompomStallRoad: 2.5,
  decoySausageMultiplier: 1.75,
  decoyLeashRelief: 0.15,
  decoySausageLeashRelief: 0.21,

  // Farm Beat (~5s rhythm knit + paw track tension)
  farmBasePawInterval: [1.48, 1.32, 1.18] as const,
  farmMaxPawPrints: 10,
  farmBeatPeriod: 0.84, // ~6 beats = ~5.0 seconds
  farmDoorStallBase: 2.5,
  farmDoorStallHurdaskellir: 4.5,
  farmDecoyStallBase: 3.3,
  farmDecoyStallSausage: 5.6
};
