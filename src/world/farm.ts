import * as THREE from 'three/webgpu';
import { Fn, color, float, uv, length, smoothstep, pow } from 'three/tsl';
import { paintedMaterial, glowMaterial } from '../render/materials';
import { makeHalo } from '../render/halo';
import { PALETTE } from '../config/palette';
import { FARM_CENTER, heightAt } from './terrain';

const turfMat = paintedMaterial({ lit: PALETTE.turf, shadow: PALETTE.turfShadow, rimStrength: 0.12, strokeScale: 1.1 });
const roofMat = paintedMaterial({ lit: PALETTE.snowLit, shadow: PALETTE.snowShadow, rim: PALETTE.frost, rimStrength: 0.3, strokeScale: 0.8 });
const woodMat = paintedMaterial({ lit: PALETTE.wood, shadow: PALETTE.woodShadow, rimStrength: 0.1, strokeScale: 2.5 });
const trimMat = paintedMaterial({ lit: PALETTE.frost, shadow: PALETTE.cobalt, rimStrength: 0.1 });
const doorMat = paintedMaterial({ lit: 0x1a1420, shadow: 0x08060e, rimStrength: 0 });
const darkWindowMat = paintedMaterial({ lit: 0x10203a, shadow: 0x060c1a, rimStrength: 0 });
const litWindowMat = glowMaterial(PALETTE.windowWarm, 4);

/** Warm light pooled on the snow in front of a lit window. */
function lightPool(radius: number) {
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  material.colorNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2);
    const falloff = pow(smoothstep(float(1), float(0), d), 2.5);
    return color(new THREE.Color(PALETTE.windowWarm)).mul(falloff).mul(0.6);
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 5;
  return mesh;
}

interface HouseOptions {
  width: number;
  depth: number;
  wallHeight: number;
  roofHeight: number;
  litWindow: boolean;
}

/** One gabled turf house: turf walls, snow-covered roof, a wooden gable front facing +z. */
function turfHouse(o: HouseOptions): THREE.Group {
  const g = new THREE.Group();
  const { width: w, depth: d, wallHeight: wh, roofHeight: rh } = o;

  // Thick turf walls.
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, wh, d), turfMat);
  walls.position.y = wh / 2;
  g.add(walls);

  // Snow-covered roof: a triangular prism running front to back.
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-w / 2 - 0.4, 0);
  roofShape.lineTo(w / 2 + 0.4, 0);
  roofShape.lineTo(0, rh);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: d + 0.6, bevelEnabled: false });
  roofGeo.translate(0, 0, -(d + 0.6) / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = wh;
  g.add(roof);

  // Wooden gable front, inset from the turf walls.
  const gw = w * 0.72;
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-gw / 2, 0);
  gableShape.lineTo(gw / 2, 0);
  gableShape.lineTo(gw / 2, wh);
  gableShape.lineTo(0, wh + rh * 0.82);
  gableShape.lineTo(-gw / 2, wh);
  gableShape.closePath();
  const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(gableShape, { depth: 0.2, bevelEnabled: false }), woodMat);
  gable.position.z = d / 2;
  g.add(gable);

  // White trim along the gable's roofline.
  const trimLen = Math.hypot(gw / 2, rh * 0.82);
  const trimAngle = Math.atan2(rh * 0.82, gw / 2);
  for (const side of [-1, 1]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(trimLen + 0.2, 0.14, 0.1), trimMat);
    trim.position.set((side * gw) / 4, wh + (rh * 0.82) / 2, d / 2 + 0.26);
    trim.rotation.z = -side * trimAngle;
    g.add(trim);
  }

  // Door.
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.85, 0.08), doorMat);
  door.position.set(-gw * 0.18, 0.93, d / 2 + 0.24);
  g.add(door);

  // Window: lit (warm accent) or dark.
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.62), o.litWindow ? litWindowMat : darkWindowMat);
  win.position.set(gw * 0.2, wh + rh * 0.18, d / 2 + 0.22);
  g.add(win);

  if (o.litWindow) {
    const { sprite } = makeHalo(PALETTE.windowWarm, 3.4, 0.8);
    sprite.position.copy(win.position).add(new THREE.Vector3(0, 0, 0.3));
    g.add(sprite);

    const pool = lightPool(3.2);
    pool.position.set(gw * 0.2, 0.06, d / 2 + 2.6);
    g.add(pool);
  }

  return g;
}

/**
 * The farm: three turf houses in a row with their gables facing the player,
 * plus a low sheep-cote off to the side. Only one window is lit, so the warm
 * accent budget stays at: Sigga's cap, the window, the Cat's eyes (far off).
 */
export function createFarm(): THREE.Group {
  const farm = new THREE.Group();
  const baseY = heightAt(FARM_CENTER.x, FARM_CENTER.y);

  const houses: Array<[number, HouseOptions]> = [
    [-7.6, { width: 6.2, depth: 11, wallHeight: 2.4, roofHeight: 2.9, litWindow: false }],
    [0, { width: 7.2, depth: 12, wallHeight: 2.7, roofHeight: 3.4, litWindow: true }],
    [7.8, { width: 6.0, depth: 10, wallHeight: 2.3, roofHeight: 2.7, litWindow: false }],
  ];
  for (const [x, opts] of houses) {
    const h = turfHouse(opts);
    h.position.set(FARM_CENTER.x + x, baseY, FARM_CENTER.y);
    farm.add(h);
  }

  // Low sheep-cote, half buried in snow.
  const cote = new THREE.Mesh(new THREE.BoxGeometry(9, 1.6, 4.5), turfMat);
  const cx = -30;
  const cz = 2;
  cote.position.set(cx, heightAt(cx, cz) + 0.5, cz);
  cote.rotation.y = 0.35;
  farm.add(cote);
  const coteRoof = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.5, 4.9), roofMat);
  coteRoof.position.set(cx, heightAt(cx, cz) + 1.5, cz);
  coteRoof.rotation.y = 0.35;
  farm.add(coteRoof);

  return farm;
}
