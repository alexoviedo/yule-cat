import * as THREE from 'three/webgpu';
import { Fn, color, float, uv, length, smoothstep, pow, uniform } from 'three/tsl';

/**
 * A soft additive glow sprite: lantern eyes, window light, candle halos.
 * Returns the sprite and an intensity uniform you can animate.
 */
export function makeHalo(c: THREE.ColorRepresentation, size: number, intensity = 1) {
  const strength = uniform(intensity);
  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  material.colorNode = Fn(() => {
    const d = length(uv().sub(0.5)).mul(2);
    const falloff = pow(smoothstep(float(1), float(0), d), 2.2);
    return color(new THREE.Color(c)).mul(falloff).mul(strength);
  })();

  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(size);
  sprite.renderOrder = 10;
  return { sprite, strength };
}
