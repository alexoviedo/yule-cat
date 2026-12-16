import * as THREE from 'three';
import type { PaintedAssets } from '../art/assetLoader';
import { createCatAtlasMaterial } from '../art/catAtlasShader';
import {
  CAT_ATTACK_META,
  CAT_CHARGE_META,
  CAT_GALLOP_META,
  CAT_STALK_META,
  type CatAtlasClipMeta
} from '../art/catVideoMeta';
import { ATTACK_COLORS } from '../game/config';
import type { SimulationSnapshot } from '../types';
import { zToRenderOrder } from './depthOrder';

export interface PawLiftEvent {
  worldX: number;
  worldY: number;
  worldZ: number;
}

type SideClipId = 'gallop' | 'stalk' | 'attack';

// 2.0:1 side cell aspect ratio (matches gallop 560x280, stalk 512x256, attack 512x256)
const SIDE_W = 13.4;
const SIDE_H = 6.7;

// 1.2:1 front Midnight Charge cell aspect ratio (matches charge 384x320)
const CHARGE_W = 10.4;
const CHARGE_H = 8.667;

const SIDE_META: Record<SideClipId, CatAtlasClipMeta> = {
  gallop: CAT_GALLOP_META,
  stalk: CAT_STALK_META,
  attack: CAT_ATTACK_META
};

const BASE_AMBER_EYE = new THREE.Color(0xffb833);
const WHITE_TINT = new THREE.Color(1, 1, 1);

function lerpFrameIndex(start: number, end: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return Math.round(start + (end - start) * clamped);
}

/**
 * Full 4-Atlas Video-Extracted Yule Cat Renderer with Strict Zero-Slide Physics:
 * - Hard locomotion invariant: the Cat NEVER slides over the snow in a static pose,
 *   and NEVER slides backward when Sigga gains leash distance.
 *   * Chasing on Road: continuously drives the 17-frame `gallop` atlas locked to exact
 *     leftward world distance (`movedDx`). When Sigga gains leash, the Cat throttles
 *     forward gallop speed naturally rather than sliding backward or pausing.
 *   * Swipe / Bite / Pounce: keeps galloping during the early telegraph (with blazing
 *     eye flare / ground shadow), transitions into the `attack` clip only for the quick
 *     takeoff gather + airborne leaping strike (`#11..#19`) + brief touchdown (`#20..#22`),
 *     then immediately resumes galloping with zero frozen ground skating.
 *   * Planted states (Gust roar, Decoy batting, Slammed door stall, Farm pause between
 *     paw-tracks, Yule Lad): anchors `smoothVisualX` dead-still in world snow (`dx = 0`)
 *     while playing grounded/roaring poses, then gallops back into frame when released.
 * - Midnight Z-Corridor Charge: Dedicated 17-frame head-on bounding gallop sprite atlas
 *   (`charge`) with alternating paw-slam snow bursts and dual pixel-tracked amber eyes.
 */
export class CatRig {
  public readonly root = new THREE.Group();
  public motionScale = 1;
  public qualityTier: 'high' | 'medium' | 'low' = 'high';

  private readonly sideGroup = new THREE.Group();
  private readonly sideVisualPivot = new THREE.Group();
  private readonly sideAtlasMat: THREE.ShaderMaterial;
  private readonly sideMesh: THREE.Mesh;
  private readonly sideAttackGlow: THREE.Mesh;
  private readonly sideTextures: Record<SideClipId, THREE.Texture>;
  private readonly eyeFlareL: THREE.Mesh;
  private readonly eyeTrails: THREE.Mesh[] = [];
  private readonly eyeTrailHistory: Array<{ x: number; y: number }> = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 }
  ];
  private readonly gustArcs: THREE.Mesh[] = [];
  private readonly loomingShadow: THREE.Mesh;
  private readonly eyeLight: THREE.PointLight;
  private readonly clawSlashMesh: THREE.Mesh;
  private readonly groundShadow: THREE.Mesh;
  private readonly pounceShadow: THREE.Mesh;

  // Front-facing Midnight Charge 17-frame Sprite Atlas
  private readonly chargeGroup = new THREE.Group();
  private readonly chargeVisualPivot = new THREE.Group();
  private readonly chargeAtlasMat: THREE.ShaderMaterial;
  private readonly chargeMesh: THREE.Mesh;
  private readonly chargeAttackGlow: THREE.Mesh;
  private readonly chargeShadow: THREE.Mesh;
  private readonly chargeEyeL: THREE.Mesh;
  private readonly chargeEyeR: THREE.Mesh;
  private readonly chargeLight: THREE.PointLight;

  // Clip crossfade & locomotion phase state
  private activeClip: SideClipId = 'gallop';
  private prevClip: SideClipId = 'gallop';
  private prevClipFrame = 0;
  private activeFrameIdx = 0;
  private clipBlend = 1.0;

  private gallopCycle = 0; // [0, 1) across 17-frame (2-stride) gallop loop
  private stalkCycle = 0; // [0, 1) across 22-frame (full 4-beat) stalk walk loop
  private chargeCycle = 0; // [0, 1) across 17-frame (L+R bound) head-on charge loop
  private prevChargeFrame = 0;
  private prevPhase: string = 'hub';

  // Physical world position & damped visual weights
  private smoothVisualX = 0;
  private smoothVisualZ = 0.0;
  private initializedPos = false;
  private smoothSwipeStrike = 0;
  private smoothBiteStrike = 0;
  private smoothInhale = 0;
  private smoothDistract = 0;
  private slashFlash = 0;
  private readonly liveGlowColor = new THREE.Color(0xffb833);
  private readonly targetGlowColor = new THREE.Color(0xffb833);
  private readonly tmpTintColor = new THREE.Color(1, 1, 1);
  private attackGlowWeight = 0;

  constructor(assets: PaintedAssets) {
    this.sideTextures = {
      gallop: assets.catVideo.gallop,
      stalk: assets.catVideo.stalk,
      attack: assets.catVideo.attack
    };

    // 1. Grounded snow contact shadow under Cat body on the shared snow road
    this.groundShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(10.6, 2.3),
      new THREE.MeshBasicMaterial({
        map: assets.contactShadow,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );
    this.groundShadow.rotation.x = -Math.PI * 0.5;
    this.groundShadow.position.set(0.2, 0.03, 0);
    this.groundShadow.renderOrder = 5;
    this.sideGroup.add(this.groundShadow);

    // 2. Side-profile multi-atlas mesh anchored cleanly to paw groundline (y = 0)
    const initMeta = CAT_GALLOP_META;
    this.sideAtlasMat = createCatAtlasMaterial(
      assets.catVideo.gallop,
      initMeta.cols,
      initMeta.rows,
      assets.catVideo.gallop
    );
    const sideGeo = new THREE.PlaneGeometry(SIDE_W, SIDE_H);
    sideGeo.translate(0, SIDE_H * (0.5 - CAT_GALLOP_META.groundOffsetRatio), 0);

    this.sideMesh = new THREE.Mesh(sideGeo, this.sideAtlasMat);
    this.sideMesh.frustumCulled = false;
    this.sideMesh.renderOrder = 14;
    this.sideVisualPivot.add(this.sideMesh);

    // Wide feathered colour-coded telegraph aura behind the Cat (zero hard outlines)
    this.sideAttackGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(SIDE_W * 1.12, SIDE_H * 1.15),
      new THREE.MeshBasicMaterial({
        map: assets.warmGlow,
        color: 0xffca3a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.sideAttackGlow.position.set(0, SIDE_H * 0.44, -0.06);
    this.sideAttackGlow.renderOrder = 12;
    this.sideVisualPivot.add(this.sideAttackGlow);

    const makeFlare = (size = 1.15) =>
      new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({
          map: assets.eyeFlare,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );

    // Pixel-locked amber eye flare + dynamic warm glow light inside sideVisualPivot
    const f0 = initMeta.frames[0];
    this.eyeFlareL = makeFlare(1.15);
    this.eyeFlareL.position.set(
      f0.eyeNX * SIDE_W,
      (f0.eyeNY - initMeta.groundOffsetRatio) * SIDE_H,
      0.08
    );
    this.eyeFlareL.renderOrder = 17;
    this.sideVisualPivot.add(this.eyeFlareL);

    // 3 lagging amber eye-trail ghosts for Swipe/Bite/Pounce & high-tension surges
    for (let i = 0; i < 3; i++) {
      const trail = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45 - i * 0.22, 0.42 - i * 0.06),
        new THREE.MeshBasicMaterial({
          map: assets.eyeFlare,
          color: 0xffae33,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      trail.renderOrder = 16;
      this.sideVisualPivot.add(trail);
      this.eyeTrails.push(trail);
    }

    // Sweeping dry-brush Gust wind-arcs lashing leftward during Gust attack
    for (let i = 0; i < 2; i++) {
      const gustMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(7.5 + i * 2.2, 2.2 + i * 0.6),
        new THREE.MeshBasicMaterial({
          map: assets.mist,
          color: 0xcbe4f5,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      gustMesh.position.set(-6.4 - i * 1.8, 1.55 + i * 0.85, 0.16);
      gustMesh.renderOrder = 18;
      this.sideVisualPivot.add(gustMesh);
      this.gustArcs.push(gustMesh);
    }

    this.eyeLight = new THREE.PointLight(0xffb833, 5.5, 19, 1.4);
    this.eyeLight.position.set(
      f0.eyeNX * SIDE_W,
      (f0.eyeNY - initMeta.groundOffsetRatio) * SIDE_H + 0.2,
      2.2
    );
    this.sideVisualPivot.add(this.eyeLight);

    // Painterly dry-brush Claw Slash arc VFX for Swipe strikes
    this.clawSlashMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 4.8),
      new THREE.MeshBasicMaterial({
        map: assets.catRig.clawSlash,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.clawSlashMesh.position.set(-5.8, 1.9, 0.22);
    this.clawSlashMesh.renderOrder = 19;
    this.sideVisualPivot.add(this.clawSlashMesh);

    this.sideGroup.add(this.sideVisualPivot);

    // Soft snowy slate-blue Yule Cat shadow stretching across the snow ahead of its paws
    this.loomingShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(10.5, 3.0),
      new THREE.MeshBasicMaterial({
        map: assets.contactShadow,
        color: 0x1a3247,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
      })
    );
    this.loomingShadow.rotation.x = -Math.PI * 0.5;
    this.loomingShadow.position.set(-4.8, 0.03, 0.05);
    this.loomingShadow.renderOrder = 4;
    this.sideGroup.add(this.loomingShadow);

    // Pounce ground shadow telegraph
    this.pounceShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 2.0),
      new THREE.MeshBasicMaterial({
        map: assets.contactShadow,
        transparent: true,
        opacity: 0,
        depthWrite: false
      })
    );
    this.pounceShadow.rotation.x = -Math.PI * 0.5;
    this.pounceShadow.position.set(-6.0, 0.05, 0.3);
    this.sideGroup.add(this.pounceShadow);

    this.root.add(this.sideGroup);

    // 3. Dedicated 17-Frame Front-Facing Midnight Charge Sprite Atlas along Z corridor
    const chgMeta = CAT_CHARGE_META;
    this.chargeShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 4.2),
      new THREE.MeshBasicMaterial({
        map: assets.contactShadow,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );
    this.chargeShadow.rotation.x = -Math.PI * 0.5;
    this.chargeShadow.position.set(0, 0.04, 0.2);
    this.chargeShadow.renderOrder = 5;
    this.chargeGroup.add(this.chargeShadow);

    this.chargeAtlasMat = createCatAtlasMaterial(
      assets.catVideo.charge,
      chgMeta.cols,
      chgMeta.rows
    );
    const chargeGeo = new THREE.PlaneGeometry(CHARGE_W, CHARGE_H);
    chargeGeo.translate(0, CHARGE_H * (0.5 - chgMeta.groundOffsetRatio), 0);

    this.chargeMesh = new THREE.Mesh(chargeGeo, this.chargeAtlasMat);
    this.chargeMesh.frustumCulled = false;
    this.chargeMesh.renderOrder = 13;
    this.chargeVisualPivot.add(this.chargeMesh);

    this.chargeAttackGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(CHARGE_W * 1.15, CHARGE_H * 1.12),
      new THREE.MeshBasicMaterial({
        map: assets.warmGlow,
        color: 0xffca3a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    this.chargeAttackGlow.position.set(0, CHARGE_H * 0.48, -0.06);
    this.chargeAttackGlow.renderOrder = 12;
    this.chargeVisualPivot.add(this.chargeAttackGlow);

    this.chargeEyeL = makeFlare(1.1);
    this.chargeEyeR = makeFlare(1.1);
    this.chargeEyeL.renderOrder = 17;
    this.chargeEyeR.renderOrder = 17;
    this.chargeVisualPivot.add(this.chargeEyeL);
    this.chargeVisualPivot.add(this.chargeEyeR);

    this.chargeLight = new THREE.PointLight(0xffb833, 8.5, 24, 1.3);
    this.chargeLight.position.set(0, 5.2, 3.0);
    this.chargeVisualPivot.add(this.chargeLight);

    this.chargeGroup.add(this.chargeVisualPivot);
    this.chargeGroup.visible = false;
    this.root.add(this.chargeGroup);
  }

  private switchSideClip(nextClip: SideClipId): void {
    if (nextClip === this.activeClip) return;
    this.prevClip = this.activeClip;
    this.prevClipFrame = this.activeFrameIdx;
    this.activeClip = nextClip;
    this.clipBlend = 0.0;

    const prevMeta = SIDE_META[this.prevClip];
    const nextMeta = SIDE_META[this.activeClip];
    this.sideAtlasMat.uniforms.uAtlasA.value = this.sideTextures[this.prevClip];
    this.sideAtlasMat.uniforms.uColsA.value = prevMeta.cols;
    this.sideAtlasMat.uniforms.uRowsA.value = prevMeta.rows;

    this.sideAtlasMat.uniforms.uAtlasB.value = this.sideTextures[this.activeClip];
    this.sideAtlasMat.uniforms.uColsB.value = nextMeta.cols;
    this.sideAtlasMat.uniforms.uRowsB.value = nextMeta.rows;
  }

  private getSideEyeLocal(clip: SideClipId, frameIdx: number): [number, number] {
    const meta = SIDE_META[clip];
    const safeIdx = Math.max(0, Math.min(meta.frameCount - 1, frameIdx));
    const fm = meta.frames[safeIdx];
    const eyeX = fm.eyeNX * SIDE_W;
    const eyeY = (fm.eyeNY - meta.groundOffsetRatio) * SIDE_H;
    return [eyeX, eyeY];
  }

  /** The Cat's real lights, so the scene can fold them into its fixed-size light rig. */
  public getLights(): THREE.PointLight[] {
    return [this.eyeLight, this.chargeLight];
  }

  /** World position of the amber eye (for halo, ground glow and lens effects). */
  public getEyeWorld(out: THREE.Vector3, midnight: boolean): THREE.Vector3 {
    this.root.updateWorldMatrix(true, true);
    return (midnight ? this.chargeLight : this.eyeLight).getWorldPosition(out);
  }

  public update(
    snapshot: SimulationSnapshot,
    dt: number,
    time: number
  ): PawLiftEvent[] {
    const pawEvents: PawLiftEvent[] = [];
    const { cat, phase, player } = snapshot;

    if (phase === 'hub' || phase === 'caught' || phase === 'victory') {
      this.root.visible = false;
      this.initializedPos = false;
      this.prevPhase = phase;
      return pawEvents;
    }

    this.root.visible = true;
    const leash = cat.leash;
    const isMidnight = phase === 'midnight';
    const atk = cat.attack;

    const atkTelegraphing =
      atk.type !== null && (atk.stage === 'telegraph' || atk.stage === 'active');
    let targetGlowW = 0;
    if (atkTelegraphing && atk.type) {
      this.targetGlowColor.setHex(ATTACK_COLORS[atk.type]);
      const prog =
        atk.stage === 'active'
          ? 1.0
          : 0.42 +
            0.58 * (1 - Math.max(0, atk.timer / Math.max(0.01, atk.telegraphDuration)));
      const pulse = this.motionScale < 1 ? 1.0 : 0.9 + 0.1 * Math.sin(time * 14);
      targetGlowW = prog * pulse;
    } else {
      this.targetGlowColor.copy(BASE_AMBER_EYE);
    }
    const glowBlend = 1 - Math.exp(-dt * 12);
    this.attackGlowWeight += (targetGlowW - this.attackGlowWeight) * glowBlend;
    this.liveGlowColor.lerp(this.targetGlowColor, glowBlend);

    const glowCap = this.qualityTier === 'low' ? 0.34 : 0.62;
    this.tmpTintColor.copy(WHITE_TINT).lerp(this.liveGlowColor, this.attackGlowWeight * 0.28);

    // === HEAD-ON Z-CORRIDOR MIDNIGHT CHARGE (17-FRAME BOUNDING ATLAS) ===
    if (isMidnight) {
      this.sideGroup.visible = false;
      this.chargeGroup.visible = true;
      this.prevPhase = phase;

      const chgMeta = CAT_CHARGE_META;
      const catZ = -6.2 - leash * 11.5 + cat.surgeVisual * 2.0;
      const swayX = Math.sin(this.chargeCycle * Math.PI * 2) * 0.22;
      const baseScale = 1.05 + (1 - leash) * 0.30;
      this.root.position.set(swayX, 0, catZ);
      this.root.scale.setScalar(baseScale);

      // Dynamic Z-depth occlusion along the Midnight corridor
      this.chargeShadow.renderOrder = zToRenderOrder(catZ, -6);
      this.chargeAttackGlow.renderOrder = zToRenderOrder(catZ, -1);
      this.chargeMesh.renderOrder = zToRenderOrder(catZ, 0);
      this.chargeEyeL.renderOrder = zToRenderOrder(catZ, 2);
      this.chargeEyeR.renderOrder = zToRenderOrder(catZ, 2);

      const isDistracted = cat.distractedTimer > 0;
      const cycleRate = isDistracted ? 0.2 : Math.max(0.65, player.speed * 0.115);
      this.chargeCycle = (this.chargeCycle + dt * cycleRate) % 1;
      const chargeFrame = Math.floor(this.chargeCycle * chgMeta.frameCount) % chgMeta.frameCount;

      this.chargeAtlasMat.uniforms.uFrameA.value = chargeFrame;
      this.chargeAtlasMat.uniforms.uClipBlend.value = 0.0;
      (this.chargeAtlasMat.uniforms.uTint.value as THREE.Color).copy(this.tmpTintColor);

      const isMidnightStrike = cat.attack.stage === 'active';
      const strikeBoost = isMidnightStrike ? 1.07 : 1.0;
      this.chargeVisualPivot.scale.set(strikeBoost, strikeBoost, 1);

      const chgGlowMat = this.chargeAttackGlow.material as THREE.MeshBasicMaterial;
      chgGlowMat.color.copy(this.liveGlowColor);
      chgGlowMat.opacity = this.attackGlowWeight * glowCap;
      this.chargeAttackGlow.scale.setScalar(0.95 + this.attackGlowWeight * 0.16);

      const fm = chgMeta.frames[chargeFrame];
      const eyeLX = fm.eyeLNX * CHARGE_W;
      const eyeLY = (fm.eyeLNY - chgMeta.groundOffsetRatio) * CHARGE_H;
      const eyeRX = fm.eyeRNX * CHARGE_W;
      const eyeRY = (fm.eyeRNY - chgMeta.groundOffsetRatio) * CHARGE_H;
      const eyeScale =
        0.58 + cat.eyeFlare * 0.58 + (1 - leash) * 0.18 + Math.sin(time * 7) * 0.03;

      this.chargeEyeL.position.set(eyeLX, eyeLY, 0.12);
      this.chargeEyeR.position.set(eyeRX, eyeRY, 0.12);
      this.chargeEyeL.scale.setScalar(eyeScale);
      this.chargeEyeR.scale.setScalar(eyeScale);
      (this.chargeEyeL.material as THREE.MeshBasicMaterial).color.copy(this.liveGlowColor);
      (this.chargeEyeR.material as THREE.MeshBasicMaterial).color.copy(this.liveGlowColor);
      this.chargeLight.color.copy(this.liveGlowColor);
      this.chargeLight.position.set((eyeLX + eyeRX) * 0.5, (eyeLY + eyeRY) * 0.5 + 0.3, 3.0);
      this.chargeLight.intensity = 7.5 + cat.eyeFlare * 9.5 + (1 - leash) * 4.5 + this.attackGlowWeight * 3.5;

      if (chargeFrame !== this.prevChargeFrame) {
        if (!isDistracted && chgMeta.pawPlantFrames.includes(chargeFrame)) {
          const pawSideX = chargeFrame === 7 ? 2.5 : -2.5;
          pawEvents.push({
            worldX: swayX + pawSideX * baseScale,
            worldY: 0.2,
            worldZ: catZ + 1.8
          });
        }
        this.prevChargeFrame = chargeFrame;
      }

      return pawEvents;
    }

    // === SIDE-ON CHASE / FARM STALKING / ATTACKS (STRICT ZERO-SLIDE COUPLING) ===
    this.sideGroup.visible = true;
    this.chargeGroup.visible = false;

    const playerWorldX = -player.x;
    const isSwipe = atk.type === 'swipe' && atk.stage !== 'idle';
    const isBite = atk.type === 'bite' && atk.stage !== 'idle';
    const isPounce = atk.type === 'pounce' && atk.stage !== 'idle';
    const isGust = atk.type === 'gust' && atk.stage !== 'idle';
    const isLeapAttack = isSwipe || isBite || isPounce;

    // Only enter the non-locomotion attack clip right around launch/airborne strike/touchdown
    // (never freeze in a crouch for a 1.3s telegraph while sliding 14 units over the snow!)
    const isLeapTakeoff = isLeapAttack && atk.stage === 'telegraph' && atk.timer <= 0.2;
    const isLeapAirborne = isLeapAttack && atk.stage === 'active';
    const isLeapRecover =
      isLeapAttack &&
      atk.stage === 'recover' &&
      atk.recoverDuration - atk.timer <= 0.16;
    const inLeapAttackClip = isLeapTakeoff || isLeapAirborne || isLeapRecover;

    // Gust plants paws firmly in snow to roar during final 0.22s of inhale + active roar!
    const isGustPlanted =
      isGust &&
      ((atk.stage === 'telegraph' && atk.timer <= 0.22) || atk.stage === 'active');

    const isDistracted = cat.distractedTimer > 0;
    const isDoorStalled = cat.doorDelayTimer > 0.55;
    const isRoadPlanted = phase === 'road' && (isDistracted || isDoorStalled || isGustPlanted);

    // Compute desired target position per phase (exact z = 0.0 shared track plane with Sigga!)
    let targetX = playerWorldX + 6.4;
    let targetZ = 0.0;
    let targetScale = 1.0;
    let farmStepActive = false;

    if (phase === 'road') {
      targetX = playerWorldX + 5.0 + leash * 5.4 - cat.surgeVisual * 1.45;
      targetZ = 0.0;
      targetScale = 1.0 + (1 - leash) * 0.08;
    } else if (phase === 'farm' && snapshot.farm) {
      // Discrete tiger-stalk steps aligned with each paw-track beat:
      // Moves forward smoothly during the first 45% of each pawInterval, then holds dead-still!
      const f = snapshot.farm;
      const stepWindow = 0.45;
      let stepEase = 1.0;
      if (f.catStallTimer <= 0 && f.pawProgress < stepWindow) {
        const u = Math.max(0, Math.min(1, f.pawProgress / stepWindow));
        stepEase = u * u * (3 - 2 * u);
        farmStepActive = u > 0.02 && u < 0.98;
      }
      const contSteps = f.pawPrints + stepEase;
      const prog = Math.min(1, contSteps / Math.max(1, f.maxPawPrints));
      targetX = playerWorldX + 11.4 - prog * 6.4;
      targetZ = -0.08 + prog * 0.08;
      targetScale = 0.94 + prog * 0.1;
    } else if (phase === 'yule_lad') {
      targetX = playerWorldX + 13.0;
      targetZ = -2.2;
      targetScale = 0.88;
    }

    // Re-anchor cleanly when switching phases (e.g., entering Farm or Yule Lad)
    const phaseChanged = phase !== this.prevPhase;
    this.prevPhase = phase;

    let movedDx = 0;
    if (!this.initializedPos || (phaseChanged && phase !== 'road')) {
      this.smoothVisualX = targetX;
      this.smoothVisualZ = targetZ;
      this.initializedPos = true;
    } else if (phase === 'road') {
      const prevX = this.smoothVisualX;
      if (isRoadPlanted) {
        // HARD ZERO-SLIDE LAW: planted Cat stays 100% anchored in world snow!
        // Only clamp strictly off-screen past the far right edge so it never slides visibly.
        const offscreenRightCap = playerWorldX + 21.5;
        if (this.smoothVisualX > offscreenRightCap) {
          this.smoothVisualX = offscreenRightCap;
        }
        movedDx = 0;
      } else {
        // Chasing / Leaping leftward: NEVER slide backward (+X) on leash relief!
        // If targetX is to the right of smoothVisualX, simply throttle forward gallop speed
        // so Sigga naturally pulls ahead while the Cat's paws stay locked to its forward stride.
        const delta = targetX - this.smoothVisualX; // negative means Cat needs to move LEFT
        let forwardSpeed: number;
        if (delta < 0) {
          // Catch up smoothly to targetX (faster burst if returning from an offscreen distraction)
          const neededSpeed = -delta / Math.max(0.12, 0.22);
          forwardSpeed = Math.min(player.speed + 8.5, Math.max(player.speed * 0.72, neededSpeed));
          const stepLeft = Math.min(-delta, forwardSpeed * dt);
          this.smoothVisualX -= stepLeft;
        } else {
          // Sigga gained leash: keep galloping forward at a throttled speed so gap widens naturally!
          const slowSpeed = Math.max(4.5, player.speed * 0.56);
          this.smoothVisualX -= slowSpeed * dt;
        }
        movedDx = Math.max(0, prevX - this.smoothVisualX);
      }

      const zSmooth = 1 - Math.exp(-dt * 8.0);
      this.smoothVisualZ += (targetZ - this.smoothVisualZ) * zSmooth;
    } else if (phase === 'farm') {
      const prevX = this.smoothVisualX;
      const isFarmStalled = (snapshot.farm?.catStallTimer ?? 0) > 0;
      if (!isFarmStalled && targetX < this.smoothVisualX - 0.001) {
        const posSmooth = 1 - Math.exp(-dt * 12.0);
        this.smoothVisualX += (targetX - this.smoothVisualX) * posSmooth;
        movedDx = Math.max(0, prevX - this.smoothVisualX);
      } else {
        movedDx = 0;
      }
      const zSmooth = 1 - Math.exp(-dt * 8.0);
      this.smoothVisualZ += (targetZ - this.smoothVisualZ) * zSmooth;
    } else {
      // yule_lad: parked still in the background snow
      movedDx = 0;
    }

    this.root.position.set(this.smoothVisualX, 0, this.smoothVisualZ);
    this.root.scale.setScalar(targetScale);

    // Dynamic Z-depth occlusion (foreground roadside props & near obstacles properly occlude Cat + eye flare!)
    this.groundShadow.renderOrder = zToRenderOrder(this.smoothVisualZ, -6);
    this.pounceShadow.renderOrder = zToRenderOrder(this.smoothVisualZ, -5);
    this.sideAttackGlow.renderOrder = zToRenderOrder(this.smoothVisualZ, -1);
    this.sideMesh.renderOrder = zToRenderOrder(this.smoothVisualZ, 0);
    this.eyeFlareL.renderOrder = zToRenderOrder(this.smoothVisualZ, 2);
    this.clawSlashMesh.renderOrder = zToRenderOrder(this.smoothVisualZ + 0.45, 0);

    // Damped attack accent weights
    const isSwipeStrike = atk.type === 'swipe' && atk.stage === 'active';
    const isBiteStrike = atk.type === 'bite' && atk.stage === 'active';
    const isPounceActive = atk.type === 'pounce' && atk.stage === 'active';

    const blendFast = 1 - Math.exp(-dt * 22);
    const blendMed = 1 - Math.exp(-dt * 8.0);
    this.smoothSwipeStrike += ((isSwipeStrike ? 1 : 0) - this.smoothSwipeStrike) * blendFast;
    this.smoothBiteStrike += ((isBiteStrike ? 1 : 0) - this.smoothBiteStrike) * blendFast;
    this.smoothInhale += ((isGustPlanted ? 1 : 0) - this.smoothInhale) * blendMed;
    this.smoothDistract += ((isDistracted ? 1 : 0) - this.smoothDistract) * blendMed;

    // Clip selection strictly aligned with physical ground motion:
    // - Road airborne strike OR planted Gust roar OR planted Decoy bat -> `attack`
    // - Road moving chase -> continuous `gallop` (zero pause-and-slide!)
    // - Farm creeping steps / Yule Lad / Door-stalled waiting -> `stalk`
    let desiredClip: SideClipId;
    if (inLeapAttackClip || isGustPlanted || (phase === 'road' && isDistracted)) {
      desiredClip = 'attack';
    } else if (phase === 'road' && !isRoadPlanted) {
      desiredClip = 'gallop';
    } else {
      desiredClip = 'stalk';
    }

    this.switchSideClip(desiredClip);

    const blendSpeed = desiredClip === 'attack' ? 13.0 : 8.5;
    this.clipBlend = Math.min(1.0, this.clipBlend + dt * blendSpeed);

    // Advance active clip frame strictly synchronized with physical state
    let nextFrame = this.activeFrameIdx;
    const isVisiblyMoving = movedDx > 0.0015;

    if (this.activeClip === 'attack') {
      if (isDistracted) {
        // Planted dead-still on snow batting playfully at the thrown pompom/sausage!
        const batWave = 0.5 + 0.5 * Math.sin(time * 7.5);
        nextFrame = lerpFrameIndex(6, 10, batWave);
      } else if (isGustPlanted) {
        // Planted dead-still roaring a howling snow gale!
        const roarWave = 0.5 + 0.5 * Math.sin(time * 9.0);
        nextFrame = lerpFrameIndex(9, 13, roarWave);
      } else if (isLeapTakeoff) {
        const u = 1 - atk.timer / 0.2;
        nextFrame = lerpFrameIndex(11, 13, u);
      } else if (isLeapAirborne) {
        const u = 1 - atk.timer / Math.max(0.05, atk.activeDuration);
        nextFrame = lerpFrameIndex(14, 19, u);
      } else {
        // Brief touchdown frames before resuming gallop
        const u = (atk.recoverDuration - atk.timer) / 0.16;
        nextFrame = lerpFrameIndex(20, 22, u);
      }
    } else if (this.activeClip === 'gallop') {
      // Locked strictly to horizontal world distance traveled (2 full bounds = 14.4 units)
      const loopWorldDist = 14.4 * targetScale;
      if (isVisiblyMoving) {
        this.gallopCycle = (this.gallopCycle + movedDx / loopWorldDist) % 1;
      }
      nextFrame =
        Math.floor(this.gallopCycle * CAT_GALLOP_META.frameCount) % CAT_GALLOP_META.frameCount;
    } else {
      // stalk: advances ONLY while physically stepping forward (Farm paw-step beats)
      const stalkLoopDist = 2.6 * targetScale; // ~1/4 cycle (5-6 frames) per 0.64u Farm paw-step!
      if (isVisiblyMoving || farmStepActive) {
        this.stalkCycle = (this.stalkCycle + movedDx / stalkLoopDist) % 1;
        nextFrame =
          Math.floor(this.stalkCycle * CAT_STALK_META.frameCount) % CAT_STALK_META.frameCount;
      } else {
        // Completely stopped -> hold current planted stalking stance (zero treadmill!)
        nextFrame =
          Math.floor(this.stalkCycle * CAT_STALK_META.frameCount) % CAT_STALK_META.frameCount;
      }
    }

    // Emit snow bursts strictly on moving paw-plant frame crossings
    const activeMeta = SIDE_META[this.activeClip];
    if (nextFrame !== this.activeFrameIdx) {
      if (isVisiblyMoving && activeMeta.pawPlantFrames.includes(nextFrame)) {
        pawEvents.push({
          worldX: this.smoothVisualX - 4.4 * targetScale,
          worldY: 0.12,
          worldZ: this.smoothVisualZ + 0.1
        });
      }
      this.activeFrameIdx = nextFrame;
    }

    // Push atlas uniforms
    if (this.clipBlend >= 0.999) {
      this.sideAtlasMat.uniforms.uAtlasA.value = this.sideTextures[this.activeClip];
      this.sideAtlasMat.uniforms.uColsA.value = activeMeta.cols;
      this.sideAtlasMat.uniforms.uRowsA.value = activeMeta.rows;
      this.sideAtlasMat.uniforms.uFrameA.value = this.activeFrameIdx;
      this.sideAtlasMat.uniforms.uClipBlend.value = 0.0;
    } else {
      this.sideAtlasMat.uniforms.uFrameA.value = this.prevClipFrame;
      this.sideAtlasMat.uniforms.uFrameB.value = this.activeFrameIdx;
      this.sideAtlasMat.uniforms.uClipBlend.value = this.clipBlend;
    }
    (this.sideAtlasMat.uniforms.uTint.value as THREE.Color).copy(this.tmpTintColor);

    const sideGlowMat = this.sideAttackGlow.material as THREE.MeshBasicMaterial;
    sideGlowMat.color.copy(this.liveGlowColor);
    sideGlowMat.opacity = this.attackGlowWeight * glowCap;
    this.sideAttackGlow.scale.setScalar(0.95 + this.attackGlowWeight * 0.16);

    // Cross-clip world scale & airborne leap accents
    const prevScale = SIDE_META[this.prevClip].worldScale;
    const nextScale = activeMeta.worldScale;
    const clipWorldScale = THREE.MathUtils.lerp(prevScale, nextScale, this.clipBlend);

    const pounceLeapY = isPounceActive
      ? Math.sin(
          Math.min(1, Math.max(0, 1 - atk.timer / Math.max(0.05, atk.activeDuration))) *
            Math.PI
        ) * 1.2
      : 0;

    const pivotX = -this.smoothSwipeStrike * 1.15 - this.smoothBiteStrike * 1.25;
    const breathPulse = isVisiblyMoving || inLeapAttackClip ? 0 : Math.sin(time * 3.0) * 0.015;
    const scaleX = clipWorldScale * (1.0 + this.smoothInhale * 0.055);
    const scaleY = clipWorldScale * (1.0 + this.smoothInhale * 0.045 + breathPulse);
    const rotZ = -this.smoothDistract * (0.025 + Math.sin(time * 7.5) * 0.015);

    this.sideVisualPivot.position.set(pivotX, pounceLeapY, 0);
    this.sideVisualPivot.scale.set(scaleX, scaleY, 1);
    this.sideVisualPivot.rotation.z = rotZ;

    // Pixel-locked amber eye flare smoothly interpolated across clip crossfades
    const [prevEyeX, prevEyeY] = this.getSideEyeLocal(this.prevClip, this.prevClipFrame);
    const [curEyeX, curEyeY] = this.getSideEyeLocal(this.activeClip, this.activeFrameIdx);
    const eyeLocalX = THREE.MathUtils.lerp(prevEyeX, curEyeX, this.clipBlend);
    const eyeLocalY = THREE.MathUtils.lerp(prevEyeY, curEyeY, this.clipBlend);

    this.eyeFlareL.position.set(eyeLocalX, eyeLocalY, 0.08);
    this.eyeLight.position.set(eyeLocalX, eyeLocalY + 0.2, 2.2);

    const flareScale =
      0.56 + cat.eyeFlare * 0.68 + (1 - leash) * 0.16 + Math.sin(time * 6.5) * 0.03;
    this.eyeFlareL.scale.setScalar(flareScale);
    (this.eyeFlareL.material as THREE.MeshBasicMaterial).color.copy(this.liveGlowColor);
    this.eyeLight.color.copy(this.liveGlowColor);
    this.eyeLight.intensity = 4.8 + cat.eyeFlare * 9.8 + (1 - leash) * 3.6 + this.attackGlowWeight * 3.5;

    // Update amber eye-trail ribbons (glowing streak behind eye during attacks or tight leash)
    const trailStrength = Math.min(
      1,
      cat.eyeFlare * 0.9 + (1 - leash) * 0.45 + (inLeapAttackClip ? 0.5 : 0)
    );
    for (let i = this.eyeTrailHistory.length - 1; i >= 1; i--) {
      const prev = this.eyeTrailHistory[i - 1];
      const cur = this.eyeTrailHistory[i];
      cur.x += (prev.x - cur.x) * Math.min(1, dt * 16);
      cur.y += (prev.y - cur.y) * Math.min(1, dt * 16);
    }
    this.eyeTrailHistory[0].x += (eyeLocalX - this.eyeTrailHistory[0].x) * Math.min(1, dt * 22);
    this.eyeTrailHistory[0].y += (eyeLocalY - this.eyeTrailHistory[0].y) * Math.min(1, dt * 22);

    for (let i = 0; i < this.eyeTrails.length; i++) {
      const mesh = this.eyeTrails[i];
      const pt = this.eyeTrailHistory[i];
      mesh.position.set(pt.x + (i + 1) * 0.42, pt.y + (i + 1) * 0.03, 0.06);
      const tMat = mesh.material as THREE.MeshBasicMaterial;
      tMat.color.copy(this.liveGlowColor);
      tMat.opacity = trailStrength * (0.46 - i * 0.13);
      mesh.scale.set(0.85 + trailStrength * 0.55, 0.7 + trailStrength * 0.3, 1);
    }

    // Sweeping dry-brush Gust wind-arcs lashing leftward during Gust telegraph & strike
    const gustActive = atk.type === 'gust' && (atk.stage === 'telegraph' || atk.stage === 'active');
    const gustStrength = gustActive ? (atk.stage === 'active' ? 1.0 : 0.42) : 0;
    for (let i = 0; i < this.gustArcs.length; i++) {
      const gMesh = this.gustArcs[i];
      const gMat = gMesh.material as THREE.MeshBasicMaterial;
      if (gustStrength > 0.01) {
        const sweep = (time * (2.8 + i * 0.8) + i * 0.5) % 1;
        gMesh.position.set(-4.0 - sweep * 11.5, 1.3 + i * 0.95 + Math.sin(time * 9 + i) * 0.2, 0.18);
        gMesh.scale.set(0.8 + sweep * 0.65, 0.75 + Math.sin(sweep * Math.PI) * 0.4, 1);
        gMat.opacity = Math.sin(sweep * Math.PI) * gustStrength * 0.62;
      } else {
        gMat.opacity = Math.max(0, gMat.opacity - dt * 4.5);
      }
    }

    // Soft snowy slate-blue shadow stretching ahead of the Cat without darkening the road
    const loomMat = this.loomingShadow.material as THREE.MeshBasicMaterial;
    const loomStretch = 0.8 + (1 - leash) * 0.45;
    this.loomingShadow.position.x = -3.8 - (1 - leash) * 1.6 + pivotX * 0.5;
    this.loomingShadow.scale.set(loomStretch * clipWorldScale, 0.95 + (1 - leash) * 0.18, 1);
    loomMat.opacity = (snapshot.phase === 'farm' ? 0.26 : 0.18 + (1 - leash) * 0.16) * Math.max(0.4, 1 - pounceLeapY * 0.35);

    // Ground shadow tracks airborne leap cleanly
    const leapAirFade = Math.max(0.45, 1.0 - pounceLeapY * 0.35);
    this.groundShadow.position.x = 0.2 + pivotX;
    this.groundShadow.scale.set(clipWorldScale * leapAirFade, 1.0, 1.0);
    (this.groundShadow.material as THREE.MeshBasicMaterial).opacity = 0.72 * leapAirFade;

    // Painterly dry-brush Claw Slash arc VFX during Swipe strike
    if (isSwipeStrike) {
      this.slashFlash = Math.min(1, this.slashFlash + dt * 12);
    } else {
      this.slashFlash = Math.max(0, this.slashFlash - dt * 6);
    }
    const slashMat = this.clawSlashMesh.material as THREE.MeshBasicMaterial;
    slashMat.opacity = this.slashFlash * 0.9;
    this.clawSlashMesh.position.set(-5.8, 1.9, 0.22);
    this.clawSlashMesh.rotation.z = 0.35 - this.slashFlash * 0.55;
    this.clawSlashMesh.scale.setScalar(0.85 + this.slashFlash * 0.32);

    // Pounce ground shadow telegraph
    const pShadowMat = this.pounceShadow.material as THREE.MeshBasicMaterial;
    if (atk.type === 'pounce' && (atk.stage === 'telegraph' || atk.stage === 'active')) {
      pShadowMat.opacity = atk.stage === 'active' ? 0.82 : 0.45 + Math.sin(time * 13) * 0.14;
      this.pounceShadow.position.x = -atk.pounceTargetX - this.root.position.x;
    } else {
      pShadowMat.opacity = 0;
    }

    return pawEvents;
  }
}
