import { LastStitchSimulation } from '../src/game/simulation';
import {
  AutopilotBot,
  HUMAN_LIKE_PROFILE,
  NOVICE_PROFILE,
  PERFECT_PROFILE,
  type AutopilotProfile
} from '../src/game/autopilot';
import { createDefaultSave } from '../src/storage';
import { ALL_BOON_IDS, BOONS } from '../src/game/config';
import type { BoonId, Difficulty } from '../src/types';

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
  avgHeartsLost: number;
  avgRetriesUsed: number;
  avgMinLeash: number;
  avgChildrenSaved: number;
  avgDurationSec: number;
}

interface DifficultyAggregate {
  difficulty: Difficulty;
  winRate: number;
  noBoonsWinRate: number;
  avgHeartsLost: number;
  avgRetriesUsed: number;
  avgDurationSec: number;
  avgChildrenSaved: number;
  reports: PairReport[];
}

function runPairSuite(
  difficulty: Difficulty,
  label: string,
  boons: BoonId[],
  allowBoons: boolean,
  profile: AutopilotProfile,
  runsPerPair: number
): PairReport {
  let wins = 0;
  let totalHeartsLost = 0;
  let totalRetriesUsed = 0;
  let totalMinLeash = 0;
  let totalChildren = 0;
  let totalDuration = 0;

  const save = createDefaultSave();
  const dt = 1 / 60;

  for (let r = 0; r < runsPerPair; r++) {
    const seed = 42000 + r * 997 + label.length * 131 + difficulty.length * 53;
    const sim = new LastStitchSimulation(seed);
    const bot = new AutopilotBot(profile, makeRng(seed + 7));
    bot.setPreferredBoons(boons);

    sim.startRun(save, {
      difficulty,
      garments: ['pompom_hat', 'socks'],
      forcedBoons: boons,
      allowBoons,
      seed
    });

    let safetySteps = 0;
    let retriesThisRun = 0;
    while (sim.phase !== 'victory' && safetySteps < 60 * 600) {
      if (sim.phase === 'caught') {
        if (sim.canRetryStop() && retriesThisRun < 12) {
          sim.retryCheckpoint();
          bot.reset();
          retriesThisRun += 1;
          continue;
        }
        break;
      }
      const snap = sim.getSnapshot();
      sim.step(bot.computeInput(snap, dt), dt);
      safetySteps++;
    }

    const summary = sim.summary;
    if (summary) {
      if (summary.won) wins++;
      totalHeartsLost += summary.heartsLost;
      totalRetriesUsed += summary.retriesUsed;
      totalMinLeash += summary.minLeash;
      totalChildren += summary.childrenSaved;
      totalDuration += summary.durationSeconds;
    }
  }

  return {
    label,
    runs: runsPerPair,
    wins,
    winRate: (wins / runsPerPair) * 100,
    avgHeartsLost: totalHeartsLost / runsPerPair,
    avgRetriesUsed: totalRetriesUsed / runsPerPair,
    avgMinLeash: totalMinLeash / runsPerPair,
    avgChildrenSaved: totalChildren / runsPerPair,
    avgDurationSec: totalDuration / runsPerPair
  };
}

function runDifficultySuite(
  difficulty: Difficulty,
  profileName: string,
  profile: AutopilotProfile,
  runsPerPair: number
): DifficultyAggregate {
  const configs: Array<{ label: string; boons: BoonId[]; allowBoons: boolean }> = [
    { label: 'No Boons (Baseline)', boons: [], allowBoons: false },
    { label: 'Natural Draft (Real Run)', boons: [], allowBoons: true }
  ];

  for (let i = 0; i < ALL_BOON_IDS.length; i++) {
    for (let j = i + 1; j < ALL_BOON_IDS.length; j++) {
      const a = ALL_BOON_IDS[i];
      const b = ALL_BOON_IDS[j];
      configs.push({
        label: `${BOONS[a].ladName} + ${BOONS[b].ladName}`,
        boons: [a, b],
        allowBoons: false
      });
    }
  }

  const reports = configs.map((c) =>
    runPairSuite(difficulty, c.label, c.boons, c.allowBoons, profile, runsPerPair)
  );

  const count = reports.length;
  const winRate = reports.reduce((s, r) => s + r.winRate, 0) / count;
  const noBoonsWinRate = reports[0].winRate;
  const avgHeartsLost = reports.reduce((s, r) => s + r.avgHeartsLost, 0) / count;
  const avgRetriesUsed = reports.reduce((s, r) => s + r.avgRetriesUsed, 0) / count;
  const avgDurationSec = reports.reduce((s, r) => s + r.avgDurationSec, 0) / count;
  const avgChildrenSaved = reports.reduce((s, r) => s + r.avgChildrenSaved, 0) / count;

  console.log(`\n=== ${profileName} — Difficulty: ${difficulty.toUpperCase()} (${runsPerPair} runs/set) ===`);
  console.log(
    'Boon Set'.padEnd(32) +
      'Win%'.padEnd(9) +
      'HeartsLost'.padEnd(12) +
      'Retries'.padEnd(9) +
      'NightLen'.padEnd(10) +
      'Saved'.padEnd(9) +
      'MinLeash'
  );
  console.log('-'.repeat(92));
  for (const r of reports) {
    console.log(
      r.label.padEnd(32) +
        `${r.winRate.toFixed(1)}%`.padEnd(9) +
        `${r.avgHeartsLost.toFixed(2)}`.padEnd(12) +
        `${r.avgRetriesUsed.toFixed(2)}`.padEnd(9) +
        `${r.avgDurationSec.toFixed(1)}s`.padEnd(10) +
        `${r.avgChildrenSaved.toFixed(2)}/3`.padEnd(9) +
        `${(r.avgMinLeash * 100).toFixed(1)}%`
    );
  }
  console.log('-'.repeat(92));
  console.log(
    `OVERALL (${difficulty})`.padEnd(32) +
      `${winRate.toFixed(1)}%`.padEnd(9) +
      `${avgHeartsLost.toFixed(2)}`.padEnd(12) +
      `${avgRetriesUsed.toFixed(2)}`.padEnd(9) +
      `${avgDurationSec.toFixed(1)}s`.padEnd(10) +
      `${avgChildrenSaved.toFixed(2)}/3`
  );

  return {
    difficulty,
    winRate,
    noBoonsWinRate,
    avgHeartsLost,
    avgRetriesUsed,
    avgDurationSec,
    avgChildrenSaved,
    reports
  };
}

function main(): void {
  const runsPerPair = 40;
  const cozyHuman = runDifficultySuite('cozy', 'Human-Like Bot', HUMAN_LIKE_PROFILE, runsPerPair);
  const classicHuman = runDifficultySuite('classic', 'Human-Like Bot', HUMAN_LIKE_PROFILE, runsPerPair);
  const hardHuman = runDifficultySuite('hard', 'Human-Like Bot', HUMAN_LIKE_PROFILE, runsPerPair);

  const cozyNovice = runDifficultySuite('cozy', 'Novice Bot', NOVICE_PROFILE, 20);
  const classicNovice = runDifficultySuite('classic', 'Novice Bot', NOVICE_PROFILE, 20);

  const classicPerfect = runDifficultySuite('classic', 'Perfect Bot', PERFECT_PROFILE, 20);
  const hardPerfect = runDifficultySuite('hard', 'Perfect Bot', PERFECT_PROFILE, 20);

  console.log('\n=== Balance Target Verification ===');
  const checks: Array<{ name: string; pass: boolean; actual: string; target: string }> = [
    {
      name: 'Human-Like Cozy Win Rate',
      pass: cozyHuman.winRate >= 95,
      actual: `${cozyHuman.winRate.toFixed(1)}%`,
      target: '>= 95%'
    },
    {
      name: 'Human-Like Cozy Avg Retries',
      pass: cozyHuman.avgRetriesUsed <= 0.30,
      actual: `${cozyHuman.avgRetriesUsed.toFixed(2)}`,
      target: '<= 0.30'
    },
    {
      name: 'Human-Like Classic Win Rate (Overall)',
      pass: classicHuman.winRate >= 75 && classicHuman.winRate <= 99,
      actual: `${classicHuman.winRate.toFixed(1)}%`,
      target: '75% - 99% (boons make it easier)'
    },
    {
      name: 'Human-Like Classic No Boons Win Rate',
      pass: classicHuman.noBoonsWinRate >= 65 && classicHuman.noBoonsWinRate <= 99,
      actual: `${classicHuman.noBoonsWinRate.toFixed(1)}%`,
      target: '65% - 99% (most players win)'
    },
    {
      name: 'Human-Like Hard Win Rate',
      pass: hardHuman.winRate >= 30 && hardHuman.winRate <= 65,
      actual: `${hardHuman.winRate.toFixed(1)}%`,
      target: '30% - 65%'
    },
    {
      name: 'Novice Cozy Win Rate',
      pass: cozyNovice.winRate >= 75,
      actual: `${cozyNovice.winRate.toFixed(1)}%`,
      target: '>= 75% (casual first-timers can finish)'
    },
    {
      name: 'Novice Classic Win Rate',
      pass: classicNovice.winRate >= 35,
      actual: `${classicNovice.winRate.toFixed(1)}%`,
      target: '>= 35%'
    },
    {
      name: 'Perfect Classic Win Rate',
      pass: classicPerfect.winRate >= 90,
      actual: `${classicPerfect.winRate.toFixed(1)}%`,
      target: '>= 90%'
    },
    {
      name: 'Perfect Hard Win Rate',
      pass: hardPerfect.winRate >= 90,
      actual: `${hardPerfect.winRate.toFixed(1)}%`,
      target: '>= 90%'
    },
    {
      name: 'Classic Night Length',
      pass: classicHuman.avgDurationSec >= 150 && classicHuman.avgDurationSec <= 300,
      actual: `${classicHuman.avgDurationSec.toFixed(1)}s`,
      target: '150s - 300s (2.5-5 min)'
    }
  ];

  let allPass = true;
  for (const c of checks) {
    console.log(`${c.pass ? 'PASS' : 'FAIL'} | ${c.name.padEnd(38)} | ${c.actual.padEnd(10)} | Target: ${c.target}`);
    if (!c.pass) allPass = false;
  }

  if (!allPass) {
    process.exitCode = 1;
  }
}

main();
