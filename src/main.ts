import './styles.css';
import { LastStitchSimulation } from './game/simulation';
import { AutopilotBot } from './game/autopilot';
import { InputManager } from './input';
import { SceneManager } from './render/SceneManager';
import { SoundEngine } from './audio/soundEngine';
import { installAudioSettings } from './ui/audioSettings';
import { enterFullscreen, fullscreenSupported, installPhoneHints, installTouchGuards, vibrate } from './mobile';
import { UIManager } from './ui/UIManager';
import { renderCaughtEyeToCanvas } from './art/catTextures';
import {
  loadSaveData,
  persistSaveData,
  purchaseUpgrade,
  toggleSelectedGarment
} from './storage';
import type { GarmentId, LoomUpgradeId, SaveData } from './types';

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
  input.attachCanvasTouch(canvasMount);

  installTouchGuards();
  installPhoneHints();
  const sound = new SoundEngine();
  sound.setMuted(save.muted);

  installAudioSettings(sound);
  // A soft click on every UI button (the held touch pad has its own sounds).
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest('button') && !t.closest('[data-hold], #audio-modal input')) sound.ui();
  });

  const scene = new SceneManager(canvasMount);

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
    sim.startRun(save, { startStop, startPhase });
  };

  // Optional dev/QA shortcut (?demo=stalk|hunt|farm|lad|midnight, ?pauseAt=<sec>) — normal visits open the Hub as usual
  const params = new URLSearchParams(window.location.search);
  const demoMode = params.get('demo');
  const pauseAtSec = params.has('pauseAt') ? Number(params.get('pauseAt')) : null;
  if (demoMode === 'midnight') {
    autopilotEnabled = true;
    startRun(4);
  } else if (demoMode === 'hunt') {
    autopilotEnabled = true;
    startRun(2);
  } else if (demoMode === 'stalk') {
    autopilotEnabled = true;
    startRun(1);
  } else if (demoMode === 'farm') {
    autopilotEnabled = false;
    startRun(1, 'farm');
  } else if (demoMode === 'lad') {
    autopilotEnabled = false;
    startRun(1, 'yule_lad');
  }

  const returnToHub = () => {
    caughtOverlay.classList.add('hidden');
    caughtTimer = 0;
    sim.returnToHub();
  };

  const ui = new UIManager(uiRoot, {
    onStartRun: () => {
      if (window.matchMedia('(pointer: coarse)').matches && fullscreenSupported()) void enterFullscreen();
      startRun(1);
    },
    onReturnHub: returnToHub,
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
    onTouchQuickKnit: (held: boolean) => input.setTouchQuickKnitHeld(held),
    onFarmKnitTap: () => input.triggerKnitTap(),
    onFarmDoorSlam: () => input.triggerFarmDoor(),
    onFarmGiveGarment: (idx: number) => input.triggerGiveGarment(idx),
    onFarmFlee: () => input.triggerFleeFarm(),
    onChooseBoon: (idx: number) => input.triggerChooseBoon(idx)
  });

  // Allow Space / Enter from Hub/Victory to advance immediately
  window.addEventListener('keydown', (e) => {
    if (sim.phase === 'hub' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      startRun(1);
    } else if (sim.phase === 'victory' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      returnToHub();
    }
  });

  let lastTime = performance.now();
  let hitStopTimer = 0;

  const frameLoop = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const elapsed = now / 1000;

    // Poll player input or autopilot bot
    const userInput = input.pollFrame();
    const snapBefore = sim.getSnapshot();
    const activeInput =
      autopilotEnabled &&
      snapBefore.phase !== 'hub' &&
      snapBefore.phase !== 'caught' &&
      snapBefore.phase !== 'victory'
        ? bot.computeInput(snapBefore, dt)
        : userInput;

    let simDt = dt;
    if (hitStopTimer > 0) {
      hitStopTimer = Math.max(0, hitStopTimer - dt);
      simDt = 0;
    }

    if (simDt > 0) {
      sim.step(activeInput, simDt);
    }
    const snapshot = sim.getSnapshot();

    // Process simulation audio, UI toasts & camera shake events
    const events = sim.consumeEvents();
    sound.handleEvents(events);
    sound.updateContinuous(snapshot, dt);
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
        } else if (ev.type === 'door_slam') {
          hitStopTimer = 0.04;
          scene.triggerVisualFlash(0.35, 0x9de0f0);
        }
      } else if (ev.type === 'sweater_saved') {
        hitStopTimer = 0.05;
        scene.addCameraShake(0.55);
        scene.triggerVisualFlash(0.75, 0xffd46a);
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
      } else if (ev.type === 'cat_strike') {
        scene.addCameraShake(0.28);
        scene.spawnSnowBurst(snapshot.player.x - 2.6, 0.4, 0.0, 20, 5.5, 4.0);
      } else if (ev.type === 'paw_step') {
        scene.addCameraShake(0.18 + ((ev.value ?? 1) / 10) * 0.2);
        scene.spawnSnowBurst(snapshot.player.x - 6.5, 0.2, -0.3, 14, 3.8, 3.0);
      }
    }

    // Persist run progress once upon Victory or Caught
    if ((snapshot.phase === 'victory' || snapshot.phase === 'caught') && snapshot.summary && !summaryPersisted) {
      summaryPersisted = true;
      save.woolBank += snapshot.summary.woolEarned;
      save.totalChildrenSaved += snapshot.summary.childrenSaved;
      save.bestChildrenInRun = Math.max(save.bestChildrenInRun, snapshot.summary.childrenSaved);
      if (snapshot.summary.won) {
        save.nightsSurvived += 1;
      }
      persistSaveData(save);
    }

    // Zero-gore Caught cut-to-black framing ONLY the Cat's glowing amber eye, then reset to Hub
    if (snapshot.phase === 'caught') {
      caughtOverlay.classList.remove('hidden');
      caughtTimer += dt;
      renderCaughtEyeToCanvas(caughtEyeCanvas, elapsed);
      if (caughtTimer >= 2.2) {
        returnToHub();
      }
    } else {
      caughtOverlay.classList.add('hidden');
    }

    // Subtle warm danger vignette pulse when Cat is closing in
    const inDanger =
      (snapshot.phase === 'road' || snapshot.phase === 'midnight') &&
      snapshot.cat.leash < 0.34;
    vignetteLayer.classList.toggle('danger', inDanger);

    // Render 2.5D Three.js scene and sync picture-book UI
    scene.render(snapshot, dt, elapsed);
    ui.render(snapshot, save, autopilotEnabled);

    if (pauseAtSec !== null && Number.isFinite(pauseAtSec) && snapshot.phaseTimer >= pauseAtSec) {
      document.documentElement.dataset.qaPaused = 'true';
      return;
    }

    requestAnimationFrame(frameLoop);
  };

  requestAnimationFrame(frameLoop);
}

bootstrap();
