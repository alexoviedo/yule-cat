import * as THREE from 'three';
import type { SimulationSnapshot } from '../types';

/**
 * Rock-steady cinematic 2.5D camera rig — ZERO continuous wobble or pitch jitter!
 * Coordinates match our right-to-left chase orientation (worldX = -player.x):
 * - Road: Sigga runs LEFT in the left third (~37% from left); colossal Cat chases BEHIND her on the right!
 * - Farm: Smooth dolly-in toward the snowy farmhouse on the left, waiting child, and Cat approaching from the right!
 * - Midnight: Dramatic perspective shift into the blizzard as the front-facing Cat rushes toward the camera!
 */
export class CameraRig {
  private readonly targetPos = new THREE.Vector3(0, 3.1, 11.1);
  private readonly targetLook = new THREE.Vector3(0, 3.1, -3.5);
  private readonly currentLook = new THREE.Vector3(0, 3.1, -3.5);
  private shakeIntensity = 0;
  private initialized = false;
  private prevPhase: string = 'hub';
  private windowPushTimer = 0;
  private victorySweepTimer = 0;
  private smoothRoll = 0;

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.75, this.shakeIntensity + amount);
  }

  public update(
    camera: THREE.PerspectiveCamera,
    snapshot: SimulationSnapshot,
    dt: number,
    time: number
  ): void {
    const playerWorldX = -snapshot.player.x;
    const py = snapshot.player.y;
    const leash = snapshot.cat.leash;
    const aspect = camera.aspect || 1.777;
    const isPortrait = aspect < 1.1;
    // Maintain readable horizontal breadth on tall portrait mobile screens without exposing sky/ground edges
    const portraitFovAdd = isPortrait ? Math.min(26, (1.1 - aspect) * 38) : 0;
    const portraitZPull = isPortrait ? Math.min(4.2, (1.1 - aspect) * 6.0) : 0;

    // Detect cinematic phase transitions
    if (this.prevPhase !== snapshot.phase) {
      if (this.prevPhase === 'hub' && snapshot.phase === 'road') {
        // Through-the-window push out into the snowy valley
        this.windowPushTimer = 0.78;
        camera.position.set(playerWorldX + 0.8, 3.35, 8.2);
        this.currentLook.set(playerWorldX + 0.8, 3.1, 0);
        camera.fov = 34;
      } else if (snapshot.phase === 'victory') {
        this.victorySweepTimer = 0;
      }
      this.prevPhase = snapshot.phase;
    }

    if (this.windowPushTimer > 0) {
      this.windowPushTimer = Math.max(0, this.windowPushTimer - dt);
    }

    let desiredFov = 45;
    let desiredRoll = 0;

    if (snapshot.phase === 'hub') {
      // On narrow portrait screens, frame the frosty window with the Yule Cat centered cleanly in the open upper sky
      this.targetPos.set(isPortrait ? 0.65 : 0, 3.1, 11.1);
      this.targetLook.set(isPortrait ? 0.65 : 0, 3.1, -3.5);
      desiredFov = 42;
    } else if (snapshot.phase === 'road') {
      // Camera centered slightly RIGHT of Sigga (playerWorldX + 1.4) at z = 16.6:
      // -> Gives Sigga crisp obstacle lookahead on the left while colossal Cat fills the right half!
      const camY = 3.15 + py * 0.05;
      this.targetPos.set(playerWorldX + 1.4, camY, 16.6 - (1 - leash) * 0.9 + portraitZPull);
      this.targetLook.set(playerWorldX + 1.4, camY - 0.18, 0);
      desiredFov = 46 + (1 - leash) * 2.5 + portraitFovAdd + (snapshot.player.sprintTimer > 0 ? 2.2 : 0);
      if (snapshot.player.sliding) desiredRoll = 0.018;
      else if (!snapshot.player.grounded) desiredRoll = -0.012;
    } else if (snapshot.phase === 'farm') {
      // Frames farmhouse & waiting child on the left, Sigga at the door, and Cat approaching from the right!
      const pawFrac = snapshot.farm
        ? snapshot.farm.pawPrints / snapshot.farm.maxPawPrints
        : 0;
      this.targetPos.set(
        playerWorldX + (isPortrait ? 0.9 : 0.6),
        isPortrait ? 2.65 : 2.75,
        11.2 - pawFrac * 1.0 + portraitZPull * 1.7
      );
      this.targetLook.set(playerWorldX + (isPortrait ? 0.7 : 0.1), isPortrait ? 1.95 : 2.55, 0);
      desiredFov = 40 + portraitFovAdd;
    } else if (snapshot.phase === 'yule_lad') {
      this.targetPos.set(playerWorldX - 1.4, 2.55, 9.8 + portraitZPull);
      this.targetLook.set(playerWorldX - 1.8, isPortrait ? 1.8 : 2.4, 0);
      desiredFov = 40 + portraitFovAdd;
    } else if (snapshot.phase === 'midnight') {
      // Head-on Z-axis Midnight Charge corridor! Camera pitched down so ground up to z=+5.95 is visible,
      // giving ~1.65s of full-body obstacle sightline ahead of Sigga (at z=-2.2) while the Cat charges behind her!
      this.targetPos.set(0, 3.85 + py * 0.05, 11.6 + portraitZPull * 0.45);
      this.targetLook.set(0, 1.05, -6.0);
      desiredFov = 50 + (1 - leash) * 3.5 + portraitFovAdd * 0.7 + (snapshot.player.sprintTimer > 0 ? 2.2 : 0);
      if (snapshot.player.sliding) desiredRoll = 0.015;
    } else if (snapshot.phase === 'victory') {
      // Smooth upward sweep toward the glowing sanctuary church steeple & golden doorway!
      this.victorySweepTimer = Math.min(1, this.victorySweepTimer + dt * 0.65);
      const sweepEase = 1 - Math.pow(1 - this.victorySweepTimer, 3);
      this.targetPos.set(
        playerWorldX - 2.6,
        2.75 + sweepEase * 0.65,
        14.6 - sweepEase * 0.9 + portraitZPull * 1.15
      );
      this.targetLook.set(
        playerWorldX - 5.2,
        (isPortrait ? 2.1 : 2.9) + sweepEase * 0.55,
        -1.8
      );
      desiredFov = 42 + portraitFovAdd * 0.85;
    }

    if (!this.initialized) {
      camera.position.copy(this.targetPos);
      this.currentLook.copy(this.targetLook);
      this.initialized = true;
    } else {
      // Track X crisply on Road so parallax & player stay rock-steady, smooth transitions between phases
      const smoothX = 1 - Math.exp(-dt * (snapshot.phase === 'road' ? 14.0 : 5.5));
      const smoothYZ = 1 - Math.exp(-dt * (this.windowPushTimer > 0 ? 3.8 : 5.5));
      camera.position.x += (this.targetPos.x - camera.position.x) * smoothX;
      camera.position.y += (this.targetPos.y - camera.position.y) * smoothYZ;
      camera.position.z += (this.targetPos.z - camera.position.z) * smoothYZ;

      this.currentLook.x += (this.targetLook.x - this.currentLook.x) * smoothX;
      this.currentLook.y += (this.targetLook.y - this.currentLook.y) * smoothYZ;
      this.currentLook.z += (this.targetLook.z - this.currentLook.z) * smoothYZ;
    }

    // Crisp, short-lived impact shake ONLY on hits/slams (zero constant tremor!)
    if (this.shakeIntensity > 0.005) {
      camera.position.x += Math.sin(time * 48) * this.shakeIntensity * 0.16;
      camera.position.y += Math.cos(time * 55) * this.shakeIntensity * 0.12;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.8);
    } else {
      this.shakeIntensity = 0;
    }

    camera.fov += (desiredFov - camera.fov) * Math.min(1, dt * 4.5);
    camera.updateProjectionMatrix();
    camera.lookAt(this.currentLook);

    // Subtle damped chase lean on jump/slide
    this.smoothRoll += (desiredRoll - this.smoothRoll) * Math.min(1, dt * 7.5);
    camera.rotation.z += this.smoothRoll;
  }
}
