import * as THREE from 'three/webgpu';

/**
 * Game feel: screen shake, hit-stop, particles and screen flashes.
 * These are what make a rough prototype feel good to play.
 */
export class Fx {
  /** 0..1; shake strength is trauma squared. */
  trauma = 0;
  /** Seconds left of frozen time (hit-stop). */
  freeze = 0;
  /** Seconds left of slow motion, and its time scale. */
  slowT = 0;
  slowScale = 1;

  readonly particles = new THREE.Group();
  private pool: Array<{ mesh: THREE.Mesh; vx: number; vy: number; life: number; max: number; drag: number }> = [];
  private flashEl: HTMLDivElement;
  private flashT = 0;
  private flashStrength = 0;

  constructor() {
    const geo = new THREE.CircleGeometry(1, 10);
    for (let i = 0; i < 220; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
      m.visible = false;
      this.particles.add(m);
      this.pool.push({ mesh: m, vx: 0, vy: 0, life: 0, max: 1, drag: 1 });
    }
    this.flashEl = document.createElement('div');
    this.flashEl.className = 'flash';
    document.body.appendChild(this.flashEl);
  }

  shake(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  hitStop(seconds: number) {
    this.freeze = Math.max(this.freeze, seconds);
  }

  slowMo(seconds: number, scale: number) {
    this.slowT = seconds;
    this.slowScale = scale;
  }

  flash(color: string, strength = 0.5) {
    this.flashEl.style.background = color;
    this.flashStrength = strength;
    this.flashEl.style.opacity = String(strength);
    this.flashT = 0.25;
  }

  /** Spawns a burst of particles at world (x, y). */
  burst(x: number, y: number, count: number, color: number, speed = 6, up = 4, size = 0.12, life = 0.7) {
    for (let i = 0; i < count; i++) {
      const p = this.pool.find((q) => q.life <= 0);
      if (!p) return;
      const a = Math.random() * Math.PI;
      const s = speed * (0.4 + Math.random() * 0.6);
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s * 0.6 + up * Math.random();
      p.life = p.max = life * (0.6 + Math.random() * 0.6);
      p.drag = 2;
      p.mesh.position.set(x + (Math.random() - 0.5) * 0.4, y + Math.random() * 0.3, 1 + Math.random());
      p.mesh.scale.setScalar(size * (0.6 + Math.random()));
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      p.mesh.visible = true;
    }
  }

  /** A stream of particles pulled toward (tx, ty): the Cat inhaling snow. */
  stream(x: number, y: number, tx: number, ty: number, color: number) {
    const p = this.pool.find((q) => q.life <= 0);
    if (!p) return;
    const life = 0.6;
    p.vx = (tx - x) / life;
    p.vy = (ty - y) / life;
    p.life = p.max = life;
    p.drag = 0;
    p.mesh.position.set(x, y, 1.2);
    p.mesh.scale.setScalar(0.08 + Math.random() * 0.08);
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    p.mesh.visible = true;
  }

  update(dt: number) {
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= 9 * dt * (p.drag > 0 ? 1 : 0);
      p.vx *= 1 - Math.min(1, p.drag * dt);
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life / p.max);
      if (p.life <= 0) p.mesh.visible = false;
    }
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flashEl.style.opacity = String(Math.max(0, (this.flashT / 0.25) * this.flashStrength));
      if (this.flashT <= 0) this.flashEl.style.opacity = '0';
    }
  }

  /** Camera offset from shake this frame. */
  shakeOffset(time: number): THREE.Vector3 {
    const s = this.trauma * this.trauma;
    return new THREE.Vector3(
      Math.sin(time * 61.3) * 0.6 * s,
      Math.sin(time * 47.9 + 1.3) * 0.5 * s,
      0,
    );
  }

  /** Time scale for this frame: 0 during hit-stop, reduced during slow motion. */
  timeScale(realDt: number): number {
    if (this.freeze > 0) {
      this.freeze -= realDt;
      return 0;
    }
    if (this.slowT > 0) {
      this.slowT -= realDt;
      return this.slowScale;
    }
    return 1;
  }
}
