import * as THREE from 'three/webgpu';
import {
  Fn, pass, uniform, float, vec2, vec3, uv, Loop, textureSize, dot, mix, smoothstep, pow, length,
  mx_noise_float, time, floor, sin, screenSize, color, max, min,
} from 'three/tsl';
import { PALETTE } from '../config/palette';
import type { Tier } from '../config/quality';

// TSL node types are very loose; `any` keeps the shader code readable.
/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;

/**
 * Layer 5, step 2: a generalized Kuwahara filter.
 *
 * Splits the neighbourhood of each pixel into four quadrants and blends their
 * average colours, weighting the calmest (lowest variance) quadrant most. Flat
 * areas smooth into patches of paint while edges stay crisp.
 *
 * Colour is compressed (c / (1 + c)) before measuring variance so bright lights
 * such as the Cat's eyes don't swamp their neighbourhood, then expanded again.
 *
 * Next steps (see CLAUDE.md): a structure-tensor pass to make it anisotropic,
 * depth-scaled brush size, and temporal reprojection to stop shimmer in motion.
 */
const kuwahara = Fn(([tex, radius, spread]: [N, N, N]) => {
  const texel = vec2(1).div(vec2(textureSize(tex) as N)).mul(spread);
  const center = uv();
  const compress = (c: N) => c.div(c.add(1));

  const m0 = vec3(0).toVar(), m1 = vec3(0).toVar(), m2 = vec3(0).toVar(), m3 = vec3(0).toVar();
  const q0 = vec3(0).toVar(), q1 = vec3(0).toVar(), q2 = vec3(0).toVar(), q3 = vec3(0).toVar();
  const count = float(0).toVar();

  Loop({ start: 0, end: radius, name: 'i', condition: '<=' } as N, ({ i }: { i: N }) => {
    Loop({ start: 0, end: radius, name: 'j', condition: '<=' } as N, (({ j }: { j: N }) => {
      const o = vec2(float(i), float(j)).mul(texel);
      const s0 = compress(tex.sample(center.add(vec2(o.x.negate(), o.y.negate()))).rgb);
      const s1 = compress(tex.sample(center.add(vec2(o.x, o.y.negate()))).rgb);
      const s2 = compress(tex.sample(center.add(vec2(o.x.negate(), o.y))).rgb);
      const s3 = compress(tex.sample(center.add(o)).rgb);
      m0.addAssign(s0); q0.addAssign(s0.mul(s0));
      m1.addAssign(s1); q1.addAssign(s1.mul(s1));
      m2.addAssign(s2); q2.addAssign(s2.mul(s2));
      m3.addAssign(s3); q3.addAssign(s3.mul(s3));
      count.addAssign(1);
    }) as N);
  });

  const weighted = (m: N, q: N) => {
    const mean = m.div(count);
    const variance = q.div(count).sub(mean.mul(mean));
    const sigma = max(variance.x.add(variance.y).add(variance.z), 0);
    const w = pow(sigma.add(0.00002), -2.5);
    return { mean, w };
  };
  const a = weighted(m0, q0), b = weighted(m1, q1), c = weighted(m2, q2), d = weighted(m3, q3);
  const sum = a.mean.mul(a.w).add(b.mean.mul(b.w)).add(c.mean.mul(c.w)).add(d.mean.mul(d.w));
  const result = min(sum.div(a.w.add(b.w).add(c.w).add(d.w)), vec3(0.985));
  return result.div(float(1).sub(result));
});

/**
 * Palette grade: pushes everything that isn't a warm accent toward the blue
 * ramp, and gives the warm accents (cap, window, eyes) a small saturation lift.
 */
const grade = Fn(([input]: [N]) => {
  const c = vec3(input.xyz); // the scene texture is vec4: never let alpha into the grade
  const lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  const warm = smoothstep(0.015, 0.14, c.r.sub(c.b));
  const ramp = mix(
    color(new THREE.Color(PALETTE.nightDeep)),
    color(new THREE.Color(PALETTE.frost)),
    smoothstep(0, 1.1, pow(lum, 0.55)),
  );
  const cool = mix(c, ramp, 0.22);
  const richWarm = mix(vec3(lum), c, 1.18);
  return mix(cool, richWarm, warm);
});

/**
 * Canvas finish: brush relief streaks, canvas weave, grain that changes 12 times
 * a second, and a soft vignette. Anything that should visibly animate must stay
 * in this last stage, after any future temporal pass.
 */
const canvasFinish = Fn(([c]: [N]) => {
  const p = uv();
  const px = p.mul(screenSize);
  const tick = floor(time.mul(12));

  const grain = mx_noise_float(vec3(px.mul(0.65), tick.mul(13.1))).mul(0.03);
  const weave = sin(px.x.mul(1.7)).mul(sin(px.y.mul(1.7))).mul(0.014);

  // Diagonal dry-brush relief, sized in pixels.
  const rx = px.x.add(px.y.mul(0.35));
  const ry = px.y.sub(px.x.mul(0.35));
  const relief = mx_noise_float(vec3(rx.mul(0.011), ry.mul(0.11), 1.7)).mul(0.055);

  const shaded = c.mul(float(1).add(grain).add(weave).add(relief));

  const d = length(p.sub(0.5).mul(vec2(1, 0.85)));
  return shaded.mul(mix(float(1), float(0.66), smoothstep(0.36, 0.92, d)));
});

export function createPost(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const sceneTex = scenePass.getTextureNode('output');

  const radius = uniform(3, 'int');
  const spread = uniform(1.3);

  const withFilter = canvasFinish(grade(kuwahara(sceneTex, radius, spread)));
  const withoutFilter = canvasFinish(grade(sceneTex));

  let filterOn: boolean | null = null;

  return {
    setTier(tier: Tier) {
      radius.value = tier.kuwaharaRadius;
      spread.value = tier.brushSpread;
      const on = tier.kuwaharaRadius > 0;
      if (on !== filterOn) {
        pipeline.outputNode = on ? withFilter : withoutFilter;
        pipeline.needsUpdate = true;
        filterOn = on;
      }
    },
    render() {
      pipeline.render();
    },
  };
}
