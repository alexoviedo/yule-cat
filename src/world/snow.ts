import * as THREE from 'three/webgpu';
import {
  Fn, float, vec3, uniform, instanceIndex, hash, time, sin, cos, mod, mix, uv, length,
  mx_noise_float, smoothstep, color, Discard, positionView,
} from 'three/tsl';
import { PALETTE } from '../config/palette';
import { MAX_SNOW } from '../config/quality';
import { fogColor } from '../render/materials';

/**
 * Falling snow as painted dabs.
 *
 * Every flake's position is computed in the vertex shader from its index and
 * the clock, wrapped in a box that follows the player. There is no per-flake
 * state, so it costs one instanced draw and runs the same on WebGPU and WebGL2.
 * (A compute-shader version with wind and collisions can replace this later on
 * the WebGPU path; see CLAUDE.md.)
 */
export function createSnow() {
  const center = uniform(new THREE.Vector3());
  const box = vec3(70, 34, 70);
  const wind = uniform(new THREE.Vector3(0.9, 0, 0.25));

  const material = new THREE.SpriteNodeMaterial();

  const i = float(instanceIndex);
  const seedX = hash(instanceIndex);
  const seedY = hash(i.add(7919));
  const seedZ = hash(i.add(104729));

  material.positionNode = Fn(() => {
    const speed = mix(float(1.1), float(2.4), seedY);
    const base = vec3(seedX, seedY, seedZ).mul(box);
    const sway = vec3(
      sin(time.mul(0.7).add(seedZ.mul(6.283))).mul(0.6),
      0,
      cos(time.mul(0.5).add(seedX.mul(6.283))).mul(0.4),
    );
    const drift = wind.mul(time);
    const p = base.add(sway).add(drift).sub(vec3(0, time.mul(speed), 0));
    // Wrap into a box centred on the player; positions stay world-fixed.
    const half = box.mul(0.5);
    return center.add(mod(p.sub(center).add(half), box)).sub(half);
  })();

  material.scaleNode = mix(float(0.035), float(0.1), seedZ);

  material.colorNode = Fn(() => {
    // Irregular dab instead of a round dot.
    const p = uv().sub(0.5);
    const wobble = mx_noise_float(vec3(p.mul(5), seedX.mul(50))).mul(0.18);
    const d = length(p).mul(2).add(wobble);
    Discard(d.greaterThan(0.85));
    const c = mix(color(new THREE.Color(PALETTE.frost)), color(new THREE.Color(PALETTE.snowLit)), seedY);
    const fog = smoothstep(float(12), float(45), length(positionView)).mul(0.7);
    return mix(c, fogColor, fog);
  })();

  const sprite = new THREE.Sprite(material);
  sprite.count = MAX_SNOW;
  sprite.frustumCulled = false;

  return {
    object: sprite,
    setCount(n: number) {
      sprite.count = Math.min(n, MAX_SNOW);
    },
    update(focus: THREE.Vector3) {
      center.value.copy(focus);
    },
  };
}
