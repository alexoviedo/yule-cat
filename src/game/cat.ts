import * as THREE from 'three/webgpu';
import { PALETTE } from '../config/palette';
import { makeHalo } from '../render/halo';
import { RUN_SPEED, HIDE, type AttackKind, type Phase } from './level';
import type { Player } from './player';

/** Telegraph (wind-up) and strike durations, in seconds. Tuning these is tuning the fun. */
export const TELE: Record<AttackKind, number> = { swipe: 0.75, bite: 0.85, pounce: 0.9, gust: 1.0 };
const STRIKE: Record<AttackKind, number> = { swipe: 0.25, bite: 0.3, pounce: 0.5, gust: 2.2 };
const RECOVER: Record<AttackKind, number> = { swipe: 0.35, bite: 0.45, pounce: 0.8, gust: 0.35 };

const SWIPE_REACH = 11;
const POSE_RATE = 12; // the Cat animates "on twos"

type Mode = 'offstage' | 'chase' | 'tele' | 'strike' | 'recover' | 'decoy' | 'search' | 'leave';

export type CatEvent =
  | { type: 'tele'; kind: AttackKind }
  | { type: 'strike'; kind: AttackKind }
  | { type: 'hit'; knock: number }
  | { type: 'nearMiss'; kind: AttackKind }
  | { type: 'land' }
  | { type: 'decoy' }
  | { type: 'decoyDone' }
  | { type: 'spotted' }
  | { type: 'lost' }
  | { type: 'resume' };

interface Attack {
  kind: AttackKind;
  t: number;
  target: number;
  startD: number;
  hit: boolean;
  near: boolean;
  bracedTime: number;
}

const mat = (c: number, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });

function ellipse(rx: number, ry: number, material: THREE.Material) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 40), material);
  m.scale.set(rx, ry, 1);
  return m;
}

function triangle(points: [number, number][], material: THREE.Material) {
  const s = new THREE.Shape();
  s.moveTo(...points[0]);
  for (const p of points.slice(1)) s.lineTo(...p);
  s.closePath();
  return new THREE.Mesh(new THREE.ShapeGeometry(s), material);
}

/**
 * The Yule Cat, chase-prototype version: flat shapes in the reference
 * composition (head and paw at the front, body trailing away as streaks).
 * Front of the Cat is at local x = 0; the body extends toward +x (screen right).
 */
export class Cat {
  d = -30;
  mode: Mode = 'offstage';
  attack: Attack | null = null;
  nextAttackIn = 2;
  modeT = 0;
  private lastKinds: AttackKind[] = [];
  private searchT = 0;
  private heardT = 0;
  private poseClock = 0;
  private time = 0;
  /** Where the search beam is pointing (distance), or null. */
  beamD: number | null = null;
  /** Pounce landing spot while telegraphing/leaping. */
  pounceTarget: number | null = null;

  readonly root = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private paw = new THREE.Group();
  private ears: THREE.Mesh[] = [];
  private eye: THREE.Group;
  private eyeHalo: ReturnType<typeof makeHalo>;
  private streaks: THREE.Mesh[] = [];
  private streakBaseY: number[] = [];
  readonly shadow: THREE.Mesh;
  readonly beam: THREE.Group;

  constructor() {
    const fur = mat(PALETTE.catFur);
    const furLit = mat(PALETTE.catFurLit);
    const rim = mat(PALETTE.catRim, 0.55);
    const muzzle = mat(0x8fa6c8);

    // Body: overlapping dark masses that break into streaks toward the tail.
    const masses: Array<[number, number, number, number]> = [
      [7, 3.4, 5.2, 3.6],
      [11.5, 3.8, 5.4, 3.3],
      [16, 4.2, 4.8, 2.8],
    ];
    for (const [x, y, rx, ry] of masses) {
      const r = ellipse(rx + 0.25, ry + 0.25, rim);
      r.position.set(x, y + 0.1, -0.05);
      const m = ellipse(rx, ry, fur);
      m.position.set(x, y, 0);
      this.bodyGroup.add(r, m);
    }
    for (let i = 0; i < 14; i++) {
      const len = 5 + (i % 4) * 2.2;
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.35 + (i % 3) * 0.2), i % 3 === 0 ? furLit : fur);
      streak.position.set(14 + (i % 5) * 2.6 + len / 2, 1.5 + (i * 0.47) % 5.5, -0.1);
      streak.rotation.z = 0.12 - (i % 4) * 0.05;
      this.streaks.push(streak);
      this.streakBaseY.push(streak.position.y);
      this.bodyGroup.add(streak);
    }
    // Hind leg mass and front leg.
    const leg = ellipse(1.3, 2.6, fur);
    leg.position.set(4.2, 1.8, 0.05);
    this.bodyGroup.add(leg);
    this.root.add(this.bodyGroup);

    // Head.
    this.head.position.set(3.3, 5.2, 0.2);
    const headRim = ellipse(3.35, 3.0, rim);
    headRim.position.set(0.1, 0.12, -0.05);
    const skull = ellipse(3.1, 2.75, furLit);
    const cheek = ellipse(1.6, 1.25, muzzle);
    cheek.position.set(-1.9, -0.9, 0.05);
    this.head.add(headRim, skull, cheek);
    const earL = triangle([[-2.4, 1.6], [-1.1, 4.4], [-0.2, 2.2]], furLit);
    const earR = triangle([[0.4, 2.3], [1.8, 4.7], [2.7, 1.7]], fur);
    this.ears = [earL, earR];
    this.head.add(earL, earR);

    // Lantern eye with slit pupil.
    this.eye = new THREE.Group();
    this.eye.position.set(-1.25, 0.55, 0.1);
    const eyeBall = ellipse(0.62, 0.42, new THREE.MeshBasicMaterial({ color: PALETTE.catEye }));
    const pupil = ellipse(0.08, 0.36, mat(0x120a02));
    pupil.position.z = 0.01;
    this.eye.add(eyeBall, pupil);
    this.eyeHalo = makeHalo(PALETTE.catEye, 3.2, 0.7);
    this.eyeHalo.sprite.position.set(0, 0, 0.2);
    this.eye.add(this.eyeHalo.sprite);
    this.head.add(this.eye);

    // Jaw: pivots at the back of the mouth and opens downward at the front.
    this.jaw.position.set(-0.6, -1.5, 0.08);
    const mouth = ellipse(1.6, 0.55, mat(0x5a1424));
    mouth.position.set(-1.3, 0.25, -0.01);
    const jawBone = ellipse(1.8, 0.6, fur);
    jawBone.position.set(-1.4, -0.25, 0);
    this.jaw.add(mouth, jawBone);
    for (let i = 0; i < 4; i++) {
      const tooth = triangle([[0, 0], [0.12, -0.32], [0.24, 0]], mat(0xeef4ff));
      tooth.position.set(-2.6 + i * 0.55, 0.62, 0.02);
      this.jaw.add(tooth);
    }
    this.head.add(this.jaw);
    this.root.add(this.head);

    // Front paw: the swipe weapon.
    this.paw.position.set(0.8, 0.9, 0.3);
    const pawRim = ellipse(1.55, 0.95, rim);
    pawRim.position.z = -0.02;
    this.paw.add(pawRim, ellipse(1.4, 0.82, furLit));
    for (let i = 0; i < 3; i++) {
      const claw = triangle([[0, 0], [-0.45, -0.15], [0, -0.3]], mat(0xeef4ff));
      claw.position.set(-1.25, 0.25 - i * 0.28, 0.02);
      this.paw.add(claw);
    }
    this.root.add(this.paw);

    this.root.position.z = -1.6;

    // Pounce landing marker.
    this.shadow = ellipse(2.8, 0.45, mat(0x0a1430, 0.55));
    this.shadow.rotation.x = 0;
    this.shadow.visible = false;

    // Search beam: a pool of amber light on the snow plus a faint cone.
    this.beam = new THREE.Group();
    const pool = makeHalo(PALETTE.catEye, 5.5, 0.55);
    pool.sprite.scale.set(5.5, 1.6, 1);
    this.beam.add(pool.sprite);
    this.beam.visible = false;
  }

  get gustActive(): boolean {
    return this.mode === 'strike' && this.attack?.kind === 'gust';
  }

  get inhaling(): boolean {
    return this.mode === 'tele' && this.attack?.kind === 'gust';
  }

  enterChase(d: number) {
    this.d = d;
    this.mode = 'chase';
    this.attack = null;
    this.nextAttackIn = 2.2;
    this.root.visible = true;
    this.beamD = null;
    this.beam.visible = false;
    this.pounceTarget = null;
    this.shadow.visible = false;
  }

  enterSearch(playerD: number) {
    this.d = playerD - 20;
    this.mode = 'search';
    this.attack = null;
    this.searchT = 0;
    this.heardT = 0;
    this.pounceTarget = null;
    this.shadow.visible = false;
  }

  private chooseAttack(phase: Phase): AttackKind {
    const options = phase.attacks.filter((k) => !(this.lastKinds.length >= 2 && this.lastKinds.every((l) => l === k)));
    const kind = options[Math.floor(Math.random() * options.length)];
    this.lastKinds = [...this.lastKinds.slice(-1), kind];
    return kind;
  }

  update(dt: number, player: Player, phase: Phase, decoyD: number | null): CatEvent[] {
    const ev: CatEvent[] = [];
    this.time += dt;
    this.modeT += dt;
    const gap = player.d - this.d;

    switch (this.mode) {
      case 'offstage':
        break;

      case 'chase':
      case 'recover': {
        // The leash: hold a set distance behind Sigga, close fast after her mistakes.
        let v = phase.catSpeed + 0.6 * (gap - phase.leash);
        if (this.mode === 'recover') v *= 0.6;
        if (gap < 2) v = Math.min(v, Math.max(player.vx, 0) + 2);
        v = Math.max(0, Math.min(RUN_SPEED + 4, v));
        this.d += v * dt;

        if (this.mode === 'recover' && this.attack && this.modeT >= RECOVER[this.attack.kind]) {
          this.mode = 'chase';
          this.attack = null;
          this.modeT = 0;
        }
        if (this.mode === 'chase') {
          this.nextAttackIn -= dt;
          if (this.nextAttackIn <= 0 && gap < 14 && gap > 1.5 && !player.hidden) {
            const kind = this.chooseAttack(phase);
            this.attack = { kind, t: 0, target: player.d, startD: this.d, hit: false, near: false, bracedTime: 0 };
            this.mode = 'tele';
            this.modeT = 0;
            ev.push({ type: 'tele', kind });
          }
        }
        break;
      }

      case 'tele': {
        const a = this.attack!;
        const slow = a.kind === 'pounce' || a.kind === 'gust' ? 0.45 : 0.95;
        if (gap > 2.5) this.d += phase.catSpeed * slow * dt;
        if (a.kind === 'pounce') {
          a.target = player.d; // the landing spot follows Sigga, then locks
          this.pounceTarget = a.target;
        }
        if (this.modeT >= TELE[a.kind]) {
          this.mode = 'strike';
          this.modeT = 0;
          a.startD = this.d;
          ev.push({ type: 'strike', kind: a.kind });
        }
        break;
      }

      case 'strike': {
        const a = this.attack!;
        const u = Math.min(1, this.modeT / STRIKE[a.kind]);
        const pTop = player.y + player.height;

        if (a.kind === 'swipe') {
          const reach = SWIPE_REACH * u;
          const inReach = gap >= -1 && gap <= reach + 0.6;
          if (inReach && !a.hit) {
            if (player.y < 1.0 && !player.invulnerable && !player.hidden) {
              a.hit = true;
              ev.push({ type: 'hit', knock: -4 });
            } else if (!a.near && gap <= SWIPE_REACH) {
              a.near = true;
            }
          }
          this.d += phase.catSpeed * 0.5 * dt;
        } else if (a.kind === 'bite') {
          this.d = a.startD + 6 * u;
          const g = player.d - this.d;
          if (g >= -1 && g <= 2.6 && !a.hit) {
            if (pTop > 0.75 && player.y < 3.5 && !player.invulnerable && !player.hidden) {
              a.hit = true;
              ev.push({ type: 'hit', knock: -3 });
            } else {
              a.near = true;
            }
          }
        } else if (a.kind === 'pounce') {
          this.d = a.startD + (a.target - a.startD) * u;
          this.root.position.y = Math.sin(Math.PI * u) * 5;
          if (u >= 1 && !a.hit) {
            ev.push({ type: 'land' });
            const dist = Math.abs(player.d - a.target);
            if (dist < 2.8 && player.y < 1.6 && !player.invulnerable && !player.hidden) {
              a.hit = true;
              ev.push({ type: 'hit', knock: 4 });
            } else if (dist < 5.5) {
              a.near = true;
            }
          }
        } else if (a.kind === 'gust') {
          if (player.braced) a.bracedTime += dt;
        }

        // Contact: running into the Cat's face hurts.
        if (a.kind !== 'pounce' && player.d - this.d < 0.8 && !player.invulnerable && !player.hidden && !a.hit) {
          a.hit = true;
          ev.push({ type: 'hit', knock: 3 });
        }

        if (this.modeT >= STRIKE[a.kind]) {
          if (a.kind === 'gust' && a.bracedTime > 1.4 && gap < 12) a.near = true;
          if (a.near && !a.hit) ev.push({ type: 'nearMiss', kind: a.kind });
          this.root.position.y = 0;
          this.pounceTarget = null;
          this.mode = 'recover';
          this.modeT = 0;
          const [lo, hi] = phase.interval;
          this.nextAttackIn = lo + Math.random() * (hi - lo);
        }
        break;
      }

      case 'decoy':
        if (this.modeT > 2.6) {
          this.mode = 'chase';
          this.modeT = 0;
          this.nextAttackIn = 1.2;
          ev.push({ type: 'decoyDone' });
        }
        break;

      case 'search': {
        this.searchT += dt;
        this.d += 4.2 * dt;
        this.beamD = this.d + 11 + 7 * Math.sin(this.searchT * 1.6);
        const visible = !player.hidden && Math.abs(player.d - this.beamD) < 2.4;
        const breathing = player.hidden && Math.abs(player.hayD - this.beamD) < 2.4 && !player.holdingBreath;
        this.heardT = breathing ? this.heardT + dt : 0;
        if (visible || this.heardT > 0.35 || player.d > HIDE.end) {
          this.enterChase(player.d - 9);
          ev.push({ type: 'spotted' });
        } else if (this.d > HIDE.hay[1] + 3) {
          this.mode = 'leave';
          this.modeT = 0;
          this.beamD = null;
          ev.push({ type: 'lost' });
        }
        break;
      }

      case 'leave':
        this.d -= 3 * dt;
        if (this.modeT > 2.5) {
          this.enterChase(player.d - 24);
          ev.push({ type: 'resume' });
        }
        break;
    }

    // Contact damage while simply chasing.
    if ((this.mode === 'chase' || this.mode === 'tele') && player.d - this.d < 0.8 && !player.invulnerable && !player.hidden) {
      ev.push({ type: 'hit', knock: 3 });
      this.d -= 3;
    }

    // The pompom decoy: a cat cannot resist it.
    if (decoyD !== null && (this.mode === 'chase' || this.mode === 'tele' || this.mode === 'recover') && this.d >= decoyD - 1.5) {
      this.mode = 'decoy';
      this.modeT = 0;
      this.attack = null;
      this.pounceTarget = null;
      this.root.position.y = 0;
      ev.push({ type: 'decoy' });
    }

    this.updateVisual(dt);
    return ev;
  }

  private updateVisual(dt: number) {
    this.root.position.x = -this.d;
    this.root.visible = this.mode !== 'offstage';

    this.shadow.visible = this.pounceTarget !== null;
    if (this.pounceTarget !== null) {
      this.shadow.position.set(-this.pounceTarget, 0.04, 0.2);
      const grow = this.mode === 'tele' ? Math.min(1, this.modeT / TELE.pounce) : 1;
      this.shadow.scale.set(2.8 * (0.4 + 0.6 * grow), 0.45 * (0.4 + 0.6 * grow), 1);
    }

    this.beam.visible = this.beamD !== null;
    if (this.beamD !== null) this.beam.position.set(-this.beamD, 0.25, 0.6);

    // Pose updates only 12 times a second: the Cat animates "on twos".
    this.poseClock += dt;
    if (this.poseClock < 1 / POSE_RATE) return;
    this.poseClock %= 1 / POSE_RATE;
    const t = this.time;

    // Defaults.
    let eyeScale = 1;
    let halo = 0.7 + Math.sin(t * 2) * 0.08;
    let jawOpen = 0.04;
    let headTilt = Math.sin(t * 1.3) * 0.03;
    let earFlat = 0;
    let coil = 1;
    let pawX = 0.8;
    let pawY = 0.9 + Math.abs(Math.sin(t * 6)) * 0.4 * (this.mode === 'chase' ? 1 : 0);

    const a = this.attack;
    const teleU = a ? Math.min(1, this.modeT / TELE[a.kind]) : 0;
    const strikeU = a ? Math.min(1, this.modeT / STRIKE[a.kind]) : 0;

    if (this.mode === 'tele' && a) {
      if (a.kind === 'swipe') {
        eyeScale = 1 + teleU * 0.8;
        halo = 0.8 + teleU * 2.4;
        pawY = 0.9 + teleU * 2.2;
        pawX = 1.8;
      } else if (a.kind === 'bite') {
        jawOpen = teleU * 0.65;
        headTilt = -teleU * 0.18;
        halo = 1.2;
      } else if (a.kind === 'pounce') {
        coil = 1 - teleU * 0.18;
        earFlat = teleU;
        halo = 1.4;
      } else if (a.kind === 'gust') {
        headTilt = -teleU * 0.3;
        jawOpen = teleU * 0.3;
      }
    } else if (this.mode === 'strike' && a) {
      if (a.kind === 'swipe') {
        pawX = 0.8 - SWIPE_REACH * strikeU;
        pawY = 0.7;
        eyeScale = 1.6;
        halo = 2.8;
      } else if (a.kind === 'bite') {
        jawOpen = 0.65 * (1 - strikeU) + 0.05;
        headTilt = 0.12;
      } else if (a.kind === 'pounce') {
        earFlat = 1;
        pawX = -1.5;
        pawY = 1.6;
      } else if (a.kind === 'gust') {
        jawOpen = 0.5;
        headTilt = -0.1;
      }
    } else if (this.mode === 'decoy') {
      pawX = -1.5 + Math.sin(t * 12) * 1.2;
      pawY = 0.6 + Math.abs(Math.sin(t * 12)) * 0.8;
      headTilt = 0.15;
      eyeScale = 1.3;
    } else if (this.mode === 'search') {
      headTilt = 0.1 + Math.sin(t * 1.25) * 0.08;
      halo = 1.6;
    }

    this.eye.scale.setScalar(eyeScale);
    this.eyeHalo.strength.value = halo;
    this.jaw.rotation.z = jawOpen;
    this.head.rotation.z = headTilt;
    this.ears[0].rotation.z = earFlat * 0.6;
    this.ears[1].rotation.z = earFlat * 0.6;
    this.root.scale.set(1 / coil, coil, 1);
    this.paw.position.set(pawX, pawY, 0.3);

    // The streaks of the body flutter like a blizzard.
    this.streaks.forEach((s, i) => {
      s.position.y = this.streakBaseY[i] + Math.sin(t * 5 + i * 1.7) * 0.25;
      s.rotation.z = 0.12 - (i % 4) * 0.05 + Math.sin(t * 3 + i) * 0.04;
    });
  }
}
