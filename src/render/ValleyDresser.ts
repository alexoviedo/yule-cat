import * as THREE from 'three';
import type { PaintedAssets, ValleyTextures } from '../art/assetLoader';
import { createWindSwayMaterial } from '../art/shaders';
import { zToRenderOrder } from './depthOrder';

type ValleyAssetKey = keyof ValleyTextures;

const SWAY_AMPLITUDE: Partial<Record<ValleyAssetKey, number>> = {
  pineA: 0.24,
  pineB: 0.26,
  birch: 0.32,
  grass: 0.16,
  dryingRack: 0.09,
  lanternPost: 0.07
};

interface PropSpec {
  asset: ValleyAssetKey;
  tex?: THREE.Texture; // painted override (the newer single-tree set, lantern and cairn)
  dx: number;       // Offset relative to vignette center X
  z: number;        // Ground depth band (negative = background meadow/verge, positive = foreground edge)
  w: number;        // World width
  h: number;        // World height
  sinkY?: number;   // Embed slightly into y=0 snow surface for rock-solid grounding
  flipX?: boolean;
  tint?: number;
  shadowScale?: number;
  warmPool?: { dx: number; dz: number; w: number; h: number; opacity?: number };
  chimney?: { dx: number; y: number };
  lanternFlicker?: boolean;
}

interface VignetteBlueprint {
  name: string;
  span: number;
  props: PropSpec[];
}

interface SmokePuff {
  mesh: THREE.Mesh;
  originX: number;
  originY: number;
  originZ: number;
  phase: number;
  speed: number;
}

export interface ValleyLightSource {
  x: number;
  y: number;
  z: number;
  color: number;
  intensity: number;
  distance: number;
  phase: number;
}

interface ActiveVignette {
  centerX: number;
  span: number;
  group: THREE.Group;
  flickerMeshes: Array<{ mesh: THREE.Mesh; baseOpacity: number; phase: number }>;
  smokePuffs: SmokePuff[];
  swayMaterials: Array<{ mat: THREE.ShaderMaterial; worldX: number; fg: boolean; tallFg: boolean; halfW: number }>;
  warmLightXs: number[];
  lightSources: ValleyLightSource[];
}

/**
 * 6 curated, non-repeating Icelandic Christmas Eve valley vignettes:
 * Every structure & prop is zero-bottom-trimmed with a snow-drift skirt, embedded slightly
 * into the snow surface (`sinkY`), paired with a dark contact occlusion shadow, warm snow-spill
 * light pools, flickering roadside lanterns, and curling chimney smoke!
 */
const VIGNETTE_LIBRARY: VignetteBlueprint[] = [
  {
    name: 'Timber Homestead',
    span: 32,
    props: [
      { asset: 'pineA', dx: -9.2, z: -13.2, w: 6.2, h: 6.2, sinkY: 0.14, tint: 0xd0dfe8 },
      { asset: 'birch', dx: 6.4, z: -12.4, w: 3.4, h: 5.0, sinkY: 0.12, tint: 0xd4e2ec },
      {
        asset: 'farmhouse',
        dx: -1.8,
        z: -9.8,
        w: 7.4,
        h: 5.2,
        sinkY: 0.16,
        shadowScale: 1.05,
        warmPool: { dx: 0.2, dz: 1.05, w: 6.4, h: 2.5, opacity: 0.78 },
        chimney: { dx: 0.85, y: 4.85 }
      },
      { asset: 'dryingRack', dx: 4.6, z: -8.9, w: 3.0, h: 2.35, sinkY: 0.12 },
      { asset: 'bgFence', dx: -7.8, z: -8.3, w: 4.8, h: 1.5, sinkY: 0.1 },
      { asset: 'grass', dx: -5.4, z: -8.1, w: 2.1, h: 1.0, sinkY: 0.08 },
      { asset: 'grass', dx: 2.4, z: -8.4, w: 1.9, h: 0.9, sinkY: 0.08, flipX: true },
      {
        asset: 'lanternPost',
        dx: 9.8,
        z: -4.2,
        w: 1.45,
        h: 2.75,
        sinkY: 0.1,
        warmPool: { dx: 0.35, dz: 0.35, w: 3.6, h: 1.5, opacity: 0.68 },
        lanternFlicker: true
      },
      { asset: 'boulder', dx: -11.5, z: -4.8, w: 2.4, h: 1.45, sinkY: 0.14 },
      // Foreground roadside verge (passes in front of Sigga & Cat!)
      { asset: 'bgFence', dx: -6.2, z: 2.55, w: 4.8, h: 1.55, sinkY: 0.16, tint: 0x7c93a6 },
      { asset: 'grass', dx: -3.2, z: 2.75, w: 2.3, h: 1.1, sinkY: 0.14, tint: 0x859db0 },
      {
        asset: 'lanternPost',
        dx: 4.8,
        z: 3.35,
        w: 1.55,
        h: 2.95,
        sinkY: 0.16,
        flipX: true,
        tint: 0xa6bccd,
        warmPool: { dx: -0.35, dz: 0.35, w: 3.2, h: 1.3, opacity: 0.45 },
        lanternFlicker: true
      },
      { asset: 'pineA', dx: 12.2, z: 4.9, w: 5.6, h: 5.8, sinkY: 0.25, tint: 0x5c7386 }
    ]
  },
  {
    name: 'Turf-Roof Baðstofa Hamlet',
    span: 30,
    props: [
      { asset: 'pineB', dx: 5.8, z: -13.0, w: 5.6, h: 6.4, sinkY: 0.15, tint: 0xcbdce6 },
      { asset: 'pineA', dx: -7.6, z: -13.6, w: 5.8, h: 5.8, sinkY: 0.15, flipX: true, tint: 0xc5d6e2 },
      {
        asset: 'turfCottage',
        dx: -0.6,
        z: -9.2,
        w: 7.8,
        h: 4.5,
        sinkY: 0.18,
        shadowScale: 1.1,
        warmPool: { dx: -0.4, dz: 1.1, w: 6.8, h: 2.4, opacity: 0.74 },
        chimney: { dx: 1.15, y: 4.1 }
      },
      { asset: 'bgFence', dx: 6.4, z: -8.2, w: 4.6, h: 1.45, sinkY: 0.1, flipX: true },
      { asset: 'cairn', dx: -7.4, z: -4.6, w: 1.5, h: 1.75, sinkY: 0.12 },
      { asset: 'grass', dx: -6.1, z: -4.4, w: 1.8, h: 0.85, sinkY: 0.08 },
      { asset: 'boulder', dx: 8.6, z: -5.4, w: 2.6, h: 1.55, sinkY: 0.15, flipX: true },
      // Foreground roadside verge
      { asset: 'boulder', dx: -8.4, z: 2.75, w: 2.5, h: 1.45, sinkY: 0.2, tint: 0x768fa3 },
      { asset: 'cairn', dx: 0.8, z: 2.9, w: 1.55, h: 1.85, sinkY: 0.16, tint: 0x7e96a8 },
      { asset: 'grass', dx: 4.2, z: 2.55, w: 2.1, h: 0.95, sinkY: 0.12, tint: 0x859db0 },
      { asset: 'birch', dx: 10.6, z: 4.45, w: 3.4, h: 5.1, sinkY: 0.22, flipX: true, tint: 0x678094 }
    ]
  },
  {
    name: 'Weathered Hay Barn & Woodyard',
    span: 32,
    props: [
      { asset: 'birch', dx: -7.4, z: -12.6, w: 3.6, h: 5.3, sinkY: 0.12, tint: 0xd0dfe8 },
      { asset: 'pineB', dx: 8.2, z: -12.8, w: 5.4, h: 6.1, sinkY: 0.14, flipX: true, tint: 0xcadbe6 },
      {
        asset: 'hayBarn',
        dx: 0.4,
        z: -10.2,
        w: 6.8,
        h: 5.7,
        sinkY: 0.16,
        shadowScale: 1.05,
        warmPool: { dx: 0.8, dz: 1.1, w: 5.2, h: 2.2, opacity: 0.66 }
      },
      { asset: 'dryingRack', dx: -5.6, z: -8.8, w: 2.8, h: 2.2, sinkY: 0.12, flipX: true },
      { asset: 'bgFence', dx: 6.6, z: -8.5, w: 4.5, h: 1.45, sinkY: 0.1 },
      {
        asset: 'lanternPost',
        dx: -9.6,
        z: -4.1,
        w: 1.45,
        h: 2.75,
        sinkY: 0.1,
        flipX: true,
        warmPool: { dx: -0.35, dz: 0.35, w: 3.6, h: 1.5, opacity: 0.68 },
        lanternFlicker: true
      },
      { asset: 'boulder', dx: 5.2, z: -4.6, w: 2.2, h: 1.35, sinkY: 0.14 },
      // Foreground roadside verge
      { asset: 'boulder', dx: -10.2, z: 2.85, w: 2.3, h: 1.35, sinkY: 0.2, tint: 0x748da1 },
      { asset: 'bgFence', dx: 1.4, z: 2.6, w: 4.9, h: 1.55, sinkY: 0.16, flipX: true, tint: 0x7b92a5 },
      { asset: 'grass', dx: 5.2, z: 2.9, w: 2.2, h: 1.05, sinkY: 0.14, tint: 0x8299ac },
      { asset: 'pineB', dx: -3.2, z: 5.15, w: 5.2, h: 6.0, sinkY: 0.26, flipX: true, tint: 0x587083 }
    ]
  },
  {
    name: 'Frozen Birch & Basalt Hollow',
    span: 28,
    props: [
      { asset: 'pineA', dx: -6.4, z: -12.6, w: 6.4, h: 6.4, sinkY: 0.14, tint: 0xc9dbe6 },
      { asset: 'pineB', dx: 3.2, z: -11.4, w: 5.6, h: 6.2, sinkY: 0.14, tint: 0xd6e4ee },
      { asset: 'birch', dx: -1.4, z: -9.0, w: 3.5, h: 5.1, sinkY: 0.12 },
      { asset: 'birch', dx: 8.6, z: -10.6, w: 3.2, h: 4.7, sinkY: 0.12, flipX: true },
      { asset: 'boulder', dx: -4.2, z: -7.4, w: 3.1, h: 1.85, sinkY: 0.16 },
      { asset: 'boulder', dx: 4.8, z: -6.8, w: 2.5, h: 1.5, sinkY: 0.15, flipX: true },
      { asset: 'cairn', dx: 0.6, z: -4.1, w: 1.6, h: 1.85, sinkY: 0.12 },
      { asset: 'grass', dx: -2.4, z: -4.3, w: 2.0, h: 0.95, sinkY: 0.08 },
      // Foreground roadside verge
      { asset: 'birch', dx: -7.6, z: 4.35, w: 3.5, h: 5.2, sinkY: 0.22, tint: 0x678094 },
      { asset: 'boulder', dx: -1.6, z: 2.95, w: 2.4, h: 1.4, sinkY: 0.2, flipX: true, tint: 0x768fa3 },
      { asset: 'grass', dx: 7.4, z: 2.45, w: 2.2, h: 1.0, sinkY: 0.12, flipX: true, tint: 0x859db0 }
    ]
  },
  {
    name: 'Basalt Sheepfold & Distant Hearth',
    span: 30,
    props: [
      {
        asset: 'turfCottage',
        dx: 6.8,
        z: -13.6,
        w: 6.4,
        h: 3.7,
        sinkY: 0.14,
        flipX: true,
        tint: 0xc2d5e3,
        warmPool: { dx: 0.2, dz: 0.85, w: 5.0, h: 1.8, opacity: 0.56 },
        chimney: { dx: -0.9, y: 3.4 }
      },
      { asset: 'pineA', dx: -7.2, z: -12.4, w: 5.8, h: 5.8, sinkY: 0.14, tint: 0xcadce7 },
      { asset: 'stoneRuin', dx: -2.2, z: -8.2, w: 5.4, h: 2.5, sinkY: 0.16, shadowScale: 1.0 },
      { asset: 'bgFence', dx: 3.6, z: -8.6, w: 4.6, h: 1.45, sinkY: 0.1 },
      { asset: 'birch', dx: -6.4, z: -7.8, w: 3.2, h: 4.6, sinkY: 0.12, flipX: true },
      { asset: 'grass', dx: -0.5, z: -7.6, w: 2.0, h: 0.95, sinkY: 0.08 },
      {
        asset: 'lanternPost',
        dx: 8.8,
        z: -4.3,
        w: 1.45,
        h: 2.75,
        sinkY: 0.1,
        warmPool: { dx: 0.35, dz: 0.35, w: 3.6, h: 1.5, opacity: 0.65 },
        lanternFlicker: true
      },
      { asset: 'boulder', dx: -8.4, z: -4.5, w: 2.2, h: 1.35, sinkY: 0.14 },
      // Foreground roadside verge
      { asset: 'bgFence', dx: -5.4, z: 2.7, w: 4.7, h: 1.5, sinkY: 0.16, tint: 0x7c93a6 },
      {
        asset: 'lanternPost',
        dx: 3.4,
        z: 3.25,
        w: 1.55,
        h: 2.95,
        sinkY: 0.16,
        tint: 0xa6bccd,
        warmPool: { dx: 0.35, dz: 0.35, w: 3.2, h: 1.3, opacity: 0.45 },
        lanternFlicker: true
      },
      { asset: 'boulder', dx: 9.6, z: 3.1, w: 2.4, h: 1.45, sinkY: 0.2, tint: 0x748da1 }
    ]
  },
  {
    name: 'Hillside Chapel Vista',
    span: 32,
    props: [
      { asset: 'pineB', dx: -7.4, z: -13.2, w: 5.8, h: 6.6, sinkY: 0.15, tint: 0xc6d8e4 },
      { asset: 'pineA', dx: 6.4, z: -13.4, w: 6.0, h: 6.0, sinkY: 0.15, flipX: true, tint: 0xc6d8e4 },
      {
        asset: 'chapel',
        dx: -0.8,
        z: -11.4,
        w: 5.8,
        h: 7.4,
        sinkY: 0.18,
        shadowScale: 1.05,
        warmPool: { dx: 0.2, dz: 1.2, w: 6.4, h: 2.6, opacity: 0.78 }
      },
      { asset: 'bgFence', dx: -6.8, z: -9.2, w: 4.6, h: 1.45, sinkY: 0.1 },
      { asset: 'bgFence', dx: 5.2, z: -9.2, w: 4.6, h: 1.45, sinkY: 0.1, flipX: true },
      { asset: 'birch', dx: 8.6, z: -8.4, w: 3.1, h: 4.5, sinkY: 0.12 },
      { asset: 'cairn', dx: -8.8, z: -4.6, w: 1.5, h: 1.75, sinkY: 0.12 },
      // Foreground roadside verge
      { asset: 'cairn', dx: -6.6, z: 2.85, w: 1.6, h: 1.9, sinkY: 0.16, tint: 0x7e96a8 },
      { asset: 'grass', dx: 1.6, z: 2.5, w: 2.1, h: 0.95, sinkY: 0.12, tint: 0x859db0 },
      { asset: 'pineA', dx: 9.8, z: 4.85, w: 5.4, h: 5.6, sinkY: 0.25, flipX: true, tint: 0x5c7386 }
    ]
  }
];

/**
 * Authored Icelandic Valley Environment Spawner.
 * Streams rich, grounded homestead & natural vignettes ahead of the camera as Sigga runs left,
 * keeping every building, lantern, fence, boulder, tree, and grass tuft seated solidly in the snow.
 */
export class ValleyDresser {
  public readonly root = new THREE.Group();

  private readonly assets: PaintedAssets;
  private readonly active: ActiveVignette[] = [];
  private nextSpawnX = 18; // Streams leftward toward negative worldX!
  private sequenceIdx = 0;

  constructor(assets: PaintedAssets) {
    this.assets = assets;
  }

  public reset(startCamX: number): void {
    for (const v of this.active) {
      this.disposeVignette(v);
    }
    this.active.length = 0;
    this.nextSpawnX = startCamX + 34;
    this.sequenceIdx = 0;
  }

  public getWarmLightProximity(worldX: number): { intensity: number; side: number } {
    let best = 0;
    let side = 1;
    for (const v of this.active) {
      for (const lx of v.warmLightXs) {
        const dx = lx - worldX;
        const d = Math.abs(dx);
        if (d < 8.5) {
          const w = Math.pow(1 - d / 8.5, 1.8);
          if (w > best) {
            best = w;
            side = dx >= 0 ? 1 : -1;
          }
        }
      }
    }
    return { intensity: best, side };
  }

  public getActiveLightSources(camX: number, maxCount = 6): ValleyLightSource[] {
    const candidates: Array<{ src: ValleyLightSource; dist: number }> = [];
    for (const v of this.active) {
      for (const src of v.lightSources) {
        const d = Math.abs(src.x - camX);
        if (d < 34) {
          candidates.push({ src, dist: d });
        }
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    return candidates.slice(0, maxCount).map((c) => c.src);
  }

  public update(
    camX: number,
    visible: boolean,
    dt: number,
    time: number,
    windIntensity = 0.35,
    auroraColor?: THREE.Color,
    auroraWeight = 0.22
  ): void {
    this.root.visible = visible;
    if (!visible) return;

    // If camera jumped far (e.g. starting a new run), reset stream cleanly around camX
    if (
      this.active.length === 0 ||
      Math.abs(this.nextSpawnX - camX) > 150
    ) {
      this.reset(camX);
    }

    // Stream new authored vignettes well ahead on the LEFT (negative X)
    while (this.nextSpawnX > camX - 96) {
      const bp = VIGNETTE_LIBRARY[this.sequenceIdx % VIGNETTE_LIBRARY.length];
      this.sequenceIdx += 1;
      const centerX = this.nextSpawnX - bp.span * 0.5;
      const vignette = this.buildVignette(bp, centerX);
      this.active.push(vignette);
      this.root.add(vignette.group);
      this.nextSpawnX -= bp.span;
    }

    // Prune vignettes far behind on the RIGHT (positive X)
    while (this.active.length > 0 && this.active[0].centerX > camX + 68) {
      const old = this.active.shift()!;
      this.disposeVignette(old);
    }

    // Animate subtle candlelight flicker, GPU wind-sway foliage (with live Aurora + warm light!) & chimney smoke
    for (const v of this.active) {
      for (const sm of v.swayMaterials) {
        sm.mat.uniforms.uTime.value = time;
        sm.mat.uniforms.uWind.value = windIntensity;
        if (auroraColor) {
          (sm.mat.uniforms.uAuroraColor.value as THREE.Color).copy(auroraColor);
        }
        sm.mat.uniforms.uAuroraWeight.value = auroraWeight;
        // A tree between the lamp and the camera has its dark side to us: no amber on foreground props.
        const prox = this.getWarmLightProximity(sm.worldX);
        sm.mat.uniforms.uWarmGlow.value = sm.fg ? 0 : prox.intensity;
        if (sm.tallFg) {
          // Keep the chase readable: tall foreground trees turn into a ghost while they cross Sigga and the Cat.
          const d = sm.worldX - camX;
          const gap = Math.max(-4 - d, d - 11); // distance outside the play band [-4, +11]
          const t = Math.min(1, Math.max(0, (gap - sm.halfW * 0.6) / 3));
          sm.mat.uniforms.uFade.value = 0.22 + 0.78 * t * t * (3 - 2 * t);
        }
      }
      for (const fl of v.flickerMeshes) {
        const mat = fl.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity =
          fl.baseOpacity * (0.86 + Math.sin(time * 7.2 + fl.phase) * 0.1 + Math.cos(time * 13.5 + fl.phase) * 0.05);
      }
      for (const sp of v.smokePuffs) {
        sp.phase = (sp.phase + dt * sp.speed) % 1;
        const t = sp.phase;
        // Drift gently upward and downwind (+x) with expanding soft fade
        sp.mesh.position.set(
          sp.originX + t * (2.4 + windIntensity * 1.8) + Math.sin(time * 1.4 + t * 5) * 0.25,
          sp.originY + t * 3.1,
          sp.originZ - 0.05
        );
        sp.mesh.scale.setScalar(0.55 + t * 1.45);
        const smat = sp.mesh.material as THREE.MeshBasicMaterial;
        const fadeIn = Math.min(1, t * 4.5);
        const fadeOut = Math.max(0, 1 - t);
        smat.opacity = fadeIn * fadeOut * 0.44;
      }
    }
  }

  /**
   * Turns the authored prop list into the final painted sprites. The old pine and birch sprites were
   * glued-together clusters at the wrong size; they are replaced by single trees at real-world scale
   * (a spruce is 6-9 m, a farmhouse 3.5 m). The cairn blob is dropped for the new trail cairn.
   */
  private expandProps(props: PropSpec[]): PropSpec[] {
    const a = this.assets;
    const out: PropSpec[] = [];
    const spruces = [
      { tex: a.spruceSlender, aspect: 346 / 892, h: 11 },
      { tex: a.spruceSnowy, aspect: 380 / 892, h: 10.2 },
      { tex: a.spruceWide, aspect: 392 / 566, h: 8.2 }
    ];
    const birches = [
      { tex: a.birchSingle, aspect: 292 / 573, h: 7.6 },
      { tex: a.birchTwin, aspect: 292 / 523, h: 7.0 }
    ];
    const pick = <T,>(arr: T[], seed: number): T => arr[Math.abs(Math.round(seed * 7.3)) % arr.length];
    for (const sp of props) {
      const isPine = sp.asset === 'pineA' || sp.asset === 'pineB';
      const isBirch = sp.asset === 'birch';
      if (sp.asset === 'cairn') {
        const h = sp.z > 0 ? 1.5 : 1.35;
        out.push({ ...sp, tex: a.propTrailCairn, w: h * (292 / 251), h, sinkY: 0.1 });
      } else if (sp.asset === 'lanternPost') {
        out.push({ ...sp, tex: a.propLanternPost, w: sp.h * (258 / 632) });
      } else if (isPine || isBirch) {
        if (sp.z > 0.5) {
          // Foreground: one big full tree, lit like the rest of the scene.
          const t = isBirch ? { tex: a.fgBirch, aspect: 618 / 1092, h: 8.4 } : spruces[1];
          const h = isBirch ? t.h : 8.6;
          out.push({ ...sp, tex: t.tex, w: h * t.aspect, h, tint: 0xe3edf6 });
        } else {
          const set = isBirch ? birches : spruces;
          const t = pick(set, sp.dx + sp.z);
          const h = isBirch ? t.h : t.h * (sp.h > 6.2 ? 1.05 : 1);
          out.push({ ...sp, tex: t.tex, w: h * t.aspect, h });
          if (isPine && sp.w > 5.4) {
            const t2 = pick(spruces, sp.dx * 1.7 + 3);
            const h2 = t2.h * 0.84;
            const side = sp.dx > 0 ? -1 : 1;
            out.push({ ...sp, tex: t2.tex, dx: sp.dx + side * 2.1, z: sp.z - 0.6, w: h2 * t2.aspect, h: h2, flipX: !sp.flipX });
          }
        }
      } else {
        out.push(sp);
      }
    }
    return out;
  }

  private buildVignette(bp: VignetteBlueprint, centerX: number): ActiveVignette {
    const group = new THREE.Group();
    group.position.set(centerX, 0, 0);

    const flickerMeshes: ActiveVignette['flickerMeshes'] = [];
    const smokePuffs: SmokePuff[] = [];
    const swayMaterials: ActiveVignette['swayMaterials'] = [];
    const warmLightXs: number[] = [];
    const lightSources: ValleyLightSource[] = [];

    for (const spec of this.expandProps(bp.props)) {
      const fgSide = spec.z > 0.5;
      const isTree = spec.asset === 'pineA' || spec.asset === 'pineB' || spec.asset === 'birch';
      const tex = spec.tex ?? this.assets.valley[spec.asset];
      const sinkY = spec.sinkY ?? 0.12;

      // Ground contact occlusion shadow seated directly on the snow plane (y = 0.025)!
      if ((spec.shadowScale || spec.w >= 2.2) && !(fgSide && isTree)) {
        const sc = spec.shadowScale ?? 0.9;
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(spec.w * sc, Math.min(2.6, spec.w * 0.34)),
          new THREE.MeshBasicMaterial({
            map: this.assets.contactShadow,
            transparent: true,
            opacity: spec.z > 0 ? 0.38 : 0.48,
            depthWrite: false
          })
        );
        sh.rotation.x = -Math.PI * 0.5;
        sh.position.set(spec.dx, 0.025, spec.z + 0.05);
        sh.renderOrder = zToRenderOrder(spec.z, -4);
        group.add(sh);
      }

      // Main grounded oil-painted sprite plane (foliage uses rooted wind-sway + Aurora shader;
      // buildings, boulders, cairns & fences use matte MeshLambertMaterial to catch real 3D lights!)
      const swayAmp = SWAY_AMPLITUDE[spec.asset];
      let mesh: THREE.Mesh;
      if (swayAmp !== undefined) {
        const swayMat = createWindSwayMaterial(
          tex,
          spec.tint ?? 0xffffff,
          swayAmp,
          (centerX + spec.dx) * 0.37 + spec.z * 0.5
        );
        swayMaterials.push({ mat: swayMat, worldX: centerX + spec.dx, fg: fgSide, tallFg: fgSide && isTree, halfW: spec.w * 0.5 });
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h, 2, 6), swayMat);
      } else {
        mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(spec.w, spec.h),
          new THREE.MeshLambertMaterial({
            map: tex,
            color: spec.tint ?? 0xffffff,
            emissive: new THREE.Color(0x223648),
            emissiveIntensity: 0.42,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
          })
        );
      }
      if (spec.flipX) mesh.scale.x = -1;
      mesh.position.set(spec.dx, spec.h * 0.5 - sinkY, spec.z);
      // Exact monotonic Z painter's order (background < Cat/Sigga < foreground!)
      mesh.renderOrder = zToRenderOrder(spec.z, 0);
      group.add(mesh);

      // Subtle twinkling Christmas Eve string lights along farmhouse & turf-cottage eaves (Ref Image 2!)
      if (spec.asset === 'farmhouse' || spec.asset === 'turfCottage') {
        const bulbColors = [0xffd86b, 0xff5a5a, 0x5be08c, 0xffc857, 0xff6259, 0x62e596];
        const count = 6;
        const eaveY = spec.h * (spec.asset === 'farmhouse' ? 0.56 : 0.48) - sinkY;
        const spanW = spec.w * 0.58;
        for (let b = 0; b < count; b++) {
          const frac = b / (count - 1) - 0.5;
          const bulb = new THREE.Mesh(
            new THREE.PlaneGeometry(0.28, 0.28),
            new THREE.MeshBasicMaterial({
              map: this.assets.eyeFlare,
              color: bulbColors[b % bulbColors.length],
              transparent: true,
              opacity: 0.92,
              depthWrite: false,
              blending: THREE.AdditiveBlending
            })
          );
          const sag = Math.sin((b / (count - 1)) * Math.PI) * -0.14;
          bulb.position.set(spec.dx + frac * spanW, eaveY + sag, spec.z + 0.09);
          bulb.renderOrder = zToRenderOrder(spec.z, 4);
          group.add(bulb);
          flickerMeshes.push({ mesh: bulb, baseOpacity: 0.92, phase: centerX * 0.4 + b * 1.7 });
        }
      }

      // Warm golden light spill pooling onto the snow + scattering into low ground mist (Ref Image 1!)
      if (spec.warmPool) {
        const wp = spec.warmPool;
        const baseOp = wp.opacity ?? 0.7;
        const pool = new THREE.Mesh(
          new THREE.PlaneGeometry(wp.w, wp.h),
          new THREE.MeshBasicMaterial({
            map: this.assets.warmGlow,
            transparent: true,
            opacity: baseOp,
            depthWrite: false,
            blending: THREE.AdditiveBlending
          })
        );
        pool.rotation.x = -Math.PI * 0.5;
        pool.position.set(spec.dx + wp.dx, 0.04, spec.z + wp.dz);
        pool.renderOrder = zToRenderOrder(spec.z, -2);
        group.add(pool);
        flickerMeshes.push({ mesh: pool, baseOpacity: baseOp, phase: centerX * 0.37 + spec.dx });
        warmLightXs.push(centerX + spec.dx + wp.dx);

        // Soft vertical warm fog-scatter halo rising into the cold mist right beneath the window/lantern
        const fogHalo = new THREE.Mesh(
          new THREE.PlaneGeometry(wp.w * 0.85, Math.min(3.4, wp.w * 0.52)),
          new THREE.MeshBasicMaterial({
            map: this.assets.warmGlow,
            color: 0xffc164,
            transparent: true,
            opacity: baseOp * 0.42,
            depthWrite: false,
            blending: THREE.AdditiveBlending
          })
        );
        fogHalo.position.set(spec.dx + wp.dx, 1.15, spec.z + wp.dz + 0.15);
        fogHalo.renderOrder = zToRenderOrder(spec.z + wp.dz, 2);
        group.add(fogHalo);
        flickerMeshes.push({
          mesh: fogHalo,
          baseOpacity: baseOp * 0.42,
          phase: centerX * 0.37 + spec.dx + 0.8
        });

        // Register real 3D PointLight emitter for SceneManager's dynamic 6-light pool!
        const isLantern = Boolean(spec.lanternFlicker);
        lightSources.push({
          x: centerX + spec.dx + wp.dx,
          y: isLantern ? spec.h * 0.66 : 2.1,
          z: spec.z + (isLantern ? 0.5 : 2.2),
          color: isLantern ? 0xffc966 : 0xffb654,
          intensity: isLantern ? 5.2 : 7.5,
          distance: isLantern ? 13.5 : 19.0,
          phase: centerX * 0.37 + spec.dx
        });
      }

      // Soft flickering lantern halo around hanging roadside lanterns
      if (spec.lanternFlicker) {
        const halo = new THREE.Mesh(
          new THREE.PlaneGeometry(1.5, 1.5),
          new THREE.MeshBasicMaterial({
            map: this.assets.warmGlow,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
            blending: THREE.AdditiveBlending
          })
        );
        const dir = spec.flipX ? -1 : 1;
        halo.position.set(spec.dx + dir * 0.35, spec.h * 0.66 - sinkY, spec.z + 0.08);
        halo.renderOrder = zToRenderOrder(spec.z, 3);
        group.add(halo);
        flickerMeshes.push({ mesh: halo, baseOpacity: 0.78, phase: centerX * 0.5 + 1.4 });
      }

      // Curling hearth chimney smoke wisps rising into the night sky!
      if (spec.chimney) {
        for (let k = 0; k < 4; k++) {
          const puff = new THREE.Mesh(
            new THREE.PlaneGeometry(1.5, 1.5),
            new THREE.MeshBasicMaterial({
              map: this.assets.smokeWisp,
              transparent: true,
              opacity: 0.3,
              depthWrite: false
            })
          );
          puff.renderOrder = zToRenderOrder(spec.z, -3);
          group.add(puff);
          smokePuffs.push({
            mesh: puff,
            originX: spec.dx + spec.chimney.dx,
            originY: spec.chimney.y - sinkY,
            originZ: spec.z,
            phase: k / 4,
            speed: 0.24
          });
        }
      }
    }

    return {
      centerX,
      span: bp.span,
      group,
      flickerMeshes,
      smokePuffs,
      swayMaterials,
      warmLightXs,
      lightSources
    };
  }

  private disposeVignette(v: ActiveVignette): void {
    this.root.remove(v.group);
    v.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}
