import * as THREE from 'three/webgpu';
import { PALETTE } from '../config/palette';
import { makeHalo } from '../render/halo';
import { paintedPlane, type Painter } from '../paint/brush';
import {
  paintDrift, paintFarm, paintMist, paintFence, paintGround, paintHay, paintHills, paintHome, paintIce, paintMountains, paintRack, paintSky, paintTurfFront, paintWoolBall,
} from '../paint/scenery';
import { OBSTACLES, PLATFORMS, ICE, HIDE, WOOL, FINISH } from './level';

/**
 * The painted stage: every surface is a procedurally painted canvas on a flat
 * plane, staged at depth so the perspective camera gives real parallax.
 */

export interface WoolItem {
  d: number;
  y: number;
  mesh: THREE.Object3D;
  taken: boolean;
}

function tiled(p: Painter, repeats: number) {
  const t = p.texture(true);
  t.repeat.set(repeats, 1);
  return t;
}

export function createStage(scene: THREE.Scene) {
  const span = FINISH + 700;
  const midX = -FINISH / 2;

  // --- Sky: follows the camera (infinitely far).
  const far = new THREE.Group();
  const sky = paintedPlane(paintSky().texture(), 420, 90, 0.5, 0.5, { opaque: true });
  sky.position.set(0, 18, -150);
  far.add(sky);
  scene.add(far);

  // --- Mountains, hills, farms: world-fixed at depth (natural parallax).
  const mountains = paintedPlane(tiled(paintMountains(), span / 380), span, 46, 0.5, 0);
  mountains.position.set(midX, -12, -110);
  scene.add(mountains);

  const hills = paintedPlane(tiled(paintHills(), span / 170), span, 26, 0.5, 0);
  hills.position.set(midX, -4, -46);
  scene.add(hills);

  const farmTex = [paintFarm(201, false).texture(), paintFarm(202, true).texture(), paintFarm(203, false).texture()];
  for (let d = 60, k = 0; d < FINISH - 30; d += 95, k++) {
    const farm = paintedPlane(farmTex[k % 3], 14, 8.4, 0.5, 0.06);
    farm.position.set(-d, 0, -24);
    scene.add(farm);
  }

  // --- Ground: a painted snowfield, and a drift across the foreground.
  const groundTex = tiled(paintGround(), span / 44);
  const ground = paintedPlane(groundTex, span, 60, 0.5, 0.5, { opaque: true });
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(midX, 0, -20);
  scene.add(ground);

  const mist = paintedPlane(tiled(paintMist(), span / 90), span, 7, 0.5, 0);
  mist.position.set(midX, -1, -38);
  scene.add(mist);

  const drift = paintedPlane(tiled(paintDrift(), span / 26), span, 2.2, 0.5, 0);
  drift.position.set(midX, -1.5, 7);
  scene.add(drift);

  // --- Obstacles.
  const fenceTex = [paintFence(301).texture(), paintFence(302).texture(), paintFence(303).texture()];
  const rackTex = [paintRack(311).texture(), paintRack(312).texture()];
  OBSTACLES.forEach((o, i) => {
    const m = o.kind === 'fence' ? paintedPlane(fenceTex[i % 3], 2.6, 1.6, 0.5, 0) : paintedPlane(rackTex[i % 2], 3.8, 3.6, 0.5, 0);
    m.position.set(-o.d, 0, o.kind === 'fence' ? 0.1 : 0);
    scene.add(m);
  });

  // --- Platforms: turf roofs seen from the front, with snow on top.
  PLATFORMS.forEach((p, i) => {
    const w = p.d1 - p.d0;
    const m = paintedPlane(paintTurfFront(401 + i, w, p.top).texture(), w, p.top + 0.5, 0.5, 0);
    m.position.set(-(p.d0 + w / 2), -0.25, -0.2);
    scene.add(m);
  });

  // --- Ice strips.
  const iceTex = paintIce().texture(true);
  for (const s of ICE) {
    const w = s.d1 - s.d0;
    const t = iceTex.clone();
    t.repeat.set(w / 12, 1);
    t.needsUpdate = true;
    const ice = paintedPlane(t, w, 8, 0.5, 0.5);
    ice.rotation.x = -Math.PI / 2;
    ice.position.set(-(s.d0 + w / 2), 0.03, 3);
    scene.add(ice);
  }

  // --- Hay piles for the hide-and-seek beat (in front of Sigga, so she disappears in them).
  const hayTex = paintHay(501).texture();
  const hays: THREE.Object3D[] = [];
  for (const d of HIDE.hay) {
    const g = paintedPlane(hayTex, 4, 2.4, 0.5, 0);
    g.position.set(-d, 0, 0.8);
    scene.add(g);
    hays.push(g);
  }

  // --- Finish: the farmhouse door, with the one lit window of the night.
  const home = new THREE.Group();
  home.add(paintedPlane(paintHome(601).texture(), 10, 7.5, 0.5, 0));
  const winHalo = makeHalo(PALETTE.windowWarm, 5, 0.9);
  winHalo.sprite.position.set(-1.7, 2.2, 0.3);
  home.add(winHalo.sprite);
  home.position.set(-FINISH - 1.2, 0, -0.8);
  scene.add(home);

  // --- Wool.
  const woolTex = [paintWoolBall(701).texture(), paintWoolBall(702).texture()];
  const wool: WoolItem[] = WOOL.map((w, i) => {
    const m = paintedPlane(woolTex[i % 2], 0.7, 0.7, 0.5, 0.5);
    m.position.set(-w.d, w.y, 0.6);
    scene.add(m);
    return { d: w.d, y: w.y, mesh: m, taken: false };
  });

  return {
    wool,
    hays,
    update(cameraX: number, time: number) {
      far.position.x = cameraX;
      for (const w of wool) {
        if (!w.taken) {
          w.mesh.position.y = w.y + Math.sin(time * 3 + w.d) * 0.08;
          w.mesh.rotation.z = Math.sin(time * 2 + w.d) * 0.3;
        }
      }
    },
  };
}
