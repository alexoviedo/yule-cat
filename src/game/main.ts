import * as THREE from 'three/webgpu';
import { Player } from './player';
import { Cat, TELE } from './cat';
import { createStage } from './stage';
import { createControls, type ControlFrame } from './controls';
import { createUI } from './ui';
import { Fx } from './fx';
import { Audio } from './audio';
import { createBot } from './bot';
import { createSnow } from '../world/snow';
import { HIDE, NIGHT, phaseAt, type AttackKind } from './level';
const CHECKPOINTS: number[] = [0];
import { PALETTE } from '../config/palette';
import { addPaperOverlay } from '../paint/overlay';
import { enterFullscreen, fullscreenSupported, installTouchGuards, isFullscreen, maybeShowHomeScreenHint, onFirstGesture, onTap } from './mobile';

const params = new URLSearchParams(location.search);

const HINTS: Record<AttackKind, [string, string]> = {
  swipe: ['Its eye flares!', 'JUMP over the swipe'],
  bite: ['Its jaws open!', 'SLIDE under the bite'],
  pounce: ['It crouches to pounce!', 'Keep moving: get off the shadow'],
  gust: ['It breathes in!', 'HOLD SLIDE to brace against the gust'],
};

type State = 'title' | 'play' | 'paused' | 'caught' | 'won';

export async function startGame() {
  installTouchGuards();

  // --- Renderer.
  const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: params.has('webgl') });
  await renderer.init();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  document.getElementById('app')!.appendChild(renderer.domElement);
  const backend = (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL2';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.nightDeep);
  const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 800);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  // --- World.
  const stage = createStage(scene);
  const snow = createSnow();
  snow.setCount(params.has('bot') ? 1500 : matchMedia('(pointer: coarse)').matches ? 3500 : 6000);
  addPaperOverlay();
  scene.add(snow.object);
  const player = new Player();
  scene.add(player.group);
  const cat = new Cat();
  scene.add(cat.root, cat.shadow, cat.beam);
  const fx = new Fx();
  scene.add(fx.particles);

  // The thrown pompom.
  const decoyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: 0xf4f8ff }));
  decoyMesh.visible = false;
  scene.add(decoyMesh);
  const decoy = { active: false, d: 0, y: 0, vx: 0, vy: 0 };

  const audio = new Audio();
  const ui = createUI();
  const controls = createControls();
  ui.setDevice(controls.device);
  controls.showTouch(controls.device === 'touch');
  controls.onDeviceChange((d) => {
    ui.setDevice(d);
    controls.showTouch(d === 'touch');
  });
  onFirstGesture(() => audio.start());
  maybeShowHomeScreenHint();
  const vibrate = (ms: number | number[]) => {
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* unsupported */
    }
  };
  onTap(ui.muteButton, () => {
    audio.setMuted(!audio.muted);
    ui.muteButton.textContent = audio.muted ? 'Sound off' : 'Sound on';
  });

  // --- Game state.
  let state: State = 'title';
  let wool = 0;
  let woolAtCheckpoint = 0;
  let pompoms = 1;
  let courage = 0;
  let checkpointD = 0;
  let hideTriggered = false;
  let caughtT = 0;
  let time = 0;
  const seen: Record<AttackKind, number> = { swipe: 0, bite: 0, pounce: 0, gust: 0 };
  const stats = { time: 0, hits: 0, nearMisses: 0, catches: 0 };
  let woolSinceMilestone = 0;

  const resetAll = () => {
    player.resetAt(0);
    player.invulnT = 0;
    for (const w of stage.wool) {
      w.taken = false;
      w.mesh.visible = true;
    }
    wool = woolAtCheckpoint = 0;
    woolSinceMilestone = 0;
    pompoms = 1;
    courage = 0;
    checkpointD = 0;
    hideTriggered = false;
    decoy.active = false;
    decoyMesh.visible = false;
    Object.assign(stats, { time: 0, hits: 0, nearMisses: 0, catches: 0 });
    cat.mode = 'offstage';
  };

  const begin = () => {
    audio.start();
    ui.showScreen(null);
    state = 'play';
    const at = Number(params.get('at') ?? 0);
    if (at > 0 && player.d === 0) {
      // Test switch: start part-way through the night.
      player.resetAt(at);
      checkpointD = at;
      hideTriggered = at > HIDE.trigger;
    }
    cat.enterChase(player.d - 20);
    audio.roar();
    fx.shake(0.6);
    ui.say('RUN!', 1.6, controls.device === 'touch' ? 'Hold the run pad' : '← / A / stick to run');
  };

  const respawn = () => {
    player.resetAt(checkpointD);
    wool = woolAtCheckpoint;
    for (const w of stage.wool) {
      if (w.d >= checkpointD) {
        w.taken = false;
        w.mesh.visible = true;
      }
    }
    courage = 0;
    pompoms = Math.max(1, pompoms);
    decoy.active = false;
    decoyMesh.visible = false;
    if (checkpointD >= HIDE.trigger && checkpointD < HIDE.end) hideTriggered = false;
    cat.enterChase(checkpointD - 18);
    state = 'play';
    ui.say('Again!', 1.2);
  };

  const caught = () => {
    state = 'caught';
    caughtT = 0;
    stats.catches++;
    audio.roar();
  };

  const win = () => {
    state = 'won';
    audio.win();
    const total = stage.wool.length;
    ui.showEnd(
      'You made it inside!',
      `The Cat presses its eye to the window, then slinks back into the blizzard.<br><br>` +
        `Time ${stats.time.toFixed(1)} s · Wool ${wool} / ${total} · Close shaves ${stats.nearMisses} · ` +
        `Hits taken ${stats.hits} · Caught ${stats.catches}×`,
    );
  };

  onTap(ui.againButton, () => {
    resetAll();
    begin();
  });
  // Tapping the title card starts the night (and goes fullscreen on phones).
  onTap(ui.titleScreen, () => {
    if (state !== 'title') return;
    if (controls.device === 'touch' && fullscreenSupported() && !isFullscreen()) void enterFullscreen();
    begin();
  });

  // --- Autopilot for tests.
  if (params.has('bot')) controls.setOverride(createBot(() => ({ player, cat, pompoms, courage })));

  const camTarget = new THREE.Vector3(6.5, 4.3, 22);
  const camBase = camTarget.clone();
  camera.position.copy(camTarget);
  const snowCenter = new THREE.Vector3();

  // --- One frame.
  const step = (realDt: number, render = true) => {
    time += realDt;
    const frame: ControlFrame = controls.poll();
    ui.update(realDt);

    if (state === 'title') {
      if ((frame.anyPressed && controls.device !== 'touch') || params.has('bot') || params.has('autostart')) begin();
    } else if (state === 'paused') {
      if (frame.pressed.pause) {
        state = 'play';
        ui.showScreen(null);
      }
    } else if (state === 'won') {
      if (frame.pressed.jump) {
        resetAll();
        begin();
      }
    } else if (state === 'caught') {
      caughtT += realDt;
      fx.flash('#000', Math.min(1, caughtT / 1.2));
      if (caughtT > 1.6) respawn();
    } else if (state === 'play') {
      if (frame.pressed.pause) {
        state = 'paused';
        ui.showScreen('pause');
      }
      const dt = realDt * fx.timeScale(realDt);
      if (dt > 0) playStep(dt, frame);
    }

    // Camera: Sigga in the left third, the Cat filling the right.
    const tele = cat.mode === 'tele';
    const dist = player.hidden || cat.mode === 'search' ? 26 : tele ? 22.5 : 24;
    // Keep Sigga in the left third on any screen shape, including a phone held upright.
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist * camera.aspect;
    camTarget.set(-player.d + Math.min(6.5, halfWidth * 0.55), 4.3 + player.y * 0.35, dist);
    if (state === 'caught') {
      camTarget.set(-cat.d + 2, 5.5, 8);
    }
    camBase.lerp(camTarget, 1 - Math.exp(-realDt * (state === 'caught' ? 2.5 : 5)));
    const shake = fx.shakeOffset(time);
    camera.position.copy(camBase).add(shake);
    camera.lookAt(camBase.x + shake.x, camBase.y - 1.1 + shake.y, 0);

    fx.update(realDt);
    stage.update(camera.position.x, time);
    snowCenter.set(camera.position.x, 8, -6);
    snow.update(snowCenter);
    ui.hud({ health: player.health, wool, courage, socks: player.socks, pompom: player.pompom, pompomReady: true, boons: [] });

    if (render) renderer.render(scene, camera);
  };

  const playStep = (dt: number, frame: ControlFrame) => {
    stats.time += dt;

    // Pompom decoy.
    if (frame.pressed.decoy && pompoms > 0 && !decoy.active && !player.hidden) {
      Object.assign(decoy, { active: true, d: player.d - 0.5, y: 1.2, vx: -7, vy: 6 });
      pompoms--;
      audio.pompom();
      ui.say('Pompom!', 0.8);
    }
    if (decoy.active) {
      decoy.vy -= 30 * dt;
      decoy.d += decoy.vx * dt;
      decoy.y = Math.max(0.22, decoy.y + decoy.vy * dt);
      if (decoy.y <= 0.22) {
        decoy.vx *= 0.9;
        decoy.vy = Math.abs(decoy.vy) > 3 ? -decoy.vy * 0.4 : 0;
      }
      decoyMesh.visible = true;
      decoyMesh.position.set(-decoy.d, decoy.y, 0.6);
    }

    // Courage burst.
    if (frame.pressed.burst && courage >= 100 && !player.hidden) {
      player.startBurst();
      courage = 0;
      audio.burst();
      fx.slowMo(0.25, 0.5);
      ui.say('BURST!', 0.9);
    }

    const pev = player.update(dt, frame, cat.gustActive);
    for (const e of pev) {
      const x = -player.d;
      if (e === 'jump') {
        audio.jump();
        fx.burst(x, 0.1, 6, 0xdce8f7, 3, 1);
      } else if (e === 'land') {
        audio.land();
        fx.burst(x, 0.1, 10, 0xdce8f7, 4, 1.5);
        fx.shake(0.08);
      } else if (e === 'slide') {
        audio.slide();
        fx.burst(x, 0.1, 14, 0xdce8f7, 6, 2);
      } else if (e === 'bonk') {
        audio.bonk();
        fx.shake(0.3);
        ui.say('Oof!', 0.5);
      } else if (e === 'step') {
        audio.step();
        if (Math.random() < 0.5) fx.burst(x + 0.2, 0.05, 2, 0xb9cdea, 1.5, 0.6, 0.08, 0.4);
      } else if (e === 'hide') {
        fx.burst(x, 1, 12, 0xb9a98c, 4, 3);
        ui.say('Hidden', 1, 'Hold SLIDE to hold your breath when the light comes near');
      } else if (e === 'gasp') {
        audio.gasp();
        ui.say('*gasp*', 0.8);
      }
    }
    if (player.sliding && Math.random() < 0.6) fx.burst(-player.d + 0.6, 0.05, 1, 0xdce8f7, 3, 1, 0.1, 0.4);

    // The hide-and-seek beat: a whiteout, and the Cat loses sight of you.
    if (!hideTriggered && player.d >= HIDE.trigger) {
      hideTriggered = true;
      cat.enterSearch(player.d);
      fx.flash('#dce8f7', 0.85);
      audio.setWind(1);
      setTimeout(() => audio.setWind(0.15), 1500);
      decoy.active = false;
      decoyMesh.visible = false;
      ui.say('Whiteout! It lost sight of you', 2.6, 'HIDE: press SLIDE at a hay pile');
    }

    const cev = cat.update(dt, player, phaseAt(player.d), decoy.active ? decoy.d : null);
    for (const e of cev) {
      switch (e.type) {
        case 'tele':
          audio.warn(TELE[e.kind]);
          if (seen[e.kind] < 2) ui.say(HINTS[e.kind][0], TELE[e.kind] + 0.5, HINTS[e.kind][1]);
          seen[e.kind]++;
          break;
        case 'strike':
          audio.strike();
          if (e.kind === 'swipe') fx.shake(0.25);
          break;
        case 'hit':
          player.hit(e.knock);
          stats.hits++;
          audio.hit();
          fx.hitStop(0.12);
          fx.shake(0.7);
          fx.flash('#ff3b2f', 0.3);
          fx.burst(-player.d, 1, 16, PALETTE.capRed, 6, 3);
          vibrate(player.health <= 0 ? [60, 40, 160] : 70);
          if (player.health <= 0) caught();
          break;
        case 'nearMiss':
          courage = Math.min(100, courage + 35);
          stats.nearMisses++;
          audio.nearMiss();
          fx.hitStop(0.05);
          fx.slowMo(0.3, 0.45);
          ui.say(courage >= 100 ? 'Close shave! BURST ready' : 'Close shave!', 0.9);
          break;
        case 'land':
          audio.land();
          fx.shake(0.55);
          fx.burst(-cat.d, 0.2, 24, 0xdce8f7, 9, 4, 0.18);
          break;
        case 'decoy':
          ui.say('It can’t resist the pompom!', 1.6);
          break;
        case 'decoyDone':
          decoy.active = false;
          decoyMesh.visible = false;
          break;
        case 'spotted':
          player.hidden = false;
          audio.roar();
          fx.shake(0.6);
          ui.say('SPOTTED! RUN!', 1.5);
          break;
        case 'lost':
          courage = Math.min(100, courage + 50);
          ui.say('It lost you…', 2.2, 'Stay still');
          break;
        case 'resume':
          audio.roar();
          ui.say('It caught your scent. RUN!', 1.8);
          break;
      }
    }

    // Gust visuals: snow streams into the Cat's mouth, then blasts out.
    if (cat.inhaling) {
      for (let i = 0; i < 2; i++) {
        const sx = -player.d - 8 + Math.random() * 10;
        fx.stream(sx, 0.5 + Math.random() * 5, -cat.d + 1, 4, 0xdce8f7);
      }
    }
    if (cat.gustActive) {
      for (let i = 0; i < 3; i++) {
        const y = 0.5 + Math.random() * 5;
        fx.stream(-cat.d - 1, y, -cat.d - 22, y + (Math.random() - 0.5) * 2, 0xdce8f7);
      }
    }

    // Wool.
    for (const w of stage.wool) {
      if (w.taken || Math.abs(w.d - player.d) > 0.9 || player.hidden) continue;
      if (player.y < w.y + 0.6 && player.y + player.height > w.y - 0.45) {
        w.taken = true;
        w.mesh.visible = false;
        wool++;
        woolSinceMilestone++;
        audio.wool();
        fx.burst(-w.d, w.y, 8, 0xf2efe6, 3, 2, 0.08);
        if (woolSinceMilestone >= 6) {
          woolSinceMilestone = 0;
          if (pompoms < 3) {
            pompoms++;
            ui.say('+1 pompom', 0.9);
          }
        }
      }
    }

    // Checkpoints and the finish.
    for (const c of CHECKPOINTS) {
      if (c > checkpointD && player.d >= c) {
        checkpointD = c;
        woolAtCheckpoint = wool;
      }
    }
    if (player.d >= NIGHT.length) win();

    // Audio mix.
    const gap = player.d - cat.d;
    const near = cat.mode === 'search' || cat.mode === 'leave' || cat.mode === 'decoy' ? 0.15 : THREE.MathUtils.clamp(1 - (gap - 2) / 18, 0, 1);
    audio.setProximity(near);
    if (cat.inhaling || cat.gustActive) audio.setWind(1);
    else if (!hideTriggered || player.d > HIDE.trigger + 3) audio.setWind(0.12);
    ui.breath(player.hidden, player.breath);
  };

  // --- Run.
  const api = {
    step,
    backend,
    get state() {
      return state;
    },
    get input() {
      return controls.last;
    },
    get progress() {
      return { attack: cat.attack?.kind ?? null, modeT: +cat.modeT.toFixed(2), d: +player.d.toFixed(1), gap: +(player.d - cat.d).toFixed(1), health: player.health, wool, hits: stats.hits, near: stats.nearMisses, catches: stats.catches, time: +stats.time.toFixed(1), cat: cat.mode };
    },
  };
  (window as unknown as { __yule: unknown }).__yule = api;

  document.getElementById('loading')?.remove();

  if (!params.has('manual')) {
    const timer = new THREE.Timer();
    // Adaptive resolution: if frames keep running long, lower the pixel ratio (never raise it again).
    let ratio = Math.min(devicePixelRatio, 2);
    let slowT = 0;
    let avg = 1 / 60;
    renderer.setAnimationLoop((t) => {
      timer.update(t);
      const raw = timer.getDelta();
      avg += (raw - avg) * 0.05;
      slowT = avg > 1 / 50 && state === 'play' ? slowT + raw : 0;
      if (slowT > 2 && ratio > 1) {
        ratio = Math.max(1, ratio - 0.25);
        renderer.setPixelRatio(ratio);
        slowT = 0;
      }
      step(Math.min(raw, 1 / 20));
    });
  }
}
