import * as THREE from 'three/webgpu';
import { TIERS, pickStartTier, tierBelow, type TierName } from './config/quality';
import { PALETTE } from './config/palette';
import { createSky } from './world/sky';
import { createTerrain, createMountains, heightAt } from './world/terrain';
import { createFarm } from './world/farm';
import { createSnow } from './world/snow';
import { createSigga } from './actors/sigga';
import { createCat } from './actors/cat';
import { createPost } from './render/post';
import { createInput } from './input/input';
import { createHud, showError } from './ui/hud';

const params = new URLSearchParams(location.search);

async function start() {
  // --- Renderer: WebGPU first, WebGL2 fallback (automatic, or forced with ?webgl).
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL: params.has('webgl') });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  await renderer.init();

  const isWebGPU = (renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  const backendName = isWebGPU ? 'WebGPU' : 'WebGL2';

  document.getElementById('app')!.appendChild(renderer.domElement);

  // --- Scene.
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.nightDeep);

  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 4000);

  const sky = createSky();
  scene.add(sky.mesh);
  scene.add(createTerrain());
  scene.add(createMountains());
  scene.add(createFarm());

  const snow = createSnow();
  scene.add(snow.object);

  const sigga = createSigga();
  sigga.root.position.set(2, heightAt(2, 34), 34);
  scene.add(sigga.root);

  const cat = createCat();
  scene.add(cat.root);

  const post = createPost(renderer, scene, camera);

  // --- Quality tiers. Auto step-down only, never up (see CLAUDE.md).
  const tierLocked = params.has('tier');
  let tierName: TierName = pickStartTier(isWebGPU);
  const applyTier = (name: TierName) => {
    tierName = name;
    const tier = TIERS[name];
    renderer.setPixelRatio(Math.min(devicePixelRatio, tier.pixelRatioCap));
    renderer.setSize(innerWidth, innerHeight);
    post.setTier(tier);
    cat.setFurShells(tier.furShells);
    snow.setCount(tier.snowCount);
  };
  applyTier(tierName);

  const perf = { window: 0, frames: 0, slowWindows: 0, warmup: 4 };
  const checkPerformance = (dt: number) => {
    if (tierLocked) return;
    if (perf.warmup > 0) {
      perf.warmup -= dt;
      return;
    }
    perf.window += dt;
    perf.frames++;
    if (perf.window < 2) return;
    const avg = perf.window / perf.frames;
    perf.slowWindows = avg > 1 / 26 ? perf.slowWindows + 1 : 0;
    perf.window = 0;
    perf.frames = 0;
    if (perf.slowWindows >= 2) {
      const lower = tierBelow(tierName);
      if (lower) {
        applyTier(lower);
        perf.warmup = 2;
      }
      perf.slowWindows = 0;
    }
  };

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  // --- Input and HUD.
  const input = createInput(document.getElementById('stick')!);
  const hud = createHud();
  hud.setInputKind(input.kind);
  input.onKindChange((kind) => hud.setInputKind(kind));

  // --- Camera rig: low and behind Sigga, tilted up so the ridge and the Cat stay in frame.
  let cameraYaw = 0;
  const camTarget = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const forward = new THREE.Vector3();

  const placeCamera = (dt: number, snap: boolean) => {
    forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    camTarget.copy(sigga.root.position);
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const desired = camPos
      .copy(camTarget)
      .addScaledVector(forward, -9.5)
      .addScaledVector(right, 2.4)
      .add(new THREE.Vector3(0, 2.2, 0));
    desired.y = Math.max(desired.y, heightAt(desired.x, desired.z) + 1.2);
    if (snap) camera.position.copy(desired);
    else camera.position.lerp(desired, 1 - Math.exp(-dt * 6));
    lookAt.copy(camTarget).addScaledVector(forward, 10).addScaledVector(right, 2.4).add(new THREE.Vector3(0, 3.6, 0));
    camera.lookAt(lookAt);
  };
  placeCamera(0, true);

  // --- Loop.
  let movedOnce = false;
  const step = (dt: number) => {
    const { move, look } = input.poll(dt);
    cameraYaw += look;
    if (!movedOnce && move.lengthSq() > 0.01) {
      movedOnce = true;
      hud.hideTitle();
    }

    sigga.update(dt, move, cameraYaw);
    cat.update(dt, sigga.root.position);
    placeCamera(dt, false);
    sky.update(camera);
    snow.update(sigga.root.position);

    post.render();
    hud.update(dt, { backend: backendName, tier: tierName });
    checkPerformance(dt);
  };

  // `?manual` stops the loop so automated tests can render exact frames.
  if (params.has('manual')) {
    (window as unknown as { __yule: unknown }).__yule = {
      step,
      backend: backendName,
      setTier: (name: TierName) => applyTier(name),
      get tier() {
        return tierName;
      },
    };
  } else {
    const clock = new THREE.Timer();
    renderer.setAnimationLoop((timestamp) => {
      clock.update(timestamp);
      step(Math.min(clock.getDelta(), 0.1));
    });
  }
}

start().catch((err: unknown) => {
  console.error(err);
  showError(
    'This browser could not start the game’s graphics (WebGPU or WebGL2). ' +
      'Try the latest Chrome, Edge, Safari or Firefox.',
  );
});
