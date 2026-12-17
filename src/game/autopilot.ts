import type { BoonId, InputFrame, SimulationSnapshot } from '../types';
import { SIM_CONFIG } from './config';

export interface AutopilotProfile {
  /** Probability of reacting cleanly to a Cat attack (beyond wrongAnswerRate) */
  reactionAccuracy: number;
  /** Probability of dodging a road obstacle cleanly */
  obstacleAccuracy: number;
  /** Min human reaction delay in seconds before acting on a Cat attack */
  reactionDelayMin: number;
  /** Max human reaction delay in seconds before acting on a Cat attack */
  reactionDelayMax: number;
  /** Probability of picking the wrong answer to a Cat attack (~10% for human-like) */
  wrongAnswerRate: number;
  /** Probability of jumping/sliding late on an obstacle or attack */
  lateJumpRate: number;
  /** Probability of hitting a clean rhythm beat while knitting */
  knitRhythmAccuracy: number;
  /** Leash threshold under which the bot throws an emergency decoy */
  decoyLeashThreshold: number;
  /** Leash threshold under which the bot activates Warmth Surge sprint */
  sprintLeashThreshold: number;
  /** Whether the bot throws proactive decoys whenever at 1 Warmth Heart */
  proactiveHeartDecoy: boolean;
}

export const HUMAN_LIKE_PROFILE: AutopilotProfile = {
  reactionAccuracy: 0.90,
  obstacleAccuracy: 0.88,
  reactionDelayMin: 0.25,
  reactionDelayMax: 0.40,
  wrongAnswerRate: 0.10,
  lateJumpRate: 0.16,
  knitRhythmAccuracy: 0.76,
  decoyLeashThreshold: 0.26,
  sprintLeashThreshold: 0.50,
  proactiveHeartDecoy: false
};

/** A casual first-time player on a touch screen: slow to react, often early or late, misses cues. */
export const NOVICE_PROFILE: AutopilotProfile = {
  reactionAccuracy: 0.80,
  obstacleAccuracy: 0.78,
  reactionDelayMin: 0.35,
  reactionDelayMax: 0.60,
  wrongAnswerRate: 0.16,
  lateJumpRate: 0.28,
  knitRhythmAccuracy: 0.62,
  decoyLeashThreshold: 0.22,
  sprintLeashThreshold: 0.40,
  proactiveHeartDecoy: false
};

export const PERFECT_PROFILE: AutopilotProfile = {
  reactionAccuracy: 1.0,
  obstacleAccuracy: 1.0,
  reactionDelayMin: 0.05,
  reactionDelayMax: 0.08,
  wrongAnswerRate: 0.0,
  lateJumpRate: 0.0,
  knitRhythmAccuracy: 0.98,
  decoyLeashThreshold: 0.42,
  sprintLeashThreshold: 0.62,
  proactiveHeartDecoy: true
};

export const DEFAULT_AUTOPILOT_PROFILE: AutopilotProfile = {
  reactionAccuracy: 0.94,
  obstacleAccuracy: 0.94,
  reactionDelayMin: 0.14,
  reactionDelayMax: 0.22,
  wrongAnswerRate: 0.02,
  lateJumpRate: 0.04,
  knitRhythmAccuracy: 0.88,
  decoyLeashThreshold: 0.38,
  sprintLeashThreshold: 0.55,
  proactiveHeartDecoy: true
};

/**
 * Toggleable & headless Autopilot Bot that plays through the full 3-Stop Night + Midnight Finish.
 * Supports both a realistic human-like profile (0.25-0.40s delay, ~10% wrong answers, occasional
 * late jumps) and a near-perfect skill profile for balance verification.
 */
export class AutopilotBot {
  private readonly profile: AutopilotProfile;
  private rng: () => number;

  private lastAttackKey = '';
  private attackDecisionMiss = false;
  private attackWrongAnswer = false;
  private attackLate = false;
  private currentReactionDelay = 0.3;
  private lastObstacleDecidedId = -1;
  private obstacleMiss = false;
  private obstacleLate = false;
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
    this.attackWrongAnswer = false;
    this.attackLate = false;
    this.currentReactionDelay = this.profile.reactionDelayMin;
    this.lastObstacleDecidedId = -1;
    this.obstacleMiss = false;
    this.obstacleLate = false;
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
      sprintPressed: false,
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
    const sp = snapshot.setPiece;
    const hiding = !!sp && sp.kind === 'barn_hide' && sp.active;
    // Barn hide: stay perfectly still while the Cat's eye sweeps past
    if (hiding) return;
    const onBridge = !!sp && sp.kind === 'plank_bridge' && sp.active;
    const sledding = p.sledding;

    // 1. Emergency Decoy throw based on profile discipline
    if (
      (cat.leash < this.profile.decoyLeashThreshold ||
        (this.profile.proactiveHeartDecoy && snapshot.hearts <= 1)) &&
      snapshot.decoys > 0 &&
      cat.distractedTimer <= 0
    ) {
      frame.decoyPressed = true;
    }

    // 1b. Warmth Surge sprint when Cat creeps close or after recovering from a stumble
    if (
      !sledding &&
      p.sprintCooldown <= 0 &&
      p.sprintTimer <= 0 &&
      (cat.leash < this.profile.sprintLeashThreshold || p.stumbleTimer > 0.1) &&
      cat.distractedTimer <= 0
    ) {
      frame.sprintPressed = true;
    }

    // 2. React to telegraphed Yule Cat attacks
    if (atk.type && (atk.stage === 'telegraph' || atk.stage === 'active')) {
      const key = `${snapshot.stopIndex}:${atk.seq}`;
      if (key !== this.lastAttackKey) {
        this.lastAttackKey = key;
        const span = Math.max(0, this.profile.reactionDelayMax - this.profile.reactionDelayMin);
        this.currentReactionDelay = this.profile.reactionDelayMin + this.rng() * span;
        this.attackWrongAnswer = this.rng() < this.profile.wrongAnswerRate;
        this.attackDecisionMiss =
          !this.attackWrongAnswer && this.rng() > this.profile.reactionAccuracy;
        let rushLateRate = 0;
        if (this.profile.lateJumpRate > 0) {
          const margin = atk.telegraphDuration - this.currentReactionDelay;
          rushLateRate = Math.max(0, (0.72 - margin) * 0.55);
        }
        this.attackLate =
          !this.attackWrongAnswer &&
          this.rng() < this.profile.lateJumpRate * 0.75 + rushLateRate;
      }

      const elapsedTelegraph = atk.telegraphDuration - atk.timer;
      const readyToAct =
        atk.stage === 'active' || elapsedTelegraph >= this.currentReactionDelay;

      if (readyToAct) {
        if (this.attackWrongAnswer) {
          // ~10% wrong answer: perform a mistimed/wrong counter!
          if (atk.type === 'swipe' && (atk.timer < 0.34 || atk.stage === 'active')) {
            frame.slidePressed = !p.sliding;
            frame.slideHeld = true;
          } else if (atk.type === 'bite' && (atk.timer < 0.36 || atk.stage === 'active')) {
            frame.jumpPressed = true;
            frame.jumpHeld = true;
          } else if (atk.type === 'gust' && !snapshot.garments.includes('scarf')) {
            frame.jumpPressed = true;
          } else if (atk.type === 'pounce') {
            frame.slideHeld = true;
          }
        } else if (!this.attackDecisionMiss) {
          const lateGate =
            !this.attackLate || (atk.stage === 'active' && atk.timer < atk.activeDuration - 0.10);
          if (lateGate) {
            if (atk.type === 'swipe' && (atk.timer < 0.44 || atk.stage === 'active')) {
              frame.jumpPressed = true;
              frame.jumpHeld = true;
            } else if (atk.type === 'bite' && (atk.timer < 0.42 || atk.stage === 'active')) {
              frame.slidePressed = !p.sliding;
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
      }
    }

    // 3. React to upcoming hazardous road obstacles (never let roof_ledge or barn_door shadow them)
    const upcoming = snapshot.obstacles.find(
      (o) =>
        !o.triggered &&
        (o.kind === 'fence' ||
          o.kind === 'eaves' ||
          o.kind === 'snow_drift' ||
          o.kind === 'snowball' ||
          o.kind === 'log_sled' ||
          o.kind === 'sheep' ||
          o.kind === 'pine_branch' ||
          o.kind === 'frozen_stream') &&
        o.x + o.width * 0.5 > p.x - 0.55 &&
        o.x < p.x + 5.2
    );
    if (upcoming) {
      if (upcoming.id !== this.lastObstacleDecidedId) {
        this.lastObstacleDecidedId = upcoming.id;
        this.obstacleMiss = this.rng() > this.profile.obstacleAccuracy;
        this.obstacleLate = this.rng() < this.profile.lateJumpRate;
      }

      if (!this.obstacleMiss) {
        const dist = upcoming.x - p.x;
        const dodgingLowAttack =
          (frame.slideHeld || frame.slidePressed) &&
          atk.type !== null &&
          (atk.type === 'bite' || atk.type === 'gust') &&
          (atk.stage === 'active' || (atk.stage === 'telegraph' && atk.timer < 0.28));

        const jumpy =
          upcoming.kind === 'fence' ||
          upcoming.kind === 'snowball' ||
          upcoming.kind === 'log_sled' ||
          upcoming.kind === 'sheep';
        if (jumpy) {
          // A rolling snowball closes faster than a fence, so jump a little earlier
          const lead = upcoming.kind === 'snowball' ? 1.35 : 1;
          const triggerDist = this.obstacleLate ? 0.55 * lead : 3.1 * lead;
          if (dist < triggerDist && dist > 0.05 && (!dodgingLowAttack || dist <= 2.4)) {
            frame.jumpPressed = true;
            frame.jumpHeld = true;
          }
        } else if (
          upcoming.kind === 'eaves' ||
          upcoming.kind === 'pine_branch' ||
          upcoming.kind === 'frozen_stream'
        ) {
          const triggerDist = this.obstacleLate ? 0.65 : 3.6;
          if (sledding) {
            // The sled can't slide; hop instead
            if (dist < 2.6 && dist > 0.05) {
              frame.jumpPressed = true;
              frame.jumpHeld = true;
            }
          } else
          if (dist < triggerDist && dist > -(upcoming.width * 0.5 + 0.5)) {
            frame.slidePressed = !p.sliding;
            frame.slideHeld = true;
          }
        } else if (upcoming.kind === 'snow_drift') {
          const triggerDist = this.obstacleLate ? 0.55 : 2.9;
          if (snapshot.garments.includes('socks')) {
            if (dist < triggerDist && dist > -(upcoming.width * 0.5 + 0.35)) {
              frame.slidePressed = !p.sliding;
              frame.slideHeld = true;
            }
          } else if (dist < triggerDist && dist > 0.05 && (!dodgingLowAttack || dist <= 2.4)) {
            frame.jumpPressed = true;
            frame.jumpHeld = true;
          }
        }
      }
    }

    // 4. Opportunistic Quick-Knit when safe & decoy empty (never when low on hearts!)
    if (
      !onBridge &&
      !sledding &&
      snapshot.decoys === 0 &&
      snapshot.hearts > 1 &&
      snapshot.wool >= SIM_CONFIG.farmKnitWoolCost + SIM_CONFIG.quickKnitWoolCost &&
      cat.leash > 0.58 &&
      atk.stage === 'idle' &&
      !upcoming &&
      snapshot.phase === 'road'
    ) {
      frame.quickKnitHeld = true;
    }
  }

  private chalReadyPrev = false;
  private chalTimer = 0;
  private chalWill = true;
  private chalWrongCooldown = 0;

  private decideChallenge(snapshot: SimulationSnapshot, frame: InputFrame, dt: number): void {
    const farm = snapshot.farm!;
    const c = farm.chal!;
    if (!farm.knittingActive) {
      // Start the challenge (pays the wool)
      frame.knitTapPressed = true;
      return;
    }
    this.chalWrongCooldown = Math.max(0, this.chalWrongCooldown - dt);
    let ready = false;
    if (c.kind === 'untangle') {
      ready = Math.abs(c.cursor - (c.targets[c.step] ?? -9)) <= 0.055;
    } else if (c.kind === 'candles') {
      ready = Math.floor(c.cursor) % 4 === c.targets[c.step] && c.cursor - Math.floor(c.cursor) < 0.55;
    } else {
      ready = [0, 1, 2, 3].some((i) => {
        const ahead = ((i + 0.5) / 4 - c.cursor) * c.dir;
        return !c.closed[i] && ahead >= 0.04 && ahead <= 0.26;
      });
    }
    if (ready && !this.chalReadyPrev) {
      this.chalWill = this.rng() < this.profile.knitRhythmAccuracy;
      this.chalTimer = 0.05 + this.rng() * 0.1;
    }
    this.chalReadyPrev = ready;
    if (ready) {
      this.chalTimer -= dt;
      if (this.chalWill && this.chalTimer <= 0) {
        frame.knitTapPressed = true;
        this.chalReadyPrev = false;
        this.chalTimer = 0.3;
      }
    } else if (!this.chalWill && this.chalWrongCooldown <= 0) {
      // A fumbled tap at the wrong moment
      frame.knitTapPressed = true;
      this.chalWill = true;
      this.chalWrongCooldown = 1.0;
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

    // 3a. Rotating challenges (untangle / shutters / candle relay): one-button timing
    if (farm.chal && (farm.knittingActive || snapshot.wool >= SIM_CONFIG.farmKnitWoolCost)) {
      this.decideChallenge(snapshot, frame, dt);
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
