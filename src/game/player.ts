import * as THREE from 'three/webgpu';
import { PALETTE } from '../config/palette';
import { OBSTACLES, PLATFORMS, RUN_SPEED, HIDE, onIce, inHideZone } from './level';
import type { ControlFrame } from './controls';

export const STAND_H = 1.45;
export const CROUCH_H = 0.6;

const GRAVITY = 34;
const JUMP_V = 12.4; // ≈ 2.3 m jump
const SLIDE_BOOST = 10.8;
const ICE_SLIDE_SPEED = 13.5;
const BURST_SPEED = 13.5;
const COYOTE = 0.1;
const JUMP_BUFFER = 0.12;

export type PlayerEvent = 'jump' | 'land' | 'slide' | 'bonk' | 'step' | 'hide' | 'unhide' | 'gasp';

/** Sigga. Placeholder shapes; all the feel is in the numbers. */
export class Player {
  d = 0;
  y = 0;
  vx = 0;
  vy = 0;
  grounded = true;
  sliding = false;
  slideT = 0;
  braced = false;
  crawling = false;
  hidden = false;
  hayD = 0;
  holdingBreath = false;
  breath = 1;
  stumbleT = 0;
  burstT = 0;
  invulnT = 0;
  health = 3;
  coyoteT = 0;
  bufferT = 0;
  jumpHeld = false;
  stepT = 0;
  /** Fraction (0..1) for the squash-and-stretch animation. */
  private squash = 0;

  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private parts: THREE.Mesh[] = [];

  constructor() {
    const mat = (c: number) => new THREE.MeshBasicMaterial({ color: c });
    const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 4, 10), mat(PALETTE.wool));
    coat.position.y = 0.66;
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.6, 12), mat(PALETTE.wool));
    skirt.position.y = 0.36;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 10), mat(PALETTE.skin));
    head.position.y = 1.2;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.48, 12), mat(PALETTE.capRed));
    cap.position.set(0.08, 1.45, 0);
    cap.rotation.z = -0.5;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat(0xf4f8ff));
    pom.position.set(0.3, 1.6, 0);
    this.parts = [coat, skirt, head, cap, pom];
    this.body.add(...this.parts);
    this.group.add(this.body);
  }

  get height(): number {
    return this.sliding || this.braced || this.crawling || this.hidden ? CROUCH_H : STAND_H;
  }

  get invulnerable(): boolean {
    return this.invulnT > 0 || this.burstT > 0;
  }

  resetAt(d: number) {
    this.d = d;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.sliding = false;
    this.braced = false;
    this.hidden = false;
    this.stumbleT = 0;
    this.burstT = 0;
    this.invulnT = 1.5;
    this.health = 3;
    this.breath = 1;
  }

  /** Can a Courage burst start? */
  startBurst() {
    this.burstT = 2.2;
    this.sliding = false;
    this.braced = false;
  }

  hit(knock: number) {
    this.health -= 1;
    this.invulnT = 1.4;
    this.stumbleT = 0.45;
    this.vx = knock;
    this.vy = 6;
    this.grounded = false;
    this.sliding = false;
  }

  update(dt: number, input: ControlFrame, gust: boolean): PlayerEvent[] {
    const ev: PlayerEvent[] = [];
    const prevD = this.d;
    const prevY = this.y;
    const ice = this.grounded && onIce(this.d);

    this.invulnT = Math.max(0, this.invulnT - dt);
    this.stumbleT = Math.max(0, this.stumbleT - dt);
    this.burstT = Math.max(0, this.burstT - dt);

    // --- Hiding in hay (hide beat only).
    if (this.hidden) {
      this.holdingBreath = input.held.down && this.breath > 0;
      if (this.holdingBreath) {
        this.breath = Math.max(0, this.breath - dt / 3.4);
        if (this.breath === 0) {
          this.holdingBreath = false;
          ev.push('gasp');
        }
      } else {
        this.breath = Math.min(1, this.breath + dt / 2.2);
      }
      if (input.pressed.jump || Math.abs(input.moveX) > 0.6) {
        this.hidden = false;
        ev.push('unhide');
      } else {
        this.vx = 0;
        this.d = this.hayD;
        this.updateVisual(dt);
        return ev;
      }
    }
    if (inHideZone(this.d) && this.grounded && input.pressed.down) {
      const hay = HIDE.hay.find((h) => Math.abs(h - this.d) < 2.2);
      if (hay !== undefined) {
        this.hidden = true;
        this.hayD = hay;
        this.d = hay;
        this.vx = 0;
        this.sliding = false;
        this.breath = 1;
        ev.push('hide');
        this.updateVisual(dt);
        return ev;
      }
    }

    // --- Jump (with coyote time and input buffering).
    this.coyoteT = this.grounded ? COYOTE : Math.max(0, this.coyoteT - dt);
    this.bufferT = input.pressed.jump ? JUMP_BUFFER : Math.max(0, this.bufferT - dt);
    if (this.bufferT > 0 && this.coyoteT > 0 && this.stumbleT < 0.2) {
      this.vy = JUMP_V;
      this.grounded = false;
      this.coyoteT = 0;
      this.bufferT = 0;
      this.sliding = false;
      this.braced = false;
      this.jumpHeld = true;
      this.squash = -0.35;
      ev.push('jump');
    }
    if (this.jumpHeld && !input.held.jump && this.vy > 0) {
      this.vy *= 0.5; // short hop on early release
      this.jumpHeld = false;
    }
    if (this.vy <= 0) this.jumpHeld = false;

    // --- Slide / brace / fast-fall.
    if (input.pressed.down && this.grounded && this.vx > 3 && !this.sliding) {
      this.sliding = true;
      this.slideT = 0.62;
      this.vx = Math.max(this.vx, ice ? ICE_SLIDE_SPEED : SLIDE_BOOST);
      ev.push('slide');
    }
    if (input.pressed.down && !this.grounded) this.vy = Math.min(this.vy, -16);
    // Holding down while slow: brace in place (no direction) or crawl (with a direction).
    const slowDown = this.grounded && !this.sliding && input.held.down && Math.abs(this.vx) < 3.2;
    this.braced = slowDown && Math.abs(input.moveX) < 0.3;
    this.crawling = slowDown && !this.braced;

    // --- Horizontal speed.
    if (this.burstT > 0) {
      this.vx = BURST_SPEED;
    } else if (this.sliding) {
      this.slideT -= dt;
      const friction = ice ? 0.6 : 7;
      this.vx = Math.max(0, this.vx - friction * dt);
      const keepGoing = ice && input.held.down;
      if ((this.slideT <= 0 && !keepGoing) || this.vx < 3 || !this.grounded) this.sliding = false;
    } else {
      let target = -input.moveX * RUN_SPEED;
      if (ice) target = Math.max(-4, Math.min(6.5, target));
      if (this.stumbleT > 0) target = Math.min(target, 2);
      if (this.braced) target = 0;
      if (this.crawling) target = Math.max(-2.8, Math.min(2.8, target));
      const accel = ice ? 7 : this.grounded ? 34 : 16;
      const diff = target - this.vx;
      this.vx += Math.sign(diff) * Math.min(Math.abs(diff), accel * dt);
    }

    // Gust breath drags you back unless you brace or slide.
    if (gust && !this.braced && !this.sliding && this.burstT <= 0) {
      this.vx = Math.max(-7, this.vx - 22 * dt);
    }

    // --- Vertical.
    this.vy -= GRAVITY * dt;
    this.y += this.vy * dt;
    this.d += this.vx * dt;

    const wasGrounded = this.grounded;
    this.grounded = false;
    let floor = 0;
    for (const p of PLATFORMS) {
      if (this.d >= p.d0 && this.d <= p.d1 && prevY >= p.top - 0.05 && this.y <= p.top) floor = Math.max(floor, p.top);
      if (this.d >= p.d0 && this.d <= p.d1 && wasGrounded && Math.abs(prevY - p.top) < 0.01) floor = Math.max(floor, p.top);
    }
    if (this.y <= floor) {
      this.y = floor;
      if (!wasGrounded && this.vy < -4) {
        ev.push('land');
        this.squash = 0.35;
      }
      this.vy = 0;
      this.grounded = true;
    }

    // --- Obstacles: running into one stumbles you (no damage, but the Cat gains).
    for (const o of OBSTACLES) {
      const face = o.d - 0.3;
      if (prevD < face && this.d >= face) {
        const blocked = o.kind === 'fence' ? this.y < 0.95 : this.y + this.height > 0.85 && this.y < 3;
        if (blocked && this.burstT <= 0) {
          this.d = face - 0.05;
          this.vx = 1.2;
          this.stumbleT = 0.5;
          this.sliding = false;
          ev.push('bonk');
        }
      }
    }

    // Footsteps.
    if (this.grounded && !this.sliding && Math.abs(this.vx) > 2) {
      this.stepT -= dt * Math.abs(this.vx);
      if (this.stepT <= 0) {
        this.stepT = 2.2;
        ev.push('step');
      }
    }

    this.updateVisual(dt);
    return ev;
  }

  private runPhase = 0;

  updateVisual(dt: number) {
    this.group.position.set(-this.d, this.y, 0.4);
    this.group.visible = !this.hidden;
    this.squash += (0 - this.squash) * Math.min(1, dt * 10);

    const speed = Math.abs(this.vx);
    this.runPhase += dt * speed * 1.9;
    const bob = this.grounded && !this.sliding ? Math.abs(Math.sin(this.runPhase)) * 0.08 * Math.min(1, speed / 6) : 0;

    // Face the direction of travel: forward (left on screen) is the default.
    this.group.scale.x = this.vx < -0.5 ? -1 : 1;

    if (this.sliding || this.braced || this.crawling) {
      this.body.rotation.z = this.sliding ? -1.2 : this.crawling ? 0.35 : 0;
      this.body.scale.set(1, this.sliding ? 1 : 0.55, 1);
      this.body.position.y = this.sliding ? 0.3 : 0;
    } else {
      const lean = this.grounded ? Math.min(speed / RUN_SPEED, 1.4) * 0.22 : 0.1;
      this.body.rotation.z = lean;
      this.body.scale.set(1 + this.squash * 0.5, 1 - this.squash, 1);
      this.body.position.y = bob;
    }

    // Flicker while invulnerable.
    const flicker = this.invulnT > 0 && Math.floor(this.invulnT * 16) % 2 === 0;
    this.body.visible = !flicker;
  }
}
