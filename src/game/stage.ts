import * as THREE from 'three/webgpu';
import { PALETTE } from '../config/palette';
import { makeHalo } from '../render/halo';
import { paintedPlane } from '../paint/brush';
import { tex } from '../paint/cache';
import {
  paintDrift, paintFarm, paintFence, paintGround, paintHills, paintHome, paintIce, paintMist, paintMountains, paintPawPrint, paintRack, paintSky, paintTurfFront, paintWoolBall,
} from '../paint/scenery';
import { paintChild, paintYuleLad } from '../paint/creatures';
import { OBSTACLES, PLATFORMS, ICE, WOOL, STOPS } from './level';

/**
 * The painted stage: every surface is a procedurally painted canvas on a flat
 * plane, staged at depth so the perspective camera gives real parallax.
 * The backdrop is built once; the level (obstacles, wool, farms) is rebuilt
 * for every night from the cached textures.
 */

export interface WoolItem {
  d: number;
  y: number;
  mesh: THREE.Object3D;
  taken: boolean;
}

/** One farm stop's props. */
export interface FarmProps {
  d: number;
  houseDark: THREE.Object3D;
  houseLit: THREE.Object3D;
  childCold: THREE.Object3D;
  childWarm: THREE.Object3D;
  childGlow: ReturnType<typeof makeHalo>;
  lad: THREE.Object3D;
  prints: THREE.Object3D[];
}

const SPAN = 2600;
const MID = -1100;

function tiled(key: string, make: () => import('../paint/brush').Painter, repeats: number) {
  const t = tex(key, make, true).clone();
  t.repeat.set(repeats, 1);
  t.needsUpdate = true;
  return t;
}

export function createStage(scene: THREE.Scene) {
  // --- Sky: follows the camera (infinitely far).
  const far = new THREE.Group();
  const sky = paintedPlane(tex('sky', paintSky), 420, 90, 0.5, 0.5, { opaque: true });
  sky.position.set(0, 18, -150);
  far.add(sky);
  scene.add(far);

  // --- Mountains, hills, distant farms: world-fixed at depth (natural parallax).
  const mountains = paintedPlane(tiled('mountains', paintMountains, SPAN / 380), SPAN, 46, 0.5, 0);
  mountains.position.set(MID, -12, -110);
  const hills = paintedPlane(tiled('hills', paintHills, SPAN / 170), SPAN, 26, 0.5, 0);
  hills.position.set(MID, -4, -46);
  scene.add(mountains, hills);
  const farmTex = [tex('farm0', () => paintFarm(201, false)), tex('farm1', () => paintFarm(202, true)), tex('farm2', () => paintFarm(203, false))];
  for (let d = 60, k = 0; d < 2000; d += 95, k++) {
    const farm = paintedPlane(farmTex[k % 3], 14, 8.4, 0.5, 0.06);
    farm.position.set(-d, 0, -24);
    scene.add(farm);
  }

  // --- Ground: a painted snowfield, mist where it meets the hills, a drift in front.
  const ground = paintedPlane(tiled('ground', paintGround, SPAN / 44), SPAN, 60, 0.5, 0.5, { opaque: true });
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(MID, 0, -20);
  const mist = paintedPlane(tiled('mist', paintMist, SPAN / 90), SPAN, 7, 0.5, 0);
  mist.position.set(MID, -1, -38);
  const drift = paintedPlane(tiled('drift', paintDrift, SPAN / 26), SPAN, 3.6, 0.5, 0);
  drift.position.set(MID, -3.0, 7);
  scene.add(ground, mist, drift);

  // --- The level, rebuilt each night.
  const level = new THREE.Group();
  scene.add(level);
  let wool: WoolItem[] = [];
  let farms: FarmProps[] = [];

  const rebuild = () => {
    level.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    level.clear();

    OBSTACLES.forEach((o, i) => {
      const m =
        o.kind === 'fence'
          ? paintedPlane(tex(`fence${i % 3}`, () => paintFence(301 + (i % 3))), 2.6, 1.6, 0.5, 0)
          : paintedPlane(tex(`rack${i % 2}`, () => paintRack(311 + (i % 2))), 3.8, 3.6, 0.5, 0);
      m.position.set(-o.d, 0, o.kind === 'fence' ? 0.1 : 0);
      level.add(m);
    });

    // Turf roofs seen from the front, with snow on top.
    for (const p of PLATFORMS) {
      const w = p.d1 - p.d0;
      const m = paintedPlane(tex(`turf${w}x${p.top}`, () => paintTurfFront(401, w, p.top)), w, p.top + 0.5, 0.5, 0);
      m.position.set(-(p.d0 + w / 2), -0.25, -0.2);
      level.add(m);
    }

    for (const s of ICE) {
      const w = s.d1 - s.d0;
      const t = tex('ice', paintIce, true).clone();
      t.repeat.set(w / 12, 1);
      t.needsUpdate = true;
      const ice = paintedPlane(t, w, 8, 0.5, 0.5);
      ice.rotation.x = -Math.PI / 2;
      ice.position.set(-(s.d0 + w / 2), 0.03, 3);
      level.add(ice);
    }

    wool = WOOL.map((w, i) => {
      const m = paintedPlane(tex(`wool${i % 2}`, () => paintWoolBall(701 + (i % 2))), 0.7, 0.7, 0.5, 0.5);
      m.position.set(-w.d, w.y, 0.6);
      level.add(m);
      return { d: w.d, y: w.y, mesh: m, taken: false };
    });

    // Farms: the door is at d = farmD; the house sits just past it.
    farms = STOPS.map((s, k) => {
      const house = (lit: boolean) => {
        const g = new THREE.Group();
        g.add(paintedPlane(tex(`home-${lit}`, () => paintHome(601, lit)), 10, 7.5, 0.5, 0));
        if (lit) {
          const h = makeHalo(PALETTE.windowWarm, 5, 0.9);
          h.sprite.position.set(-1.7, 2.2, 0.3);
          g.add(h.sprite);
        }
        g.position.set(-(s.farmD + 1.45), 0, -0.8);
        g.visible = !lit;
        level.add(g);
        return g;
      };
      const child = (warm: boolean) => {
        const m = paintedPlane(tex(`child${k}-${warm}`, () => paintChild(901 + k, warm, [PALETTE.capRed, PALETTE.fairyGreen, PALETTE.horizonGold][k])), 1.0, 1.4, 0.5, 0);
        m.position.set(-s.farmD, 0, -0.45);
        m.visible = !warm;
        level.add(m);
        return m;
      };
      const childGlow = makeHalo(PALETTE.frost, 2.2, 0.25);
      childGlow.sprite.position.set(-s.farmD, 0.8, -0.4);
      level.add(childGlow.sprite);
      const lad = paintedPlane(tex('lad', () => paintYuleLad(951)), 1.5, 2.0, 0.5, 0);
      lad.position.set(-(s.farmD - 3.6), 0, -0.3);
      lad.visible = false;
      level.add(lad);
      const prints: THREE.Object3D[] = [];
      for (let i = 0; i < 12; i++) {
        const m = paintedPlane(tex(`print${i % 2}`, () => paintPawPrint(971 + (i % 2))), 0.9, 0.9, 0.5, 0.5);
        m.rotation.x = -Math.PI / 2;
        m.position.set(-(s.farmD - 11 + i * 0.85), 0.04, 1.4 + (i % 2) * 0.7);
        m.visible = false;
        level.add(m);
        prints.push(m);
      }
      return { d: s.farmD, houseDark: house(false), houseLit: house(true), childCold: child(false), childWarm: child(true), childGlow, lad, prints };
    });
  };
  rebuild();

  return {
    get wool() {
      return wool;
    },
    get farms() {
      return farms;
    },
    rebuild,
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

export type Stage = ReturnType<typeof createStage>;
