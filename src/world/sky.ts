import * as THREE from 'three/webgpu';
import {
  Fn, color, vec3, float, mix, smoothstep, pow, max, dot, normalize, positionLocal, uniform, mx_noise_float, step,
} from 'three/tsl';
import { PALETTE } from '../config/palette';

/** Direction of the last warm glow on the horizon, behind the farm and the Cat. */
export const GLOW_DIRECTION = new THREE.Vector3(-0.12, 0.02, -1).normalize();

/**
 * Painted night sky: deep blue zenith, cobalt band, a peach glow low on the
 * horizon (one of the shot's two warm accents) and sparse stars.
 * The dome follows the camera, so call `update` every frame.
 */
export function createSky() {
  const glowDir = uniform(GLOW_DIRECTION);
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });

  material.colorNode = Fn(() => {
    const dir = normalize(positionLocal);
    const h = dir.y;

    const horizon = color(new THREE.Color(PALETTE.dusk));
    const mid = color(new THREE.Color(PALETTE.cobalt));
    const zenith = color(new THREE.Color(PALETTE.nightDeep));

    let c = mix(horizon, mid, smoothstep(float(-0.02), float(0.18), h));
    c = mix(c, zenith, smoothstep(float(0.18), float(0.75), h));

    // Warm glow low on the horizon.
    const toward = max(dot(dir, glowDir), 0);
    const glow = pow(toward, 5).mul(smoothstep(float(0.32), float(-0.04), h));
    c = mix(c, color(new THREE.Color(PALETTE.horizonPeach)), glow.mul(0.85));
    const core = pow(toward, 28).mul(smoothstep(float(0.12), float(-0.02), h));
    c = mix(c, color(new THREE.Color(PALETTE.horizonGold)), core.mul(0.7));

    // Horizontal brush streaks across the sky.
    const streak = mx_noise_float(vec3(dir.x.mul(2.2), dir.y.mul(22), dir.z.mul(2.2))).mul(0.06);
    c = c.add(streak.mul(smoothstep(float(0), float(0.4), h)));

    // Sparse stars, only high in the sky.
    const starNoise = mx_noise_float(dir.mul(220));
    const star = step(float(0.62), starNoise).mul(smoothstep(float(0.25), float(0.7), h));
    c = c.add(color(new THREE.Color(PALETTE.frost)).mul(star).mul(0.9));

    return c;
  })();

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;

  return {
    mesh,
    update(camera: THREE.Camera) {
      mesh.position.copy(camera.position);
    },
  };
}
