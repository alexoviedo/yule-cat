import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { SimulationSnapshot } from '../types';

/**
 * Nordic Picture-Book Finish Pass (GLSL ES 1.00 — WebGL1 + WebGL2 + Xbox Edge safe):
 * - Subtle cold-press linen/watercolor canvas grain (keeps the oil/gouache picture-book feel)
 * - Dynamic stage color grading (warm hearth amber in Hub/Farm, crisp moonlit indigo on Road,
 *   deeper glacial twilight in Stop 3 & Midnight)
 * - Gentle danger edge chromatic aberration & warm amber pulse on Cat surge / clean stitch / impact
 */
const NordicFinishShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uWarmth: { value: 0.0 },       // +1 = cozy hearth (Hub/Farm), -1 = crisp winter night (Midnight)
    uStageArc: { value: 0.0 },     // 0.0 = Stop 1 cobalt twilight, 0.38 = Stop 2 luminous slate-teal, 0.72 = Stop 3 starry blue, 1.0 = Midnight
    uMidnight: { value: 0.0 },     // 0 on Stops 1-3 (cozy-spooky storybook), 1 on Midnight (dramatic finale)
    uFrost: { value: 0.0 },        // 0..1 gentle crystalline frost at corners during Gusts / Midnight
    uDanger: { value: 0.0 },       // 0..1 as Cat leash tightens
    uSpeedStreak: { value: 0.0 },  // 0..1 radial dry-brush wind streaks during Midnight Frenzy
    uFlash: { value: 0.0 },        // brief golden/ice sparkle on clean stitch / wool / sweater save
    uFlashColor: { value: new THREE.Color(0xffd46a) },
    uGrainStrength: { value: 0.022 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uWarmth;
    uniform float uStageArc;
    uniform float uMidnight;
    uniform float uFrost;
    uniform float uDanger;
    uniform float uSpeedStreak;
    uniform float uFlash;
    uniform vec3 uFlashColor;
    uniform float uGrainStrength;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      // Gentle 9fps stepped picture-book paper boil (subtle & clean, never grungy)
      float boilStep = floor(uTime * 9.0);
      vec2 center = vUv - 0.5;
      float dist = length(center);
      vec2 dir = dist > 0.0001 ? (center / dist) : vec2(0.0);

      // Reserve edge tremor & chromatic split exclusively for Midnight finale tension!
      float purrWave = sin(uTime * 34.0) * 0.6 + sin(uTime * 53.0) * 0.4;
      vec2 uvSample = vUv + dir * (purrWave * uDanger * uMidnight * smoothstep(0.32, 0.85, dist) * 0.0012);

      float caAmt = (uDanger * uMidnight * 0.0026) * smoothstep(0.30, 0.84, dist);
      float r = texture2D(tDiffuse, clamp(uvSample + dir * caAmt, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, clamp(uvSample, 0.0, 1.0)).g;
      float b = texture2D(tDiffuse, clamp(uvSample - dir * caAmt, 0.0, 1.0)).b;
      vec3 col = vec3(r, g, b);

      // Clean cold-press watercolor paper grain (light & tactile)
      vec2 px = vUv * uResolution;
      vec2 boilShift = vec2(
        hash12(vec2(boilStep, 1.7)) - 0.5,
        hash12(vec2(boilStep, 4.3)) - 0.5
      ) * 2.5;
      vec2 pBoil = px + boilShift;
      float weave = (sin(pBoil.x * 0.82) * 0.5 + sin(pBoil.y * 0.82) * 0.5) * 0.35;
      float brushGrain = (hash12(floor(pBoil * vec2(0.38, 0.72)) + boilStep * 0.13) - 0.5);
      col += (weave * 0.005 + brushGrain * uGrainStrength) * (0.45 + 0.55 * col);

      // Luminous Christmas Eve Storybook Color Arc (echoing reference cobalt/slate-teal + warm glow!)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 stop1Cobalt = vec3(1.02, 1.05, 1.13);   // Bright playful cobalt Christmas twilight
      vec3 stop2Slate = vec3(0.98, 1.07, 1.08);    // Luminous misty slate-teal (Ref 1)
      vec3 stop3Starry = vec3(0.95, 1.01, 1.11);   // Crisp starry winter blue
      vec3 arcTint = mix(stop1Cobalt, stop2Slate, smoothstep(0.0, 0.45, uStageArc));
      arcTint = mix(arcTint, stop3Starry, smoothstep(0.45, 1.0, uStageArc));

      vec3 hearthTint = vec3(1.08, 1.00, 0.91);
      vec3 finalTint = mix(arcTint, hearthTint, clamp(uWarmth * 0.5 + 0.25, 0.0, 1.0));
      col *= mix(finalTint, vec3(1.0), smoothstep(0.32, 0.88, luma));

      // Gentle storybook shadow lift on Stops 1-3 so snow & scene never crush into dark horror
      float lift = (1.0 - uMidnight) * 0.032;
      col = col + vec3(lift * 0.85, lift * 0.98, lift * 1.12) * (1.0 - luma);

      // Soft crystalline frost shimmer at outer corners during Gusts / Midnight
      if (uFrost > 0.01) {
        float frostWave =
          sin(vUv.x * 19.0 + vUv.y * 13.0) * 0.5 +
          cos(vUv.x * 11.0 - vUv.y * 23.0) * 0.5;
        float frostMask = smoothstep(0.52, 0.94, dist + frostWave * 0.05) * uFrost;
        vec3 frostCol = vec3(0.80, 0.91, 0.99);
        col = mix(col, frostCol, frostMask * 0.20);
      }

      // Dry-brush radial speed streaks during Midnight Frenzy
      if (uSpeedStreak > 0.01) {
        float angle = atan(center.y, center.x);
        float streak = pow(0.5 + 0.5 * sin(angle * 34.0 + boilStep * 1.9 + dist * 6.0), 8.0);
        float streakMask = smoothstep(0.42, 0.84, dist) * streak * uSpeedStreak;
        col += vec3(0.80, 0.91, 0.99) * streakMask * 0.20;
      }

      // Gentle picture-book edge framing on Stops 1-3 (0.88 edge), deeper dramatic vignette only on Midnight (0.74)
      float vig = smoothstep(0.98, 0.44, dist);
      float vigDark = mix(0.88, 0.74, uMidnight);
      col *= mix(vigDark, 1.0, vig);

      // Warm amber tension glow along frame edge (subtle on Stops 1-3, dramatic on Midnight)
      float dangerPulse = 0.82 + 0.18 * sin(uTime * 10.0);
      float dangerScale = mix(0.07, 0.17, uMidnight);
      col += vec3(0.98, 0.62, 0.22) * uDanger * dangerPulse * smoothstep(0.42, 0.90, dist) * dangerScale;

      // Brief golden/ice spark flash (clean stitch, sweater save, gate slam)
      col += uFlashColor * uFlash * (0.12 + 0.20 * smoothstep(0.2, 0.85, dist));

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};

/**
 * WebGL1/WebGL2 + Xbox Edge + Mobile-safe Post-Processing Composer:
 * - Selective UnrealBloomPass (high threshold so glowing eyes, windows, lanterns, Christmas lights & wool bloom)
 * - NordicFinishShader (luminous Christmas Eve storybook grading on Stops 1-3, dramatic finale on Midnight)
 * - Automatic fallback to direct renderer.render() if composer creation fails on any GPU.
 */
export class PostProcessor {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private finishPass: ShaderPass | null = null;

  private smoothWarmth = 0.6;
  private smoothStageArc = 0.0;
  private smoothMidnight = 0.0;
  private smoothFrost = 0.0;
  private smoothDanger = 0.0;
  private smoothSpeedStreak = 0.0;
  private flashTimer = 0.0;
  private dprCap = 1.5;
  private bloomOn = true;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    try {
      const composer = new EffectComposer(renderer);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);

      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      // High-threshold selective bloom: illuminates amber eyes, hearth windows, lanterns, Christmas bulbs & wool
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
        0.38, // strength
        0.58, // radius
        0.76  // threshold (keeps bright powdery snow crisp, blooms warm glowing light sources!)
      );
      composer.addPass(bloomPass);

      const finishPass = new ShaderPass(NordicFinishShader);
      finishPass.uniforms.uResolution.value.set(width, height);
      composer.addPass(finishPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.finishPass = finishPass;
    } catch {
      this.composer = null;
    }
  }

  public triggerFlash(intensity = 0.65, colorHex = 0xffd46a): void {
    this.flashTimer = Math.max(this.flashTimer, intensity);
    if (this.finishPass) {
      (this.finishPass.uniforms.uFlashColor.value as THREE.Color).setHex(colorHex);
    }
  }

  public setQuality(tier: 'high' | 'medium' | 'low'): void {
    this.dprCap = tier === 'high' ? 1.5 : tier === 'medium' ? 1.25 : 1;
    this.bloomOn = tier !== 'low';
    if (this.bloomPass) this.bloomPass.enabled = this.bloomOn;
  }

  public setSize(width: number, height: number): void {
    if (!this.composer) return;
    const dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
    if (this.finishPass) {
      this.finishPass.uniforms.uResolution.value.set(width, height);
    }
  }

  public render(snapshot: SimulationSnapshot, dt: number, time: number): void {
    if (!this.composer || !this.bloomPass || !this.finishPass) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const isMidnight = snapshot.phase === 'midnight';
    const targetMidnight = isMidnight ? 1.0 : 0.0;

    // Cozy warmth in Hub/Farm/Victory; crisp luminous winter blue on Road; deeper cold on Midnight
    const targetWarmth =
      snapshot.phase === 'hub' || snapshot.phase === 'victory'
        ? 0.72
        : snapshot.phase === 'farm'
          ? 0.48
          : isMidnight
            ? -0.45
            : snapshot.stopIndex === 1
              ? 0.08
              : -0.06;

    const targetStageArc = isMidnight
      ? 1.0
      : snapshot.phase === 'hub' || snapshot.phase === 'victory'
        ? 0.0
        : snapshot.stopIndex >= 3
          ? 0.74
          : snapshot.stopIndex === 2
            ? 0.42
            : 0.04;

    const isGust =
      snapshot.cat.attack.type === 'gust' && snapshot.cat.attack.stage !== 'idle';
    const targetFrost =
      snapshot.phase === 'hub' || snapshot.phase === 'victory'
        ? 0
        : Math.min(
            1,
            snapshot.whiteoutIntensity * 0.65 +
              (isMidnight ? 0.36 : 0) +
              (isGust ? 0.48 : 0)
          );

    const inChase = snapshot.phase === 'road' || isMidnight;
    const targetDanger = inChase
      ? Math.max(0, Math.min(1, (0.40 - snapshot.cat.leash) / 0.36))
      : snapshot.phase === 'farm' && snapshot.farm
        ? Math.max(0, (snapshot.farm.pawPrints - 5) / 5) * 0.55
        : 0;

    // Reserve speed streaks for Midnight Frenzy so Stops 1-3 stay clean picture-book
    const targetSpeedStreak = isMidnight ? 0.62 + (1 - snapshot.cat.leash) * 0.32 : 0;

    const k = 1 - Math.exp(-dt * 4.5);
    this.smoothWarmth += (targetWarmth - this.smoothWarmth) * k;
    this.smoothStageArc += (targetStageArc - this.smoothStageArc) * k;
    this.smoothMidnight += (targetMidnight - this.smoothMidnight) * k;
    this.smoothFrost += (targetFrost - this.smoothFrost) * k;
    this.smoothDanger += (targetDanger - this.smoothDanger) * k;
    this.smoothSpeedStreak += (targetSpeedStreak - this.smoothSpeedStreak) * k;
    this.flashTimer = Math.max(0, this.flashTimer - dt * 2.6);

    const eyeBoost = snapshot.cat.eyeFlare * 0.16 + this.smoothDanger * 0.1;
    this.bloomPass.strength = 0.36 + eyeBoost + this.flashTimer * 0.22;

    this.finishPass.uniforms.uTime.value = time;
    this.finishPass.uniforms.uWarmth.value = this.smoothWarmth;
    this.finishPass.uniforms.uStageArc.value = this.smoothStageArc;
    this.finishPass.uniforms.uMidnight.value = this.smoothMidnight;
    this.finishPass.uniforms.uFrost.value = this.smoothFrost;
    this.finishPass.uniforms.uDanger.value = this.smoothDanger;
    this.finishPass.uniforms.uSpeedStreak.value = this.smoothSpeedStreak;
    this.finishPass.uniforms.uFlash.value = this.flashTimer;

    this.composer.render();
  }

  public dispose(): void {
    this.composer?.dispose();
  }
}
