import * as THREE from 'three';

/**
 * GLSL ES 1.00 compatible Sprite Atlas shader (WebGL1 + WebGL2 + Xbox Edge safe).
 * Renders fixed-grid top-to-bottom packed sprite atlases with zero neighbor-cell bleeding
 * and premultiplied-alpha-safe crossfading between two clips.
 */
export function createCatAtlasMaterial(
  atlasA: THREE.Texture,
  cols: number,
  rows: number,
  atlasB?: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uAtlasA: { value: atlasA },
      uAtlasB: { value: atlasB ?? atlasA },
      uColsA: { value: cols },
      uRowsA: { value: rows },
      uColsB: { value: cols },
      uRowsB: { value: rows },
      uFrameA: { value: 0.0 },
      uFrameB: { value: 0.0 },
      uClipBlend: { value: 0.0 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uOpacity: { value: 1.0 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlasA;
      uniform sampler2D uAtlasB;
      uniform float uColsA;
      uniform float uRowsA;
      uniform float uColsB;
      uniform float uRowsB;
      uniform float uFrameA;
      uniform float uFrameB;
      uniform float uClipBlend;
      uniform vec3 uTint;
      uniform float uOpacity;
      varying vec2 vUv;

      vec2 sampleAtlasUv(vec2 localUv, float frameIdx, float cols, float rows) {
        // Integer cell maths that survives GPUs whose mod()/divide are slightly inexact
        // (an inexact mod() picked a cell past the last column, which blinked the Cat out).
        float idx = floor(frameIdx + 0.5);
        float row = floor((idx + 0.5) / cols);
        float col = idx - row * cols;
        float flippedRow = (rows - 1.0) - row;
        vec2 inset = vec2(
          clamp(localUv.x, 0.003, 0.997),
          clamp(localUv.y, 0.004, 0.996)
        );
        return vec2(
          (col + inset.x) / cols,
          (flippedRow + inset.y) / rows
        );
      }

      void main() {
        vec2 uvA = sampleAtlasUv(vUv, uFrameA, uColsA, uRowsA);
        vec4 colA = texture2D(uAtlasA, uvA);

        vec4 outCol = colA;
        if (uClipBlend > 0.001) {
          float t = clamp(uClipBlend, 0.0, 1.0);
          vec2 uvB = sampleAtlasUv(vUv, uFrameB, uColsB, uRowsB);
          vec4 colB = texture2D(uAtlasB, uvB);
          float outA = mix(colA.a, colB.a, t);
          vec3 premul = colA.rgb * colA.a * (1.0 - t) + colB.rgb * colB.a * t;
          vec3 outRgb = outA > 0.001 ? premul / outA : vec3(0.0);
          outCol = vec4(outRgb, outA);
        }

        if (outCol.a < 0.015) discard;

        gl_FragColor = vec4(outCol.rgb * uTint, outCol.a * uOpacity);
        #include <colorspace_fragment>
      }
    `
  });
}
