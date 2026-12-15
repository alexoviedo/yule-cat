/**
 * Procedural dry-brush oil/gouache canvas painting utilities.
 * Produces bristled strokes, shaggy fur tufts, soft mist washes,
 * and cold-press paper grain so every 2.5D sprite looks hand-painted.
 */

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  return { canvas, ctx };
}

/**
 * Draws a bristled dry-brush stroke between two points with organic curvature
 * and parallel hairlines that emulate gouache dragged across textured paper.
 */
export function dryBrushStroke(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  color: string,
  rng: () => number,
  options?: {
    bristles?: number;
    alpha?: number;
    curve?: number;
    taper?: boolean;
  }
): void {
  const bristles = options?.bristles ?? Math.max(7, Math.floor(width * 0.65));
  const baseAlpha = options?.alpha ?? 0.34;
  const curve = options?.curve ?? 0;
  const taper = options?.taper ?? true;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const mx = (x0 + x1) * 0.5 + nx * curve;
  const my = (y0 + y1) * 0.5 + ny * curve;

  ctx.save();
  ctx.strokeStyle = color;

  for (let i = 0; i < bristles; i++) {
    const spread = (rng() - 0.5) * width;
    const endSpread = taper ? spread * (0.25 + rng() * 0.35) : spread + (rng() - 0.5) * width * 0.25;
    const midSpread = (spread + endSpread) * 0.5 + (rng() - 0.5) * width * 0.22;

    const startTrim = rng() * 0.14;
    const endTrim = 1 - rng() * 0.18;

    const sx = x0 + dx * startTrim + nx * spread;
    const sy = y0 + dy * startTrim + ny * spread;
    const cx = mx + nx * midSpread;
    const cy = my + ny * midSpread;
    const ex = x0 + dx * endTrim + nx * endSpread;
    const ey = y0 + dy * endTrim + ny * endSpread;

    ctx.globalAlpha = baseAlpha * (0.4 + rng() * 0.85);
    ctx.lineWidth = Math.max(0.8, (width / bristles) * (1.2 + rng() * 1.4));

    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Paints a soft gouache impasto dab / cloud wash with organic irregular edges.
 */
export function gouacheDab(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  color: string,
  alpha: number,
  rng: () => number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = color;

  const layers = 3;
  for (let l = 0; l < layers; l++) {
    ctx.globalAlpha = alpha * (0.55 + rng() * 0.45) / (l * 0.4 + 1);
    ctx.beginPath();
    const pts = 11;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const jitter = 0.78 + rng() * 0.42;
      const px = Math.cos(a) * rx * jitter * (1 - l * 0.12);
      const py = Math.sin(a) * ry * jitter * (1 - l * 0.12);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Radiating shaggy dry-brush fur cluster — key to recreating the Yule Cat's wild silhouette.
 */
export function paintFurTuft(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  spreadAngle: number,
  count: number,
  colors: string[],
  rng: () => number,
  width = 10,
  alpha = 0.45
): void {
  for (let i = 0; i < count; i++) {
    const a = angle + (rng() - 0.5) * spreadAngle;
    const l = length * (0.55 + rng() * 0.65);
    const ox = x + (rng() - 0.5) * width * 0.8;
    const oy = y + (rng() - 0.5) * width * 0.8;
    const ex = ox + Math.cos(a) * l;
    const ey = oy + Math.sin(a) * l;
    const color = colors[Math.floor(rng() * colors.length)];
    dryBrushStroke(ctx, ox, oy, ex, ey, width * (0.6 + rng() * 0.7), color, rng, {
      bristles: 6,
      alpha,
      curve: (rng() - 0.5) * l * 0.24,
      taper: true
    });
  }
}

/**
 * Adds subtle cold-press watercolor paper tooth / gouache canvas grain over non-transparent pixels.
 */
export function applyPaperGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rng: () => number,
  intensity = 0.06
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < Math.floor((w * h) / 220); i++) {
    const x = rng() * w;
    const y = rng() * h;
    const s = 1 + rng() * 3.5;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(235,244,252,1)' : 'rgba(6,12,20,1)';
    ctx.globalAlpha = rng() * intensity;
    ctx.fillRect(x, y, s, s * (0.5 + rng()));
  }
  ctx.restore();
}

/**
 * Soft glowing radial bloom painted directly on canvas (for golden windows & Cat eye).
 */
export function paintRadialGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  innerR: number,
  outerR: number,
  stops: Array<[number, string]>
): void {
  const grad = ctx.createRadialGradient(x, y, innerR, x, y, outerR);
  for (const [pos, col] of stops) {
    grad.addColorStop(pos, col);
  }
  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, outerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
