import type {
  BoonId,
  CatAttackType,
  CatState,
  DecoyEntity,
  Difficulty,
  FarmBeatState,
  GarmentId,
  InputFrame,
  PlayerState,
  RoadObstacle,
  RunPhase,
  RunSummary,
  SaveData,
  SimEvent,
  SimulationSnapshot,
  WoolPickup,
  YuleLadOfferState
} from '../types';
import {
  ALL_BOON_IDS,
  ATTACK_TUTORIAL_HINTS,
  BOONS,
  DIFFICULTY_CONFIGS,
  FARM_STOPS,
  SIM_CONFIG
} from './config';
import { RoadChunkSpawner } from './chunks';
import { createInitialCatState, updateCatAI } from './catAI';
import { createFarmBeatState, updateFarmBeat } from './knitting';

export interface StartRunOptions {
  difficulty?: Difficulty;
  garments?: GarmentId[];
  forcedBoons?: BoonId[];
  allowBoons?: boolean;
  seed?: number;
  startStop?: number;
  startPhase?: 'road' | 'farm' | 'yule_lad' | 'midnight';
}

interface StopCheckpoint {
  phase: 'road' | 'farm' | 'midnight';
  stopIndex: number;
  playerX: number;
  catLeash: number;
  wool: number;
  woolEarnedThisRun: number;
  woolPickupCounter: number;
  decoys: number;
  decoyRechargeTimer: number;
  hearts: number;
  garments: GarmentId[];
  boons: BoonId[];
  childrenSaved: number;
  childrenStatus: ('pending' | 'saved' | 'skipped')[];
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Core headless simulation for Last Stitch.
 * Zero DOM/WebGL dependencies so both the live browser game and the Node
 * autopilot balance verification suite execute identical physics & Cat AI.
 */
export class LastStitchSimulation {
  private rng: () => number;
  private spawner: RoadChunkSpawner;
  private nextDecoyId = 1;
  private woolPickupCounter = 0;

  public phase: RunPhase = 'hub';
  public difficulty: Difficulty = 'classic';
  public stopIndex = 1; // 1, 2, 3, or 4 (Midnight)
  public phaseTimer = 0;
  public phaseDuration = 0;
  public totalRunTime = 0;

  public wool = SIM_CONFIG.baseStartWool;
  public maxWool = SIM_CONFIG.baseMaxWool;
  public woolEarnedThisRun = 0;
  public decoys = 1;
  public decoyRechargeTimer = 0;

  public hearts = SIM_CONFIG.maxHearts;
  public maxHearts = SIM_CONFIG.maxHearts;
  public heartsLostThisRun = 0;
  public retriesRemaining = 2;
  public retriesUsed = 0;
  public adaptiveHelpActive = false;
  public tutorialHint = '';

  public garments: GarmentId[] = ['pompom_hat', 'socks'];
  public boons: BoonId[] = [];
  public childrenSaved = 0;
  public childrenStatus: ('pending' | 'saved' | 'skipped')[] = ['pending', 'pending', 'pending'];

  public player: PlayerState;
  public cat: CatState;
  public obstacles: RoadObstacle[] = [];
  public pickups: WoolPickup[] = [];
  public activeDecoys: DecoyEntity[] = [];
  public farm: FarmBeatState | null = null;
  public yuleLad: YuleLadOfferState | null = null;
  public summary: RunSummary | null = null;

  public bannerText = '';
  public bannerTimer = 0;
  public windIntensity = 0.25;
  public whiteoutIntensity = 0.15;

  private upgrades: SaveData['upgrades'] = {
    wool_bag: 0,
    knit_rhythm: 0,
    warm_hearth: 0,
    sturdy_yarn: 0
  };

  private eventsQueue: SimEvent[] = [];
  private seenAttacks = new Set<CatAttackType>();
  private tutorialAttackActive = false;
  private lastAttackSeqSeen = 0;
  private allowBoons = true;
  private checkpoint: StopCheckpoint | null = null;
  private consecutiveCatchesOnStop = 0;
  private lastCaughtStopKey = '';
  private lastDifficulty: Difficulty = 'classic';
  private jumpBufferTimer = 0;
  private slideBufferTimer = 0;

  constructor(seed = Date.now()) {
    this.rng = createMulberry32(seed);
    this.spawner = new RoadChunkSpawner(this.rng);
    this.player = this.createInitialPlayer();
    this.cat = createInitialCatState(0, DIFFICULTY_CONFIGS.classic);
  }

  private createInitialPlayer(): PlayerState {
    return {
      x: 0,
      y: 0,
      vy: 0,
      grounded: true,
      onRoof: false,
      sliding: false,
      slideTimer: 0,
      bracing: false,
      gliding: false,
      climbingTimer: 0,
      sprintTimer: 0,
      sprintCooldown: 0,
      sprintMaxCooldown: 0,
      quickKnitProgress: 0,
      quickKnitting: false,
      invulnTimer: 0,
      stumbleTimer: 0,
      speed: SIM_CONFIG.baseRunSpeed,
      baseSpeed: SIM_CONFIG.baseRunSpeed,
      hitboxScale: 1,
      facing: 1,
      stridePhase: 0
    };
  }

  public startRun(save: SaveData, options?: StartRunOptions): void {
    this.rng = createMulberry32(options?.seed ?? Math.floor(Math.random() * 1e9));
    this.spawner = new RoadChunkSpawner(this.rng);
    this.upgrades = { ...save.upgrades };

    const nextDifficulty: Difficulty = options?.difficulty ?? 'classic';
    const startStop = options?.startStop ?? 1;
    const startPhaseKey = options?.startPhase ?? (startStop === 4 ? 'midnight' : 'road');
    const startKey = `${startPhaseKey}:${startStop}`;

    if (nextDifficulty !== this.lastDifficulty || startKey !== this.lastCaughtStopKey) {
      this.consecutiveCatchesOnStop = 0;
      this.lastCaughtStopKey = '';
      this.adaptiveHelpActive = false;
    } else {
      this.adaptiveHelpActive =
        this.consecutiveCatchesOnStop >= 2 && this.lastCaughtStopKey === startKey;
    }
    this.lastDifficulty = nextDifficulty;
    this.difficulty = nextDifficulty;
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];

    this.allowBoons = options?.allowBoons ?? true;
    this.garments = (options?.garments ?? save.selectedGarments).slice(0, 2);
    this.boons = options?.forcedBoons ? [...options.forcedBoons] : [];

    this.maxWool = SIM_CONFIG.baseMaxWool + this.upgrades.wool_bag * 6;
    this.wool = Math.min(this.maxWool, SIM_CONFIG.baseStartWool + this.upgrades.wool_bag * 3);
    this.woolEarnedThisRun = 0;
    this.woolPickupCounter = 0;

    this.maxHearts = diffCfg.maxHearts;
    this.hearts = this.maxHearts;
    this.heartsLostThisRun = 0;
    this.retriesRemaining = diffCfg.maxRetries;
    this.retriesUsed = 0;

    // Starting decoys: Pompom Hat grants 1, Warm Hearth rank 2+ grants +1, Bjúgnakrækir grants +1
    this.decoys =
      (this.garments.includes('pompom_hat') ? 1 : 0) +
      (this.upgrades.warm_hearth >= 2 ? 1 : 0) +
      (this.boons.includes('bjugnakraekir') ? 1 : 0);
    this.decoyRechargeTimer = diffCfg.decoyRechargeSeconds;

    this.childrenSaved = 0;
    this.childrenStatus = ['pending', 'pending', 'pending'];
    this.totalRunTime = 0;
    this.summary = null;
    this.farm = null;
    this.yuleLad = null;
    this.obstacles = [];
    this.pickups = [];
    this.activeDecoys = [];
    this.eventsQueue = [];
    this.seenAttacks.clear();
    this.tutorialAttackActive = false;
    this.tutorialHint = '';
    this.lastAttackSeqSeen = 0;
    this.checkpoint = null;
    this.jumpBufferTimer = 0;
    this.slideBufferTimer = 0;

    this.player = this.createInitialPlayer();
    this.player.sprintMaxCooldown = diffCfg.sprintCooldown;
    this.player.hitboxScale = this.boons.includes('stufur') ? 0.68 : 1.0;
    this.cat = createInitialCatState(this.upgrades.warm_hearth, diffCfg);

    this.stopIndex = startStop;
    if (options?.startPhase === 'farm') {
      this.enterFarmStop(false);
    } else if (options?.startPhase === 'yule_lad') {
      this.enterYuleLadOffer();
    } else {
      this.enterRoadStop(startStop, false);
    }
  }

  public returnToHub(): void {
    this.phase = 'hub';
    this.farm = null;
    this.yuleLad = null;
    this.summary = null;
    this.checkpoint = null;
    this.tutorialAttackActive = false;
    this.tutorialHint = '';
    this.cat.attack.stage = 'idle';
    this.cat.attack.type = null;
    this.cat.eyeFlare = 0;
    this.cat.jawOpen = 0;
    this.cat.pawSwipe = 0;
    this.cat.crouch = 0;
    this.cat.inhale = 0;
    this.eventsQueue.push({ type: 'phase_change', detail: 'hub' });
  }

  public canRetryStop(): boolean {
    return this.phase === 'caught' && this.checkpoint !== null && this.retriesRemaining > 0;
  }

  public retryCheckpoint(): boolean {
    if (!this.canRetryStop() || !this.checkpoint) return false;
    const cp = this.checkpoint;
    if (Number.isFinite(this.retriesRemaining)) {
      this.retriesRemaining = Math.max(0, this.retriesRemaining - 1);
    }
    this.retriesUsed += 1;

    this.wool = cp.wool;
    this.woolEarnedThisRun = cp.woolEarnedThisRun;
    this.woolPickupCounter = cp.woolPickupCounter;
    this.decoys = cp.decoys;
    this.decoyRechargeTimer = cp.decoyRechargeTimer;
    this.hearts = cp.hearts;
    this.garments = [...cp.garments];
    this.boons = [...cp.boons];
    this.childrenSaved = cp.childrenSaved;
    this.childrenStatus = [...cp.childrenStatus];

    this.player.x = cp.playerX;
    this.player.hitboxScale = this.boons.includes('stufur') ? 0.68 : 1.0;
    this.player.invulnTimer = 0;
    this.player.stumbleTimer = 0;
    this.jumpBufferTimer = 0;
    this.slideBufferTimer = 0;

    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];
    this.player.sprintTimer = 0;
    this.player.sprintCooldown = 0;
    this.player.sprintMaxCooldown = diffCfg.sprintCooldown;
    const stopIdx = Math.max(0, Math.min(3, cp.stopIndex - 1));
    this.cat.leash = Math.max(cp.catLeash, diffCfg.stopTargetLeash[stopIdx] - 0.08);
    this.cat.distractedTimer = 0;
    this.cat.doorDelayTimer = 0;
    this.cat.surgeVisual = 0;
    this.summary = null;
    this.tutorialAttackActive = false;
    this.tutorialHint = '';

    if (cp.phase === 'farm') {
      this.enterFarmStop(true);
    } else {
      this.enterRoadStop(cp.stopIndex, true);
    }
    return true;
  }

  private saveStopCheckpoint(phase: 'road' | 'farm' | 'midnight'): void {
    this.checkpoint = {
      phase,
      stopIndex: this.stopIndex,
      playerX: this.player.x,
      catLeash: this.cat.leash,
      wool: this.wool,
      woolEarnedThisRun: this.woolEarnedThisRun,
      woolPickupCounter: this.woolPickupCounter,
      decoys: this.decoys,
      decoyRechargeTimer: this.decoyRechargeTimer,
      hearts: this.hearts,
      garments: [...this.garments],
      boons: [...this.boons],
      childrenSaved: this.childrenSaved,
      childrenStatus: [...this.childrenStatus]
    };
  }

  private clearAdaptiveHelp(): void {
    this.consecutiveCatchesOnStop = 0;
    this.lastCaughtStopKey = '';
    this.adaptiveHelpActive = false;
  }

  private enterRoadStop(stop: number, isRetry = false): void {
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];
    const stopIdx = Math.max(0, Math.min(3, stop - 1));

    this.stopIndex = stop;
    this.phase = stop === 4 ? 'midnight' : 'road';
    this.phaseTimer = 0;
    this.phaseDuration =
      stop === 4
        ? SIM_CONFIG.midnightDuration
        : SIM_CONFIG.roadDurations[Math.min(2, stop - 1)];

    this.obstacles = [];
    this.pickups = [];
    this.activeDecoys = [];
    this.farm = null;
    this.yuleLad = null;
    this.tutorialAttackActive = false;
    this.tutorialHint = '';

    this.player.y = 0;
    this.player.vy = 0;
    this.player.grounded = true;
    this.player.onRoof = false;
    this.player.sliding = false;
    this.player.slideTimer = 0;
    this.player.bracing = false;
    this.player.gliding = false;
    this.player.quickKnitting = false;
    this.player.quickKnitProgress = 0;
    this.player.invulnTimer = 0;
    this.player.stumbleTimer = 0;
    this.player.sprintTimer = 0;
    this.player.sprintCooldown = 0;
    this.player.sprintMaxCooldown = diffCfg.sprintCooldown;
    this.player.hitboxScale = this.boons.includes('stufur') ? 0.68 : 1.0;
    this.jumpBufferTimer = 0;
    this.slideBufferTimer = 0;

    // Gentle leash floor entering a new leg
    this.cat.leash = Math.max(this.cat.leash, diffCfg.stopTargetLeash[stopIdx] - 0.08);
    this.cat.distractedTimer = 0;
    this.cat.doorDelayTimer = 0;
    this.cat.surgeVisual = 0;
    this.cat.attack.stage = 'idle';
    this.cat.attack.type = null;
    this.cat.attackCooldown = stop === 4 ? 2.4 : 3.2;

    this.spawner.reset(this.player.x);
    this.spawner.fillAhead(this.player.x, stop, this.obstacles, this.pickups);

    if (!isRetry) {
      this.saveStopCheckpoint(this.phase);
    }

    if (isRetry && this.adaptiveHelpActive) {
      this.showBanner('The Cat seems tired.', 2.4);
    } else if (stop === 4) {
      this.showBanner('MIDNIGHT — RACE TO THE CHURCH!', 3.2);
    } else {
      this.showBanner(
        `STOP ${stop} OF 3 — ${FARM_STOPS[stop - 1].farmName.toUpperCase()} AHEAD`,
        2.6
      );
    }
    this.eventsQueue.push({ type: 'phase_change', detail: this.phase });
  }

  private enterFarmStop(isRetry = false): void {
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];
    if (!isRetry) {
      this.clearAdaptiveHelp();
      const prevHearts = this.hearts;
      if (diffCfg.farmHeartRefill === 'full') {
        this.hearts = this.maxHearts;
      } else {
        this.hearts = Math.min(this.maxHearts, this.hearts + 1);
      }
      if (this.hearts > prevHearts) {
        this.eventsQueue.push({ type: 'heart_refill', value: this.hearts });
      }
      this.saveStopCheckpoint('farm');
    }

    this.phase = 'farm';
    this.phaseTimer = 0;
    this.phaseDuration = 30;
    this.obstacles = [];
    this.pickups = [];
    this.activeDecoys = [];
    this.tutorialAttackActive = false;
    this.tutorialHint = '';
    this.jumpBufferTimer = 0;
    this.slideBufferTimer = 0;
    this.player.y = 0;
    this.player.vy = 0;
    this.player.grounded = true;
    this.player.sliding = false;
    this.player.bracing = false;
    this.player.quickKnitting = false;
    this.player.sprintTimer = 0;
    this.player.sprintCooldown = 0;
    this.cat.attack.stage = 'idle';
    this.cat.attack.type = null;
    this.cat.eyeFlare = 0;
    this.cat.jawOpen = 0;
    this.cat.pawSwipe = 0;
    this.cat.crouch = 0;
    this.cat.inhale = 0;
    this.farm = createFarmBeatState(
      this.stopIndex,
      this.upgrades.knit_rhythm,
      this.cat.leash,
      diffCfg,
      this.adaptiveHelpActive
    );
    if (isRetry && this.adaptiveHelpActive) {
      this.showBanner('The Cat seems tired.', 2.4);
    } else {
      this.showBanner(
        `${this.farm.farmName} — ${this.farm.childName} has nothing new to wear!`,
        2.8
      );
    }
    this.eventsQueue.push({ type: 'phase_change', detail: 'farm' });
  }

  private enterYuleLadOffer(): void {
    this.cat.attack.stage = 'idle';
    this.cat.attack.type = null;
    this.cat.eyeFlare = 0;
    this.tutorialAttackActive = false;
    this.tutorialHint = '';
    // Pick 2 distinct boons not yet held (or random 2 if all owned)
    const unowned = ALL_BOON_IDS.filter((b) => !this.boons.includes(b));
    const pool = unowned.length >= 2 ? [...unowned] : [...ALL_BOON_IDS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const options: [BoonId, BoonId] = [pool[0], pool[1]];
    this.phase = 'yule_lad';
    this.phaseTimer = 0;
    this.phaseDuration = 0;
    this.farm = null;
    this.yuleLad = {
      stopIndex: this.stopIndex,
      options,
      featuredLad: options[0]
    };
    this.showBanner(`${BOONS[options[0]].ladName} steps from the snowdrift!`, 2.6);
    this.eventsQueue.push({ type: 'yule_lad_appear', detail: options[0] });
    this.eventsQueue.push({ type: 'phase_change', detail: 'yule_lad' });
  }

  public showBanner(text: string, duration = 2.2): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  public consumeEvents(): SimEvent[] {
    if (this.eventsQueue.length === 0) return [];
    const copy = this.eventsQueue;
    this.eventsQueue = [];
    return copy;
  }

  public isSlowMoActive(): boolean {
    return (
      (this.phase === 'road' || this.phase === 'midnight') &&
      this.tutorialAttackActive &&
      this.cat.attack.stage === 'telegraph'
    );
  }

  public step(input: InputFrame, dt: number): void {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.bannerTimer = Math.max(0, this.bannerTimer - clampedDt);

    if (this.phase === 'hub' || this.phase === 'caught' || this.phase === 'victory') {
      return;
    }

    const simDt = this.isSlowMoActive() ? clampedDt * 0.5 : clampedDt;
    this.totalRunTime += simDt;
    this.phaseTimer += simDt;

    if (this.phase === 'road' || this.phase === 'midnight') {
      this.stepRoadOrMidnight(input, simDt);
    } else if (this.phase === 'farm') {
      this.stepFarm(input, clampedDt);
    } else if (this.phase === 'yule_lad') {
      this.stepYuleLad(input);
    }
  }

  private stepRoadOrMidnight(input: InputFrame, dt: number): void {
    const p = this.player;
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];
    const hasSocks = this.garments.includes('socks');
    const hasPompomHat = this.garments.includes('pompom_hat');
    const hasMittens = this.garments.includes('mittens');
    const hasScarf = this.garments.includes('scarf');
    const hasHurda = this.boons.includes('hurdaskellir');
    const hasSausage = this.boons.includes('bjugnakraekir');

    // Atmosphere scaling
    const targetWind =
      this.cat.attack.type === 'gust' && this.cat.attack.stage !== 'idle'
        ? 1.0
        : this.phase === 'midnight'
          ? 0.72
          : 0.22 + (this.stopIndex - 1) * 0.14;
    this.windIntensity += (targetWind - this.windIntensity) * Math.min(1, dt * 4);
    this.whiteoutIntensity =
      this.phase === 'midnight'
        ? 0.55 + Math.sin(this.totalRunTime * 1.4) * 0.18
        : this.stopIndex === 3
          ? 0.34
          : 0.14;

    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.stumbleTimer = Math.max(0, p.stumbleTimer - dt);
    p.climbingTimer = Math.max(0, p.climbingTimer - dt);
    p.gliding = false;

    // Pompom Hat auto-recharges decoy charge
    if (hasPompomHat && this.decoys < (hasSausage ? 3 : 2)) {
      this.decoyRechargeTimer -= dt;
      if (this.decoyRechargeTimer <= 0) {
        this.decoys += 1;
        this.decoyRechargeTimer = diffCfg.decoyRechargeSeconds;
      }
    }

    if (input.jumpPressed) this.jumpBufferTimer = 0.14;
    else this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (input.slidePressed) this.slideBufferTimer = 0.14;
    else this.slideBufferTimer = Math.max(0, this.slideBufferTimer - dt);

    // Jump input (0.14s landing buffer)
    if (this.jumpBufferTimer > 0 && (p.grounded || p.onRoof)) {
      this.jumpBufferTimer = 0;
      p.vy = SIM_CONFIG.jumpVelocity;
      p.grounded = false;
      p.onRoof = false;
      p.sliding = false;
      p.bracing = false;
      p.quickKnitting = false;
      this.eventsQueue.push({ type: 'jump' });
    }

    // Slide & Brace (0.14s landing buffer; hold slide to brace)
    if (this.slideBufferTimer > 0 && p.grounded && !p.sliding) {
      this.slideBufferTimer = 0;
      p.sliding = true;
      p.slideTimer =
        SIM_CONFIG.baseSlideDuration +
        diffCfg.slideDurationBonus +
        (hasSocks ? SIM_CONFIG.socksSlideDurationBonus : 0);
      p.quickKnitting = false;
      this.eventsQueue.push({ type: 'slide' });
    }

    if (p.sliding) {
      p.slideTimer -= dt;
      if (p.slideTimer <= 0 && !input.slideHeld) {
        p.sliding = false;
      }
    }
    p.bracing = p.grounded && input.slideHeld;

    // Quick-Knit Pompom on the run (slows Sigga down, costs 2 wool, crafts 1 decoy)
    if (
      input.quickKnitHeld &&
      p.grounded &&
      !p.sliding &&
      !p.bracing &&
      this.wool >= SIM_CONFIG.quickKnitWoolCost &&
      this.decoys < 3
    ) {
      p.quickKnitting = true;
      p.quickKnitProgress += dt / SIM_CONFIG.quickKnitDuration;
      if (p.quickKnitProgress >= 1) {
        p.quickKnitProgress = 0;
        p.quickKnitting = false;
        this.wool -= SIM_CONFIG.quickKnitWoolCost;
        this.decoys += 1;
        this.showBanner('Quick-knitted a Pompom decoy!', 1.5);
        this.eventsQueue.push({ type: 'quick_knit_done' });
      }
    } else {
      p.quickKnitting = false;
      p.quickKnitProgress = Math.max(0, p.quickKnitProgress - dt * 1.5);
    }

    // Throw Decoy!
    if (input.decoyPressed && this.decoys > 0) {
      this.decoys -= 1;
      const kind = hasSausage ? 'sausage' : 'pompom';
      this.activeDecoys.push({
        id: this.nextDecoyId++,
        x: p.x + 1.2,
        y: p.y + 1.1,
        vx: 7.5,
        vy: 5.5,
        kind,
        active: true,
        consumedByCat: false,
        timer: 3.5
      });
      this.eventsQueue.push({ type: 'decoy_throw', detail: kind });
    }

    // Warmth Surge (speed-up burst on Cozy & Classic)
    p.sprintTimer = Math.max(0, p.sprintTimer - dt);
    p.sprintCooldown = Math.max(0, p.sprintCooldown - dt);
    if (
      input.sprintPressed &&
      diffCfg.sprintEnabled &&
      p.sprintCooldown <= 0 &&
      p.sprintTimer <= 0
    ) {
      p.sprintTimer = diffCfg.sprintDuration;
      p.sprintCooldown = diffCfg.sprintCooldown;
      p.sprintMaxCooldown = diffCfg.sprintCooldown;
      p.stumbleTimer = 0;
      p.quickKnitting = false;
      this.eventsQueue.push({ type: 'sprint' });
    }

    // Horizontal speed calculation
    let speedMult = diffCfg.roadSpeedMult;
    if (this.phase === 'midnight') speedMult *= 1.12;
    if (p.sprintTimer > 0) {
      speedMult *= diffCfg.sprintSpeedMult;
      this.cat.leash = Math.min(
        0.95,
        this.cat.leash + (diffCfg.sprintLeashBoost / Math.max(0.1, diffCfg.sprintDuration)) * dt
      );
      this.phaseTimer += (diffCfg.sprintPhaseProgressMult - 1) * dt;
    }
    if (p.sliding && hasSocks) speedMult *= SIM_CONFIG.socksSlideMultiplier;
    if (p.quickKnitting) speedMult *= SIM_CONFIG.quickKnitSlowFactor;
    if (p.stumbleTimer > 0) speedMult *= 0.65;
    if (p.bracing && !p.sliding) speedMult *= 0.86;

    // Update Cat AI & Attacks
    const catResult = updateCatAI(
      this.cat,
      p,
      this.obstacles,
      this.stopIndex,
      this.boons,
      this.garments,
      dt,
      this.rng,
      this.eventsQueue,
      diffCfg,
      this.adaptiveHelpActive
    );

    // First-time per-attack slow-mo tutorial tracking
    const atk = this.cat.attack;
    if (atk.stage === 'telegraph' && atk.type && atk.seq !== this.lastAttackSeqSeen) {
      this.lastAttackSeqSeen = atk.seq;
      if (!this.seenAttacks.has(atk.type)) {
        this.seenAttacks.add(atk.type);
        this.tutorialAttackActive = true;
        this.tutorialHint =
          atk.type === 'gust' && hasScarf
            ? 'Freezing gale — your Long Scarf lets you glide!'
            : ATTACK_TUTORIAL_HINTS[atk.type];
      }
    } else if (this.tutorialAttackActive && atk.stage !== 'telegraph') {
      this.tutorialAttackActive = false;
      this.tutorialHint = '';
    }

    if (catResult.gustActive && hasScarf) {
      p.gliding = true;
      speedMult *= 1.2;
      if (p.y < 1.35) p.vy = Math.max(p.vy, 3.2);
      this.eventsQueue.push({ type: 'gust_glide' });
    }

    if (catResult.hitByCat) {
      this.applyCatStrikePenalty(
        this.cat.attack.type === 'gust'
          ? diffCfg.gustUnbracedLeashHit
          : diffCfg.catAttackLeashHit
      );
    }

    p.speed = p.baseSpeed * speedMult;
    p.x += p.speed * dt;
    p.stridePhase += dt * p.speed * 0.9;

    // Vertical physics + Turf Roof surface check
    const roofSupportY = this.findRoofSurfaceY(p.x, p.y, hasMittens);
    if (!p.grounded || p.y > roofSupportY) {
      const grav = p.gliding ? SIM_CONFIG.gravity * 0.35 : SIM_CONFIG.gravity;
      p.vy -= grav * dt;
      p.y += p.vy * dt;
      if (p.y <= roofSupportY) {
        p.y = roofSupportY;
        p.vy = 0;
        p.grounded = true;
        p.onRoof = roofSupportY > 0.1;
      }
    } else {
      p.y = roofSupportY;
      p.onRoof = roofSupportY > 0.1;
    }

    // Spawn shuffled chunks ahead
    this.spawner.fillAhead(p.x, this.stopIndex, this.obstacles, this.pickups);

    // Update active thrown decoys & check if Cat bats them
    for (const d of this.activeDecoys) {
      if (!d.active) continue;
      d.timer -= dt;
      d.x += d.vx * dt;
      d.y = Math.max(0, d.y + d.vy * dt);
      d.vy -= 18 * dt;
      if (d.y === 0) {
        d.vx *= 0.88;
        d.vy = 0;
      }

      if (!d.consumedByCat && d.timer < 3.15) {
        d.consumedByCat = true;
        const stallBase = SIM_CONFIG.decoyPompomStallRoad;
        const stall =
          d.kind === 'sausage'
            ? stallBase * SIM_CONFIG.decoySausageMultiplier
            : stallBase;
        const relief =
          d.kind === 'sausage'
            ? SIM_CONFIG.decoySausageLeashRelief
            : SIM_CONFIG.decoyLeashRelief;
        this.cat.distractedTimer = Math.max(this.cat.distractedTimer, stall);
        this.cat.leash = Math.min(0.95, this.cat.leash + relief);
        this.eventsQueue.push({ type: 'decoy_distract', detail: d.kind });
      }

      if (d.timer <= 0) d.active = false;
    }
    this.activeDecoys = this.activeDecoys.filter((d) => d.active);

    // Obstacle collisions & Hurðaskellir slam-doors
    this.resolveObstacles(hasMittens, hasSocks, hasHurda);

    // Collect Wool Skeins
    this.resolvePickups();

    // Check Caught state (0 hearts OR leash depleted)
    if (this.hearts <= 0 || this.cat.leash <= 0.01) {
      this.triggerCaught();
      return;
    }

    // Check Leg Completion!
    if (this.phaseTimer >= this.phaseDuration) {
      if (this.phase === 'road') {
        this.enterFarmStop(false);
      } else {
        this.clearAdaptiveHelp();
        this.triggerVictory();
      }
    }
  }

  private findRoofSurfaceY(px: number, py: number, hasMittens: boolean): number {
    for (const obs of this.obstacles) {
      if (obs.kind !== 'roof_ledge') continue;
      const halfW = obs.width * 0.5;
      if (px >= obs.x - halfW - 0.5 && px <= obs.x + halfW + 0.3) {
        // Mittens automatically climb onto the turf roof even from ground level!
        if (hasMittens && py >= 0) {
          return obs.height;
        }
        // Without mittens, only land on top if already jumping above roof lip
        if (py >= obs.height - 0.45 && this.player.vy <= 0) {
          return obs.height;
        }
      }
    }
    return 0;
  }

  private resolveObstacles(
    hasMittens: boolean,
    hasSocks: boolean,
    hasHurda: boolean
  ): void {
    const p = this.player;
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];
    const hitScale = this.adaptiveHelpActive ? SIM_CONFIG.adaptiveHelpHitScale : 1;
    const pHalfW = 0.44 * p.hitboxScale;
    const pHeight = (p.sliding || p.bracing ? 0.82 : 1.55) * p.hitboxScale;

    for (const obs of this.obstacles) {
      if (obs.kind === 'barn_door') {
        // Hurðaskellir automatically slams doors behind Sigga as she passes!
        if (!obs.slammed && p.x > obs.x + 0.4) {
          obs.slammed = true;
          if (hasHurda) {
            this.cat.doorDelayTimer = Math.max(
              this.cat.doorDelayTimer,
              SIM_CONFIG.doorSlamStallSeconds
            );
            this.cat.leash = Math.min(0.95, this.cat.leash + SIM_CONFIG.doorSlamLeashRelief);
            this.eventsQueue.push({ type: 'door_slam', detail: 'road' });
          }
        }
        continue;
      }

      if (obs.triggered) continue;
      const dx = Math.abs(p.x - obs.x);
      if (dx > obs.width * 0.46 + pHalfW) continue;

      if (obs.kind === 'roof_ledge') {
        if (hasMittens) {
          // Mittens grip & vault cleanly onto roof!
          p.y = Math.max(p.y, obs.height);
          p.grounded = true;
          p.onRoof = true;
          p.climbingTimer = 0.25;
          continue;
        }
        // Without mittens, you pass along the road in front of the shed without penalty
        continue;
      }

      if (obs.kind === 'fence') {
        if (p.y < obs.height * 0.78) {
          obs.triggered = true;
          this.applyObstaclePenalty();
        }
      } else if (obs.kind === 'eaves') {
        // Low overhead barn beam: safe if sliding/bracing OR shrunken via Stúfur crouching!
        if (p.y + pHeight > obs.y + 0.14) {
          obs.triggered = true;
          this.applyObstaclePenalty();
        }
      } else if (obs.kind === 'snow_drift') {
        // Snow drift slows unless jumped over, slid through with Socks, or Surged through!
        if (p.y < 0.42 && !(p.sliding && hasSocks) && p.sprintTimer <= 0) {
          obs.triggered = true;
          p.stumbleTimer = 0.45;
          this.cat.leash = Math.max(
            0.02,
            this.cat.leash - diffCfg.obstacleLeashHit * hitScale * 0.65
          );
          this.cat.surgeVisual = 0.7;
          this.eventsQueue.push({ type: 'hit_obstacle', detail: 'snow_drift' });
        }
      }
    }
  }

  private resolvePickups(): void {
    const p = this.player;
    for (const item of this.pickups) {
      if (item.collected) continue;
      const dx = Math.abs(p.x - item.x);
      const dy = Math.abs(p.y + 0.9 - item.y);
      if (dx < 1.15 && dy < 1.15) {
        item.collected = true;
        this.woolPickupCounter += 1;
        let bonus = 0;
        if (this.upgrades.sturdy_yarn > 0 && this.woolPickupCounter % (4 - this.upgrades.sturdy_yarn) === 0) {
          bonus = 1;
        }
        const gain = item.value + bonus;
        this.wool = Math.min(this.maxWool, this.wool + gain);
        this.woolEarnedThisRun += gain;
        this.eventsQueue.push({ type: 'wool', value: gain });
      }
    }
  }

  private applyObstaclePenalty(): void {
    if (this.player.invulnTimer > 0) return;
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];
    const hitScale = this.adaptiveHelpActive ? SIM_CONFIG.adaptiveHelpHitScale : 1;
    this.player.invulnTimer = 0.9;
    this.player.stumbleTimer = 0.55;
    this.cat.leash = Math.max(0, this.cat.leash - diffCfg.obstacleLeashHit * hitScale);
    this.cat.surgeVisual = 1.0;
    this.eventsQueue.push({ type: 'hit_obstacle' });
  }

  private applyCatStrikePenalty(amount: number): void {
    if (this.player.invulnTimer > 0) return;

    // Sweater garment acts as a 4th heart that shreds on direct Cat strike!
    const sweaterIdx = this.garments.indexOf('sweater');
    if (sweaterIdx >= 0) {
      this.garments.splice(sweaterIdx, 1);
      this.heartsLostThisRun += 1;
      this.player.invulnTimer = 1.35;
      this.cat.leash = Math.min(0.85, Math.max(0.32, this.cat.leash + 0.06));
      this.cat.surgeVisual = 1.0;
      this.showBanner('Lopapeysa Sweater shredded — absorbed the strike!', 2.2);
      this.eventsQueue.push({ type: 'sweater_saved' });
      return;
    }

    const hitScale = this.adaptiveHelpActive ? SIM_CONFIG.adaptiveHelpHitScale : 1;
    this.hearts = Math.max(0, this.hearts - 1);
    this.heartsLostThisRun += 1;
    this.player.invulnTimer = 1.1;
    this.player.stumbleTimer = 0.6;
    this.cat.leash = Math.max(0, this.cat.leash - amount * hitScale);
    this.cat.surgeVisual = 1.0;
    this.eventsQueue.push({
      type: 'hit_cat',
      detail: this.cat.attack.type ?? undefined,
      value: this.hearts
    });
  }

  private stepFarm(input: InputFrame, dt: number): void {
    if (!this.farm) return;
    const diffCfg = DIFFICULTY_CONFIGS[this.difficulty];

    const res = updateFarmBeat(
      this.farm,
      input,
      this.wool,
      this.decoys,
      this.garments,
      this.boons,
      this.upgrades.knit_rhythm,
      dt,
      this.eventsQueue,
      diffCfg,
      this.adaptiveHelpActive
    );

    if (res.woolSpent > 0) {
      this.wool = Math.max(0, this.wool - res.woolSpent);
    }
    if (res.bonusWoolEarned > 0) {
      this.wool = Math.min(this.maxWool, this.wool + res.bonusWoolEarned);
      this.woolEarnedThisRun += res.bonusWoolEarned;
    }
    if (res.decoyUsed) {
      this.decoys = Math.max(0, this.decoys - 1);
    }
    if (res.giftedGarment) {
      const idx = this.garments.indexOf(res.giftedGarment);
      if (idx >= 0) this.garments.splice(idx, 1);
    }

    if (res.caughtAtFarm) {
      // Sweater safety net can save Sigga from the final farm paw-print!
      const sweaterIdx = this.garments.indexOf('sweater');
      if (sweaterIdx >= 0) {
        this.garments.splice(sweaterIdx, 1);
        this.heartsLostThisRun += 1;
        this.farm.pawPrints = Math.max(0, this.farm.maxPawPrints - 4);
        this.farm.catStallTimer = 3.0;
        this.showBanner('Sweater tangled the Cat’s claw! Finish fast!', 2.2);
        this.eventsQueue.push({ type: 'sweater_saved' });
        return;
      }
      this.triggerCaught();
      return;
    }

    if (res.done) {
      const idx = Math.max(0, Math.min(2, this.stopIndex - 1));
      if (this.farm.childSaved) {
        this.childrenSaved += 1;
        this.childrenStatus[idx] = 'saved';
        // Fine knit delays the Cat slightly heading back onto the road!
        if (this.farm.savedMethod === 'knitted_fine') {
          this.cat.leash = Math.min(0.92, this.cat.leash + 0.1);
        }
      } else {
        this.childrenStatus[idx] = 'skipped';
      }
      this.clearAdaptiveHelp();
      if (this.allowBoons) {
        this.enterYuleLadOffer();
      } else {
        this.farm = null;
        this.enterRoadStop(this.stopIndex + 1, false);
      }
    }
  }

  private stepYuleLad(input: InputFrame): void {
    if (!this.yuleLad) return;
    if (input.chooseBoonIndex === 0 || input.chooseBoonIndex === 1) {
      const chosen = this.yuleLad.options[input.chooseBoonIndex];
      if (!this.boons.includes(chosen)) {
        this.boons.push(chosen);
      }
      if (chosen === 'stufur') {
        this.player.hitboxScale = 0.68;
      } else if (chosen === 'bjugnakraekir') {
        this.decoys = Math.min(3, this.decoys + 1);
      }
      this.eventsQueue.push({ type: 'boon_chosen', detail: chosen });
      this.yuleLad = null;

      // Advance to next Stop or Midnight Church Charge!
      this.enterRoadStop(this.stopIndex + 1, false);
    }
  }

  private triggerCaught(): void {
    const stopKey = `${this.checkpoint?.phase ?? this.phase}:${this.stopIndex}`;
    if (stopKey === this.lastCaughtStopKey) {
      this.consecutiveCatchesOnStop += 1;
    } else {
      this.lastCaughtStopKey = stopKey;
      this.consecutiveCatchesOnStop = 1;
    }
    this.adaptiveHelpActive = this.consecutiveCatchesOnStop >= 2;

    this.tutorialAttackActive = false;
    this.tutorialHint = '';
    this.phase = 'caught';
    this.summary = {
      won: false,
      difficulty: this.difficulty,
      childrenSaved: this.childrenSaved,
      totalChildren: 3,
      woolEarned: Math.max(2, this.woolEarnedThisRun),
      boonsCollected: [...this.boons],
      remainingGarments: [...this.garments],
      minLeash: this.cat.minLeashReached,
      heartsLost: this.heartsLostThisRun,
      retriesUsed: this.retriesUsed,
      durationSeconds: this.totalRunTime,
      stopReached: this.stopIndex
    };
    this.eventsQueue.push({ type: 'caught' });
  }

  private triggerVictory(): void {
    this.tutorialAttackActive = false;
    this.tutorialHint = '';
    this.phase = 'victory';
    // Bonus wool for surviving the night + saving all 3 children!
    const allSavedBonus = this.childrenSaved === 3 ? 10 : this.childrenSaved * 3;
    const totalWool = this.woolEarnedThisRun + 6 + allSavedBonus;
    this.summary = {
      won: true,
      difficulty: this.difficulty,
      childrenSaved: this.childrenSaved,
      totalChildren: 3,
      woolEarned: totalWool,
      boonsCollected: [...this.boons],
      remainingGarments: [...this.garments],
      minLeash: this.cat.minLeashReached,
      heartsLost: this.heartsLostThisRun,
      retriesUsed: this.retriesUsed,
      durationSeconds: this.totalRunTime,
      stopReached: 4
    };
    this.eventsQueue.push({ type: 'victory' });
  }

  public getSnapshot(): SimulationSnapshot {
    return {
      phase: this.phase,
      difficulty: this.difficulty,
      stopIndex: this.stopIndex,
      phaseTimer: this.phaseTimer,
      phaseDuration: this.phaseDuration,
      totalRunTime: this.totalRunTime,
      wool: this.wool,
      maxWool: this.maxWool,
      woolEarnedThisRun: this.woolEarnedThisRun,
      decoys: this.decoys,
      decoyRechargeTimer: this.decoyRechargeTimer,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      retriesRemaining: this.retriesRemaining,
      retriesUsed: this.retriesUsed,
      canRetryStop: this.canRetryStop(),
      adaptiveHelpActive: this.adaptiveHelpActive,
      slowMoActive: this.isSlowMoActive(),
      tutorialHint: this.tutorialHint,
      garments: [...this.garments],
      boons: [...this.boons],
      childrenSaved: this.childrenSaved,
      childrenStatus: [...this.childrenStatus],
      player: { ...this.player },
      cat: {
        ...this.cat,
        attack: { ...this.cat.attack }
      },
      obstacles: this.obstacles,
      pickups: this.pickups,
      activeDecoys: this.activeDecoys,
      farm: this.farm ? { ...this.farm } : null,
      yuleLad: this.yuleLad ? { ...this.yuleLad } : null,
      summary: this.summary ? { ...this.summary } : null,
      bannerText: this.bannerText,
      bannerTimer: this.bannerTimer,
      windIntensity: this.windIntensity,
      whiteoutIntensity: this.whiteoutIntensity
    };
  }
}
