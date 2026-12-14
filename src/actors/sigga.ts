import * as THREE from 'three/webgpu';
import { paintedMaterial } from '../render/materials';
import { PALETTE } from '../config/palette';
import { heightAt } from '../world/terrain';

const WALK_SPEED = 3.4; // m/s
const TURN_RATE = 10; // how fast she turns to face her movement

/**
 * Sigga, placeholder body. Her red cap is the shot's guaranteed warm accent,
 * so it gets a brighter lit colour and a stronger rim than anything near it.
 */
export function createSigga() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const woolMat = paintedMaterial({ lit: PALETTE.wool, shadow: PALETTE.woolShadow, rim: PALETTE.frost, rimStrength: 0.45, strokeScale: 6 });
  const skinMat = paintedMaterial({ lit: PALETTE.skin, shadow: PALETTE.skinShadow, rim: PALETTE.frost, rimStrength: 0.3 });
  const capMat = paintedMaterial({ lit: 0xff4a3a, shadow: PALETTE.capRed, rim: 0xffd2b0, rimStrength: 0.5, bands: 2, strokeScale: 8 });
  const pomMat = paintedMaterial({ lit: PALETTE.snowLit, shadow: PALETTE.frost, rimStrength: 0.2 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.55, 6, 12), woolMat);
  torso.position.y = 0.72;
  torso.scale.set(1, 1, 0.85);
  body.add(torso);

  // A simple skirt/coat flare so the silhouette reads as a child in wool, not a pill.
  const coat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 12, 1, true), woolMat);
  coat.position.y = 0.42;
  body.add(coat);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), skinMat);
  head.position.y = 1.36;
  body.add(head);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 14), capMat);
  cap.position.set(0, 1.62, -0.05);
  cap.rotation.x = -0.35;
  body.add(cap);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), pomMat);
  pom.position.set(0, 1.84, -0.15);
  body.add(pom);

  const state = {
    velocity: new THREE.Vector3(),
    heading: Math.PI, // facing -z, toward the farm
    walkPhase: 0,
  };
  root.rotation.y = state.heading;

  const tmp = new THREE.Vector3();

  return {
    root,
    /** Moves Sigga. `move` is in camera space: x = right, y = forward, each -1..1. */
    update(dt: number, move: THREE.Vector2, cameraYaw: number) {
      const forward = tmp.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
      const right = new THREE.Vector3(-forward.z, 0, forward.x);
      const desired = new THREE.Vector3()
        .addScaledVector(forward, move.y)
        .addScaledVector(right, move.x);
      const amount = Math.min(desired.length(), 1);

      state.velocity.lerp(desired.normalize().multiplyScalar(amount * WALK_SPEED), 1 - Math.exp(-dt * 8));
      root.position.addScaledVector(state.velocity, dt);
      root.position.y = heightAt(root.position.x, root.position.z);

      const speed = state.velocity.length();
      if (speed > 0.2) {
        const targetHeading = Math.atan2(state.velocity.x, state.velocity.z);
        let delta = targetHeading - state.heading;
        delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        state.heading += delta * Math.min(1, dt * TURN_RATE);
        root.rotation.y = state.heading;
      }

      // Trudging bob through the snow.
      state.walkPhase += dt * speed * 2.6;
      body.position.y = Math.abs(Math.sin(state.walkPhase)) * 0.06 * Math.min(speed / WALK_SPEED, 1);
      body.rotation.z = Math.sin(state.walkPhase) * 0.04 * Math.min(speed / WALK_SPEED, 1);
    },
  };
}
