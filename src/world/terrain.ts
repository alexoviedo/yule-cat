import * as THREE from 'three/webgpu';
import { paintedMaterial } from '../render/materials';
import { PALETTE } from '../config/palette';

// --- Height field -----------------------------------------------------------
// Pure JS so gameplay (Sigga's feet, the Cat's perch) and the mesh agree.

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

/** The farmyard, flattened so the buildings sit level. */
export const FARM_CENTER = new THREE.Vector2(0, -12);

/** Terrain height in metres at a world position. */
export function heightAt(x: number, z: number): number {
  let h =
    1.2 * Math.sin(x * 0.045) * Math.cos(z * 0.038) +
    0.6 * Math.sin((x + z) * 0.09) +
    valueNoise(x * 0.02, z * 0.02) * 3 +
    valueNoise(x * 0.08, z * 0.08) * 0.5;

  // The ridge behind the farm, where the Cat watches from.
  const r = smoothstep(-45, -150, z);
  h += r * r * 36 + r * valueNoise(x * 0.025, z * 0.025 + 7) * 9;

  // Flatten the farmyard.
  const d = Math.hypot(x - FARM_CENTER.x, z - FARM_CENTER.y);
  const flat = smoothstep(30, 12, d);
  return h * (1 - flat) + 0.3 * flat;
}

// --- Mesh -------------------------------------------------------------------

export function createTerrain() {
  const size = 900;
  const segments = 220;
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const pos = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }
  geometry.computeVertexNormals();

  const material = paintedMaterial({
    lit: PALETTE.snowLit,
    shadow: PALETTE.snowShadow,
    near: PALETTE.snowNear,
    rim: PALETTE.frost,
    rimStrength: 0.25,
    bands: 3,
    strokeScale: 0.14,
    strokeAmount: 0.18,
    strokeStretch: [0.18, 0.3, 1.4],
  });

  const mesh = new THREE.Mesh(geometry, material);
  return mesh;
}

/** Far mountains: flat painted silhouettes, simplified by distance. */
export function createMountains() {
  const group = new THREE.Group();
  const material = paintedMaterial({
    lit: PALETTE.dusk,
    shadow: PALETTE.nightBlue,
    rimStrength: 0.15,
    rim: PALETTE.frost,
    bands: 2,
    strokeScale: 0.02,
    fogAmount: 0.55,
  });

  const peaks: Array<[number, number, number, number]> = [
    // x, z, radius, height
    [-420, -560, 190, 150],
    [-160, -640, 230, 190],
    [120, -600, 200, 135],
    [380, -540, 170, 120],
    [560, -380, 150, 90],
    [-600, -360, 160, 100],
  ];

  for (const [x, z, r, h] of peaks) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7, 1), material);
    cone.position.set(x, h / 2 - 8, z);
    cone.rotation.y = hash2(x, z) * Math.PI;
    group.add(cone);
  }
  return group;
}
