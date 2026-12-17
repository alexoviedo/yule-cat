import type {
  Difficulty,
  GarmentId,
  LoomUpgradeId,
  SaveData,
  SimEvent,
  SimulationSnapshot
} from '../types';
import {
  BOONS,
  DIFFICULTY_CONFIGS,
  FARM_STOPS,
  GARMENTS,
  GARMENT_LIST,
  LOOM_UPGRADES,
  SIM_CONFIG
} from '../game/config';
import { getUpgradeCost } from '../storage';
import { cap, controlsWhisper, getDevice, keyFor } from '../device';
import { bindHoldDelegate, fullscreenSupported, toggleFullscreen } from '../mobile';
import { settings } from '../settings';

export interface UICallbacks {
  onStartRun: () => void;
  onReturnHub: () => void;
  onRetryStop: () => void;
  onSetDifficulty: (difficulty: Difficulty) => void;
  onToggleGarment: (id: GarmentId) => void;
  onBuyUpgrade: (id: LoomUpgradeId) => void;
  onToggleMute: () => void;
  onToggleAutopilot: () => void;
  onTouchJump: (held: boolean) => void;
  onTouchSlide: (held: boolean) => void;
  onTouchDecoy: () => void;
  onTouchSprint: () => void;
  onTouchQuickKnit: (held: boolean) => void;
  onFarmKnitTap: () => void;
  onFarmDoorSlam: () => void;
  onFarmGiveGarment: (index: number) => void;
  onFarmFlee: () => void;
  onChooseBoon: (index: number) => void;
  onPause: () => void;
}

const ROMAN_STOP = ['I', 'II', 'III'] as const;
/** Every press cue (attacks and obstacles alike) runs on this one timeline: starts CUE_LEAD s ahead, gold zone = last CUE_WINDOW s. */
/** How long (s) the target button is lit before the moment to press: longer on gentler modes. */
const cueLeadFor = (d: Difficulty): number => (d === 'cozy' ? 2.3 : d === 'classic' ? 1.9 : 1.5);
const CUE_WINDOW = 0.65;
const DIFFICULTIES: Difficulty[] = ['cozy', 'classic', 'hard'];

interface ActionToast {
  text: string;
  tone: 'gold' | 'red' | 'ice';
  timer: number;
}

/**
 * Uncluttered Nordic Picture-Book UI Controller.
 * Keeps the painted scenes and characters wide open on both portrait phones and desktop.
 */
export class UIManager {
  private readonly root: HTMLElement;
  private readonly callbacks: UICallbacks;
  private lastStructureKey = '';

  private hubDrawerOpen = false;
  private hubTab: 'wardrobe' | 'loom' = 'wardrobe';
  private inspectedTitle = 'Choose up to 2 garments';
  private inspectedBody = 'Hover or tap any wool garment to see its craft.';
  private toast: ActionToast | null = null;

  constructor(root: HTMLElement, callbacks: UICallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    // Hold buttons are delegated, so a UI rebuild under a held finger cannot strand a held input.
    bindHoldDelegate(root, {
      jump: callbacks.onTouchJump,
      slide: callbacks.onTouchSlide,
      knit: callbacks.onTouchQuickKnit
    });
    this.installTapRescue();
  }

  /**
   * Reliable touch taps. The browser's own click is fragile on phones: it is dropped when the
   * button is rebuilt under the finger (the UI redraws on game-state changes), and iOS cancels it
   * after a quick second tap. So for touch and pen we activate a button ourselves on pointer-up
   * (if the finger is still on an identical button and did not drag) and swallow the browser's
   * duplicate click. Mouse and keyboard keep the normal click.
   */
  private installTapRescue(): void {
    const sig = (el: Element): string =>
      `${el.tagName}|${el.id}|${el.className}|${(el.textContent || '').trim().slice(0, 40)}`;
    const pick = (t: EventTarget | null): HTMLButtonElement | null => {
      const b = t instanceof Element ? (t.closest('button') as HTMLButtonElement | null) : null;
      return b && !b.hasAttribute('data-hold') && !b.disabled ? b : null;
    };
    const pressed = new Map<number, { sig: string; x: number; y: number }>();
    let lastSynth = 0;
    let lastSig = '';
    this.root.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'mouse') return;
        const el = pick(e.target);
        if (el) pressed.set(e.pointerId, { sig: sig(el), x: e.clientX, y: e.clientY });
      },
      true
    );
    window.addEventListener(
      'pointerup',
      (e) => {
        const rec = pressed.get(e.pointerId);
        pressed.delete(e.pointerId);
        if (!rec || e.pointerType === 'mouse') return;
        if (Math.hypot(e.clientX - rec.x, e.clientY - rec.y) > 14) return;
        const now = pick(document.elementFromPoint(e.clientX, e.clientY));
        if (!now || sig(now) !== rec.sig) return;
        lastSynth = performance.now();
        lastSig = rec.sig;
        now.click();
      },
      true
    );
    window.addEventListener('pointercancel', (e) => pressed.delete(e.pointerId), true);
    // Swallow the browser's own click that follows a tap we already handled.
    window.addEventListener(
      'click',
      (e) => {
        if (!e.isTrusted || performance.now() - lastSynth > 600) return;
        const b = pick(e.target);
        if (b && sig(b) === lastSig) {
          e.stopImmediatePropagation();
          e.preventDefault();
        }
      },
      true
    );
  }

  public pushEvents(events: SimEvent[], dt: number): void {
    if (this.toast) {
      this.toast.timer -= dt;
      if (this.toast.timer <= 0) this.toast = null;
    }

    for (const ev of events) {
      if (ev.type === 'wool') {
        this.toast = { text: `+${ev.value ?? 1} Wool`, tone: 'gold', timer: 0.9 };
      } else if (ev.type === 'dodge_clean') {
        this.toast = { text: 'Clean Dodge!', tone: 'ice', timer: 1.0 };
      } else if (ev.type === 'hit_obstacle') {
        this.toast = { text: 'Stumbled — Cat gains ground!', tone: 'red', timer: 1.2 };
      } else if (ev.type === 'hit_cat') {
        const left = ev.value ?? 0;
        this.toast = {
          text:
            left > 0
              ? `Struck! ${left} Heart${left === 1 ? '' : 's'} left`
              : 'Struck by the Yule Cat!',
          tone: 'red',
          timer: 1.35
        };
      } else if (ev.type === 'sweater_saved') {
        this.toast = { text: 'Lopapeysa shredded — absorbed the strike!', tone: 'gold', timer: 1.6 };
      } else if (ev.type === 'heart_refill') {
        this.toast = { text: 'Warmth restored!', tone: 'gold', timer: 1.4 };
      } else if (ev.type === 'door_slam') {
        this.toast = { text: 'Gate slammed — Cat delayed!', tone: 'ice', timer: 1.2 };
      } else if (ev.type === 'decoy_distract') {
        this.toast = { text: 'Cat distracted by decoy!', tone: 'gold', timer: 1.25 };
      } else if (ev.type === 'sprint') {
        this.toast = { text: 'Warmth Surge! Pulling ahead!', tone: 'gold', timer: 1.0 };
      } else if (ev.type === 'quick_knit_done') {
        this.toast = { text: 'Quick-knitted a Pompom decoy!', tone: 'gold', timer: 1.25 };
      }
    }
  }

  private lastKnitUpgradeLevel = 0;

  public render(
    snapshot: SimulationSnapshot,
    save: SaveData,
    autopilotEnabled: boolean,
    difficulty: Difficulty = 'classic',
    caughtMenuReady = false
  ): void {
    this.lastKnitUpgradeLevel = save.upgrades.knit_rhythm;
    const key =
      this.computeStructureKey(snapshot, save, autopilotEnabled, difficulty, caughtMenuReady) +
      '|' +
      getDevice() +
      '|' +
      settings.actionPrompts;
    if (key !== this.lastStructureKey) {
      this.lastStructureKey = key;
      this.rebuildDOM(snapshot, save, autopilotEnabled, difficulty, caughtMenuReady);
    }
    this.patchLiveValues(snapshot);
  }

  private computeStructureKey(
    s: SimulationSnapshot,
    save: SaveData,
    auto: boolean,
    difficulty: Difficulty,
    caughtMenuReady: boolean
  ): string {
    const toastKey = this.toast ? this.toast.text : '';
    if (s.phase === 'hub') {
      return `hub|${difficulty}|${this.hubDrawerOpen}|${this.hubTab}|${save.woolBank}|${save.totalChildrenSaved}|${save.nightsSurvived}|${save.selectedGarments.join(',')}|${Object.values(save.upgrades).join(',')}|${save.muted}|${auto}`;
    }
    if (s.phase === 'farm' && s.farm) {
      return `farm|${s.farm.challenge}|${s.difficulty}|${s.stopIndex}|${s.hearts}|${s.wool >= SIM_CONFIG.farmKnitWoolCost}|${s.decoys}|${s.garments.join(',')}|${s.farm.knittingActive}|${s.farm.doorSlamUsed}|${s.farm.childSaved}|${s.farm.pawPrints}|${s.farm.catStallTimer > 0}|${s.farm.lastStitchFeedback}|${save.muted}|${auto}`;
    }
    if (s.phase === 'yule_lad' && s.yuleLad) {
      return `lad|${s.stopIndex}|${s.yuleLad.options.join(',')}|${auto}`;
    }
    if (s.phase === 'victory' && s.summary) {
      return `victory|${s.summary.difficulty}|${s.summary.childrenSaved}|${s.summary.woolEarned}|${s.summary.retriesUsed}`;
    }
    if (s.phase === 'caught') {
      return `caught|${caughtMenuReady}|${s.canRetryStop}|${s.retriesRemaining}|${s.adaptiveHelpActive}|${s.difficulty}`;
    }
    const hintKey = s.totalRunTime < 7.0 ? 'hint1' : 'hint0';
    return `play|${s.phase}|${s.difficulty}|${s.stopIndex}|${s.hearts}|${s.wool}|${s.decoys}|${s.garments.join(',')}|${s.boons.join(',')}|${s.childrenStatus.join(',')}|${s.cat.attack.type ?? ''}:${s.cat.attack.stage}|${s.tutorialHint}|${s.adaptiveHelpActive}|${s.bannerTimer > 0 ? s.bannerText : ''}|${toastKey}|${hintKey}|${save.muted}|${auto}`;
  }

  private rebuildDOM(
    s: SimulationSnapshot,
    save: SaveData,
    autopilot: boolean,
    difficulty: Difficulty,
    caughtMenuReady: boolean
  ): void {
    if (s.phase === 'caught') {
      this.renderCaught(s, caughtMenuReady);
      return;
    }

    if (s.phase === 'hub') {
      this.renderHub(save, autopilot, difficulty);
      return;
    }

    if (s.phase === 'yule_lad' && s.yuleLad) {
      this.renderYuleLad(s);
      return;
    }

    if (s.phase === 'victory' && s.summary) {
      this.renderVictory(s);
      return;
    }

    this.renderInGameHUD(s, save, autopilot);
  }

  private blurActive(): void {
    const el = document.activeElement as HTMLElement | null;
    el?.blur?.();
  }

  private renderHub(save: SaveData, autopilot: boolean, difficulty: Difficulty): void {
    const startWool = SIM_CONFIG.baseStartWool + save.upgrades.wool_bag * 3;

    if (
      this.hubTab === 'wardrobe' &&
      save.selectedGarments.length > 0 &&
      this.inspectedTitle === 'Choose up to 2 garments'
    ) {
      const first = GARMENTS[save.selectedGarments[0]];
      this.inspectedTitle = `${first.name} (${first.icelandic})`;
      this.inspectedBody = first.description;
    }

    const wardrobeHtml = GARMENT_LIST.map((id) => {
      const g = GARMENTS[id];
      const equipped = save.selectedGarments.includes(id);
      return `
        <button class="garment-row interactive ${equipped ? 'equipped' : ''}" data-garment="${id}">
          <div class="garment-row-left">
            <span class="garment-name">${g.name}</span>
            <span class="garment-tag">${g.shortAbility}</span>
          </div>
          ${equipped ? '<span class="garment-badge">Worn</span>' : ''}
        </button>
      `;
    }).join('');

    const loomHtml = (Object.keys(LOOM_UPGRADES) as LoomUpgradeId[])
      .map((id) => {
        const def = LOOM_UPGRADES[id];
        const lvl = save.upgrades[id];
        const maxed = lvl >= def.maxLevel;
        const cost = getUpgradeCost(id, lvl);
        const canAfford = !maxed && save.woolBank >= cost;
        return `
          <div class="upgrade-row" data-inspect-upgrade="${id}">
            <div class="upgrade-info">
              <h3>${def.name} <span style="color:#f3c869">(${lvl}/${def.maxLevel})</span></h3>
              <span>${maxed ? 'Fully woven' : `Next rank: ${cost} Wool`}</span>
            </div>
            <button
              class="btn btn-small ${canAfford ? 'btn-amber' : ''} interactive"
              data-upgrade="${id}"
              ${canAfford ? '' : 'disabled'}
            >
              ${maxed ? 'Maxed' : `${cost} Wool`}
            </button>
          </div>
        `;
      })
      .join('');

    const drawerHtml = this.hubDrawerOpen
      ? `
        <section class="folklore-card hearth-ledger interactive">
          <div class="ledger-tabs">
            <div class="tab-group">
              <button id="tab-wardrobe" class="tab-btn ${this.hubTab === 'wardrobe' ? 'active' : ''}">
                Wardrobe (${save.selectedGarments.length}/2)
              </button>
              <button id="tab-loom" class="tab-btn ${this.hubTab === 'loom' ? 'active' : ''}">
                Loom
              </button>
            </div>
            <span class="ledger-satchel">Satchel: ${startWool}✦</span>
          </div>

          ${
            this.hubTab === 'wardrobe'
              ? `<div class="garment-pills">${wardrobeHtml}</div>`
              : `<div class="upgrade-list">${loomHtml}</div>`
          }

          <div class="lore-inspector">
            <div id="lore-title" class="lore-inspector-title">${this.inspectedTitle}</div>
            <div id="lore-body" class="lore-inspector-body">${this.inspectedBody}</div>
          </div>
        </section>
      `
      : '';

    const wornChips =
      save.selectedGarments.length > 0
        ? save.selectedGarments
            .map((id) => `<span class="worn-chip">${GARMENTS[id].name}</span>`)
            .join('')
        : `<span class="worn-chip">No garments worn</span>`;

    const diffButtons = DIFFICULTIES.map((d) => {
      const cfg = DIFFICULTY_CONFIGS[d];
      const active = difficulty === d;
      return `<button class="btn btn-small diff-btn ${active ? 'active' : ''} interactive" data-difficulty="${d}" aria-pressed="${active}" title="${cfg.description}">${cfg.label}</button>`;
    }).join('');

    this.root.innerHTML = `
      <div class="hub-shell">
        <header class="hub-header">
          <div class="title-block">
            <h1>LAST STITCH</h1>
            <p class="title-sub">Outrun the Yule Cat &amp; clothe the valley children before midnight</p>
          </div>
          <div class="hub-meta-bar">
            <span>Wool<strong>${save.woolBank}</strong></span>
            <span>·</span>
            <span>Clothed<strong>${save.totalChildrenSaved}</strong></span>
            <span>·</span>
            <span>Nights<strong>${save.nightsSurvived}</strong></span>
            <button id="btn-mute" class="btn btn-ghost interactive">${save.muted ? 'Muted' : 'Audio'}</button>
            <button id="btn-audio-settings" class="btn btn-ghost interactive">Settings</button>
            ${fullscreenSupported() ? '<button id="btn-fs" class="btn btn-ghost interactive">Fullscreen</button>' : ''}
            <button id="btn-autopilot" class="btn btn-ghost interactive">${autopilot ? 'Auto: ON' : 'Auto: OFF'}</button>
          </div>
        </header>

        <div class="hub-bottom-area">
          ${drawerHtml}

          <div class="hub-dock">
            <div class="hub-left-stack">
              <div class="hub-equipped-bar">
                ${wornChips}
                <button id="btn-toggle-ledger" class="btn btn-small interactive">
                  ${this.hubDrawerOpen ? 'Hide Gear ▾' : 'Wardrobe & Loom ▴'}
                </button>
                <div class="difficulty-picker" role="group" aria-label="Difficulty">
                  ${diffButtons}
                </div>
              </div>
              <div class="difficulty-caption">${DIFFICULTY_CONFIGS[difficulty].description}</div>
            </div>

            <div class="hub-cta-wrap">
              <div class="controls-whisper">${controlsWhisper(getDevice(), DIFFICULTY_CONFIGS[difficulty].sprintEnabled)}</div>
              <button id="btn-start-run" class="btn btn-primary interactive">
                Step Into the Snow
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-toggle-ledger')?.addEventListener('click', () => {
      this.hubDrawerOpen = !this.hubDrawerOpen;
      this.lastStructureKey = '';
      this.renderHub(save, autopilot, difficulty);
      this.blurActive();
    });

    this.root.querySelectorAll<HTMLElement>('[data-difficulty]').forEach((el) => {
      el.addEventListener('click', () => {
        const next = el.dataset.difficulty as Difficulty;
        this.callbacks.onSetDifficulty(next);
        this.blurActive();
      });
    });

    this.root.querySelector('#tab-wardrobe')?.addEventListener('click', () => {
      this.hubTab = 'wardrobe';
      this.inspectedTitle = 'Wardrobe — Wear up to 2';
      this.inspectedBody = 'Gifting a worn garment at a farm saves a child instantly, losing its power.';
      this.lastStructureKey = '';
      this.renderHub(save, autopilot, difficulty);
      this.blurActive();
    });
    this.root.querySelector('#tab-loom')?.addEventListener('mouseenter', () => {
      if (this.hubTab === 'wardrobe') return;
      updateLore('Farmhouse Loom', 'Spend wool banked from previous nights on lasting improvements.');
    });
    this.root.querySelector('#tab-loom')?.addEventListener('click', () => {
      this.hubTab = 'loom';
      this.inspectedTitle = 'Farmhouse Loom';
      this.inspectedBody = 'Spend wool banked from previous nights on lasting improvements.';
      this.lastStructureKey = '';
      this.renderHub(save, autopilot, difficulty);
      this.blurActive();
    });

    const updateLore = (title: string, body: string) => {
      this.inspectedTitle = title;
      this.inspectedBody = body;
      const tEl = this.root.querySelector('#lore-title');
      const bEl = this.root.querySelector('#lore-body');
      if (tEl) tEl.textContent = title;
      if (bEl) bEl.textContent = body;
    };

    this.root.querySelectorAll<HTMLElement>('[data-garment]').forEach((el) => {
      const id = el.dataset.garment as GarmentId;
      const g = GARMENTS[id];
      const show = () => updateLore(`${g.name} (${g.icelandic})`, g.description);
      el.addEventListener('mouseenter', show);
      el.addEventListener('focus', show);
      el.addEventListener('click', () => {
        show();
        this.callbacks.onToggleGarment(id);
        this.blurActive();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-inspect-upgrade]').forEach((el) => {
      const id = el.dataset.inspectUpgrade as LoomUpgradeId;
      const def = LOOM_UPGRADES[id];
      el.addEventListener('mouseenter', () => updateLore(def.name, def.description));
    });

    this.root.querySelectorAll<HTMLElement>('[data-upgrade]').forEach((el) => {
      el.addEventListener('click', () => {
        this.callbacks.onBuyUpgrade(el.dataset.upgrade as LoomUpgradeId);
        this.blurActive();
      });
    });

    this.root.querySelector('#btn-start-run')?.addEventListener('click', () => {
      this.hubDrawerOpen = false;
      this.blurActive();
      this.callbacks.onStartRun();
    });
    this.root.querySelector('#btn-fs')?.addEventListener('click', () => toggleFullscreen());
    this.root.querySelector('#btn-mute')?.addEventListener('click', () => {
      this.callbacks.onToggleMute();
      this.blurActive();
    });
    this.root.querySelector('#btn-autopilot')?.addEventListener('click', () => {
      this.callbacks.onToggleAutopilot();
      this.blurActive();
    });
  }

  private renderInGameHUD(
    s: SimulationSnapshot,
    save: SaveData,
    autopilot: boolean
  ): void {
    const roman = ROMAN_STOP[Math.max(0, Math.min(2, s.stopIndex - 1))] ?? 'I';
    const stageBadge =
      s.phase === 'midnight'
        ? 'Midnight'
        : s.phase === 'farm'
          ? `Stop ${roman} · Farm`
          : `Stop ${roman} · Road`;

    const stopWindows = s.childrenStatus
      .map((st, i) => {
        const cls =
          st === 'saved'
            ? 'saved'
            : st === 'skipped'
              ? 'skipped'
              : s.stopIndex === i + 1
                ? 'current'
                : '';
        return `<span class="stop-win ${cls}"></span>`;
      })
      .join('');

    const hasSweater = s.garments.includes('sweater');
    const heartsHtml =
      Array.from({ length: s.maxHearts }, (_, i) => {
        const full = i < s.hearts;
        return `<span class="heart-pip ${full ? 'full' : 'lost'}">${full ? '♥' : '♡'}</span>`;
      }).join('') +
      (hasSweater
        ? '<span class="heart-pip sweater" title="Lopapeysa 4th Heart">♥</span>'
        : '');

    const garmentText =
      s.garments.length > 0
        ? s.garments.map((g) => GARMENTS[g].name).join(' · ')
        : 'Bare-handed';

    const boonText =
      s.boons.length > 0
        ? ` <span class="boon-tag">✦ ${s.boons.map((b) => BOONS[b].ladName).join(' · ')}</span>`
        : '';

    const decoyName = s.boons.includes('bjugnakraekir') ? 'Sausage' : 'Pompom';
    const diffCfg = DIFFICULTY_CONFIGS[s.difficulty];
    const sprintEnabled = diffCfg.sprintEnabled;

    // ONLY show Attack Callouts during active chases (Road / Midnight — NEVER frozen over Farm!)
    let attackCueHtml = '';
    if (
      (s.phase === 'road' || s.phase === 'midnight') &&
      s.cat.attack.type &&
      (s.cat.attack.stage === 'telegraph' || s.cat.attack.stage === 'active')
    ) {
      const cues: Record<string, { tell: string; key: string; action: string; sym: string }> = {
        swipe: { tell: 'Amber eyes flare — Swipe', key: cap('jump'), action: 'JUMP… wait for it', sym: '↑' },
        bite: { tell: 'Jaws snap crimson — Bite', key: cap('slide'), action: 'SLIDE… wait for it', sym: '↓' },
        pounce: {
          tell: 'Violet shadow crouches — Pounce',
          key: '',
          action: 'KEEP RUNNING!',
          sym: '⊘'
        },
        gust: {
          tell: 'Ice-blue winter gale — Gust',
          key: s.garments.includes('scarf') ? '' : cap('brace'),
          action: s.garments.includes('scarf') ? 'SCARF GLIDE!' : 'HOLD SLIDE NOW!',
          sym: '🛡'
        }
      };
      const atkType = s.cat.attack.type;
      const c = cues[atkType];
      const sightTag = s.cat.attack.earlyReveal ? ' · Gluggagægir' : '';
      const hintLine = s.tutorialHint
        ? `<div class="tutorial-hint">${s.tutorialHint}</div>`
        : '';
      attackCueHtml = `
        <div class="attack-callout atk-${atkType}">
          <div class="callout-tell">${c.tell}${sightTag}</div>
          <div class="callout-action">
            <span class="callout-symbol">${c.sym}</span>
            ${c.key}
            <span id="attack-action-text">${c.action}</span>
          </div>
          <div class="attack-timing-track">
            <div id="attack-now-zone" class="attack-now-zone"></div>
            <div id="attack-timer-fill" class="attack-timer-fill"></div>
          </div>
          ${hintLine}
        </div>
      `;
    }

    const obstacleCueHtml =
      s.phase === 'road' || s.phase === 'midnight'
        ? `
        <div id="lantern-chip" class="lantern-chip hidden"></div>
        <div id="hide-cue" class="hide-cue hidden"><span id="hide-cue-text"></span></div>
        <div id="obstacle-cue" class="obstacle-cue hidden">
          <div class="obstacle-cue-row">
            <span id="obstacle-cue-sym" class="obstacle-cue-sym">↑</span>
            <span id="obstacle-cue-text"></span>
          </div>
          <div class="obstacle-cue-track">
            <div class="obstacle-cue-now-zone"></div>
            <div id="obstacle-cue-fill" class="obstacle-cue-fill"></div>
          </div>
        </div>
      `
        : '';

    // Chapter Interstitial (non-obscuring upper-sky title card on Road/Midnight arrival)
    let bannerHtml = '';
    if (!attackCueHtml && s.phase !== 'farm' && s.bannerTimer > 0 && s.bannerText) {
      const kicker =
        s.phase === 'midnight'
          ? 'FINAL STRETCH · MIDNIGHT'
          : `STOP ${roman} OF III · THE ROAD`;
      bannerHtml = `
        <div class="chapter-interstitial">
          <div class="chapter-kicker">${kicker}</div>
          <div class="chapter-rule"><span>✦</span></div>
          <div class="chapter-title">${s.bannerText}</div>
        </div>
      `;
    }

    const toastHtml =
      s.phase !== 'farm' && this.toast
        ? `<div class="action-toast ${this.toast.tone}">${this.toast.text}</div>`
        : '';

    const farmSkyHtml = s.phase === 'farm' && s.farm ? this.buildFarmSkyHTML(s) : '';
    const farmBottomHtml = s.phase === 'farm' && s.farm ? this.buildFarmBottomHTML(s) : '';

    const farmName = FARM_STOPS[Math.min(2, Math.max(0, s.stopIndex - 1))].farmName;
    const keyHintVisible = s.phase === 'road' && s.totalRunTime < 7.0;
    const rightPadHtml = sprintEnabled
      ? `
          <div class="touch-pad touch-pad-right">
            <button id="t-decoy" class="touch-btn primary interactive">${decoyName.toUpperCase()} (${s.decoys})</button>
            <div class="touch-col">
              <button id="t-sprint" class="touch-btn sprint-btn interactive">
                <span id="t-sprint-label">SURGE</span>
                <span class="touch-cd-track"><span id="t-sprint-cd" class="touch-cd-fill"></span></span>
              </button>
              <button id="t-qknit" data-hold="knit" class="touch-btn interactive">KNIT</button>
            </div>
          </div>
        `
      : `
          <div class="touch-pad">
            <button id="t-decoy" class="touch-btn primary interactive">${decoyName.toUpperCase()} (${s.decoys})</button>
            <button id="t-qknit" data-hold="knit" class="touch-btn interactive">KNIT</button>
          </div>
        `;
    const bottomRoadHtml =
      s.phase === 'road' || s.phase === 'midnight'
        ? `
        <div class="hud-bottom">
          <div class="touch-pad">
            <button id="t-jump" data-hold="jump" class="touch-btn primary interactive"><span class="cue-ring"></span><span class="t-label">JUMP</span></button>
            <button id="t-slide" data-hold="slide" class="touch-btn interactive"><span class="cue-ring"></span><span class="t-label">SLIDE</span></button>
          </div>
          <div class="road-footer-stack">
            ${
              sprintEnabled
                ? `
              <div id="sprint-hud-pill" class="sprint-hud-pill">
                ${cap('sprint')}
                <span id="sprint-hud-label">Surge Ready</span>
                <span class="sprint-hud-track"><span id="sprint-hud-fill" class="sprint-hud-fill"></span></span>
              </div>
            `
                : ''
            }
            ${
              keyHintVisible
                ? `<div class="road-key-whisper">${controlsWhisper(getDevice(), sprintEnabled)}</div>`
                : ''
            }
            <div id="cue-timer" class="cue-timer idle">
              <span id="cue-timer-label" class="cue-timer-label">Watch the Cat</span>
              <div class="cue-timer-track">
                <div id="cue-timer-zone" class="cue-timer-zone"></div>
                <div id="cue-timer-fill" class="cue-timer-fill"></div>
              </div>
            </div>
          </div>
          ${rightPadHtml}
        </div>
      `
        : '';

    this.root.innerHTML = `
      <header class="hud-top">
        <div class="hud-left">
          <span class="stage-tag">${stageBadge}</span>

          <div class="cat-thread">
            <div class="cat-thread-meta">
              <span><span class="eye-glyph">◉</span> Cat</span>
              <span id="leash-status-text">${s.cat.distractedTimer > 0 ? 'Distracted' : 'Stalking'}</span>
            </div>
            <div class="leash-track">
              <div id="leash-fill" class="leash-fill" style="width:${Math.round(s.cat.leash * 100)}%"></div>
            </div>
            ${
            s.phase === 'road' || s.phase === 'midnight'
              ? `<div class="road-thread-wrap in-top">
              <span class="road-thread-label">${s.phase === 'midnight' ? 'To the Church' : `To ${farmName}`}</span>
              <div class="progress-track-mini"><div id="leg-progress-fill" class="progress-fill-mini" style="width:0%"></div></div>
            </div>`
              : ''
          }

          </div>

          <div class="hud-counters">
            <span class="hud-hearts" aria-label="Warmth Hearts">${heartsHtml}</span>
            <span class="hud-stat">
              <span style="color:#ffd866">✦</span>
              <strong>${s.wool}/${s.maxWool}</strong>
            </span>
            <span class="hud-stat">
              <span style="color:#ef6c5b">●</span>
              <strong>${s.decoys}</strong>
            </span>
            <span id="hud-streak" class="hud-streak hidden" aria-label="Warm Streak"></span>
            <span class="stop-windows">${stopWindows}</span>
          </div>
        </div>

        <div class="hud-right">
          <span class="hud-loadout">${garmentText}${boonText}</span>
          <div class="hud-utility">
            <button id="btn-hud-auto" class="btn btn-ghost interactive">Auto: ${autopilot ? 'ON' : 'OFF'}</button>
            <button id="btn-hud-mute" class="btn btn-ghost interactive">${save.muted ? 'Muted' : 'Audio'}</button>
            ${fullscreenSupported() ? '<button id="btn-hud-fs" class="btn btn-ghost interactive">&#x26F6;</button>' : ''}
            <button id="btn-hud-pause" class="btn btn-ghost interactive" aria-label="Pause">&#10074;&#10074;</button>
            <button id="btn-hud-hub" class="btn btn-ghost interactive">Hearth</button>
          </div>
        </div>
      </header>

      <div class="hud-center">
        ${farmSkyHtml}
        ${bannerHtml}
        ${attackCueHtml}
        ${obstacleCueHtml}
        ${toastHtml}
        ${farmBottomHtml}
      </div>

      ${bottomRoadHtml}
    `;

    this.root.querySelector('#btn-hud-auto')?.addEventListener('click', () => {
      this.callbacks.onToggleAutopilot();
      this.blurActive();
    });
    this.root.querySelector('#btn-hud-mute')?.addEventListener('click', () => {
      this.callbacks.onToggleMute();
      this.blurActive();
    });
    this.root.querySelector('#btn-hud-pause')?.addEventListener('click', () => this.callbacks.onPause());
    this.root.querySelector('#btn-hud-fs')?.addEventListener('click', () => toggleFullscreen());
    this.root.querySelector('#btn-hud-hub')?.addEventListener('click', () => {
      this.blurActive();
      this.callbacks.onReturnHub();
    });

    // Touch / pointer controls for Road & Midnight (hidden on desktop via CSS)
    this.root.querySelector('#t-decoy')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.callbacks.onTouchDecoy();
    });
    this.root.querySelector('#t-sprint')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.callbacks.onTouchSprint();
    });

    // Farm beat controls
    this.root.querySelector('#btn-knit-ring')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.callbacks.onFarmKnitTap();
      this.blurActive();
    });
    this.root.querySelector('#btn-farm-door')?.addEventListener('click', () => {
      this.callbacks.onFarmDoorSlam();
      this.blurActive();
    });
    this.root.querySelector('#btn-farm-decoy')?.addEventListener('click', () => {
      this.callbacks.onTouchDecoy();
      this.blurActive();
    });
    this.root.querySelector('#btn-farm-flee')?.addEventListener('click', () => {
      this.callbacks.onFarmFlee();
      this.blurActive();
    });
    this.root.querySelectorAll<HTMLElement>('[data-give-garment]').forEach((el) => {
      el.addEventListener('click', () => {
        this.callbacks.onFarmGiveGarment(Number(el.dataset.giveGarment));
        this.blurActive();
      });
    });
  }

  private renderCaught(s: SimulationSnapshot, menuReady: boolean): void {
    const retryLabel = Number.isFinite(s.retriesRemaining)
      ? `Try this stop again (${s.retriesRemaining} left)`
      : 'Try this stop again (unlimited)';

    const actionsHtml = menuReady
      ? `
        <div class="caught-actions">
          ${
            s.canRetryStop
              ? `<button id="btn-caught-retry" class="btn btn-primary interactive">${retryLabel}</button>`
              : ''
          }
          <button id="btn-caught-hub" class="btn btn-ghost caught-hub-btn interactive">Return to the Hearth</button>
        </div>
        ${
          s.adaptiveHelpActive && s.canRetryStop
            ? '<p class="caught-tired">The Cat seems tired.</p>'
            : ''
        }
      `
      : '';

    this.root.innerHTML = `
      <div class="caught-screen-ui">
        <p class="caught-whisper">The Yule Cat found a loose thread...</p>
        ${actionsHtml}
      </div>
    `;

    this.root.querySelector('#btn-caught-retry')?.addEventListener('click', () => {
      this.blurActive();
      this.callbacks.onRetryStop();
    });
    this.root.querySelector('#btn-caught-hub')?.addEventListener('click', () => {
      this.blurActive();
      this.callbacks.onReturnHub();
    });
  }

  private buildFarmSkyHTML(s: SimulationSnapshot): string {
    const f = s.farm!;
    const pawPips = Array.from({ length: f.maxPawPrints }, (_, i) => {
      const cls =
        i < f.pawPrints ? (f.catStallTimer > 0 ? 'stalled' : 'stamped') : '';
      return `<span class="paw-pip ${cls}"></span>`;
    }).join('');

    return `
      <div class="farm-sky-banner">
        <div class="farm-title">${f.farmName} · Clothe ${f.childName}</div>
        <div class="paw-meter">${pawPips}</div>
      </div>
    `;
  }

  private buildChallengeStrip(kind: string, targets: number[]): string {
    if (kind === 'untangle') {
      const knots = targets
        .map((t, i) => `<span class="chal-knot" data-k="${i}" style="left:${(t * 100).toFixed(1)}%">✺</span>`)
        .join('');
      return `<div class="chal-strip" data-kind="untangle"><div class="chal-track">${knots}<span id="chal-cursor" class="chal-cursor"></span></div></div>`;
    }
    const wins = [0, 1, 2, 3]
      .map((i) => `<span class="chal-win" data-w="${i}"><i></i></span>`)
      .join('');
    if (kind === 'shutters') {
      return `<div class="chal-strip" data-kind="shutters"><div class="chal-track chal-wins">${wins}<span id="chal-cursor" class="chal-eye">◉</span></div></div>`;
    }
    const order = targets.map((t, i) => `<span class="chal-seq" data-s="${i}">${t + 1}</span>`).join('');
    return `<div class="chal-strip" data-kind="candles"><div class="chal-seq-row">${order}</div><div class="chal-track chal-wins">${wins}</div></div>`;
  }

  private buildFarmBottomHTML(s: SimulationSnapshot): string {
    const f = s.farm!;
    const canKnit = f.knittingActive || s.wool >= SIM_CONFIG.farmKnitWoolCost;
    const decoyName = s.boons.includes('bjugnakraekir') ? 'Sausage' : 'Pompom';
    const actionHint = settings.actionPrompts && (s.difficulty === 'cozy' || s.stopIndex === 1);

    const feedbackText = f.childSaved
      ? f.savedMethod === 'knitted_fine'
        ? `Fine wool! ${f.childName} is warm (+4✦)`
        : f.savedMethod === 'knitted_warm'
          ? `Warm garment ready! (+2✦)`
          : `${f.childName} is safe!`
      : f.lastStitchFeedback === 'clean'
        ? 'Clean stitch!'
        : f.lastStitchFeedback === 'messy'
          ? 'Tap when ring hits rim!'
          : f.knittingActive
            ? 'Tap on the golden beat!'
            : canKnit
              ? actionHint
                ? `Tap KNIT (${SIM_CONFIG.farmKnitWoolCost}✦) when gold ring meets rim`
                : `Knit (${SIM_CONFIG.farmKnitWoolCost}✦) or gift worn`
              : 'Gift a garment or flee!';

    const giveButtons = s.garments
      .map(
        (g, idx) => `
          <button class="btn btn-small interactive" data-give-garment="${idx}">
            Give ${GARMENTS[g].name.split(' ').pop()}
          </button>
        `
      )
      .join('');

    const pct = Math.min(100, Math.round((f.stitchProgress / f.stitchTarget) * 100));
    const ringWord =
      f.challenge === 'untangle' ? 'PULL' : f.challenge === 'shutters' ? 'SHUT' : f.challenge === 'candles' ? 'LIGHT' : 'STITCH';
    const ringStartWord =
      f.challenge === 'untangle' ? 'UNTANGLE' : f.challenge === 'shutters' ? 'SHUTTERS' : f.challenge === 'candles' ? 'CANDLES' : 'KNIT';
    const chalTitle =
      f.challenge === 'untangle'
        ? 'Untangle the skein'
        : f.challenge === 'shutters'
          ? 'Close the shutters'
          : 'Candle relay';
    const strip = f.chal ? this.buildChallengeStrip(f.chal.kind, f.chal.targets) : '';

    return `
      <div class="farm-bottom-bar interactive">
        ${f.chal ? `<div class="chal-title">${chalTitle}</div>` : ''}
        ${strip}
        <div class="farm-knit-cluster">
          <button id="btn-knit-ring" class="rhythm-ring interactive" ${canKnit && !f.childSaved ? '' : 'disabled'}>
            <div id="rhythm-ring-pulse" class="rhythm-ring-pulse"></div>
            <span id="rhythm-ring-label" class="rhythm-ring-label">${f.knittingActive ? ringWord : `${ringStartWord}<br/>${SIM_CONFIG.farmKnitWoolCost}✦`}</span>
          </button>
          <div class="farm-progress-col">
            <div class="knit-feedback">${feedbackText}</div>
            <div class="stitch-bar-track">
              <div id="stitch-bar-fill" class="stitch-bar-fill" style="width:${pct}%"></div>
            </div>
          </div>
        </div>

        <div class="farm-btn-group">
          ${giveButtons}
          <button id="btn-farm-door" class="btn btn-small btn-amber interactive" ${f.doorSlamUsed || f.childSaved ? 'disabled' : ''}>
            Gate${s.boons.includes('hurdaskellir') ? ' ✦' : ''}
          </button>
          <button id="btn-farm-decoy" class="btn btn-small btn-amber interactive" ${s.decoys <= 0 || f.childSaved ? 'disabled' : ''}>
            ${decoyName} (${s.decoys})
          </button>
          <button id="btn-farm-flee" class="btn btn-ghost interactive" ${f.childSaved ? 'disabled' : ''}>
            Flee
          </button>
        </div>
      </div>
    `;
  }

  private renderYuleLad(s: SimulationSnapshot): void {
    const offer = s.yuleLad!;
    const roman = ROMAN_STOP[Math.max(0, Math.min(2, offer.stopIndex - 1))] ?? 'I';
    const cards = offer.options
      .map((id, idx) => {
        const b = BOONS[id];
        return `
          <button class="boon-choice interactive" data-boon-idx="${idx}">
            <span class="boon-key">${getDevice() === 'touch' ? 'TAP TO CHOOSE' : `${cap(idx === 0 ? 'boon1' : 'boon2')} · CHOOSE`}</span>
            <h3>${b.ladName}</h3>
            <div class="boon-role">${b.title} — ${b.shortTag}</div>
            <p>${b.description}</p>
          </button>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="folklore-card interstitial-backdrop interactive">
        <div class="interstitial-kicker">INTERLUDE · STOP ${roman} CLEARED</div>
        <div class="chapter-rule" style="margin:4px auto 6px"><span>✦</span></div>
        <h2>A Yule Lad Offers a Boon</h2>
        <p class="modal-subtitle">
          Choose one gift to carry into the storm
        </p>
        <div class="boon-grid">${cards}</div>
      </div>
    `;

    this.root.querySelectorAll<HTMLElement>('[data-boon-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        this.blurActive();
        this.callbacks.onChooseBoon(Number(el.dataset.boonIdx));
      });
    });
  }

  private renderVictory(s: SimulationSnapshot): void {
    const sum = s.summary!;
    const allSaved = sum.childrenSaved === sum.totalChildren;
    this.root.innerHTML = `
      <div class="folklore-card victory-dock interactive">
        <div class="victory-text">
          <div class="interstitial-kicker">MIDNIGHT BELLS · NIGHT SURVIVED</div>
          <h2>You Reached the Church</h2>
          <p class="modal-subtitle">
            ${
              allSaved
                ? 'Every child sleeps warm in fresh wool. The Yule Cat retreats.'
                : 'The bells drive the Yule Cat back into the mist.'
            }
          </p>
        </div>
        <div class="summary-grid">
          <div class="summary-stat">
            <div class="val">${sum.childrenSaved}/${sum.totalChildren}</div>
            <div class="lbl">Clothed</div>
          </div>
          <div class="summary-stat">
            <div class="val">+${sum.woolEarned}</div>
            <div class="lbl">Wool</div>
          </div>
          <div class="summary-stat">
            <div class="val">${Math.round(sum.durationSeconds)}s</div>
            <div class="lbl">Duration</div>
          </div>
          <div class="summary-stat">
            <div class="val">${Math.round(sum.minLeash * 100)}%</div>
            <div class="lbl">Closest</div>
          </div>
        </div>
        <button id="btn-victory-hub" class="btn btn-primary interactive">
          Return to the Hearth
        </button>
      </div>
    `;

    this.root.querySelector('#btn-victory-hub')?.addEventListener('click', () => {
      this.blurActive();
      this.callbacks.onReturnHub();
    });
  }

  private patchLiveValues(s: SimulationSnapshot): void {
    const leashFill = this.root.querySelector<HTMLElement>('#leash-fill');
    if (leashFill) {
      leashFill.style.width = `${Math.max(4, Math.round(s.cat.leash * 100))}%`;
      leashFill.classList.toggle('critical', s.cat.leash < 0.34);
    }
    const leashText = this.root.querySelector<HTMLElement>('#leash-status-text');
    if (leashText) {
      leashText.textContent =
        s.cat.distractedTimer > 0
          ? 'Distracted'
          : s.cat.doorDelayTimer > 0
            ? 'Blocked'
            : s.cat.leash < 0.32
              ? 'Close!'
              : s.phase === 'midnight'
                ? 'Frenzy'
                : s.stopIndex === 1
                  ? 'Stalking'
                  : 'Hunting';
    }

    const legFill = this.root.querySelector<HTMLElement>('#leg-progress-fill');
    if (legFill && s.phaseDuration > 0) {
      const pct = Math.min(100, Math.round((s.phaseTimer / s.phaseDuration) * 100));
      legFill.style.width = `${pct}%`;
    }

    const tJump = this.root.querySelector<HTMLElement>('#t-jump');
    const tSlide = this.root.querySelector<HTMLElement>('#t-slide');
    tJump?.classList.remove('cue-now', 'cue-ready');
    tSlide?.classList.remove('cue-now', 'cue-ready');
    const timerEl = this.root.querySelector<HTMLElement>('#cue-timer');
    const setTimer = (label: string, fill: number, zone: number, now: boolean): void => {
      if (!timerEl) return;
      timerEl.classList.remove('idle');
      timerEl.classList.toggle('now', now);
      const l = this.root.querySelector<HTMLElement>('#cue-timer-label');
      if (l && l.textContent !== label) l.textContent = label;
      this.root.querySelector<HTMLElement>('#cue-timer-fill')?.style.setProperty('width', `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%`);
      this.root.querySelector<HTMLElement>('#cue-timer-zone')?.style.setProperty('width', `${Math.round(zone * 100)}%`);
    };
    if (timerEl) {
      timerEl.classList.add('idle');
      timerEl.classList.remove('now');
    }

    const diffCfg = DIFFICULTY_CONFIGS[s.difficulty];
    if ((s.phase === 'road' || s.phase === 'midnight') && diffCfg.sprintEnabled) {
      const p = s.player;
      const surging = p.sprintTimer > 0;
      const cooling = !surging && p.sprintCooldown > 0;
      const pct = surging
        ? Math.round((p.sprintTimer / Math.max(0.1, diffCfg.sprintDuration)) * 100)
        : cooling
          ? Math.round((1 - p.sprintCooldown / Math.max(0.1, diffCfg.sprintCooldown)) * 100)
          : 100;
      const recommendSurge = !surging && !cooling && s.cat.leash < 0.48 && settings.actionPrompts;

      const tSprint = this.root.querySelector<HTMLElement>('#t-sprint');
      if (tSprint) {
        tSprint.classList.toggle('surging', surging);
        tSprint.classList.toggle('cooling', cooling);
        tSprint.classList.toggle('cue-now', recommendSurge);
      }
      const tSprintLbl = this.root.querySelector<HTMLElement>('#t-sprint-label');
      if (tSprintLbl) {
        tSprintLbl.textContent = surging
          ? 'SURGING!'
          : cooling
            ? `${Math.ceil(p.sprintCooldown)}s`
            : 'SURGE';
      }
      const tSprintCd = this.root.querySelector<HTMLElement>('#t-sprint-cd');
      if (tSprintCd) tSprintCd.style.width = `${pct}%`;

      const pill = this.root.querySelector<HTMLElement>('#sprint-hud-pill');
      if (pill) {
        pill.classList.toggle('surging', surging);
        pill.classList.toggle('cooling', cooling);
        pill.classList.toggle('cue-now', recommendSurge);
      }
      const pillLbl = this.root.querySelector<HTMLElement>('#sprint-hud-label');
      if (pillLbl) {
        pillLbl.textContent = surging
          ? 'Surging!'
          : cooling
            ? `Surge ${Math.ceil(p.sprintCooldown)}s`
            : 'Surge Ready';
      }
      const pillFill = this.root.querySelector<HTMLElement>('#sprint-hud-fill');
      if (pillFill) pillFill.style.width = `${pct}%`;
    }

    const atk = s.cat.attack;
    const CUE_LEAD = cueLeadFor(s.difficulty);
    const hasAttackCue =
      (s.phase === 'road' || s.phase === 'midnight') &&
      atk.type !== null &&
      (atk.stage === 'telegraph' || atk.stage === 'active');
    const callout = this.root.querySelector<HTMLElement>('.attack-callout');

    if (hasAttackCue && atk.type && callout) {
      const actionWindow = atk.type === 'swipe' || atk.type === 'bite' || atk.type === 'gust' ? CUE_WINDOW : Infinity;
      const inNow =
        atk.stage === 'active' || (atk.stage === 'telegraph' && atk.timer <= actionWindow);
      const progress =
        atk.stage === 'active'
          ? 1
          : 1 - Math.max(0, atk.timer / Math.max(0.01, atk.telegraphDuration));
      const nowZonePct =
        atk.type === 'swipe' || atk.type === 'bite'
          ? Math.min(62, Math.max(24, Math.round((actionWindow / Math.max(0.5, atk.telegraphDuration)) * 100)))
          : 100;

      callout.classList.toggle('act-now', inNow);
      const zoneEl = this.root.querySelector<HTMLElement>('#attack-now-zone');
      if (zoneEl) zoneEl.style.width = `${nowZonePct}%`;
      const fillEl = this.root.querySelector<HTMLElement>('#attack-timer-fill');
      if (fillEl) fillEl.style.width = `${Math.min(100, Math.round(progress * 100))}%`;

      const txtEl = this.root.querySelector<HTMLElement>('#attack-action-text');
      if (txtEl) {
        if (atk.type === 'swipe') {
          txtEl.textContent = inNow ? 'JUMP!' : 'JUMP… wait for it';
        } else if (atk.type === 'bite') {
          txtEl.textContent = inNow ? 'SLIDE!' : 'SLIDE… wait for it';
        } else if (atk.type === 'gust') {
          txtEl.textContent = s.garments.includes('scarf') ? 'SCARF GLIDE!' : 'HOLD SLIDE NOW!';
        } else {
          txtEl.textContent = 'KEEP RUNNING!';
        }
      }

      // One shared timeline for every cue: it starts CUE_LEAD s before the strike, the gold zone is the last CUE_WINDOW s.
      const pressBtn =
        atk.type === 'swipe'
          ? tJump
          : atk.type === 'bite' || (atk.type === 'gust' && !s.garments.includes('scarf'))
            ? tSlide
            : null;
      const cueLive = atk.stage === 'active' || atk.timer <= CUE_LEAD;
      if (pressBtn && cueLive) {
        const left = atk.stage === 'active' ? 0 : atk.timer;
        const ramp = Math.max(0, Math.min(1, (left - CUE_WINDOW) / (CUE_LEAD - CUE_WINDOW)));
        pressBtn.classList.add(left <= CUE_WINDOW ? 'cue-now' : 'cue-ready');
        pressBtn.style.setProperty('--ring', (1 + ramp * 0.8).toFixed(3));
        pressBtn.style.setProperty('--fill', Math.max(0, Math.min(1, 1 - left / CUE_LEAD)).toFixed(3));
        pressBtn.style.setProperty('--zone', (CUE_WINDOW / CUE_LEAD).toFixed(3));
        setTimer(
          pressBtn === tJump ? '↑ JUMP' : '↓ SLIDE',
          1 - left / CUE_LEAD,
          CUE_WINDOW / CUE_LEAD,
          left <= CUE_WINDOW
        );
      }
    }

    // Warm Streak chip: glows brighter at each tier
    const streakEl = this.root.querySelector<HTMLElement>('#hud-streak');
    if (streakEl) {
      const show = s.streak >= 2;
      streakEl.classList.toggle('hidden', !show);
      if (show) {
        const label = `🔥 x${s.streakMult} · ${s.streak}`;
        if (streakEl.textContent !== label) {
          streakEl.textContent = label;
          streakEl.dataset.tier = String(s.streakMult);
        }
      }
    }
    // Gluggagægir's lantern shows the next attack symbol early
    const lanternEl = this.root.querySelector<HTMLElement>('#lantern-chip');
    if (lanternEl) {
      const pt = s.cat.previewType;
      const show = !!pt && s.cat.attack.stage === 'idle' && s.boons.includes('gluggagaegir');
      lanternEl.classList.toggle('hidden', !show);
      if (show && pt) {
        const txt: Record<string, string> = {
          swipe: '🏮 Swipe coming → JUMP',
          bite: '🏮 Bite coming → SLIDE',
          pounce: '🏮 Pounce coming → keep running',
          gust: '🏮 Gust coming → SLIDE / brace'
        };
        lanternEl.textContent = txt[pt] ?? '🏮 The Cat is about to strike';
      }
    }
    // Barn hide: hold still while the Cat's eye sweeps past
    const hideEl = this.root.querySelector<HTMLElement>('#hide-cue');
    if (hideEl) {
      const sp = s.setPiece;
      const hiding = !!sp && sp.kind === 'barn_hide' && sp.active;
      hideEl.classList.toggle('hidden', !hiding);
      if (hiding && sp) {
        hideEl.classList.toggle('now', sp.exposed);
        const t = this.root.querySelector<HTMLElement>('#hide-cue-text');
        if (t) t.textContent = sp.exposed ? 'HOLD STILL! The eye is on the barn' : 'Hide in the hay… wait for the eye to look away';
      }
    }

    const obsCueEl = this.root.querySelector<HTMLElement>('#obstacle-cue');
    const showObstacleCues =
      (s.phase === 'road' || s.phase === 'midnight') &&
      !hasAttackCue &&
      settings.actionPrompts &&
      (s.difficulty === 'cozy' ||
        (s.difficulty === 'classic' &&
          (s.stopIndex === 1 || s.adaptiveHelpActive || (s.phase === 'midnight' && s.phaseTimer < 16))));

    const showButtonCues =
      (s.phase === 'road' || s.phase === 'midnight') && !hasAttackCue && s.difficulty !== 'hard';
    if (obsCueEl) {
      let shownObs = false;
      if (showButtonCues) {
        const upcoming = s.obstacles.find(
          (o) =>
            !o.triggered &&
            (o.kind === 'fence' ||
              o.kind === 'eaves' ||
              o.kind === 'snow_drift' ||
              o.kind === 'snowball' ||
              o.kind === 'log_sled' ||
              o.kind === 'pine_branch' ||
              o.kind === 'frozen_stream') &&
            o.x - o.width * 0.5 - s.player.x > -0.1 &&
            o.x - o.width * 0.5 - s.player.x < 22
        );
        if (upcoming) {
          const frontDist = upcoming.x - upcoming.width * 0.5 - s.player.x;
          const tti = frontDist / Math.max(4, s.player.speed);
          if (tti <= CUE_LEAD) {
            shownObs = false;
            const needsSlide =
              !s.player.sledding &&
              (upcoming.kind === 'eaves' ||
                upcoming.kind === 'pine_branch' ||
                upcoming.kind === 'frozen_stream' ||
                (upcoming.kind === 'snow_drift' && s.garments.includes('socks')));
            const alreadyActing = needsSlide ? s.player.sliding : !(s.player.grounded || s.player.onRoof);
            const actNow = tti <= CUE_WINDOW && !alreadyActing;
            const dev = getDevice();
            const keyStr = dev === 'touch' ? '' : ` (${keyFor(needsSlide ? 'slide' : 'jump', dev)})`;
            const symEl = this.root.querySelector<HTMLElement>('#obstacle-cue-sym');
            const textEl = this.root.querySelector<HTMLElement>('#obstacle-cue-text');
            const fillEl = this.root.querySelector<HTMLElement>('#obstacle-cue-fill');
            if (symEl) symEl.textContent = needsSlide ? '↓' : '↑';
            if (textEl) {
              if (actNow) {
                textEl.textContent = `${needsSlide ? 'SLIDE!' : 'JUMP!'}${keyStr}`;
              } else if (needsSlide) {
                const slideNames: Record<string, string> = {
                  eaves: 'low eaves',
                  pine_branch: 'low beam',
                  frozen_stream: 'frozen stream'
                };
                textEl.textContent = `SLIDE… ${slideNames[upcoming.kind] ?? 'snowdrift'}`;
              } else {
                const jumpNames: Record<string, string> = {
                  fence: 'fence',
                  snowball: 'snowball',
                  log_sled: 'log',
                  sheep: 'sheep'
                };
                textEl.textContent = `JUMP… ${jumpNames[upcoming.kind] ?? 'snowdrift'}`;
              }
            }
            if (fillEl) {
              const fillPct = Math.max(0, Math.min(100, Math.round((1 - Math.max(0, tti) / CUE_LEAD) * 100)));
              fillEl.style.width = `${fillPct}%`;
            }
            obsCueEl.classList.toggle('now', actNow);
            if (showObstacleCues && !alreadyActing) {
              shownObs = true;
              obsCueEl.classList.remove('hidden');
            }
            const cueBtn = needsSlide ? tSlide : tJump;
            if (!alreadyActing) {
              cueBtn?.classList.add(actNow ? 'cue-now' : 'cue-ready');
              cueBtn?.style.setProperty('--fill', Math.max(0, Math.min(1, 1 - tti / CUE_LEAD)).toFixed(3));
              cueBtn?.style.setProperty('--zone', (CUE_WINDOW / CUE_LEAD).toFixed(3));
              setTimer(needsSlide ? '↓ SLIDE' : '↑ JUMP', 1 - tti / CUE_LEAD, CUE_WINDOW / CUE_LEAD, actNow);
              cueBtn?.style.setProperty('--ring', (1 + Math.max(0, Math.min(1, (tti - CUE_WINDOW) / (CUE_LEAD - CUE_WINDOW))) * 0.8).toFixed(3));
            }
          }
        }
      }
      if (!shownObs) {
        obsCueEl.classList.add('hidden');
        obsCueEl.classList.remove('now');
      }
    }

    // Sync wooden-needle rhythm ring 1:1 with clean-beat target (beatPhase = 1.0 / 0.0)
    if (s.phase === 'farm' && s.farm) {
      const f = s.farm;
      const cleanWindow =
        0.2 +
        this.lastKnitUpgradeLevel * 0.04 +
        diffCfg.farmCleanWindowBonus +
        (s.adaptiveHelpActive ? SIM_CONFIG.adaptiveHelpFarmWindowBonus : 0);
      const dist = Math.min(f.beatPhase, 1 - f.beatPhase);
      const inCleanBeat = dist <= cleanWindow && !f.childSaved;
      const pulse = this.root.querySelector<HTMLElement>('#rhythm-ring-pulse');
      if (pulse) {
        const scale = 1.55 - f.beatPhase * 0.55;
        pulse.style.transform = `scale(${scale.toFixed(3)})`;
        pulse.style.opacity = `${Math.max(0.28, 1 - dist * 1.25).toFixed(2)}`;
        pulse.style.borderColor = dist <= cleanWindow ? '#fff6b0' : '#f2a93b';
      }
      const knitRing = this.root.querySelector<HTMLElement>('#btn-knit-ring');
      if (knitRing) {
        const canStartOrContinue = f.knittingActive || s.wool >= SIM_CONFIG.farmKnitWoolCost;
        knitRing.classList.toggle('cue-now', inCleanBeat && canStartOrContinue);
      }
      const ringLbl = this.root.querySelector<HTMLElement>('#rhythm-ring-label');
      if (ringLbl && f.knittingActive && !f.childSaved) {
        ringLbl.textContent = inCleanBeat ? 'TAP!' : 'STITCH';
      }
      const showFarmPrompts =
        settings.actionPrompts && (s.difficulty === 'cozy' || s.stopIndex === 1);
      const doorBtn = this.root.querySelector<HTMLElement>('#btn-farm-door');
      if (doorBtn) {
        doorBtn.classList.toggle(
          'cue-now',
          showFarmPrompts && !f.childSaved && f.catStallTimer <= 0 && !f.doorSlamUsed && f.pawPrints >= 4
        );
      }
      const decoyBtn = this.root.querySelector<HTMLElement>('#btn-farm-decoy');
      if (decoyBtn) {
        decoyBtn.classList.toggle(
          'cue-now',
          showFarmPrompts &&
            !f.childSaved &&
            f.catStallTimer <= 0 &&
            f.doorSlamUsed &&
            s.decoys > 0 &&
            f.pawPrints >= 5
        );
      }
      const chal = f.chal;
      if (chal) {
        const cursorEl = this.root.querySelector<HTMLElement>('#chal-cursor');
        if (cursorEl) cursorEl.style.left = `${(chal.cursor * 100).toFixed(1)}%`;
        if (chal.kind === 'untangle') {
          this.root.querySelectorAll<HTMLElement>('.chal-knot').forEach((el, i) => {
            el.classList.toggle('done', i < chal.step);
            el.classList.toggle('next', i === chal.step);
          });
        } else if (chal.kind === 'shutters') {
          this.root.querySelectorAll<HTMLElement>('.chal-win').forEach((el, i) => {
            el.classList.toggle('closed', !!chal.closed[i]);
          });
        } else if (chal.kind === 'candles') {
          const cur = Math.floor(chal.cursor) % 4;
          this.root.querySelectorAll<HTMLElement>('.chal-win').forEach((el, i) => {
            el.classList.toggle('cursor', i === cur);
          });
          this.root.querySelectorAll<HTMLElement>('.chal-seq').forEach((el, i) => {
            el.classList.toggle('done', i < chal.step);
            el.classList.toggle('next', i === chal.step);
          });
        }
        const fb = this.root.querySelector<HTMLElement>('.knit-feedback');
        if (fb && !f.childSaved && fb.textContent !== chal.hint && chal.hint) fb.textContent = chal.hint;
        const cueOn =
          !f.childSaved &&
          f.knittingActive &&
          ((chal.kind === 'untangle' && Math.abs(chal.cursor - (chal.targets[chal.step] ?? -9)) <= 0.08) ||
            (chal.kind === 'candles' && Math.floor(chal.cursor) % 4 === chal.targets[chal.step]) ||
            (chal.kind === 'shutters' &&
              [0, 1, 2, 3].some((i) => {
                const ahead = ((i + 0.5) / 4 - chal.cursor) * chal.dir;
                return !chal.closed[i] && ahead >= -0.03 && ahead <= 0.2;
              })));
        const ringBtn = this.root.querySelector<HTMLElement>('#btn-knit-ring');
        if (ringBtn) ringBtn.classList.toggle('cue-now', cueOn);
      }
      const stitchFill = this.root.querySelector<HTMLElement>('#stitch-bar-fill');
      if (stitchFill) {
        const pct = Math.min(100, Math.round((f.stitchProgress / f.stitchTarget) * 100));
        stitchFill.style.width = `${pct}%`;
      }
    }
  }
}
