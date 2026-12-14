import * as THREE from 'three/webgpu';
import {
  Fn, uniform, color, float, vec3, mix, smoothstep, pow, max, dot, normalize, floor, clamp, length,
  normalWorld, normalView, positionWorld, positionView, positionViewDirection, mx_noise_float,
} from 'three/tsl';
import { PALETTE } from '../config/palette';

/**
 * Shared lighting for every painted object. There are no three.js lights in
 * the scene: each material computes its own stepped "painted" light from one
 * moon direction, so the look is identical on WebGPU and WebGL2.
 */
export const MOON_DIRECTION = new THREE.Vector3(-0.35, 0.5, -0.8).normalize();
export const moonDir = uniform(MOON_DIRECTION);

export const fogColor = uniform(new THREE.Color(PALETTE.fog));
export const fogNear = uniform(30);
export const fogFar = uniform(320);

type ColorValue = THREE.ColorRepresentation;

export interface PaintedOptions {
  /** Colour of the side facing the moon. */
  lit: ColorValue;
  /** Colour of the side away from the moon. Keep it blue, never black. */
  shadow: ColorValue;
  /** Edge-light colour. Defaults to the Cat's cold rim colour. */
  rim?: ColorValue;
  /** 0 disables the rim. */
  rimStrength?: number;
  /** Rim falloff exponent: higher = thinner edge. */
  rimPower?: number;
  /** Number of light bands. */
  bands?: number;
  /** World-space frequency of the brush-stroke break-up. */
  strokeScale?: number;
  /** How much the strokes push the light term around. */
  strokeAmount?: number;
  /** Per-axis stretch of the strokes; low values on an axis make long streaks along it. */
  strokeStretch?: [number, number, number];
  /** 0..1, how strongly distance fog applies. */
  fogAmount?: number;
  /** Optional lighter lit colour close to the camera, like a bright foreground drift. */
  near?: ColorValue;
}

/**
 * Painted, stepped lighting with a fresnel rim and distance fog.
 * Layer 2 of the rendering plan: bands instead of smooth gradients, rim-first
 * silhouettes, distance gradients for depth.
 */
export function paintedMaterial(o: PaintedOptions): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();

  const lit = color(new THREE.Color(o.lit));
  const shadow = color(new THREE.Color(o.shadow));
  const rim = color(new THREE.Color(o.rim ?? PALETTE.catRim));
  const rimStrength = float(o.rimStrength ?? 0.35);
  const rimPower = float(o.rimPower ?? 3);
  const bands = float(o.bands ?? 3);
  const strokeScale = float(o.strokeScale ?? 0.6);
  const strokeAmount = float(o.strokeAmount ?? 0.16);
  const fogAmount = float(o.fogAmount ?? 1);
  const near = o.near !== undefined ? color(new THREE.Color(o.near)) : null;
  const stretch = vec3(...(o.strokeStretch ?? [1, 0.3, 1]));

  material.colorNode = Fn(() => {
    const n = normalize(normalWorld);

    // Brush-stroke break-up: noise stretched along one axis nudges the light
    // term so band edges wobble like paint instead of following geometry.
    const strokeCoord = positionWorld.mul(stretch).mul(strokeScale);
    const strokes = mx_noise_float(strokeCoord).mul(strokeAmount);

    const halfLambert = dot(n, moonDir).mul(0.5).add(0.5).add(strokes);
    const stepped = floor(clamp(halfLambert, 0, 0.999).mul(bands)).div(bands.sub(1)).clamp(0, 1);
    const dist = length(positionView);
    let base = mix(shadow, lit, stepped);
    if (near) {
      const nearMask = float(1).sub(smoothstep(float(6), float(45), dist));
      base = mix(base, mix(shadow, near, stepped), nearMask);
    }

    // Rim light on silhouette edges.
    const facing = max(dot(normalView, positionViewDirection), 0);
    const fresnel = pow(float(1).sub(facing), rimPower);
    const withRim = base.add(rim.mul(fresnel).mul(rimStrength));

    // Distance fog: the painter's blocking of the background.
    const fog = smoothstep(fogNear, fogFar, dist).mul(fogAmount);
    return mix(withRim, fogColor, fog);
  })();

  return material;
}

/** Unlit emissive colour, for windows, eyes and other light sources. */
export function glowMaterial(c: ColorValue, intensity = 2): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = color(new THREE.Color(c)).mul(intensity);
  return material;
}
