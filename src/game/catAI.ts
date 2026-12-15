import type {
  BoonId,
  CatAttackType,
  CatState,
  PlayerState,
  RoadObstacle,
  SimEvent
} from '../types';
import { SIM_CONFIG } from './config';

/**
 * Yule Cat AI & Fairness Engine:
 * - Dynamic leash distance: pressure comes from player mistakes, not unfair speed.
 * - 4 distinct telegraphed attacks (minimum 0.75s warning, boosted +0.45s with Gluggagægir).
 * - Escalation: Stop 1 = Stalking (Swipe only); Stop 2-3 = Hunting (all 4); Midnight = Frenzy.
 * - Fairness guard: never schedules an attack that conflicts with an immediate road obstacle!
 */
export function createInitialCatState(warmHearthLevel: number): CatState {
  const startLeash = Math.min(0.92, SIM_CONFIG.stopTargetLeash[0] + warmHearthLevel * 0.045);
  return {
    leash: startLeash,
    minLeashReached: startLeash,
    targetLeash: startLeash,
    distractedTimer: 0,
    doorDelayTimer: 0,
    surgeVisual: 0,
    attack: {
      type: null,
      stage: 'idle',
      timer: 0,
      telegraphDuration: SIM_CONFIG.stopTelegraphBase[0],
      activeDuration: 0.34,
      recoverDuration: 0.55,
      resolved: false,
      earlyReveal: false,
      pounceTargetX: 0
    },
    attackCooldown: 3.4,
    stridePhase: 0,
    eyeFlare: 0,
    jawOpen: 0,
    pawSwipe: 0,
    crouch: 0,
    inhale: 0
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
  events: SimEvent[]
): { hitByCat: boolean; gustActive: boolean } {
  const stopIdx = Math.max(0, Math.min(3, stopIndex - 1));
  const hasGlugga = boons.includes('gluggagaegir');
  const hasStufur = boons.includes('stufur');
  const hasScarf = garments.includes('scarf');

  let hitByCat = false;
  let gustActive = false;

  cat.targetLeash = SIM_CONFIG.stopTargetLeash[stopIdx];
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

  // Gentle leash drift toward stop target (pressure comes from mistakes, not passive insta-death)
  const drift = (cat.targetLeash - cat.leash) * SIM_CONFIG.leashDriftRate * dt;
  cat.leash += drift;

  // Quick-knitting slows Sigga, letting the Cat creep slightly closer
  if (player.quickKnitting) {
    cat.leash = Math.max(0.08, cat.leash - dt * 0.055);
  }

  // Advance heavy Cat stride
  const strideSpeed = stopIndex === 4 ? 5.6 : 3.6 + (1 - cat.leash) * 1.8;
  cat.stridePhase += dt * strideSpeed;

  // Attack State Machine
  const atk = cat.attack;
  if (atk.stage === 'idle') {
    resetAttackVisuals(cat, dt);
    cat.attackCooldown -= dt;
    if (cat.attackCooldown <= 0 && cat.doorDelayTimer <= 0) {
      const candidate = pickFairAttack(stopIndex, player, obstacles, rng);
      if (candidate) {
        const baseTelegraph = SIM_CONFIG.stopTelegraphBase[stopIdx];
        const telegraph = Math.max(
          SIM_CONFIG.minTelegraphSeconds,
          baseTelegraph + (hasGlugga ? SIM_CONFIG.gluggagaegirBonusTelegraph : 0)
        );
        atk.type = candidate;
        atk.stage = 'telegraph';
        atk.timer = telegraph;
        atk.telegraphDuration = telegraph;
        atk.activeDuration = candidate === 'gust' ? 0.95 : 0.34;
        atk.recoverDuration = stopIndex === 4 ? 0.48 : 0.65;
        atk.resolved = false;
        atk.earlyReveal = hasGlugga;
        atk.pounceTargetX = player.x + player.baseSpeed * (telegraph * 0.45);
        events.push({ type: 'cat_telegraph', detail: candidate });
      } else {
        // Delay slightly to avoid overlapping an obstacle unfairly
        cat.attackCooldown = 0.45;
      }
    }
  } else if (atk.stage === 'telegraph') {
    atk.timer -= dt;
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
      const outcome = evaluateAttackResolution(atk.type!, player, hasStufur, hasScarf);
      if (outcome === 'hit') {
        atk.resolved = true;
        hitByCat = true;
      } else if (outcome === 'dodged' && atk.timer < atk.activeDuration * 0.45) {
        atk.resolved = true;
        cat.leash = Math.min(0.95, cat.leash + SIM_CONFIG.cleanDodgeLeashRelief);
        events.push({ type: 'dodge_clean', detail: atk.type ?? undefined });
      }
    }

    if (atk.timer <= 0) {
      // If attack finished without hitting, reward clean avoidance
      if (!atk.resolved) {
        atk.resolved = true;
        cat.leash = Math.min(0.95, cat.leash + SIM_CONFIG.cleanDodgeLeashRelief);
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
      // Escalating cadence across stops
      const baseCd =
        stopIndex === 1 ? 3.5 : stopIndex === 2 ? 2.85 : stopIndex === 3 ? 2.45 : 1.85;
      cat.attackCooldown = baseCd + rng() * 0.95;
    }
  }

  cat.minLeashReached = Math.min(cat.minLeashReached, cat.leash);
  return { hitByCat, gustActive };
}

/**
 * Fairness rule: checks upcoming obstacles near strike window so the Cat NEVER forces
 * a Slide directly into a Jump fence or a Jump directly into low Barn Eaves.
 */
function pickFairAttack(
  stopIndex: number,
  player: PlayerState,
  obstacles: RoadObstacle[],
  rng: () => number
): CatAttackType | null {
  const pool: CatAttackType[] =
    stopIndex === 1 ? ['swipe'] : ['swipe', 'bite', 'pounce', 'gust'];

  const strikeLookaheadStart = player.x + 6.5;
  const strikeLookaheadEnd = player.x + 14.5;

  let hasJumpObstacle = false;
  let hasSlideObstacle = false;
  for (const obs of obstacles) {
    if (obs.x >= strikeLookaheadStart && obs.x <= strikeLookaheadEnd) {
      if (obs.kind === 'fence' || obs.kind === 'snow_drift') hasJumpObstacle = true;
      if (obs.kind === 'eaves') hasSlideObstacle = true;
    }
  }

  const fairPool = pool.filter((atk) => {
    if (atk === 'swipe' && hasSlideObstacle) return false; // Swipe needs jump; eaves need slide
    if ((atk === 'bite' || atk === 'gust') && hasJumpObstacle) return false; // Bite/Gust need slide/brace; fence needs jump
    return true;
  });

  if (fairPool.length === 0) return null;
  return fairPool[Math.floor(rng() * fairPool.length)];
}

function evaluateAttackResolution(
  type: CatAttackType,
  player: PlayerState,
  hasStufur: boolean,
  hasScarf: boolean
): 'hit' | 'dodged' | 'pending' {
  if (player.invulnTimer > 0) return 'dodged';

  if (type === 'swipe') {
    // Low sweeping claw — Jump to dodge (Stúfur lowers required jump height!)
    const safeHeight = hasStufur ? 0.52 : 0.85;
    if (player.y >= safeHeight || player.onRoof) return 'dodged';
    return 'hit';
  }

  if (type === 'bite') {
    // High snapping jaws — Slide to dodge (Stúfur also allows tight graze on late slide/crouch!)
    if (player.sliding || player.bracing) return 'dodged';
    if (hasStufur && player.slideTimer > -0.1 && player.y < 0.15 && player.stumbleTimer <= 0 && Math.random() < 0.35) {
      return 'dodged';
    }
    return 'hit';
  }

  if (type === 'pounce') {
    // Ground shadow behind/at spot — Keep moving forward! Only hits if stalled (e.g. quick-knitting or stumbling)
    if (!player.quickKnitting && player.stumbleTimer <= 0 && !player.bracing) {
      return 'dodged';
    }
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
