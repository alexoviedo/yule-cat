import type { BoonId, FarmBeatState, GarmentId, InputFrame, SimEvent } from '../types';
import { DIFFICULTY_CONFIGS, FARM_STOPS, SIM_CONFIG, type DifficultyConfig } from './config';

/**
 * Farm Beat State Machine (~20-30s high-tension survival dilemma):
 * - Visible snow paw prints march toward the door on a heartbeat timer.
 * - Player can knit a fresh garment (~5s wooden-needle rhythm beat; clean timing = faster & fine),
 *   OR immediately hand over a worn garment (losing its ability for the rest of the night),
 *   OR bolt empty-handed to survive.
 * - Decoys and Slamming the Yard Door freeze the paw prints mid-knit!
 */
export function createFarmBeatState(
  stopIndex: number,
  knitUpgradeLevel: number,
  startingLeash: number,
  diffCfg: DifficultyConfig = DIFFICULTY_CONFIGS.classic,
  adaptiveHelp = false
): FarmBeatState {
  const idx = Math.max(0, Math.min(FARM_STOPS.length - 1, stopIndex - 1));
  const stopInfo = FARM_STOPS[idx];
  const basePawInterval =
    SIM_CONFIG.farmBasePawInterval[idx] *
    diffCfg.farmPawIntervalMult *
    (adaptiveHelp ? SIM_CONFIG.adaptiveHelpFarmPawMult : 1);

  // If the Cat was close at the end of the road, 1–2 distant paw tracks are already visible!
  const initialPaws = startingLeash < 0.35 ? 2 : startingLeash < 0.55 ? 1 : 0;

  // Loom upgrade speeds up the needle beat slightly so knitting finishes faster
  const beatPeriod = SIM_CONFIG.farmBeatPeriod * (1 - knitUpgradeLevel * 0.08);

  return {
    stopIndex,
    farmName: stopInfo.farmName,
    childName: stopInfo.childName,
    pawPrints: initialPaws,
    maxPawPrints: SIM_CONFIG.farmMaxPawPrints,
    pawProgress: 0,
    pawInterval: basePawInterval,
    catStallTimer: 0,
    doorSlamUsed: false,
    doorSlamVisualTimer: 0,
    knittingActive: false,
    stitchProgress: 0,
    stitchTarget: 6.0, // ~5 seconds at 0.84s/beat; clean stitches advance +1.4, messy +0.68
    beatPhase: 0.25,
    beatPeriod,
    cleanStitches: 0,
    messyStitches: 0,
    lastStitchFeedback: 'none',
    feedbackTimer: 0,
    childSaved: false,
    savedMethod: 'none',
    giftedGarmentId: null,
    finishDelay: 0
  };
}

export interface FarmTickResult {
  done: boolean;
  caughtAtFarm: boolean;
  woolSpent: number;
  bonusWoolEarned: number;
  decoyUsed: boolean;
  giftedGarment: GarmentId | null;
}

export function updateFarmBeat(
  farm: FarmBeatState,
  input: InputFrame,
  wool: number,
  decoys: number,
  garments: GarmentId[],
  boons: BoonId[],
  knitUpgradeLevel: number,
  dt: number,
  events: SimEvent[],
  diffCfg: DifficultyConfig = DIFFICULTY_CONFIGS.classic,
  adaptiveHelp = false
): FarmTickResult {
  const result: FarmTickResult = {
    done: false,
    caughtAtFarm: false,
    woolSpent: 0,
    bonusWoolEarned: 0,
    decoyUsed: false,
    giftedGarment: null
  };

  farm.feedbackTimer = Math.max(0, farm.feedbackTimer - dt);
  farm.doorSlamVisualTimer = Math.max(0, farm.doorSlamVisualTimer - dt);

  // Brief celebratory pause after saving child before heading out to the Yule Lad
  if (farm.childSaved) {
    farm.finishDelay -= dt;
    if (farm.finishDelay <= 0) {
      result.done = true;
    }
    return result;
  }

  // Option C: Flee early without saving child (saving every child is a bonus, not required to win)
  if (input.fleeFarmPressed) {
    result.done = true;
    return result;
  }

  // Active Stalling 1: Throw Decoy during farm beat!
  if (input.decoyPressed && decoys > 0) {
    const hasSausage = boons.includes('bjugnakraekir');
    const stall = hasSausage ? SIM_CONFIG.farmDecoyStallSausage : SIM_CONFIG.farmDecoyStallBase;
    farm.catStallTimer = Math.max(farm.catStallTimer, stall);
    result.decoyUsed = true;
    events.push({
      type: 'decoy_distract',
      detail: hasSausage ? 'sausage' : 'pompom'
    });
  }

  // Active Stalling 2: Slam the Yard Door!
  if (input.farmDoorPressed && !farm.doorSlamUsed) {
    const hasHurda = boons.includes('hurdaskellir');
    const stall = hasHurda
      ? SIM_CONFIG.farmDoorStallHurdaskellir
      : SIM_CONFIG.farmDoorStallBase;
    farm.doorSlamUsed = true;
    farm.doorSlamVisualTimer = 1.6;
    farm.catStallTimer = Math.max(farm.catStallTimer, stall);
    events.push({ type: 'door_slam', detail: 'farm' });
  }

  // Option B: Instant Garment Sacrifice (immediately hand over a worn garment!)
  if (
    input.giveGarmentIndex !== null &&
    input.giveGarmentIndex >= 0 &&
    input.giveGarmentIndex < garments.length
  ) {
    const given = garments[input.giveGarmentIndex];
    farm.childSaved = true;
    farm.savedMethod = 'gifted_garment';
    farm.giftedGarmentId = given;
    farm.finishDelay = 0.85;
    result.giftedGarment = given;
    result.bonusWoolEarned = 2;
    events.push({ type: 'child_saved', detail: `gifted:${given}` });
    return result;
  }

  // Advance wooden-needle rhythm clock
  const prevPhase = farm.beatPhase;
  farm.beatPhase = (farm.beatPhase + dt / farm.beatPeriod) % 1;
  if (farm.beatPhase < prevPhase) {
    // Beat tick crossed 0 -> play wooden needle click!
    events.push({ type: 'needle_beat' });
  }

  // Option A: Tap-in-rhythm Knitting (~5s, costs 5 wool on start)
  if (input.knitTapPressed) {
    if (!farm.knittingActive) {
      if (wool >= SIM_CONFIG.farmKnitWoolCost) {
        farm.knittingActive = true;
        result.woolSpent = SIM_CONFIG.farmKnitWoolCost;
        // Count the initiating tap as the first stitch too!
        applyStitchTap(farm, knitUpgradeLevel, events, diffCfg, adaptiveHelp);
      }
    } else {
      applyStitchTap(farm, knitUpgradeLevel, events, diffCfg, adaptiveHelp);
    }

    if (farm.knittingActive && farm.stitchProgress >= farm.stitchTarget) {
      const fine = farm.cleanStitches >= farm.messyStitches && farm.cleanStitches >= 3;
      farm.childSaved = true;
      farm.savedMethod = fine ? 'knitted_fine' : 'knitted_warm';
      farm.finishDelay = 0.9;
      result.bonusWoolEarned = fine ? 4 : 2;
      events.push({
        type: 'child_saved',
        detail: fine ? 'knitted_fine' : 'knitted_warm'
      });
      return result;
    }
  }

  // Advance Yule Cat paw tracks unless stalled!
  if (farm.catStallTimer > 0) {
    farm.catStallTimer = Math.max(0, farm.catStallTimer - dt);
  } else {
    farm.pawProgress += dt / farm.pawInterval;
    if (farm.pawProgress >= 1) {
      farm.pawProgress -= 1;
      farm.pawPrints += 1;
      events.push({ type: 'paw_step', value: farm.pawPrints });
      if (farm.pawPrints >= farm.maxPawPrints) {
        result.caughtAtFarm = true;
      }
    }
  }

  return result;
}

function applyStitchTap(
  farm: FarmBeatState,
  knitUpgradeLevel: number,
  events: SimEvent[],
  diffCfg: DifficultyConfig,
  adaptiveHelp: boolean
): void {
  // Distance to beat pulse at phase 0.0 / 1.0
  const distToBeat = Math.min(farm.beatPhase, 1 - farm.beatPhase);
  const cleanWindow =
    0.2 +
    knitUpgradeLevel * 0.04 +
    diffCfg.farmCleanWindowBonus +
    (adaptiveHelp ? SIM_CONFIG.adaptiveHelpFarmWindowBonus : 0);

  if (distToBeat <= cleanWindow) {
    farm.stitchProgress += 1.42;
    farm.cleanStitches += 1;
    farm.lastStitchFeedback = 'clean';
    farm.feedbackTimer = 0.45;
    events.push({ type: 'stitch_clean' });
  } else {
    // Messy timing still advances cleanly — never a brick wall!
    farm.stitchProgress += 0.72;
    farm.messyStitches += 1;
    farm.lastStitchFeedback = 'messy';
    farm.feedbackTimer = 0.45;
    events.push({ type: 'stitch_messy' });
  }
}
