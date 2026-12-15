import type { BoonId, InputFrame, SimulationSnapshot } from '../types';
import { SIM_CONFIG } from './config';

export interface AutopilotProfile {
  /** Probability of reacting cleanly to a Cat attack without a human slip-up */
  reactionAccuracy: number;
  /** Probability of dodging a road obstacle cleanly */
  obstacleAccuracy: number;
  /** Human reaction delay in seconds before acting on a Cat attack */
  reactionDelay: number;
  /** Probability of hitting a clean rhythm beat while knitting */
  knitRhythmAccuracy: number;
}

export const DEFAULT_AUTOPILOT_PROFILE: AutopilotProfile = {
  reactionAccuracy: 0.72,
  obstacleAccuracy: 0.82,
  reactionDelay: 0.28,
  knitRhythmAccuracy: 0.74
};

/**
 * Toggleable & headless Autopilot Bot that plays through the full 3-Stop Night + Midnight Finish.
 * Uses realistic human-like reaction jitter so balance testing measures genuine fairness
 * and ensures no boon pair trivializes the Yule Cat while every pair stays reliably winnable.
 */
export class AutopilotBot {
  private readonly profile: AutopilotProfile;
  private rng: () => number;

  private lastAttackKey = '';
  private attackDecisionMiss = false;
  private lastObstacleDecidedId = -1;
  private obstacleMiss = false;
  private lastFarmBeatCycle = -1;
  private knitCooldown = 0;
  private boonSelectDelay = 0.55;
  private preferredBoons: BoonId[] = [];

  constructor(
    profile: AutopilotProfile = DEFAULT_AUTOPILOT_PROFILE,
    rng: () => number = Math.random
  ) {
    this.profile = profile;
    this.rng = rng;
  }

  public setPreferredBoons(boons: BoonId[]): void {
    this.preferredBoons = [...boons];
  }

  public reset(rng?: () => number): void {
    if (rng) this.rng = rng;
    this.lastAttackKey = '';
    this.attackDecisionMiss = false;
    this.lastObstacleDecidedId = -1;
    this.obstacleMiss = false;
    this.lastFarmBeatCycle = -1;
    this.knitCooldown = 0;
    this.boonSelectDelay = 0.55;
  }

  public computeInput(snapshot: SimulationSnapshot, dt: number): InputFrame {
    const frame: InputFrame = {
      jumpPressed: false,
      jumpHeld: false,
      slideHeld: false,
      slidePressed: false,
      decoyPressed: false,
      quickKnitHeld: false,
      knitTapPressed: false,
      farmDoorPressed: false,
      giveGarmentIndex: null,
      fleeFarmPressed: false,
      chooseBoonIndex: null
    };

    if (snapshot.phase === 'road' || snapshot.phase === 'midnight') {
      this.decideRoad(snapshot, frame);
    } else if (snapshot.phase === 'farm') {
      this.decideFarm(snapshot, frame, dt);
    } else if (snapshot.phase === 'yule_lad') {
      this.boonSelectDelay -= dt;
      if (this.boonSelectDelay <= 0 && snapshot.yuleLad) {
        const opts = snapshot.yuleLad.options;
        const prefIdx = opts.findIndex((b) => this.preferredBoons.includes(b));
        frame.chooseBoonIndex = prefIdx >= 0 ? prefIdx : Math.floor(this.rng() * 2);
        this.boonSelectDelay = 0.55;
      }
    }

    return frame;
  }

  private decideRoad(snapshot: SimulationSnapshot, frame: InputFrame): void {
    const p = snapshot.player;
    const cat = snapshot.cat;
    const atk = cat.attack;

    // 1. Emergency Decoy throw when Cat leash gets dangerously close!
    if (cat.leash < 0.42 && snapshot.decoys > 0 && cat.distractedTimer <= 0) {
      frame.decoyPressed = true;
    }

    // 2. React to telegraphed Yule Cat attacks
    if (atk.type && (atk.stage === 'telegraph' || atk.stage === 'active')) {
      const key = `${snapshot.stopIndex}:${atk.type}:${Math.round(snapshot.phaseTimer)}`;
      if (key !== this.lastAttackKey) {
        this.lastAttackKey = key;
        // Gluggagægir's early warning improves human reaction reliability!
        const accuracyBoost = atk.earlyReveal ? 0.11 : 0;
        this.attackDecisionMiss =
          this.rng() > Math.min(0.97, this.profile.reactionAccuracy + accuracyBoost);
      }

      const elapsedTelegraph = atk.telegraphDuration - atk.timer;
      const readyToAct =
        atk.stage === 'active' || elapsedTelegraph >= this.profile.reactionDelay;

      if (!this.attackDecisionMiss && readyToAct) {
        if (atk.type === 'swipe' && (atk.timer < 0.32 || atk.stage === 'active')) {
          frame.jumpPressed = true;
          frame.jumpHeld = true;
        } else if (atk.type === 'bite' && (atk.timer < 0.35 || atk.stage === 'active')) {
          frame.slidePressed = true;
          frame.slideHeld = true;
        } else if (atk.type === 'gust') {
          if (!snapshot.garments.includes('scarf')) {
            frame.slidePressed = !p.sliding;
            frame.slideHeld = true;
          }
        }
        // For 'pounce', simply keep running (do not quick-knit or brace!)
      }
    }

    // 3. React to upcoming road obstacles
    const upcoming = snapshot.obstacles.find(
      (o) => !o.triggered && o.x > p.x - 0.2 && o.x < p.x + 4.4
    );
    if (upcoming) {
      if (upcoming.id !== this.lastObstacleDecidedId) {
        this.lastObstacleDecidedId = upcoming.id;
        this.obstacleMiss = this.rng() > this.profile.obstacleAccuracy;
      }

      if (!this.obstacleMiss) {
        const dist = upcoming.x - p.x;
        if (upcoming.kind === 'fence' && dist < 3.1 && dist > 0.3) {
          frame.jumpPressed = true;
          frame.jumpHeld = true;
        } else if (upcoming.kind === 'eaves' && dist < 3.6 && dist > -0.6) {
          frame.slidePressed = !p.sliding;
          frame.slideHeld = true;
        } else if (upcoming.kind === 'snow_drift' && dist < 2.9 && dist > 0.2) {
          if (snapshot.garments.includes('socks')) {
            frame.slidePressed = !p.sliding;
            frame.slideHeld = true;
          } else {
            frame.jumpPressed = true;
            frame.jumpHeld = true;
          }
        }
      }
    }

    // 4. Opportunistic Quick-Knit when safe & decoy empty
    if (
      snapshot.decoys === 0 &&
      snapshot.wool >= SIM_CONFIG.farmKnitWoolCost + SIM_CONFIG.quickKnitWoolCost &&
      cat.leash > 0.56 &&
      atk.stage === 'idle' &&
      !upcoming &&
      snapshot.phase === 'road'
    ) {
      frame.quickKnitHeld = true;
    }
  }

  private decideFarm(
    snapshot: SimulationSnapshot,
    frame: InputFrame,
    dt: number
  ): void {
    const farm = snapshot.farm;
    if (!farm || farm.childSaved) return;

    this.knitCooldown = Math.max(0, this.knitCooldown - dt);
    const pawsRemaining = farm.maxPawPrints - farm.pawPrints;

    // 1. Stall the Cat using yard door or decoy if paws get past halfway!
    if (pawsRemaining <= 5 && !farm.doorSlamUsed && farm.catStallTimer <= 0.1) {
      frame.farmDoorPressed = true;
      return;
    }
    if (pawsRemaining <= 4 && snapshot.decoys > 0 && farm.catStallTimer <= 0.1) {
      frame.decoyPressed = true;
      return;
    }

    // 2. If critically close to being caught, sacrifice a worn garment or flee!
    if (pawsRemaining <= 2) {
      if (snapshot.garments.length > 0) {
        frame.giveGarmentIndex = snapshot.garments.length - 1;
      } else {
        frame.fleeFarmPressed = true;
      }
      return;
    }

    // 3. Prefer knitting a fresh garment if we have 5+ wool
    if (farm.knittingActive || snapshot.wool >= SIM_CONFIG.farmKnitWoolCost) {
      const distToBeat = Math.min(farm.beatPhase, 1 - farm.beatPhase);
      const beatCycle = Math.floor(snapshot.phaseTimer / farm.beatPeriod);
      if (this.knitCooldown <= 0 && beatCycle !== this.lastFarmBeatCycle) {
        const hitClean = this.rng() < this.profile.knitRhythmAccuracy;
        if ((hitClean && distToBeat < 0.14) || (!hitClean && distToBeat > 0.25)) {
          frame.knitTapPressed = true;
          this.lastFarmBeatCycle = beatCycle;
          this.knitCooldown = farm.beatPeriod * 0.6;
        }
      }
      return;
    }

    // 4. Not enough wool -> hand over a worn garment (keeping Sweater/Pompom last if possible)
    if (snapshot.garments.length > 0) {
      frame.giveGarmentIndex = 0;
    } else {
      frame.fleeFarmPressed = true;
    }
  }
}
