import * as THREE from 'three';
import {
  createCanvas,
  createSeededRng,
  dryBrushStroke,
  gouacheDab,
  paintRadialGlow
} from './dryBrush';
import type { BoonId } from '../types';

export interface CatRigTextures {
  bodyContinuous: THREE.Texture;
  legFrontSkin: THREE.Texture;
  legHindSkin: THREE.Texture;
  head: THREE.Texture;
  jaw: THREE.Texture;
  clawSlash: THREE.Texture;
}

export interface CatVideoTextures {
  gallop: THREE.Texture;
  stalk: THREE.Texture;
  attack: THREE.Texture;
  charge: THREE.Texture;
}

export interface SiggaFrontTextures {
  runAtlas: THREE.Texture;
  jump: THREE.Texture;
  slide: THREE.Texture;
  brace: THREE.Texture;
}

export interface ValleyTextures {
  farmhouse: THREE.Texture;
  chapel: THREE.Texture;
  turfCottage: THREE.Texture;
  hayBarn: THREE.Texture;
  stoneRuin: THREE.Texture;
  dryingRack: THREE.Texture;
  lanternPost: THREE.Texture;
  cairn: THREE.Texture;
  pineA: THREE.Texture;
  pineB: THREE.Texture;
  birch: THREE.Texture;
  boulder: THREE.Texture;
  bgFence: THREE.Texture;
  grass: THREE.Texture;
}

export interface PaintedAssets {
  // Hand-painted oil/gouache hero assets loaded from /assets/
  catRig: CatRigTextures;
  catVideo: CatVideoTextures;
  siggaFront: SiggaFrontTextures;
  valley: ValleyTextures;
  catCharge: THREE.Texture;
  siggaRun: THREE.Texture[];
  siggaJump: THREE.Texture;
  siggaSlide: THREE.Texture;
  siggaBrace: THREE.Texture;
  siggaKnit: THREE.Texture;
  farmhouse: THREE.Texture;
  church: THREE.Texture;
  hubKitchen: THREE.Texture;
  valleySky: THREE.Texture;
  valleyMountains: THREE.Texture;
  valleyMidground: THREE.Texture;
  snowGround: THREE.Texture;
  childWaiting: THREE.Texture;
  childSaved: THREE.Texture;
  propFence: THREE.Texture;
  propEaves: THREE.Texture;
  propEavesSideBack: THREE.Texture;
  propEavesSideFront: THREE.Texture;
  propRoof: THREE.Texture;
  propDoor: THREE.Texture;
  propDoorOpen: THREE.Texture;
  propGateSideBack: THREE.Texture;
  propGateSideFront: THREE.Texture;
  snowDrift: THREE.Texture;

  // Batch 2 & 3 painted obstacle, set-piece, and theme parallax assets
  propFrozenStream: THREE.Texture;
  propSnowball: THREE.Texture;
  propSheep: THREE.Texture;
  /** 15-frame walk cycle cut from one atlas (shared image, per-frame UV window). */
  propSheepFrames: THREE.Texture[];
  propLogSled: THREE.Texture;
  propPineBranch: THREE.Texture;
  propPlankBridge: THREE.Texture;
  propSledRide: THREE.Texture;
  birchMountains: THREE.Texture;
  birchMidground: THREE.Texture;
  fellMountains: THREE.Texture;
  fellMidground: THREE.Texture;
  spruceSlender: THREE.Texture;
  spruceWide: THREE.Texture;
  spruceSnowy: THREE.Texture;
  birchSingle: THREE.Texture;
  birchTwin: THREE.Texture;
  fgSpruceRight: THREE.Texture;
  fgBirch: THREE.Texture;
  fgSpruceBough: THREE.Texture;
  propLanternPost: THREE.Texture;
  propTrailCairn: THREE.Texture;

  // Procedural soft atmospheric & utility FX textures
  eyeFlare: THREE.CanvasTexture;
  warmGlow: THREE.CanvasTexture;
  smokeWisp: THREE.CanvasTexture;
  mist: THREE.CanvasTexture;
  snowflake: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  midnightLane: THREE.CanvasTexture;
  woolSkein: THREE.CanvasTexture;
  pompomDecoy: THREE.CanvasTexture;
  sausageDecoy: THREE.CanvasTexture;
  pawPrint: THREE.CanvasTexture;
  yuleLads: Record<BoonId, THREE.CanvasTexture>;
}

export function loadPaintedAssets(maxAnisotropy: number, manager?: THREE.LoadingManager): PaintedAssets {
  const loader = new THREE.TextureLoader(manager);
  const baseUrl = import.meta.env.BASE_URL || './';
  const resolveAssetUrl = (url: string): string =>
    url.startsWith('/') ? `${baseUrl}${url.slice(1)}` : url;

  const loadTex = (url: string, repeatX = false, repeatY = false): THREE.Texture => {
    const tex = loader.load(resolveAssetUrl(url));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.wrapS = repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    return tex;
  };

  /** Splits an atlas into per-frame textures that share one uploaded image. */
  const loadFrameSet = (url: string, cols: number, rows: number, count: number): THREE.Texture[] => {
    const base = loader.load(resolveAssetUrl(url));
    base.colorSpace = THREE.SRGBColorSpace;
    base.anisotropy = Math.min(8, maxAnisotropy);
    base.wrapS = base.wrapT = THREE.ClampToEdgeWrapping;
    const out: THREE.Texture[] = [];
    for (let i = 0; i < count; i++) {
      const t = i === 0 ? base : base.clone();
      t.repeat.set(1 / cols, 1 / rows);
      t.offset.set((i % cols) / cols, 1 - (Math.floor(i / cols) + 1) / rows);
      out.push(t);
    }
    return out;
  };

  const loadAtlasTex = (url: string): THREE.Texture => {
    const tex = loader.load(resolveAssetUrl(url));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  };

  return {
    catRig: {
      bodyContinuous: loadTex('/assets/cat_rig/body_continuous.png'),
      legFrontSkin: loadTex('/assets/cat_rig/leg_front_skin.png'),
      legHindSkin: loadTex('/assets/cat_rig/leg_hind_skin.png'),
      head: loadTex('/assets/cat_rig/head.png'),
      jaw: loadTex('/assets/cat_rig/jaw.png'),
      clawSlash: loadTex('/assets/cat_rig/claw_slash.png')
    },
    catVideo: {
      gallop: loadAtlasTex('/assets/cat_video/cat_gallop_atlas.png'),
      stalk: loadAtlasTex('/assets/cat_video/cat_stalk_atlas.png'),
      attack: loadAtlasTex('/assets/cat_video/cat_attack_atlas.png'),
      charge: loadAtlasTex('/assets/cat_video/cat_charge_atlas.png')
    },
    siggaFront: {
      runAtlas: loadAtlasTex('/assets/sigga_front/sigga_front_run_atlas.png'),
      jump: loadTex('/assets/sigga_front/sigga_front_jump.png'),
      slide: loadTex('/assets/sigga_front/sigga_front_slide.png'),
      brace: loadTex('/assets/sigga_front/sigga_front_brace.png')
    },
    valley: {
      farmhouse: loadTex('/assets/valley/farmhouse_grounded.png'),
      chapel: loadTex('/assets/valley/bldg_chapel.png'),
      turfCottage: loadTex('/assets/valley/bldg_turf_cottage.png'),
      hayBarn: loadTex('/assets/valley/bldg_hay_barn.png'),
      stoneRuin: loadTex('/assets/valley/bldg_stone_ruin.png'),
      dryingRack: loadTex('/assets/valley/prop_drying_rack.png'),
      lanternPost: loadTex('/assets/valley/prop_lantern_post.png'),
      cairn: loadTex('/assets/valley/prop_cairn.png'),
      pineA: loadTex('/assets/valley/prop_pine_a.png'),
      pineB: loadTex('/assets/valley/prop_pine_b.png'),
      birch: loadTex('/assets/valley/prop_birch.png'),
      boulder: loadTex('/assets/valley/prop_boulder.png'),
      bgFence: loadTex('/assets/valley/prop_bg_fence.png'),
      grass: loadTex('/assets/valley/prop_grass.png')
    },
    catCharge: loadTex('/assets/cat_charge.png'),
    siggaRun: [
      loadTex('/assets/sigga_run_0.png'),
      loadTex('/assets/sigga_run_1.png'),
      loadTex('/assets/sigga_run_2.png'),
      loadTex('/assets/sigga_run_3.png')
    ],
    siggaJump: loadTex('/assets/sigga_jump.png'),
    siggaSlide: loadTex('/assets/sigga_slide.png'),
    siggaBrace: loadTex('/assets/sigga_brace.png'),
    siggaKnit: loadTex('/assets/sigga_knit.png'),
    farmhouse: loadTex('/assets/valley/farmhouse_grounded.png'),
    church: loadTex('/assets/valley/bldg_chapel.png'),
    hubKitchen: loadTex('/assets/hub_kitchen.jpg'),
    valleySky: loadTex('/assets/valley_sky.jpg', true, false),
    valleyMountains: loadTex('/assets/valley_mountains.png', true, false),
    valleyMidground: loadTex('/assets/valley_midground.png', true, false),
    snowGround: loadTex('/assets/snow_ground.jpg', true, true),
    childWaiting: loadTex('/assets/child_waiting.png'),
    childSaved: loadTex('/assets/child_saved.png'),
    propFence: loadTex('/assets/prop_fence.png'),
    propEaves: loadTex('/assets/prop_eaves.png'),
    propEavesSideBack: loadTex('/assets/prop_eaves_side_back.png'),
    propEavesSideFront: loadTex('/assets/prop_eaves_side_front.png'),
    propRoof: loadTex('/assets/prop_roof.png'),
    propDoor: loadTex('/assets/prop_door.png'),
    propDoorOpen: loadTex('/assets/prop_door_open.png'),
    propGateSideBack: loadTex('/assets/prop_gate_side_back.png'),
    propGateSideFront: loadTex('/assets/prop_gate_side_front.png'),
    snowDrift: loadTex('/assets/prop_snowdrift.png'),
    propFrozenStream: loadTex('/assets/props/prop_frozen_stream.png'),
    propSnowball: loadTex('/assets/props/prop_snowball.png'),
    propSheep: loadTex('/assets/props/prop_sheep.png'),
    propSheepFrames: loadFrameSet('/assets/props/sheep_walk_atlas.png', 5, 3, 15),
    propLogSled: loadTex('/assets/props/prop_log_sled.png'),
    propPineBranch: loadTex('/assets/props/prop_pine_branch.png'),
    propPlankBridge: loadTex('/assets/props/prop_plank_bridge.png'),
    propSledRide: loadTex('/assets/props/prop_sled_ride.png'),
    birchMountains: loadTex('/assets/birch/birch_mountains.png', true, false),
    birchMidground: loadTex('/assets/birch/birch_midground.png', true, false),
    fellMountains: loadTex('/assets/fell/fell_mountains.png', true, false),
    fellMidground: loadTex('/assets/fell/fell_midground.png', true, false),
    spruceSlender: loadTex('/assets/trees/spruce_slender.png'),
    spruceWide: loadTex('/assets/trees/spruce_wide.png'),
    spruceSnowy: loadTex('/assets/trees/spruce_snowy.png'),
    birchSingle: loadTex('/assets/trees/birch_single.png'),
    birchTwin: loadTex('/assets/trees/birch_twin.png'),
    fgSpruceRight: loadTex('/assets/trees/fg_spruce_right.png'),
    fgBirch: loadTex('/assets/trees/fg_birch.png'),
    fgSpruceBough: loadTex('/assets/trees/fg_spruce_bough.png'),
    propLanternPost: loadTex('/assets/props/prop_lantern_post.png'),
    propTrailCairn: loadTex('/assets/props/prop_trail_cairn.png'),

    eyeFlare: makeEyeFlare(),
    warmGlow: makeWarmGlow(),
    smokeWisp: makeSmokeWisp(),
    mist: makeMist(),
    snowflake: makeSnowflake(),
    contactShadow: makeContactShadow(),
    midnightLane: makeMidnightLaneTexture(),
    woolSkein: makeWoolSkein(),
    pompomDecoy: makeDecoy('pompom'),
    sausageDecoy: makeDecoy('sausage'),
    pawPrint: makePawPrint(),
    yuleLads: {
      hurdaskellir: makeYuleLadPortrait('hurdaskellir'),
      gluggagaegir: makeYuleLadPortrait('gluggagaegir'),
      bjugnakraekir: makeYuleLadPortrait('bjugnakraekir'),
      stufur: makeYuleLadPortrait('stufur'),
      stekkjarstaur: makeYuleLadPortrait('stekkjarstaur'),
      thvorusleikir: makeYuleLadPortrait('thvorusleikir')
    }
  };
}

function toCanvasTex(canvas: HTMLCanvasElement, repeatX = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function makeEyeFlare(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  paintRadialGlow(ctx, 128, 128, 4, 124, [
    [0, 'rgba(255, 252, 210, 0.98)'],
    [0.18, 'rgba(255, 216, 74, 0.85)'],
    [0.45, 'rgba(255, 148, 22, 0.34)'],
    [0.78, 'rgba(220, 96, 8, 0.09)'],
    [1, 'rgba(220, 96, 8, 0)']
  ]);
  return toCanvasTex(canvas);
}

function makeWarmGlow(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  paintRadialGlow(ctx, 128, 128, 8, 124, [
    [0, 'rgba(255, 216, 108, 0.65)'],
    [0.45, 'rgba(246, 162, 52, 0.25)'],
    [1, 'rgba(246, 162, 52, 0)']
  ]);
  return toCanvasTex(canvas);
}

function makeSmokeWisp(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 128);
  paintRadialGlow(ctx, 64, 64, 6, 58, [
    [0, 'rgba(130, 152, 170, 0.42)'],
    [0.5, 'rgba(72, 94, 112, 0.22)'],
    [1, 'rgba(42, 60, 76, 0)']
  ]);
  return toCanvasTex(canvas);
}

function makeMist(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 256);
  const rng = createSeededRng(7079);
  for (let i = 0; i < 36; i++) {
    const x = 24 + rng() * 464;
    const y = 78 + rng() * 124;
    const r = 52 + rng() * 88;
    // Draw wrapped copies so the texture tiles seamlessly (no hard vertical seam line)
    for (const dx of [-512, 0, 512]) {
      paintRadialGlow(ctx, x + dx, y, 8, r, [
        [0, 'rgba(202, 222, 236, 0.26)'],
        [0.52, 'rgba(146, 178, 198, 0.12)'],
        [1, 'rgba(146, 178, 198, 0)']
      ]);
    }
  }
  return toCanvasTex(canvas, true);
}

function makeSnowflake(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(64, 64);
  paintRadialGlow(ctx, 32, 32, 2, 28, [
    [0, 'rgba(245, 251, 255, 0.96)'],
    [0.45, 'rgba(206, 226, 240, 0.52)'],
    [1, 'rgba(206, 226, 240, 0)']
  ]);
  return toCanvasTex(canvas);
}

function makeContactShadow(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 64);
  const g = ctx.createRadialGradient(64, 32, 4, 64, 32, 58);
  g.addColorStop(0, 'rgba(8, 18, 30, 0.62)');
  g.addColorStop(0.55, 'rgba(10, 22, 36, 0.26)');
  g.addColorStop(1, 'rgba(10, 22, 36, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 64);
  return toCanvasTex(canvas);
}

function makeMidnightLaneTexture(): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = createCanvas(S, S);
  const rng = createSeededRng(8421);

  // Horizontal base gradient for 140-unit wide snowy valley floor with centered ~11-unit country lane
  const bg = ctx.createLinearGradient(0, 0, S, 0);
  bg.addColorStop(0.0, '#162534');
  bg.addColorStop(0.36, '#243a4f');
  bg.addColorStop(0.445, '#5f7d94'); // left snowbank shoulder (~x=-7.7)
  bg.addColorStop(0.465, '#2b4156'); // packed left road edge (~x=-4.9)
  bg.addColorStop(0.50, '#365066');  // road center crown
  bg.addColorStop(0.535, '#2b4156'); // packed right road edge (~x=+4.9)
  bg.addColorStop(0.555, '#5f7d94'); // right snowbank shoulder (~x=+7.7)
  bg.addColorStop(0.64, '#243a4f');
  bg.addColorStop(1.0, '#162534');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Helper to paint seamlessly wrapped vertically (y, y - S, y + S) so V-tiling has ZERO seam!
  const wrappedDab = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    color: string,
    alpha: number
  ) => {
    for (const dy of [-S, 0, S]) {
      gouacheDab(ctx, x, y + dy, rx, ry, rot, color, alpha, rng);
    }
  };

  // Brushed snowbank drifts along both road shoulders (x ≈ 0.445 and x ≈ 0.555)
  for (let i = 0; i < 46; i++) {
    const y = rng() * S;
    const leftX = S * (0.432 + rng() * 0.028);
    const rightX = S * (0.540 + rng() * 0.028);
    wrappedDab(leftX, y, 8 + rng() * 10, 26 + rng() * 24, 0.06, '#a8c2d4', 0.36);
    wrappedDab(rightX, (y + 180) % S, 8 + rng() * 10, 26 + rng() * 24, -0.06, '#a8c2d4', 0.36);
  }

  // Outer snowfield mottling
  for (let i = 0; i < 80; i++) {
    const side = i % 2 === 0 ? rng() * (S * 0.42) : S * (0.58 + rng() * 0.42);
    const y = rng() * S;
    wrappedDab(
      side,
      y,
      26 + rng() * 38,
      18 + rng() * 28,
      (rng() - 0.5) * 0.3,
      i % 3 === 0 ? '#4d6880' : '#192a3a',
      0.26
    );
  }

  // Subtle twin sleigh-runner & foot-trodden ruts along the central church lane (x ≈ 0.483 & 0.517)
  ctx.save();
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = '#142332';
  ctx.fillRect(S * 0.481, 0, S * 0.008, S);
  ctx.fillRect(S * 0.511, 0, S * 0.008, S);
  ctx.restore();

  // Crisp dry-brush snow streaks & trodden prints along the lane (seamless vertical wrap)
  for (let i = 0; i < 55; i++) {
    const x = S * (0.466 + rng() * 0.068);
    const y = rng() * S;
    wrappedDab(
      x,
      y,
      5 + rng() * 7,
      18 + rng() * 22,
      (rng() - 0.5) * 0.2,
      i % 2 === 0 ? '#7490a6' : '#1f3345',
      0.24
    );
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 8);
  tex.needsUpdate = true;
  return tex;
}

function makeWoolSkein(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 128);
  const rng = createSeededRng(5011);
  paintRadialGlow(ctx, 64, 64, 8, 58, [
    [0, 'rgba(255, 232, 160, 0.78)'],
    [0.52, 'rgba(242, 188, 92, 0.24)'],
    [1, 'rgba(242, 188, 92, 0)']
  ]);
  gouacheDab(ctx, 64, 64, 28, 24, 0.2, '#f5ebd6', 0.96, rng);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    dryBrushStroke(
      ctx,
      64 - Math.cos(a) * 24,
      64 - Math.sin(a) * 24,
      64 + Math.cos(a) * 24,
      64 + Math.sin(a) * 24,
      5,
      i % 3 === 0 ? '#d93848' : '#d6c3a3',
      rng,
      { alpha: 0.78, curve: 10 }
    );
  }
  dryBrushStroke(ctx, 84, 72, 114, 94, 4, '#f5ebd6', rng, { alpha: 0.9, curve: -12 });
  return toCanvasTex(canvas);
}

function makeDecoy(kind: 'pompom' | 'sausage'): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 128);
  const rng = createSeededRng(kind === 'pompom' ? 5021 : 5022);
  if (kind === 'pompom') {
    paintRadialGlow(ctx, 64, 64, 6, 52, [
      [0, 'rgba(255, 108, 118, 0.55)'],
      [1, 'rgba(255, 108, 118, 0)']
    ]);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      dryBrushStroke(
        ctx,
        64,
        64,
        64 + Math.cos(a) * 32,
        64 + Math.sin(a) * 32,
        7,
        i % 3 === 0 ? '#f7fbff' : '#dc2638',
        rng,
        { alpha: 0.9 }
      );
    }
  } else {
    paintRadialGlow(ctx, 64, 64, 8, 54, [
      [0, 'rgba(255, 196, 98, 0.58)'],
      [1, 'rgba(255, 196, 98, 0)']
    ]);
    dryBrushStroke(ctx, 26, 72, 102, 54, 24, '#8f3822', rng, { alpha: 0.95, curve: -22 });
    dryBrushStroke(ctx, 32, 68, 96, 52, 10, '#cc6b3d', rng, { alpha: 0.75, curve: -20 });
    ctx.strokeStyle = '#efe0c4';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(22, 74);
    ctx.lineTo(14, 78);
    ctx.moveTo(104, 52);
    ctx.lineTo(114, 48);
    ctx.stroke();
  }
  return toCanvasTex(canvas);
}

function makePawPrint(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 128);
  const rng = createSeededRng(5099);
  gouacheDab(ctx, 64, 78, 30, 24, 0, '#0a1622', 0.85, rng);
  for (const [tx, ty] of [
    [34, 46],
    [54, 34],
    [76, 34],
    [96, 48]
  ]) {
    gouacheDab(ctx, tx, ty, 12, 15, 0, '#0a1622', 0.85, rng);
  }
  return toCanvasTex(canvas);
}

function makeYuleLadPortrait(boon: BoonId): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 320);
  const rng = createSeededRng(boon.length * 1009 + 77);
  const palette: Record<BoonId, { coat: string; hat: string; glow: string }> = {
    hurdaskellir: { coat: '#3c2e28', hat: '#b84c2c', glow: 'rgba(217, 130, 43, 0.48)' },
    gluggagaegir: { coat: '#263848', hat: '#d6a438', glow: 'rgba(242, 193, 78, 0.48)' },
    bjugnakraekir: { coat: '#4a2924', hat: '#c95c38', glow: 'rgba(201, 92, 56, 0.48)' },
    stufur: { coat: '#2d4652', hat: '#6fb4c7', glow: 'rgba(111, 180, 199, 0.48)' },
    stekkjarstaur: { coat: '#4b4a3c', hat: '#e3d7b4', glow: 'rgba(214, 205, 160, 0.48)' },
    thvorusleikir: { coat: '#33334f', hat: '#9a8fd0', glow: 'rgba(160, 150, 225, 0.48)' }
  };
  const p = palette[boon];
  paintRadialGlow(ctx, 128, 165, 14, 118, [
    [0, p.glow],
    [1, 'rgba(0,0,0,0)']
  ]);
  const scale = boon === 'stufur' ? 0.78 : 1;
  ctx.save();
  ctx.translate(128, 285);
  ctx.scale(scale, scale);
  ctx.translate(-128, -285);
  ctx.fillStyle = p.coat;
  ctx.beginPath();
  ctx.moveTo(86, 148);
  ctx.lineTo(170, 148);
  ctx.lineTo(188, 272);
  ctx.lineTo(68, 272);
  ctx.closePath();
  ctx.fill();
  gouacheDab(ctx, 128, 168, 36, 44, 0, '#dce5ec', 0.94, rng);
  ctx.fillStyle = '#e8c4ad';
  ctx.beginPath();
  ctx.arc(128, 122, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#18181f';
  ctx.beginPath();
  ctx.arc(118, 120, 3.2, 0, Math.PI * 2);
  ctx.arc(138, 120, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.hat;
  ctx.beginPath();
  ctx.moveTo(94, 110);
  ctx.quadraticCurveTo(126, 26, 178, 72);
  ctx.quadraticCurveTo(154, 108, 160, 112);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  return toCanvasTex(canvas);
}
