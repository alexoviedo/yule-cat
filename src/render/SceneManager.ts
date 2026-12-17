import * as THREE from 'three';
import { loadPaintedAssets, type PaintedAssets } from '../art/assetLoader';
import { createCatAtlasMaterial } from '../art/catAtlasShader';
import {
  createAuroraMaterial,
  createMoonbeamMaterial,
  createRimLitSpriteMaterial,
  createScrollingMistMaterial,
  createTwilightHorizonMaterial
} from '../art/shaders';
import { SIGGA_FRONT_RUN_META } from '../art/siggaFrontMeta';
import { CatRig } from './CatRig';
import { CameraRig } from './CameraRig';
import { zToRenderOrder } from './depthOrder';
import { LivingHub } from './LivingHub';
import { Atmosphere } from './Atmosphere';
import { PostProcessor } from './PostProcessor';
import { ValleyDresser } from './ValleyDresser';
import { WorldVFX } from './WorldVFX';
import type { BoonId, CatAttackType, SimulationSnapshot } from '../types';

function buildTelegraphIconTexture(kind: CatAttackType): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const palette: Record<CatAttackType, { main: string; glow: string; hi: string }> = {
    swipe: { main: '#ffca3a', glow: 'rgba(255, 202, 58, 0.45)', hi: '#fff4c4' },
    bite: { main: '#ff4f5e', glow: 'rgba(255, 79, 94, 0.45)', hi: '#ffd4da' },
    gust: { main: '#5ce1ff', glow: 'rgba(92, 225, 255, 0.45)', hi: '#e2f9ff' },
    pounce: { main: '#d67bff', glow: 'rgba(214, 123, 255, 0.45)', hi: '#f6e2ff' }
  };
  const pal = palette[kind];

  // Soft outer radial halo
  const halo = ctx.createRadialGradient(128, 128, 68, 128, 128, 124);
  halo.addColorStop(0, pal.glow);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Dark picture-book medallion disc
  ctx.fillStyle = 'rgba(8, 15, 25, 0.90)';
  ctx.beginPath();
  ctx.arc(128, 128, 88, 0, Math.PI * 2);
  ctx.fill();

  // Coloured rim
  ctx.strokeStyle = pal.main;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'swipe') {
    // Bold upward arrow (JUMP)
    ctx.fillStyle = pal.main;
    ctx.strokeStyle = pal.hi;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(128, 60);
    ctx.lineTo(182, 120);
    ctx.lineTo(148, 120);
    ctx.lineTo(148, 192);
    ctx.lineTo(108, 192);
    ctx.lineTo(108, 120);
    ctx.lineTo(74, 120);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'bite') {
    // Bold downward arrow (SLIDE)
    ctx.fillStyle = pal.main;
    ctx.strokeStyle = pal.hi;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(128, 196);
    ctx.lineTo(182, 136);
    ctx.lineTo(148, 136);
    ctx.lineTo(148, 64);
    ctx.lineTo(108, 64);
    ctx.lineTo(108, 136);
    ctx.lineTo(74, 136);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'gust') {
    // Bold shield + HOLD label (BRACE)
    ctx.fillStyle = 'rgba(92, 225, 255, 0.22)';
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(128, 64);
    ctx.lineTo(176, 82);
    ctx.lineTo(174, 134);
    ctx.quadraticCurveTo(170, 174, 128, 194);
    ctx.quadraticCurveTo(86, 174, 82, 134);
    ctx.lineTo(80, 82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pal.hi;
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HOLD', 128, 128);
  } else {
    // Crossed knitting needles + yarn ball inside "don't" slash (POUNCE)
    ctx.strokeStyle = '#ffd87a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(84, 170);
    ctx.lineTo(174, 82);
    ctx.moveTo(172, 170);
    ctx.lineTo(82, 82);
    ctx.stroke();

    ctx.fillStyle = '#e85d6f';
    ctx.beginPath();
    ctx.arc(128, 138, 22, 0, Math.PI * 2);
    ctx.fill();

    // Bold "don't" circle + diagonal slash
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(128, 128, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(88, 88);
    ctx.lineTo(168, 168);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface SnowBurstParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

/**
 * 2.5D Three.js SceneManager:
 * - True right-to-left chase matching Reference Image 2: Sigga sprints LEFT in the left third,
 *   away from the colossal Yule Cat chasing right behind her on the SAME snowy road plane (z ≈ 0)!
 * - Rock-steady parallax: Camera updates FIRST, and every background plane & UV offset is locked
 *   directly to camera.position.x — ZERO wobble, ZERO phase jitter!
 * - Rich authored Icelandic valley landmarks & homesteads via ValleyDresser (zero floating, zero repetition).
 */
interface Shard {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  tumble: number;
  landed: boolean;
  bounced: boolean;
  floor: number;
}

const SHATTER_KINDS = new Set(['barn_door', 'fence', 'snow_drift', 'log_sled', 'snowball', 'frozen_stream', 'eaves', 'pine_branch']);

export class SceneManager {
  private readonly qaHook = typeof location !== 'undefined' && new URLSearchParams(location.search).has('qa');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly postProcessor: PostProcessor;
  private readonly cameraRig = new CameraRig();
  private readonly assets: PaintedAssets;
  private readonly catRig: CatRig;
  private readonly valleyDresser: ValleyDresser;
  private readonly livingHub: LivingHub;
  private readonly worldVFX: WorldVFX;
  private readonly atmo: Atmosphere;
  private readonly eyeTmp = new THREE.Vector3();

  // Motivated 3D Lighting Rig (Aurora Hemisphere + Moon Directional + 6-light Building/Lantern/Prop Pool)
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly moonGroup = new THREE.Group();
  private readonly propLightPool: THREE.PointLight[] = [];
  /**
   * The number of lights is part of every lit material's shader key, so toggling a light on a phase
   * change recompiles every lit program (that was the ~1 s hitch on entering a farm). Instead the
   * hearth, farm, church and Cat lights are folded into these fixed slots every frame, so the
   * light count never changes during play.
   */
  private readonly muxSlots: THREE.PointLight[] = [];
  private muxSources: THREE.PointLight[] = [];
  private readonly muxCand: { l: THREE.PointLight; w: number }[] = [];
  private readonly auroraColorLive = new THREE.Color(0x52d0c0);
  private readonly farmEaveBulbs: Array<{ mesh: THREE.Mesh; phase: number }> = [];

  // Multi-layer panoramic parallax planes (all locked to camera.position.x!)
  private readonly skyMesh: THREE.Mesh;
  private readonly twilightMat: THREE.ShaderMaterial;
  private readonly twilightMesh: THREE.Mesh;
  private readonly auroraMat: THREE.ShaderMaterial;
  private readonly auroraMesh: THREE.Mesh;
  private readonly moonbeamMat: THREE.ShaderMaterial;
  private readonly moonbeamMesh: THREE.Mesh;
  private readonly mountainMesh: THREE.Mesh;
  private readonly midHillMesh: THREE.Mesh;
  private readonly groundMesh: THREE.Mesh;
  private readonly horizonMistMat: THREE.ShaderMaterial;
  private readonly horizonMistMesh: THREE.Mesh;
  private readonly backMistMat: THREE.ShaderMaterial;
  private readonly midMistMat: THREE.ShaderMaterial;
  private readonly frontMistMat: THREE.ShaderMaterial;
  private readonly backMistMesh: THREE.Mesh;
  private readonly midMistMesh: THREE.Mesh;
  private readonly frontMistMesh: THREE.Mesh;

  // Hub Farmhouse Kitchen backdrop
  private readonly hubMesh: THREE.Mesh;
  private readonly hubFireLight: THREE.PointLight;
  private readonly hubWindowGlow: THREE.Mesh;

  // Sigga animated sprite (side profile for Road/Farm, front-facing atlas for Midnight Z-run!)
  private readonly siggaRoot = new THREE.Group();
  private readonly siggaSpritePivot = new THREE.Group();
  private readonly siggaMesh: THREE.Mesh;
  private readonly siggaMat: THREE.ShaderMaterial;
  private readonly siggaFrontRunMat: THREE.ShaderMaterial;
  private readonly siggaFrontRunMesh: THREE.Mesh;
  private readonly siggaFrontActionMat: THREE.MeshBasicMaterial;
  private readonly siggaFrontActionMesh: THREE.Mesh;
  private readonly siggaShadow: THREE.Mesh;
  private readonly scarfGeo: THREE.PlaneGeometry;
  private readonly scarfMesh: THREE.Mesh;
  private readonly quickKnitHalo: THREE.Mesh;
  private readonly telegraphIcons: Record<CatAttackType, THREE.CanvasTexture>;
  private readonly telegraphSymbolMat: THREE.MeshBasicMaterial;
  private readonly telegraphSymbolMesh: THREE.Mesh;

  // Squash & stretch animation state
  private scaleSpringX = 1;
  private scaleSpringY = 1;
  private wasGrounded = true;
  private lastFootstepStep = -1;
  private siggaFrontCycle = 0;
  private prevSiggaFrontFrame = 0;
  private slideDustAccum = 0;
  private breathTimer = 0;

  // Farm / Child / Yule Lad / Church setpieces
  private readonly farmGroup = new THREE.Group();
  private readonly farmhouseMesh: THREE.Mesh;
  private readonly farmWindowSpill: THREE.Mesh;
  private readonly farmDoorPivot = new THREE.Group();
  private farmGateState: { shards?: Shard[]; shat?: boolean } = {};
  private farmGateArmed = false;
  private readonly farmGateWorld = new THREE.Vector3();
  private readonly childMesh: THREE.Mesh;
  private readonly childMat: THREE.MeshBasicMaterial;
  private readonly childAura: THREE.Mesh;
  private readonly farmWindowLight: THREE.PointLight;
  private readonly pawPrintPool: THREE.Mesh[] = [];

  private readonly yuleLadMesh: THREE.Mesh;
  private readonly yuleLadMat: THREE.MeshBasicMaterial;

  private readonly churchMesh: THREE.Mesh;
  private readonly churchGlow: THREE.Mesh;
  private readonly churchLight: THREE.PointLight;

  // Dedicated head-on Z-axis Midnight Charge blizzard corridor (zero sideways sliding!)
  private readonly midnightGroup = new THREE.Group();
  private readonly midnightRoadTex: THREE.Texture;
  private readonly midnightProps: THREE.Group[] = [];

  // Dynamic pooled road entities
  private readonly obstacleMeshes = new Map<number, THREE.Object3D>();
  private readonly pickupMeshes = new Map<number, THREE.Mesh>();
  private readonly decoyMeshes = new Map<number, THREE.Mesh>();

  // Swirling 3D snowstorm particles split into 3 depth bands: distant sleet, mid flakes, foreground bokeh
  private readonly backSnowPoints: THREE.Points;
  private readonly backSnowPositions: Float32Array;
  private readonly backSnowSpeeds: Float32Array;
  private readonly backSnowCount = 300;
  private readonly snowPoints: THREE.Points;
  private readonly snowPositions: Float32Array;
  private readonly snowSpeeds: Float32Array;
  private readonly snowCount = 260;
  private readonly bokehSnowPoints: THREE.Points;
  private readonly bokehSnowPositions: Float32Array;
  private readonly bokehSnowSpeeds: Float32Array;
  private readonly bokehSnowCount = 64;

  // Dynamic footstep / landing / slide / paw-thud / frosty-breath snow-puff bursts
  private readonly burstCapacity = 190;
  private readonly burstPool: SnowBurstParticle[] = [];
  private readonly burstPositions: Float32Array;
  private readonly burstPoints: THREE.Points;

  private readonly gluggaRuneMesh: THREE.Mesh;
  private readonly container: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private lastGluggaRuneTimer = 0;

  constructor(container: HTMLElement, loadingManager?: THREE.LoadingManager) {
    this.container = container;

    // WebGL2 with automatic WebGL1 fallback (Xbox Edge safe)
    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // everything is drawn through the post-processing chain, so MSAA on the canvas would be wasted fill-rate
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.setClearColor(0x071019, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x28475e, 0.0105);

    this.camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      160
    );

    // 1. Live Aurora-driven HemisphereLight (cool aurora sky + luminous powdery snow bounce!)
    this.hemiLight = new THREE.HemisphereLight(0x8bcbe0, 0x6286a4, 1.35);
    this.scene.add(this.hemiLight);

    // 2. Motivated Winter Moon DirectionalLight (locked to visible moon disc in the sky!)
    this.moonLight = new THREE.DirectionalLight(0xdcf0ff, 1.15);
    this.moonLight.position.set(16, 22, 14);
    this.scene.add(this.moonLight);

    // 3. Pooled 6-light 3D PointLight rig for buildings, lanterns, Christmas eaves & wool pickups
    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xffbe5c, 0, 16, 1.45);
      pl.position.set(0, -50, 0);
      this.scene.add(pl);
      this.propLightPool.push(pl);
    }
    for (let i = 0; i < 2; i++) {
      const ml = new THREE.PointLight(0xffb833, 0, 16, 1.4);
      ml.position.set(0, -50, 0);
      this.scene.add(ml);
      this.muxSlots.push(ml);
    }

    this.assets = loadPaintedAssets(this.renderer.capabilities.getMaxAnisotropy(), loadingManager);

    // === 1. ROCK-STEADY MULTI-LAYER PANORAMIC PARALLAX ===
    this.assets.valleySky.repeat.set(2, 1);
    this.skyMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(176, 98),
      new THREE.MeshBasicMaterial({
        map: this.assets.valleySky,
        color: 0xc8e0f2,
        depthWrite: false,
        fog: false
      })
    );
    this.skyMesh.position.set(0, 22, -52);
    this.skyMesh.renderOrder = zToRenderOrder(-52);
    this.scene.add(this.skyMesh);

    // Warm peach-gold Christmas Eve twilight horizon glow (echoing Reference Image 2 on Stop 1!)
    this.twilightMat = createTwilightHorizonMaterial();
    this.twilightMesh = new THREE.Mesh(new THREE.PlaneGeometry(168, 30), this.twilightMat);
    this.twilightMesh.position.set(0, 8.2, -49);
    this.twilightMesh.renderOrder = zToRenderOrder(-49);
    this.scene.add(this.twilightMesh);

    // Shimmering Icelandic Aurora Borealis curtains drifting high behind the mountains
    this.auroraMat = createAuroraMaterial();
    this.auroraMesh = new THREE.Mesh(new THREE.PlaneGeometry(148, 34), this.auroraMat);
    this.auroraMesh.position.set(0, 17.5, -46);
    this.auroraMesh.renderOrder = zToRenderOrder(-46);
    this.scene.add(this.auroraMesh);

    // Visible luminous Winter Moon (soft hand-painted feathered core + atmospheric halo, zero hard vector edges!)
    const moonDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 5.6),
      new THREE.MeshBasicMaterial({
        map: this.assets.warmGlow,
        color: 0xf4f9ff,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false
      })
    );
    const moonHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(16.0, 16.0),
      new THREE.MeshBasicMaterial({
        map: this.assets.warmGlow,
        color: 0x9cd2f5,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false
      })
    );
    moonHalo.position.z = -0.05;
    this.moonGroup.add(moonHalo, moonDisc);
    this.moonGroup.position.set(16, 17.5, -44);
    this.moonGroup.renderOrder = zToRenderOrder(-44);
    this.scene.add(this.moonGroup);

    this.assets.valleyMountains.repeat.set(2.4, 1);
    this.mountainMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 38),
      new THREE.MeshBasicMaterial({
        map: this.assets.valleyMountains,
        transparent: true,
        depthWrite: false,
        color: 0xd0e4f2
      })
    );
    this.mountainMesh.position.set(0, 10.2, -34);
    this.mountainMesh.renderOrder = zToRenderOrder(-34);
    this.scene.add(this.mountainMesh);

    // Soft volumetric moonlight shafts cutting diagonally through the snowy valley air
    this.moonbeamMat = createMoonbeamMaterial();
    this.moonbeamMesh = new THREE.Mesh(new THREE.PlaneGeometry(130, 30), this.moonbeamMat);
    this.moonbeamMesh.position.set(0, 11.5, -24);
    this.moonbeamMesh.renderOrder = zToRenderOrder(-24);
    this.scene.add(this.moonbeamMesh);

    this.assets.valleyMidground.repeat.set(3.2, 1);
    this.midHillMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(144, 25),
      new THREE.MeshBasicMaterial({
        map: this.assets.valleyMidground,
        transparent: true,
        depthWrite: false,
        color: 0xdcedf7
      })
    );
    this.midHillMesh.position.set(0, 4.15, -20);
    this.midHillMesh.renderOrder = zToRenderOrder(-20);
    this.scene.add(this.midHillMesh);

    // Authored Icelandic valley landmarks, homesteads, trees, lanterns, fences & boulders!
    this.valleyDresser = new ValleyDresser(this.assets);
    this.scene.add(this.valleyDresser.root);

    // Seamless oil-painted valley snow ground plane (receives full 3D Moon, Aurora & Building/Lantern PointLights!)
    this.assets.snowGround.repeat.set(16, 2);
    this.groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 76),
      new THREE.MeshStandardMaterial({
        map: this.assets.snowGround,
        color: 0xe6f2fa,
        roughness: 0.88,
        metalness: 0.04
      })
    );
    this.groundMesh.rotation.x = -Math.PI * 0.5;
    this.groundMesh.position.set(0, 0, -2);
    this.scene.add(this.groundMesh);

    // Luminous powdery snow-mist veils (echoing Reference Image 1's glowing low valley fog!)
    this.horizonMistMat = createScrollingMistMaterial(this.assets.mist, 0.62, -0.022, 0xb0cee0);
    this.horizonMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(110, 6.8), this.horizonMistMat);
    this.horizonMistMesh.position.set(0, 2.8, -17.8);
    this.horizonMistMesh.renderOrder = zToRenderOrder(-17.8);
    this.scene.add(this.horizonMistMesh);

    // Soft billowing snow mist strictly ABOVE y=0 (zero hard intersection lines!)
    this.backMistMat = createScrollingMistMaterial(this.assets.mist, 0.44, -0.04, 0xbcd8e8);
    this.backMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(82, 8.8), this.backMistMat);
    this.backMistMesh.position.set(0, 4.35, -10.8);
    this.backMistMesh.renderOrder = zToRenderOrder(-10.8);
    this.scene.add(this.backMistMesh);

    this.midMistMat = createScrollingMistMaterial(this.assets.mist, 0.18, -0.065, 0xcce4f2);
    this.midMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 5.4), this.midMistMat);
    this.midMistMesh.position.set(0, 2.65, -2.5);
    this.midMistMesh.renderOrder = zToRenderOrder(-2.5);
    this.scene.add(this.midMistMesh);

    this.frontMistMat = createScrollingMistMaterial(this.assets.mist, 0.22, -0.11, 0xd8eefb);
    this.frontMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(58, 4.4), this.frontMistMat);
    this.frontMistMesh.position.set(0, 2.15, 3.2);
    this.frontMistMesh.renderOrder = zToRenderOrder(3.2);
    this.scene.add(this.frontMistMesh);

    // === 2. OIL-PAINTED FARMHOUSE KITCHEN HUB ===
    this.hubMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(19.6, 11.02),
      new THREE.MeshBasicMaterial({ map: this.assets.hubKitchen, fog: false })
    );
    this.hubMesh.position.set(0, 3.1, -3.5);
    this.scene.add(this.hubMesh);

    this.hubWindowGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 1.0),
      new THREE.MeshBasicMaterial({
        map: this.assets.eyeFlare,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.hubWindowGlow.position.set(0.84, 3.45, -3.35);
    this.scene.add(this.hubWindowGlow);

    this.hubFireLight = new THREE.PointLight(0xffaa38, 3.5, 16);
    this.hubFireLight.position.set(-5.2, 2.0, 1.8);
    this.scene.add(this.hubFireLight);

    this.livingHub = new LivingHub(this.assets);
    this.scene.add(this.livingHub.root);

    this.worldVFX = new WorldVFX(this.assets);
    this.scene.add(this.worldVFX.root);
    this.atmo = new Atmosphere(this.scene);

    // === 3. 60FPS SKELETAL QUADRUPED YULE CAT RIG ===
    this.catRig = new CatRig(this.assets);
    this.scene.add(this.catRig.root);

    // === 4. ANIMATED PAINTED SIGGA (FACING LEFT — SPRINTING AWAY FROM THE CAT!) ===
    this.siggaMat = createRimLitSpriteMaterial(this.assets.siggaRun[0]);
    this.siggaMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 2.55), this.siggaMat);
    // Mirror X cleanly so Sigga sprints LEFTWARD away from the chasing Cat on the exact same z=0 plane!
    this.siggaMesh.scale.x = -1;
    this.siggaMesh.position.set(0, 1.13, 0);
    this.siggaMesh.renderOrder = zToRenderOrder(0, 10);
    this.siggaSpritePivot.add(this.siggaMesh);

    // Front-facing Midnight Z-corridor Sigga sprint atlas (11-frame loop, 200x320 cells -> 0.625 aspect)
    const sfMeta = SIGGA_FRONT_RUN_META;
    const sfH = 2.72;
    const sfW = sfH * (sfMeta.cellWidth / sfMeta.cellHeight);
    this.siggaFrontRunMat = createCatAtlasMaterial(
      this.assets.siggaFront.runAtlas,
      sfMeta.cols,
      sfMeta.rows
    );
    const sfRunGeo = new THREE.PlaneGeometry(sfW, sfH);
    sfRunGeo.translate(0, sfH * (0.5 - sfMeta.groundOffsetRatio), 0);
    this.siggaFrontRunMesh = new THREE.Mesh(sfRunGeo, this.siggaFrontRunMat);
    this.siggaFrontRunMesh.position.set(0, 0, 0);
    this.siggaFrontRunMesh.renderOrder = zToRenderOrder(3.8, 10);
    this.siggaFrontRunMesh.visible = false;
    this.siggaSpritePivot.add(this.siggaFrontRunMesh);

    // Front-facing Midnight action poses (Jump / Slide / Brace, 320x320 grounded canvas)
    this.siggaFrontActionMat = new THREE.MeshBasicMaterial({
      map: this.assets.siggaFront.jump,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const sfActGeo = new THREE.PlaneGeometry(sfH, sfH);
    sfActGeo.translate(0, sfH * (0.5 - sfMeta.groundOffsetRatio), 0);
    this.siggaFrontActionMesh = new THREE.Mesh(sfActGeo, this.siggaFrontActionMat);
    this.siggaFrontActionMesh.position.set(0, 0, 0);
    this.siggaFrontActionMesh.renderOrder = zToRenderOrder(3.8, 10);
    this.siggaFrontActionMesh.visible = false;
    this.siggaSpritePivot.add(this.siggaFrontActionMesh);

    // Flowing cloth Scarf streaming behind Sigga's neck!
    this.scarfGeo = new THREE.PlaneGeometry(1.45, 0.24, 8, 1);
    this.scarfMesh = new THREE.Mesh(
      this.scarfGeo,
      new THREE.MeshBasicMaterial({
        color: 0xcf293c,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.scarfMesh.position.set(0.72, 1.28, 0);
    this.scarfMesh.renderOrder = zToRenderOrder(0, 9);
    this.siggaSpritePivot.add(this.scarfMesh);

    this.quickKnitHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.08, 28),
      new THREE.MeshBasicMaterial({
        color: 0xffdc7a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.quickKnitHalo.position.set(0, 1.12, 0);
    this.quickKnitHalo.renderOrder = zToRenderOrder(0, 7);
    this.siggaSpritePivot.add(this.quickKnitHalo);

    this.siggaRoot.add(this.siggaSpritePivot);

    this.telegraphIcons = {
      swipe: buildTelegraphIconTexture('swipe'),
      bite: buildTelegraphIconTexture('bite'),
      gust: buildTelegraphIconTexture('gust'),
      pounce: buildTelegraphIconTexture('pounce')
    };
    this.telegraphSymbolMat = new THREE.MeshBasicMaterial({
      map: this.telegraphIcons.swipe,
      transparent: true,
      depthWrite: false,
      depthTest: false
    });
    this.telegraphSymbolMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.58, 1.58),
      this.telegraphSymbolMat
    );
    this.telegraphSymbolMesh.position.set(0, 2.95, 0.25);
    this.telegraphSymbolMesh.renderOrder = zToRenderOrder(12, 20);
    this.telegraphSymbolMesh.visible = false;
    this.siggaRoot.add(this.telegraphSymbolMesh);

    // Grounded contact shadow directly beneath Sigga's boots on the exact same z=0 snowy track!
    this.siggaShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.65),
      new THREE.MeshBasicMaterial({
        map: this.assets.contactShadow,
        transparent: true,
        opacity: 0.85,
        depthWrite: false
      })
    );
    this.siggaShadow.rotation.x = -Math.PI * 0.5;
    this.siggaShadow.position.set(0, 0.04, 0);
    this.siggaShadow.renderOrder = zToRenderOrder(0, -7);
    this.scene.add(this.siggaShadow);
    this.scene.add(this.siggaRoot);

    // Gluggagægir glowing window-frame rune
    this.gluggaRuneMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.82, 4),
      new THREE.MeshBasicMaterial({
        color: 0xffdf68,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.gluggaRuneMesh.rotation.z = Math.PI * 0.25;
    this.gluggaRuneMesh.renderOrder = zToRenderOrder(2.5);
    this.scene.add(this.gluggaRuneMesh);

    // === 5. FARM STOP SETPIECE (Grounded Farmhouse on LEFT, Cat stalking in from RIGHT!) ===
    const farmGroundShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(10.8, 3.2),
      new THREE.MeshBasicMaterial({
        map: this.assets.contactShadow,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );
    farmGroundShadow.rotation.x = -Math.PI * 0.5;
    farmGroundShadow.position.set(-4.6, 0.03, -1.2);
    farmGroundShadow.renderOrder = zToRenderOrder(-1.3, -4);
    this.farmGroup.add(farmGroundShadow);

    this.farmhouseMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(10.0, 7.0),
      new THREE.MeshLambertMaterial({
        map: this.assets.farmhouse,
        emissive: new THREE.Color(0x283c4e),
        emissiveIntensity: 0.46,
        transparent: true,
        depthWrite: false
      })
    );
    // Zero-bottom-margin farmhouse_grounded.png embedded -0.18 into snow -> solidly seated!
    this.farmhouseMesh.position.set(-4.6, 3.32, -1.3);
    this.farmhouseMesh.renderOrder = zToRenderOrder(-1.3, 0);
    this.farmGroup.add(this.farmhouseMesh);

    // Subtle twinkling Christmas Eve string lights draped along the Farm Stop farmhouse eaves (Ref Image 2!)
    const farmBulbCols = [0xffd86b, 0xff5a5a, 0x5be08c, 0xffcc58, 0xff6259, 0x62e596, 0xffd86b];
    for (let b = 0; b < farmBulbCols.length; b++) {
      const frac = b / (farmBulbCols.length - 1) - 0.5;
      const bulb = new THREE.Mesh(
        new THREE.PlaneGeometry(0.32, 0.32),
        new THREE.MeshBasicMaterial({
          map: this.assets.eyeFlare,
          color: farmBulbCols[b],
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      const sag = Math.sin((b / (farmBulbCols.length - 1)) * Math.PI) * -0.16;
      bulb.position.set(-4.6 + frac * 5.6, 3.72 + sag, -1.2);
      bulb.renderOrder = zToRenderOrder(-1.2, 4);
      this.farmGroup.add(bulb);
      this.farmEaveBulbs.push({ mesh: bulb, phase: b * 1.45 });
    }

    // Framing pine & snow-buried grass beside the Stop farmhouse so the homestead feels inhabited
    const farmPine = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 5.2),
      new THREE.MeshLambertMaterial({
        map: this.assets.valley.pineA,
        emissive: new THREE.Color(0x203244),
        emissiveIntensity: 0.42,
        transparent: true,
        depthWrite: false
      })
    );
    farmPine.position.set(-9.6, 2.46, -2.1);
    farmPine.renderOrder = zToRenderOrder(-2.1, 0);
    this.farmGroup.add(farmPine);

    const farmGrass = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.05),
      new THREE.MeshLambertMaterial({
        map: this.assets.valley.grass,
        emissive: new THREE.Color(0x203244),
        emissiveIntensity: 0.42,
        transparent: true,
        depthWrite: false
      })
    );
    farmGrass.position.set(-0.6, 0.44, -0.9);
    farmGrass.renderOrder = zToRenderOrder(-0.9, 0);
    this.farmGroup.add(farmGrass);

    this.farmWindowSpill = new THREE.Mesh(
      new THREE.PlaneGeometry(7.8, 3.2),
      new THREE.MeshBasicMaterial({
        map: this.assets.warmGlow,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.farmWindowSpill.rotation.x = -Math.PI * 0.5;
    this.farmWindowSpill.position.set(-4.2, 0.06, -0.3);
    this.farmWindowSpill.renderOrder = zToRenderOrder(-1.3, 2);
    this.farmGroup.add(this.farmWindowSpill);

    // Grounded Icelandic stone-and-timber farmyard gatehouse between Sigga (x=0) and the Cat approaching from the right (+x)!
    const farmDoorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.18, 3.6),
      new THREE.MeshBasicMaterial({
        map: this.assets.propDoor,
        transparent: true,
        depthWrite: false
      })
    );
    farmDoorMesh.position.set(0, 1.66, 0);
    farmDoorMesh.renderOrder = zToRenderOrder(-0.18, 2);
    this.farmDoorPivot.position.set(4.1, 0, -0.18);
    this.farmDoorPivot.add(farmDoorMesh);
    this.farmGroup.add(this.farmDoorPivot);

    // Connecting dry-stone & timber yard perimeter fence flanking the gatehouse so it anchors plausibly into the homestead yard
    const farmYardWallR = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.25),
      new THREE.MeshBasicMaterial({
        map: this.assets.propFence,
        transparent: true,
        depthWrite: false
      })
    );
    farmYardWallR.position.set(7.35, 0.52, -0.32);
    farmYardWallR.renderOrder = zToRenderOrder(-0.32, 0);
    this.farmGroup.add(farmYardWallR);

    // Waiting / Saved Child right by the farmhouse door (to Sigga's left!)
    this.childAura = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 2.5),
      new THREE.MeshBasicMaterial({
        map: this.assets.warmGlow,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.childAura.position.set(-1.95, 1.05, -0.15);
    this.childAura.renderOrder = zToRenderOrder(-0.1, -2);
    this.farmGroup.add(this.childAura);

    this.childMat = new THREE.MeshBasicMaterial({
      map: this.assets.childWaiting,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.childMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 2.05), this.childMat);
    // Face RIGHT toward Sigga knitting at the door!
    this.childMesh.scale.x = -1;
    this.childMesh.position.set(-1.95, 0.96, -0.1);
    this.childMesh.renderOrder = zToRenderOrder(-0.1, 0);
    this.farmGroup.add(this.childMesh);

    // Foreground Farm Yard framing elements (in front of Cat & Sigga for genuine 2.5D depth!)
    const farmFgFence = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.45),
      new THREE.MeshBasicMaterial({
        map: this.assets.valley.bgFence,
        color: 0x7b92a5,
        transparent: true,
        depthWrite: false
      })
    );
    farmFgFence.position.set(4.6, 0.58, 2.45);
    farmFgFence.renderOrder = zToRenderOrder(2.45, 0);
    this.farmGroup.add(farmFgFence);

    const farmFgBoulder = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 1.35),
      new THREE.MeshBasicMaterial({
        map: this.assets.valley.boulder,
        color: 0x768fa3,
        transparent: true,
        depthWrite: false
      })
    );
    farmFgBoulder.position.set(-5.2, 0.5, 2.75);
    farmFgBoulder.renderOrder = zToRenderOrder(2.75, 0);
    this.farmGroup.add(farmFgBoulder);

    const farmFgPine = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 5.2),
      new THREE.MeshBasicMaterial({
        map: this.assets.valley.pineB,
        color: 0x5d7488,
        transparent: true,
        depthWrite: false
      })
    );
    farmFgPine.position.set(-7.4, 2.38, 3.6);
    farmFgPine.renderOrder = zToRenderOrder(3.6, 0);
    this.farmGroup.add(farmFgPine);

    this.farmWindowLight = new THREE.PointLight(0xffbf48, 7.5, 18, 1.4);
    this.farmWindowLight.position.set(-4.2, 2.5, 1.4);
    this.farmGroup.add(this.farmWindowLight);

    // 10 snow paw prints marching from the RIGHT yard toward Sigga and the farmhouse!
    for (let i = 0; i < 10; i++) {
      const pm = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 1.15),
        new THREE.MeshBasicMaterial({
          map: this.assets.pawPrint,
          transparent: true,
          opacity: 0.86,
          depthWrite: false
        })
      );
      pm.rotation.x = -Math.PI * 0.48;
      pm.rotation.z = -Math.PI * 0.5;
      pm.position.set(
        11.2 - i * 1.02,
        0.06,
        -0.5 + (i % 2 === 0 ? 0.34 : -0.34)
      );
      pm.renderOrder = zToRenderOrder(-1.0, -5);
      pm.visible = false;
      this.farmGroup.add(pm);
      this.pawPrintPool.push(pm);
    }
    this.farmGroup.visible = false;
    this.scene.add(this.farmGroup);

    // === 6. YULE LAD ENCOUNTER & MIDNIGHT CHURCH (Ahead on LEFT!) ===
    this.yuleLadMat = new THREE.MeshBasicMaterial({
      map: this.assets.yuleLads.hurdaskellir,
      transparent: true,
      depthWrite: false
    });
    this.yuleLadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3.5), this.yuleLadMat);
    this.yuleLadMesh.renderOrder = zToRenderOrder(-0.2, 0);
    this.yuleLadMesh.visible = false;
    this.scene.add(this.yuleLadMesh);

    this.churchMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(9.2, 12.2),
      new THREE.MeshBasicMaterial({
        map: this.assets.church,
        transparent: true,
        depthWrite: false
      })
    );
    this.churchMesh.renderOrder = zToRenderOrder(-2.5, 0);
    this.churchMesh.visible = false;
    this.scene.add(this.churchMesh);

    this.churchGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 6),
      new THREE.MeshBasicMaterial({
        map: this.assets.warmGlow,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.churchGlow.renderOrder = zToRenderOrder(8.2, 0);
    this.churchGlow.visible = false;
    this.scene.add(this.churchGlow);

    this.churchLight = new THREE.PointLight(0xffd268, 9.0, 28, 1.25);
    this.churchLight.visible = false;
    this.scene.add(this.churchLight);

    // === 6B. HEAD-ON Z-AXIS MIDNIGHT CHARGE BLIZZARD CORRIDOR ===
    this.midnightRoadTex = this.assets.midnightLane;
    this.midnightRoadTex.wrapS = THREE.ClampToEdgeWrapping;
    this.midnightRoadTex.wrapT = THREE.RepeatWrapping;
    this.midnightRoadTex.repeat.set(1, 8); // 96 world units / 8 repeats = 12.0 world units per UV tile

    const midRoad = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 96),
      new THREE.MeshStandardMaterial({
        map: this.midnightRoadTex,
        roughness: 0.94,
        metalness: 0.02
      })
    );
    midRoad.rotation.x = -Math.PI * 0.5;
    midRoad.position.set(0, 0, -28);
    this.midnightGroup.add(midRoad);

    // Flanking roadside scenery for the head-on corridor. Every prop re-rolls its painting, size and
    // distance from the road each time it recycles, so the night is never the same 8 props on repeat,
    // and the zone (forest edge, farm lane, village green) follows how far Sigga has run.
    for (let i = 0; i < 16; i++) {
      const propGrp = new THREE.Group();
      const sh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: this.assets.contactShadow,
          transparent: true,
          opacity: 0.55,
          depthWrite: false
        })
      );
      sh.rotation.x = -Math.PI * 0.5;
      sh.userData.orderBias = -4;
      propGrp.add(sh);
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          map: this.assets.valley.farmhouse,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide
        })
      );
      m.userData.orderBias = 0;
      propGrp.add(m);
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 2.6),
        new THREE.MeshBasicMaterial({
          map: this.assets.warmGlow,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      glow.userData.orderBias = 2;
      propGrp.add(glow);
      propGrp.userData.parts = { sh, m, glow };
      propGrp.userData.side = i % 2 === 0 ? -1 : 1;
      propGrp.userData.slot = i;
      this.rollMidnightProp(propGrp, 0, i < 3 ? 1 : 0);
      const zPos = 17.2 - i * 5.2;
      propGrp.position.z = zPos;
      for (const ch of propGrp.children) {
        ch.renderOrder = zToRenderOrder(zPos, (ch.userData.orderBias as number) ?? 0);
      }
      this.midnightGroup.add(propGrp);
      this.midnightProps.push(propGrp);
    }

    this.midnightGroup.visible = false;
    this.scene.add(this.midnightGroup);

    // === 7. TWO-BAND SWIRLING 3D SNOWSTORM PARTICLES (BACK + FOREGROUND) ===
    this.backSnowPositions = new Float32Array(this.backSnowCount * 3);
    this.backSnowSpeeds = new Float32Array(this.backSnowCount * 2);
    for (let i = 0; i < this.backSnowCount; i++) {
      this.backSnowPositions[i * 3] = (Math.random() - 0.5) * 48;
      this.backSnowPositions[i * 3 + 1] = Math.random() * 15;
      this.backSnowPositions[i * 3 + 2] = -16 + Math.random() * 14.5;
      this.backSnowSpeeds[i * 2] = 1.4 + Math.random() * 2.1;
      this.backSnowSpeeds[i * 2 + 1] = Math.random() * Math.PI * 2;
    }
    const backSnowGeo = new THREE.BufferGeometry();
    backSnowGeo.setAttribute('position', new THREE.BufferAttribute(this.backSnowPositions, 3));
    this.backSnowPoints = new THREE.Points(
      backSnowGeo,
      new THREE.PointsMaterial({
        map: this.assets.snowflake,
        size: 0.3,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.backSnowPoints.renderOrder = zToRenderOrder(-1.5);
    this.scene.add(this.backSnowPoints);

    this.snowPositions = new Float32Array(this.snowCount * 3);
    this.snowSpeeds = new Float32Array(this.snowCount * 2);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 42;
      this.snowPositions[i * 3 + 1] = Math.random() * 14;
      this.snowPositions[i * 3 + 2] = 1.2 + Math.random() * 9.5;
      this.snowSpeeds[i * 2] = 1.8 + Math.random() * 2.6;
      this.snowSpeeds[i * 2 + 1] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        map: this.assets.snowflake,
        size: 0.36,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.snowPoints.renderOrder = zToRenderOrder(10.5);
    this.scene.add(this.snowPoints);

    // 3rd Snow Layer: soft large foreground lens-bokeh flakes drifting close to the camera!
    this.bokehSnowPositions = new Float32Array(this.bokehSnowCount * 3);
    this.bokehSnowSpeeds = new Float32Array(this.bokehSnowCount * 2);
    for (let i = 0; i < this.bokehSnowCount; i++) {
      this.bokehSnowPositions[i * 3] = (Math.random() - 0.5) * 32;
      this.bokehSnowPositions[i * 3 + 1] = Math.random() * 11;
      this.bokehSnowPositions[i * 3 + 2] = 7.5 + Math.random() * 4.5;
      this.bokehSnowSpeeds[i * 2] = 2.4 + Math.random() * 3.0;
      this.bokehSnowSpeeds[i * 2 + 1] = Math.random() * Math.PI * 2;
    }
    const bokehGeo = new THREE.BufferGeometry();
    bokehGeo.setAttribute('position', new THREE.BufferAttribute(this.bokehSnowPositions, 3));
    this.bokehSnowPoints = new THREE.Points(
      bokehGeo,
      new THREE.PointsMaterial({
        map: this.assets.snowflake,
        size: 0.96,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.bokehSnowPoints.renderOrder = zToRenderOrder(13.5);
    this.scene.add(this.bokehSnowPoints);

    // === 8. FOOTSTEP / LANDING / SLIDE / FROSTY-BREATH SNOW-PUFF BURSTS ===
    this.burstPositions = new Float32Array(this.burstCapacity * 3);
    for (let i = 0; i < this.burstCapacity; i++) {
      this.burstPool.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, life: 0, maxLife: 0.5 });
      this.burstPositions[i * 3 + 1] = -999;
    }
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(this.burstPositions, 3));
    this.burstPoints = new THREE.Points(
      burstGeo,
      new THREE.PointsMaterial({
        map: this.assets.snowflake,
        size: 0.42,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        color: 0xdcebf5
      })
    );
    this.burstPoints.renderOrder = zToRenderOrder(0.5);
    this.scene.add(this.burstPoints);

    // === 9. SELECTIVE BLOOM + NORDIC PICTURE-BOOK POST-PROCESSING ===
    this.postProcessor = new PostProcessor(
      this.renderer,
      this.scene,
      this.camera,
      container.clientWidth || window.innerWidth,
      Math.max(1, container.clientHeight || window.innerHeight)
    );

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    window.addEventListener('resize', this.handleResize);
  }

  /** 1 = full screen shake and flashes; lower for the "reduce motion" setting. */
  public motionScale = 1;

  public addCameraShake(amount: number): void {
    this.cameraRig.addShake(amount * this.motionScale);
  }

  public triggerVisualFlash(intensity = 0.65, colorHex = 0xffd46a): void {
    this.postProcessor.triggerFlash(intensity * (this.motionScale < 1 ? 0.3 : 1), colorHex);
  }

  /** Render resolution and post-processing cost: high (default), medium, low (no bloom, 1x pixels). */
  public setQuality(tier: 'high' | 'medium' | 'low'): void {
    this.qualityTier = tier;
    this.postProcessor.setQuality(tier);
    this.atmo.setQuality(tier);
    this.catRig.qualityTier = tier;
    // Every lit material loops over every visible light per pixel: fewer lights = much cheaper fill.
    const lights = tier === 'high' ? 5 : tier === 'medium' ? 3 : 1;
    this.propLightPool.forEach((pl, i) => { pl.visible = i < lights; });
    this.handleResize();
  }

  /** Puts the farm gatehouse back together for the next farm. */
  private restoreFarmGate(): void {
    for (const sh of this.farmGateState.shards ?? []) {
      this.farmDoorPivot.remove(sh.mesh);
      sh.mesh.geometry.dispose();
    }
    for (const c of this.farmDoorPivot.children) {
      const m = (c as THREE.Mesh).material as THREE.Material | undefined;
      if (m) m.visible = true;
    }
    this.farmGateState = {};
  }

  /** Cuts an obstacle sprite into a grid of pieces that the Cat's passing sends flying. */
  private shatterObstacle(obj: THREE.Object3D, ud: { shards?: Shard[]; shat?: boolean }, worldX: number): void {
    const targets: THREE.Mesh[] =
      obj instanceof THREE.Mesh
        ? [obj]
        : (obj.children.filter((c) => c instanceof THREE.Mesh && c.visible && (c.geometry as THREE.PlaneGeometry).parameters) as THREE.Mesh[]);
    if (targets.length === 0) return;
    ud.shat = true;
    const shards: Shard[] = [];
    const seed = Math.abs(Math.floor(worldX * 131)) + 7;
    const rnd = (k: number): number => {
      const v = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    let n = 0;
    for (const t of targets) {
      const geo = t.geometry as THREE.PlaneGeometry;
      const mat = t.material as THREE.MeshLambertMaterial;
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const w = bb.max.x - bb.min.x;
      const h = bb.max.y - bb.min.y;
      const ox = (bb.max.x + bb.min.x) / 2 + (t === obj ? 0 : t.position.x);
      const oy = (bb.max.y + bb.min.y) / 2 + (t === obj ? 0 : t.position.y);
      const cols = w > 3 ? 5 : 4;
      const rows = 3;
      const shardMat = mat.clone();
      shardMat.visible = true;
      mat.visible = false; // the whole sprite disappears; the pieces below replace it
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const g = new THREE.PlaneGeometry(w / cols, h / rows);
          const uv = g.attributes.uv as THREE.BufferAttribute;
          for (let k = 0; k < uv.count; k++) {
            uv.setX(k, (i + uv.getX(k)) / cols);
            uv.setY(k, (j + uv.getY(k)) / rows);
          }
          const m = new THREE.Mesh(g, shardMat);
          m.position.set(ox - w / 2 + ((i + 0.5) * w) / cols, oy - h / 2 + ((j + 0.5) * h) / rows, t === obj ? 0 : t.position.z);
          m.renderOrder = t.renderOrder;
          obj.add(m);
          n++;
          shards.push({
            mesh: m,
            vx: -(3 + rnd(n + 40) * 7), // blown on in the Cat's running direction
            vy: 3.5 + rnd(n) * 5 + j * 0.8,
            vz: (rnd(n + 80) - 0.35) * 5,
            spin: (rnd(n + 120) - 0.5) * 16,
            tumble: (rnd(n + 160) - 0.5) * 9,
            landed: false,
            bounced: false,
            floor: 0.04 + rnd(n + 200) * 0.14
          });
        }
      }
    }
    ud.shards = shards;
    this.spawnSnowBurstWorld(worldX, 0.5, 0.3, 16, 2.6);
  }

  private stepShards(obj: THREE.Object3D, shards: Shard[], dt: number): void {
    const d = Math.min(0.05, dt);
    for (const sh of shards) {
      const m = sh.mesh;
      if (sh.landed) {
        m.renderOrder = zToRenderOrder(m.position.z, 7);
        continue;
      }
      sh.vy -= 24 * d;
      m.position.x += sh.vx * d;
      m.position.y += sh.vy * d;
      m.position.z += sh.vz * d;
      m.rotation.z += sh.spin * d;
      m.rotation.x += sh.tumble * d;
      const wy = m.position.y + obj.position.y;
      if (wy <= sh.floor && sh.vy < 0) {
        if (!sh.bounced) {
          sh.bounced = true;
          sh.vy *= -0.32;
          sh.vx *= 0.5;
          sh.vz *= 0.5;
          sh.spin *= 0.4;
          m.position.y = sh.floor - obj.position.y;
        } else {
          sh.landed = true;
          m.position.y = sh.floor - obj.position.y;
          m.rotation.x = 0;
        }
      }
      m.renderOrder = zToRenderOrder(m.position.z, 7);
    }
  }

  public spawnSnowBurstWorld(
    worldX: number,
    y: number,
    z: number,
    count: number,
    spreadX = 2.8,
    upSpeed = 3.2
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.burstCapacity && spawned < count; i++) {
      const p = this.burstPool[i];
      if (p.life <= 0) {
        p.x = worldX + (Math.random() - 0.5) * 0.55;
        p.y = y + Math.random() * 0.22;
        p.z = z + (Math.random() - 0.5) * 0.35;
        p.vx = 1.6 + Math.random() * spreadX;
        p.vy = 0.9 + Math.random() * upSpeed;
        p.maxLife = 0.3 + Math.random() * 0.34;
        p.life = p.maxLife;
        spawned++;
      }
    }
  }

  /** Spawns snow puffs at simulation X (automatically mapped to worldX = -simX, spraying rightward behind Sigga!). */
  public spawnSnowBurst(
    simX: number,
    y: number,
    z: number,
    count: number,
    spreadX = 3.2,
    upSpeed = 3.6
  ): void {
    this.spawnSnowBurstWorld(-simX, y, z, count, spreadX, upSpeed);
  }

  public triggerCleanStitchVFX(simX: number, y: number): void {
    this.worldVFX.triggerCleanStitchBurst(-simX, y);
    this.atmo.stitchFlare(-simX, y, 0);
  }

  /** One-frame hit look: chromatic split, radial smear, desaturation (and lens ice on a heavy hit). */
  public triggerImpact(strength = 0.8, colorHex = 0xff6a4a, ice = 0): void {
    this.postProcessor.motionScale = this.motionScale;
    this.postProcessor.triggerImpact(strength, colorHex);
    if (ice > 0) this.postProcessor.triggerIce(ice);
  }

  public kickAurora(v = 0.5): void {
    this.atmo.kickAurora(v);
  }

  public spawnWoolCollectWisp(simX: number, y: number, isMidnight: boolean): void {
    this.worldVFX.spawnWoolCollectWisp(isMidnight ? 0 : -simX, y + 0.9, isMidnight ? -2.2 : 0);
    this.atmo.spawnThreads(isMidnight ? 0 : -simX, y + 0.9, isMidnight ? -2.2 : 0);
  }

  private lastDt = 1 / 60;

  /**
   * Picks a painting, real-world size and road distance for one midnight roadside prop.
   * progress 0..1 selects the zone; lanternBias forces lamps near the start so the road is lit.
   */
  private rollMidnightProp(grp: THREE.Group, progress: number, lanternBias = 0): void {
    const a = this.assets;
    const parts = grp.userData.parts as { sh: THREE.Mesh; m: THREE.Mesh; glow: THREE.Mesh };
    const side = grp.userData.side as number;
    type Kind = { tex: THREE.Texture; aspect: number; h: number; edge: number; lantern?: boolean; shadow?: number };
    const spruce = (t: THREE.Texture, asp: number, h: number): Kind => ({ tex: t, aspect: asp, h, edge: 8.4 });
    const forest: Kind[] = [
      spruce(a.spruceSlender, 346 / 892, 10.5),
      spruce(a.spruceSnowy, 380 / 892, 9.6),
      spruce(a.spruceWide, 392 / 566, 7.8),
      { tex: a.birchSingle, aspect: 292 / 573, h: 7.4, edge: 7.6 },
      { tex: a.birchTwin, aspect: 292 / 523, h: 7.0, edge: 7.8 },
      { tex: a.valley.boulder, aspect: 280 / 133, h: 1.3, edge: 5.6 },
      { tex: a.propTrailCairn, aspect: 292 / 251, h: 1.4, edge: 5.0 },
      { tex: a.propLanternPost, aspect: 258 / 632, h: 3.2, edge: 4.9, lantern: true }
    ];
    const lane: Kind[] = [
      { tex: a.valley.bgFence, aspect: 480 / 116, h: 1.35, edge: 5.8 },
      { tex: a.valley.stoneRuin, aspect: 420 / 135, h: 1.9, edge: 7.0 },
      { tex: a.valley.hayBarn, aspect: 520 / 394, h: 5.2, edge: 11.5 },
      { tex: a.valley.turfCottage, aspect: 540 / 248, h: 4.3, edge: 11.0 },
      { tex: a.valley.dryingRack, aspect: 320 / 195, h: 2.3, edge: 6.4 },
      { tex: a.propLanternPost, aspect: 258 / 632, h: 3.2, edge: 4.9, lantern: true },
      spruce(a.spruceSnowy, 380 / 892, 9.2),
      { tex: a.birchSingle, aspect: 292 / 573, h: 7.0, edge: 8.0 }
    ];
    const green: Kind[] = [
      { tex: a.propLanternPost, aspect: 258 / 632, h: 3.2, edge: 4.7, lantern: true },
      { tex: a.propLanternPost, aspect: 258 / 632, h: 3.2, edge: 4.7, lantern: true },
      { tex: a.valley.farmhouse, aspect: 688 / 452, h: 5.0, edge: 12.0 },
      { tex: a.valley.turfCottage, aspect: 540 / 248, h: 4.3, edge: 11.0 },
      { tex: a.valley.bgFence, aspect: 480 / 116, h: 1.35, edge: 5.6 },
      spruce(a.spruceSlender, 346 / 892, 9.8),
      { tex: a.propTrailCairn, aspect: 292 / 251, h: 1.4, edge: 5.0 }
    ];
    const pool = progress < 0.34 ? forest : progress < 0.68 ? lane : green;
    let k = pool[Math.floor(Math.random() * pool.length)];
    if (lanternBias) k = pool.find((q) => q.lantern) ?? k;
    // Never put the same painting twice in a row on one side of the road
    if (grp.userData.lastTex === k.tex) k = pool[(pool.indexOf(k) + 1) % pool.length];
    grp.userData.lastTex = k.tex;
    const h = k.h * (0.9 + Math.random() * 0.22);
    const w = h * k.aspect;
    const mat = parts.m.material as THREE.MeshBasicMaterial;
    mat.map = k.tex;
    mat.needsUpdate = true;
    parts.m.scale.set(side > 0 ? -w : w, h, 1);
    parts.m.position.set(0, h * 0.5 - 0.16, 0);
    parts.sh.scale.set(w * 0.95, Math.min(2.6, w * 0.45), 1);
    parts.sh.position.set(0, 0.04, 0);
    parts.glow.visible = Boolean(k.lantern);
    parts.glow.position.set(-side * 0.4, h * 0.7, 0.15);
    grp.position.x = side * (k.edge + Math.random() * 1.6);
  }

  public render(snapshot: SimulationSnapshot, dt: number, time: number): void {
    this.lastDt = Math.min(0.1, Math.max(0.001, dt));
    const inHub = snapshot.phase === 'hub';
    const isMidnight = snapshot.phase === 'midnight';

    // 1. Update Camera FIRST so every parallax layer & UV offset locks to camera.position.x (ZERO wobble!)
    this.cameraRig.update(this.camera, snapshot, dt, time);
    const camX = this.camera.position.x;

    // Toggle Hub vs Outdoor Valley vs Midnight Head-On Z-Corridor
    this.hubMesh.visible = inHub;
    this.hubFireLight.visible = inHub;
    this.hubWindowGlow.visible = false;
    this.livingHub.update(inHub, dt, time);
    if (inHub) {
      this.hubFireLight.intensity =
        3.0 + Math.sin(time * 8.5) * 0.45 + Math.cos(time * 15) * 0.25;
    }

    this.skyMesh.visible = !inHub;
    this.twilightMesh.visible = !inHub && !isMidnight;
    this.auroraMesh.visible = !inHub;
    this.moonGroup.visible = !inHub;
    // Moonbeam shafts rendered as thin sweeping vertical lines; disabled.
    this.moonbeamMesh.visible = false;
    this.mountainMesh.visible = !inHub;
    this.midHillMesh.visible = !inHub && !isMidnight;
    this.groundMesh.visible = !inHub && !isMidnight;
    this.horizonMistMesh.visible = !inHub && !isMidnight;
    this.backMistMesh.visible = !inHub;
    this.midMistMesh.visible = !inHub && !isMidnight;
    this.frontMistMesh.visible = !inHub;
    this.midnightGroup.visible = isMidnight;

    this.siggaRoot.visible = !inHub && snapshot.phase !== 'caught';
    this.siggaShadow.visible = !inHub && snapshot.phase !== 'caught';
    this.backSnowPoints.visible = !inHub;
    this.snowPoints.visible = !inHub;
    this.bokehSnowPoints.visible = !inHub;
    this.burstPoints.visible = !inHub;

    // === MOTIVATED 3D LIGHTING RIG (Moon + Aurora Hemisphere + 6-Light Building/Lantern/Prop Pool) ===
    const auroraShift = 0.5 + 0.5 * Math.sin(time * 0.35);
    this.auroraColorLive.setRGB(
      0.28 + auroraShift * 0.14,
      0.78 + (1 - auroraShift) * 0.12,
      0.74 + auroraShift * 0.2
    );

    if (inHub) {
      this.hemiLight.color.setHex(0x88aac8);
      this.hemiLight.groundColor.setHex(0x5c422c);
      this.hemiLight.intensity = 1.0;
      this.moonLight.intensity = 0.25;
      for (const pl of this.propLightPool) pl.intensity = 0;
    } else {
      // Arc the visible Winter Moon & locked DirectionalLight gently across Stops 1 -> 3 -> Midnight
      const stopNorm = isMidnight ? 1.0 : Math.max(0, Math.min(1, (snapshot.stopIndex - 1) / 2.5));
      const moonOffsetX = isMidnight ? -15.5 : 15.5 - stopNorm * 9.0;
      const moonY = isMidnight ? 17.2 : 15.2 + Math.sin(stopNorm * Math.PI * 0.7) * 3.8;
      this.moonGroup.position.set(camX + moonOffsetX, moonY, -44);
      this.moonLight.position.set(camX + moonOffsetX * 0.85, moonY + 4, 14);
      this.moonLight.target.position.set(camX, 0, 0);
      this.moonLight.target.updateMatrixWorld();

      if (isMidnight) {
        this.hemiLight.color.setHex(0x4c8ab0).lerp(this.auroraColorLive, 0.38);
        this.hemiLight.groundColor.setHex(0x2d4860);
        this.hemiLight.intensity = 1.05;
        this.moonLight.color.setHex(0xb8dcfa);
        this.moonLight.intensity = 0.95;
        (this.scene.fog as THREE.FogExp2).color.setHex(0x162b3e);
      } else if (snapshot.stopIndex === 1) {
        // Stop 1: Bright playful cobalt Christmas twilight + warm peach horizon bounce (Ref Image 2!)
        this.hemiLight.color.setHex(0x78b4e6).lerp(this.auroraColorLive, 0.22);
        this.hemiLight.groundColor.setHex(0x8ca6be);
        this.hemiLight.intensity = 1.52;
        this.moonLight.color.setHex(0xeaf5ff);
        this.moonLight.intensity = 1.25;
        (this.scene.fog as THREE.FogExp2).color.setHex(0x325775);
      } else if (snapshot.stopIndex === 2) {
        // Stop 2: Luminous misty slate-teal valley with strong Aurora light wash (Ref Image 1!)
        this.hemiLight.color.setHex(0x6ab4cc).lerp(this.auroraColorLive, 0.42);
        this.hemiLight.groundColor.setHex(0x7699b0);
        this.hemiLight.intensity = 1.44;
        this.moonLight.color.setHex(0xdcf0ff);
        this.moonLight.intensity = 1.18;
        (this.scene.fog as THREE.FogExp2).color.setHex(0x284d62);
      } else {
        // Stop 3: Crisp starry Nordic blue with rich Aurora glow
        this.hemiLight.color.setHex(0x5c96cc).lerp(this.auroraColorLive, 0.46);
        this.hemiLight.groundColor.setHex(0x5d7e99);
        this.hemiLight.intensity = 1.32;
        this.moonLight.color.setHex(0xcce6ff);
        this.moonLight.intensity = 1.08;
        (this.scene.fog as THREE.FogExp2).color.setHex(0x213e56);
      }

      // The world dims and shivers as the Cat nears (roar = brief flicker)
      const shiver = 1 - this.atmo.dim * 0.22 - Math.max(0, snapshot.cat.jawOpen - 0.5) * 0.12 * (0.5 + 0.5 * Math.sin(time * 58));
      this.hemiLight.intensity *= shiver;
      this.moonLight.intensity *= shiver;

      // Snap our 6 reusable 3D PointLights to the nearest active cottages, lanterns, Farm doorway & wool pickups!
      let usedLights = 0;
      if (snapshot.phase === 'road') {
        const emitters = this.valleyDresser.getActiveLightSources(camX, 5);
        for (const em of emitters) {
          const pl = this.propLightPool[usedLights++];
          const flicker = 0.88 + Math.sin(time * 7.2 + em.phase) * 0.1 + Math.cos(time * 13.1 + em.phase) * 0.05;
          pl.color.setHex(em.color);
          pl.position.set(em.x, em.y, em.z);
          pl.intensity = em.intensity * flicker;
          pl.distance = em.distance;
        }
        // Reserve slot 6 for the closest glowing wool skein pickup on the road!
        let nearestWoolX: number | null = null;
        let nearestWoolY = 1.2;
        let bestDist = 14;
        for (const pk of snapshot.pickups) {
          if (pk.collected) continue;
          const d = Math.abs(pk.x - snapshot.player.x);
          if (d < bestDist) {
            bestDist = d;
            nearestWoolX = -pk.x;
            nearestWoolY = pk.y;
          }
        }
        if (nearestWoolX !== null && usedLights < this.propLightPool.length) {
          const pl = this.propLightPool[usedLights++];
          pl.color.setHex(0xffe07a);
          pl.position.set(nearestWoolX, nearestWoolY + 0.35, 1.2);
          pl.intensity = 3.2;
          pl.distance = 8.0;
        }
      } else if (snapshot.phase === 'farm') {
        const fx = -snapshot.player.x;
        // Farmhouse eaves festive glow + gatehouse lantern light
        const pl0 = this.propLightPool[usedLights++];
        pl0.color.setHex(0xffc966);
        pl0.position.set(fx - 3.4, 3.6, 0.8);
        pl0.intensity = 5.5 + Math.sin(time * 5.2) * 0.5;
        pl0.distance = 16;

        const pl1 = this.propLightPool[usedLights++];
        pl1.color.setHex(0xffb84d);
        pl1.position.set(fx + 3.2, 2.8, 0.8);
        pl1.intensity = 4.6 + Math.sin(time * 7.5) * 0.45;
        pl1.distance = 13;
      } else if (isMidnight) {
        // Warm roadside lantern glow along the Midnight corridor
        const pl0 = this.propLightPool[usedLights++];
        pl0.color.setHex(0xffc864);
        pl0.position.set(4.5, 2.8, -6.5);
        pl0.intensity = 5.2 + Math.sin(time * 6.8) * 0.4;
        pl0.distance = 18;

        const pl1 = this.propLightPool[usedLights++];
        pl1.color.setHex(0xffe07a);
        pl1.position.set(0, 1.2, 1.8);
        pl1.intensity = 3.4;
        pl1.distance = 12;
      }
      for (let i = usedLights; i < this.propLightPool.length; i++) {
        this.propLightPool[i].intensity = 0;
      }
    }

    const auroraWeight = isMidnight ? 0.44 : snapshot.stopIndex >= 2 ? 0.36 : 0.22;
    this.valleyDresser.update(
      camX,
      snapshot.phase === 'road',
      dt,
      time,
      snapshot.windIntensity,
      this.auroraColorLive,
      auroraWeight
    );

    if (!inHub) {
      this.skyMesh.position.x = camX;
      this.twilightMesh.position.x = camX;
      this.auroraMesh.position.x = camX;
      this.moonbeamMesh.position.x = camX;
      this.mountainMesh.position.x = camX;
      this.backMistMesh.position.x = camX;
      this.frontMistMesh.position.x = camX;

      // Stop 1 warm peach-gold Christmas Eve twilight horizon glow (Ref Image 2!), fading gently by Stop 3
      this.twilightMat.uniforms.uOpacity.value =
        snapshot.stopIndex === 1 ? 0.48 : snapshot.stopIndex === 2 ? 0.16 : 0.0;

      this.auroraMat.uniforms.uTime.value = time;
      const auroraBase = isMidnight
        ? 0.56
        : snapshot.stopIndex >= 2
          ? 0.48
          : 0.34;
      this.auroraMat.uniforms.uIntensity.value =
        auroraBase * (1 - snapshot.whiteoutIntensity * 0.35) * (1 + this.atmo.auroraBoost * 0.9);

      this.moonbeamMat.uniforms.uTime.value = time;
      this.moonbeamMat.uniforms.uOpacity.value =
        (isMidnight ? 0.14 : 0.13) * (1 - snapshot.whiteoutIntensity * 0.45);

      // Tint the luminous ground snow-fog subtly with live Aurora + moonlight!
      (this.backMistMat.uniforms.uTint.value as THREE.Color)
        .setHex(0xc2dce9)
        .lerp(this.auroraColorLive, auroraWeight * 0.45);
      (this.midMistMat.uniforms.uTint.value as THREE.Color)
        .setHex(0xd0e7f4)
        .lerp(this.auroraColorLive, auroraWeight * 0.32);

      if (isMidnight) {
        // Place front snow-mist veil genuinely in front of Sigga (z=-2.2) along the Z-corridor!
        this.frontMistMesh.position.z = 6.2;
        this.frontMistMesh.renderOrder = zToRenderOrder(6.2);
        this.burstPoints.renderOrder = zToRenderOrder(-1.2);

        // Unified 1:1 world-space -Z velocity: as Sigga runs TOWARD the camera (+Z),
        // the road surface, every flanking prop, and every obstacle rush AWAY (-Z) at identical speed (ZERO sliding!).
        const MIDNIGHT_Z_SCALE = 0.42;
        const worldDz = snapshot.player.speed * MIDNIGHT_Z_SCALE * dt;
        // midRoad is 96 units long with repeat.y = 8 -> 12.0 world units per UV repeat
        this.midnightRoadTex.offset.y -= worldDz / 12.0;
        for (const prop of this.midnightProps) {
          prop.position.z -= worldDz;
          if (prop.position.z < -66.0) {
            prop.position.z += 83.2;
            this.rollMidnightProp(prop, Math.min(1, snapshot.phaseTimer / Math.max(1, snapshot.phaseDuration)));
          }
          for (const ch of prop.children) {
            ch.renderOrder = zToRenderOrder(
              prop.position.z,
              (ch.userData.orderBias as number) ?? 0
            );
          }
        }
        this.assets.valleySky.offset.x = time * 0.004;
      } else {
        this.frontMistMesh.position.z = 3.2;
        this.frontMistMesh.renderOrder = zToRenderOrder(3.2);
        this.burstPoints.renderOrder = zToRenderOrder(0.45);

        this.midHillMesh.position.x = camX;
        this.groundMesh.position.x = camX;
        this.horizonMistMesh.position.x = camX;
        this.midMistMesh.position.x = camX;

        this.assets.valleySky.offset.x = camX * 0.0022 - time * 0.0025;
        this.applyStopTheme(snapshot.phase === 'midnight' ? 0 : snapshot.stopIndex);
        const themeTex = this.themeTextures();
        themeTex.mountains.offset.x = camX * 0.0052;
        themeTex.midground.offset.x = camX * 0.0125;
        this.assets.snowGround.offset.x = camX * (16 / 180);
      }

      const windFactor = 1 + snapshot.windIntensity * 2.2;
      this.horizonMistMat.uniforms.uTime.value = time;
      this.backMistMat.uniforms.uTime.value = time;
      this.midMistMat.uniforms.uTime.value = time * windFactor;
      this.frontMistMat.uniforms.uTime.value = time * windFactor * 1.25;
      this.frontMistMat.uniforms.uOpacity.value = 0.18 + snapshot.whiteoutIntensity * 0.34;

      // Subtle frosty breath puffs from Sigga in the freezing Christmas Eve air
      this.breathTimer += dt;
      const breathInterval = snapshot.phase === 'farm' ? 1.55 : 1.05;
      if (this.breathTimer >= breathInterval && snapshot.phase !== 'caught') {
        this.breathTimer = 0;
        const siggaWorldX = isMidnight ? 0.0 : -snapshot.player.x;
        const siggaWorldZ = isMidnight ? -2.0 : 0.12;
        this.spawnSnowBurstWorld(
          siggaWorldX + (isMidnight ? 0.05 : -0.22),
          snapshot.player.y + 1.48,
          siggaWorldZ,
          3,
          1.35,
          1.25
        );
      }

      this.updateSiggaAnimation(snapshot, dt, time);
      this.updateFarmVisuals(snapshot, time);
      this.updateYuleLadVisuals(snapshot, time);
      this.updateChurchVisuals(snapshot);
      this.syncRoadEntities(snapshot, time);
      this.updateGluggaRune(snapshot, time);
      this.worldVFX.update(snapshot, dt, time);
      this.updateSnowParticles(camX, snapshot.windIntensity, isMidnight, dt, time);
      this.updateSnowBursts(dt);
    }

    this.catRig.motionScale = this.motionScale;
    const pawLifts = this.catRig.update(snapshot, dt, time);
    for (const ev of pawLifts) {
      this.spawnSnowBurstWorld(ev.worldX, ev.worldY, ev.worldZ, 7, 2.8, 2.6);
      this.worldVFX.spawnFootprint(ev.worldX, ev.worldZ, true);
      // Shake loose soft snow puffs from overhead pine boughs & eaves on heavy Cat footfalls
      if (!isMidnight && Math.random() < 0.45) {
        this.spawnSnowBurstWorld(ev.worldX - 3.0, 4.6 + Math.random() * 1.6, -4.5, 4, 1.4, 0.5);
      }
    }

    if (this.qaHook) (window as unknown as { __scene?: THREE.Scene }).__scene = this.scene;
    this.syncSetPieceVisuals(snapshot, dt, time);

    // === Painted atmosphere: shadows, light pools, weather, silhouettes, eye light ===
    this.atmo.motionScale = this.motionScale;
    this.postProcessor.motionScale = this.motionScale;
    const catRoot = this.catRig.root.position;
    this.catRig.getEyeWorld(this.eyeTmp, isMidnight);
    const sx = isMidnight ? 0 : -snapshot.player.x;
    this.atmo.update({
      snapshot,
      dt,
      time,
      camX,
      camera: this.camera,
      inHub,
      isMidnight,
      emitters: !inHub && (snapshot.phase === 'road' || isMidnight)
        ? this.valleyDresser.getActiveLightSources(camX, 5)
        : [],
      siggaX: sx,
      siggaY: snapshot.player.y,
      siggaZ: isMidnight ? -2.2 : 0,
      catX: catRoot.x,
      catZ: catRoot.z,
      eye: this.eyeTmp,
      moonDirX: Math.sign(this.moonGroup.position.x - camX) || 1,
      farmDoor: snapshot.phase === 'farm' ? { x: -snapshot.player.x + 4.1, z: -0.18 } : null
    });
    this.postProcessor.setDim(inHub ? 0 : this.atmo.dim);
    // Amber eye halo: project the eye into screen space
    this.eyeTmp.project(this.camera);
    const onScreen = Math.abs(this.eyeTmp.x) < 1.05 && Math.abs(this.eyeTmp.y) < 1.05 && this.eyeTmp.z < 1;
    this.postProcessor.setEye(
      this.eyeTmp.x * 0.5 + 0.5,
      this.eyeTmp.y * 0.5 + 0.5,
      onScreen && !inHub ? this.atmo.eyeStrength * (0.5 + snapshot.cat.eyeFlare * 0.9) : 0
    );

    this.muxLights();
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.postProcessor.render(snapshot, dt, time);
  }

  private updateSiggaAnimation(
    snapshot: SimulationSnapshot,
    dt: number,
    time: number
  ): void {
    const p = snapshot.player;
    const isMidnight = snapshot.phase === 'midnight';
    const worldX = isMidnight ? 0.0 : -p.x;
    const worldZ = isMidnight ? -2.2 : 0;
    this.siggaRoot.position.set(worldX, p.y, worldZ);

    this.siggaShadow.renderOrder = zToRenderOrder(worldZ, -7);
    this.quickKnitHalo.renderOrder = zToRenderOrder(worldZ, 7);
    this.scarfMesh.renderOrder = isMidnight
      ? zToRenderOrder(worldZ - 0.58, 0)
      : zToRenderOrder(worldZ, 9);
    this.siggaMesh.renderOrder = zToRenderOrder(worldZ, 10);
    this.siggaFrontRunMesh.renderOrder = zToRenderOrder(worldZ, 10);
    this.siggaFrontActionMesh.renderOrder = zToRenderOrder(worldZ, 10);

    // Jump takeoff & landing squash-and-stretch + snow bursts
    if (this.wasGrounded && !p.grounded) {
      this.scaleSpringX = 0.88;
      this.scaleSpringY = 1.15;
      this.spawnSnowBurstWorld(worldX, 0.1, worldZ + 0.2, 10, 2.5, 3.2);
    } else if (!this.wasGrounded && p.grounded) {
      this.scaleSpringX = 1.16;
      this.scaleSpringY = 0.84;
      this.spawnSnowBurstWorld(worldX, 0.1, worldZ + 0.2, 14, 3.8, 3.5);
    }
    this.wasGrounded = p.grounded;

    const springDamp = 1 - Math.exp(-dt * 14);
    this.scaleSpringX += (1 - this.scaleSpringX) * springDamp;
    this.scaleSpringY += (1 - this.scaleSpringY) * springDamp;

    const opacity = p.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0 ? 0.52 : 1.0;
    let tiltZ = 0;
    let bounceY = 0;

    if (isMidnight) {
      // === FRONT-FACING MIDNIGHT Z-AXIS SPRINT + JUMP/SLIDE/BRACE ===
      this.siggaMesh.visible = false;

      if (p.sliding || p.bracing || !p.grounded) {
        this.siggaFrontRunMesh.visible = false;
        this.siggaFrontActionMesh.visible = true;

        let frontActTex: THREE.Texture;
        if (p.sliding) {
          frontActTex = this.assets.siggaFront.slide;
          this.slideDustAccum += dt * 30;
          if (this.slideDustAccum >= 1) {
            this.slideDustAccum -= 1;
            this.spawnSnowBurstWorld(worldX, p.y + 0.12, worldZ + 0.35, 3, 2.6, 2.2);
          }
        } else if (p.bracing) {
          frontActTex = this.assets.siggaFront.brace;
        } else {
          frontActTex = this.assets.siggaFront.jump;
          tiltZ = Math.sin(time * 8) * 0.03;
        }

        if (this.siggaFrontActionMat.map !== frontActTex) {
          this.siggaFrontActionMat.map = frontActTex;
          this.siggaFrontActionMat.needsUpdate = true;
        }
        this.siggaFrontActionMat.opacity = opacity;
      } else {
        this.siggaFrontRunMesh.visible = true;
        this.siggaFrontActionMesh.visible = false;

        const sfMeta = SIGGA_FRONT_RUN_META;
        const speedFactor = p.quickKnitting ? 0.65 : Math.max(0.95, p.speed * 0.145);
        this.siggaFrontCycle = (this.siggaFrontCycle + dt * speedFactor) % 1;
        const fIdx = Math.floor(this.siggaFrontCycle * sfMeta.frameCount) % sfMeta.frameCount;
        this.siggaFrontRunMat.uniforms.uFrameA.value = fIdx;
        this.siggaFrontRunMat.uniforms.uOpacity.value = opacity;

        if (fIdx !== this.prevSiggaFrontFrame) {
          if (sfMeta.footstepFrames.includes(fIdx)) {
            const sideX = fIdx === 2 ? 0.25 : -0.25;
            this.spawnSnowBurstWorld(worldX + sideX, p.y + 0.08, worldZ + 0.25, 5, 2.2, 2.0);
          }
          this.prevSiggaFrontFrame = fIdx;
        }
        tiltZ = p.stumbleTimer > 0 ? Math.sin(time * 22) * 0.1 : 0;
      }
    } else {
      // === SIDE-PROFILE ROAD / FARM / YULE LAD ===
      this.siggaMesh.visible = true;
      this.siggaFrontRunMesh.visible = false;
      this.siggaFrontActionMesh.visible = false;

      let targetTex: THREE.Texture;
      if (snapshot.phase === 'farm' || p.quickKnitting) {
        targetTex = this.assets.siggaKnit;
        if (snapshot.farm?.knittingActive) {
          const beatPulse = Math.exp(
            -Math.min(snapshot.farm.beatPhase, 1 - snapshot.farm.beatPhase) * 14
          );
          bounceY = beatPulse * 0.08;
        }
      } else if (p.sliding) {
        targetTex = this.assets.siggaSlide;
        this.slideDustAccum += dt * 30;
        if (this.slideDustAccum >= 1) {
          this.slideDustAccum -= 1;
          this.spawnSnowBurstWorld(worldX + 0.3, p.y + 0.12, worldZ + 0.1, 2, 3.4, 2.2);
        }
      } else if (p.bracing) {
        targetTex = this.assets.siggaBrace;
      } else if (!p.grounded) {
        targetTex = this.assets.siggaJump;
        tiltZ = Math.max(-0.18, Math.min(0.18, -p.vy * 0.015));
      } else {
        const frameIdx = Math.floor(p.stridePhase * 1.15) % 4;
        targetTex = this.assets.siggaRun[frameIdx];
        bounceY = Math.abs(Math.sin(p.stridePhase * 1.15 * Math.PI * 0.5)) * 0.12;
        tiltZ = p.stumbleTimer > 0 ? 0.14 : p.sprintTimer > 0 ? 0.12 : 0.04;

        const stepCount = Math.floor(p.stridePhase * 0.575);
        if (stepCount !== this.lastFootstepStep && (snapshot.phase === 'road' || p.sprintTimer > 0)) {
          this.lastFootstepStep = stepCount;
          this.spawnSnowBurstWorld(
            worldX + 0.2,
            p.y + 0.08,
            worldZ + 0.1,
            p.sprintTimer > 0 ? 7 : 4,
            p.sprintTimer > 0 ? 3.2 : 2.2,
            1.9
          );
          this.worldVFX.spawnFootprint(worldX + 0.18, worldZ, false);
        }
      }

      if (this.siggaMat.uniforms.uMap.value !== targetTex) {
        this.siggaMat.uniforms.uMap.value = targetTex;
      }
      this.siggaMat.uniforms.uOpacity.value = opacity;

      // Dynamic warm rim-light from nearby lanterns, farmhouse windows, and Yule Cat's amber eyes
      this.siggaMat.uniforms.uRimIntensity.value = this.atmo.rimIntensity;
      this.siggaMat.uniforms.uRimSide.value = this.atmo.rimSide;
      (this.siggaMat.uniforms.uRimColor.value as THREE.Color).copy(this.atmo.rimColor);
      (this.siggaMat.uniforms.uTint.value as THREE.Color).copy(this.atmo.tint);
      (this.siggaMat.uniforms.uAuroraColor.value as THREE.Color).copy(this.auroraColorLive);
      this.siggaMat.uniforms.uAuroraFill.value = snapshot.phase === 'farm' ? 0.12 : 0.24;
    }

    const baseScale = p.hitboxScale * (isMidnight ? 1.14 : 1.0);
    this.siggaSpritePivot.scale.set(
      baseScale * this.scaleSpringX,
      baseScale * this.scaleSpringY,
      1
    );
    this.siggaSpritePivot.position.y = bounceY;
    this.siggaSpritePivot.rotation.z = tiltZ;

    // Grounded contact shadow on the snow directly under Sigga's boots on the shared track!
    const airFade = Math.max(0.18, 1 - p.y * 0.22);
    this.siggaShadow.position.set(worldX, p.onRoof ? p.y + 0.04 : 0.04, worldZ);
    this.siggaShadow.scale.setScalar(baseScale * airFade);
    (this.siggaShadow.material as THREE.MeshBasicMaterial).opacity = 0.8 * airFade;

    // Flowing cloth Scarf ribbon streaming behind Sigga's neck (+X on Road, -Z during Midnight!)
    const hasScarf = snapshot.garments.includes('scarf');
    this.scarfMesh.visible = hasScarf;
    if (hasScarf) {
      const posAttr = this.scarfGeo.attributes.position as THREE.BufferAttribute;
      const windAmp = 0.12 + snapshot.windIntensity * 0.22 + (p.gliding ? 0.14 : 0);
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const tailFrac = Math.max(0, (vx + 0.725) / 1.45);
        const wave = Math.sin(time * 14 - tailFrac * 5.2) * windAmp * tailFrac;
        const baseY = i < posAttr.count / 2 ? 0.12 : -0.12;
        posAttr.setY(i, baseY + wave + (p.gliding ? tailFrac * 0.35 : -tailFrac * 0.12));
      }
      posAttr.needsUpdate = true;
      if (isMidnight) {
        this.scarfMesh.rotation.y = Math.PI * 0.5;
        this.scarfMesh.position.set(0.22, p.sliding ? 0.85 : 1.48, -0.58);
      } else {
        this.scarfMesh.rotation.y = 0;
        this.scarfMesh.position.set(0.68, p.sliding ? 0.78 : 1.28, 0);
      }
    }

    const haloMat = this.quickKnitHalo.material as THREE.MeshBasicMaterial;
    if (p.quickKnitting) {
      haloMat.opacity = 0.82;
      this.quickKnitHalo.scale.setScalar(0.55 + p.quickKnitProgress * 0.55);
      this.quickKnitHalo.rotation.z = time * 4.5;
    } else {
      haloMat.opacity = 0;
    }

    const atk = snapshot.cat.attack;
    const showSymbol =
      (snapshot.phase === 'road' || snapshot.phase === 'midnight') &&
      atk.type !== null &&
      (atk.stage === 'telegraph' || atk.stage === 'active');
    this.telegraphSymbolMesh.visible = showSymbol;
    if (showSymbol && atk.type) {
      const iconTex = this.telegraphIcons[atk.type];
      if (this.telegraphSymbolMat.map !== iconTex) {
        this.telegraphSymbolMat.map = iconTex;
        this.telegraphSymbolMat.needsUpdate = true;
      }
      const actionWindow =
        atk.type === 'swipe' ? 0.65 : atk.type === 'bite' ? 0.72 : Infinity;
      const inNowWindow =
        atk.stage === 'active' || (atk.stage === 'telegraph' && atk.timer <= actionWindow);
      const pulse =
        this.motionScale < 1
          ? 1.0
          : inNowWindow
            ? 1.12 + 0.08 * Math.sin(time * 22)
            : 0.94 + 0.06 * Math.sin(time * 10);
      this.telegraphSymbolMesh.position.set(0, isMidnight ? 3.25 : 2.95, 0.25);
      this.telegraphSymbolMesh.scale.setScalar(pulse);
      this.telegraphSymbolMat.opacity = atk.stage === 'active' ? 0.96 : 1.0;
    }
  }

  private updateFarmVisuals(snapshot: SimulationSnapshot, time: number): void {
    const isFarm = snapshot.phase === 'farm' && snapshot.farm !== null;
    this.farmGroup.visible = isFarm;
    if (!isFarm || !snapshot.farm) {
      this.farmGateArmed = false;
      if (this.farmGateState.shat) this.restoreFarmGate();
      return;
    }

    this.farmGroup.position.set(-snapshot.player.x, 0, 0);
    const nextChildTex = snapshot.farm.childSaved
      ? this.assets.childSaved
      : this.assets.childWaiting;
    if (this.childMat.map !== nextChildTex) {
      this.childMat.map = nextChildTex;
      this.childMat.needsUpdate = true;
    }

    if (snapshot.farm.childSaved) {
      this.childMesh.position.y = 0.96 + Math.abs(Math.sin(time * 7.5)) * 0.16;
      this.childMesh.rotation.z = 0;
      (this.childAura.material as THREE.MeshBasicMaterial).opacity = 0.88;
      this.childAura.scale.setScalar(1.25 + Math.sin(time * 6) * 0.1);
    } else {
      this.childMesh.position.y = 0.96;
      this.childMesh.rotation.z = Math.sin(time * 16) * 0.015;
      (this.childAura.material as THREE.MeshBasicMaterial).opacity =
        0.42 + Math.sin(time * 3.5) * 0.12;
      this.childAura.scale.setScalar(1.0);
    }

    // Audio-visual synergy: sync warm farmhouse window candlelight pulse to the knitting rhythm!
    const knitBeatPulse = snapshot.farm.knittingActive
      ? Math.exp(-Math.min(snapshot.farm.beatPhase, 1 - snapshot.farm.beatPhase) * 14)
      : 0;
    this.farmWindowLight.intensity =
      6.8 + Math.sin(time * 6.5) * 0.7 + knitBeatPulse * 3.4 + (snapshot.farm.childSaved ? 2.2 : 0);
    (this.farmWindowSpill.material as THREE.MeshBasicMaterial).opacity =
      0.72 + Math.sin(time * 5.2) * 0.08 + knitBeatPulse * 0.18;

    // Keep the heavy stone-and-timber farmyard gatehouse completely rigid (no building wiggle)...
    this.farmDoorPivot.rotation.set(0, 0, 0);
    this.farmDoorPivot.scale.set(1, 1, 1);
    // ...until the Cat arrives: it tears the gatehouse apart and the wreckage stays for the whole farm.
    this.farmDoorPivot.getWorldPosition(this.farmGateWorld);
    this.catRig.getEyeWorld(this.eyeTmp, false);
    // Armed once the Cat has been seen on its way in from the right; it wrecks the gatehouse as its head arrives.
    if (this.eyeTmp.x > this.farmGateWorld.x + 2.6) this.farmGateArmed = true;
    if (this.farmGateArmed && !this.farmGateState.shat && this.eyeTmp.x < this.farmGateWorld.x + 1.2) {
      this.shatterObstacle(this.farmDoorPivot, this.farmGateState, this.farmGateWorld.x);
    }
    if (this.farmGateState.shards) this.stepShards(this.farmDoorPivot, this.farmGateState.shards, this.lastDt);

    // Gentle festive twinkle on the farmhouse eaves Christmas string lights
    for (const b of this.farmEaveBulbs) {
      (b.mesh.material as THREE.MeshBasicMaterial).opacity =
        0.74 + Math.sin(time * 4.5 + b.phase) * 0.22;
    }

    for (let i = 0; i < this.pawPrintPool.length; i++) {
      this.pawPrintPool[i].visible = i < snapshot.farm.pawPrints;
    }
  }

  private updateYuleLadVisuals(snapshot: SimulationSnapshot, time: number): void {
    const active = snapshot.phase === 'yule_lad' && snapshot.yuleLad !== null;
    this.yuleLadMesh.visible = active;
    if (!active || !snapshot.yuleLad) return;

    const lad: BoonId = snapshot.yuleLad.featuredLad;
    this.yuleLadMat.map = this.assets.yuleLads[lad];
    this.yuleLadMat.needsUpdate = true;

    // Distinct signature folklore animation for each of the 4 Yule Lads!
    const baseX = -snapshot.player.x - 3.2;
    let dx = 0;
    let dy = 0;
    let rotZ = 0;
    let scX = 1;
    let scY = 1;

    if (lad === 'hurdaskellir') {
      // Door-Slammer: sharp rhythmic door-rattling thump
      const slam = Math.pow(Math.max(0, Math.sin(time * 4.2)), 6);
      dx = -slam * 0.22;
      dy = slam * 0.14;
      rotZ = slam * 0.09;
    } else if (lad === 'gluggagaegir') {
      // Window-Peeper: leans forward and back curiously peering through frosted glass
      const peer = Math.sin(time * 2.1);
      dx = peer * 0.28;
      dy = Math.abs(peer) * 0.08;
      rotZ = -peer * 0.08;
    } else if (lad === 'bjugnakraekir') {
      // Sausage-Swiper: playful dangling pendulum sway
      rotZ = Math.sin(time * 3.4) * 0.09;
      dy = Math.sin(time * 6.8) * 0.06;
    } else if (lad === 'stekkjarstaur') {
      // Sheep-Cote Clod: stiff-legged double hop, one leg after the other
      const hop = Math.abs(Math.sin(time * 3.6));
      const hop2 = Math.abs(Math.sin(time * 7.2)) * 0.4;
      dy = hop * 0.42 + hop2 * 0.12;
      rotZ = Math.sin(time * 3.6) * 0.07;
    } else if (lad === 'thvorusleikir') {
      // Spoon-Licker: a slow, dreamy sway as he licks the wooden spoon
      rotZ = Math.sin(time * 1.7) * 0.11;
      dx = Math.sin(time * 1.7) * 0.12;
      dy = Math.abs(Math.sin(time * 3.4)) * 0.05;
      scY = 1 + Math.sin(time * 3.4) * 0.025;
    } else {
      // Stúfur (Stubby): eager short-legged hopping bounce!
      const hop = Math.abs(Math.sin(time * 6.4));
      dy = hop * 0.34;
      scY = 0.94 + hop * 0.12;
      scX = 1.04 - hop * 0.06;
    }

    this.yuleLadMesh.position.set(baseX + dx, 1.75 + dy, -0.2);
    this.yuleLadMesh.rotation.z = rotZ;
    this.yuleLadMesh.scale.set(scX, scY, 1);
  }

  private updateChurchVisuals(snapshot: SimulationSnapshot): void {
    const isVictory = snapshot.phase === 'victory';
    const isMidnight = snapshot.phase === 'midnight';
    this.churchMesh.visible = isVictory;
    this.churchGlow.visible = isVictory || isMidnight;
    this.churchLight.visible = isVictory || isMidnight;

    if (isVictory) {
      const churchX = -snapshot.player.x - 5.6;
      this.churchMesh.position.set(churchX, 5.2, -2.5);
      this.churchGlow.position.set(churchX, 2.2, -2.2);
      this.churchGlow.renderOrder = zToRenderOrder(-2.2);
      this.churchLight.position.set(churchX + 1.2, 3.8, 0.8);
      this.churchLight.intensity = 10.0;
    } else if (isMidnight) {
      // Warm golden sanctuary glow swells from the foreground church doors as Midnight nears completion!
      const prog = Math.min(1, snapshot.phaseTimer / Math.max(1, snapshot.phaseDuration));
      this.churchGlow.position.set(0, 0.4, 11.2);
      this.churchGlow.renderOrder = zToRenderOrder(11.2);
      (this.churchGlow.material as THREE.MeshBasicMaterial).opacity = 0.25 + prog * 0.65;
      this.churchLight.position.set(0, 2.8, 12.2);
      this.churchLight.intensity = 2.0 + prog * 11.0;
    }
  }

  private updateGluggaRune(snapshot: SimulationSnapshot, time: number): void {
    const mat = this.gluggaRuneMesh.material as THREE.MeshBasicMaterial;
    const atk = snapshot.cat.attack;
    if (atk.stage === 'telegraph' && atk.earlyReveal) {
      this.lastGluggaRuneTimer = 0.25;
      mat.opacity = 0.78 + Math.sin(time * 16) * 0.2;
      const rx = snapshot.phase === 'midnight' ? 0 : -snapshot.player.x + 2.6;
      const rz = snapshot.phase === 'midnight' ? 2.5 : 0.9;
      this.gluggaRuneMesh.position.set(rx, 3.9, rz);
      this.gluggaRuneMesh.scale.setScalar(1 + Math.sin(time * 10) * 0.12);
    } else {
      this.lastGluggaRuneTimer = Math.max(0, this.lastGluggaRuneTimer - 0.016);
      mat.opacity = this.lastGluggaRuneTimer * 2.2;
    }
  }

  private orbitSausage: THREE.Mesh | null = null;
  private sledMesh: THREE.Mesh | null = null;
  private slickMeshes: THREE.Mesh[] = [];
  private roofLift = 0;

  /** Orbiting sausage guard, slippery wool trails, sled, and the rooftop Cat. */
  private syncSetPieceVisuals(snapshot: SimulationSnapshot, dt: number, time: number): void {
    const road = snapshot.phase === 'road';
    const p = snapshot.player;
    const sx = -p.x;

    // Bjúgnakrækir: a sausage circles Sigga until it snatches a swipe
    const showOrbit = road && snapshot.boons.includes('bjugnakraekir') && snapshot.orbitReady;
    if (showOrbit && !this.orbitSausage) {
      this.orbitSausage = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62, 0.62),
        new THREE.MeshBasicMaterial({
          map: this.assets.sausageDecoy,
          transparent: true,
          depthWrite: false
        })
      );
      this.scene.add(this.orbitSausage);
    }
    if (this.orbitSausage) {
      this.orbitSausage.visible = showOrbit;
      if (showOrbit) {
        const a = time * 3.1;
        this.orbitSausage.position.set(sx + Math.cos(a) * 0.95, p.y + 1.05 + Math.sin(a) * 0.38, Math.sin(a) * 0.3);
        this.orbitSausage.rotation.z = a;
        this.orbitSausage.renderOrder = zToRenderOrder(Math.sin(a) * 0.3, 11);
      }
    }

    // Þvörusleikir: pale slippery wool strips left where Sigga slid
    const trails = road ? snapshot.slickTrails : [];
    while (this.slickMeshes.length < trails.length) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 0.9),
        new THREE.MeshBasicMaterial({
          color: 0xdbe9ff,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      m.rotation.x = -Math.PI / 2;
      this.scene.add(m);
      this.slickMeshes.push(m);
    }
    this.slickMeshes.forEach((m, i) => {
      const t = trails[i];
      m.visible = !!t;
      if (!t) return;
      const len = Math.max(0.2, t.x1 - t.x0);
      m.scale.set(len, 1, 1);
      m.position.set(-(t.x0 + t.x1) * 0.5, 0.04, 0.15);
      m.renderOrder = zToRenderOrder(0.15, -5);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.18 + 0.32 * Math.min(1, t.t / 1.5);
    });

    // Sled ride: Sigga rides a little wooden sled
    const sledding = road && p.sledding;
    if (sledding && !this.sledMesh) {
      this.sledMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 0.86),
        new THREE.MeshBasicMaterial({ map: this.assets.propSledRide, transparent: true, depthWrite: false })
      );
      this.scene.add(this.sledMesh);
    }
    if (this.sledMesh) {
      this.sledMesh.visible = sledding;
      if (sledding) {
        this.sledMesh.position.set(sx, p.y + 0.38, 0.01);
        this.sledMesh.renderOrder = zToRenderOrder(0, 9);
        this.sledMesh.rotation.z = Math.sin(time * 9) * 0.015;
      }
    }

    // Rooftop run: the Cat leaps up onto the roofs and runs alongside
    const lift = 0; // the Cat stays on the ground: there are no roofs beneath it to run on
    this.roofLift += (lift - this.roofLift) * Math.min(1, dt * 3.5);
    if (this.roofLift > 0.01) {
      this.catRig.root.position.y += this.roofLift;
      this.catRig.root.position.z -= this.roofLift * 0.03;
    }
  }

  private themeId = -1;

  private themeTextures(): { mountains: THREE.Texture; midground: THREE.Texture } {
    const a = this.assets;
    if (this.themeId === 2) return { mountains: a.birchMountains, midground: a.birchMidground };
    if (this.themeId === 3) return { mountains: a.fellMountains, midground: a.fellMidground };
    return { mountains: a.valleyMountains, midground: a.valleyMidground };
  }

  /** Stop 1 village, stop 2 birch forest, stop 3 open fell; midnight returns to the village. */
  private applyStopTheme(stop: number): void {
    const id = stop === 2 ? 2 : stop === 3 ? 3 : 1;
    if (id === this.themeId) return;
    this.themeId = id;
    const t = this.themeTextures();
    t.mountains.repeat.set(2.4, 1);
    t.midground.repeat.set(3.2, 1);
    (this.mountainMesh.material as THREE.MeshBasicMaterial).map = t.mountains;
    (this.midHillMesh.material as THREE.MeshBasicMaterial).map = t.midground;
    // Palette accent per theme: village dusk-blue, birch moss-teal, fell bright blizzard white
    const tint = id === 2 ? [0xb9e0d4, 0xc4e8d8] : id === 3 ? [0xe6f0fa, 0xf4f8fc] : [0xd0e4f2, 0xdcedf7];
    (this.mountainMesh.material as THREE.MeshBasicMaterial).color.setHex(tint[0]);
    (this.midHillMesh.material as THREE.MeshBasicMaterial).color.setHex(tint[1]);
    (this.mountainMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
    (this.midHillMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
  }

  /** Art, world size and ground offset for the Batch 2 obstacle kinds (null for the original ones). */
  private extraObstacleArt(
    kind: string,
    width: number
  ): { tex: THREE.Texture; w: number; h: number; y: number } | null {
    const a = this.assets;
    switch (kind) {
      case 'frozen_stream':
        return { tex: a.propFrozenStream, w: 4.4, h: 1.18, y: 0.18 };
      case 'snowball':
        return { tex: a.propSnowball, w: 1.3, h: 1.28, y: 0.62 };
      case 'sheep':
        return { tex: a.propSheepFrames[0], w: 1.7, h: 1.26, y: 0.62 };
      case 'log_sled':
        return { tex: a.propLogSled, w: 2.7, h: 0.91, y: 0.42 };
      case 'pine_branch':
        return { tex: a.propPineBranch, w: 3.7, h: 2.04, y: 2.05 };
      case 'plank_bridge': {
        const w = Math.min(10, Math.max(5, width * 0.7));
        return { tex: a.propPlankBridge, w, h: (w * 219) / 640 * 1.4, y: 0.5 };
      }
      default:
        return null;
    }
  }

  private syncRoadEntities(snapshot: SimulationSnapshot, time: number): void {
    const activePhase = snapshot.phase === 'road' || snapshot.phase === 'midnight';
    const isMidnight = snapshot.phase === 'midnight';

    const seenObs = new Set<number>();
    if (activePhase) {
      for (const obs of snapshot.obstacles) {
        const aheadDist = obs.x - snapshot.player.x;
        if (Math.abs(aheadDist) > 38) continue;
        // In Midnight Z-corridor, map aheadDist 1:1 to world Z (Sigga at z=-2.2, 0.42 units/m, visible up to z=+8.0!)
        const MIDNIGHT_SIGGA_Z = -2.2;
        const MIDNIGHT_Z_SCALE = 0.42;
        const midnightZ = MIDNIGHT_SIGGA_Z + aheadDist * MIDNIGHT_Z_SCALE;
        if (isMidnight && (midnightZ < -18 || midnightZ > 8.2)) continue;
        seenObs.add(obs.id);
        let obj = this.obstacleMeshes.get(obs.id);
        // The painted pine-branch sprite was a whole tree with its trunk base floating in mid-air, which
        // does not work from this camera. The low overhead obstacle uses the timber eaves arch instead.
        const visualKind =
          isMidnight && obs.kind === 'roof_ledge' ? 'fence' : obs.kind === 'pine_branch' ? 'eaves' : obs.kind;
        const isSegmentedSide =
          !isMidnight && (visualKind === 'eaves' || visualKind === 'barn_door');

        if (!obj) {
          if (isSegmentedSide) {
            const grp = new THREE.Group();
            const isArch = visualKind === 'eaves';
            const w = isArch ? 3.7 : 4.65;
            const h = isArch ? 2.66 : 3.47;
            const backTex = isArch
              ? this.assets.propEavesSideBack
              : this.assets.propGateSideBack;
            const frontTex = isArch
              ? this.assets.propEavesSideFront
              : this.assets.propGateSideFront;

            const backMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(w, h),
              new THREE.MeshLambertMaterial({
                map: backTex,
                emissive: new THREE.Color(0x263a4d),
                emissiveIntensity: 0.44,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide
              })
            );
            backMesh.position.set(0, 0, -0.02);
            backMesh.renderOrder = zToRenderOrder(-0.02, -8);
            grp.add(backMesh);

            const frontMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(w, h),
              new THREE.MeshLambertMaterial({
                map: frontTex,
                emissive: new THREE.Color(0x263a4d),
                emissiveIntensity: 0.44,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide
              })
            );
            frontMesh.position.set(0, 0, 0.02);
            frontMesh.renderOrder = zToRenderOrder(0.02, 16);
            grp.add(frontMesh);

            if (!isArch) {
              // Separate inner wooden gate panel that closes inside the archway when Hurðaskellir slams it (stone gatehouse stays 100% rigid!)
              const gateLeaf = new THREE.Mesh(
                new THREE.PlaneGeometry(0.95, 1.5),
                new THREE.MeshLambertMaterial({
                  color: 0x4b392b,
                  emissive: new THREE.Color(0x1e1610),
                  emissiveIntensity: 0.4,
                  transparent: true,
                  opacity: 0.92,
                  depthWrite: false
                })
              );
              gateLeaf.position.set(0.06, -0.78, 0.0);
              gateLeaf.renderOrder = zToRenderOrder(0.0, 4);
              gateLeaf.visible = false;
              grp.add(gateLeaf);
              grp.userData.gateLeaf = gateLeaf;
            }

            obj = grp;
          } else if (visualKind === 'plank_bridge' && !isMidnight) {
            // The bridge is built from separate plank sections so it can break up piece by piece
            const extraB = this.extraObstacleArt('plank_bridge', obs.width)!;
            const N = 10;
            const grp = new THREE.Group();
            const slices: Array<{ mesh: THREE.Mesh; t: number; tilt: number; burst: boolean }> = [];
            for (let i = 0; i < N; i++) {
              const geo = new THREE.PlaneGeometry(extraB.w / N, extraB.h);
              const uv = geo.attributes.uv as THREE.BufferAttribute;
              for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / N);
              const m = new THREE.Mesh(
                geo,
                new THREE.MeshLambertMaterial({
                  map: extraB.tex,
                  emissive: new THREE.Color(0x263a4d),
                  emissiveIntensity: 0.44,
                  transparent: true,
                  depthWrite: false,
                  side: THREE.DoubleSide
                })
              );
              m.position.x = -extraB.w / 2 + ((i + 0.5) * extraB.w) / N;
              m.renderOrder = 7;
              grp.add(m);
              slices.push({ mesh: m, t: 0, tilt: (i % 2 ? 1 : -1) * (0.55 + ((i * 37) % 7) * 0.09), burst: false });
            }
            grp.userData.slices = slices;
            obj = grp;
          } else {
            const extra = this.extraObstacleArt(visualKind, obs.width);
            const tex = extra
              ? extra.tex
              : visualKind === 'fence'
                ? this.assets.propFence
                : visualKind === 'eaves'
                  ? this.assets.propEaves
                  : visualKind === 'roof_ledge'
                    ? this.assets.propRoof
                    : visualKind === 'barn_door'
                      ? isMidnight
                        ? this.assets.propDoorOpen
                        : this.assets.propDoor
                      : this.assets.snowDrift;

            // Exact aspect-ratio-preserving world dimensions matched to the zero-bottom-trimmed Icelandic props
            const w = extra
              ? extra.w
              : visualKind === 'barn_door'
                ? 4.25
                : visualKind === 'eaves'
                  ? 4.05
                  : visualKind === 'roof_ledge'
                    ? 4.45
                    : visualKind === 'fence'
                      ? 2.45
                      : 2.85;
            const h = extra
              ? extra.h
              : visualKind === 'barn_door'
                ? 3.48
                : visualKind === 'eaves'
                  ? 2.65
                  : visualKind === 'roof_ledge'
                    ? 2.44
                    : visualKind === 'fence'
                      ? 1.18
                      : 0.92;
            const singleMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(w, h),
              new THREE.MeshLambertMaterial({
                map: tex,
                emissive: new THREE.Color(0x263a4d),
                emissiveIntensity: 0.44,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide
              })
            );
            singleMesh.renderOrder = visualKind === 'eaves' ? 6 : visualKind === 'barn_door' ? 8 : 7;
            obj = singleMesh;
          }
          this.scene.add(obj);
          this.obstacleMeshes.set(obs.id, obj);
        }

        // Seat every prop solidly into the y = 0 snow plane
        const extraArt = this.extraObstacleArt(visualKind, obs.width);
        const yOffset = extraArt
          ? extraArt.y
          : isSegmentedSide
          ? visualKind === 'eaves'
            ? 1.24
            : 1.62
          : visualKind === 'barn_door'
            ? 1.60
            : visualKind === 'eaves'
              ? 1.20
              : visualKind === 'roof_ledge'
                ? 1.08
                : visualKind === 'fence'
                  ? 0.48
                  : 0.38;

        if (isMidnight) {
          // Exact 1:1 world-Z motion centered on the snowy church road (x = 0):
          // 100% opaque across entire playable lane (z <= 6.2), fading cleanly only as it passes under the lens!
          const mScale = 0.94;
          obj.position.set(0.0, yOffset * mScale, midnightZ);
          obj.scale.set(mScale, mScale, 1);
          obj.renderOrder = zToRenderOrder(midnightZ, 0);
          if (obj instanceof THREE.Mesh) {
            const nearFade = Math.max(0, Math.min(1, (8.2 - midnightZ) / 1.8));
            const farFade = Math.max(0, Math.min(1, (midnightZ + 18) / 4.0));
            (obj.material as THREE.MeshBasicMaterial).opacity = nearFade * farFade;
          }
        } else if (isSegmentedSide) {
          // 3/4 side-profile archway & gatehouse sit right on z = 0.0 with back layer (-0.02, -8) behind and front layer (+0.02, +16) in front of Sigga & Cat!
          obj.position.set(-obs.x, yOffset, 0.0);
          obj.scale.set(1, 1, 1);
        } else {
          // Shared z = 0.0 sideways chase track with clean painter's order tie-breaking:
          // roof_ledge (-0.05) < Cat (0, +0) < fence (0, +6) < pickups (0, +8) < Sigga (0, +10) < decoys (0, +11) < snow_drift (0.04, +12)
          const zOffset =
            visualKind === 'snow_drift'
              ? 0.04
              : visualKind === 'roof_ledge'
                ? -0.05
                : 0.0;
          const bias =
            visualKind === 'snow_drift'
              ? 12
              : visualKind === 'fence'
                ? 6
                : 0;
          obj.position.set(-obs.x, yOffset, zOffset);
          obj.scale.set(1, 1, 1);
          obj.renderOrder = zToRenderOrder(zOffset, bias);
          if (obj instanceof THREE.Mesh) {
            (obj.material as THREE.MeshBasicMaterial).opacity = 1.0;
          }
        }

        // Keep all buildings, walls, and archways 100% rigid (zero wiggle or edge-on turning)
        obj.rotation.set(0, 0, 0);
        if (obs.kind === 'snowball') {
          // The snowball rolls toward Sigga
          obj.rotation.z = -(obs.x * 1.6) + time * 0.5;
        } else if (obs.kind === 'sheep') {
          // Walk cycle while grazing; once Sigga spooks it, it bolts off the road with a fast gallop
          const frames = this.assets.propSheepFrames;
          const ud = obj.userData as { fleeT?: number };
          if (obs.startled) ud.fleeT = Math.min(6, (ud.fleeT ?? 0) + this.lastDt);
          const flee = ud.fleeT ?? 0;
          const rate = obs.startled ? 20 : 12;
          const f = Math.floor(time * rate + obs.id * 3) % frames.length;
          const mat = (obj as THREE.Mesh).material as THREE.MeshLambertMaterial;
          if (mat.map !== frames[f]) mat.map = frames[f];
          obj.position.y += Math.abs(Math.sin(time * rate + obs.id)) * (obs.startled ? 0.07 : 0.02);
          if (flee > 0) {
            // Away from the road into the meadow (into the distance), and on ahead of Sigga
            obj.position.x -= flee * 3.2;
            obj.position.z -= Math.min(9, flee * 4.2);
            obj.renderOrder = zToRenderOrder(obj.position.z, 0);
          }
        } else if (obs.kind === 'plank_bridge' && obj.userData.slices) {
          // Planks give way behind Sigga and under the Cat's paws. Every section that has broken stays
          // broken: it keeps falling to a wrecked pose and is never repaired.
          const slices = obj.userData.slices as Array<{ mesh: THREE.Mesh; t: number; tilt: number; burst: boolean }>;
          const sigX = -snapshot.player.x;
          const catX = this.catRig.root.position.x;
          const catOn = snapshot.phase === 'road';
          const wx0 = obj.position.x;
          // Sigga only breaks the planks she lands on after jumping onto the bridge; otherwise the Cat wrecks it.
          const bud = obj.userData as { landX?: number; wasAir?: boolean };
          const grounded = snapshot.player.grounded;
          if (Math.abs(sigX - wx0) < obs.width * 0.5 + 0.5 && bud.wasAir && grounded) bud.landX = sigX;
          bud.wasAir = !grounded;
          for (const sl of slices) {
            const sx = wx0 + sl.mesh.position.x;
            const landed = bud.landX !== undefined && Math.abs(sx - bud.landX) < 2.4;
            const passed = landed || (catOn && catX < sx - 0.5 && catX > sx - 16);
            if (passed && sl.t === 0) sl.t = 0.0001;
            if (sl.t > 0 && sl.t < 1) sl.t = Math.min(1, sl.t + this.lastDt * 1.7);
            if (sl.t > 0 && !sl.burst) {
              sl.burst = true;
              this.spawnSnowBurstWorld(sx, 0.5, 0.15, 6, 1.4);
            }
            const e = sl.t * sl.t;
            sl.mesh.position.y = -2.6 * e;
            sl.mesh.rotation.z = sl.tilt * Math.min(1, sl.t * 1.5);
          }
        }

        // The Cat tears props apart: the sprite is cut into pieces that fly, tumble in 3D and stay where they land.
        if (!isMidnight && SHATTER_KINDS.has(obs.kind)) {
          const sud = obj.userData as { shards?: Shard[]; shat?: boolean };
          if (!sud.shat && snapshot.phase === 'road' && !snapshot.cat.roofMode) {
            const cx = this.catRig.root.position.x;
            const wx = -obs.x;
            if (cx < wx + 3.4 && cx > wx - 14) {
              (sud as { kind?: string }).kind = obs.kind;
              this.shatterObstacle(obj, sud, wx);
            }
          }
          if (sud.shat) {
            obj.rotation.set(0, 0, 0);
            obj.scale.set(1, 1, 1);
            if (sud.shards) this.stepShards(obj, sud.shards, this.lastDt);
          }
        }

        // Persistent damage: a prop that Sigga smashes, or that the Cat tramples as it passes, stays
        // damaged for as long as it is on screen (it never snaps back to new).
        if (!(obj.userData as { shat?: boolean }).shat) {
          const ud = obj.userData as { dmg?: number; dmgT?: number };
          const worldX = -obs.x;
          const trampleable =
            obs.kind === 'fence' || obs.kind === 'snow_drift' || obs.kind === 'log_sled' || obs.kind === 'snowball' || obs.kind === 'frozen_stream';
          const catPassed =
            snapshot.phase === 'road' &&
            trampleable &&
            !snapshot.cat.roofMode &&
            this.catRig.root.position.x < worldX - 0.3 &&
            this.catRig.root.position.x > worldX - 14;
          let want = ud.dmg ?? 0;
          if (obs.triggered && obs.kind !== 'sheep') want = Math.max(want, 1);
          if (catPassed) want = Math.max(want, 2);
          if (want > (ud.dmg ?? 0)) {
            ud.dmg = want;
            ud.dmgT = 0;
            this.spawnSnowBurstWorld(worldX, 0.4, 0.2, want > 1 ? 7 : 10, want > 1 ? 1.3 : 1.8);
          }
          if (ud.dmg) {
            const t = Math.min(1, (ud.dmgT ?? 0) + this.lastDt * 5);
            ud.dmgT = t;
            const e = t * t * (3 - 2 * t);
            const heavy = ud.dmg > 1 ? 1 : 0;
            switch (obs.kind) {
              case 'fence':
                obj.rotation.z = -(0.34 + heavy * 0.34) * e;
                obj.position.y -= (0.16 + heavy * 0.18) * e;
                obj.scale.y = 1 - 0.2 * heavy * e;
                break;
              case 'snow_drift':
                obj.scale.y = 1 - (0.2 + heavy * 0.3) * e;
                obj.scale.x = 1 + 0.12 * heavy * e;
                break;
              case 'log_sled':
                obj.rotation.z = (0.2 + heavy * 0.25) * e;
                obj.position.x += 0.25 * e;
                obj.position.y -= 0.2 * heavy * e;
                obj.scale.y = 1 - 0.2 * heavy * e;
                break;
              case 'snowball':
                obj.rotation.z = 0;
                obj.scale.set(1 + 0.5 * e, 1 - 0.58 * e, 1);
                obj.position.y -= 0.36 * e;
                break;
              case 'frozen_stream':
                obj.position.y -= 0.12 * e;
                obj.scale.y = 1 - 0.1 * e;
                (obj as THREE.Mesh).material && ((obj as THREE.Mesh).material as THREE.MeshLambertMaterial).color.setScalar(1 - 0.35 * e);
                break;
              case 'eaves':
              case 'pine_branch':
                obj.rotation.z = (0.05 + heavy * 0.06) * e;
                obj.position.y -= 0.1 * e;
                break;
              default:
                break;
            }
          }
        }
        if (obs.kind === 'barn_door' && obj.userData.gateLeaf) {
          const gateLeaf = obj.userData.gateLeaf as THREE.Mesh;
          const hurdaSlam = obs.slammed && snapshot.boons.includes('hurdaskellir');
          gateLeaf.visible = hurdaSlam;
          if (hurdaSlam && !obj.userData.slamPuffed) {
            obj.userData.slamPuffed = true;
            this.spawnSnowBurstWorld(-obs.x, 0.4, 0.1, 10, 2.2);
          }
        }
      }
    }
    for (const [id, obj] of this.obstacleMeshes) {
      if (!seenObs.has(id)) {
        this.scene.remove(obj);
        obj.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
            (child.material as THREE.Material).dispose();
          }
        });
        this.obstacleMeshes.delete(id);
      }
    }

    const seenPickups = new Set<number>();
    if (activePhase) {
      for (const p of snapshot.pickups) {
        const aheadDist = p.x - snapshot.player.x;
        if (p.collected || Math.abs(aheadDist) > 36) continue;
        const zPickupMidnight = -2.2 + aheadDist * 0.42;
        if (isMidnight && (zPickupMidnight < -12 || zPickupMidnight > 7.8)) continue;
        seenPickups.add(p.id);
        let mesh = this.pickupMeshes.get(p.id);
        if (!mesh) {
          mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.92, 0.92),
            new THREE.MeshBasicMaterial({
              map: this.assets.woolSkein,
              transparent: true,
              depthWrite: false
            })
          );
          this.scene.add(mesh);
          this.pickupMeshes.set(p.id, mesh);
        }
        if (isMidnight) {
          mesh.position.set(0.0, p.y + Math.sin(time * 4.5 + p.id) * 0.14, zPickupMidnight);
          mesh.renderOrder = zToRenderOrder(zPickupMidnight, 2);
          const nearFade = Math.max(0, Math.min(1, (7.8 - zPickupMidnight) / 1.6));
          (mesh.material as THREE.MeshBasicMaterial).opacity = nearFade;
        } else {
          mesh.position.set(-p.x, p.y + Math.sin(time * 4.5 + p.id) * 0.16, 0.0);
          mesh.renderOrder = zToRenderOrder(0.0, 8);
          (mesh.material as THREE.MeshBasicMaterial).opacity = 1.0;
        }
        mesh.rotation.z = Math.sin(time * 2.5 + p.id) * 0.14;
      }
    }
    for (const [id, mesh] of this.pickupMeshes) {
      if (!seenPickups.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.pickupMeshes.delete(id);
      }
    }

    // Active thrown Decoys fly BEHIND Sigga straight toward the chasing Cat!
    const seenDecoys = new Set<number>();
    for (const d of snapshot.activeDecoys) {
      if (!d.active) continue;
      seenDecoys.add(d.id);
      let mesh = this.decoyMeshes.get(d.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 0.95),
          new THREE.MeshBasicMaterial({
            map: d.kind === 'sausage' ? this.assets.sausageDecoy : this.assets.pompomDecoy,
            transparent: true,
            depthWrite: false
          })
        );
        if (d.kind === 'pompom') {
          const tail = new THREE.Mesh(
            new THREE.PlaneGeometry(1.15, 0.12),
            new THREE.MeshBasicMaterial({
              color: 0xd93646,
              transparent: true,
              opacity: 0.9,
              side: THREE.DoubleSide,
              depthWrite: false
            })
          );
          tail.position.set(-0.62, 0.04, -0.02);
          tail.name = 'yarnTail';
          mesh.add(tail);
        }
        this.scene.add(mesh);
        this.decoyMeshes.set(d.id, mesh);
      }
      if (isMidnight) {
        const age = Math.max(0, 3.5 - d.timer);
        const decoyZ = Math.max(-14.0, -2.2 - age * 5.2);
        mesh.position.set(0.0, d.y + 0.4, decoyZ);
        mesh.renderOrder = zToRenderOrder(decoyZ, 1);
      } else {
        const relBehind = Math.max(0.8, d.x - snapshot.player.x + 1.4);
        mesh.position.set(-snapshot.player.x + relBehind, d.y + 0.35, 0.0);
        mesh.renderOrder = zToRenderOrder(0.0, 11);
      }
      mesh.rotation.z -= 0.16;
      const tail = mesh.getObjectByName('yarnTail');
      if (tail) {
        tail.rotation.z = -mesh.rotation.z + Math.sin(time * 18 + d.id) * 0.28;
      }
    }
    for (const [id, mesh] of this.decoyMeshes) {
      if (!seenDecoys.has(id)) {
        mesh.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
            (child.material as THREE.Material).dispose();
          }
        });
        this.scene.remove(mesh);
        this.decoyMeshes.delete(id);
      }
    }
  }

  private updateSnowParticles(
    centerX: number,
    windIntensity: number,
    isMidnight: boolean,
    dt: number,
    time: number
  ): void {
    const stepBand = (
      pos: Float32Array,
      speeds: Float32Array,
      count: number,
      zMin: number,
      zMax: number,
      points: THREE.Points
    ) => {
      if (isMidnight) {
        const speedZ = 10 + windIntensity * 12;
        for (let i = 0; i < count; i++) {
          const i3 = i * 3;
          const fall = speeds[i * 2];
          const phase = speeds[i * 2 + 1];
          pos[i3] += Math.sin(time * 2.5 + phase) * 1.4 * dt;
          pos[i3 + 1] -= fall * 0.7 * dt;
          pos[i3 + 2] -= speedZ * dt;

          if (pos[i3 + 2] < zMin || pos[i3 + 2] > zMax || pos[i3 + 1] < -0.5) {
            pos[i3] = (Math.random() - 0.5) * 32;
            pos[i3 + 1] = 1.5 + Math.random() * 12;
            pos[i3 + 2] = zMax - Math.random() * Math.max(2, (zMax - zMin) * 0.35);
          }
        }
      } else {
        const windX = -(3.8 + windIntensity * 16.0);
        for (let i = 0; i < count; i++) {
          const i3 = i * 3;
          const fall = speeds[i * 2];
          const phase = speeds[i * 2 + 1];

          pos[i3] += (windX + Math.sin(time * 2.0 + phase) * 1.1) * dt;
          pos[i3 + 1] -= fall * dt;

          if (pos[i3 + 1] < -0.5 || pos[i3 + 2] < zMin || pos[i3 + 2] > zMax) {
            pos[i3 + 1] = 13.5 + Math.random() * 2;
            pos[i3] = centerX + (Math.random() - 0.5) * 44;
            pos[i3 + 2] = zMin + Math.random() * (zMax - zMin);
          }
          if (pos[i3] < centerX - 22) pos[i3] += 44;
          if (pos[i3] > centerX + 22) pos[i3] -= 44;
        }
      }
      (points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    };

    if (isMidnight) {
      this.backSnowPoints.renderOrder = zToRenderOrder(-1.5);
      this.snowPoints.renderOrder = zToRenderOrder(11.5);
      this.bokehSnowPoints.renderOrder = zToRenderOrder(12.2);
      stepBand(this.backSnowPositions, this.backSnowSpeeds, this.backSnowCount, -36, -1.5, this.backSnowPoints);
      stepBand(this.snowPositions, this.snowSpeeds, this.snowCount, 4.4, 13.5, this.snowPoints);
      stepBand(this.bokehSnowPositions, this.bokehSnowSpeeds, this.bokehSnowCount, 5.5, 12.0, this.bokehSnowPoints);
    } else {
      this.backSnowPoints.renderOrder = zToRenderOrder(-1.5);
      this.snowPoints.renderOrder = zToRenderOrder(10.5);
      this.bokehSnowPoints.renderOrder = zToRenderOrder(13.5);
      stepBand(this.backSnowPositions, this.backSnowSpeeds, this.backSnowCount, -16, -1.2, this.backSnowPoints);
      stepBand(this.snowPositions, this.snowSpeeds, this.snowCount, 1.2, 10.5, this.snowPoints);
      stepBand(this.bokehSnowPositions, this.bokehSnowSpeeds, this.bokehSnowCount, 7.5, 12.2, this.bokehSnowPoints);
    }
  }

  private updateSnowBursts(dt: number): void {
    const pos = this.burstPositions;
    for (let i = 0; i < this.burstCapacity; i++) {
      const p = this.burstPool[i];
      if (p.life > 0) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy -= 11.5 * dt;
        if (p.y < 0.05) {
          p.y = 0.05;
          p.vy = 0;
        }
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.life > 0 ? p.y : -999;
        pos[i * 3 + 2] = p.z;
      } else {
        pos[i * 3 + 1] = -999;
      }
    }
    (this.burstPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  private qualityTier: 'high' | 'medium' | 'low' = 'high';

  /** Diagnostics for the ?perf overlay. */
  /** Fold the phase lights (hearth, farm window, church, Cat eye/charge) into the fixed slots. */
  private muxLights(): void {
    if (this.muxSources.length === 0) {
      this.muxSources = [this.hubFireLight, this.farmWindowLight, this.churchLight, ...this.catRig.getLights()];
      for (const l of this.muxSources) l.layers.set(5); // the camera never sees layer 5, so these stop counting as lights
    }
    this.muxCand.length = 0;
    for (const l of this.muxSources) {
      let on = l.intensity > 0.05;
      for (let o: THREE.Object3D | null = l; on && o; o = o.parent) if (!o.visible) on = false;
      if (on) this.muxCand.push({ l, w: l.intensity * (l.distance || 10) });
    }
    this.muxCand.sort((a, b) => b.w - a.w);
    for (let i = 0; i < this.muxSlots.length; i++) {
      const slot = this.muxSlots[i];
      const c = this.muxCand[i];
      if (!c) {
        slot.intensity = 0;
        continue;
      }
      slot.color.copy(c.l.color);
      c.l.getWorldPosition(slot.position);
      slot.intensity = c.l.intensity;
      slot.distance = c.l.distance;
      slot.decay = c.l.decay;
    }
  }

  /** Upload every texture and compile every material before the first frame so nothing hitches mid-run. */
  public prewarm(): void {
    try {
      const seen = new Set<THREE.Texture>();
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) {
          const any = mat as unknown as Record<string, unknown>;
          for (const k in any) {
            const v = any[k] as { isTexture?: boolean } | null;
            if (v && v.isTexture) seen.add(v as THREE.Texture);
          }
          const u = any.uniforms as Record<string, { value?: { isTexture?: boolean } }> | undefined;
          if (u) for (const k in u) {
            const v = u[k]?.value;
            if (v && v.isTexture) seen.add(v as THREE.Texture);
          }
        }
      });
      seen.forEach((t) => { try { this.renderer.initTexture(t); } catch { /* not ready */ } });
      this.renderer.compile(this.scene, this.camera);
    } catch { /* best effort */ }
  }

  private visibleMeshes(): number {
    let n = 0;
    this.scene.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) n++; });
    return n;
  }

  public getStats(): string {
    const i = this.renderer.info;
    const c = this.renderer.domElement;
    return `${this.qualityTier} ${c.width}x${c.height} dpr${this.renderer.getPixelRatio().toFixed(2)} calls ${i.render.calls} tris ${i.render.triangles} vis ${this.visibleMeshes()} tex ${i.memory.textures} geo ${i.memory.geometries}`;
  }

  /**
   * One shared pixel ratio for the canvas AND the post chain, capped by a total-pixel budget.
   * A TV/console browser can report a 1080p page at DPR 2 (4K+); without a budget the finishing
   * shader would run on ~8 million pixels every frame.
   */
  private computePixelRatio(w: number, h: number): number {
    const budget = this.qualityTier === 'high' ? 2.1e6 : this.qualityTier === 'medium' ? 1.8e6 : 0.62e6;
    const cap = this.qualityTier === 'high' ? 2 : this.qualityTier === 'medium' ? 1.5 : 1;
    const byBudget = Math.sqrt(budget / Math.max(1, w * h));
    return Math.max(0.5, Math.min(window.devicePixelRatio || 1, cap, byBudget));
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const dpr = this.computePixelRatio(w, h);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.postProcessor.setSize(w, h, dpr);
  };

  public dispose(): void {
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.handleResize);
    this.postProcessor.dispose();
    this.renderer.dispose();
  }
}
