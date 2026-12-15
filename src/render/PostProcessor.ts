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
    uGrainStrength: { value: 0.022 },
    uShadowTone: { value: new THREE.Color(0.97, 1.0, 1.08) },   // per-phase split toning
    uLightTone: { value: new THREE.Color(1.03, 1.02, 0.97) },
    uSat: { value: 1.0 },
    uContrast: { value: 1.0 },
    uDof: { value: 0.0 },          // fake depth of field (tilt-shift edge blur), quality gated
    uEye: { value: new THREE.Vector3(0.5, 0.5, 0.0) }, // amber eye halo: uv.xy, strength
    uHalo: { value: 1.0 },         // halo/anamorphic enabled (quality)
    uImpact: { value: 0.0 },       // chromatic split + radial blur + desat + vignette pulse
    uImpactColor: { value: new THREE.Color(0xff6a4a) },
    uIce: { value: 0.0 },          // ice crystals creeping onto the lens
    uDim: { value: 0.0 },          // world dims as the Cat nears
    uPaper: { value: 0.5 }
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
    uniform vec3 uShadowTone;
    uniform vec3 uLightTone;
    uniform float uSat;
    uniform float uContrast;
    uniform float uDof;
    uniform vec3 uEye;
    uniform float uHalo;
    uniform float uImpact;
    uniform vec3 uImpactColor;
    uniform float uIce;
    uniform float uDim;
    uniform float uPaper;
    varying vec2 vUv;

    float vnoise(vec2 p) {
      vec2 i = floor(p); vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453);
      float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(12.9898, 78.233))) * 43758.5453);
      float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
      float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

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

      float caAmt = (uDanger * uMidnight * 0.0026) * smoothstep(0.30, 0.84, dist) + uImpact * 0.011 * (0.4 + dist);
      float r = texture2D(tDiffuse, clamp(uvSample + dir * caAmt, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, clamp(uvSample, 0.0, 1.0)).g;
      float b = texture2D(tDiffuse, clamp(uvSample - dir * caAmt, 0.0, 1.0)).b;
      vec3 col = vec3(r, g, b);

      // Fake depth of field: soft tilt-shift blur on the top and bottom bands (far sky / near snow),
      // sharp where Sigga and the Cat live. Four diagonal taps only where the mask is non-zero.
      float dofMask = smoothstep(0.26, 0.5, abs(vUv.y - 0.44)) * uDof;
      if (dofMask > 0.02) {
        vec2 px1 = dofMask * 2.4 / uResolution;
        vec3 acc = col;
        acc += texture2D(tDiffuse, clamp(uvSample + vec2(px1.x, px1.y), 0.0, 1.0)).rgb;
        acc += texture2D(tDiffuse, clamp(uvSample + vec2(-px1.x, px1.y), 0.0, 1.0)).rgb;
        acc += texture2D(tDiffuse, clamp(uvSample + vec2(px1.x, -px1.y), 0.0, 1.0)).rgb;
        acc += texture2D(tDiffuse, clamp(uvSample + vec2(-px1.x, -px1.y), 0.0, 1.0)).rgb;
        col = mix(col, acc * 0.2, clamp(dofMask * 1.4, 0.0, 0.85));
      }

      // Impact: radial smear for a frame when the Cat swipes or Sigga is hit
      if (uImpact > 0.02) {
        vec3 acc2 = col;
        vec2 rd = -center * uImpact * 0.045;
        acc2 += texture2D(tDiffuse, clamp(vUv + rd, 0.0, 1.0)).rgb;
        acc2 += texture2D(tDiffuse, clamp(vUv + rd * 2.0, 0.0, 1.0)).rgb;
        acc2 += texture2D(tDiffuse, clamp(vUv + rd * 3.0, 0.0, 1.0)).rgb;
        col = mix(col, acc2 * 0.25, clamp(uImpact * 0.8, 0.0, 0.7));
      }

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
      // Soft hand-made paper mottling + a few long dry fibres
      float mott = vnoise(vUv * uResolution * 0.018) * 0.6 + vnoise(vUv * uResolution * 0.07) * 0.4;
      float fibre = pow(vnoise(vec2(px.x * 0.012 + px.y * 0.002, px.y * 0.35)), 6.0);
      col *= 1.0 + (mott - 0.5) * 0.05 * uPaper;
      col += fibre * 0.012 * uPaper;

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

      // Per-phase split toning, saturation and contrast (dusk gold / deep blue / aurora violet / cold white)
      float l2 = dot(col, vec3(0.299, 0.587, 0.114));
      col *= mix(uShadowTone, uLightTone, smoothstep(0.18, 0.78, l2));
      col = mix(vec3(l2), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;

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

      // The world dims and chills as the Cat closes in
      col *= 1.0 - uDim * 0.2;
      col = mix(col, col * vec3(0.9, 0.97, 1.08), uDim);

      // Amber eye: soft halo ring plus a faint horizontal anamorphic streak (the focal point)
      if (uEye.z > 0.01 && uHalo > 0.5) {
        vec2 ed = vUv - uEye.xy;
        ed.x *= uResolution.x / uResolution.y;
        float er = length(ed);
        float halo = exp(-er * er * 38.0) * 0.20 + smoothstep(0.17, 0.12, er) * smoothstep(0.08, 0.12, er) * 0.07;
        float streakA = exp(-abs(ed.y) * 120.0) * exp(-abs(ed.x) * 3.4) * 0.34;
        col += vec3(1.0, 0.66, 0.2) * (halo + streakA) * uEye.z;
      }

      // Lens ice: crystalline feathers growing in from the corners
      if (uIce > 0.01) {
        float cell = vnoise(vUv * uResolution * 0.035);
        float edgeM = smoothstep(0.30, 0.86, dist) * uIce;
        float crystal = smoothstep(0.50, 0.72, cell + edgeM * 0.9 - 0.25);
        col = mix(col, vec3(0.86, 0.94, 1.0), crystal * edgeM * 0.55);
      }

      // Impact: desaturate, tint, and pulse the vignette for a heartbeat
      if (uImpact > 0.02) {
        float l3 = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, vec3(l3), uImpact * 0.45);
        col = mix(col, col * (vec3(1.0) + uImpactColor * 0.5), uImpact * 0.35);
        col *= 1.0 - uImpact * 0.38 * smoothstep(0.28, 0.9, dist);
      }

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
  private haloOn = true;
  private dofOn = true;
  public motionScale = 1;
  private impact = 0;
  private ice = 0;
  private dimSmooth = 0;
  private eyeStrength = 0;
  private readonly tmpShadow = new THREE.Color();
  private readonly tmpLight = new THREE.Color();
  private smoothSat = 1;
  private smoothContrast = 1;
  private readonly tShadow = new THREE.Color();
  private readonly tLight = new THREE.Color();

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
      const dpr = 1; // the real shared ratio is applied by SceneManager.handleResize right after construction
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

  /** A single-frame hit: chromatic split, radial smear, desaturation, vignette pulse (toned down by motionScale). */
  public triggerImpact(strength = 0.8, colorHex = 0xff6a4a): void {
    this.impact = Math.max(this.impact, strength * this.motionScale);
    if (this.finishPass) (this.finishPass.uniforms.uImpactColor.value as THREE.Color).setHex(colorHex);
  }

  public triggerIce(amount = 0.8): void {
    this.ice = Math.max(this.ice, amount * (0.5 + 0.5 * this.motionScale));
  }

  /** Screen-space eye position (uv) for the halo; strength 0 hides it. */
  public setEye(u: number, v: number, strength: number): void {
    if (!this.finishPass) return;
    (this.finishPass.uniforms.uEye.value as THREE.Vector3).set(u, v, strength);
  }

  public setDim(v: number): void {
    this.dimSmooth = v;
  }

  public setQuality(tier: 'high' | 'medium' | 'low'): void {
    this.dofOn = tier === 'high';
    this.haloOn = tier !== 'low';
    this.dprCap = tier === 'high' ? 1.5 : tier === 'medium' ? 1.25 : 1;
    this.bloomOn = tier !== 'low';
    if (this.bloomPass) this.bloomPass.enabled = this.bloomOn;
  }

  public setSize(width: number, height: number, sharedDpr?: number): void {
    if (!this.composer) return;
    const dpr = sharedDpr ?? Math.min(window.devicePixelRatio || 1, this.dprCap);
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

    // Per-phase colour grade: [shadow tone], [light tone], saturation, contrast
    let gS: [number, number, number] = [0.96, 1.0, 1.1];
    let gL: [number, number, number] = [1.06, 1.02, 0.94]; // stop 1: dusk gold highlights over blue shadows
    let gSat = 1.08;
    let gCon = 1.04;
    if (snapshot.phase === 'hub') {
      gS = [1.02, 0.97, 0.92]; gL = [1.1, 1.01, 0.88]; gSat = 1.1; gCon = 1.03;
    } else if (snapshot.phase === 'victory') {
      gS = [1.0, 0.96, 1.0]; gL = [1.12, 1.03, 0.9]; gSat = 1.12; gCon = 1.0;   // peach dawn
    } else if (snapshot.phase === 'farm' || snapshot.phase === 'yule_lad') {
      gS = [0.98, 0.98, 1.04]; gL = [1.09, 1.02, 0.9]; gSat = 1.1; gCon = 1.03;
    } else if (isMidnight) {
      gS = [0.9, 0.99, 1.14]; gL = [0.97, 1.04, 1.1]; gSat = 0.86; gCon = 1.16;  // cold white-blue, contrasty
    } else if (snapshot.stopIndex === 2) {
      gS = [0.92, 0.98, 1.14]; gL = [0.98, 1.02, 1.04]; gSat = 1.0; gCon = 1.05; // deep blue
    } else if (snapshot.stopIndex >= 3) {
      gS = [0.97, 0.97, 1.13]; gL = [0.98, 1.06, 1.05]; gSat = 1.05; gCon = 1.07; // green-violet aurora
    }
    this.tShadow.setRGB(gS[0], gS[1], gS[2]);
    this.tLight.setRGB(gL[0], gL[1], gL[2]);

    const k = 1 - Math.exp(-dt * 4.5);
    const kg = 1 - Math.exp(-dt * 1.6);
    const sh = this.finishPass.uniforms.uShadowTone.value as THREE.Color;
    const li = this.finishPass.uniforms.uLightTone.value as THREE.Color;
    sh.lerp(this.tShadow, kg);
    li.lerp(this.tLight, kg);
    this.smoothSat += (gSat - this.smoothSat) * kg;
    this.smoothContrast += (gCon - this.smoothContrast) * kg;
    this.finishPass.uniforms.uSat.value = this.smoothSat;
    this.finishPass.uniforms.uContrast.value = this.smoothContrast;
    this.impact = Math.max(0, this.impact - dt * 3.4);
    this.ice = Math.max(0, this.ice - dt * 0.35);
    this.finishPass.uniforms.uImpact.value = this.impact;
    this.finishPass.uniforms.uIce.value = this.ice;
    this.finishPass.uniforms.uDim.value = this.dimSmooth;
    this.finishPass.uniforms.uDof.value =
      this.dofOn && snapshot.phase !== 'hub' && snapshot.phase !== 'yule_lad' ? 1 : 0;
    this.finishPass.uniforms.uHalo.value = this.haloOn ? 1 : 0;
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
