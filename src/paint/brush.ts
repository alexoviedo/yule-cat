import * as THREE from 'three/webgpu';

/**
 * A tiny procedural gouache painter. There are no art files: every texture in
 * the game is painted at load time onto a canvas with dry-brush strokes.
 *
 * A stroke is a bundle of bristles. Edge bristles start late and end early
 * (taper), every bristle has its own alpha and width (streaks), and the last
 * part of a stroke breaks into dashes as the brush runs dry.
 */

export type RNG = () => number;

export function rng(seed: number): RNG {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Linear mix of two 0xRRGGBB colours. */
export function mix(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export interface StrokeOpts {
  /** Curvature: control point offset as a fraction of the length (signed). */
  bend?: number;
  /** 0..1: how much the end of the stroke breaks up. */
  dry?: number;
  /** 0..1: how pointed the ends are. */
  taper?: number;
  bristles?: number;
  /** Lightness jitter per bristle (0..1). */
  jitter?: number;
  /** Lowest bristle opacity as a fraction of `alpha` (default 0.5; gouache ≈ 0.9). */
  body?: number;
}

let grainCanvas: HTMLCanvasElement | null = null;

/** A 256² tile of paper grain (grey speckle with alpha). Shared by every canvas. */
export function paperGrain(): HTMLCanvasElement {
  if (grainCanvas) return grainCanvas;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 256);
  const r = rng(99);
  for (let i = 0; i < 256 * 256; i++) {
    // Fibres: mostly fine noise, with some horizontal streakiness.
    const v = r() * 0.7 + (Math.sin(i * 0.013) * 0.5 + 0.5) * 0.3 * r();
    const light = v > 0.5;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = light ? 255 : 0;
    img.data[i * 4 + 3] = Math.round(Math.abs(v - 0.5) * 2 * 90);
  }
  g.putImageData(img, 0, 0);
  grainCanvas = c;
  return c;
}

export class Painter {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly r: RNG;

  constructor(
    readonly w: number,
    readonly h: number,
    seed = 1,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d')!;
    this.r = rng(seed);
  }

  /** Random in [a, b). */
  rand(a = 0, b = 1) {
    return a + (b - a) * this.r();
  }

  fill(color: number, alpha = 1) {
    const g = this.ctx;
    g.globalAlpha = alpha;
    g.fillStyle = css(color);
    g.fillRect(0, 0, this.w, this.h);
    g.globalAlpha = 1;
  }

  /** Vertical gradient fill; stops are [0..1 from top, colour]. */
  gradient(stops: Array<[number, number]>, alpha = 1) {
    const g = this.ctx;
    const grad = g.createLinearGradient(0, 0, 0, this.h);
    for (const [t, c] of stops) grad.addColorStop(t, css(c));
    g.globalAlpha = alpha;
    g.fillStyle = grad;
    g.fillRect(0, 0, this.w, this.h);
    g.globalAlpha = 1;
  }

  /** A soft round glow (for horizon light, windows). */
  glow(x: number, y: number, rx: number, ry: number, color: number, alpha: number) {
    const g = this.ctx;
    g.save();
    g.translate(x, y);
    g.scale(1, ry / rx);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0, css(color));
    grad.addColorStop(1, css(color) + '00');
    g.globalAlpha = alpha;
    g.fillStyle = grad;
    g.fillRect(-rx, -rx, rx * 2, rx * 2);
    g.restore();
    g.globalAlpha = 1;
  }

  /** One dry-brush stroke from (x0, y0) to (x1, y1), `width` pixels wide. */
  stroke(x0: number, y0: number, x1: number, y1: number, width: number, color: number, alpha = 1, o: StrokeOpts = {}) {
    const g = this.ctx;
    const r = this.r;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const bend = o.bend ?? (r() - 0.5) * 0.2;
    const cx = (x0 + x1) / 2 + nx * bend * len;
    const cy = (y0 + y1) / 2 + ny * bend * len;
    const dry = o.dry ?? 0.5;
    const taper = o.taper ?? 0.7;
    const nb = o.bristles ?? Math.max(3, Math.min(14, Math.round(width / 2.2)));
    const jitter = o.jitter ?? 0.12;
    const at = (t: number, off: number): [number, number] => {
      const u = 1 - t;
      const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
      const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
      // Bristle offset narrows toward the ends (taper).
      const k = 1 - taper * Math.pow(Math.abs(t - 0.5) * 2, 2) * 0.6;
      return [x + nx * off * k, y + ny * off * k];
    };
    g.lineCap = 'round';
    for (let i = 0; i < nb; i++) {
      const f = nb === 1 ? 0 : i / (nb - 1) - 0.5;
      const off = f * width + (r() - 0.5) * (width / nb);
      const edge = Math.abs(f) * 2;
      const s = r() * 0.12 + edge * edge * 0.3 * taper;
      const e = 1 - r() * 0.15 - edge * edge * 0.3 * taper;
      if (e <= s) continue;
      const lw = Math.max(0.6, (width / nb) * (0.7 + r() * 1.3));
      const body = o.body ?? 0.5;
      const a = alpha * (body + r() * (1 - body)) * (1 - edge * 0.35 * (1 - body));
      const shade = (r() - 0.5) * 2 * jitter;
      g.strokeStyle = css(shade > 0 ? mix(color, 0xffffff, shade) : mix(color, 0x000000, -shade));
      g.lineWidth = lw;
      // Wet part, then the dry tail breaking into dashes.
      const split = s + (e - s) * (0.45 + r() * 0.3);
      this.bristle(at, s, split, off, a, []);
      if (dry > 0) {
        const dash: number[] = [];
        for (let k = 0; k < 6; k++) dash.push(2 + r() * 14 * (1 - dry * 0.6), 1 + r() * 10 * dry);
        this.bristle(at, split, e, off, a * (1 - dry * 0.45), dash);
      } else this.bristle(at, split, e, off, a, []);
    }
    g.setLineDash([]);
    g.globalAlpha = 1;
  }

  private bristle(at: (t: number, off: number) => [number, number], t0: number, t1: number, off: number, alpha: number, dash: number[]) {
    const g = this.ctx;
    g.globalAlpha = alpha;
    g.setLineDash(dash);
    g.beginPath();
    const n = 5;
    for (let k = 0; k <= n; k++) {
      const [x, y] = at(t0 + ((t1 - t0) * k) / n, off);
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }

  /** A stroke given by centre, angle (radians) and length. */
  daub(x: number, y: number, len: number, width: number, angle: number, color: number, alpha = 1, o: StrokeOpts = {}) {
    const hx = (Math.cos(angle) * len) / 2;
    const hy = (Math.sin(angle) * len) / 2;
    this.stroke(x - hx, y - hy, x + hx, y + hy, width, color, alpha, o);
  }

  /** Paper grain over what has been painted so far (keeps transparency). */
  grain(strength = 0.35) {
    const g = this.ctx;
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = strength;
    g.fillStyle = g.createPattern(paperGrain(), 'repeat')!;
    g.fillRect(0, 0, this.w, this.h);
    g.restore();
  }

  /** Fades the canvas alpha toward an edge (0 = left .. 1 = right), for dissolving tails. */
  fadeX(from: number, to: number) {
    const g = this.ctx;
    g.save();
    g.globalCompositeOperation = 'destination-in';
    const grad = g.createLinearGradient(from * this.w, 0, to * this.w, 0);
    grad.addColorStop(0, '#000');
    grad.addColorStop(1, '#0000');
    g.fillStyle = grad;
    g.fillRect(0, 0, this.w, this.h);
    g.restore();
  }

  texture(repeat = false): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) t.wrapS = THREE.RepeatWrapping;
    return t;
  }
}

/**
 * A flat plane carrying a painted texture. `ax`, `ay` are the anchor within
 * the plane (0..1 from left / bottom), so a sprite can stand on the ground.
 */
export function paintedPlane(tex: THREE.Texture, w: number, h: number, ax = 0.5, ay = 0, opts: { opaque?: boolean; renderOrder?: number } = {}) {
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(w * (0.5 - ax), h * (0.5 - ay), 0);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: !opts.opaque, depthWrite: !!opts.opaque, alphaTest: opts.opaque ? 0 : 0.02 });
  const m = new THREE.Mesh(geo, mat);
  if (opts.renderOrder !== undefined) m.renderOrder = opts.renderOrder;
  return m;
}
