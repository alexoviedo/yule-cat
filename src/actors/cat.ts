import * as THREE from 'three/webgpu';
import {
  Fn, float, vec3, uv, color, mix, pow, max, dot, normalize, clamp, floor, smoothstep, length,
  normalWorld, normalView, positionViewDirection, positionLocal, normalLocal, positionView,
  mx_noise_float, Discard,
} from 'three/tsl';
import { paintedMaterial, glowMaterial, moonDir, fogColor, fogNear, fogFar } from '../render/materials';
import { makeHalo } from '../render/halo';
import { PALETTE } from '../config/palette';
import { MAX_FUR_SHELLS } from '../config/quality';
import { heightAt } from '../world/terrain';

/** The Cat animates "on twos": its pose only updates 12 times a second. */
const POSE_RATE = 12;

/**
 * One fur shell. Shells are copies of the body pushed out along the normal and
 * clipped by stroke-shaped noise, so the fur reads as dry-brush paint rather
 * than hair. Tips catch more of the cold rim light, like the reference image.
 */
function furShellMaterial(t: number, furLength: number, density: [number, number]) {
  const material = new THREE.MeshBasicNodeMaterial();
  const shellT = float(t);

  material.positionNode = positionLocal.add(normalLocal.mul(furLength * t));

  material.colorNode = Fn(() => {
    // Strands: noise stretched along the fur flow (the v direction runs head to tail).
    const coord = vec3(uv().x.mul(density[0]), uv().y.mul(density[1]), 0);
    const strand = mx_noise_float(coord).mul(0.5).add(0.5);
    const clump = mx_noise_float(vec3(uv().mul(9), 3)).mul(0.25);
    Discard(strand.add(clump).lessThan(shellT.mul(0.85).add(0.2)));

    const n = normalize(normalWorld);
    const light = floor(clamp(dot(n, moonDir).mul(0.5).add(0.5), 0, 0.999).mul(3)).div(2);
    const base = mix(color(new THREE.Color(PALETTE.catFur)), color(new THREE.Color(PALETTE.catFurLit)), light.mul(0.6).add(shellT.mul(0.15)));

    const facing = max(dot(normalView, positionViewDirection), 0);
    const fresnel = pow(float(1).sub(facing), 4);
    const rim = color(new THREE.Color(PALETTE.catRim)).mul(fresnel).mul(shellT.mul(1.6).add(0.15));

    const fog = smoothstep(fogNear, fogFar, length(positionView)).mul(0.35);
    return mix(base.add(rim), fogColor, fog);
  })();

  return material;
}

function furredPart(geometry: THREE.BufferGeometry, furLength: number, density: [number, number]) {
  const base = new THREE.Mesh(
    geometry,
    paintedMaterial({
      lit: PALETTE.catFurLit,
      shadow: PALETTE.catFur,
      rim: PALETTE.catRim,
      rimStrength: 1.4,
      rimPower: 3.5,
      bands: 3,
      strokeScale: 0.2,
      fogAmount: 0.35,
    }),
  );
  const shells: THREE.Mesh[] = [];
  for (let k = 1; k <= MAX_FUR_SHELLS; k++) {
    const shell = new THREE.Mesh(geometry, furShellMaterial(k / MAX_FUR_SHELLS, furLength, density));
    base.add(shell);
    shells.push(shell);
  }
  return { base, shells };
}

/**
 * The Yule Cat, as first seen on Night 1: a vast dark shape peering over the
 * ridge, lit only at its edges, with two lantern eyes.
 */
export function createCat() {
  const root = new THREE.Group();
  const x = -16;
  const z = -160;
  root.position.set(x, heightAt(x, z) - 2, z);
  root.scale.setScalar(1.45);

  // Body: an ellipsoid whose poles run head to tail, so fur streaks flow backward.
  const bodyGeo = new THREE.SphereGeometry(1, 48, 32);
  bodyGeo.rotateX(Math.PI / 2);
  const body = furredPart(bodyGeo, 0.07, [140, 26]);
  body.base.scale.set(20, 10, 16);
  body.base.position.set(0, 5, 0);
  root.add(body.base);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 9, 13);
  root.add(headPivot);

  const headGeo = new THREE.SphereGeometry(1, 40, 28);
  headGeo.rotateX(Math.PI / 2);
  const head = furredPart(headGeo, 0.09, [110, 22]);
  head.base.scale.set(8.8, 7.6, 7.8);
  headPivot.add(head.base);

  // Ears.
  const earMat = paintedMaterial({ lit: PALETTE.catFurLit, shadow: PALETTE.catFur, rim: PALETTE.catRim, rimStrength: 1.6, rimPower: 2, fogAmount: 0.35 });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(2.6, 5.2, 4), earMat);
    ear.position.set(side * 4.8, 7.2, -0.5);
    ear.rotation.set(-0.15, side * 0.4, side * -0.32);
    headPivot.add(ear);
  }

  // Lantern eyes, with slit pupils and soft halos.
  const eyeMat = glowMaterial(PALETTE.catEye, 4);
  const pupilMat = glowMaterial(0x120a02, 1);
  const eyes: THREE.Group[] = [];
  const halos: Array<ReturnType<typeof makeHalo>> = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 3.3, 1.3, 7.1);
    eye.rotation.y = side * 0.32;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1.25, 20, 14), eyeMat);
    ball.scale.set(1.2, 0.8, 0.5);
    eye.add(ball);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), pupilMat);
    pupil.scale.set(0.16, 0.85, 0.2);
    pupil.position.z = 0.55;
    eye.add(pupil);
    headPivot.add(eye);
    eyes.push(eye);

    const halo = makeHalo(PALETTE.catEye, 11, 0.55);
    halo.sprite.position.copy(eye.position).add(new THREE.Vector3(0, 0, 1));
    headPivot.add(halo.sprite);
    halos.push(halo);
  }

  const state = { poseClock: 0, time: 0, nextBlink: 3.5, blinkUntil: 0 };
  const toTarget = new THREE.Vector3();

  return {
    root,
    /** Shows `count` shells, spread evenly through the fur depth. */
    setFurShells(count: number) {
      const visible = new Set<number>();
      for (let j = 1; j <= count; j++) visible.add(Math.round((j * MAX_FUR_SHELLS) / count) - 1);
      for (const part of [body, head]) {
        part.shells.forEach((shell, i) => {
          shell.visible = visible.has(i);
        });
      }
    },
    update(dt: number, target: THREE.Vector3) {
      state.time += dt;
      state.poseClock += dt;
      if (state.poseClock < 1 / POSE_RATE) return;
      state.poseClock %= 1 / POSE_RATE;
      const t = state.time;

      // Breathing.
      const breath = Math.sin(t * 0.9) * 0.025;
      body.base.scale.set(20, 10 * (1 + breath), 16);

      // The head slowly tracks Sigga.
      toTarget.copy(target).sub(root.position);
      const yaw = THREE.MathUtils.clamp(Math.atan2(toTarget.x, toTarget.z), -0.6, 0.6);
      headPivot.rotation.y += (yaw - headPivot.rotation.y) * 0.08;
      headPivot.rotation.x = Math.sin(t * 0.37) * 0.05 + 0.08;

      // Blink.
      if (t > state.nextBlink) {
        state.blinkUntil = t + 0.16;
        state.nextBlink = t + 3 + Math.random() * 5;
      }
      const closed = t < state.blinkUntil;
      for (const eye of eyes) eye.scale.y = closed ? 0.08 : 1;
      for (const halo of halos) halo.strength.value = closed ? 0.05 : 0.5 + Math.sin(t * 2.1) * 0.06;
    },
  };
}
