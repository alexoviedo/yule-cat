import * as THREE from 'three';

/**
 * GLSL ES 1.00 compatible shaders (WebGL1 + WebGL2 + Xbox Edge safe).
 */

/**
 * Drifting painterly snow mist ribbon that blends seamlessly around the Cat's legs
 * and farmhouse base like billowing gouache storm clouds.
 */
export function createScrollingMistMaterial(
  texture: THREE.Texture,
  opacity: number,
  speed: number,
  tintHex = 0x9ab7cb
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMap: { value: texture },
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uOpacity: { value: opacity },
      uTint: { value: new THREE.Color(tintHex) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uSpeed;
      uniform float uOpacity;
      uniform vec3 uTint;
      varying vec2 vUv;

      void main() {
        // No fract() on the per-pixel coordinate: it makes the sampler's derivatives spike at the wrap,
        // which draws a thin sweeping vertical line. Wrap only the time offset; the texture repeats.
        float o1 = fract(uTime * uSpeed);
        float o2 = fract(uTime * uSpeed * 0.55);
        vec2 uv1 = vec2(vUv.x + o1, vUv.y);
        vec2 uv2 = vec2(vUv.x * 1.35 - o2, clamp(vUv.y + sin(uTime * 0.45 + vUv.x * 4.5) * 0.035, 0.0, 1.0));
        vec4 s1 = texture2D(uMap, uv1);
        vec4 s2 = texture2D(uMap, uv2);
        float a = clamp((s1.a * 0.65 + s2.a * 0.55) * uOpacity, 0.0, 1.0);
        float edgeFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.68, vUv.y);
        gl_FragColor = vec4(uTint * (0.86 + 0.22 * s1.r), a * edgeFade);
      }
    `
  });
}

/**
 * Organic 2.5D painterly mesh-deformation shader for the colossal Yule Cat:
 * - Smoothly crossfades between Stride A and Stride B painted plates (no choppy snaps)
 * - Deforms spine, breathing chest, stepping legs, and windswept shaggy tail in vertex shader
 * - Softly fades the bottom paws into snowy valley mist so the Cat feels grounded in the storm!
 */
export function createCatDeformMaterial(
  texA: THREE.Texture,
  texB: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTexA: { value: texA },
      uTexB: { value: texB },
      uBlend: { value: 0.0 },
      uTime: { value: 0.0 },
      uStride: { value: 0.0 },
      uCrouch: { value: 0.0 },
      uInhale: { value: 0.0 },
      uMistLevel: { value: 0.22 },
      uOpacity: { value: 1.0 },
      uMistColor: { value: new THREE.Color(0x5d798d) }
    },
    vertexShader: `
      uniform float uTime;
      uniform float uStride;
      uniform float uCrouch;
      uniform float uInhale;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;

        // 1. Muscular feline spine wave propagating from head (left, uv.x ~ 0.15) to haunches (right, uv.x ~ 0.85)
        float bodyMask = smoothstep(0.08, 0.25, uv.x) * smoothstep(0.95, 0.72, uv.x);
        float upperMask = smoothstep(0.28, 0.62, uv.y);
        float spineWave = sin(uStride * 2.0 - uv.x * 5.2) * 0.14 * bodyMask * upperMask;

        // 2. Deep breathing / Gust inhale ribcage heave
        float chestMask = exp(-pow((uv.x - 0.36) * 4.2, 2.0)) * smoothstep(0.25, 0.75, uv.y);
        float breath = (sin(uTime * 2.4) * 0.06 + uInhale * 0.26) * chestMask;

        // 3. Organic stepping motion on lower legs (uv.y < 0.38)
        float legMask = smoothstep(0.42, 0.12, uv.y) * smoothstep(0.08, 0.22, uv.x) * smoothstep(0.84, 0.68, uv.x);
        float legSwing = sin(uStride + uv.x * 9.5) * 0.24 * legMask;
        float legLift = max(0.0, cos(uStride + uv.x * 9.5)) * 0.14 * legMask;

        // 4. Windswept shaggy tail undulation (far right, uv.x > 0.74)
        float tailMask = smoothstep(0.70, 0.96, uv.x);
        float tailSway = sin(uTime * 3.1 + uv.y * 4.0) * 0.22 * tailMask;

        // 5. Pounce crouch compression
        float crouchDrop = -uCrouch * 0.85 * upperMask;

        pos.x += legSwing + breath * 0.35;
        pos.y += spineWave + breath + legLift + tailSway + crouchDrop;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTexA;
      uniform sampler2D uTexB;
      uniform float uBlend;
      uniform float uMistLevel;
      uniform float uOpacity;
      uniform vec3 uMistColor;
      varying vec2 vUv;

      void main() {
        vec4 ca = texture2D(uTexA, vUv);
        vec4 cb = texture2D(uTexB, vUv);
        vec4 col = mix(ca, cb, uBlend);

        // Premultiply-safe alpha check
        if (col.a < 0.02) discard;

        // Soft valley snow-mist blending around paws & lower coat (matches Reference Image 1!)
        float mistFactor = smoothstep(uMistLevel, 0.02, vUv.y) * 0.58;
        vec3 finalRgb = mix(col.rgb, uMistColor, mistFactor);

        // Cool atmospheric storm grading while preserving the warm glowing amber eye!
        float warmth = clamp((col.r - col.b) * 2.2, 0.0, 1.0);
        finalRgb = mix(finalRgb * vec3(0.92, 0.97, 1.03), col.rgb * vec3(1.12, 1.06, 0.94), warmth);

        gl_FragColor = vec4(finalRgb, col.a * uOpacity);
      }
    `
  });
}

/**
 * Subtle organic motion shader for single-plate painted Cat states (Lunge & Midnight Charge):
 * fur ripple, powerful lunging heave, and snowy mist grounding.
 */
export function createSinglePlateDeformMaterial(
  tex: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTex: { value: tex },
      uTime: { value: 0.0 },
      uStride: { value: 0.0 },
      uIntensity: { value: 1.0 },
      uOpacity: { value: 1.0 },
      uMistColor: { value: new THREE.Color(0x5d798d) }
    },
    vertexShader: `
      uniform float uTime;
      uniform float uStride;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float edgeRipple = sin(uTime * 7.5 + uv.x * 10.0 + uv.y * 6.0) * 0.06 * uIntensity;
        float heave = sin(uStride * 2.4) * 0.16 * uIntensity * smoothstep(0.15, 0.85, uv.y);
        pos.x += edgeRipple;
        pos.y += heave + edgeRipple * 0.5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      uniform float uOpacity;
      uniform vec3 uMistColor;
      varying vec2 vUv;

      void main() {
        vec4 col = texture2D(uTex, vUv);
        if (col.a < 0.02) discard;
        float mist = smoothstep(0.18, 0.0, vUv.y) * 0.45;
        float warmth = clamp((col.r - col.b) * 2.4, 0.0, 1.0);
        vec3 rgb = mix(mix(col.rgb, uMistColor, mist), col.rgb * vec3(1.15, 1.06, 0.92), warmth);
        gl_FragColor = vec4(rgb, col.a * uOpacity);
      }
    `
  });
}

/**
 * Shimmering Icelandic Aurora Borealis (Northern Lights) sky ribbon.
 * Pure procedural GLSL ES 1.00 — slow undulating emerald-teal & glacial-cyan curtains.
 */
export function createAuroraMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0.0 },
      uIntensity: { value: 0.32 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        float x = vUv.x * 6.28318;
        float y = vUv.y;

        // Twin drifting aurora curtain waves
        float wave1 = sin(x * 1.6 + uTime * 0.18 + sin(x * 0.7 - uTime * 0.11) * 1.4);
        float wave2 = sin(x * 2.7 - uTime * 0.24 + cos(x * 1.1 + uTime * 0.09) * 1.2);
        float ridge1 = 0.46 + wave1 * 0.14;
        float ridge2 = 0.62 + wave2 * 0.11;

        // Vertical curtain streaks tapering softly upward
        float band1 = exp(-pow((y - ridge1) * 6.5, 2.0)) * smoothstep(ridge1 - 0.14, ridge1 + 0.03, y);
        float band2 = exp(-pow((y - ridge2) * 7.5, 2.0)) * smoothstep(ridge2 - 0.12, ridge2 + 0.03, y);

        float rays = 0.65 + 0.35 * sin(x * 14.0 + uTime * 0.55 + wave1 * 2.5);
        float rays2 = 0.65 + 0.35 * sin(x * 21.0 - uTime * 0.42 + wave2 * 2.2);

        float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float topFade = smoothstep(1.0, 0.72, y) * smoothstep(0.08, 0.32, y);

        vec3 emerald = vec3(0.22, 0.82, 0.68);
        vec3 glacial = vec3(0.32, 0.64, 0.88);
        vec3 violet = vec3(0.46, 0.36, 0.78);

        vec3 col1 = mix(emerald, glacial, smoothstep(ridge1, ridge1 + 0.28, y));
        vec3 col2 = mix(glacial, violet, smoothstep(ridge2, ridge2 + 0.25, y));

        vec3 rgb = col1 * band1 * rays + col2 * band2 * rays2 * 0.72;
        float alpha = clamp((band1 * rays + band2 * rays2 * 0.65) * edgeFade * topFade * uIntensity, 0.0, 0.65);

        gl_FragColor = vec4(rgb, alpha);
      }
    `
  });
}

/**
 * Soft angled volumetric moonlight shafts cutting through the snowy valley air.
 */
export function createMoonbeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.11 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        // Diagonal shafts slanting down-left like winter moonlight through clouds
        float slant = vUv.x * 5.0 + vUv.y * 1.45;
        float shaftA = pow(0.5 + 0.5 * sin(slant * 3.14159 + uTime * 0.14), 4.0);
        float shaftB = pow(0.5 + 0.5 * sin(slant * 5.2 - uTime * 0.09 + 1.3), 5.0);
        float vFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        float hFade = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        float a = (shaftA * 0.65 + shaftB * 0.45) * vFade * hFade * uOpacity;
        gl_FragColor = vec4(vec3(0.68, 0.84, 0.98), a);
      }
    `
  });
}

/**
 * GPU vertex-wave wind-sway material for trees, birch branches, winter grass, and drying racks.
 * Strictly pinned at uv.y = 0 so bases NEVER lift or slide off the snow!
 */
export function createWindSwayMaterial(
  tex: THREE.Texture,
  tintHex = 0xffffff,
  swayAmp = 0.18,
  phase = 0.0
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: tex },
      uTint: { value: new THREE.Color(tintHex) },
      uAuroraColor: { value: new THREE.Color(0x88c8d8) },
      uAuroraWeight: { value: 0.16 },
      uWarmGlow: { value: 0.0 },
      uFade: { value: 1.0 },
      uTime: { value: 0.0 },
      uWind: { value: 0.35 },
      uSwayAmp: { value: swayAmp },
      uPhase: { value: phase }
    },
    vertexShader: `
      uniform float uTime;
      uniform float uWind;
      uniform float uSwayAmp;
      uniform float uPhase;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        // Rooted firmly at base (uv.y <= 0.08 has ZERO displacement)
        float flex = pow(smoothstep(0.08, 1.0, uv.y), 1.6);
        float gust = sin(uTime * (1.8 + uWind * 1.9) + uPhase + uv.y * 2.2)
                   + 0.4 * sin(uTime * 3.7 + uPhase * 1.7 + uv.x * 3.0);
        // Lean slightly leftward with the blowing snowstorm + organic flutter
        pos.x += (gust * 0.65 - uWind * 0.55) * uSwayAmp * flex;
        pos.y -= abs(gust) * uSwayAmp * 0.08 * flex;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      uniform vec3 uAuroraColor;
      uniform float uAuroraWeight;
      uniform float uWarmGlow;
      uniform float uFade;
      varying vec2 vUv;

      void main() {
        vec4 col = texture2D(uMap, vUv);
        if (col.a < 0.02) discard;
        vec3 rgb = col.rgb * uTint;
        // Upper branches & snow-dusted tips catch live Aurora + moonlight wash
        float topCatch = smoothstep(0.28, 0.95, vUv.y);
        rgb += uAuroraColor * topCatch * uAuroraWeight * 0.32;
        // Lower trunks/boughs catch warm golden glow from nearby cottages & lanterns
        float warmCatch = smoothstep(0.85, 0.12, vUv.y) * uWarmGlow;
        rgb += vec3(1.0, 0.72, 0.34) * warmCatch * 0.38;
        gl_FragColor = vec4(rgb, col.a * uFade);
      }
    `
  });
}

/**
 * 2.5D Rim-Lit Sprite shader for Sigga: preserves her bright hand-painted red coat & pompom
 * while catching both cool Aurora/Moonlight top-fill and dynamic golden-amber rim light from
 * nearby cottages, lanterns, farmhouse windows, and the chasing Yule Cat's glowing eyes!
 */
export function createRimLitSpriteMaterial(tex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: tex },
      uOpacity: { value: 1.0 },
      uRimColor: { value: new THREE.Color(0xffca58) },
      uRimIntensity: { value: 0.24 },
      uRimSide: { value: 1.0 },
      uAuroraColor: { value: new THREE.Color(0x90d6e8) },
      uAuroraFill: { value: 0.16 },
      uTint: { value: new THREE.Color(1, 1, 1) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uOpacity;
      uniform vec3 uRimColor;
      uniform float uRimIntensity;
      uniform float uRimSide;
      uniform vec3 uAuroraColor;
      uniform float uAuroraFill;
      uniform vec3 uTint;
      varying vec2 vUv;

      void main() {
        vec4 col = texture2D(uMap, vUv);
        if (col.a < 0.02) discard;
        col.rgb *= uTint;

        // 2-tap silhouette edge detector along warm light direction
        vec2 offset = vec2(uRimSide * 0.018, 0.012);
        float neighborA = texture2D(uMap, clamp(vUv + offset, 0.0, 1.0)).a;
        float rim = clamp(col.a - neighborA, 0.0, 1.0) * smoothstep(0.08, 0.55, vUv.y);

        // Soft directional warm wash across the lit half of the sprite
        float wash = smoothstep(0.15, 0.92, uRimSide > 0.0 ? vUv.x : (1.0 - vUv.x)) * 0.18;
        // Crisp cool moonlight / aurora sheen on the top of cap & shoulders
        float topSheen = smoothstep(0.55, 0.95, vUv.y) * uAuroraFill * 0.22;
        vec3 lit = col.rgb + uRimColor * (rim * 0.92 + wash) * uRimIntensity + uAuroraColor * topSheen;

        gl_FragColor = vec4(lit, col.a * uOpacity);
      }
    `
  });
}

/**
 * Warm peach-gold Christmas Eve twilight horizon glow (echoing Reference Image 2!).
 * Sits low behind the distant mountains on Stop 1 and softly fades as midnight approaches.
 */
export function createTwilightHorizonMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0.42 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        // Warm peach-gold sunset band hugging the horizon, tapering softly into cobalt sky
        float vBand = exp(-pow((vUv.y - 0.16) * 3.8, 2.0));
        float hBand = smoothstep(0.0, 0.28, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
        vec3 peach = vec3(1.0, 0.68, 0.38);
        vec3 gold = vec3(0.95, 0.82, 0.55);
        vec3 col = mix(peach, gold, smoothstep(0.05, 0.45, vUv.y));
        gl_FragColor = vec4(col, vBand * hBand * uOpacity);
      }
    `
  });
}

