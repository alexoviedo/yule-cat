import './styles.css';
import { LastStitchSimulation } from './game/simulation';
import { AutopilotBot } from './game/autopilot';
import { InputManager } from './input';
import { SceneManager } from './render/SceneManager';
import { SoundEngine } from './audio/soundEngine';
import * as THREE from 'three';
import { createPauseMenu, createSettingsPanel, overlayOpen } from './ui/overlays';
import { createGamepadNav } from './ui/gamepadNav';
import { getDevice, markDevice } from './device';
import { applySettings, loadAutoTier, saveAutoTier, settings, onSettingsChange, updateSettings } from './settings';
import { enterFullscreen, fullscreenSupported, installPhoneHints, installTouchGuards, isFullscreen, vibrate } from './mobile';
import { UIManager } from './ui/UIManager';
import { renderCaughtEyeToCanvas } from './art/catTextures';
import {
  loadSaveData,
  persistSaveData,
  purchaseUpgrade,
  toggleSelectedGarment
} from './storage';
import type { Difficulty, GarmentId, LoomUpgradeId, SaveData } from './types';

function bootstrap(): void {
  const canvasMount = document.getElementById('canvas-mount');
  const uiRoot = document.getElementById('ui-root');
  const vignetteLayer = document.getElementById('vignette-layer');
  const caughtOverlay = document.getElementById('caught-overlay');
  const caughtEyeCanvas = document.getElementById('caught-eye-canvas') as HTMLCanvasElement | null;

  if (!canvasMount || !uiRoot || !vignetteLayer || !caughtOverlay || !caughtEyeCanvas) {
    throw new Error('Missing required root DOM elements for Last Stitch.');
  }

  const save: SaveData = loadSaveData();
  const sim = new LastStitchSimulation();
  const bot = new AutopilotBot();
  const input = new InputManager();
  if (new URLSearchParams(window.location.search).has("qa")) (window as unknown as { __input: unknown }).__input = input;
  input.attachCanvasTouch(canvasMount);

  installTouchGuards();
  installPhoneHints();
  const sound = new SoundEngine();
  sound.setMuted(save.muted);

  applySettings();
  const settingsPanel = createSettingsPanel(sound);
  // A soft click on every UI button (the held touch pad has its own sounds).
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest('button') && !t.closest('[data-hold]')) sound.ui();
  });

  // --- Loading screen: real texture progress, then "tap to begin" (that tap also unlocks sound).
  const loadingEl = document.getElementById('loading-screen')!;
  const loadingBar = document.getElementById('loading-bar')!;
  const loadingText = document.getElementById('loading-text')!;
  const loadingBtn = document.getElementById('loading-start') as HTMLButtonElement;
  let begun = false;
  let assetsReady = false;
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => {
    loadingBar.style.width = `${Math.round((loaded / Math.max(1, total)) * 100)}%`;
    loadingText.textContent = `Painting the valley… ${loaded}/${total}`;
  };
  const showBegin = () => {
    if (assetsReady) return;
    assetsReady = true;
    loadingBar.style.width = '100%';
    loadingText.textContent = 'The valley is ready';
    loadingBtn.classList.remove('hidden');
    loadingBtn.focus({ preventScroll: true });
  };
  manager.onLoad = () => void Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]).then(() => { scene.prewarm(); showBegin(); });
  setTimeout(showBegin, 20000); // never trap the player behind a stuck asset

  const scene = new SceneManager(canvasMount, manager);
  const beginGame = () => {
    if (begun || !assetsReady) return;
    begun = true;
    sound.unlock();
    if (getDevice() === 'touch' && fullscreenSupported() && !isFullscreen()) void enterFullscreen();
    loadingEl.classList.add('gone');
    setTimeout(() => loadingEl.remove(), 900);
  };
  loadingBtn.addEventListener('click', beginGame);
  window.addEventListener('keydown', (e) => {
    if (!begun && assetsReady && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      beginGame();
    }
  });
  const quality = { tier: (settings.quality === 'auto' ? loadAutoTier() ?? (matchMedia('(pointer: coarse)').matches || /Xbox|PlayStation|SMART-TV|Tizen|WebOS/i.test(navigator.userAgent) ? 'medium' : 'high') : settings.quality) as 'high' | 'medium' | 'low' };
  scene.setQuality(quality.tier);
  let lastQuality = settings.quality;
  const applyMotion = () => {
    scene.motionScale = settings.reduceMotion ? 0.25 : 1;
    if (settings.quality === 'auto' && lastQuality !== 'auto') {
      // Back to Auto: forget the remembered tier and start from the device default again.
      localStorage.removeItem('last_stitch_tier_v1');
      quality.tier = matchMedia('(pointer: coarse)').matches || /Xbox|PlayStation|SMART-TV|Tizen|WebOS/i.test(navigator.userAgent) ? 'medium' : 'high';
      scene.setQuality(quality.tier);
    }
    lastQuality = settings.quality;
    if (settings.quality !== 'auto') {
      quality.tier = settings.quality;
      scene.setQuality(quality.tier);
    }
  };
  applyMotion();
  onSettingsChange(applyMotion);

  let autopilotEnabled = false;
  let caughtTimer = 0;
  let summaryPersisted = false;

  const unlockAudioOnce = () => {
    sound.unlock();
  };
  // iOS only accepts touchend / click as audio-unlocking gestures (pointerdown is not enough),
  // so keep trying on every kind of gesture until the context is really running.
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown']) {
    window.addEventListener(t, unlockAudioOnce, { capture: true, passive: true });
  }

  const persistCurrentSummary = () => {
    const snap = sim.getSnapshot();
    if (snap.summary && !summaryPersisted) {
      summaryPersisted = true;
      save.woolBank += snap.summary.woolEarned;
      save.totalChildrenSaved += snap.summary.childrenSaved;
      save.bestChildrenInRun = Math.max(save.bestChildrenInRun, snap.summary.childrenSaved);
      if (snap.summary.won) {
        save.nightsSurvived += 1;
      }
      persistSaveData(save);
    }
  };

  const startRun = (
    startStop = 1,
    startPhase?: 'road' | 'farm' | 'yule_lad' | 'midnight'
  ) => {
    sound.unlock();
    summaryPersisted = false;
    caughtTimer = 0;
    caughtOverlay.classList.add('hidden');
    bot.reset();
    save.runsAttempted += 1;
    persistSaveData(save);
    sim.startRun(save, {
      difficulty: settings.difficulty,
      startStop,
      startPhase,
      forceSetPiece: (new URLSearchParams(window.location.search).get('sp') as never) ?? undefined
    });
  };

  const retryStop = () => {
    sound.unlock();
    summaryPersisted = false;
    caughtTimer = 0;
    caughtOverlay.classList.add('hidden');
    bot.reset();
    if (!sim.retryCheckpoint()) {
      returnToHub();
    }
  };

  const returnToHub = () => {
    if (sim.phase === 'caught') {
      persistCurrentSummary();
    }
    caughtOverlay.classList.add('hidden');
    caughtTimer = 0;
    sim.returnToHub();
  };

  // Optional dev/QA shortcut (?demo=stalk|hunt|stop3|farm|lad|midnight|caught, ?difficulty=cozy|classic|hard, ?pauseAt=<sec>)
  const params = new URLSearchParams(window.location.search);
  const diffParam = params.get('difficulty');
  if (diffParam === 'cozy' || diffParam === 'classic' || diffParam === 'hard') {
    settings.difficulty = diffParam;
  }
  const demoMode = params.get('demo');
  const pauseAtSec = params.has('pauseAt') ? Number(params.get('pauseAt')) : null;
  if (demoMode === 'midnight') {
    autopilotEnabled = true;
    startRun(4);
  } else if (demoMode === 'stop3') {
    autopilotEnabled = true;
    startRun(3);
  } else if (demoMode === 'hunt') {
    autopilotEnabled = true;
    startRun(2);
  } else if (demoMode === 'stalk') {
    autopilotEnabled = true;
    startRun(1);
  } else if (demoMode === 'farm') {
    autopilotEnabled = params.has('auto');
    startRun(Math.max(1, Math.min(3, Number(params.get('stop') ?? 1))), 'farm');
  } else if (demoMode === 'lad') {
    autopilotEnabled = false;
    startRun(1, 'yule_lad');
  } else if (demoMode === 'caught') {
    autopilotEnabled = false;
    startRun(1);
    sim.hearts = 0;
    sim.step(input.pollFrame(), 0.016);
    caughtTimer = 1.25;
  }

  const ui = new UIManager(uiRoot, {
    onStartRun: () => {
      if (window.matchMedia('(pointer: coarse)').matches && fullscreenSupported()) void enterFullscreen();
      startRun(1);
    },
    onReturnHub: returnToHub,
    onRetryStop: retryStop,
    onSetDifficulty: (d: Difficulty) => {
      sound.unlock();
      updateSettings({ difficulty: d });
    },
    onToggleGarment: (id: GarmentId) => {
      sound.unlock();
      toggleSelectedGarment(save, id);
    },
    onBuyUpgrade: (id: LoomUpgradeId) => {
      sound.unlock();
      purchaseUpgrade(save, id);
    },
    onToggleMute: () => {
      sound.unlock();
      save.muted = !save.muted;
      sound.setMuted(save.muted);
      persistSaveData(save);
    },
    onToggleAutopilot: () => {
      autopilotEnabled = !autopilotEnabled;
    },
    onTouchJump: (held: boolean) => input.setTouchJumpHeld(held),
    onTouchSlide: (held: boolean) => input.setTouchSlideHeld(held),
    onTouchDecoy: () => input.triggerDecoy(),
    onTouchSprint: () => input.triggerSprint(),
    onTouchQuickKnit: (held: boolean) => input.setTouchQuickKnitHeld(held),
    onFarmKnitTap: () => input.triggerKnitTap(),
    onFarmDoorSlam: () => input.triggerFarmDoor(),
    onFarmGiveGarment: (idx: number) => input.triggerGiveGarment(idx),
    onFarmFlee: () => input.triggerFleeFarm(),
    onChooseBoon: (idx: number) => input.triggerChooseBoon(idx),
    onPause: () => togglePause()
  });

  // --- Pause: Esc / P / Start / the HUD button; automatic when the tab is hidden.
  let paused = false;
  let gameTime = 0;
  const pausablePhases = ['road', 'farm', 'yule_lad', 'midnight'];
  const pauseMenu = createPauseMenu({
    onResume: () => setPaused(false),
    onRestart: () => {
      setPaused(false);
      startRun(1);
    },
    onSettings: () => settingsPanel.open(),
    onHub: () => {
      setPaused(false);
      returnToHub();
    }
  });
  const setPaused = (p: boolean) => {
    if (p === paused) return;
    if (p && !pausablePhases.includes(sim.phase)) return;
    paused = p;
    sound.setPaused(p);
    if (p) pauseMenu.show();
    else {
      pauseMenu.hide();
      settingsPanel.close();
    }
  };
  const togglePause = () => {
    if (!begun) return;
    if (settingsPanel.isOpen()) settingsPanel.close();
    else if (paused) setPaused(false);
    else if (pausablePhases.includes(sim.phase)) setPaused(true);
  };
  input.onPause = togglePause;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPaused(true);
  });
  window.addEventListener('pagehide', () => setPaused(true));
  const nav = createGamepadNav({
    active: () =>
      overlayOpen() ||
      ['hub', 'yule_lad', 'victory'].includes(sim.phase) ||
      (sim.phase === 'caught' && caughtTimer >= 1.1),
    root: () =>
      document.querySelector<HTMLElement>('#settings-modal:not(.hidden) .overlay-card') ??
      document.querySelector<HTMLElement>('#pause-modal:not(.hidden) .overlay-card') ??
      (document.querySelector('#loading-screen:not(.gone)') as HTMLElement | null) ??
      uiRoot,
    onBack: () => {
      if (settingsPanel.isOpen()) settingsPanel.close();
      else if (paused) setPaused(false);
    }
  });

  // Allow Space / Enter from Hub/Victory/Caught to advance immediately
  window.addEventListener('keydown', (e) => {
    if (!begun || overlayOpen()) return;
    if (sim.phase === 'hub' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      startRun(1);
    } else if (sim.phase === 'victory' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      returnToHub();
    } else if (
      sim.phase === 'caught' &&
      caughtTimer >= 1.1 &&
      (e.code === 'Enter' || e.code === 'Space')
    ) {
      e.preventDefault();
      if (sim.canRetryStop()) retryStop();
      else returnToHub();
    }
  });

  let lastTime = performance.now();
  let hitStopTimer = 0;

  // Auto quality: if frames stay slow while playing, step the render cost down (never back up).
  const gov = { avg: 1 / 60, slowFor: 0, cooldownUntil: 0, since: 0, last: 0 };
  const governQuality = (now: number, _dt: number, phase: string) => {
    const raw = gov.last ? (now - gov.last) / 1000 : 0; // real frame time (the sim dt is clamped)
    gov.last = now;
    if (settings.quality !== 'auto' || paused || !begun) {
      gov.slowFor = 0;
      gov.since = 0;
      return;
    }
    if (!gov.since) gov.since = now;
    const dt = raw;
    if (now - gov.since < 6000 || dt > 0.4 || dt <= 0 || phase === 'caught') return; // let shaders compile; ignore tab hitches
    gov.avg += (dt - gov.avg) * 0.08;
    gov.slowFor = gov.avg > 1 / 40 ? gov.slowFor + dt : 0;
    if (gov.slowFor > 2.5 && now > gov.cooldownUntil && quality.tier !== 'low') {
      quality.tier = quality.tier === 'high' ? 'medium' : 'low';
      scene.setQuality(quality.tier);
      saveAutoTier(quality.tier);
      gov.slowFor = 0;
      gov.avg = 1 / 60;
      gov.cooldownUntil = now + 5000;
    }
  };

  // ?perf=1 shows a small diagnostics overlay (fps, frame time, resolution, draw calls)
  let perfEl: HTMLElement | null = null;
  let perfFrames = 0;
  let perfLast = performance.now();
  let perfWorst = 0;
  let perfCpu = 0;
  let perfCpuMax = 0;
  if (new URLSearchParams(window.location.search).has('perf')) {
    perfEl = document.createElement('div');
    perfEl.style.cssText =
      'position:fixed;left:6px;bottom:6px;z-index:99999;font:12px monospace;color:#9f9;background:rgba(0,0,0,.65);padding:4px 7px;border-radius:6px;pointer-events:none;white-space:pre';
    document.body.appendChild(perfEl);
  }

  const frameLoop = (now: number) => {
    const frameT0 = performance.now();
    if (perfEl) {
      perfFrames++;
      perfWorst = Math.max(perfWorst, now - lastTime);
      if (now - perfLast >= 1000) {
        const gl = scene.getStats();
        perfEl.textContent = `${Math.round((perfFrames * 1000) / (now - perfLast))} fps  worst ${Math.round(perfWorst)} ms\ncpu avg ${(perfCpu / Math.max(1, perfFrames)).toFixed(1)} max ${perfCpuMax.toFixed(1)} ms (js only)\n${gl}`;
        perfCpu = 0;
        perfCpuMax = 0;
        perfFrames = 0;
        perfLast = now;
        perfWorst = 0;
      }
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const snapBefore = sim.getSnapshot();
    const visualScale = (snapBefore.slowMoActive ? 0.5 : 1) * settings.gameSpeed;
    if (!paused) gameTime += dt * visualScale;
    const elapsed = gameTime;
    nav.poll(now);

    // Poll player input or autopilot bot (the queue is drained while paused so nothing fires on resume)
    const userInput = input.pollFrame();
    const activeInput =
      autopilotEnabled &&
      snapBefore.phase !== 'hub' &&
      snapBefore.phase !== 'caught' &&
      snapBefore.phase !== 'victory'
        ? bot.computeInput(snapBefore, dt)
        : userInput;

    let simDt = paused || !begun ? 0 : dt * settings.gameSpeed;
    if (hitStopTimer > 0 && !paused) {
      hitStopTimer = Math.max(0, hitStopTimer - dt);
      simDt = settings.reduceMotion ? simDt : 0;
    }

    if (simDt > 0) {
      sim.step(activeInput, simDt);
    }
    const snapshot = sim.getSnapshot();

    // Process simulation audio, UI toasts & camera shake events
    const events = sim.consumeEvents();
    if (!paused) {
      sound.handleEvents(events);
      sound.updateContinuous(snapshot, dt);
    }
    ui.pushEvents(events, dt);

    for (const ev of events) {
      if (ev.type === 'hit_obstacle') vibrate(30);
      if (ev.type === 'hit_cat' || ev.type === 'hit_obstacle' || ev.type === 'door_slam') {
        scene.addCameraShake(ev.type === 'hit_cat' ? 0.65 : 0.35);
        scene.spawnSnowBurst(snapshot.player.x - 0.6, 0.35, 0.2, 18, 5.0, 4.2);
        if (ev.type === 'hit_cat') {
          vibrate([40, 30, 90]);
          hitStopTimer = 0.045;
          scene.triggerVisualFlash(0.55, 0xff6a4a);
          scene.triggerImpact(1.0, 0xff6a4a, 0.85);
        } else if (ev.type === 'door_slam') {
          hitStopTimer = 0.04;
          scene.triggerVisualFlash(0.35, 0x9de0f0);
        }
      } else if (ev.type === 'sweater_saved') {
        hitStopTimer = 0.05;
        scene.addCameraShake(0.55);
        scene.triggerVisualFlash(0.75, 0xffd46a);
      } else if (ev.type === 'heart_refill') {
        scene.triggerVisualFlash(0.32, 0xff9a6a);
      } else if (ev.type === 'stitch_clean') {
        scene.triggerVisualFlash(0.28, 0xffe288);
        scene.triggerCleanStitchVFX(snapshot.player.x, snapshot.player.y);
      } else if (ev.type === 'wool') {
        scene.triggerVisualFlash(0.14, 0xffdf78);
        scene.spawnWoolCollectWisp(
          snapshot.player.x,
          snapshot.player.y,
          snapshot.phase === 'midnight'
        );
      } else if (ev.type === 'dodge_clean') {
        scene.kickAurora(0.75);
      } else if (ev.type === 'streak_up') {
        vibrate(10);
        scene.kickAurora(0.5 + (ev.value ?? 2) * 0.2);
        scene.triggerVisualFlash(0.1 + (ev.value ?? 2) * 0.04, 0xffe08a);
      } else if (ev.type === 'air_jump') {
        scene.spawnSnowBurst(snapshot.player.x, snapshot.player.y + 0.1, 0.1, 8, 3.0, 2.4);
      } else if (ev.type === 'cat_skid') {
        scene.addCameraShake(0.3);
        scene.spawnSnowBurst(snapshot.player.x - 3.2, 0.2, 0.0, 22, 5.0, 3.6);
      } else if (ev.type === 'sausage_block') {
        vibrate(12);
        scene.triggerVisualFlash(0.3, 0xffa56a);
      } else if (ev.type === 'plank_collapse') {
        scene.addCameraShake(0.5);
        vibrate(40);
        scene.spawnSnowBurst(snapshot.player.x - 4, 0.3, 0.0, 26, 4.5, 3.2);
      } else if (ev.type === 'sprint') {
        vibrate(14);
        scene.triggerVisualFlash(0.18, 0xffd878);
        scene.spawnSnowBurst(snapshot.player.x + 0.3, 0.25, 0.1, 14, 4.2, 2.8);
      } else if (ev.type === 'cat_strike') {
        scene.triggerImpact(0.45, 0xffa040, 0);
        scene.addCameraShake(0.28);
        scene.spawnSnowBurst(snapshot.player.x - 2.6, 0.4, 0.0, 20, 5.5, 4.0);
      } else if (ev.type === 'paw_step') {
        scene.addCameraShake(0.18 + ((ev.value ?? 1) / 10) * 0.2);
        scene.spawnSnowBurst(snapshot.player.x - 6.5, 0.2, -0.3, 14, 3.8, 3.0);
      }
    }

    // Persist run progress on Victory (Caught persists only if returning to the Hearth)
    if (snapshot.phase === 'victory') {
      persistCurrentSummary();
    }

    // Zero-gore Caught cut-to-black framing ONLY the Cat's glowing amber eye, then checkpoint options
    if (snapshot.phase === 'caught') {
      caughtOverlay.classList.remove('hidden');
      caughtTimer += dt;
      renderCaughtEyeToCanvas(caughtEyeCanvas, elapsed);
    } else {
      caughtOverlay.classList.add('hidden');
      caughtTimer = 0;
    }
    const caughtMenuReady = snapshot.phase === 'caught' && caughtTimer >= 1.1;

    // Subtle warm danger vignette pulse when Cat is closing in or on last heart
    const inDanger =
      (snapshot.phase === 'road' || snapshot.phase === 'midnight') &&
      (snapshot.cat.leash < 0.34 || snapshot.hearts <= 1);
    vignetteLayer.classList.toggle('danger', inDanger);

    // Render 2.5D Three.js scene and sync picture-book UI
    const renderDt = paused ? 0 : dt * (snapshot.slowMoActive ? 0.5 : 1);
    scene.render(snapshot, renderDt, elapsed);
    if (perfEl) {
      const c = performance.now() - frameT0;
      perfCpu += c;
      perfCpuMax = Math.max(perfCpuMax, c);
    }
    governQuality(now, dt, snapshot.phase);
    ui.render(snapshot, save, autopilotEnabled, settings.difficulty, caughtMenuReady);

    if (pauseAtSec !== null && Number.isFinite(pauseAtSec) && snapshot.phaseTimer >= pauseAtSec) {
      document.documentElement.dataset.qaPaused = 'true';
      return;
    }

    requestAnimationFrame(frameLoop);
  };

  requestAnimationFrame(frameLoop);
}

// Let the loading screen paint before the heavy synchronous setup starts.
requestAnimationFrame(() => setTimeout(bootstrap, 30));
