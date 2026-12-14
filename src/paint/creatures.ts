import { PALETTE as P } from '../config/palette';
import { Painter, mix } from './brush';

/**
 * The Cat and Sigga, painted stroke by stroke at load time.
 *
 * The Cat (an original design): a shaggy white head and shoulders, lit from
 * the front, that darken along the body and dissolve at the tail into long
 * navy streaks. Every part is a canvas in Cat-local units (front at x = 0,
 * body toward +x, ground at y = 0).
 */

export interface Region {
  /** Canvas covers local x in [x0, x1], y in [y0, y1]. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  ppu: number;
}

function painterFor(r: Region, seed: number) {
  const p = new Painter(Math.round((r.x1 - r.x0) * r.ppu), Math.round((r.y1 - r.y0) * r.ppu), seed);
  const X = (x: number) => (x - r.x0) * r.ppu;
  const Y = (y: number) => (r.y1 - y) * r.ppu;
  return { p, X, Y };
}

type Ell = [cx: number, cy: number, rx: number, ry: number];
const inEll = (x: number, y: number, [cx, cy, rx, ry]: Ell) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;

/** Fur colour from a 0..1 light value. */
function furColour(L: number, t: number): number {
  if (L > 0.78) return mix(P.furWhite, P.furCream, t * 0.7);
  if (L > 0.58) return mix(P.furBlue, P.furWhite, t);
  if (L > 0.38) return mix(P.furShade, P.furBlue, t);
  if (L > 0.2) return mix(P.furDeep, P.furShade, t);
  return mix(P.catStreak, P.furDeep, t);
}

export const CAT_BODY: Region = { x0: -1.5, x1: 34, y0: -0.6, y1: 12.4, ppu: 40 };

/** Body masses (Cat-local units). */
// The back rises toward the tail, so the Cat looms over the frame from the upper right.
const BODY: Ell[] = [
  [6.5, 4.4, 5.2, 4.0],
  [11.5, 6.0, 5.6, 4.0],
  [16.5, 7.4, 5.0, 3.6],
  [3.0, 2.2, 1.6, 2.6], // front leg
  [15.2, 2.9, 1.9, 3.3], // hind leg
];

export function paintCatBody(): Painter {
  const { p, X, Y } = painterFor(CAT_BODY, 71);
  const inside = (x: number, y: number) => Math.min(...BODY.map((e) => inEll(x, y, e)));
  const light = (x: number, y: number) => {
    // Lit from the front and from above; the far body falls into shadow.
    // White mane at the neck and chest, navy beyond.
    const front = Math.max(0, 1 - x / 10);
    const top = Math.max(0, Math.min(1, (y - 4) / 6));
    return Math.min(1, front * front * 0.95 + top * 0.22);
  };
  const flow = (x: number, y: number) => {
    // Along the body toward the tail, rising slightly; legs flow down.
    if (inEll(x, y, BODY[3]) < 1 || inEll(x, y, BODY[4]) < 1) return -Math.PI / 2 + 0.35 + (y - 2) * 0.12;
    return 0.26 + (y - 4) * 0.03;
  };
  // Opaque underpaint inside the silhouette, so the sky never shows through the body.
  for (const [cx, cy, rx, ry] of BODY) {
    p.ctx.save();
    p.ctx.fillStyle = '#' + mix(P.catStreak, P.furDeep, 0.5).toString(16).padStart(6, '0');
    p.ctx.beginPath();
    p.ctx.ellipse(X(cx), Y(cy), rx * 0.86 * CAT_BODY.ppu, ry * 0.84 * CAT_BODY.ppu, 0, 0, Math.PI * 2);
    p.ctx.fill();
    p.ctx.restore();
  }
  const passes: Array<{ n: number; len: [number, number]; w: [number, number]; lift: number; alpha: number }> = [
    { n: 900, len: [1.4, 3.0], w: [0.25, 0.5], lift: -0.45, alpha: 0.95 },
    { n: 1500, len: [0.9, 2.2], w: [0.12, 0.3], lift: -0.08, alpha: 0.85 },
    { n: 1100, len: [0.6, 1.6], w: [0.06, 0.18], lift: 0.12, alpha: 0.9 },
  ];
  for (const pass of passes) {
    for (let i = 0; i < pass.n; i++) {
      const x = p.rand(-0.5, 21.5);
      const y = p.rand(-0.3, 10.5);
      const d = inside(x, y);
      if (d > 1.15) continue;
      const L = Math.max(0, Math.min(1, light(x, y) + pass.lift + p.rand(-0.12, 0.12)));
      const a = flow(x, y) + p.rand(-0.2, 0.2);
      const len = p.rand(...pass.len) * CAT_BODY.ppu;
      // Strokes are drawn in canvas space (y down): negate the angle.
      p.daub(X(x), Y(y), len, p.rand(...pass.w) * CAT_BODY.ppu, -a, furColour(L, p.r()), pass.alpha * (d > 1 ? 0.6 : 1), { dry: 0.55, taper: 0.9 });
    }
  }
  // Moonlit rim along the back.
  for (let i = 0; i < 260; i++) {
    const x = p.rand(1, 20);
    let top = 0;
    for (const e of BODY.slice(0, 3)) {
      const dx = (x - e[0]) / e[2];
      if (Math.abs(dx) < 1) top = Math.max(top, e[1] + e[3] * Math.sqrt(1 - dx * dx));
    }
    if (!top) continue;
    const y = top - p.rand(0, 0.8);
    p.daub(X(x), Y(y), p.rand(0.8, 2) * CAT_BODY.ppu, p.rand(0.04, 0.1) * CAT_BODY.ppu, -(0.2 + p.rand(-0.15, 0.25)), mix(P.furShade, P.furBlue, p.r()), 0.6, { dry: 0.7, taper: 0.9 });
  }
  // The tail end dissolves into long dark streaks.
  for (let i = 0; i < 700; i++) {
    const u = Math.pow(p.r(), 0.8);
    const x = 17 + u * 16.5;
    const y = 4.2 + p.rand(0, 7.5) + u * 1.6;
    if (p.r() < u * 0.55) continue;
    const c = p.r() < 0.18 ? mix(P.furShade, P.furBlue, p.r()) : mix(P.catStreak, P.furDeep, p.r());
    p.daub(X(x), Y(y), p.rand(2, 6) * CAT_BODY.ppu, p.rand(0.06, 0.3) * CAT_BODY.ppu, -(0.2 + p.rand(-0.08, 0.1)), c, p.rand(0.45, 0.9) * (1 - u * 0.5), { dry: 0.85, taper: 0.8 });
  }
  p.fadeX(0.84, 1);
  p.grain(0.3);
  return p;
}

export const CAT_HEAD: Region = { x0: -4.3, x1: 4.1, y0: -3.6, y1: 3.8, ppu: 64 };
const SKULL: Ell = [0.3, 0.15, 2.8, 2.45];
const MUZZLE: Ell = [-2.35, -0.75, 1.55, 0.92];
/** The upper lip: everything below this line at the front is open mouth. */
const lipY = (x: number) => -1.25 - (x + 3.2) * 0.09;

export function paintCatHead(): Painter {
  const { p, X, Y } = painterFor(CAT_HEAD, 83);
  const inside = (x: number, y: number) => {
    if (x < -0.4 && y < lipY(x)) return 9; // mouth opening
    return Math.min(inEll(x, y, SKULL), inEll(x, y, MUZZLE));
  };
  for (const [cx, cy, rx, ry] of [SKULL, MUZZLE]) {
    p.ctx.save();
    p.ctx.beginPath();
    p.ctx.rect(0, 0, p.w, Y(lipY(-0.4)));
    p.ctx.rect(X(-0.4), 0, p.w, p.h);
    p.ctx.clip();
    p.ctx.fillStyle = '#' + P.furShade.toString(16).padStart(6, '0');
    p.ctx.beginPath();
    p.ctx.ellipse(X(cx), Y(cy), rx * 0.85 * CAT_HEAD.ppu, ry * 0.85 * CAT_HEAD.ppu, 0, 0, Math.PI * 2);
    p.ctx.fill();
    p.ctx.restore();
  }
  const light = (x: number, y: number) => Math.max(0, Math.min(1, 0.98 - (x + 2.5) * 0.12 + y * 0.05 - (y < -1.6 ? 0.25 : 0)));
  for (const [n, l0, l1, w0, w1, lift] of [
    [500, 0.9, 1.8, 0.18, 0.4, -0.35],
    [900, 0.6, 1.4, 0.08, 0.22, 0],
    [700, 0.4, 1.0, 0.04, 0.12, 0.18],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const x = p.rand(-3.9, 3.6);
      const y = p.rand(-3.2, 3.2);
      const d = inside(x, y);
      if (d > 1.2) continue;
      // Fur radiates back from the muzzle and is swept by the wind.
      const ang = Math.atan2(y - MUZZLE[1], x - MUZZLE[0] + 2) * 0.35 + 0.12;
      const L = Math.max(0, Math.min(1, light(x, y) + lift + p.rand(-0.1, 0.1)));
      p.daub(X(x), Y(y), p.rand(l0, l1) * CAT_HEAD.ppu, p.rand(w0, w1) * CAT_HEAD.ppu, -ang + p.rand(-0.2, 0.2), furColour(L, p.r()), d > 1 ? 0.55 : 0.9, { dry: 0.6, taper: 0.9 });
    }
  }
  // Wild ruff spiking out behind the head.
  for (let i = 0; i < 140; i++) {
    const a = p.rand(-1.4, 1.1);
    const x = 0.3 + Math.cos(a) * 2.6;
    const y = 0.15 + Math.sin(a) * 2.3;
    p.daub(X(x + Math.cos(a) * 0.5), Y(y + Math.sin(a) * 0.5), p.rand(0.6, 1.5) * CAT_HEAD.ppu, p.rand(0.05, 0.14) * CAT_HEAD.ppu, -a * 0.8 - 0.1, furColour(0.4 + p.rand(0, 0.4), p.r()), 0.7, { dry: 0.8, taper: 1 });
  }
  // A deep brow over the eye socket, so the eye glows out of shadow.
  for (let i = 0; i < 26; i++) p.daub(X(-1.2 + p.rand(-0.6, 0.6)), Y(0.62 + p.rand(-0.32, 0.25)), p.rand(0.5, 1.1) * CAT_HEAD.ppu, p.rand(0.08, 0.18) * CAT_HEAD.ppu, -0.15 + p.rand(-0.2, 0.2), mix(P.furDeep, P.catStreak, p.r()), 0.85, { dry: 0.4 });
  // Nose.
  for (let i = 0; i < 6; i++) p.daub(X(-3.45 + p.rand(-0.1, 0.1)), Y(-0.45 + p.rand(-0.1, 0.1)), 0.45 * CAT_HEAD.ppu, 0.16 * CAT_HEAD.ppu, p.rand(-0.4, 0.4), mix(P.nose, P.mouthRed, p.rand(0, 0.4)), 0.9, { dry: 0.2 });
  // Upper teeth along the lip.
  for (let k = 0; k < 6; k++) {
    const x = -3.0 + k * 0.48;
    const y = lipY(x) + 0.05;
    const len = k === 1 ? 0.75 : 0.42;
    p.stroke(X(x), Y(y), X(x + 0.03), Y(y - len), 0.2 * CAT_HEAD.ppu, P.tooth, 0.95, { dry: 0.1, taper: 1, bristles: 4 });
  }
  p.grain(0.3);
  return p;
}

export const CAT_MOUTH: Region = { x0: -3.6, x1: 0.2, y0: -2.6, y1: -0.9, ppu: 64 };

/** The inside of the mouth: sits behind the head, seen when the jaw drops. */
export function paintCatMouth(): Painter {
  const { p, X, Y } = painterFor(CAT_MOUTH, 89);
  for (let i = 0; i < 120; i++) {
    const x = p.rand(-3.3, -0.2);
    const y = p.rand(-2.3, -1.1);
    p.daub(X(x), Y(y), p.rand(0.4, 0.9) * 64, p.rand(0.1, 0.3) * 64, p.rand(-0.3, 0.3), y > -1.6 ? mix(P.mouthDeep, P.catStreak, p.rand(0, 0.5)) : mix(P.mouthDeep, P.mouthRed, p.rand(0.2, 0.8)), 0.95, { dry: 0.2 });
  }
  return p;
}

/** Jaw-local: the pivot is at (0, 0); the jaw extends to -x. */
export const CAT_JAW: Region = { x0: -3.6, x1: 0.8, y0: -1.4, y1: 0.6, ppu: 64 };
const JAW: Ell = [-1.45, -0.35, 1.95, 0.62];

export function paintCatJaw(): Painter {
  const { p, X, Y } = painterFor(CAT_JAW, 97);
  for (let i = 0; i < 360; i++) {
    const x = p.rand(-3.5, 0.6);
    const y = p.rand(-1.2, 0.3);
    const d = inEll(x, y, JAW);
    if (d > 1.1) continue;
    const L = 0.75 - (0.3 - y) * 0.35 + p.rand(-0.15, 0.15);
    p.daub(X(x), Y(y), p.rand(0.4, 1.0) * 64, p.rand(0.05, 0.16) * 64, -(0.15 + p.rand(-0.2, 0.2)), furColour(L, p.r()), 0.9, { dry: 0.6, taper: 0.9 });
  }
  for (let k = 0; k < 5; k++) {
    const x = -3.0 + k * 0.5;
    p.stroke(X(x), Y(0.12), X(x + 0.04), Y(0.5), 0.18 * 64, P.tooth, 0.95, { dry: 0.1, taper: 1, bristles: 4 });
  }
  p.grain(0.3);
  return p;
}

/** Ear-local: base centre at (0, 0), tip up. `far` paints the darker far ear. */
export const CAT_EAR: Region = { x0: -1.6, x1: 1.6, y0: -0.4, y1: 3.4, ppu: 64 };

export function paintCatEar(far: boolean, seed: number): Painter {
  const { p, X, Y } = painterFor(CAT_EAR, seed);
  const inside = (x: number, y: number) => y >= -0.3 && y <= 3.1 && Math.abs(x) < 1.35 * (1 - y / 3.2);
  for (let i = 0; i < 260; i++) {
    const x = p.rand(-1.5, 1.5);
    const y = p.rand(-0.3, 3.2);
    if (!inside(x, y)) continue;
    const inner = Math.abs(x) < 0.6 * (1 - y / 3.2) && y > 0.3;
    const L = far ? 0.35 : inner ? 0.3 : 0.8 + p.rand(-0.2, 0.15);
    p.daub(X(x), Y(y), p.rand(0.4, 1.0) * 64, p.rand(0.05, 0.14) * 64, -(Math.PI / 2 - x * 0.4), furColour(L, p.r()), 0.9, { dry: 0.6, taper: 1 });
  }
  // Tufts at the tip.
  for (let i = 0; i < 8; i++) p.stroke(X(0), Y(2.7), X(p.rand(-0.4, 0.5)), Y(3.35), 0.06 * 64, far ? P.furShade : P.furWhite, 0.8, { dry: 0.5, taper: 1, bristles: 3 });
  p.grain(0.3);
  return p;
}

/** Paw-local: centre at (0, 0); claws point to -x. */
export const CAT_PAW: Region = { x0: -2.1, x1: 1.8, y0: -1.2, y1: 1.2, ppu: 64 };

export function paintCatPaw(): Painter {
  const { p, X, Y } = painterFor(CAT_PAW, 101);
  const pad: Ell = [0, 0, 1.45, 0.85];
  for (let i = 0; i < 320; i++) {
    const x = p.rand(-1.6, 1.7);
    const y = p.rand(-1, 1);
    const d = inEll(x, y, pad);
    if (d > 1.1) continue;
    const L = 0.85 + y * 0.12 + p.rand(-0.15, 0.1);
    p.daub(X(x), Y(y), p.rand(0.35, 0.9) * 64, p.rand(0.05, 0.14) * 64, -(0.1 + p.rand(-0.25, 0.25)), furColour(L, p.r()), 0.9, { dry: 0.55, taper: 0.9 });
  }
  for (let k = 0; k < 3; k++) {
    const y = 0.32 - k * 0.3;
    p.stroke(X(-1.25), Y(y), X(-1.95), Y(y - 0.18), 0.16 * 64, P.tooth, 0.95, { dry: 0.1, taper: 1, bristles: 4, bend: 0.25 });
  }
  p.grain(0.3);
  return p;
}

/** A loose streak of tail fur (flutters in the wind). len x 0.8 units. */
export function paintStreak(seed: number, len: number): Painter {
  const ppu = 40;
  const p = new Painter(Math.round(len * ppu), Math.round(0.8 * ppu), seed);
  for (let i = 0; i < 7; i++) {
    const y = p.rand(8, 24);
    const c = p.r() < 0.25 ? mix(P.furShade, P.furBlue, p.r()) : mix(P.catStreak, P.furDeep, p.r());
    p.stroke(p.rand(0, 10), y, p.w - p.rand(0, len * 10), y + p.rand(-5, 5), p.rand(3, 9), c, p.rand(0.5, 0.9), { dry: 0.85, taper: 0.9 });
  }
  p.fadeX(0.7, 1);
  return p;
}

/** Paints the Cat's glowing eye socket glow (soft amber dry strokes): 2 x 1.4 units. */
export function paintEyeGlow(): Painter {
  const p = new Painter(128, 90, 107);
  p.glow(64, 45, 58, 40, P.catEye, 0.3);
  for (let i = 0; i < 30; i++) p.daub(64 + p.rand(-34, 34), 45 + p.rand(-20, 20), p.rand(14, 30), p.rand(2, 5), p.rand(-0.4, 0.4), mix(P.catEye, P.horizonGold, p.r()), 0.2, { dry: 0.7 });
  return p;
}

// --- Sigga ----------------------------------------------------------------

export const SIGGA_FRAMES = ['run0', 'run1', 'run2', 'run3', 'run4', 'run5', 'idle', 'jump', 'fall', 'slide', 'brace', 'crawl'] as const;
export type SiggaFrame = (typeof SIGGA_FRAMES)[number];

/** Sigga frames: 1.8 x 2.0 units at 96 px/unit, feet at the bottom centre, facing left. */
export const SIGGA_W = 1.8;
export const SIGGA_H = 2.0;
const SPPU = 96;

interface Pose {
  /** Torso lean (radians, + = forward/left). */
  lean: number;
  hip: number;
  thighN: number;
  shinN: number;
  thighF: number;
  shinF: number;
  armN: number;
  foreN: number;
  armF: number;
  foreF: number;
}

function poseFor(f: SiggaFrame): Pose {
  if (f.startsWith('run')) {
    const ph = (Number(f[3]) / 6) * Math.PI * 2;
    const s = Math.sin(ph);
    const c = Math.cos(ph);
    return {
      lean: 0.3,
      hip: 0.6 + Math.abs(c) * 0.04,
      thighN: s * 0.75,
      shinN: s * 0.75 - 0.25 - Math.max(0, -c) * 1.0,
      thighF: -s * 0.75,
      shinF: -s * 0.75 - 0.25 - Math.max(0, c) * 1.0,
      armN: -s * 0.9,
      foreN: -s * 0.9 + 1.1,
      armF: s * 0.9,
      foreF: s * 0.9 + 1.1,
    };
  }
  switch (f) {
    case 'jump':
      return { lean: 0.15, hip: 0.66, thighN: 1.1, shinN: -0.3, thighF: -0.3, shinF: -1.2, armN: 2.4, foreN: 2.6, armF: -0.6, foreF: 0.4 };
    case 'fall':
      return { lean: 0.05, hip: 0.64, thighN: 0.5, shinN: 0.1, thighF: -0.2, shinF: -0.6, armN: 1.8, foreN: 2.4, armF: 1.4, foreF: 2.0 };
    case 'slide':
      return { lean: -1.15, hip: 0.22, thighN: 1.45, shinN: 1.55, thighF: 1.3, shinF: 1.2, armN: -1.6, foreN: -1.4, armF: -1.2, foreF: -0.9 };
    case 'brace':
      return { lean: 0.7, hip: 0.36, thighN: 1.3, shinN: -0.3, thighF: 0.9, shinF: -0.6, armN: 1.6, foreN: 2.8, armF: 1.3, foreF: 2.6 };
    case 'crawl':
      return { lean: 1.35, hip: 0.4, thighN: 0.2, shinN: -1.5, thighF: -0.3, shinF: -1.6, armN: 0.1, foreN: 0.1, armF: 0.5, foreF: 0.4 };
    default:
      return { lean: 0.05, hip: 0.62, thighN: 0.08, shinN: 0, thighF: -0.08, shinF: 0, armN: 0.15, foreN: 0.4, armF: -0.15, foreF: 0.2 };
  }
}

export function paintSigga(f: SiggaFrame, seed: number): Painter {
  const p = new Painter(SIGGA_W * SPPU, SIGGA_H * SPPU, seed);
  const pose = poseFor(f);
  const ox = (SIGGA_W / 2) * SPPU;
  const oy = SIGGA_H * SPPU - 3;
  // Units -> canvas. Angles: 0 = straight down for limbs, + swings toward -x (forward).
  const at = (x: number, y: number): [number, number] => [ox + x * SPPU, oy - y * SPPU];
  const limb = (from: [number, number], ang: number, len: number): [number, number] => [from[0] - Math.sin(ang) * len, from[1] - Math.cos(ang) * len];
  const hip: [number, number] = [0, pose.hip];
  const shoulder = limb(hip, Math.PI - pose.lean, 0.42);
  const neck = limb(hip, Math.PI - pose.lean, 0.48);
  const head = limb(hip, Math.PI - pose.lean, 0.6);
  const seg = (a: [number, number], b: [number, number], w: number, c: number, alpha = 1) => {
    const [x0, y0] = at(...a);
    const [x1, y1] = at(...b);
    p.stroke(x0, y0, x1, y1, w * SPPU, c, alpha, { dry: 0.1, taper: 0.3, bristles: 6, jitter: 0.1, body: 0.92 });
  };
  const leg = (thigh: number, shin: number, shade: number) => {
    const knee = limb(hip, thigh, 0.3);
    const foot = limb(knee, shin, 0.3);
    const tc = mix(P.trousers, 0x000000, shade);
    seg(hip, knee, 0.15, tc);
    seg(knee, foot, 0.12, tc);
    const toe: [number, number] = [foot[0] - 0.12, foot[1] + 0.02];
    seg(foot, toe, 0.11, mix(P.boots, 0x000000, shade));
  };
  const arm = (upper: number, fore: number, shade: number) => {
    const elbow = limb(shoulder, upper, 0.22);
    const hand = limb(elbow, fore, 0.2);
    seg(shoulder, elbow, 0.11, mix(P.tunic, 0x000000, shade));
    seg(elbow, hand, 0.09, mix(P.tunic, 0x000000, shade));
    seg(hand, limb(hand, fore, 0.05), 0.08, mix(P.skin, P.skinShadow, shade));
  };

  arm(pose.armF, pose.foreF, 0.35);
  leg(pose.thighF, pose.shinF, 0.35);
  // Torso: a short tunic flaring at the hem.
  seg(hip, shoulder, 0.3, P.tunic);
  const hemL = limb(hip, pose.lean * 0.3 - 0.35, 0.12);
  const hemR = limb(hip, pose.lean * 0.3 + 0.35, 0.12);
  seg(hemL, hemR, 0.16, mix(P.tunic, 0x000000, 0.15));
  leg(pose.thighN, pose.shinN, 0);
  seg(shoulder, neck, 0.12, P.skin);
  // Head.
  const [hx, hy] = at(...head);
  for (let i = 0; i < 6; i++) p.daub(hx + p.rand(-2, 2), hy + p.rand(-2, 2), 0.24 * SPPU, 0.11 * SPPU, p.rand(0, Math.PI), mix(P.skin, P.skinShadow, p.rand(0, 0.2)), 1, { dry: 0.05, bristles: 5, body: 0.95 });
  p.daub(hx + 0.09 * SPPU, hy + 0.03 * SPPU, 0.14 * SPPU, 0.08 * SPPU, 1.2, P.woolShadow, 0.95, { dry: 0.1, bristles: 4, body: 0.9 });
  // The red cap on top of the head, flopping back, with its white pompom:
  // the second-brightest thing on screen.
  const up = Math.PI - pose.lean;
  const capBase = limb(head, up, 0.07);
  const capTip = limb(capBase, up + 1.25, 0.3);
  const [cx0, cy0] = at(...capBase);
  const [cx1, cy1] = at(...capTip);
  for (let i = 0; i < 3; i++) p.stroke(cx0 - 0.06 * SPPU + p.rand(-1, 1), cy0 + p.rand(-1, 1), cx1, cy1, 0.2 * SPPU, P.capRed, 1, { dry: 0.02, taper: 1, bristles: 6, bend: 0.2, jitter: 0.06, body: 0.95 });
  const brim = limb(head, up, 0.02);
  const [bx, by] = at(...brim);
  p.daub(bx, by, 0.27 * SPPU, 0.06 * SPPU, pose.lean * 0.6, mix(P.capRed, P.pompom, 0.55), 1, { dry: 0.05, bristles: 4, body: 0.95 });
  for (let i = 0; i < 5; i++) p.daub(cx1 + p.rand(-1.5, 1.5), cy1 + p.rand(-1.5, 1.5), 0.11 * SPPU, 0.07 * SPPU, p.rand(0, Math.PI), P.pompom, 1, { dry: 0.05, bristles: 3, body: 0.95 });
  arm(pose.armN, pose.foreN, 0);
  return p;
}
