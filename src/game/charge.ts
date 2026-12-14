import * as THREE from 'three/webgpu';
import { PALETTE } from '../config/palette';
import { makeHalo } from '../render/halo';
import { paintedPlane } from '../paint/brush';
import { tex } from '../paint/cache';
import { paintFarm, paintFence, paintMountains, paintSky, paintSnowTile } from '../paint/scenery';
import { paintCatFront, paintSiggaFront, SIGGA_FRONT, type SiggaFront } from '../paint/creatures';
import type { ControlFrame } from './controls';

/**
 * Midnight: the final charge. The camera looks back down the road; Sigga runs
 * toward it and the Cat charges after her, growing in the frame. Same counters
 * as the chase (eye flare = jump the swipe, jaws open = slide under the bite),
 * every attack telegraphed for at least 0.9 s.
 */

export type ChargeKind = 'swipe' | 'bite';
export type ChargeEvent =
  | { type: 'tele'; kind: ChargeKind; time: number }
  | { type: 'strike'; kind: ChargeKind }
  | { type: 'hit' }
  | { type: 'nearMiss' }
  | { type: 'jump' | 'slide' | 'land' }
  | { type: 'decoy' }
  | { type: 'door' }
  | { type: 'done' };

const TELE: Record<ChargeKind, number> = { swipe: 0.95, bite: 1.0 };
const STRIKE = 0.3;
const PLAN: Array<[ChargeKind, number]> = [
  ['swipe', 3.2],
  ['bite', 6.4],
  ['swipe', 9.4],
  ['bite', 12.2],
];
const DOOR_T = 14.8;
const END_T = 16.2;

export function createCharge() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.nightDeep);
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 500);

  const sky = paintedPlane(tex('sky', paintSky), 420, 90, 0.5, 0.5, { opaque: true });
  sky.position.set(0, 18, -170);
  const mt = tex('mountains', paintMountains, true).clone();
  mt.repeat.set(1.2, 1);
  mt.needsUpdate = true;
  const mountains = paintedPlane(mt, 460, 46, 0.5, 0);
  mountains.position.set(0, -10, -130);
  const roadTex = tex('snowtile', paintSnowTile, true).clone();
  roadTex.wrapT = THREE.RepeatWrapping;
  roadTex.repeat.set(4, 12);
  roadTex.needsUpdate = true;
  const road = paintedPlane(roadTex, 80, 240, 0.5, 0.5, { opaque: true });
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -100);
  scene.add(sky, mountains, road);

  // Roadside props that stream toward the camera.
  const props: THREE.Object3D[] = [];
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? 1 : -1;
    const fence = paintedPlane(tex(`fence${i % 3}`, () => paintFence(301 + (i % 3))), 2.6, 1.6, 0.5, 0);
    fence.position.set(side * 4.6, 0, -i * 9);
    fence.rotation.y = -side * 0.9;
    props.push(fence);
  }
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    const farm = paintedPlane(tex(`farm${i % 3}`, () => paintFarm(201 + (i % 3), i % 3 === 1)), 14, 8.4, 0.5, 0.06);
    farm.position.set(side * 16, 0, -i * 30);
    props.push(farm);
  }
  scene.add(...props);

  // The Cat, face on.
  const cat = new THREE.Group();
  const catClosed = paintedPlane(tex('catfront-0', () => paintCatFront(false)), 16, 12, 0.5, 0);
  const catOpen = paintedPlane(tex('catfront-1', () => paintCatFront(true)), 16, 12, 0.5, 0);
  catOpen.visible = false;
  cat.add(catClosed, catOpen);
  const eyes: Array<ReturnType<typeof makeHalo>> = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: PALETTE.catEye }));
    eye.scale.set(0.5, 0.3, 1);
    eye.rotation.z = side * -0.25;
    eye.position.set(side * 1.2, 5.55, 0.05);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(1, 16), new THREE.MeshBasicMaterial({ color: 0x120a02 }));
    pupil.scale.set(0.06, 0.26, 1);
    pupil.position.set(side * 1.2, 5.55, 0.06);
    const halo = makeHalo(PALETTE.catEye, 2.6, 0.6);
    halo.sprite.position.set(side * 1.2, 5.55, 0.3);
    cat.add(eye, pupil, halo.sprite);
    eyes.push(halo);
  }
  scene.add(cat);

  // Sigga, running at the camera.
  const sigga = new THREE.Group();
  const frames = new Map<string, THREE.Object3D>();
  for (const pom of [true, false])
    SIGGA_FRONT.forEach((f, i) => {
      const m = paintedPlane(tex(`siggafront-${f}-${pom}`, () => paintSiggaFront(f, 851 + i, pom)), 1.2, 1.8, 0.5, 0);
      m.visible = false;
      frames.set(`${f}|${pom}`, m);
      sigga.add(m);
    });
  sigga.position.set(0, 0, 2.5);
  scene.add(sigga);
  const swipeMesh = new THREE.Group();
  const clawMat = new THREE.MeshBasicMaterial({ color: PALETTE.furWhite, transparent: true, opacity: 0.9 });
  for (let k = 0; k < 3; k++) {
    const claw = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.12), clawMat);
    claw.position.y = 0.25 + k * 0.22;
    claw.rotation.z = 0.08;
    swipeMesh.add(claw);
  }
  swipeMesh.visible = false;
  swipeMesh.position.z = 2.6;
  scene.add(swipeMesh);

  const st = {
    t: 0,
    catZ: -70,
    y: 0,
    vy: 0,
    crouch: false,
    invulnT: 0,
    plan: [] as Array<{ kind: ChargeKind; at: number; done: boolean }>,
    attack: null as null | { kind: ChargeKind; t: number; struck: boolean; total: number },
    preTell: 0,
    pompom: true,
    decoyUsed: false,
    decoyT: 0,
    hitScale: 1,
    doorSaid: false,
    finished: false,
    shown: '',
  };

  const show = (f: SiggaFront) => {
    const key = `${f}|${st.pompom}`;
    if (key === st.shown) return;
    if (st.shown) frames.get(st.shown)!.visible = false;
    frames.get(key)!.visible = true;
    st.shown = key;
  };

  return {
    scene,
    camera,
    get t() {
      return st.t;
    },
    get attack() {
      return st.attack;
    },
    get y() {
      return st.y;
    },
    get eyeWorld() {
      return new THREE.Vector3(1.2, 5.55, st.catZ);
    },
    start(opts: { preTell: number; pompom: boolean; hitScale: number }) {
      Object.assign(st, { t: 0, catZ: -70, y: 0, vy: 0, crouch: false, invulnT: 0, attack: null, decoyUsed: false, decoyT: 0, doorSaid: false, finished: false });
      st.preTell = opts.preTell;
      st.pompom = opts.pompom;
      st.hitScale = opts.hitScale;
      st.plan = PLAN.map(([kind, at]) => ({ kind, at, done: false }));
    },
    resize(aspect: number) {
      camera.aspect = aspect;
      // Keep the road framed on narrow (portrait) screens.
      camera.fov = aspect < 1 ? 62 : 42;
      camera.updateProjectionMatrix();
    },
    /** A test autopilot: same rules a player learns. */
    botFrame(): ControlFrame {
      const held = { jump: false, down: false, decoy: false, burst: false, pause: false };
      const a = st.attack;
      if (a) {
        const u = a.t / (TELE[a.kind] + st.preTell);
        if (a.kind === 'swipe' && u > 0.86 && !a.struck) held.jump = true;
        if (a.kind === 'bite' && u > 0.6) held.down = true;
      }
      return { moveX: 0, held, pressed: { ...held }, anyPressed: false };
    },
    update(dt: number, f: ControlFrame): ChargeEvent[] {
      const ev: ChargeEvent[] = [];
      st.t += dt;
      st.invulnT = Math.max(0, st.invulnT - dt);

      // Sigga: jump and crouch-slide (held).
      const grounded = st.y <= 0;
      if (f.pressed.jump && grounded) {
        st.vy = 11.5;
        ev.push({ type: 'jump' });
      }
      if (f.pressed.down && grounded) ev.push({ type: 'slide' });
      st.crouch = f.held.down && st.y <= 0.05;
      st.vy -= 32 * dt;
      st.y = Math.max(0, st.y + st.vy * dt);
      if (st.y <= 0 && st.vy < 0) {
        if (!grounded) ev.push({ type: 'land' });
        st.vy = 0;
      }
      if (f.pressed.decoy && st.pompom && !st.decoyUsed && !st.attack) {
        st.decoyUsed = true;
        st.decoyT = 1.8;
        for (const p of st.plan) if (!p.done && p.at > st.t) p.at += 1.8;
        ev.push({ type: 'decoy' });
      }
      st.decoyT = Math.max(0, st.decoyT - dt);

      // The Cat closes in, then holds just behind her.
      const targetZ = st.t < DOOR_T ? -9.5 + Math.sin(st.t * 1.3) * 0.6 : -16;
      st.catZ += (targetZ - st.catZ) * Math.min(1, dt * (st.t < 3 ? 1.1 : 2.5));

      // Attacks.
      if (!st.attack) {
        const next = st.plan.find((p) => !p.done && st.t >= p.at);
        if (next) {
          next.done = true;
          st.attack = { kind: next.kind, t: 0, struck: false, total: TELE[next.kind] + st.preTell };
          ev.push({ type: 'tele', kind: next.kind, time: st.attack.total });
        }
      }
      let lunge = 0;
      let open = false;
      let flare = 0.6;
      swipeMesh.visible = false;
      const a = st.attack;
      if (a) {
        a.t += dt;
        const u = Math.min(1, a.t / a.total);
        if (a.kind === 'swipe') flare = 0.6 + u * 1.6;
        else open = u > 0.15;
        if (a.t >= a.total && !a.struck) {
          a.struck = true;
          ev.push({ type: 'strike', kind: a.kind });
        }
        if (a.struck) {
          const s = (a.t - a.total) / STRIKE;
          if (a.kind === 'swipe') {
            swipeMesh.visible = s < 1;
            swipeMesh.position.x = 8 - s * 16;
            flare = 2.2;
          } else {
            lunge = Math.sin(Math.min(1, s) * Math.PI) * 7;
            open = true;
          }
          // The moment it passes Sigga.
          if (s >= 0.5 && !(a as { judged?: boolean }).judged) {
            (a as { judged?: boolean }).judged = true;
            const safe = a.kind === 'swipe' ? st.y > 0.45 * st.hitScale : st.crouch;
            if (!safe && st.invulnT <= 0) {
              st.invulnT = 1;
              ev.push({ type: 'hit' });
            } else ev.push({ type: 'nearMiss' });
          }
          if (s >= 1.6) st.attack = null;
        }
      }
      if (st.t >= DOOR_T && !st.doorSaid) {
        st.doorSaid = true;
        ev.push({ type: 'door' });
      }
      if (st.t >= END_T && !st.finished) {
        st.finished = true;
        ev.push({ type: 'done' });
      }

      // Visuals.
      cat.position.set(Math.sin(st.t * 2.2) * 0.4, st.decoyT > 0 ? -0.6 : 0, st.catZ + lunge);
      catOpen.visible = open;
      catClosed.visible = !open;
      for (const e of eyes) e.strength.value = flare;
      const run = Math.floor(st.t * 9) % 2 ? 'run0' : 'run1';
      show(st.y > 0.05 ? 'jump' : st.crouch ? 'slide' : run);
      sigga.position.y = st.y;
      sigga.visible = !(st.invulnT > 0 && Math.floor(st.invulnT * 16) % 2 === 0);
      roadTex.offset.y = -st.t * 0.6;
      for (const p of props) {
        p.position.z += dt * 11;
        if (p.position.z > 14) p.position.z -= p.position.x * p.position.x > 100 ? 180 : 90;
      }
      camera.position.set(0, 2.3, 9.5);
      camera.lookAt(0, 2.6, -10);
      return ev;
    },
  };
}

export type Charge = ReturnType<typeof createCharge>;
