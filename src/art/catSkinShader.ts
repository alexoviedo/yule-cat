import * as THREE from 'three';

/**
 * GLSL ES 1.00 GPU multi-bone 2D skinning shaders (WebGL1 + WebGL2 + Xbox Edge compatible).
 * Eliminates rigid cutout joints and rubbery wobble by deforming unbroken oil-painted
 * anatomy meshes smoothly along real biomechanical bone chains & analytical 2-bone IK limbs.
 */

/**
 * 7-Bone Continuous Spine + Tail Skinning Shader for body_continuous.png:
 * Bones span left-to-right across the mesh:
 *   0: Chest/Neck socket
 *   1: Front Shoulders (with muscular scapula roll lift!)
 *   2: Mid Ribcage
 *   3: Lumbar Flexion Spine
 *   4: Pelvis / Haunches
 *   5: Tail Mid
 *   6: Tail Tip
 */
export function createSpineSkinMaterial(texture: THREE.Texture): THREE.ShaderMaterial {
  const restX = new Float32Array(7);
  const restY = new Float32Array(7);
  const bonePos = Array.from({ length: 7 }, () => new THREE.Vector2());
  const boneAng = new Float32Array(7);

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: texture },
      uRestX: { value: restX },
      uRestY: { value: restY },
      uBonePos: { value: bonePos },
      uBoneAng: { value: boneAng },
      uScapulaLift: { value: 0.0 },
      uBreath: { value: 0.0 }
    },
    vertexShader: `
      uniform float uRestX[7];
      uniform float uRestY[7];
      uniform vec2 uBonePos[7];
      uniform float uBoneAng[7];
      uniform float uScapulaLift;
      uniform float uBreath;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        float x = position.x;
        float y = position.y;

        // Smooth Gaussian-like piecewise blend across the 7 spine+tail bones
        // Find surrounding bone segment along rest X
        vec2 spineP = uBonePos[0];
        float spineA = uBoneAng[0];
        float rY = uRestY[0];

        if (x <= uRestX[0]) {
          float dx = x - uRestX[0];
          float c = cos(uBoneAng[0]);
          float s = sin(uBoneAng[0]);
          spineP = uBonePos[0] + vec2(dx * c, dx * s);
          spineA = uBoneAng[0];
          rY = uRestY[0];
        } else if (x >= uRestX[6]) {
          float dx = x - uRestX[6];
          float c = cos(uBoneAng[6]);
          float s = sin(uBoneAng[6]);
          spineP = uBonePos[6] + vec2(dx * c, dx * s);
          spineA = uBoneAng[6];
          rY = uRestY[6];
        } else {
          // Interpolate smoothly across segments 0..5
          for (int i = 0; i < 6; i++) {
            if (x >= uRestX[i] && x <= uRestX[i + 1]) {
              float t = clamp((x - uRestX[i]) / max(0.0001, uRestX[i + 1] - uRestX[i]), 0.0, 1.0);
              // Smoothstep tangent blending avoids sharp creases at bone joints!
              float st = t * t * (3.0 - 2.0 * t);
              spineP = mix(uBonePos[i], uBonePos[i + 1], t);
              spineA = mix(uBoneAng[i], uBoneAng[i + 1], st);
              rY = mix(uRestY[i], uRestY[i + 1], t);
            }
          }
        }

        // Local perpendicular offset from the spine centerline
        float localY = y - rY;

        // Realistic muscular scapula (shoulder blade) roll above spine when front paws bear weight
        float shoulderZone = exp(-pow((uv.x - 0.24) * 7.5, 2.0)) * smoothstep(0.42, 0.92, uv.y);
        localY += uScapulaLift * shoulderZone;

        // Subtle ribcage breath expansion
        float chestZone = exp(-pow((uv.x - 0.34) * 5.0, 2.0));
        localY *= (1.0 + uBreath * chestZone);

        // Rotate perpendicular offset cleanly by the local spine tangent angle
        float c = cos(spineA);
        float s = sin(spineA);
        vec2 worldXY = spineP + vec2(-localY * s, localY * c);

        gl_Position = projectionMatrix * modelViewMatrix * vec4(worldXY, position.z, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec2 vUv;
      void main() {
        vec4 col = texture2D(uMap, vUv);
        if (col.a < 0.02) discard;
        gl_FragColor = col;
      }
    `
  });
}

/**
 * Continuous 3-Bone Smooth IK Leg Skinning Shader for leg_front_skin.png & leg_hind_skin.png:
 * Deforms a full-length furry limb cleanly along a C1-smooth spline through exact analytical
 * 2-bone IK joints: Shoulder/Hip (uJ0) -> Elbow/Hock (uJ1) -> Ankle/Paw (uJ2)!
 * Zero cutout seams, zero elbow cracks, and exact snow-locked paw contact!
 */
export function createIKLegSkinMaterial(
  texture: THREE.Texture,
  tintHex = 0xffffff
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: texture },
      uTint: { value: new THREE.Color(tintHex) },
      uJ0: { value: new THREE.Vector2(0, 3.0) },
      uJ1: { value: new THREE.Vector2(0, 1.5) },
      uJ2: { value: new THREE.Vector2(0, 0.0) },
      uPawRot: { value: 0.0 },
      uWidthScale: { value: 1.0 }
    },
    vertexShader: `
      uniform vec2 uJ0;
      uniform vec2 uJ1;
      uniform vec2 uJ2;
      uniform float uPawRot;
      uniform float uWidthScale;
      varying vec2 vUv;

      // Evaluates a smooth C1 rounded-elbow path from uJ0 (t=0) through uJ1 (t=0.5) to uJ2 (t=1.0)
      vec2 evalLegPath(float t) {
        // Blend between sharp polyline and quadratic Bezier so the elbow/knee stays crisp yet organic!
        vec2 poly = t < 0.5
          ? mix(uJ0, uJ1, t * 2.0)
          : mix(uJ1, uJ2, (t - 0.5) * 2.0);
        float it = 1.0 - t;
        vec2 bez = it * it * uJ0 + 2.0 * it * t * uJ1 + t * t * uJ2;
        // Localized smooth fillet right around the elbow/hock (t ~ 0.5)
        float elbowFillet = exp(-pow((t - 0.5) * 5.2, 2.0)) * 0.55;
        return mix(poly, bez, elbowFillet);
      }

      void main() {
        vUv = uv;
        // uv.y = 1.0 is top of shoulder/haunch (t=0), uv.y = 0.0 is paw sole (t=1)
        float t = clamp(1.0 - uv.y, 0.0, 1.0);

        // Smooth continuous leg path from shoulder (t=0) through elbow (t=0.5) to paw sole (t=1.0),
        // with gentle smoothstep wrist flexion along bottom 20% (zero sharp pinch!)
        vec2 center = evalLegPath(t);
        vec2 pAhead = evalLegPath(min(1.0, t + 0.035));
        vec2 pBehind = evalLegPath(max(0.0, t - 0.035));
        vec2 tangent = normalize(pAhead - pBehind + vec2(0.0, -0.0001));

        float wristMask = smoothstep(0.78, 1.0, t);
        float wRot = uPawRot * 0.55 * wristMask;
        float cw = cos(wRot);
        float sw = sin(wRot);
        tangent = vec2(tangent.x * cw - tangent.y * sw, tangent.x * sw + tangent.y * cw);

        // Right-hand perpendicular normal to downward leg tangent
        vec2 perp = vec2(-tangent.y, tangent.x);

        vec2 worldXY = center + perp * (position.x * uWidthScale);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(worldXY, position.z, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      varying vec2 vUv;
      void main() {
        vec4 col = texture2D(uMap, vUv);
        if (col.a < 0.02) discard;
        gl_FragColor = vec4(col.rgb * uTint, col.a);
      }
    `
  });
}

/**
 * Multi-Bone Animated Front-Facing Midnight Charge Shader for cat_charge.png:
 * Drives alternating lunging massive forepaws, heaving hunched shoulders, predatory roll,
 * roaring jaw opening, and driving hind paws as the Cat charges STRAIGHT toward the camera!
 */
export function createFrontChargeSkinMaterial(texture: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: texture },
      uCycle: { value: 0.0 },
      uRoar: { value: 0.0 },
      uTime: { value: 0.0 }
    },
    vertexShader: `
      uniform float uCycle;
      uniform float uRoar;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;

        // Alternating bounding gallop phases for Left & Right massive forepaws!
        float phaseL = uCycle;
        float phaseR = uCycle + 3.14159;

        float liftL = max(0.0, sin(phaseL));
        float lungeL = cos(phaseL);
        float liftR = max(0.0, sin(phaseR));
        float lungeR = cos(phaseR);

        // Smooth Gaussian spatial masks matching cat_charge.png anatomy:
        // Left massive paw & foreleg: uv ~ (0.19, 0.25)
        float maskPawL = exp(-pow((uv.x - 0.19) * 4.4, 2.0) - pow((uv.y - 0.26) * 3.8, 2.0));
        // Right massive paw & foreleg: uv ~ (0.81, 0.25)
        float maskPawR = exp(-pow((uv.x - 0.81) * 4.4, 2.0) - pow((uv.y - 0.26) * 3.8, 2.0));
        // Hunched shoulders & head: uv ~ (0.50, 0.64)
        float maskHead = exp(-pow((uv.x - 0.50) * 2.8, 2.0) - pow((uv.y - 0.64) * 3.0, 2.0));
        // Lower jaw region: uv ~ (0.50, 0.34)
        float maskJaw = exp(-pow((uv.x - 0.50) * 9.0, 2.0) - pow((uv.y - 0.34) * 9.5, 2.0));
        // Driving rear paws under belly: uv ~ (0.48, 0.14)
        float maskRear = exp(-pow((uv.x - 0.48) * 5.0, 2.0) - pow((uv.y - 0.14) * 6.5, 2.0));

        // Left & Right paw bounding reach (up & slightly outward/forward toward camera on reach, heavy plant on strike!)
        pos.y += maskPawL * (liftL * 0.95 - 0.18);
        pos.x += maskPawL * (-lungeL * 0.36);
        pos.z += maskPawL * (liftL * 1.15);

        pos.y += maskPawR * (liftR * 0.95 - 0.18);
        pos.x += maskPawR * (lungeR * 0.36);
        pos.z += maskPawR * (liftR * 1.15);

        // Powerful double-beat feline bounding chest/head heave + shoulder roll!
        float boundHeave = sin(uCycle * 2.0) * 0.34;
        float roll = sin(uCycle) * 0.085;
        pos.y += maskHead * boundHeave;
        pos.x += (uv.y - 0.5) * roll * 3.2;
        pos.y += -(uv.x - 0.5) * roll * 2.4;

        // Roaring lower jaw drop during Bite / Gust / Frenzy!
        pos.y -= maskJaw * (0.28 + uRoar * 0.48 + sin(uTime * 11.0) * 0.06);

        // Driving hind legs pushing off snow behind chest
        pos.y += maskRear * (sin(uCycle * 2.0 + 1.4) * 0.38);

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec2 vUv;
      void main() {
        vec4 col = texture2D(uMap, vUv);
        if (col.a < 0.02) discard;
        // Soft ground snow-mist feather on very bottom 8%
        float mist = smoothstep(0.0, 0.09, vUv.y);
        gl_FragColor = vec4(col.rgb, col.a * (0.35 + 0.65 * mist));
      }
    `
  });
}
