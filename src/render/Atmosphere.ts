import * as THREE from 'three';
import type { SimulationSnapshot } from '../types';
import type { ValleyLightSource } from './ValleyDresser';
import { zToRenderOrder } from './depthOrder';

/**
 * Painted-atmosphere layer for the 2.5D scene. Everything here is a flat, cheap card or point
 * cloud (no real shadow maps: the sprites are flat): fake ground shadows, light pools and shafts,
 * weather (near flakes, ground drift, fog banks), foreground silhouettes, distant life, ice
 * reflections, wool threads and the lighting that the Cat's amber eye casts on the world.
 */

export interface AtmoInput {
  snapshot: SimulationSnapshot;
  dt: number;
  time: number;
  camX: number;
  camera: THREE.PerspectiveCamera;
  inHub: boolean;
  isMidnight: boolean;
  emitters: ValleyLightSource[];
  siggaX: number;
  siggaY: number;
  siggaZ: number;
  catX: number;
  catZ: number;
  eye: THREE.Vector3;
  moonDirX: number; // +1 when the moon sits on the +x side (shadows then fall toward -x)
  farmDoor: { x: number; z: number } | null;
}

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function rnd(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A tapered, dry-edged brush stroke. */
function stroke(
  c: CanvasRenderingContext2D,
  x0: number, y0: number, x1: number, y1: number,
  w: number, color: string, alpha: number
): void {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  c.fillStyle = color;
  c.globalAlpha = alpha;
  c.beginPath();
  c.moveTo(x0 + nx * w * 0.5, y0 + ny * w * 0.5);
  c.lineTo(x1, y1);
  c.lineTo(x0 - nx * w * 0.5, y0 - ny * w * 0.5);
  c.closePath();
  c.fill();
  c.globalAlpha = 1;
}

function makeSoft(): THREE.CanvasTexture {
  return canvasTex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
}

function makeShaft(): THREE.CanvasTexture {
  return canvasTex(32, 128, (c) => {
    const gx = c.createLinearGradient(0, 0, 32, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)');
    gx.addColorStop(0.5, 'rgba(255,255,255,1)');
    gx.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gx;
    c.fillRect(0, 0, 32, 128);
    c.globalCompositeOperation = 'destination-in';
    const gy = c.createLinearGradient(0, 0, 0, 128);
    gy.addColorStop(0, 'rgba(255,255,255,0.9)');
    gy.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gy;
    c.fillRect(0, 0, 32, 128);
  });
}

function makeDriftStreak(): THREE.CanvasTexture {
  return canvasTex(128, 16, (c) => {
    const r = rnd(11);
    for (let i = 0; i < 26; i++) {
      const y = 2 + r() * 12;
      const x0 = r() * 40, x1 = 60 + r() * 68;
      stroke(c, x0, y, x1, y + (r() - 0.5) * 1.2, 1 + r() * 2.2, '#ffffff', 0.15 + r() * 0.35);
    }
    c.globalCompositeOperation = 'destination-in';
    const g = c.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.3, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 16);
  });
}

function makeRing(): THREE.CanvasTexture {
  return canvasTex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 14, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
}

const INK = '#0a1626';
const INK2 = '#12243a';
const SNOW = '#cfe4f4';

/** Hanging pine bough with needle clusters and a dusting of snow. */
function makeBranch(seed: number): THREE.CanvasTexture {
  return canvasTex(512, 256, (c) => {
    const r = rnd(seed);
    c.clearRect(0, 0, 512, 256);
    // main limb entering from the top-left, drooping
    let x = -10, y = 18;
    for (let i = 0; i < 46; i++) {
      const nx = x + 11 + r() * 4, ny = y + 1.2 + r() * 2.2 + i * 0.05;
      stroke(c, x, y, nx, ny, Math.max(5, 20 - i * 0.3), INK, 0.96);
      // needle clusters hanging off the limb
      for (let k = 0; k < 7; k++) {
        const len = 40 + r() * 90;
        const ang = Math.PI * (0.5 + (r() - 0.5) * 0.6);
        const ex = nx + Math.cos(ang) * len * 0.45, ey = ny + Math.sin(ang) * len;
        stroke(c, nx, ny, ex, ey, 5 + r() * 5, r() < 0.3 ? INK2 : INK, 0.92);
      }
      // snow on top
      stroke(c, x, y - 5, nx, ny - 5, 4 + r() * 3, SNOW, 0.55 + r() * 0.3);
      x = nx; y = ny;
    }
  });
}

function makePine(seed: number): THREE.CanvasTexture {
  return canvasTex(256, 512, (c) => {
    const r = rnd(seed);
    c.clearRect(0, 0, 256, 512);
    stroke(c, 128, 512, 128, 360, 18, INK, 1);
    for (let t = 0; t < 7; t++) {
      const y = 70 + t * 58;
      const half = 28 + t * 15;
      for (let i = 0; i < 26; i++) {
        const side = r() < 0.5 ? -1 : 1;
        const fx = 128 + side * r() * half;
        stroke(c, 128 + (r() - 0.5) * 6, y - 40 + r() * 8, fx, y + 22 + r() * 16, 8 + r() * 8, r() < 0.25 ? INK2 : INK, 0.93);
      }
      stroke(c, 128 - half * 0.7, y + 4, 128 + half * 0.7, y + 4, 6, SNOW, 0.5);
    }
  });
}

function makeFence(seed: number): THREE.CanvasTexture {
  return canvasTex(512, 160, (c) => {
    const r = rnd(seed);
    c.clearRect(0, 0, 512, 160);
    c.fillStyle = INK;
    // two sagging rails
    stroke(c, 0, 70, 512, 66 + r() * 8, 10, INK, 0.96);
    stroke(c, 0, 118, 512, 114 + r() * 8, 10, INK, 0.96);
    for (let i = 0; i < 5; i++) {
      const px = 30 + i * 108 + r() * 16;
      const top = 18 + r() * 16;
      const w = 20 + r() * 6;
      // flat-topped post with slight lean and a snow cap
      c.save();
      c.translate(px, 160);
      c.rotate((r() - 0.5) * 0.06);
      c.fillStyle = INK;
      c.fillRect(-w / 2, -(160 - top), w, 160 - top);
      c.restore();
      c.fillStyle = SNOW;
      c.globalAlpha = 0.9;
      c.beginPath();
      c.ellipse(px, top + 1, w * 0.72, 7, 0, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
    }
    stroke(c, 0, 62, 512, 60, 4, SNOW, 0.4);
  });
}

interface Fg {
  mesh: THREE.Mesh;
  kind: 'branch' | 'pine' | 'fence';
}

interface Drift { mesh: THREE.Mesh; u: number; speed: number; y: number; z: number }
interface Fog { mesh: THREE.Mesh; u: number; speed: number }
interface Thread { alive: boolean; t: number; dur: number; p0: THREE.Vector3; p1: THREE.Vector3; seed: number }

export class Atmosphere {
  public readonly root = new THREE.Group();

  // Outputs read by SceneManager each frame
  public rimColor = new THREE.Color(0xffca58);
  public rimIntensity = 0.24;
  public rimSide = 1;
  public tint = new THREE.Color(1, 1, 1);
  public dim = 0;
  public auroraBoost = 0;
  public eyeStrength = 0;
  public weather = 0;

  private tier: 'high' | 'medium' | 'low' = 'high';
  public motionScale = 1;

  private readonly soft = makeSoft();
  private readonly shaftTex = makeShaft();
  private readonly ringTex = makeRing();

  // shadows
  private readonly siggaShadow: THREE.Mesh;
  private readonly catShadow: THREE.Mesh;
  private readonly propShadows: THREE.Mesh[] = [];
  // light
  private readonly pools: THREE.Mesh[] = [];
  private readonly shafts: THREE.Mesh[] = [];
  private readonly eyePool: THREE.Mesh;
  private readonly doorPool: THREE.Mesh;
  private readonly doorShaft: THREE.Mesh;
  // weather
  private readonly nearFlakes: THREE.Points;
  private readonly nearPos: Float32Array;
  private readonly nearVel: Float32Array;
  private readonly drifts: Drift[] = [];
  private readonly fogs: Fog[] = [];
  private gust = 0;
  // foreground
  private readonly fg: Fg[] = [];
  private fgMinX = 0;
  private fgInit = false;
  // distant life
  private readonly farWindows: THREE.Mesh[] = [];
  private readonly farWinPhase: number[] = [];
  private readonly smoke: THREE.Mesh[] = [];
  // ice
  private readonly ice: THREE.Mesh[] = [];
  private readonly iceGlint: THREE.Mesh[] = [];
  private iceMinX = 0;
  // threads and flares
  private readonly threads: Thread[] = [];
  private readonly threadPoints: THREE.Points;
  private readonly threadPos: Float32Array;
  private readonly flares: { mesh: THREE.Mesh; t: number }[] = [];

  private readonly tmp = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();

  constructor(scene: THREE.Scene) {
    scene.add(this.root);

    const flatGeo = new THREE.PlaneGeometry(1, 1);
    flatGeo.rotateX(-Math.PI / 2);
    const quadGeo = new THREE.PlaneGeometry(1, 1);
    const shaftGeo = new THREE.PlaneGeometry(1, 1);
    shaftGeo.translate(0, -0.5, 0);

    const shadowMat = () =>
      new THREE.MeshBasicMaterial({
        map: this.soft, color: 0x060e1c, transparent: true, opacity: 0, depthWrite: false, fog: false
      });
    this.siggaShadow = new THREE.Mesh(flatGeo, shadowMat());
    this.catShadow = new THREE.Mesh(flatGeo, shadowMat());
    this.root.add(this.siggaShadow, this.catShadow);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(flatGeo, shadowMat());
      this.propShadows.push(m);
      this.root.add(m);
    }

    const addMat = (color: number, map: THREE.Texture) =>
      new THREE.MeshBasicMaterial({
        map, color, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending
      });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(flatGeo, addMat(0xffb455, this.soft));
      m.renderOrder = zToRenderOrder(0.3, -6);
      this.pools.push(m);
      this.root.add(m);
    }
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(shaftGeo, addMat(0xffc875, this.shaftTex));
      m.renderOrder = zToRenderOrder(1.4, 2);
      this.shafts.push(m);
      this.root.add(m);
    }
    this.eyePool = new THREE.Mesh(flatGeo, addMat(0xffa21f, this.soft));
    this.eyePool.renderOrder = zToRenderOrder(0.2, -6);
    this.doorPool = new THREE.Mesh(flatGeo, addMat(0xe8b070, this.soft));
    this.doorPool.renderOrder = zToRenderOrder(0.6, -6);
    this.doorShaft = new THREE.Mesh(shaftGeo, addMat(0xffd08a, this.shaftTex));
    this.doorShaft.renderOrder = zToRenderOrder(1.0, 2);
    this.root.add(this.eyePool, this.doorPool, this.doorShaft);

    // weather: big blurry near flakes
    const NEAR = 54;
    this.nearPos = new Float32Array(NEAR * 3);
    this.nearVel = new Float32Array(NEAR * 2);
    for (let i = 0; i < NEAR; i++) {
      this.nearPos[i * 3] = (Math.random() - 0.5) * 22;
      this.nearPos[i * 3 + 1] = Math.random() * 9;
      this.nearPos[i * 3 + 2] = 4.2 + Math.random() * 3.2;
      this.nearVel[i * 2] = 0.6 + Math.random() * 1.2;
      this.nearVel[i * 2 + 1] = Math.random() * Math.PI * 2;
    }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.BufferAttribute(this.nearPos, 3));
    this.nearFlakes = new THREE.Points(
      ng,
      new THREE.PointsMaterial({
        map: this.soft, color: 0xe8f4ff, size: 0.62, sizeAttenuation: true,
        transparent: true, opacity: 0.0, depthWrite: false, fog: false
      })
    );
    this.nearFlakes.frustumCulled = false;
    this.nearFlakes.renderOrder = zToRenderOrder(9.5);
    this.root.add(this.nearFlakes);

    const driftTex = makeDriftStreak();
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(
        quadGeo,
        new THREE.MeshBasicMaterial({
          map: driftTex, color: 0xdff0ff, transparent: true, opacity: 0, depthWrite: false, fog: false
        })
      );
      m.scale.set(3.2 + Math.random() * 3, 0.26 + Math.random() * 0.22, 1);
      const z = 0.4 + Math.random() * 3.2;
      this.drifts.push({ mesh: m, u: (Math.random() - 0.5) * 30, speed: 0.8 + Math.random() * 0.9, y: 0.12 + Math.random() * 0.75, z });
      m.renderOrder = zToRenderOrder(z, -2);
      this.root.add(m);
    }
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(
        quadGeo,
        new THREE.MeshBasicMaterial({
          map: this.soft, color: 0xaecbe0, transparent: true, opacity: 0, depthWrite: false, fog: false
        })
      );
      m.scale.set(13 + Math.random() * 6, 3.2 + Math.random() * 1.6, 1);
      this.fogs.push({ mesh: m, u: (i - 2) * 11, speed: 0.25 + Math.random() * 0.3 });
      m.position.z = -2.5 + (i % 3) * 2.8;
      m.renderOrder = zToRenderOrder(m.position.z, 3);
      this.root.add(m);
    }

    // foreground silhouettes
    const kinds: Fg['kind'][] = ['branch', 'pine', 'fence', 'branch', 'fence', 'pine', 'branch', 'fence'];
    const texes = {
      branch: [makeBranch(5), makeBranch(19)],
      pine: [makePine(7)],
      fence: [makeFence(3), makeFence(23)]
    };
    kinds.forEach((kind, i) => {
      const list = texes[kind];
      const tex = list[i % list.length];
      const mesh = new THREE.Mesh(
        quadGeo,
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 })
      );
      mesh.renderOrder = zToRenderOrder(6, 20);
      this.fg.push({ mesh, kind });
      this.root.add(mesh);
    });

    // distant life: far windows + chimney smoke
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(
        quadGeo,
        addMat(i % 3 === 0 ? 0xffe0a0 : 0xffb35a, this.soft)
      );
      m.scale.set(0.9, 0.9, 1);
      m.position.z = -27;
      m.renderOrder = zToRenderOrder(-27, 6);
      this.farWindows.push(m);
      this.farWinPhase.push(Math.random() * 6.28);
      this.root.add(m);
    }
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        quadGeo,
        new THREE.MeshBasicMaterial({ map: this.soft, color: 0xb8c8d8, transparent: true, opacity: 0, depthWrite: false, fog: false })
      );
      m.position.z = -26;
      m.renderOrder = zToRenderOrder(-26, 5);
      this.smoke.push(m);
      this.root.add(m);
    }

    // ice patches on the road (+ a mirrored glint that picks up lantern and eye light)
    for (let i = 0; i < 5; i++) {
      const patch = new THREE.Mesh(
        flatGeo,
        new THREE.MeshBasicMaterial({ map: this.soft, color: 0xbfe2f6, transparent: true, opacity: 0.0, depthWrite: false, fog: false })
      );
      patch.scale.set(4.2 + (i % 3) * 0.8, 1, 1.5 + (i % 2) * 0.4);
      patch.renderOrder = zToRenderOrder(0.5, -9);
      const glint = new THREE.Mesh(shaftGeo, addMat(0xffc070, this.shaftTex));
      glint.renderOrder = zToRenderOrder(0.9, -5);
      this.ice.push(patch);
      this.iceGlint.push(glint);
      this.root.add(patch, glint);
    }

    // wool threads
    for (let i = 0; i < 48; i++) {
      this.threads.push({ alive: false, t: 0, dur: 1, p0: new THREE.Vector3(), p1: new THREE.Vector3(), seed: Math.random() * 6.28 });
    }
    this.threadPos = new Float32Array(48 * 3);
    for (let i = 0; i < 48; i++) this.threadPos[i * 3 + 1] = -99;
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.threadPos, 3));
    this.threadPoints = new THREE.Points(
      tg,
      new THREE.PointsMaterial({
        map: this.soft, color: 0xffd36a, size: 0.34, sizeAttenuation: true,
        transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
      })
    );
    this.threadPoints.frustumCulled = false;
    this.threadPoints.renderOrder = zToRenderOrder(11);
    this.root.add(this.threadPoints);

    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(quadGeo, addMat(0xffe08a, this.ringTex));
      m.renderOrder = zToRenderOrder(1.5, 12);
      this.flares.push({ mesh: m, t: 1 });
      this.root.add(m);
    }
  }

  public setQuality(tier: 'high' | 'medium' | 'low'): void {
    this.tier = tier;
  }

  /** Aurora brightens on a clean dodge. */
  public kickAurora(v = 0.5): void {
    this.auroraBoost = Math.max(this.auroraBoost, v);
  }

  /** Golden ring at Sigga on a clean stitch. */
  public stitchFlare(x: number, y: number, z: number): void {
    const f = this.flares.find((q) => q.t >= 1) ?? this.flares[0];
    f.t = 0;
    f.mesh.position.set(x, y + 0.9, z + 0.4);
  }

  /** Threads of wool curl up to the wool counter in the top-left of the screen. */
  public spawnThreads(x: number, y: number, z: number, n = 6): void {
    let made = 0;
    for (const t of this.threads) {
      if (t.alive) continue;
      t.alive = true;
      t.t = -made * 0.05;
      t.dur = 0.85 + Math.random() * 0.35;
      t.p0.set(x + (Math.random() - 0.5) * 0.5, y + 0.3, z + 0.3);
      t.seed = Math.random() * 6.28;
      if (++made >= n) break;
    }
  }

  public update(inp: AtmoInput): void {
    const { snapshot: snap, dt, time, camX, camera, inHub, isMidnight } = inp;
    const visible = !inHub;
    this.root.visible = true;
    const q = this.tier;
    const stop = isMidnight ? 4 : Math.max(1, snap.stopIndex);
    const wTarget = inHub ? 0 : [0, 0.3, 0.55, 0.8, 1.0][Math.min(4, stop)];
    this.weather += (wTarget - this.weather) * Math.min(1, dt * 0.8);
    const w = Math.min(1.2, this.weather + snap.whiteoutIntensity * 0.4);
    this.gust = Math.max(snap.windIntensity, snap.cat.inhale * 0.85, this.gust * Math.pow(0.2, dt));

    const cat = snap.cat;
    const danger = isMidnight || snap.phase === 'road'
      ? Math.max(0, Math.min(1, (0.55 - cat.leash) / 0.5))
      : snap.phase === 'farm' && snap.farm
        ? Math.max(0, (snap.farm.pawPrints - 4) / 6) * 0.7
        : 0;

    // ---- Cat-driven lighting outputs --------------------------------------------------------
    const roar = cat.jawOpen > 0.55 ? 1 : 0;
    this.dim += ((danger * 0.85 + cat.eyeFlare * 0.2) - this.dim) * Math.min(1, dt * 2.4);
    this.eyeStrength += (((visible && (snap.phase === 'road' || isMidnight || snap.phase === 'farm')) ? Math.min(1, 0.45 + cat.eyeFlare * 0.7 + danger * 0.4) : 0) - this.eyeStrength) * Math.min(1, dt * 5);
    // aurora: brighten on dodge (kick), flicker when the Cat roars
    this.auroraBoost = Math.max(0, this.auroraBoost - dt * 0.6);
    const auroraFlicker = roar ? (Math.sin(time * 41) * 0.5 + 0.5) * 0.35 : 0;
    this.auroraBoost = Math.max(this.auroraBoost, auroraFlicker);

    // ---- Fake painted shadows ---------------------------------------------------------------
    // Shadow direction: away from the moon, bent away from the nearest lantern or window.
    let sx = -inp.moonDirX * 0.8;
    let nearest: ValleyLightSource | null = null;
    let nearestD = 99;
    for (const em of inp.emitters) {
      const d = Math.abs(em.x - inp.siggaX);
      if (d < nearestD) { nearestD = d; nearest = em; }
    }
    let lampPull = 0;
    if (nearest && nearestD < 9) {
      lampPull = 1 - nearestD / 9;
      const away = Math.sign(inp.siggaX - nearest.x) || 1;
      sx = sx * (1 - lampPull) + away * 1.3 * lampPull;
    }
    const lenS = 1.0 + Math.abs(sx) * 0.8 + lampPull * 0.7;
    this.siggaShadow.visible = visible && snap.phase !== 'caught' && snap.phase !== 'yule_lad';
    const airborne = Math.max(0, inp.siggaY);
    this.siggaShadow.position.set(inp.siggaX + sx * 0.55, 0.05, isMidnight ? inp.siggaZ : 0.05);
    this.siggaShadow.scale.set(lenS * 1.6 * (1 - Math.min(0.5, airborne * 0.12)), 1, 0.62);
    (this.siggaShadow.material as THREE.MeshBasicMaterial).opacity =
      (0.34 + lampPull * 0.14) * (1 - Math.min(0.6, airborne * 0.15));
    this.siggaShadow.renderOrder = zToRenderOrder(isMidnight ? inp.siggaZ : 0, -8);

    // The Cat's shadow is enormous and creeps over Sigga as the leash tightens
    const reach = Math.max(0, 1 - cat.leash);
    this.catShadow.visible = visible && (snap.phase === 'road' || isMidnight || snap.phase === 'farm');
    const cx = THREE.MathUtils.lerp(inp.catX, inp.siggaX, Math.min(0.85, reach * 0.9));
    this.catShadow.position.set(cx, 0.045, inp.catZ + 0.3);
    this.catShadow.scale.set(8 + reach * 9, 1, 3.2 + reach * 1.4);
    (this.catShadow.material as THREE.MeshBasicMaterial).opacity = 0.18 + reach * 0.34;
    this.catShadow.renderOrder = zToRenderOrder(inp.catZ, -9);

    // Props: obstacles and farm door get a soft shadow along the same direction
    let pi = 0;
    if (visible && (snap.phase === 'road') && q !== 'low') {
      for (const ob of snap.obstacles) {
        if (pi >= this.propShadows.length) break;
        const wx = -ob.x;
        if (Math.abs(wx - camX) > 14) continue;
        const m = this.propShadows[pi++];
        m.visible = true;
        const wide = Math.max(1.2, ob.width);
        m.position.set(wx + sx * 0.5, 0.045, 0.0);
        m.scale.set(wide * 1.5 + Math.abs(sx) * 0.9, 1, 0.9);
        (m.material as THREE.MeshBasicMaterial).opacity = 0.3;
        m.renderOrder = zToRenderOrder(0, -8);
      }
    }
    for (; pi < this.propShadows.length; pi++) this.propShadows[pi].visible = false;

    // ---- Light on the snow: warm pools and shafts from lanterns / windows ----------------------
    let used = 0;
    let shaftUsed = 0;
    if (visible && (snap.phase === 'road' || isMidnight)) {
      for (const em of inp.emitters) {
        if (used >= this.pools.length) break;
        const m = this.pools[used++];
        const flick = 0.85 + Math.sin(time * 6.1 + em.phase) * 0.1 + Math.sin(time * 11 + em.phase * 2) * 0.05;
        m.visible = true;
        m.position.set(em.x, 0.06, em.z + 0.5);
        m.scale.set(4.6 + em.intensity * 0.6, 1, 2.2);
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.setHex(em.color);
        mat.opacity = Math.min(0.5, 0.2 + em.intensity * 0.06) * flick * (1 - this.dim * 0.4);
        if (false && q !== 'low' && em.y > 1.2 && shaftUsed < this.shafts.length) { // road light shafts read as thin vertical lines; disabled
          const s = this.shafts[shaftUsed++];
          s.visible = true;
          s.position.set(em.x, em.y, em.z + 0.8);
          s.scale.set(1.6 + em.y * 0.18, em.y + 0.2, 1);
          s.rotation.z = (em.x > camX ? 0.12 : -0.12);
          const sm = s.material as THREE.MeshBasicMaterial;
          sm.color.setHex(em.color);
          sm.opacity = 0.22 * flick * (1 - this.dim * 0.5);
        }
      }
    }
    for (; used < this.pools.length; used++) this.pools[used].visible = false;
    for (; shaftUsed < this.shafts.length; shaftUsed++) this.shafts[shaftUsed].visible = false;

    // Farm door: warm spill and a visible god-ray
    const door = inp.farmDoor;
    const farmOn = visible && snap.phase === 'farm' && door !== null;
    this.doorPool.visible = farmOn;
    this.doorShaft.visible = farmOn && q !== 'low';
    if (farmOn && door) {
      const flick = 0.9 + Math.sin(time * 5.3) * 0.07 + Math.sin(time * 12) * 0.03;
      this.doorPool.position.set(door.x - 0.4, 0.07, door.z + 1.4);
      this.doorPool.scale.set(5.4, 1, 3.4);
      (this.doorPool.material as THREE.MeshBasicMaterial).opacity = 0.26 * flick;
      this.doorShaft.position.set(door.x - 0.2, 2.6, door.z + 0.6);
      this.doorShaft.scale.set(3.2, 2.9, 1);
      this.doorShaft.rotation.z = 0.18;
      (this.doorShaft.material as THREE.MeshBasicMaterial).opacity = 0.26 * flick;
    }

    // The amber eye lights the snow beneath it
    const eyeOn = this.eyeStrength > 0.05 && visible;
    this.eyePool.visible = eyeOn;
    if (eyeOn) {
      this.eyePool.position.set(inp.eye.x, 0.07, inp.eye.z + 0.4);
      const s = 4.5 + cat.eyeFlare * 3 + reach * 3;
      this.eyePool.scale.set(s, 1, s * 0.5);
      (this.eyePool.material as THREE.MeshBasicMaterial).opacity = this.eyeStrength * (0.16 + reach * 0.3);
    }

    // ---- Light on Sigga: rim, warm/cool tint ---------------------------------------------------
    // Nearby warm light rims her; as the Cat closes in, amber from behind takes over.
    this.tint.setRGB(0.97, 1.0, 1.04); // cool moon base
    let rimStrength = 0.24;
    let rimSide = 1;
    this.rimColor.setHex(0xffca58);
    if (nearest && lampPull > 0) {
      this.tmpC.setHex(nearest.color);
      this.rimColor.copy(this.tmpC);
      rimStrength = 0.24 + lampPull * 0.9;
      rimSide = Math.sign(nearest.x - inp.siggaX) || 1;
      this.tint.lerp(this.tmpC.multiplyScalar(1.0), lampPull * 0.22);
    }
    if (snap.phase === 'farm') {
      this.tint.lerp(this.tmpC.setHex(0xffc27a), 0.2);
      rimStrength = Math.max(rimStrength, 0.7);
      rimSide = -1;
    }
    if (reach > 0.15 && this.eyeStrength > 0.1) {
      this.rimColor.lerp(this.tmpC.setHex(0xffa626), Math.min(1, reach * 1.4));
      rimStrength = Math.max(rimStrength, 0.3 + reach * 1.1);
      rimSide = 1; // the Cat looms behind Sigga on the +x side
    }
    this.rimIntensity += (rimStrength - this.rimIntensity) * Math.min(1, dt * 6);
    this.rimSide = rimSide;
    this.tint.multiplyScalar(1 - this.dim * 0.08);

    // ---- Weather ----------------------------------------------------------------------------
    const nearMat = this.nearFlakes.material as THREE.PointsMaterial;
    this.nearFlakes.visible = visible && q !== 'low';
    nearMat.opacity = (0.16 + w * 0.34);
    const wind = 0.5 + this.gust * 3.2 + (isMidnight ? 1.5 : 0);
    const nearCount = q === 'high' ? 54 : 30;
    this.nearFlakes.geometry.setDrawRange(0, nearCount);
    for (let i = 0; i < nearCount; i++) {
      const sp = this.nearVel[i * 2];
      this.nearPos[i * 3 + 1] -= dt * (0.9 + sp * 1.2 + w * 0.8);
      this.nearPos[i * 3] += dt * (wind * (0.5 + sp * 0.4)) + Math.sin(time * 0.9 + this.nearVel[i * 2 + 1]) * dt * 0.4;
      // wrap around the camera
      let rx = this.nearPos[i * 3] - camX;
      if (rx > 11) rx -= 22;
      if (rx < -11) rx += 22;
      this.nearPos[i * 3] = camX + rx;
      if (this.nearPos[i * 3 + 1] < 0.4) this.nearPos[i * 3 + 1] = 8.5 + Math.random() * 1.5;
    }
    (this.nearFlakes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    const driftN = q === 'high' ? 16 : q === 'medium' ? 9 : 0;
    this.drifts.forEach((d, i) => {
      const on = visible && i < driftN;
      d.mesh.visible = on;
      if (!on) return;
      d.u += dt * (d.speed * (3.5 + this.gust * 12 + w * 3.5));
      if (d.u > 15) d.u -= 30;
      d.mesh.position.set(camX + d.u, d.y, d.z);
      (d.mesh.material as THREE.MeshBasicMaterial).opacity = (0.06 + w * 0.2 + this.gust * 0.12) * (1 - this.dim * 0.3);
    });
    const fogN = q === 'low' ? 0 : q === 'medium' ? 3 : 5;
    this.fogs.forEach((f, i) => {
      const on = visible && i < fogN;
      f.mesh.visible = on;
      if (!on) return;
      f.u += dt * f.speed * (0.6 + this.gust * 2.5);
      if (f.u > 22) f.u -= 44;
      f.mesh.position.set(camX + f.u, 1.15 + (i % 2) * 0.4, f.mesh.position.z);
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = (0.05 + w * 0.12 + this.gust * 0.05);
    });

    // ---- Foreground silhouettes -------------------------------------------------------------
    const fgOn = false; // foreground silhouettes removed
    if (!this.fgInit) {
      this.fgMinX = camX - 6;
      this.fg.forEach((f, i) => { f.mesh.position.x = camX + 4 - i * 9; this.fgJitter(f); });
      this.fgMinX = camX + 4 - (this.fg.length - 1) * 9;
      this.fgInit = true;
    }
    // Sigga runs toward -x, so the camera drifts left: recycle what falls behind to the front
    for (const f of this.fg) {
      f.mesh.visible = fgOn;
      if (f.mesh.position.x > camX + 16) {
        this.fgMinX -= 8 + Math.random() * 7;
        f.mesh.position.x = this.fgMinX;
        this.fgJitter(f);
      } else if (f.mesh.position.x < camX - 70) {
        // camera jumped back (new run): re-seed ahead of it
        f.mesh.position.x = camX + (Math.random() - 0.2) * 24;
        this.fgMinX = Math.min(this.fgMinX, f.mesh.position.x);
        this.fgJitter(f);
      }
      const m = f.mesh.material as THREE.MeshBasicMaterial;
      m.opacity = fgOn ? 0.94 : 0;
      m.color.setRGB(1 - this.dim * 0.15, 1 - this.dim * 0.12, 1);
      f.mesh.renderOrder = zToRenderOrder(f.mesh.position.z, 20);
    }
    if (this.fg.length && Math.abs(this.fg[0].mesh.position.x - camX) > 140) this.fgInit = false;

    // ---- Distant life ----------------------------------------------------------------------
    const farOn = visible && !isMidnight && q !== 'low';
    this.farWindows.forEach((m, i) => {
      m.visible = farOn;
      if (!farOn) return;
      // parallax: far layers slide at 0.78 of camera speed
      const span = 150;
      const base = (i / this.farWindows.length) * span - span / 2;
      let rx = (base - camX * 0.78) % span;
      if (rx > span / 2) rx -= span;
      if (rx < -span / 2) rx += span;
      m.position.x = camX + rx * 0.5 + (i % 3) * 1.1;
      m.position.y = 2.6 + (i % 4) * 0.9;
      const f = 0.6 + Math.sin(time * 2.3 + this.farWinPhase[i]) * 0.2 + (Math.sin(time * 9 + this.farWinPhase[i] * 3) > 0.92 ? -0.3 : 0.1);
      (m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, f) * 0.55;
    });
    this.smoke.forEach((m, i) => {
      m.visible = farOn;
      if (!farOn) return;
      const ph = (time * 0.12 + i * 0.27) % 1;
      const baseX = camX * 0.22 + (i - 1.5) * 16;
      m.position.set(camX + (baseX - camX * 0.22) * 0.9 + ph * 1.6 + this.gust * ph * 2, 3.4 + ph * 5.2, -26);
      m.scale.setScalar(1.4 + ph * 3.2);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.2 * Math.min(1, ph * 6);
    });

    // ---- Ice reflections on the road --------------------------------------------------------
    const iceOn = visible && !isMidnight && snap.phase === 'road' && q !== 'low';
    if (this.ice[0].userData.init !== true) {
      this.iceMinX = camX;
      this.ice.forEach((p, i) => { p.position.set(camX - 12 - i * 19, 0.04, 0.9 + (i % 2) * 0.4); });
      this.iceMinX = camX - 12 - 4 * 19;
      this.ice[0].userData.init = true;
    }
    this.ice.forEach((p, i) => {
      if (p.position.x > camX + 16) {
        this.iceMinX -= 17 + Math.random() * 8;
        p.position.x = this.iceMinX;
      } else if (p.position.x < camX - 140) {
        p.position.x = camX - 10 - Math.random() * 40;
        this.iceMinX = Math.min(this.iceMinX, p.position.x);
      }
      p.visible = iceOn;
      const g = this.iceGlint[i];
      g.visible = iceOn;
      if (!iceOn) return;
      (p.material as THREE.MeshBasicMaterial).opacity = 0.2;
      // reflect the nearest lantern or the Cat's eye as a vertical glint below the patch
      let best = 0;
      let col = 0xffc070;
      for (const em of inp.emitters) {
        const s = Math.max(0, 1 - Math.abs(em.x - p.position.x) / 9) * Math.min(1, em.intensity / 4);
        if (s > best) { best = s; col = em.color; }
      }
      const eyeS = Math.max(0, 1 - Math.abs(inp.eye.x - p.position.x) / 7) * this.eyeStrength;
      let strength = best * 0.55;
      if (eyeS > best) { col = 0xffa626; strength = eyeS * 0.8; }
      g.position.set(p.position.x, 0.2, p.position.z + 0.1);
      g.scale.set(1.6 + strength * 1.4, 0.9 + strength * 0.7, 1);
      g.rotation.x = 0;
      const gm = g.material as THREE.MeshBasicMaterial;
      gm.color.setHex(col);
      gm.opacity = strength * (0.55 + Math.sin(time * 7 + i) * 0.1);
    });

    // ---- Wool threads and stitch flares -----------------------------------------------------
    // target: top-left of the view (the wool counter), in world space from the camera
    this.tmp.set(-2.35, 1.12, -3.6).applyMatrix4(camera.matrixWorld);
    for (let i = 0; i < this.threads.length; i++) {
      const t = this.threads[i];
      if (!t.alive) { this.threadPos[i * 3 + 1] = -99; continue; }
      t.t += dt / t.dur;
      if (t.t < 0) { this.threadPos[i * 3 + 1] = -99; continue; }
      if (t.t >= 1) { t.alive = false; this.threadPos[i * 3 + 1] = -99; continue; }
      const u = t.t * t.t * (3 - 2 * t.t);
      const curl = Math.sin(u * Math.PI) * 1.1;
      this.threadPos[i * 3] = THREE.MathUtils.lerp(t.p0.x, this.tmp.x, u) + Math.cos(t.seed + u * 9) * 0.25 * (1 - u);
      this.threadPos[i * 3 + 1] = THREE.MathUtils.lerp(t.p0.y, this.tmp.y, u) + curl + Math.sin(t.seed + u * 9) * 0.25 * (1 - u);
      this.threadPos[i * 3 + 2] = THREE.MathUtils.lerp(t.p0.z, this.tmp.z, u);
    }
    (this.threadPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    for (const f of this.flares) {
      if (f.t >= 1) { f.mesh.visible = false; continue; }
      f.t += dt * 2.4;
      f.mesh.visible = true;
      const s = 0.8 + f.t * 3.4;
      f.mesh.scale.set(s, s, 1);
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - f.t) * 0.85;
    }
  }

  private fgJitter(f: Fg): void {
    const m = f.mesh;
    if (f.kind === 'branch') {
      m.scale.set(6.5 + Math.random() * 2.5, 5.2 + Math.random() * 1.2, 1);
      m.position.y = 4.6 + Math.random() * 0.5;
      m.position.z = 5.2 + Math.random() * 0.8;
    } else if (f.kind === 'pine') {
      m.scale.set(4.2, 8.4, 1);
      m.position.y = 3.0 + Math.random() * 0.4;
      m.position.z = 4.8 + Math.random() * 0.6;
    } else {
      m.scale.set(8.5, 1.9, 1);
      m.position.y = 2.0;
      m.position.z = 5.0 + Math.random() * 0.8;
    }
  }
}
