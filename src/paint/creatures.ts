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

/** Distance from a point to a segment, in units. */
function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

/** A capsule (limb segment) as an "inside" measure: < 1 is inside. */
type Shape = (x: number, y: number) => number;
const cap = (ax: number, ay: number, bx: number, by: number, r0: number, r1: number): Shape => (x, y) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return segDist(x, y, ax, ay, bx, by) / (r0 + (r1 - r0) * t);
};
const ell = (e: Ell): Shape => (x, y) => Math.sqrt(inEll(x, y, e));
const union = (...s: Shape[]): Shape => (x, y) => Math.min(...s.map((f) => f(x, y)));

const FUR_RAMP: Array<[number, number]> = [
  [0, P.catStreak],
  [0.22, P.furDeep],
  [0.45, P.furShade],
  [0.68, P.furBlue],
  [0.88, P.furWhite],
  [1, P.furCream],
];
/** A smooth value ramp for fur (dark navy -> blue-grey -> white -> cream). */
function furSmooth(L: number): number {
  const v = Math.max(0, Math.min(1, L));
  for (let i = 0; i < FUR_RAMP.length - 1; i++) {
    const [a, ca] = FUR_RAMP[i];
    const [b, cb] = FUR_RAMP[i + 1];
    if (v <= b) return mix(ca, cb, (v - a) / (b - a));
  }
  return P.furCream;
}

/**
 * Fills a shape with fur the way a painter would: first big value masses
 * (a smooth underpaint following the light), then broad soft strokes along
 * the fur, and fine strokes only where the light catches it.
 */
function furFill(
  p: Painter, r: Region, X: (x: number) => number, Y: (y: number) => number,
  inside: Shape, flow: (x: number, y: number) => number, light: (x: number, y: number) => number, density: number, scale = 1,
) {
  const u = r.ppu;
  const img = p.ctx;
  const step = 3;
  for (let py = 0; py < p.h; py += step)
    for (let px = 0; px < p.w; px += step) {
      const x = r.x0 + px / u;
      const y = r.y1 - py / u;
      if (inside(x, y) < 0.9) {
        img.fillStyle = '#' + furSmooth(light(x, y) - 0.12).toString(16).padStart(6, '0');
        img.fillRect(px, py, step, step);
      }
    }
  const area = (r.x1 - r.x0) * (r.y1 - r.y0);
  const passes = [
    { n: 0.7, len: [1.4, 3.0], w: [0.22, 0.45], lift: -0.06, a: 0.75, min: -1 },
    { n: 1.0, len: [0.8, 1.9], w: [0.1, 0.22], lift: 0.02, a: 0.75, min: -1 },
    { n: 0.9, len: [0.5, 1.2], w: [0.04, 0.1], lift: 0.12, a: 0.85, min: 0.45 },
  ];
  for (const ps of passes) {
    const n = Math.round(area * density * ps.n);
    for (let i = 0; i < n; i++) {
      const x = p.rand(r.x0, r.x1);
      const y = p.rand(r.y0, r.y1);
      const d = inside(x, y);
      if (d > 1.1) continue;
      const L0 = light(x, y);
      if (L0 < ps.min) continue;
      const L = L0 + ps.lift + p.rand(-0.07, 0.07);
      p.daub(X(x), Y(y), p.rand(ps.len[0], ps.len[1]) * scale * u, p.rand(ps.w[0], ps.w[1]) * scale * u, -(flow(x, y) + p.rand(-0.15, 0.15)), furSmooth(L), ps.a * (d > 1 ? 0.55 : 1), { dry: 0.5, taper: 0.9, jitter: 0.05 });
    }
  }
}

// The Cat, side on, facing left. Cat-local units: front of the head near x = 0, ground y = 0.

export const CAT_BODY: Region = { x0: -1.2, x1: 19.2, y0: 0.9, y1: 9.8, ppu: 40 };
// Cat proportions (body about 1.6x the shoulder height), heavy and low-slung:
// a deep chest, hunched shoulders above a low head, a round rump.
const BODY_SHAPE = union(
  ell([4.8, 5.0, 3.5, 3.3]), // chest
  ell([9.6, 5.2, 5.2, 3.1]), // belly and back
  ell([14.2, 5.5, 3.9, 3.4]), // haunch
  ell([6.4, 7.6, 2.9, 1.5]), // shoulder hump
  ell([2.4, 5.4, 2.4, 2.3]), // thick neck
);

export function paintCatBody(): Painter {
  const { p, X, Y } = painterFor(CAT_BODY, 71);
  const light = (x: number, y: number) => {
    // Dark charcoal-blue body; the chest and neck catch the light; a rim along the back.
    // A dark silhouette against the sky: only the throat and chest catch the light.
    const chest = Math.max(0, 1 - Math.hypot((x - 3.0) / 3.2, (y - 4.2) / 2.6));
    return 0.1 + chest * 0.45;
  };
  const flow = (x: number, y: number) => {
    if (x < 7 && y < 5.2) return -1.25; // chest fur falls down
    if (y < 3.3) return -1.4; // belly fur hangs
    if (x > 11.5) return 0.1 - (y - 5.5) * 0.28; // round the haunch
    return 0.1 + (7.6 - y) * 0.03;
  };
  furFill(p, CAT_BODY, X, Y, BODY_SHAPE, flow, light, 2.6, 1.15);
  // Shaggy fringe hanging under the belly.
  for (let i = 0; i < 120; i++) {
    const x = p.rand(3, 17);
    let y = 2;
    while (y < 7 && BODY_SHAPE(x, y) > 0.95) y += 0.05;
    p.daub(X(x), Y(y - 0.3), p.rand(0.6, 1.2) * 40, p.rand(0.06, 0.14) * 40, Math.PI / 2 - 0.25 + p.rand(-0.2, 0.2), furSmooth(light(x, y) - 0.05), 0.8, { dry: 0.7, taper: 1 });
  }
  // Moonlit rim along the back.
  for (let i = 0; i < 260; i++) {
    const x = p.rand(1.5, 18);
    let y = 9.6;
    while (y > 3 && BODY_SHAPE(x, y) > 0.97) y -= 0.05;
    const slope = 0.1 + (x > 12 ? -0.35 : x < 4 ? 0.5 : 0);
    p.daub(X(x), Y(y - p.rand(0, 0.35)), p.rand(0.7, 1.6) * 40, p.rand(0.04, 0.09) * 40, -(slope + p.rand(-0.2, 0.2)), mix(P.furBlue, P.frost, p.r()), 0.75, { dry: 0.6, taper: 1 });
  }
  p.grain(0.3);
  return p;
}

/** Leg-local: the pivot (shoulder or hip) is at (0, 0); the paw rests at y = -H. */
export const CAT_FRONT_LEG: Region = { x0: -2.3, x1: 1.8, y0: -4.8, y1: 1.4, ppu: 48 };
export const FRONT_LEG_H = 4.6;
export const CAT_HIND_LEG: Region = { x0: -2.8, x1: 2.6, y0: -5.0, y1: 2.2, ppu: 48 };
export const HIND_LEG_H = 4.8;

export function paintCatLeg(kind: 'front' | 'hind', near: boolean, seed: number): Painter {
  const r = kind === 'front' ? CAT_FRONT_LEG : CAT_HIND_LEG;
  const { p, X, Y } = painterFor(r, seed);
  const shade = near ? 0 : -0.14;
  let pawX: number;
  let pawY: number;
  if (kind === 'front') {
    pawY = -FRONT_LEG_H + 0.48;
    pawX = -0.65;
    // Thick foreleg with a slight wrist bend and a big round paw.
    const shape = union(cap(0, 0.3, -0.1, -2.6, 1.35, 0.9), cap(-0.1, -2.6, -0.3, pawY, 0.85, 0.7), ell([pawX, pawY, 1.15, 0.52]));
    const light = (_x: number, y: number) => shade + 0.2 + (y < pawY + 0.6 ? 0.42 : Math.max(0, (-y - 2.2) / 2.4) * 0.22);
    furFill(p, r, X, Y, shape, (_x, y) => (y < pawY + 0.35 ? Math.PI - 0.1 : -Math.PI / 2 + 0.12), light, 9, 0.5);
  } else {
    pawY = -HIND_LEG_H + 0.45;
    pawX = -0.4;
    // Crouched hind leg: a big thigh, the knee forward, the hock back, then down to the paw.
    const knee: [number, number] = [-1.1, -2.2];
    const hock: [number, number] = [1.2, -3.3];
    const shape = union(ell([-0.1, -0.6, 2.2, 2.5]), cap(...knee, ...hock, 1.0, 0.62), cap(...hock, pawX + 0.25, pawY, 0.6, 0.6), ell([pawX, pawY, 1.1, 0.48]));
    const light = (_x: number, y: number) => shade + 0.12 + (y < pawY + 0.6 ? 0.36 : 0);
    const flow = (_x: number, y: number) => (y > -1.6 ? -1.95 : y > -3.3 ? -0.5 : y > pawY + 0.35 ? -1.75 : Math.PI - 0.1);
    furFill(p, r, X, Y, shape, flow, light, 8, 0.5);
  }
  // Toes.
  for (let k = 0; k < 3; k++) p.stroke(X(pawX - 0.7 + k * 0.38), Y(pawY - 0.45), X(pawX - 0.6 + k * 0.38), Y(pawY - 0.05), 0.05 * r.ppu, P.furDeep, 0.7, { dry: 0.3, bristles: 2 });
  if (kind === 'front' && near) {
    for (let k = 0; k < 3; k++) p.stroke(X(pawX - 1.05), Y(pawY - 0.05 - k * 0.14), X(pawX - 1.4), Y(pawY - 0.22 - k * 0.14), 0.07 * r.ppu, P.tooth, 0.9, { dry: 0.1, taper: 1, bristles: 3, bend: 0.3 });
  }
  p.grain(0.3);
  return p;
}

/** Tail-local: the root is at (0, 0); the tail sweeps back and curls up, its tip dissolving. */
export const CAT_TAIL: Region = { x0: -1.4, x1: 9.5, y0: -1.8, y1: 9.5, ppu: 40 };

export function paintCatTail(): Painter {
  const { p, X, Y } = painterFor(CAT_TAIL, 117);
  const P0 = [0, 0];
  const P1 = [3.6, 0.8];
  const P2 = [3.4, 7.2];
  const at = (t: number) => {
    const u = 1 - t;
    return [u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0], u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1]];
  };
  const tan = (t: number) => {
    const a = at(Math.max(0, t - 0.01));
    const b = at(Math.min(1, t + 0.01));
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  for (const [n, w0, w1, lift] of [[500, 0.2, 0.4, -0.3], [800, 0.08, 0.2, 0], [500, 0.04, 0.1, 0.12]] as const) {
    for (let i = 0; i < n; i++) {
      const t = Math.pow(p.r(), 0.9);
      const [cx, cy] = at(t);
      const a = tan(t);
      const width = 1.5 * (1 - 0.4 * t);
      const off = p.rand(-1, 1) * width;
      const x = cx - Math.sin(a) * off;
      const y = cy + Math.cos(a) * off;
      const topSide = off > width * 0.3;
      const L = 0.12 + (topSide ? 0.22 : 0) + lift + p.rand(-0.1, 0.1);
      const alpha = t > 0.8 ? 0.9 * (1 - (t - 0.8) * 3) : 0.92;
      p.daub(X(x), Y(y), p.rand(0.8, 2.0) * 40, p.rand(w0, w1) * 40, -(a + p.rand(-0.15, 0.15)), furSmooth(L + 0.06), alpha * 0.85, { dry: 0.6, taper: 0.9, jitter: 0.05 });
    }
  }
  // The tip blows away in long dark streaks.
  for (let i = 0; i < 40; i++) {
    const t = p.rand(0.75, 1);
    const [x, y] = at(t);
    const a = tan(t) + p.rand(-0.5, 0.3);
    p.daub(X(x + Math.cos(a) * 1.2), Y(y + Math.sin(a) * 1.2), p.rand(1.5, 3) * 40, p.rand(0.04, 0.14) * 40, -a, mix(P.catStreak, P.furDeep, p.r()), p.rand(0.3, 0.7), { dry: 0.9, taper: 0.9 });
  }
  p.grain(0.3);
  return p;
}

/** Head-local units; the skull centre is (0, 0). Designed outline of a cat's head in profile, facing left. */
export const CAT_HEAD: Region = { x0: -5.4, x1: 3.4, y0: -2.9, y1: 2.6, ppu: 72 };
export const EYE_POS: [number, number] = [-1.3, 0.5];
/** The hinge of the jaw (the corner of the mouth). */
export const JAW_HINGE: [number, number] = [-0.8, -1.12];

type Pt = [number, number];
/** Builds a canvas path from a start point and cubic/quadratic segments in head units. */
function headPath(X: (x: number) => number, Y: (y: number) => number, start: Pt, segs: Array<Pt[]>) {
  const path = new Path2D();
  path.moveTo(X(start[0]), Y(start[1]));
  for (const s of segs) {
    if (s.length === 1) path.lineTo(X(s[0][0]), Y(s[0][1]));
    else if (s.length === 2) path.quadraticCurveTo(X(s[0][0]), Y(s[0][1]), X(s[1][0]), Y(s[1][1]));
    else path.bezierCurveTo(X(s[0][0]), Y(s[0][1]), X(s[1][0]), Y(s[1][1]), X(s[2][0]), Y(s[2][1]));
  }
  path.closePath();
  return path;
}

/** Paints `n` fur strokes clipped to a path, with a smooth value underpaint first. */
function clippedFur(p: Painter, r: Region, path: Path2D, light: (x: number, y: number) => number, flow: (x: number, y: number) => number, n: number, len: [number, number], w: [number, number]) {
  const g = p.ctx;
  const u = r.ppu;
  g.save();
  g.clip(path);
  const step = 3;
  for (let py = 0; py < p.h; py += step)
    for (let px = 0; px < p.w; px += step) {
      const x = r.x0 + px / u;
      const y = r.y1 - py / u;
      g.fillStyle = '#' + furSmooth(light(x, y) - 0.06).toString(16).padStart(6, '0');
      g.fillRect(px, py, step, step);
    }
  for (let i = 0; i < n; i++) {
    const px = p.rand(0, p.w);
    const py = p.rand(0, p.h);
    if (!g.isPointInPath(path, px, py)) continue;
    const x = r.x0 + px / u;
    const y = r.y1 - py / u;
    const L = light(x, y) + p.rand(-0.06, 0.08);
    p.daub(px, py, p.rand(len[0], len[1]) * u, p.rand(w[0], w[1]) * u, -(flow(x, y) + p.rand(-0.15, 0.15)), furSmooth(L), 0.85, { dry: 0.45, taper: 0.9, jitter: 0.04 });
  }
  g.restore();
}

const headLight = (x: number, y: number) => {
  // A pale mask on the muzzle, chin and cheeks; a blue-grey forehead; a darker crown and nape.
  const mask = Math.max(0, 1 - Math.hypot((x + 2.0) / 1.7, (y + 0.55) / 1.25));
  const cheek = Math.max(0, 1 - Math.hypot((x + 0.6) / 1.5, (y + 0.9) / 0.9));
  let L = 0.58 + mask * 0.4 + cheek * 0.3;
  if (y > 0.8) L -= (y - 0.8) * 0.22;
  if (x > 0.2) L -= (x - 0.2) * 0.26;
  // The cheek ruff crease: a soft shadow from behind the eye down to the jaw.
  const crease = Math.abs(x - (0.35 - (y + 0.2) * 0.35));
  if (crease < 0.4 && y < 0.4 && y > -1.9) L -= (0.4 - crease) * 0.45;
  return L;
};
const headFlow = (x: number, y: number) => {
  if (y < -1.0 && x > -0.9) return -0.9; // the ruff hangs down and back
  return Math.atan2(y + 0.1, x + 2.7) * 0.55; // fur grows back from the nose
};

export function paintCatHead(): Painter {
  const { p, X, Y } = painterFor(CAT_HEAD, 83);
  const g = p.ctx;
  const outline = headPath(X, Y, [-2.55, -0.05], [
    [[-2.45, 0.3], [-2.0, 0.62]], // nose bridge up to the stop
    [[-1.45, 1.55], [0.2, 1.62]], // forehead to crown
    [[1.35, 1.65], [1.8, 0.7]], // back of the skull
    [[2.2, 0.0], [2.15, -0.9]], // nape
    [[1.9, -1.8], [0.9, -2.1]], // ruff, lower back
    [[0.0, -2.15], [-0.6, -1.7]], // ruff, under the jaw hinge
    [[-0.8, -1.12]], // corner of the mouth
    [[-1.5, -1.02], [-2.15, -0.98]], // mouth line to the upper lip
    [[-2.6, -0.95], [-2.62, -0.45]], // whisker pad bulge
    [[-2.7, -0.2], [-2.55, -0.05]], // back to the nose
  ]);
  // Shaggy ruff and nape fur first, so the clean face edge sits on top of it.
  for (let i = 0; i < 160; i++) {
    const t = p.r();
    const x = 2.3 - t * 2.8 + p.rand(-0.2, 0.2);
    const y = -0.6 - Math.sin(t * Math.PI) * 1.6 + p.rand(-0.2, 0.2);
    const a = -2.2 - t * 0.5;
    p.daub(X(x), Y(y), p.rand(0.35, 0.7) * 72, p.rand(0.05, 0.11) * 72, -a, furSmooth(0.4 + p.rand(-0.15, 0.15) - x * 0.1), 0.85, { dry: 0.6, taper: 1, jitter: 0.04 });
  }
  for (let i = 0; i < 50; i++) {
    const t = p.r();
    p.daub(X(1.6 + t * 0.8), Y(1.4 - t * 2.0), p.rand(0.4, 0.8) * 72, p.rand(0.05, 0.1) * 72, -(0.1 - t * 0.8), furSmooth(0.22 + p.rand(-0.08, 0.1)), 0.8, { dry: 0.6, taper: 1 });
  }
  clippedFur(p, CAT_HEAD, outline, headLight, headFlow, 2600, [0.22, 0.6], [0.04, 0.1]);
  // Shaggy dark fur over the back of the skull and the nape, so the pale face melts into the dark body.
  for (let i = 0; i < 220; i++) {
    const t = p.r();
    const ang = 1.25 - t * 2.9; // around the back edge, from the crown down to under the ruff
    const rx = 1.75 + p.rand(-0.45, 0.4);
    const x = 0.1 + Math.cos(ang) * rx;
    const y = -0.2 + Math.sin(ang) * rx * 1.05;
    const dir = ang - 0.55 + p.rand(-0.2, 0.2);
    const len = p.rand(0.35, 0.8);
    p.daub(X(x), Y(y), len * 72, p.rand(0.05, 0.1) * 72, -dir, furSmooth(0.12 + p.rand(-0.06, 0.12) + Math.max(0, -ang) * 0.06), 0.8, { dry: 0.55, taper: 1, jitter: 0.04 });
  }
  // A soft edge of fine fur just outside the forehead and crown.
  for (let i = 0; i < 70; i++) {
    const t = p.r();
    const x = -2.0 + t * 3.6;
    const y = 0.8 + Math.sin(t * Math.PI * 0.95) * 1.25;
    p.daub(X(x), Y(y + 0.05), p.rand(0.25, 0.5) * 72, 0.04 * 72, -(0.3 - t * 0.9), furSmooth(headLight(x, y) - 0.05), 0.6, { dry: 0.6, taper: 1 });
  }
  // Forehead tabby marks: a broken "M" running back over the crown.
  for (const [x0, y0, x1, y1] of [[-1.55, 1.15, -0.9, 1.85], [-1.15, 0.95, -0.3, 1.9], [-0.7, 0.85, 0.3, 1.8], [-0.2, 0.75, 0.9, 1.55]]) {
    p.stroke(X(x0), Y(y0), X(x1), Y(y1), 0.12 * 72, mix(P.furDeep, P.catStreak, 0.4), 0.65, { dry: 0.5, taper: 1, bend: 0.15 });
  }
  // Almond eye socket, a dark line at the inner corner, a pale lower lid.
  const [ex, ey] = EYE_POS;
  g.save();
  g.translate(X(ex), Y(ey));
  g.rotate(-0.15);
  g.fillStyle = '#' + mix(P.catStreak, P.furDeep, 0.3).toString(16).padStart(6, '0');
  g.beginPath();
  g.ellipse(0, 0, 0.54 * 72, 0.31 * 72, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  p.stroke(X(ex - 0.55), Y(ey - 0.05), X(ex - 1.0), Y(ey - 0.4), 0.07 * 72, P.catStreak, 0.8, { dry: 0.2, taper: 1, bristles: 3 });
  p.stroke(X(ex - 0.5), Y(ey - 0.34), X(ex + 0.55), Y(ey - 0.22), 0.1 * 72, P.furWhite, 0.8, { dry: 0.3, taper: 1, bend: 0.15, bristles: 4 });
  // Nose: a small dark-rose wedge at the tip, and the line down to the lip.
  g.fillStyle = '#' + mix(mix(P.nose, P.mouthDeep, 0.55), P.furShade, 0.3).toString(16).padStart(6, '0');
  g.beginPath();
  g.moveTo(X(-2.66), Y(-0.04));
  g.lineTo(X(-2.38), Y(-0.02));
  g.lineTo(X(-2.56), Y(-0.27));
  g.closePath();
  g.fill();
  p.stroke(X(-2.5), Y(-0.28), X(-2.42), Y(-0.85), 0.04 * 72, P.furDeep, 0.8, { dry: 0.1, bristles: 2 });
  // The lip line.
  p.stroke(X(-2.2), Y(-0.98), X(-0.85), Y(-1.1), 0.05 * 72, P.catStreak, 0.75, { dry: 0.2, bristles: 2, bend: -0.05 });
  // One upper fang over the lower lip.
  p.stroke(X(-1.95), Y(-0.98), X(-1.9), Y(-1.42), 0.14 * 72, P.tooth, 0.95, { dry: 0.05, taper: 1, bristles: 4 });
  // Whisker-pad dots and whiskers.
  for (let i = 0; i < 9; i++) p.daub(X(-2.35 + p.rand(-0.22, 0.25)), Y(-0.62 + p.rand(-0.2, 0.18)), 4, 4, 0, P.furShade, 0.7, { dry: 0, bristles: 2 });
  for (let i = 0; i < 11; i++) {
    const sx = -2.3 + p.rand(-0.2, 0.25);
    const sy = -0.62 + p.rand(-0.2, 0.15);
    const fwd = i < 7;
    const a = fwd ? Math.PI + p.rand(-0.4, 0.25) : p.rand(-0.45, 0.05);
    const len = fwd ? p.rand(2.0, 2.8) : p.rand(1.6, 2.2);
    p.stroke(X(sx), Y(sy), X(sx + Math.cos(a) * len), Y(sy + Math.sin(a) * len), 0.03 * 72, mix(P.furWhite, P.frost, p.r()), 0.85, { dry: 0.2, taper: 1, bristles: 2, bend: fwd ? 0.08 : -0.08 });
  }
  p.grain(0.25);
  return p;
}

/** The inside of the mouth (head units): behind the jaw, seen when the jaw drops. */
export const CAT_MOUTH: Region = { x0: -2.4, x1: -0.5, y0: -2.0, y1: -0.85, ppu: 72 };

export function paintCatMouth(): Painter {
  const { p, X, Y } = painterFor(CAT_MOUTH, 89);
  for (let i = 0; i < 80; i++) {
    const x = p.rand(-2.2, -0.75);
    const y = p.rand(-1.8, -1.0);
    p.daub(X(x), Y(y), p.rand(0.3, 0.6) * 72, p.rand(0.08, 0.18) * 72, p.rand(-0.3, 0.3), y > -1.3 ? mix(P.mouthDeep, P.catStreak, p.rand(0, 0.5)) : mix(P.mouthDeep, P.mouthRed, p.rand(0.2, 0.7)), 0.95, { dry: 0.2 });
  }
  return p;
}

/** Jaw-local: the hinge (corner of the mouth) is at (0, 0); the chin extends to -x. */
export const CAT_JAW: Region = { x0: -1.6, x1: 0.5, y0: -0.75, y1: 0.25, ppu: 72 };

export function paintCatJaw(): Painter {
  const { p, X, Y } = painterFor(CAT_JAW, 97);
  const [hx, hy] = JAW_HINGE;
  const J = (x: number, y: number): Pt => [x - hx, y - hy];
  const chin = headPath(X, Y, J(-2.12, -1.0), [
    [J(-1.5, -1.04), J(-0.78, -1.12)],
    [J(-0.55, -1.3), J(-0.62, -1.52)],
    [J(-1.2, -1.75), J(-1.8, -1.55)],
    [J(-2.2, -1.42), J(-2.12, -1.0)],
  ]);
  clippedFur(p, CAT_JAW, chin, (_x, y) => 0.8 + y * 0.25, () => 0.2, 500, [0.2, 0.45], [0.04, 0.08]);
  // Small lower teeth along the front.
  for (const x of [-1.25, -1.05]) p.stroke(X(x), Y(0.02), X(x + 0.02), Y(0.18), 0.07 * 72, P.tooth, 0.9, { dry: 0.05, taper: 1, bristles: 3 });
  return p;
}

/** Ear-local: base centre at (0, 0), tip up and leaning back. */
export const CAT_EAR: Region = { x0: -1.1, x1: 1.3, y0: -0.4, y1: 2.4, ppu: 72 };

export function paintCatEar(far: boolean, seed: number): Painter {
  const { p, X, Y } = painterFor(CAT_EAR, seed);
  const outer = headPath(X, Y, [-0.85, -0.3], [[[-0.75, 1.0], [0.05, 2.05]], [[0.3, 2.0]], [[0.9, 1.0], [0.95, -0.3]]]);
  const inner = headPath(X, Y, [-0.5, 0.0], [[[-0.4, 0.95], [0.1, 1.65]], [[0.55, 0.9], [0.55, 0.0]]]);
  const base = far ? 0.18 : 0.5;
  // Fur along the outer edges first, so the clean shape gets a soft, hairy rim.
  for (let i = 0; i < 40; i++) {
    const t = p.r();
    const front = i % 2 === 0;
    const x = front ? -0.8 + t * 0.9 : 0.92 - t * 0.65;
    const y = -0.2 + t * 2.1;
    const a = front ? 2.0 : 1.0;
    p.daub(X(x), Y(y), p.rand(0.18, 0.35) * 72, 0.035 * 72, -a, furSmooth(base - 0.05 + p.rand(-0.05, 0.1)), 0.7, { dry: 0.6, taper: 1 });
  }
  clippedFur(p, CAT_EAR, outer, (x, y) => base + (x < -0.2 ? 0.1 : -0.05) - y * 0.05, (x) => Math.PI / 2 + 0.25 - x * 0.2, 500, [0.2, 0.4], [0.04, 0.07]);
  if (!far) {
    clippedFur(p, CAT_EAR, inner, (_x, y) => 0.3 - y * 0.08, () => Math.PI / 2, 160, [0.2, 0.4], [0.03, 0.06]);
    for (let i = 0; i < 14; i++) p.stroke(X(p.rand(-0.45, 0.4)), Y(p.rand(-0.1, 0.2)), X(p.rand(-0.35, 0.3)), Y(p.rand(0.6, 1.3)), 0.03 * 72, mix(P.furWhite, P.furCream, p.r()), 0.8, { dry: 0.4, taper: 1, bristles: 2, bend: 0.1 });
  }
  // A small tuft at the tip.
  for (let i = 0; i < 3; i++) p.stroke(X(0.18), Y(1.95), X(0.25 + p.rand(-0.12, 0.12)), Y(2.32), 0.035 * 72, P.furDeep, 0.85, { dry: 0.4, taper: 1, bristles: 2 });
  p.grain(0.25);
  return p;
}

/** Soft amber glow round the eye: 1.8 x 1.2 units. */
export function paintEyeGlow(): Painter {
  const p = new Painter(128, 86, 107);
  p.glow(64, 43, 56, 38, P.catEye, 0.32);
  for (let i = 0; i < 24; i++) p.daub(64 + p.rand(-30, 30), 43 + p.rand(-16, 16), p.rand(12, 26), p.rand(2, 4), p.rand(-0.4, 0.4), mix(P.catEye, P.horizonGold, p.r()), 0.18, { dry: 0.7 });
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

export function paintSigga(f: SiggaFrame, seed: number, pompom = true): Painter {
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
  if (pompom) for (let i = 0; i < 5; i++) p.daub(cx1 + p.rand(-1.5, 1.5), cy1 + p.rand(-1.5, 1.5), 0.11 * SPPU, 0.07 * SPPU, p.rand(0, Math.PI), P.pompom, 1, { dry: 0.05, bristles: 3, body: 0.95 });
  arm(pose.armN, pose.foreN, 0);
  return p;
}

// --- Farm children and the Yule Lad -------------------------------------------

/** A child waiting at a door: 1.0 x 1.4 units at 96 px/unit, feet at the bottom. `warm` = wearing a new garment. */
export function paintChild(seed: number, warm: boolean, garment: number = P.capRed): Painter {
  const p = new Painter(96, 134, seed);
  const S = 96;
  const solid = { dry: 0.08, taper: 0.3, bristles: 5, body: 0.92 };
  const coat = mix(P.furShade, P.nightBlue, 0.4);
  // Legs, thin grey coat, arms hugging itself (cold) or open (warm).
  p.stroke(42, 132, 44, 100, 0.12 * S, P.trousers, 1, solid);
  p.stroke(54, 132, 52, 100, 0.12 * S, mix(P.trousers, 0, 0.3), 1, solid);
  p.stroke(48, 102, 48, 62, 0.3 * S, coat, 1, solid);
  if (warm) {
    p.stroke(34, 66, 26, 92, 0.09 * S, coat, 1, solid);
    p.stroke(62, 66, 70, 92, 0.09 * S, coat, 1, solid);
  } else {
    p.stroke(36, 68, 56, 80, 0.09 * S, coat, 1, solid);
    p.stroke(60, 68, 42, 82, 0.09 * S, mix(coat, 0, 0.2), 1, solid);
  }
  for (let i = 0; i < 5; i++) p.daub(48 + p.rand(-2, 2), 46 + p.rand(-2, 2), 0.22 * S, 0.1 * S, p.rand(0, Math.PI), mix(P.skin, P.skinShadow, p.rand(0.1, 0.35)), 1, { dry: 0.05, bristles: 4, body: 0.95 });
  p.daub(48, 36, 0.24 * S, 0.08 * S, 0, mix(P.woolShadow, P.wood, 0.5), 1, { dry: 0.1, bristles: 4, body: 0.9 });
  // The new garment: a scarf wound round the neck, its end trailing.
  if (warm) {
    p.stroke(36, 60, 60, 60, 0.1 * S, garment, 1, solid);
    p.stroke(56, 60, 62, 80, 0.07 * S, garment, 1, solid);
  }
  return p;
}

/** A Yule Lad: a stocky little troll in a tall hood, with a sack. 1.5 x 2.0 units at 96 px/unit. */
export function paintYuleLad(seed: number): Painter {
  const p = new Painter(144, 192, seed);
  const S = 96;
  const coat = mix(P.wood, P.turf, 0.4);
  const solid = { dry: 0.15, taper: 0.4, bristles: 6, body: 0.9 };
  p.stroke(58, 190, 56, 160, 0.16 * S, P.boots, 1, solid);
  p.stroke(84, 190, 86, 160, 0.16 * S, P.boots, 1, solid);
  for (let i = 0; i < 4; i++) p.stroke(70 + p.rand(-6, 6), 166, 70 + p.rand(-4, 4), 96, 0.5 * S, mix(coat, P.woodShadow, p.rand(0, 0.4)), 1, solid);
  // Sack over the shoulder.
  for (let i = 0; i < 4; i++) p.daub(106 + p.rand(-6, 6), 96 + p.rand(-8, 8), 0.4 * S, 0.3 * S, p.rand(0, 3), mix(P.hay, P.wood, p.rand(0, 0.5)), 1, solid);
  // Big face, bigger nose, grey beard.
  for (let i = 0; i < 5; i++) p.daub(62 + p.rand(-3, 3), 78 + p.rand(-3, 3), 0.3 * S, 0.14 * S, p.rand(0, 3), mix(P.skin, P.skinShadow, p.rand(0.2, 0.5)), 1, { dry: 0.05, bristles: 5, body: 0.95 });
  p.daub(46, 80, 0.16 * S, 0.1 * S, 0.3, mix(P.nose, P.skin, 0.3), 1, { dry: 0.05, bristles: 4, body: 0.95 });
  for (let i = 0; i < 10; i++) p.stroke(58 + p.rand(-10, 10), 88, 60 + p.rand(-14, 14), 116 + p.rand(-6, 6), 0.05 * S, mix(P.frost, P.furShade, p.r()), 0.95, { dry: 0.4, taper: 1, bristles: 3 });
  // Tall floppy hood.
  for (let i = 0; i < 3; i++) p.stroke(70 + p.rand(-3, 3), 72, 92 + p.rand(-4, 4), 8, 0.34 * S, mix(coat, P.mouthDeep, 0.25), 1, { ...solid, taper: 1, bend: -0.3 });
  p.daub(54, 72, 0.05 * S, 0.05 * S, 0, P.skyTop, 1, { dry: 0, bristles: 2 });
  return p;
}

// --- Front views for the midnight charge -------------------------------------

/** Sigga running toward the camera: 1.2 x 1.8 units at 96 px/unit. */
export const SIGGA_FRONT = ['run0', 'run1', 'jump', 'slide'] as const;
export type SiggaFront = (typeof SIGGA_FRONT)[number];

export function paintSiggaFront(f: SiggaFront, seed: number, pompom = true): Painter {
  const p = new Painter(116, 174, seed);
  const S = 96;
  const solid = { dry: 0.08, taper: 0.3, bristles: 6, body: 0.92 };
  const low = f === 'slide';
  const base = 170;
  const hipY = low ? base - 30 : base - 0.6 * S;
  const shY = low ? hipY - 32 : hipY - 0.42 * S;
  const swing = f === 'run0' ? 1 : f === 'run1' ? -1 : 0;
  // Legs.
  if (low) {
    p.stroke(46, hipY, 26, base - 4, 0.15 * S, P.trousers, 1, solid);
    p.stroke(70, hipY, 90, base - 4, 0.15 * S, P.trousers, 1, solid);
  } else if (f === 'jump') {
    p.stroke(48, hipY, 40, hipY + 30, 0.14 * S, P.trousers, 1, solid);
    p.stroke(68, hipY, 76, hipY + 24, 0.14 * S, P.trousers, 1, solid);
  } else {
    p.stroke(48, hipY, 46, base - (swing > 0 ? 18 : 0), 0.14 * S, P.trousers, 1, solid);
    p.stroke(68, hipY, 70, base - (swing < 0 ? 18 : 0), 0.14 * S, P.trousers, 1, solid);
    p.daub(46, base - (swing > 0 ? 18 : 2), 0.16 * S, 0.08 * S, 0, P.boots, 1, solid);
    p.daub(70, base - (swing < 0 ? 18 : 2), 0.16 * S, 0.08 * S, 0, P.boots, 1, solid);
  }
  // Tunic.
  p.stroke(58, hipY + 6, 58, shY, 0.42 * S, P.tunic, 1, solid);
  // Arms pumping.
  const ay = f === 'jump' ? -26 : 0;
  p.stroke(38, shY + 4, 26 - swing * 4, shY + 34 + ay - swing * 8, 0.1 * S, P.tunic, 1, solid);
  p.stroke(78, shY + 4, 90 + swing * 4, shY + 34 + ay + swing * 8, 0.1 * S, P.tunic, 1, solid);
  // Head and cap.
  const hy = shY - 18;
  for (let i = 0; i < 6; i++) p.daub(58 + p.rand(-2, 2), hy + p.rand(-2, 2), 0.24 * S, 0.12 * S, p.rand(0, 3), mix(P.skin, P.skinShadow, p.rand(0, 0.2)), 1, { dry: 0.05, bristles: 5, body: 0.95 });
  p.daub(52, hy + 2, 3, 3, 0, P.skyTop, 1, { dry: 0, bristles: 2 });
  p.daub(64, hy + 2, 3, 3, 0, P.skyTop, 1, { dry: 0, bristles: 2 });
  for (let i = 0; i < 3; i++) p.stroke(44, hy - 8, 76 + p.rand(-2, 2), hy - 30, 0.18 * S, P.capRed, 1, { ...solid, taper: 1, bend: 0.3 });
  p.daub(58, hy - 8, 0.3 * S, 0.06 * S, 0, mix(P.capRed, P.pompom, 0.55), 1, solid);
  if (pompom) for (let i = 0; i < 4; i++) p.daub(78 + p.rand(-1, 1), hy - 30 + p.rand(-1, 1), 0.11 * S, 0.07 * S, p.rand(0, 3), P.pompom, 1, { dry: 0.05, bristles: 3, body: 0.95 });
  return p;
}

/** The Cat charging at the camera: 16 x 12 units at 40 px/unit, centre-bottom anchor. */
export function paintCatFront(open: boolean): Painter {
  const p = new Painter(640, 480, open ? 141 : 142);
  const X = (x: number) => 320 + x * 40;
  const Y = (y: number) => 480 - y * 40;
  const fill = (cx: number, cy: number, rx: number, ry: number, c: number) => {
    p.ctx.fillStyle = '#' + c.toString(16).padStart(6, '0');
    p.ctx.beginPath();
    p.ctx.ellipse(X(cx), Y(cy), rx * 40, ry * 40, 0, 0, Math.PI * 2);
    p.ctx.fill();
  };
  // Body mass behind the head, dissolving into streaks up and out.
  fill(0, 5.4, 6.4, 3.6, mix(P.catStreak, P.furDeep, 0.5));
  for (let i = 0; i < 900; i++) {
    const a = p.rand(0, Math.PI);
    const rr = Math.sqrt(p.r());
    const x = Math.cos(a) * rr * 7.4;
    const y = 5 + Math.sin(a) * rr * 4.6;
    const L = Math.max(0, 0.5 - rr * 0.4 + (y - 5) * 0.05 + p.rand(-0.15, 0.1));
    p.daub(X(x), Y(y), p.rand(0.8, 2.6) * 40, p.rand(0.06, 0.3) * 40, -Math.atan2(y - 3, x) + p.rand(-0.2, 0.2), furColour(L, p.r()), 0.85, { dry: 0.7, taper: 0.9 });
  }
  // Head: white fur radiating from the face.
  const hy = 5.4;
  fill(0, hy, 3.0, 2.7, P.furShade);
  for (let i = 0; i < 1100; i++) {
    const a = p.rand(0, Math.PI * 2);
    const rr = Math.sqrt(p.r()) * 3.3;
    const x = Math.cos(a) * rr;
    const y = hy + Math.sin(a) * rr * 0.9;
    const L = 0.95 - rr * 0.1 + Math.sin(a) * 0.08 + p.rand(-0.12, 0.08);
    p.daub(X(x), Y(y), p.rand(0.4, 1.3) * 40, p.rand(0.05, 0.16) * 40, -a + p.rand(-0.2, 0.2), furColour(L, p.r()), 0.9, { dry: 0.6, taper: 0.9 });
  }
  // Ears.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 70; i++) {
      const t = p.r();
      const x = side * (2.0 + t * 0.9) + p.rand(-0.5, 0.5) * (1 - t);
      const y = hy + 2.0 + t * 2.6;
      p.daub(X(x), Y(y), p.rand(0.3, 0.8) * 40, p.rand(0.05, 0.12) * 40, -Math.PI / 2 + side * 0.3, furColour(0.7 + p.rand(-0.3, 0.2), p.r()), 0.9, { dry: 0.6, taper: 1 });
    }
  }
  // Brows and eye sockets (the glowing eyes are separate meshes).
  for (const side of [-1, 1]) for (let i = 0; i < 14; i++) p.daub(X(side * 1.2 + p.rand(-0.4, 0.4)), Y(hy + 0.75 + p.rand(-0.2, 0.2)), 0.8 * 40, 0.14 * 40, side * 0.25, mix(P.furDeep, P.catStreak, p.r()), 0.85, { dry: 0.4 });
  // Muzzle and mouth.
  for (let i = 0; i < 8; i++) p.daub(X(p.rand(-0.2, 0.2)), Y(hy - 0.5), 0.5 * 40, 0.2 * 40, 0, mix(P.nose, P.mouthRed, 0.3), 0.9, { dry: 0.2 });
  if (open) {
    fill(0, hy - 1.7, 1.5, 0.9, P.mouthDeep);
    for (let i = 0; i < 30; i++) p.daub(X(p.rand(-1.1, 1.1)), Y(hy - 1.9 + p.rand(-0.3, 0.3)), 0.6 * 40, 0.2 * 40, p.rand(-0.3, 0.3), mix(P.mouthDeep, P.mouthRed, p.rand(0.2, 0.7)), 0.9, { dry: 0.2 });
    for (let k = -3; k <= 3; k++) {
      p.stroke(X(k * 0.38), Y(hy - 1.0), X(k * 0.38), Y(hy - 1.45 - (Math.abs(k) === 2 ? 0.25 : 0)), 0.16 * 40, P.tooth, 0.95, { dry: 0.1, taper: 1, bristles: 4 });
      p.stroke(X(k * 0.36), Y(hy - 2.5), X(k * 0.36), Y(hy - 2.15), 0.14 * 40, P.tooth, 0.95, { dry: 0.1, taper: 1, bristles: 4 });
    }
  } else {
    p.stroke(X(-1), Y(hy - 1.2), X(1), Y(hy - 1.2), 0.08 * 40, P.mouthDeep, 0.9, { dry: 0.2, bend: -0.2 });
  }
  // Front legs.
  for (const side of [-1, 1]) for (let i = 0; i < 120; i++) {
    const x = side * 2.6 + p.rand(-0.9, 0.9);
    const y = p.rand(0, 2.8);
    p.daub(X(x), Y(y), p.rand(0.4, 1.0) * 40, p.rand(0.05, 0.14) * 40, -Math.PI / 2 + p.rand(-0.2, 0.2), furColour(0.55 + p.rand(-0.3, 0.3), p.r()), 0.9, { dry: 0.6, taper: 1 });
  }
  p.grain(0.3);
  return p;
}
