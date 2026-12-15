import { LastStitchSimulation } from '../src/game/simulation';
import { AutopilotBot, DEFAULT_AUTOPILOT_PROFILE } from '../src/game/autopilot';
import { createDefaultSave } from '../src/storage';
import { ALL_BOON_IDS, BOONS } from '../src/game/config';
import type { BoonId } from '../src/types';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface PairReport {
  label: string;
  runs: number;
  wins: number;
  winRate: number;
  avgMinLeash: number;
  avgChildrenSaved: number;
  avgDurationSec: number;
  verdict: string;
}

function runPairSuite(label: string, boons: BoonId[], runsPerPair: number): PairReport {
  let wins = 0;
  let totalMinLeash = 0;
  let totalChildren = 0;
  let totalDuration = 0;

  const save = createDefaultSave();
  const dt = 1 / 60;

  for (let r = 0; r < runsPerPair; r++) {
    const seed = 42000 + r * 997 + label.length * 131;
    const sim = new LastStitchSimulation(seed);
    const bot = new AutopilotBot(DEFAULT_AUTOPILOT_PROFILE, makeRng(seed + 7));
    bot.setPreferredBoons(boons);

    sim.startRun(save, {
      garments: ['pompom_hat', 'socks'],
      forcedBoons: boons,
      seed
    });

    let safetySteps = 0;
    while (sim.phase !== 'victory' && sim.phase !== 'caught' && safetySteps < 60 * 360) {
      const snap = sim.getSnapshot();
      const frame = bot.computeInput(snap, dt);
      sim.step(frame, dt);
      safetySteps++;
    }

    const summary = sim.summary;
    if (summary) {
      if (summary.won) wins++;
      totalMinLeash += summary.minLeash;
      totalChildren += summary.childrenSaved;
      totalDuration += summary.durationSeconds;
    }
  }

  const winRate = (wins / runsPerPair) * 100;
  const avgMinLeash = totalMinLeash / runsPerPair;
  const avgChildrenSaved = totalChildren / runsPerPair;
  const avgDurationSec = totalDuration / runsPerPair;

  // Fairness criteria: every boon pair must be reliably winnable (>=55% under imperfect human-jitter bot)
  // AND none should trivialize the Yule Cat (avgMinLeash < 0.72 so the Cat still pressures the player!)
  let verdict = 'BALANCED';
  if (winRate < 55) verdict = 'TOO HARD';
  else if (avgMinLeash > 0.72) verdict = 'TOO TRIVIAL';

  return {
    label,
    runs: runsPerPair,
    wins,
    winRate,
    avgMinLeash,
    avgChildrenSaved,
    avgDurationSec,
    verdict
  };
}

function runSuiteForProfile(
  title: string,
  profile: typeof DEFAULT_AUTOPILOT_PROFILE,
  runsPerPair: number,
  requireAllBalanced: boolean
): boolean {
  const pairs: Array<{ label: string; boons: BoonId[] }> = [
    { label: 'No Boons (Baseline)', boons: [] }
  ];

  for (let i = 0; i < ALL_BOON_IDS.length; i++) {
    for (let j = i + 1; j < ALL_BOON_IDS.length; j++) {
      const a = ALL_BOON_IDS[i];
      const b = ALL_BOON_IDS[j];
      pairs.push({
        label: `${BOONS[a].ladName} + ${BOONS[b].ladName}`,
        boons: [a, b]
      });
    }
  }

  console.log(`\n=== Last Stitch — ${title} (${runsPerPair} runs/pair) ===\n`);
  const reports: PairReport[] = [];

  for (const pair of pairs) {
    let wins = 0;
    let totalMinLeash = 0;
    let totalChildren = 0;
    let totalDuration = 0;
    const save = createDefaultSave();
    const dt = 1 / 60;

    for (let r = 0; r < runsPerPair; r++) {
      const seed = 42000 + r * 997 + pair.label.length * 131;
      const sim = new LastStitchSimulation(seed);
      const bot = new AutopilotBot(profile, makeRng(seed + 7));
      bot.setPreferredBoons(pair.boons);
      sim.startRun(save, {
        garments: ['pompom_hat', 'socks'],
        forcedBoons: pair.boons,
        seed
      });
      let safetySteps = 0;
      while (sim.phase !== 'victory' && sim.phase !== 'caught' && safetySteps < 60 * 360) {
        const snap = sim.getSnapshot();
        sim.step(bot.computeInput(snap, dt), dt);
        safetySteps++;
      }
      if (sim.summary) {
        if (sim.summary.won) wins++;
        totalMinLeash += sim.summary.minLeash;
        totalChildren += sim.summary.childrenSaved;
        totalDuration += sim.summary.durationSeconds;
      }
    }

    const winRate = (wins / runsPerPair) * 100;
    const avgMinLeash = totalMinLeash / runsPerPair;
    const avgChildrenSaved = totalChildren / runsPerPair;
    const avgDurationSec = totalDuration / runsPerPair;
    let verdict = 'BALANCED';
    if (winRate < 55) verdict = 'TOO HARD';
    else if (avgMinLeash > 0.72) verdict = 'TOO TRIVIAL';

    reports.push({
      label: pair.label,
      runs: runsPerPair,
      wins,
      winRate,
      avgMinLeash,
      avgChildrenSaved,
      avgDurationSec,
      verdict
    });
  }

  console.log(
    'Boon Pair'.padEnd(36) +
      'Win Rate'.padEnd(11) +
      'Avg MinLeash'.padEnd(14) +
      'Avg Saved'.padEnd(12) +
      'Avg Time'.padEnd(11) +
      'Status'
  );
  console.log('-'.repeat(94));
  for (const r of reports) {
    console.log(
      r.label.padEnd(36) +
        `${r.winRate.toFixed(1)}%`.padEnd(11) +
        `${(r.avgMinLeash * 100).toFixed(1)}%`.padEnd(14) +
        `${r.avgChildrenSaved.toFixed(2)}/3`.padEnd(12) +
        `${r.avgDurationSec.toFixed(1)}s`.padEnd(11) +
        r.verdict
    );
  }

  if (!requireAllBalanced) return true;
  const failures = reports.filter(
    (r) => r.label !== 'No Boons (Baseline)' && r.verdict !== 'BALANCED'
  );
  return failures.length === 0;
}

function main(): void {
  const okStandard = runSuiteForProfile(
    'Attentive Player Profile',
    DEFAULT_AUTOPILOT_PROFILE,
    30,
    true
  );

  runSuiteForProfile(
    'High-Mistake Stress Profile (Verifies Caught Pressure)',
    {
      reactionAccuracy: 0.45,
      obstacleAccuracy: 0.62,
      reactionDelay: 0.36,
      knitRhythmAccuracy: 0.6
    },
    30,
    false
  );

  console.log('');
  if (!okStandard) {
    console.error('Balance check flagged pair(s) in standard profile.');
    process.exitCode = 1;
  } else {
    console.log('Verified: All 6 pairwise boon combinations are winnable and none trivialize the Yule Cat!');
  }
}

main();
