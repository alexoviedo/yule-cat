import * as THREE from 'three/webgpu';
import { PALETTE } from '../config/palette';
import { makeHalo } from '../render/halo';
import { OBSTACLES, PLATFORMS, ICE, HIDE, WOOL, FINISH } from './level';

const flat = (c: number, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });

/** Builds a mesh from a 2D outline (x, y pairs), lying in the XY plane. */
function shape(points: number[], material: THREE.Material) {
  const s = new THREE.Shape();
  s.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) s.lineTo(points[i], points[i + 1]);
  s.closePath();
  return new THREE.Mesh(new THREE.ShapeGeometry(s), material);
}

/** Vertical gradient plane for the sky, with a warm band low on the horizon. */
function skyPlane() {
  const geo = new THREE.PlaneGeometry(900, 260, 1, 24);
  const colors: number[] = [];
  const pos = geo.attributes.position;
  const stops: Array<[number, THREE.Color]> = [
    [-130, new THREE.Color(PALETTE.dusk)],
    [-20, new THREE.Color(PALETTE.horizonPeach)],
    [10, new THREE.Color(PALETTE.dusk)],
    [55, new THREE.Color(PALETTE.cobalt)],
    [130, new THREE.Color(PALETTE.nightDeep)],
  ];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    let j = 0;
    while (j < stops.length - 2 && y > stops[j + 1][0]) j++;
    const [y0, c0] = stops[j];
    const [y1, c1] = stops[j + 1];
    c.copy(c0).lerp(c1, THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false }));
}

export interface WoolItem {
  d: number;
  y: number;
  mesh: THREE.Group;
  taken: boolean;
}

export function createStage(scene: THREE.Scene) {
  // --- Far layers that follow the camera (parallax).
  const far = new THREE.Group();
  const sky = skyPlane();
  sky.position.set(0, 20, -150);
  far.add(sky);
  const glow = makeHalo(PALETTE.horizonGold, 120, 0.35);
  glow.sprite.scale.set(160, 50, 1);
  glow.sprite.position.set(-10, 0, -140);
  far.add(glow.sprite);

  const mountains = new THREE.Group();
  const mMat = flat(0x1a3a6e);
  for (let i = -6; i <= 6; i++) {
    const w = 60 + (i * 37) % 30;
    const h = 22 + Math.abs((i * 53) % 18);
    const m = shape([-w, -10, -w * 0.15, h, w * 0.2, h * 0.86, w, -10], mMat);
    m.position.set(i * 70, 0, -110);
    mountains.add(m);
  }
  far.add(mountains);
  scene.add(far);

  // --- Mid layers in world space.
  const mid = new THREE.Group();
  const hillMat = flat(0x24487e);
  for (let x = 80; x > -FINISH - 150; x -= 55) {
    const h = 6 + ((x * 7) % 5);
    mid.add(Object.assign(shape([x + 40, -2, x + 15, h, x - 10, h * 0.7, x - 40, -2], hillMat), {}));
  }
  mid.children.forEach((m) => (m.position.z = -45));

  // Turf-farm silhouettes along the way (no lit windows: warmth is rationed).
  const houseMat = flat(0x0d1d3d);
  const roofMat = flat(0x5d7cae);
  for (let d = 60; d < FINISH - 30; d += 95) {
    const g = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const x = k * 6.5;
      const w = 2.8 + (k % 2) * 0.5;
      g.add(shape([x - w, 0, x + w, 0, x + w, 2.4, x, 5.6, x - w, 2.4], houseMat));
      const snow = shape([x - w - 0.3, 2.3, x, 5.8, x + w + 0.3, 2.3, x + w, 2.6, x, 5.3, x - w, 2.6], roofMat);
      snow.position.z = 0.01;
      g.add(snow);
    }
    g.position.set(-d, 0, -22);
    mid.add(g);
  }
  scene.add(mid);

  // --- Ground.
  const ground = new THREE.Mesh(new THREE.BoxGeometry(FINISH + 300, 20, 60), flat(0x6f8fc0));
  ground.position.set(-(FINISH / 2) + 60, -10, -22);
  scene.add(ground);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(FINISH + 300, 0.6, 9), flat(0xb9cdea));
  lip.position.set(-(FINISH / 2) + 60, -0.29, 3.5);
  scene.add(lip);

  // --- Obstacles.
  const wood = flat(0x2b1d26);
  const rackMat = flat(0x3a2a33);
  const fishMat = flat(0x8a97ab);
  for (const o of OBSTACLES) {
    const g = new THREE.Group();
    if (o.kind === 'fence') {
      for (const dx of [-0.9, 0, 0.9]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 0.16), wood);
        post.position.set(dx, 0.52, 0);
        g.add(post);
      }
      for (const y of [0.4, 0.8]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.1), wood);
        rail.position.set(0, y, 0.05);
        g.add(rail);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.25), flat(PALETTE.snowLit));
      cap.position.set(0, 0.88, 0.05);
      g.add(cap);
    } else {
      for (const dx of [-1.6, 1.6]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.2, 0.2), rackMat);
        post.position.set(dx, 1.6, 0);
        g.add(post);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.22, 0.22), rackMat);
      bar.position.set(0, 3.0, 0);
      g.add(bar);
      // Hanging dried fish make the low gap obvious: slide under.
      for (let i = 0; i < 6; i++) {
        const fish = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.0, 0.08), fishMat);
        fish.position.set(-1.25 + i * 0.5, 1.95, 0.1);
        g.add(fish);
      }
    }
    g.position.set(-o.d, 0, 0);
    scene.add(g);
  }

  // --- Platforms: turf roofs with snow on top.
  for (const p of PLATFORMS) {
    const w = p.d1 - p.d0;
    // Kept behind Sigga's plane (z = 0.4) so she is never hidden by it.
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, p.top, 2.4), flat(0x2a3c52));
    box.position.set(-(p.d0 + w / 2), p.top / 2, -1.2);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.3, 2.6), flat(PALETTE.snowLit));
    top.position.set(-(p.d0 + w / 2), p.top - 0.1, -1.2);
    scene.add(box, top);
  }

  // --- Ice strips.
  for (const s of ICE) {
    const w = s.d1 - s.d0;
    const ice = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 8.5), flat(0xbfe8ff, 0.85));
    ice.position.set(-(s.d0 + w / 2), 0.03, 3);
    scene.add(ice);
    for (let k = 0; k < w; k += 3) {
      const glint = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.05), flat(0xffffff, 0.8));
      glint.position.set(-(s.d0 + k + 1), 0.1, 4 + (k % 2));
      glint.rotation.x = -1.2;
      scene.add(glint);
    }
  }

  // --- Hay piles for the hide-and-seek beat.
  const hayMat = flat(0x8a7a62);
  const hayTop = flat(0xb9a98c);
  const hays: THREE.Group[] = [];
  for (const d of HIDE.hay) {
    const g = new THREE.Group();
    const mound = new THREE.Mesh(new THREE.CircleGeometry(1.8, 24, 0, Math.PI), hayMat);
    mound.scale.y = 1.1;
    const tuft = new THREE.Mesh(new THREE.CircleGeometry(1.2, 20, 0, Math.PI), hayTop);
    tuft.position.set(0.3, 0.9, 0.01);
    g.add(mound, tuft);
    g.position.set(-d, 0, 0.8);
    scene.add(g);
    hays.push(g);
  }

  // --- Finish: the farmhouse door, with the one lit window of the night.
  const home = new THREE.Group();
  home.add(shape([-4, 0, 4, 0, 4, 3, 0, 7, -4, 3], flat(0x16223e)));
  const roof = shape([-4.5, 2.9, 0, 7.3, 4.5, 2.9, 4, 3.3, 0, 6.8, -4, 3.3], flat(PALETTE.snowLit));
  roof.position.z = 0.01;
  home.add(roof);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.4), flat(0x2a1a1a));
  door.position.set(1.2, 1.2, 0.02);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.9), flat(PALETTE.windowWarm));
  win.position.set(-1.8, 2.0, 0.02);
  const winHalo = makeHalo(PALETTE.windowWarm, 5, 0.9);
  winHalo.sprite.position.set(-1.8, 2.0, 0.3);
  home.add(door, win, winHalo.sprite);
  home.position.set(-FINISH - 1.2, 0, -0.8);
  scene.add(home);

  // --- Wool.
  const woolMat = flat(0xf2efe6);
  const woolShade = flat(0xc9c3b4);
  const wool: WoolItem[] = WOOL.map((w) => {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.CircleGeometry(0.28, 16), woolMat);
    const curl = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 12), woolShade);
    curl.position.z = 0.01;
    g.add(ball, curl);
    const glint = makeHalo(0xdce8ff, 1.3, 0.35);
    g.add(glint.sprite);
    g.position.set(-w.d, w.y, 0.6);
    scene.add(g);
    return { d: w.d, y: w.y, mesh: g, taken: false };
  });

  return {
    wool,
    hays,
    update(cameraX: number, time: number) {
      far.position.x = cameraX * 0.97;
      mountains.position.x = cameraX * -0.12;
      for (const w of wool) {
        if (!w.taken) w.mesh.position.y = w.y + Math.sin(time * 3 + w.d) * 0.08;
      }
    },
  };
}
