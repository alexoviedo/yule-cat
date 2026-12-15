import * as THREE from 'three';
import type { PaintedAssets } from '../art/assetLoader';

interface HearthEmber {
  mesh: THREE.Mesh;
  originX: number;
  originY: number;
  phase: number;
  speed: number;
  driftX: number;
}

interface SteamCurl {
  mesh: THREE.Mesh;
  originX: number;
  originY: number;
  phase: number;
  speed: number;
}

/**
 * Living Farmhouse Kitchen Hub layers (Item 11):
 * - Crackling multi-tongue hearth fire + drifting golden embers
 * - Curling kettle steam rising gently above the fireplace
 * - Slow-blinking, subtly prowling Yule Cat amber eyes outside the frosty kitchen window
 */
export class LivingHub {
  public readonly root = new THREE.Group();

  private readonly flames: THREE.Mesh[] = [];
  private readonly embers: HearthEmber[] = [];
  private readonly steams: SteamCurl[] = [];
  private readonly catEyeL: THREE.Mesh;
  private readonly catEyeR: THREE.Mesh;
  private readonly windowFrostGlow: THREE.Mesh;

  private blinkTimer = 2.4;
  private blinkDur = 0;

  constructor(assets: PaintedAssets) {
    // 1. Crackling hearth fire tongues (left hearth area of hubKitchen)
    const flameColors = [0xff9d2e, 0xffcc52, 0xff6b24];
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15 - i * 0.18, 1.55 - i * 0.22),
        new THREE.MeshBasicMaterial({
          map: assets.warmGlow,
          color: flameColors[i],
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      f.position.set(-5.35 + (i - 1) * 0.32, 1.45 + i * 0.14, -3.36 + i * 0.01);
      f.renderOrder = 2;
      this.root.add(f);
      this.flames.push(f);
    }

    // 2. Rising golden hearth embers (10 warm drifting sparks)
    const emberGeo = new THREE.PlaneGeometry(0.18, 0.18);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(
        emberGeo,
        new THREE.MeshBasicMaterial({
          map: assets.eyeFlare,
          color: i % 2 === 0 ? 0xffc64b : 0xff7b29,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      m.renderOrder = 3;
      this.root.add(m);
      this.embers.push({
        mesh: m,
        originX: -5.4 + (i % 5 - 2) * 0.26,
        originY: 1.2 + (i % 3) * 0.18,
        phase: i * 0.1,
        speed: 0.24 + (i % 4) * 0.06,
        driftX: (i % 2 === 0 ? 1 : -1) * (0.22 + (i % 3) * 0.1)
      });
    }

    // 3. Curling kettle steam wisps above the warm stove/hearth
    const steamGeo = new THREE.PlaneGeometry(1.05, 1.05);
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(
        steamGeo,
        new THREE.MeshBasicMaterial({
          map: assets.mist,
          color: 0xe6eff5,
          transparent: true,
          opacity: 0.22,
          depthWrite: false
        })
      );
      s.renderOrder = 3;
      this.root.add(s);
      this.steams.push({
        mesh: s,
        originX: -4.45 + (i % 2) * 0.22,
        originY: 2.35,
        phase: i * 0.25,
        speed: 0.18 + (i % 2) * 0.04
      });
    }

    // 4. Slow-blinking Yule Cat eyes prowling outside the frosty kitchen window
    const makeEye = () =>
      new THREE.Mesh(
        new THREE.PlaneGeometry(0.72, 0.72),
        new THREE.MeshBasicMaterial({
          map: assets.eyeFlare,
          color: 0xffb833,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
    this.catEyeL = makeEye();
    this.catEyeR = makeEye();
    this.catEyeL.position.set(0.68, 3.45, -3.33);
    this.catEyeR.position.set(1.02, 3.46, -3.33);
    this.catEyeL.renderOrder = 4;
    this.catEyeR.renderOrder = 4;
    this.root.add(this.catEyeL, this.catEyeR);

    this.windowFrostGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.2),
      new THREE.MeshBasicMaterial({
        map: assets.warmGlow,
        color: 0xffad38,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.windowFrostGlow.position.set(0.84, 3.45, -3.36);
    this.windowFrostGlow.renderOrder = 3;
    this.root.add(this.windowFrostGlow);
  }

  public update(visible: boolean, dt: number, time: number): void {
    this.root.visible = visible;
    if (!visible) return;

    // 1. Crackling hearth flame animation
    for (let i = 0; i < this.flames.length; i++) {
      const f = this.flames[i];
      const fWave = Math.sin(time * (8.5 + i * 2.3) + i * 1.7);
      const fWave2 = Math.cos(time * (14.2 + i * 1.9));
      f.scale.set(
        0.92 + fWave * 0.12,
        0.9 + (fWave * 0.14 + fWave2 * 0.08),
        1
      );
      (f.material as THREE.MeshBasicMaterial).opacity = 0.58 + fWave * 0.16;
    }

    // 2. Drifting hearth embers
    for (const e of this.embers) {
      e.phase = (e.phase + dt * e.speed) % 1;
      const t = e.phase;
      e.mesh.position.set(
        e.originX + Math.sin(time * 3.2 + t * 6.0) * e.driftX + t * 0.45,
        e.originY + t * 2.4,
        -3.34
      );
      const fade = Math.sin(t * Math.PI);
      (e.mesh.material as THREE.MeshBasicMaterial).opacity = fade * 0.78;
      e.mesh.scale.setScalar(0.55 + fade * 0.55);
    }

    // 3. Curling kettle steam
    for (const s of this.steams) {
      s.phase = (s.phase + dt * s.speed) % 1;
      const t = s.phase;
      s.mesh.position.set(
        s.originX + Math.sin(time * 1.6 + t * 5.0) * 0.22 + t * 0.35,
        s.originY + t * 1.85,
        -3.35
      );
      s.mesh.scale.setScalar(0.5 + t * 1.05);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity =
        Math.sin(t * Math.PI) * 0.19;
    }

    // 4. Slow-blinking Yule Cat eye glow locked strictly to the painted Cat eye in the frosty window
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkDur = 0.22;
      this.blinkTimer = 3.4 + Math.random() * 2.8;
    }
    let eyeOpen = 1.0;
    if (this.blinkDur > 0) {
      this.blinkDur = Math.max(0, this.blinkDur - dt);
      const b = this.blinkDur / 0.22;
      eyeOpen = Math.max(0.06, Math.abs(b * 2 - 1));
    }

    const glowScale = 0.54 + Math.sin(time * 2.6) * 0.06;
    this.catEyeL.position.set(0.83, 3.85, -3.33);
    this.catEyeL.scale.set(glowScale, glowScale * eyeOpen, 1);
    this.catEyeR.visible = false;

    this.windowFrostGlow.position.set(0.83, 3.85, -3.36);
    (this.windowFrostGlow.material as THREE.MeshBasicMaterial).opacity =
      (0.14 + Math.sin(time * 2.6) * 0.04) * (0.4 + eyeOpen * 0.6);
  }
}
