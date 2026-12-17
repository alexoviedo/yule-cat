import { attackOpenOffset } from './timing';
import type {
  BoonId,
  CatAttackType,
  CatState,
  PlayerState,
  RoadObstacle,
  SimEvent
} from '../types';
import { DIFFICULTY_CONFIGS, SIM_CONFIG, type DifficultyConfig } from './config';

/**
 * Yule Cat AI & Fairness Engine:
 * - Dynamic leash distance: pressure comes from player mistakes, not unfair speed.
 * - 4 distinct telegraphed attacks (minimum 0.75s warning, boosted +0.45s with Gluggagægir).
 * - Staged introduction: Stop 1 = Swipe; Stop 2 = Swipe & Bite; Stop 3 & Midnight = all 4.
 * - Fairness guard: never schedules an attack whose strike window overlaps any road obstacle!
 */
export function createInitialCatState(
  warmHearthLevel: number,
  diffCfg: DifficultyConfig = DIFFICULTY_CONFIGS.classic
): CatState {
  const startLeash = Math.min(0.95, diffCfg.stopTargetLeash[0] + warmHearthLevel * 0.045);
  return {
    leash: startLeash,
    minLeashReached: startLeash,
    targetLeash: startLeash,
    distractedTimer: 0,
    doorDelayTimer: 0,
    surgeVisual: 0,
    attack: {
      seq: 0,
      type: null,
      stage: 'idle',
      timer: 0,
      telegraphDuration: diffCfg.stopTelegraphBase[0],
      activeDuration: 0.34,
      recoverDuration: 0.55,
      resolved: false,
      earlyReveal: false,
      pounceTargetX: 0
    },
    attackCooldown: diffCfg.stopAttackCooldownBase[0] * 0.75,
    stridePhase: 0,
    eyeFlare: 0,
    jawOpen: 0,
    pawSwipe: 0,
    crouch: 0,
    inhale: 0,
    previewType: null,
    roofMode: false
  };
}

export function updateCatAI(
  cat: CatState,
  player: PlayerState,
  obstacles: RoadObstacle[],
  stopIndex: number, // 1, 2, 3, or 4 (Midnight)
  boons: BoonId[],
  garments: string[],
  dt: number,
  rng: () => number,
  events: SimEvent[],
  diffCfg: DifficultyConfig = DIFFICULTY_CONFIGS.classic,
  adaptiveHelp = false,
  suppressAttacks = false
): { hitByCat: boolean; gustActive: boolean } {
  const stopIdx = Math.max(0, Math.min(3, stopIndex - 1));
  const hasGlugga = boons.includes('gluggagaegir');
  const hasStufur = boons.includes('stufur');
  const hasScarf = garments.includes('scarf');
  const hasSocks = garments.includes('socks');

  let hitByCat = false;
  let gustActive = false;

  cat.targetLeash = Math.min(
    0.92,
    diffCfg.stopTargetLeash[stopIdx] + (adaptiveHelp ? SIM_CONFIG.adaptiveHelpTargetLeashBonus : 0)
  );
  cat.surgeVisual = Math.max(0, cat.surgeVisual - dt * 1.9);

  // Decrement stall timers (Decoy distraction or Hurðaskellir slammed door)
  if (cat.distractedTimer > 0) {
    cat.distractedTimer = Math.max(0, cat.distractedTimer - dt);
    cat.leash = Math.min(0.95, cat.leash + dt * 0.065);
    resetAttackVisuals(cat, dt);
    if (cat.attack.stage !== 'idle') {
      cat.attack.stage = 'idle';
      cat.attack.type = null;
      cat.attackCooldown = 1.6;
    }
    cat.stridePhase += dt * 1.2;
    return { hitByCat: false, gustActive: false };
  }

  if (cat.doorDelayTimer > 0) {
    cat.doorDelayTimer = Math.max(0, cat.doorDelayTimer - dt);
    cat.leash = Math.min(0.95, cat.leash + dt * 0.045);
  }

  // Unidirectional leash drift: Cat creeps toward target when behind target; stumbles stick until player earns relief
  if (cat.leash > cat.targetLeash) {
    cat.leash -= (cat.leash - cat.targetLeash) * SIM_CONFIG.leashDriftRate * dt;
  }

  // Quick-knitting slows Sigga, letting the Cat creep slightly closer
  if (player.quickKnitting) {
    cat.leash = Math.max(0.08, cat.leash - dt * 0.055);
  }

  // Advance heavy Cat stride
  const strideSpeed = stopIndex === 4 ? 5.6 : 3.6 + (1 - cat.leash) * 1.8;
  cat.stridePhase += dt * strideSpeed;

  const dodgeRelief =
    diffCfg.cleanDodgeLeashRelief + (adaptiveHelp ? SIM_CONFIG.adaptiveHelpLeashReliefBonus : 0);

  // Attack State Machine
  const atk = cat.attack;
  if (atk.stage === 'idle') {
    resetAttackVisuals(cat, dt);
    if (suppressAttacks) {
      // Set pieces (rooftop run, sled ride, bridge, barn): the Cat never attacks during these
      cat.attackCooldown = Math.max(cat.attackCooldown, 0.9);
      cat.previewType = null;
    }
    cat.attackCooldown -= dt;
    // Gluggagægir's lantern shows the next attack's symbol early
    if (hasGlugga && !suppressAttacks && cat.attackCooldown <= 1.5 && cat.attackCooldown > 0 && cat.previewType === null) {
      cat.previewType = pickFairAttack(
        stopIndex, player, obstacles,
        Math.max(SIM_CONFIG.minTelegraphSeconds, diffCfg.stopTelegraphBase[stopIdx]),
        diffCfg.roadSpeedMult, hasSocks, rng, diffCfg.inputGapSame, diffCfg.inputGapDiff
      );
    }
    if (cat.attackCooldown <= 0 && cat.doorDelayTimer <= 0) {
      const baseTelegraph =
        diffCfg.stopTelegraphBase[stopIdx] +
        (adaptiveHelp ? SIM_CONFIG.adaptiveHelpTelegraphBonus : 0);
      const telegraph = Math.max(
        SIM_CONFIG.minTelegraphSeconds,
        baseTelegraph + (hasGlugga ? SIM_CONFIG.gluggagaegirBonusTelegraph : 0)
      );
      const candidate =
        !player.grounded || player.onRoof
          ? null
          : pickFairAttack(
              stopIndex,
              player,
              obstacles,
              telegraph,
              diffCfg.roadSpeedMult,
              hasSocks,
              rng,
              diffCfg.inputGapSame,
              diffCfg.inputGapDiff
            );
      if (candidate) {
        cat.previewType = null;
        atk.seq += 1;
        atk.type = candidate;
        atk.stage = 'telegraph';
        atk.timer = telegraph;
        atk.telegraphDuration = telegraph;
        atk.activeDuration = candidate === 'gust' ? 0.95 : 0.34;
        atk.recoverDuration = stopIndex === 4 ? 0.36 : 0.42;
        atk.resolved = false;
        atk.earlyReveal = hasGlugga;
        atk.pounceTargetX = player.x + player.baseSpeed * diffCfg.roadSpeedMult * (telegraph * 0.45);
        events.push({ type: 'cat_telegraph', detail: candidate });
      } else {
        // Delay briefly to wait for an obstacle-free / grounded window
        cat.attackCooldown = !player.grounded || player.onRoof ? 0.14 : 0.25;
      }
    }
  } else if (atk.stage === 'telegraph') {
    const prevTimer = atk.timer;
    atk.timer -= dt;
    // "NOW" cue: the moment the input window opens (matches the HUD's gold flash)
    const nowWindow =
      atk.type === 'swipe' || atk.type === 'bite' || atk.type === 'gust'
        ? attackOpenOffset(atk.type, diffCfg, hasSocks)
        : 0;
    if (nowWindow > 0 && prevTimer > nowWindow && atk.timer <= nowWindow) {
      events.push({ type: 'cat_now', detail: atk.type ?? undefined });
    }
    const progress = 1 - Math.max(0, atk.timer / Math.max(0.01, atk.telegraphDuration));
    animateTelegraph(cat, atk.type!, progress);

    if (atk.timer <= 0) {
      atk.stage = 'active';
      atk.timer = atk.activeDuration;
      events.push({ type: 'cat_strike', detail: atk.type ?? undefined });
    }
  } else if (atk.stage === 'active') {
    atk.timer -= dt;
    animateStrike(cat, atk.type!);

    if (atk.type === 'gust') {
      gustActive = true;
    }

    if (!atk.resolved) {
      const outcome = evaluateAttackResolution(atk.type!, player, hasStufur, hasScarf, rng);
      const hitWindowThreshold = Math.max(0, atk.activeDuration - diffCfg.attackActiveGrace);
      const dodgeReady =
        atk.type !== 'gust' || hasScarf || atk.timer < atk.activeDuration * 0.72;
      if (outcome === 'invuln') {
        atk.resolved = true;
      } else if (outcome === 'dodged' && dodgeReady) {
        atk.resolved = true;
        cat.leash = Math.min(0.95, cat.leash + dodgeRelief);
        events.push({ type: 'dodge_clean', detail: atk.type ?? undefined });
      } else if (outcome === 'hit' && atk.timer <= hitWindowThreshold) {
        atk.resolved = true;
        hitByCat = true;
      }
    }

    if (atk.timer <= 0) {
      // If attack finished without hitting, reward clean avoidance
      if (!atk.resolved) {
        atk.resolved = true;
        cat.leash = Math.min(0.95, cat.leash + dodgeRelief);
        events.push({ type: 'dodge_clean', detail: atk.type ?? undefined });
      }
      atk.stage = 'recover';
      atk.timer = atk.recoverDuration;
    }
  } else if (atk.stage === 'recover') {
    atk.timer -= dt;
    resetAttackVisuals(cat, dt * 2.2);
    if (atk.timer <= 0) {
      atk.stage = 'idle';
      atk.type = null;
      const baseCd = diffCfg.stopAttackCooldownBase[stopIdx];
      cat.attackCooldown = baseCd + rng() * 0.45;
    }
  }

  cat.minLeashReached = Math.min(cat.minLeashReached, cat.leash);
  return { hitByCat, gustActive };
}

/**
 * Staged introduction + wide fairness rule:
 * - Stop 1: Swipe only
 * - Stop 2: Swipe + Bite
 * - Stop 3 & Midnight: Swipe + Bite + Gust + Pounce
 * - Never starts an attack whose strike window overlaps any damaging road obstacle.
 */
function pickFairAttack(
  stopIndex: number,
  player: PlayerState,
  obstacles: RoadObstacle[],
  telegraph: number,
  roadSpeedMult: number,
  hasSocks: boolean,
  rng: () => number,
  gapSame = 2,
  gapDiff = 1.4
): CatAttackType | null {
  const pool: CatAttackType[] =
    stopIndex <= 1
      ? ['swipe']
      : stopIndex === 2
        ? ['swipe', 'bite']
        : ['swipe', 'bite', 'gust', 'pounce'];

  const effSpeed = Math.max(
    7.5,
    player.baseSpeed * roadSpeedMult * (stopIndex === 4 ? 1.12 : 1.0)
  );
  const socksOvershoot =
    hasSocks && player.sliding ? Math.max(0, player.slideTimer) * effSpeed * 0.45 : 0;

  const fairPool = pool.filter((atk) => {
    const activeDur = atk === 'gust' ? 0.95 : 0.34;
    const strikeX = player.x + effSpeed * telegraph;
    const endX = player.x + effSpeed * (telegraph + activeDur);

    for (const obs of obstacles) {
      if (obs.kind === 'roof_ledge' || obs.kind === 'barn_door' || obs.kind === 'plank_bridge') {
        continue;
      }
      const obsHalf = obs.width * 0.5;
      // Spacing rule: an attack is only allowed when the player has had gapSame/gapDiff seconds
      // since the last press (and will have the same after it), so presses never pile up.
      const obsBtn =
        obs.kind === 'eaves' || obs.kind === 'pine_branch' || obs.kind === 'frozen_stream' ? 'S' : 'J';
      const atkBtn = atk === 'swipe' ? 'J' : 'S';
      const pad = (atk === 'pounce' ? 0.8 : obsBtn === atkBtn ? gapSame : gapDiff) * effSpeed;
      if (obs.x + obsHalf + pad >= strikeX && obs.x - obsHalf - pad <= endX) {
        return false;
      }
    }
    return true;
  });

  if (fairPool.length === 0) return null;
  return fairPool[Math.floor(rng() * fairPool.length)];
}

function evaluateAttackResolution(
  type: CatAttackType,
  player: PlayerState,
  hasStufur: boolean,
  hasScarf: boolean,
  rng: () => number
): 'hit' | 'dodged' | 'invuln' | 'pending' {
  if (player.invulnTimer > 0) return 'invuln';

  if (type === 'swipe') {
    // Low sweeping claw — Jump to dodge (Stúfur lowers required jump height; rising takeoff clears cleanly!)
    const safeHeight = hasStufur ? 0.52 : 0.85;
    if (player.y >= safeHeight || player.onRoof || (!player.grounded && player.vy > 5.0 && player.y >= 0.35)) {
      return 'dodged';
    }
    return 'hit';
  }

  if (type === 'bite') {
    // High snapping jaws — Slide to dodge (Stúfur also allows tight graze on late slide/crouch!)
    if (player.sliding || player.bracing) return 'dodged';
    if (hasStufur && player.slideTimer > -0.1 && player.y < 0.15 && player.stumbleTimer <= 0 && rng() < 0.12) {
      return 'dodged';
    }
    return 'hit';
  }

  if (type === 'pounce') {
    // Ground shadow behind/at spot — Keep moving forward! Only hits if stalled (e.g. quick-knitting or stumbling)
    if (!player.quickKnitting && player.stumbleTimer <= 0 && !player.bracing) {
      return 'dodged';
    }
    // Stúfur is small enough to slide right under the pounce
    if (hasStufur && player.sliding) return 'dodged';
    return 'hit';
  }

  if (type === 'gust') {
    // Icy howl — Hold Slide to brace, OR Scarf lets you glide forward!
    if (hasScarf) {
      player.gliding = true;
      return 'dodged';
    }
    if (player.bracing || player.sliding) {
      return 'dodged';
    }
    return 'hit';
  }

  return 'pending';
}

function animateTelegraph(cat: CatState, type: CatAttackType, p: number): void {
  if (type === 'swipe') {
    cat.eyeFlare = Math.min(1, p * 1.4);
    cat.pawSwipe = Math.min(1, p * 1.1);
  } else if (type === 'bite') {
    cat.eyeFlare = Math.min(0.8, p);
    cat.jawOpen = Math.min(1, p * 1.25);
  } else if (type === 'pounce') {
    cat.eyeFlare = Math.min(0.75, p);
    cat.crouch = Math.min(1, p * 1.2);
  } else if (type === 'gust') {
    cat.inhale = Math.min(1, p * 1.3);
    cat.jawOpen = Math.min(0.75, p * 0.9);
  }
}

function animateStrike(cat: CatState, type: CatAttackType): void {
  if (type === 'swipe') {
    cat.eyeFlare = 1;
    cat.pawSwipe = 1;
  } else if (type === 'bite') {
    cat.jawOpen = 1;
    cat.eyeFlare = 0.9;
  } else if (type === 'pounce') {
    cat.crouch = 0.2;
    cat.eyeFlare = 0.9;
  } else if (type === 'gust') {
    cat.inhale = 0.3;
    cat.jawOpen = 0.85;
  }
}

function resetAttackVisuals(cat: CatState, dt: number): void {
  const decay = Math.min(1, dt * 4.5);
  cat.eyeFlare = Math.max(0, cat.eyeFlare - decay);
  cat.jawOpen = Math.max(0, cat.jawOpen - decay);
  cat.pawSwipe = Math.max(0, cat.pawSwipe - decay);
  cat.crouch = Math.max(0, cat.crouch - decay);
  cat.inhale = Math.max(0, cat.inhale - decay);
}
