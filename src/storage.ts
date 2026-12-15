import type { GarmentId, LoomUpgradeId, SaveData } from './types';
import { GARMENT_LIST, LOOM_UPGRADES } from './game/config';

const STORAGE_KEY = 'last_stitch_save_v1';

export function createDefaultSave(): SaveData {
  return {
    woolBank: 0,
    totalChildrenSaved: 0,
    nightsSurvived: 0,
    runsAttempted: 0,
    bestChildrenInRun: 0,
    selectedGarments: ['pompom_hat', 'socks'],
    upgrades: {
      wool_bag: 0,
      knit_rhythm: 0,
      warm_hearth: 0,
      sturdy_yarn: 0
    },
    muted: false
  };
}

export function loadSaveData(): SaveData {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultSave();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const defaults = createDefaultSave();
    const validGarments = (parsed.selectedGarments ?? defaults.selectedGarments).filter(
      (g): g is GarmentId => GARMENT_LIST.includes(g as GarmentId)
    );
    return {
      woolBank: Math.max(0, Number(parsed.woolBank ?? 0)),
      totalChildrenSaved: Math.max(0, Number(parsed.totalChildrenSaved ?? 0)),
      nightsSurvived: Math.max(0, Number(parsed.nightsSurvived ?? 0)),
      runsAttempted: Math.max(0, Number(parsed.runsAttempted ?? 0)),
      bestChildrenInRun: Math.max(0, Math.min(3, Number(parsed.bestChildrenInRun ?? 0))),
      selectedGarments: validGarments.slice(0, 2),
      upgrades: {
        wool_bag: clampUpgrade('wool_bag', parsed.upgrades?.wool_bag ?? 0),
        knit_rhythm: clampUpgrade('knit_rhythm', parsed.upgrades?.knit_rhythm ?? 0),
        warm_hearth: clampUpgrade('warm_hearth', parsed.upgrades?.warm_hearth ?? 0),
        sturdy_yarn: clampUpgrade('sturdy_yarn', parsed.upgrades?.sturdy_yarn ?? 0)
      },
      muted: Boolean(parsed.muted ?? false)
    };
  } catch {
    return createDefaultSave();
  }
}

function clampUpgrade(id: LoomUpgradeId, value: unknown): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(LOOM_UPGRADES[id].maxLevel, Math.floor(n)));
}

export function persistSaveData(save: SaveData): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota / private-mode errors gracefully
  }
}

export function getUpgradeCost(id: LoomUpgradeId, currentLevel: number): number {
  const def = LOOM_UPGRADES[id];
  return def.baseCost + currentLevel * def.costStep;
}

export function purchaseUpgrade(save: SaveData, id: LoomUpgradeId): boolean {
  const def = LOOM_UPGRADES[id];
  const level = save.upgrades[id];
  if (level >= def.maxLevel) return false;
  const cost = getUpgradeCost(id, level);
  if (save.woolBank < cost) return false;
  save.woolBank -= cost;
  save.upgrades[id] = level + 1;
  persistSaveData(save);
  return true;
}

export function toggleSelectedGarment(save: SaveData, garment: GarmentId): void {
  const idx = save.selectedGarments.indexOf(garment);
  if (idx >= 0) {
    save.selectedGarments.splice(idx, 1);
  } else {
    if (save.selectedGarments.length >= 2) {
      save.selectedGarments.shift();
    }
    save.selectedGarments.push(garment);
  }
  persistSaveData(save);
}
