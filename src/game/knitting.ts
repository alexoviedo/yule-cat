import type {
  BoonId,
  FarmBeatState,
  FarmChallengeKind,
  FarmChallengeState,
  GarmentId,
  InputFrame,
  SimEvent
} from '../types';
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
  adaptiveHelp = false,
  challenge: FarmChallengeKind = 'knit',
  seed = 1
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
    challenge,
    chal: createChallengeState(challenge, seed + stopIndex * 101),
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

function lcg(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CHALLENGE_TOTAL = 4;

/** Build the starting state for the untangle / shutters / candle-relay farm challenges. */
function createChallengeState(kind: FarmChallengeKind, seed: number): FarmChallengeState | null {
  if (kind === 'knit') return null;
  const rnd = lcg(seed);
  const base: FarmChallengeState = {
    kind,
    step: 0,
    total: CHALLENGE_TOTAL,
    cursor: 0,
    dir: 1,
    targets: [],
    closed: [false, false, false, false],
    misses: 0,
    hint: ''
  };
  if (kind === 'untangle') {
    // 4 knots spread along the skein, in sweep order but not evenly spaced
    base.targets = [0.14 + rnd() * 0.08, 0.36 + rnd() * 0.08, 0.58 + rnd() * 0.08, 0.8 + rnd() * 0.08];
    base.hint = 'Pull each knot loose as the thread passes it';
  } else if (kind === 'shutters') {
    base.cursor = 0;
    base.hint = 'Shut each window before the eye reaches it';
  } else {
    // Candle relay: light 4 windows in the shown order (no immediate repeats)
    const order: number[] = [];
    let prev = -1;
    for (let i = 0; i < CHALLENGE_TOTAL; i++) {
      let n = Math.floor(rnd() * 4);
      if (n === prev) n = (n + 1 + Math.floor(rnd() * 3)) % 4;
      order.push(n);
      prev = n;
    }
    base.targets = order;
    base.cursor = 0;
    base.hint = 'Light the windows in the order shown';
  }
  return base;
}

export interface ChallengeTapResult {
  hit: boolean;
  miss: boolean;
  done: boolean;
}

const SHUTTER_X = [0.125, 0.375, 0.625, 0.875];
const CANDLE_STEP_SECONDS = 0.62;

/** Advance the sweeping cursor / eye. Shutters that the eye passes while open count as a miss. */
function tickChallenge(farm: FarmBeatState, dt: number, events: SimEvent[]): void {
  const c = farm.chal;
  if (!c || farm.childSaved) return;
  if (c.kind === 'candles') {
    const before = Math.floor(c.cursor);
    c.cursor = (c.cursor + dt / CANDLE_STEP_SECONDS) % 4;
    void before;
    return;
  }
  const speed = c.kind === 'untangle' ? 0.4 : 0.34;
  const prev = c.cursor;
  c.cursor += c.dir * speed * dt;
  if (c.cursor >= 1) {
    c.cursor = 1;
    c.dir = -1;
  } else if (c.cursor <= 0) {
    c.cursor = 0;
    c.dir = 1;
  }
  if (c.kind === 'shutters' && farm.knittingActive) {
    for (let i = 0; i < 4; i++) {
      if (c.closed[i]) continue;
      const crossed = (prev - SHUTTER_X[i]) * (c.cursor - SHUTTER_X[i]) < 0;
      if (crossed) {
        c.misses += 1;
        farm.pawProgress += 0.12;
        farm.lastStitchFeedback = 'tangle';
        farm.feedbackTimer = 0.5;
        c.hint = 'The eye slipped past an open window!';
        events.push({ type: 'challenge_miss' });
      }
    }
  }
}

/** One tap during a non-knit challenge. */
function tapChallenge(
  farm: FarmBeatState,
  events: SimEvent[],
  knitUpgradeLevel: number,
  adaptiveHelp: boolean
): ChallengeTapResult {
  const c = farm.chal!;
  const forgive = knitUpgradeLevel * 0.012 + (adaptiveHelp ? 0.03 : 0);
  const out: ChallengeTapResult = { hit: false, miss: false, done: false };
  const hit = (): void => {
    c.step += 1;
    out.hit = true;
    farm.stitchProgress = (c.step / c.total) * farm.stitchTarget;
    farm.cleanStitches += 1;
    farm.lastStitchFeedback = 'clean';
    farm.feedbackTimer = 0.45;
    events.push({ type: 'challenge_step' });
    events.push({ type: 'stitch_clean' });
    if (c.step >= c.total) out.done = true;
  };
  const miss = (penalty: number, why: string): void => {
    c.misses += 1;
    out.miss = true;
    farm.pawProgress += penalty;
    farm.messyStitches += 1;
    farm.lastStitchFeedback = 'messy';
    farm.feedbackTimer = 0.45;
    c.hint = why;
    events.push({ type: 'challenge_miss' });
  };

  if (c.kind === 'untangle') {
    const target = c.targets[c.step];
    if (Math.abs(c.cursor - target) <= 0.075 + forgive) {
      c.hint = 'Knot loosened!';
      hit();
    } else {
      miss(0.16, 'Missed the knot — wait for the thread');
    }
  } else if (c.kind === 'shutters') {
    // Close the open window the eye is about to reach (within a window-and-a-bit ahead of it)
    let best = -1;
    let bestAhead = 9;
    for (let i = 0; i < 4; i++) {
      if (c.closed[i]) continue;
      const ahead = (SHUTTER_X[i] - c.cursor) * c.dir;
      if (ahead >= -0.03 && ahead <= 0.32 + forgive && ahead < bestAhead) {
        best = i;
        bestAhead = ahead;
      }
    }
    if (best >= 0) {
      c.closed[best] = true;
      c.hint = 'Shutter closed!';
      hit();
    } else {
      miss(0.08, 'Too early — wait for the eye to come close');
    }
  } else {
    const idx = Math.floor(c.cursor) % 4;
    const want = c.targets[c.step];
    // Allow the last 25% of the previous step too, so a slightly late tap still counts
    const frac = c.cursor - Math.floor(c.cursor);
    const idxLate = frac < 0.25 ? (idx + 3) % 4 : -1;
    if (idx === want || idxLate === want) {
      c.hint = 'Candle lit!';
      hit();
    } else {
      miss(0.14, 'Wrong window — follow the order');
    }
  }
  return out;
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

  // Rotating challenges: untangle / shutters / candle relay (same wool cost, same reward)
  if (farm.challenge !== 'knit' && farm.chal) {
    tickChallenge(farm, dt, events);
    if (input.knitTapPressed) {
      if (!farm.knittingActive) {
        if (wool >= SIM_CONFIG.farmKnitWoolCost) {
          farm.knittingActive = true;
          result.woolSpent = SIM_CONFIG.farmKnitWoolCost;
          farm.chal.hint = farm.chal.kind === 'candles' ? 'Light the windows in the order shown' : farm.chal.hint;
        }
      } else {
        const res = tapChallenge(farm, events, knitUpgradeLevel, adaptiveHelp);
        if (res.done) {
          const fine = farm.chal.misses <= 1;
          farm.childSaved = true;
          farm.savedMethod = fine ? 'knitted_fine' : 'knitted_warm';
          farm.finishDelay = 0.9;
          result.bonusWoolEarned = fine ? 4 : 2;
          events.push({ type: 'child_saved', detail: fine ? 'knitted_fine' : 'knitted_warm' });
          return result;
        }
      }
    }
  }

  // Option A: Tap-in-rhythm Knitting (~5s, costs 5 wool on start)
  if (farm.challenge === 'knit' && input.knitTapPressed) {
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
