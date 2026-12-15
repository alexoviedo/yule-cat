export type RunPhase =
  | 'hub'
  | 'road'
  | 'farm'
  | 'yule_lad'
  | 'midnight'
  | 'caught'
  | 'victory';

export type Difficulty = 'cozy' | 'classic' | 'hard';

export type GarmentId = 'socks' | 'pompom_hat' | 'mittens' | 'scarf' | 'sweater';

export type BoonId =
  | 'hurdaskellir'
  | 'gluggagaegir'
  | 'bjugnakraekir'
  | 'stufur';

export type CatAttackType = 'swipe' | 'bite' | 'pounce' | 'gust';

export type AttackStage = 'idle' | 'telegraph' | 'active' | 'recover';

export type ObstacleKind =
  | 'fence'      // Low fence: jump over
  | 'eaves'      // Low hanging barn eaves / icicles: slide under
  | 'roof_ledge' // Elevated turf roof: climb with Mittens for bonus wool / safe upper path
  | 'barn_door'  // Pass-through farm gate/door: slams behind Sigga with Hurðaskellir
  | 'snow_drift';// Soft drift that slows unless jumped or slid with Socks

export interface GarmentDef {
  id: GarmentId;
  name: string;
  icelandic: string;
  shortAbility: string;
  description: string;
  color: string;
  accent: string;
}

export interface BoonDef {
  id: BoonId;
  ladName: string;
  title: string;
  description: string;
  shortTag: string;
  accent: string;
}

export interface LoomUpgradeDef {
  id: LoomUpgradeId;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}

export type LoomUpgradeId =
  | 'wool_bag'
  | 'knit_rhythm'
  | 'warm_hearth'
  | 'sturdy_yarn';

export interface SaveData {
  woolBank: number;
  totalChildrenSaved: number;
  nightsSurvived: number;
  runsAttempted: number;
  bestChildrenInRun: number;
  selectedGarments: GarmentId[];
  upgrades: Record<LoomUpgradeId, number>;
  muted: boolean;
}

export interface InputFrame {
  jumpPressed: boolean;
  jumpHeld: boolean;
  slideHeld: boolean;
  slidePressed: boolean;
  decoyPressed: boolean;
  sprintPressed: boolean;
  quickKnitHeld: boolean;
  knitTapPressed: boolean;
  farmDoorPressed: boolean;
  giveGarmentIndex: number | null; // 0 or 1 during farm beat
  fleeFarmPressed: boolean;
  chooseBoonIndex: number | null; // 0 or 1 during yule_lad beat
}

export interface RoadObstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  width: number;
  height: number;
  y: number;
  triggered: boolean;
  slammed: boolean;
}

export interface WoolPickup {
  id: number;
  x: number;
  y: number;
  value: number;
  collected: boolean;
  highRoute: boolean;
}

export interface DecoyEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'pompom' | 'sausage';
  active: boolean;
  consumedByCat: boolean;
  timer: number;
}

export interface CatAttackState {
  seq: number;
  type: CatAttackType | null;
  stage: AttackStage;
  timer: number;
  telegraphDuration: number;
  activeDuration: number;
  recoverDuration: number;
  resolved: boolean;
  earlyReveal: boolean; // True when Gluggagægir reveals tell early
  pounceTargetX: number;
}

export interface FarmBeatState {
  stopIndex: number; // 1, 2, or 3
  farmName: string;
  childName: string;
  pawPrints: number;
  maxPawPrints: number;
  pawProgress: number; // 0..1 to next paw print
  pawInterval: number; // seconds per paw print
  catStallTimer: number; // frozen while decoy or door slam stalls Cat
  doorSlamUsed: boolean;
  doorSlamVisualTimer: number;
  knittingActive: boolean;
  stitchProgress: number; // 0..1
  stitchTarget: number;
  beatPhase: number; // 0..1 looping rhythm phase
  beatPeriod: number; // seconds per wooden needle click
  cleanStitches: number;
  messyStitches: number;
  lastStitchFeedback: 'none' | 'clean' | 'messy' | 'tangle';
  feedbackTimer: number;
  childSaved: boolean;
  savedMethod: 'none' | 'knitted_fine' | 'knitted_warm' | 'gifted_garment';
  giftedGarmentId: GarmentId | null;
  finishDelay: number;
}

export interface YuleLadOfferState {
  stopIndex: number;
  options: [BoonId, BoonId];
  featuredLad: BoonId;
}

export interface SimEvent {
  type:
    | 'jump'
    | 'slide'
    | 'wool'
    | 'decoy_throw'
    | 'decoy_distract'
    | 'sprint'
    | 'door_slam'
    | 'quick_knit_done'
    | 'cat_telegraph'
    | 'cat_strike'
    | 'hit_obstacle'
    | 'hit_cat'
    | 'sweater_saved'
    | 'heart_refill'
    | 'dodge_clean'
    | 'gust_glide'
    | 'paw_step'
    | 'needle_beat'
    | 'stitch_clean'
    | 'stitch_messy'
    | 'child_saved'
    | 'yule_lad_appear'
    | 'boon_chosen'
    | 'phase_change'
    | 'caught'
    | 'victory';
  detail?: string;
  value?: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vy: number;
  grounded: boolean;
  onRoof: boolean;
  sliding: boolean;
  slideTimer: number;
  bracing: boolean;
  gliding: boolean;
  climbingTimer: number;
  sprintTimer: number;
  sprintCooldown: number;
  sprintMaxCooldown: number;
  quickKnitProgress: number; // 0..1
  quickKnitting: boolean;
  invulnTimer: number;
  stumbleTimer: number;
  speed: number;
  baseSpeed: number;
  hitboxScale: number;
  facing: number;
  stridePhase: number;
}

export interface CatState {
  leash: number; // 0 = caught, 1 = far stalking
  minLeashReached: number;
  targetLeash: number;
  distractedTimer: number;
  doorDelayTimer: number;
  surgeVisual: number;
  attack: CatAttackState;
  attackCooldown: number;
  stridePhase: number;
  eyeFlare: number; // 0..1
  jawOpen: number;  // 0..1
  pawSwipe: number; // 0..1
  crouch: number;   // 0..1
  inhale: number;   // 0..1
}

export interface RunSummary {
  won: boolean;
  difficulty: Difficulty;
  childrenSaved: number;
  totalChildren: number;
  woolEarned: number;
  boonsCollected: BoonId[];
  remainingGarments: GarmentId[];
  minLeash: number;
  heartsLost: number;
  retriesUsed: number;
  durationSeconds: number;
  stopReached: number;
}

export interface SimulationSnapshot {
  phase: RunPhase;
  difficulty: Difficulty;
  stopIndex: number; // 1, 2, 3, or 4 (Midnight)
  phaseTimer: number;
  phaseDuration: number;
  totalRunTime: number;
  wool: number;
  maxWool: number;
  woolEarnedThisRun: number;
  decoys: number;
  decoyRechargeTimer: number;
  hearts: number;
  maxHearts: number;
  retriesRemaining: number;
  retriesUsed: number;
  canRetryStop: boolean;
  adaptiveHelpActive: boolean;
  slowMoActive: boolean;
  tutorialHint: string;
  garments: GarmentId[];
  boons: BoonId[];
  childrenSaved: number;
  childrenStatus: ('pending' | 'saved' | 'skipped')[];
  player: PlayerState;
  cat: CatState;
  obstacles: RoadObstacle[];
  pickups: WoolPickup[];
  activeDecoys: DecoyEntity[];
  farm: FarmBeatState | null;
  yuleLad: YuleLadOfferState | null;
  summary: RunSummary | null;
  bannerText: string;
  bannerTimer: number;
  windIntensity: number; // 0..1
  whiteoutIntensity: number; // 0..1
}
