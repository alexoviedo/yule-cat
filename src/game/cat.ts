import * as THREE from 'three/webgpu';
import { PALETTE } from '../config/palette';
import { makeHalo } from '../render/halo';
import { paintedPlane } from '../paint/brush';
import {
  CAT_BODY, CAT_EAR, CAT_FRONT_LEG, CAT_HEAD, CAT_HIND_LEG, CAT_JAW, CAT_MOUTH, CAT_TAIL, EYE_POS, FRONT_LEG_H, JAW_HINGE, HIND_LEG_H,
  paintCatBody, paintCatEar, paintCatHead, paintCatJaw, paintCatLeg, paintCatMouth, paintCatTail, paintEyeGlow, type Region,
} from '../paint/creatures';

/** The whole Cat is drawn a little smaller so its full body and tail fit the frame. */
const CAT_SCALE = 0.9;
const HEAD_X = 0.7;
const HEAD_Y = 5.5;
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
  /** The near front leg: the swipe weapon. */
  private paw = new THREE.Group();
  private tail = new THREE.Group();
  private legFarFront = new THREE.Group();
  private legFarHind = new THREE.Group();
  private legNearHind = new THREE.Group();
  private gait = 0;
  private lastD = 0;
  private ears: THREE.Object3D[] = [];
  private earBase = [0, 0];
  private eye: THREE.Group;
  private eyeHalo: ReturnType<typeof makeHalo>;
  readonly shadow: THREE.Mesh;
  /** Seconds the pompom decoy holds the Cat (Sausage-Swiper doubles it). */
  decoyHold = 2.6;
  /** Extra warning before each tell, shown as a ghost outline (Window-Peeper). */
  preTell = 0;
  private ghost = new THREE.Group();
  private ghostHead!: THREE.Object3D;
  private ghostPaw!: THREE.Object3D;
  private ghostMats: THREE.MeshBasicMaterial[] = [];
  readonly beam: THREE.Group;

  constructor() {
    const plane = (pt: { texture(): THREE.Texture }, r: Region) =>
      paintedPlane(pt.texture(), r.x1 - r.x0, r.y1 - r.y0, -r.x0 / (r.x1 - r.x0), -r.y0 / (r.y1 - r.y0));

    // A whole cat, side on: tail and far legs behind the body, near legs and head in front.
    this.tail.add(plane(paintCatTail(), CAT_TAIL));
    this.tail.position.set(17.4, 7.2, -0.3);
    const leg = (kind: 'front' | 'hind', near: boolean, x: number, z: number, seed: number) => {
      const g = new THREE.Group();
      g.add(plane(paintCatLeg(kind, near, seed), kind === 'front' ? CAT_FRONT_LEG : CAT_HIND_LEG));
      g.position.set(x, kind === 'front' ? FRONT_LEG_H : HIND_LEG_H, z);
      return g;
    };
    this.legFarFront = leg('front', false, 5.6, -0.25, 141);
    this.legFarHind = leg('hind', false, 15.2, -0.25, 142);
    this.legNearHind = leg('hind', true, 14.2, 0.1, 143);
    this.paw = leg('front', true, 4.3, 0.25, 144);
    this.bodyGroup.add(plane(paintCatBody(), CAT_BODY));
    this.root.add(this.tail, this.legFarFront, this.legFarHind, this.bodyGroup, this.legNearHind, this.paw);

    // Head (the mouth sits behind it and shows when the jaw drops).
    this.head.position.set(HEAD_X, HEAD_Y, 0.3);
    const mouth = plane(paintCatMouth(), CAT_MOUTH);
    mouth.position.z = -0.06;
    const skull = plane(paintCatHead(), CAT_HEAD);
    const earNear = new THREE.Group();
    earNear.add(plane(paintCatEar(false, 131), CAT_EAR));
    earNear.position.set(-0.55, 1.2, -0.02);
    const earFar = new THREE.Group();
    earFar.add(plane(paintCatEar(true, 132), CAT_EAR));
    earFar.position.set(0.75, 1.3, -0.1);
    this.ears = [earNear, earFar];
    this.earBase = [0.05, -0.12];
    this.head.add(mouth, earFar, earNear, skull);

    // Lantern eye with slit pupil: the brightest thing in every frame.
    this.eye = new THREE.Group();
    this.eye.position.set(EYE_POS[0], EYE_POS[1], 0.1);
    const glow = paintedPlane(paintEyeGlow().texture(), 1.8, 1.2, 0.5, 0.5);
    glow.position.z = -0.02;
    const eyeBall = ellipse(0.48, 0.27, new THREE.MeshBasicMaterial({ color: PALETTE.catEye }));
    eyeBall.rotation.z = 0.15;
    const pupil = ellipse(0.06, 0.24, mat(0x120a02));
    pupil.position.z = 0.01;
    this.eye.add(glow, eyeBall, pupil);
    this.eyeHalo = makeHalo(PALETTE.catEye, 2.4, 0.6);
    this.eyeHalo.sprite.position.set(0, 0, 0.2);
    this.eye.add(this.eyeHalo.sprite);
    this.head.add(this.eye);

    // Jaw: hinged at the back of the mouth, opening downward at the front.
    this.jaw.position.set(JAW_HINGE[0], JAW_HINGE[1], -0.03);
    this.jaw.add(plane(paintCatJaw(), CAT_JAW));
    this.head.add(this.jaw);
    this.head.scale.setScalar(1.12);
    this.root.add(this.head);

    // Ghost outline (Window-Peeper): pale copies of the head and paw in the strike pose.
    const ghostOf = (src: THREE.Object3D) => {
      const g = src.clone(true);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
          const old = o.material as THREE.MeshBasicMaterial;
          const m = new THREE.MeshBasicMaterial({ map: old.map ?? null, color: PALETTE.frost, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
          if (o instanceof THREE.Sprite) o.visible = false;
          else o.material = m;
          this.ghostMats.push(m);
        }
      });
      return g;
    };
    this.ghostHead = ghostOf(this.head);
    this.ghostPaw = ghostOf(this.paw);
    this.ghost.add(this.ghostHead, this.ghostPaw);
    this.ghost.visible = false;
    this.root.add(this.ghost);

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
            // Window-Peeper: a ghost of the attack shows before the real tell.
            this.modeT = -this.preTell;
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
        const pTop = player.y + player.height * player.hitScale;

        if (a.kind === 'swipe') {
          const reach = SWIPE_REACH * u;
          const inReach = gap >= -1 && gap <= reach + 0.6;
          if (inReach && !a.hit) {
            if (player.y < 1.0 * player.hitScale && !player.invulnerable && !player.hidden) {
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
            if (dist < 2.8 && player.y < 1.6 * player.hitScale && !player.invulnerable && !player.hidden) {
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
        if (this.modeT > this.decoyHold) {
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
      const grow = this.mode === 'tele' ? Math.max(0, Math.min(1, this.modeT / TELE.pounce)) : 1;
      this.shadow.scale.set(2.8 * (0.4 + 0.6 * grow), 0.45 * (0.4 + 0.6 * grow), 1);
    }

    this.beam.visible = this.beamD !== null;
    if (this.beamD !== null) this.beam.position.set(-this.beamD, 0.25, 0.6);

    // Window-Peeper ghost: visible during the extra warning, fading through the real tell.
    const ga = this.attack;
    const ghostOn = this.preTell > 0 && this.mode === 'tele' && ga !== null && this.modeT < TELE[ga.kind] * 0.7;
    this.ghost.visible = ghostOn;
    if (ghostOn && ga) {
      const fade = this.modeT < 0 ? 0.55 + Math.sin(this.time * 18) * 0.1 : 0.55 * (1 - this.modeT / (TELE[ga.kind] * 0.7));
      for (const m of this.ghostMats) m.opacity = fade;
      this.ghostPaw.visible = ga.kind === 'swipe';
      this.ghostHead.visible = ga.kind !== 'swipe';
      if (ga.kind === 'swipe') {
        this.ghostPaw.position.set(0.5, FRONT_LEG_H, 0.4);
        this.ghostPaw.rotation.z = -1.1;
        this.ghostPaw.scale.set(1, 2.4, 1);
      } else if (ga.kind === 'bite') this.ghostHead.position.set(HEAD_X - 2.2, HEAD_Y - 2.4, 0.5);
      else if (ga.kind === 'pounce') this.ghostHead.position.set(-(ga.target - this.d) + 2, 3.5, 0.5);
      else this.ghostHead.position.set(HEAD_X - 0.6, HEAD_Y, 0.5);
    }

    // Pose updates only 12 times a second: the Cat animates "on twos".
    this.poseClock += dt;
    if (this.poseClock < 1 / POSE_RATE) return;
    this.poseClock %= 1 / POSE_RATE;
    const t = this.time;

    // Walk cycle from the distance travelled (diagonal pairs move together).
    this.gait += Math.min(2, Math.abs(this.d - this.lastD)) * 0.42;
    this.lastD = this.d;
    const g = this.gait;
    const walking = this.mode !== 'decoy' && this.mode !== 'offstage';
    let stride = walking ? 0.42 : 0.05;

    // Defaults.
    let eyeScale = 1;
    let halo = 0.6 + Math.sin(t * 2) * 0.08;
    let jawOpen = 0.04;
    let headTilt = Math.sin(t * 1.3) * 0.03;
    let headX = HEAD_X;
    let headY = HEAD_Y + Math.abs(Math.sin(g)) * 0.15;
    let earFlat = 0;
    let coil = 1;
    let pawRot: number | null = null;
    let pawScale = 1;
    let pawX = 4.3;
    let frontRot: number | null = null;
    let hindRot: number | null = null;
    let tailRot = 0.05 + Math.sin(t * 2.1) * 0.12;

    const a = this.attack;
    const teleU = a ? Math.max(0, Math.min(1, this.modeT / TELE[a.kind])) : 0;
    const strikeU = a ? Math.min(1, this.modeT / STRIKE[a.kind]) : 0;

    if (this.mode === 'tele' && a) {
      if (a.kind === 'swipe') {
        eyeScale = 1 + teleU * 0.6;
        halo = 0.7 + teleU * 1.3;
        pawRot = -2.2 * teleU; // the paw rises, claws out
        earFlat = teleU * 0.4;
      } else if (a.kind === 'bite') {
        jawOpen = teleU * 0.7;
        headTilt = -teleU * 0.2;
        headY = HEAD_Y - teleU * 0.7;
        halo = 1.0;
      } else if (a.kind === 'pounce') {
        coil = 1 - teleU * 0.2;
        earFlat = teleU;
        halo = 1.1;
        stride = 0.05;
        tailRot = 0.3 + Math.sin(t * 9) * 0.15; // the tail lashes
      } else if (a.kind === 'gust') {
        headTilt = -teleU * 0.3;
        jawOpen = teleU * 0.35;
        stride = 0.05;
      }
    } else if (this.mode === 'strike' && a) {
      if (a.kind === 'swipe') {
        pawRot = -2.2 + 1.1 * strikeU; // sweeps forward and down, smeared long
        pawScale = 1 + 1.4 * strikeU;
        pawX = 4.3 - 3.8 * strikeU;
        eyeScale = 1.45;
        halo = 1.9;
      } else if (a.kind === 'bite') {
        jawOpen = 0.7 * (1 - strikeU) + 0.05;
        headTilt = 0.12;
        headX = HEAD_X - 2.2 * (1 - Math.abs(strikeU * 2 - 1));
        headY = HEAD_Y - 0.8 - 1.8 * (1 - Math.abs(strikeU * 2 - 1));
      } else if (a.kind === 'pounce') {
        earFlat = 1;
        frontRot = -1.0;
        hindRot = 0.9;
        tailRot = -0.2;
      } else if (a.kind === 'gust') {
        jawOpen = 0.5;
        headTilt = -0.1;
        stride = 0.05;
      }
    } else if (this.mode === 'decoy') {
      pawRot = -1.2 + Math.sin(t * 12) * 0.5;
      headTilt = 0.15;
      headY = HEAD_Y - 0.9;
      eyeScale = 1.3;
      tailRot = 0.2 + Math.sin(t * 6) * 0.2;
    } else if (this.mode === 'search') {
      headTilt = 0.1 + Math.sin(t * 1.25) * 0.08;
      halo = 1.3;
    }

    this.eye.scale.setScalar(eyeScale);
    this.eyeHalo.strength.value = halo;
    this.jaw.rotation.z = jawOpen;
    this.head.rotation.z = headTilt;
    this.head.position.set(headX, headY, 0.3);
    this.ears[0].rotation.z = this.earBase[0] - earFlat * 0.9;
    this.ears[1].rotation.z = this.earBase[1] - earFlat * 0.9;
    this.root.scale.set(CAT_SCALE / coil, CAT_SCALE * coil, CAT_SCALE);
    this.tail.rotation.z = tailRot;
    const sw = Math.sin(g) * stride;
    // Stalking stance: the near forepaw reaches forward, the far one trails.
    this.paw.rotation.z = pawRot ?? frontRot ?? sw - 0.12;
    this.paw.scale.set(1, pawScale, 1);
    this.paw.position.x = pawX;
    this.legFarFront.rotation.z = frontRot ?? -sw + 0.12;
    this.legNearHind.rotation.z = hindRot ?? -sw * 0.9;
    this.legFarHind.rotation.z = hindRot ?? sw * 0.9;
  }
}
