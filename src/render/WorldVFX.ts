import * as THREE from 'three';
import type { SimulationSnapshot } from '../types';
import type { PaintedAssets } from '../art/assetLoader';
import { zToRenderOrder } from './depthOrder';

interface TrackDecal {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

interface RavenBird {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  flapSpeed: number;
  phase: number;
  life: number;
}

interface WoolWisp {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  angle: number;
  life: number;
  maxLife: number;
}

interface StitchSpark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

/**
 * Hand-painted living world VFX manager:
 * - Dynamic fading snow boot-prints (Sigga) & paw craters (Yule Cat)
 * - Startled winter ravens bursting from trees/roofs as the Cat approaches
 * - Physical animated knitting yarn strands & glowing stitched garment silhouette at Farms
 * - Magnetic golden wool wisps spiraling into Sigga's satchel
 * - Midnight church golden bell-sound light ripples
 */
export class WorldVFX {
  public readonly root = new THREE.Group();

  private readonly tracks: TrackDecal[] = [];
  private trackCursor = 0;

  private readonly ravens: RavenBird[] = [];
  private ravenCooldown = 3.2;

  private readonly wisps: WoolWisp[] = [];
  private wispCursor = 0;

  // Physical Farm knitting yarn + woven garment aura + clean stitch sparks
  private readonly knitGroup = new THREE.Group();
  private readonly yarnLineRed: THREE.Line;
  private readonly yarnLineGold: THREE.Line;
  private readonly yarnRedPos: Float32Array;
  private readonly yarnGoldPos: Float32Array;
  private readonly knitGarmentGlow: THREE.Mesh;
  private readonly stitchSparks: StitchSpark[] = [];
  private sparkCursor = 0;

  // Midnight church golden bell-sound ripples
  private readonly bellRings: THREE.Mesh[] = [];
  private bellTimer = 0;

  constructor(assets: PaintedAssets) {
    // 1. Snow footprints & paw craters pool (48 decals lying flat on y=0.028)
    const trackGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: assets.contactShadow,
        color: 0x1e3346,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(trackGeo, mat);
      mesh.rotation.x = -Math.PI * 0.5;
      mesh.position.set(0, -10, 0);
      mesh.renderOrder = zToRenderOrder(0, -8);
      mesh.visible = false;
      this.root.add(mesh);
      this.tracks.push({ mesh, life: 0, maxLife: 1, baseOpacity: 0.4 });
    }

    // 2. Startled winter ravens (7 dark silhouetted Nordic crows with flapping wings)
    const wingGeo = new THREE.PlaneGeometry(0.48, 0.16);
    wingGeo.translate(0.22, 0, 0);
    const bodyGeo = new THREE.PlaneGeometry(0.32, 0.16);
    const ravenMat = new THREE.MeshBasicMaterial({
      color: 0x0b121c,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    for (let i = 0; i < 7; i++) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, ravenMat);
      const leftWing = new THREE.Mesh(wingGeo, ravenMat);
      leftWing.position.set(-0.04, 0.02, 0);
      leftWing.scale.x = -1;
      const rightWing = new THREE.Mesh(wingGeo, ravenMat);
      rightWing.position.set(0.04, 0.02, 0);
      group.add(body, leftWing, rightWing);
      group.visible = false;
      group.renderOrder = zToRenderOrder(2.2);
      this.root.add(group);
      this.ravens.push({
        group,
        leftWing,
        rightWing,
        vx: 0,
        vy: 0,
        vz: 0,
        flapSpeed: 12 + (i % 3) * 2.5,
        phase: i * 1.1,
        life: 0
      });
    }

    // 3. Magnetic wool collection wisps (16 golden additive wisps)
    const wispGeo = new THREE.PlaneGeometry(0.55, 0.55);
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(
        wispGeo,
        new THREE.MeshBasicMaterial({
          map: assets.eyeFlare,
          color: 0xffe07a,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      mesh.visible = false;
      mesh.renderOrder = zToRenderOrder(0.6);
      this.root.add(mesh);
      this.wisps.push({ mesh, x: 0, y: 0, z: 0, angle: 0, life: 0, maxLife: 0.65 });
    }

    // 4. Physical Farm knitting yarn strands & woven garment glow
    const segs = 16;
    this.yarnRedPos = new Float32Array(segs * 3);
    this.yarnGoldPos = new Float32Array(segs * 3);
    const redGeo = new THREE.BufferGeometry();
    redGeo.setAttribute('position', new THREE.BufferAttribute(this.yarnRedPos, 3));
    this.yarnLineRed = new THREE.Line(
      redGeo,
      new THREE.LineBasicMaterial({ color: 0xe63b4b, transparent: true, opacity: 0.92 })
    );
    this.yarnLineRed.renderOrder = zToRenderOrder(0.35);

    const goldGeo = new THREE.BufferGeometry();
    goldGeo.setAttribute('position', new THREE.BufferAttribute(this.yarnGoldPos, 3));
    this.yarnLineGold = new THREE.Line(
      goldGeo,
      new THREE.LineBasicMaterial({ color: 0xffdc78, transparent: true, opacity: 0.88 })
    );
    this.yarnLineGold.renderOrder = zToRenderOrder(0.36);

    this.knitGarmentGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 1.35),
      new THREE.MeshBasicMaterial({
        map: assets.eyeFlare,
        color: 0xffd066,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.knitGarmentGlow.position.set(-0.55, 1.35, 0.25);
    this.knitGarmentGlow.renderOrder = zToRenderOrder(0.34);

    this.knitGroup.add(this.yarnLineRed, this.yarnLineGold, this.knitGarmentGlow);
    this.knitGroup.visible = false;
    this.root.add(this.knitGroup);

    // Clean Stitch golden wool sparks (18 particles)
    const sparkGeo = new THREE.PlaneGeometry(0.34, 0.34);
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(
        sparkGeo,
        new THREE.MeshBasicMaterial({
          map: assets.eyeFlare,
          color: i % 3 === 0 ? 0xff5a5a : 0xffe285,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      mesh.visible = false;
      mesh.renderOrder = zToRenderOrder(0.5);
      this.root.add(mesh);
      this.stitchSparks.push({ mesh, vx: 0, vy: 0, life: 0, maxLife: 0.7 });
    }

    // 5. Midnight church golden bell-sound light pulses (soft feathered radial glow, ZERO hard rings!)
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.PlaneGeometry(5.5, 5.5),
        new THREE.MeshBasicMaterial({
          map: assets.warmGlow,
          color: 0xffd570,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      ring.visible = false;
      ring.renderOrder = zToRenderOrder(-2.7);
      this.root.add(ring);
      this.bellRings.push(ring);
    }
  }

  public spawnFootprint(worldX: number, worldZ: number, isPawCrater = false): void {
    const slot = this.tracks[this.trackCursor % this.tracks.length];
    this.trackCursor++;
    slot.mesh.position.set(worldX, 0.028, worldZ);
    slot.mesh.scale.set(isPawCrater ? 1.75 : 0.48, isPawCrater ? 1.1 : 0.28, 1);
    slot.mesh.rotation.z = (Math.random() - 0.5) * 0.35;
    slot.maxLife = isPawCrater ? 4.2 : 2.8;
    slot.life = slot.maxLife;
    slot.baseOpacity = isPawCrater ? 0.56 : 0.38;
    slot.mesh.visible = true;
  }

  public spawnWoolCollectWisp(worldX: number, worldY: number, worldZ: number): void {
    for (let i = 0; i < 4; i++) {
      const slot = this.wisps[this.wispCursor % this.wisps.length];
      this.wispCursor++;
      slot.x = worldX + (Math.random() - 0.5) * 0.4;
      slot.y = worldY + (Math.random() - 0.5) * 0.35;
      slot.z = worldZ + 0.1;
      slot.angle = i * (Math.PI * 0.5) + Math.random();
      slot.maxLife = 0.52 + i * 0.07;
      slot.life = slot.maxLife;
      slot.mesh.position.set(slot.x, slot.y, slot.z);
      slot.mesh.visible = true;
    }
  }

  public triggerCleanStitchBurst(siggaWorldX: number, siggaY: number): void {
    for (let i = 0; i < 10; i++) {
      const s = this.stitchSparks[this.sparkCursor % this.stitchSparks.length];
      this.sparkCursor++;
      const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 1.6 + Math.random() * 2.2;
      s.mesh.position.set(siggaWorldX - 0.55, siggaY + 1.32, 0.3);
      s.vx = Math.cos(ang) * spd;
      s.vy = Math.sin(ang) * spd + 1.1;
      s.maxLife = 0.55 + Math.random() * 0.28;
      s.life = s.maxLife;
      s.mesh.visible = true;
    }
  }

  public launchRavenFlock(originX: number, originY: number, originZ: number): void {
    for (let i = 0; i < this.ravens.length; i++) {
      const r = this.ravens[i];
      r.group.position.set(
        originX + (Math.random() - 0.5) * 2.8,
        originY + Math.random() * 1.4,
        originZ + (Math.random() - 0.5) * 2.0
      );
      r.vx = -(6.2 + Math.random() * 4.5);
      r.vy = 2.4 + Math.random() * 2.6;
      r.vz = (Math.random() - 0.5) * 1.2;
      r.life = 2.4 + Math.random() * 1.1;
      r.group.scale.setScalar(0.75 + Math.random() * 0.45);
      r.group.visible = true;
    }
  }

  public update(snapshot: SimulationSnapshot, dt: number, time: number): void {
    const inHub = snapshot.phase === 'hub';
    this.root.visible = !inHub && snapshot.phase !== 'caught';
    if (!this.root.visible) return;

    const isMidnight = snapshot.phase === 'midnight';
    const siggaX = isMidnight ? 0 : -snapshot.player.x;
    const siggaY = snapshot.player.y + 1.15;
    const siggaZ = isMidnight ? -2.2 : 0;

    // 1. Update fading snow tracks (in Midnight, tracks also stream backward along -Z!)
    const midnightDz = isMidnight ? snapshot.player.speed * 0.42 * dt : 0;
    for (const tr of this.tracks) {
      if (tr.life > 0) {
        tr.life -= dt;
        if (isMidnight) tr.mesh.position.z -= midnightDz;
        const frac = Math.max(0, tr.life / tr.maxLife);
        (tr.mesh.material as THREE.MeshBasicMaterial).opacity = tr.baseOpacity * frac;
        if (tr.life <= 0) tr.mesh.visible = false;
      }
    }

    // 2. Keep sky clean and festive (no Halloween-like dark birds during Christmas Eve chase)
    for (const r of this.ravens) {
      if (r.life > 0) {
        r.life = 0;
        r.group.visible = false;
      }
    }

    // 3. Magnetic golden wool wisps spiraling into Sigga's satchel
    for (const w of this.wisps) {
      if (w.life > 0) {
        w.life -= dt;
        const t = 1 - Math.max(0, w.life / w.maxLife);
        const swirl = (1 - t) * 0.65;
        const tx = siggaX + Math.cos(w.angle + t * 8.0) * swirl;
        const ty = siggaY + Math.sin(w.angle + t * 8.0) * swirl;
        const tz = siggaZ + 0.2;
        w.x += (tx - w.x) * Math.min(1, dt * 11);
        w.y += (ty - w.y) * Math.min(1, dt * 11);
        w.z += (tz - w.z) * Math.min(1, dt * 11);
        w.mesh.position.set(w.x, w.y, w.z);
        const scale = 0.4 + Math.sin(t * Math.PI) * 0.7;
        w.mesh.scale.setScalar(scale);
        (w.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.92;
        if (w.life <= 0) w.mesh.visible = false;
      }
    }

    // 4. Physical Farm knitting yarn weaving between Sigga's needles
    const farmKnit = snapshot.phase === 'farm' && snapshot.farm && snapshot.farm.knittingActive;
    this.knitGroup.visible = Boolean(farmKnit);
    if (farmKnit && snapshot.farm) {
      this.knitGroup.position.set(siggaX, snapshot.player.y, 0);
      const beat = snapshot.farm.beatPhase;
      const pulse = Math.exp(-Math.min(beat, 1 - beat) * 12);
      const prog = snapshot.farm.stitchProgress;

      const segs = 16;
      for (let i = 0; i < segs; i++) {
        const u = i / (segs - 1);
        // Weaving loop from Sigga's hands (-0.35, 1.15) toward glowing knitted garment (-0.85, 1.45)
        const rx = -0.32 - u * 0.68 + Math.sin(u * Math.PI * 3 + time * 11) * (0.08 + pulse * 0.06);
        const ry = 1.12 + u * 0.36 + Math.cos(u * Math.PI * 4 - time * 9) * 0.1;
        this.yarnRedPos[i * 3] = rx;
        this.yarnRedPos[i * 3 + 1] = ry;
        this.yarnRedPos[i * 3 + 2] = 0.28;

        const gx = -0.32 - u * 0.68 + Math.cos(u * Math.PI * 3 - time * 10) * (0.07 + pulse * 0.07);
        const gy = 1.18 + u * 0.32 + Math.sin(u * Math.PI * 4 + time * 12) * 0.09;
        this.yarnGoldPos[i * 3] = gx;
        this.yarnGoldPos[i * 3 + 1] = gy;
        this.yarnGoldPos[i * 3 + 2] = 0.3;
      }
      (this.yarnLineRed.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.yarnLineGold.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      this.knitGarmentGlow.position.set(-0.78, 1.38, 0.25);
      this.knitGarmentGlow.scale.setScalar(0.55 + prog * 0.85 + pulse * 0.28);
      (this.knitGarmentGlow.material as THREE.MeshBasicMaterial).opacity =
        0.28 + prog * 0.45 + pulse * 0.22;
    }

    // Clean Stitch sparks
    for (const s of this.stitchSparks) {
      if (s.life > 0) {
        s.life -= dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.vy -= 3.2 * dt;
        const f = Math.max(0, s.life / s.maxLife);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = f * 0.95;
        s.mesh.scale.setScalar(0.5 + f * 0.7);
        if (s.life <= 0) s.mesh.visible = false;
      }
    }

    // 5. Midnight church golden bell-sound warm light pulses (soft radial glow, clear central sightline)
    const showBell = snapshot.phase === 'midnight' || snapshot.phase === 'victory';
    if (showBell) {
      this.bellTimer += dt * (snapshot.phase === 'midnight' ? 0.55 : 0.42);
      const prog =
        snapshot.phase === 'victory'
          ? 1.0
          : Math.min(1, snapshot.phaseTimer / Math.max(1, snapshot.phaseDuration));
      for (let i = 0; i < this.bellRings.length; i++) {
        const ring = this.bellRings[i];
        const phase = (this.bellTimer + i / this.bellRings.length) % 1;
        ring.visible = true;
        if (snapshot.phase === 'victory') {
          ring.position.set(-snapshot.player.x - 5.6, 4.4, -2.7);
          ring.renderOrder = zToRenderOrder(-2.7);
          ring.scale.setScalar(1.2 + phase * 1.8);
          (ring.material as THREE.MeshBasicMaterial).opacity =
            Math.sin(phase * Math.PI) * 0.34;
        } else {
          // Soft warm sanctuary glow pulsing gently at the lower foreground edge as Midnight nears finish
          ring.position.set(0, -1.8, 10.6);
          ring.renderOrder = zToRenderOrder(10.6);
          ring.scale.setScalar(1.4 + phase * 1.4);
          (ring.material as THREE.MeshBasicMaterial).opacity =
            Math.sin(phase * Math.PI) * (0.08 + prog * 0.22);
        }
      }
    } else {
      for (const ring of this.bellRings) ring.visible = false;
    }
  }
}
