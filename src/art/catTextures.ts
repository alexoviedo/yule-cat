import * as THREE from 'three';
import {
  applyPaperGrain,
  createCanvas,
  createSeededRng,
  dryBrushStroke,
  gouacheDab,
  paintFurTuft,
  paintRadialGlow
} from './dryBrush';

export interface CatTextureSet {
  torso: THREE.CanvasTexture;
  head: THREE.CanvasTexture;
  jaw: THREE.CanvasTexture;
  eye: THREE.CanvasTexture;
  leg: THREE.CanvasTexture;
  swipePaw: THREE.CanvasTexture;
  tail: THREE.CanvasTexture;
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an original, house-sized Icelandic Yule Cat rendered in dry-brush
 * gouache strokes: massive dark charcoal-indigo body, frosted silver-grey facial ruff,
 * thick shaggy legs/claws, and blazing golden-amber slit eye.
 */
export function generateCatTextures(): CatTextureSet {
  return {
    torso: paintCatTorso(),
    head: paintCatHead(),
    jaw: paintCatJaw(),
    eye: paintCatEye(),
    leg: paintCatLeg(),
    swipePaw: paintCatSwipePaw(),
    tail: paintCatTail()
  };
}

function paintCatTorso(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(768, 512);
  const rng = createSeededRng(104729);

  // Base looming hunched silhouette (deep midnight charcoal-indigo)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(110, 290);
  ctx.bezierCurveTo(95, 130, 260, 72, 470, 92);
  ctx.bezierCurveTo(605, 108, 678, 178, 665, 292);
  ctx.bezierCurveTo(640, 390, 515, 412, 365, 395);
  ctx.bezierCurveTo(225, 382, 132, 372, 110, 290);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(120, 80, 660, 410);
  bodyGrad.addColorStop(0, '#070b11');
  bodyGrad.addColorStop(0.55, '#0f1822');
  bodyGrad.addColorStop(0.85, '#192a39');
  bodyGrad.addColorStop(1, '#263b4c');
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.restore();

  // Layered thick oil/gouache body mass strokes
  const darkFurs = ['#060a0f', '#0b121b', '#131f2b', '#1b2b3a'];
  for (let i = 0; i < 160; i++) {
    const x = 120 + rng() * 520;
    const y = 105 + rng() * 275;
    const dx = (x - 390) / 285;
    const dy = (y - 245) / 160;
    if (dx * dx + dy * dy > 1.05) continue;
    const angle = 0.25 + (rng() - 0.5) * 0.55;
    const len = 55 + rng() * 95;
    dryBrushStroke(
      ctx,
      x,
      y,
      x + Math.cos(angle) * len,
      y + Math.sin(angle) * len,
      14 + rng() * 18,
      darkFurs[Math.floor(rng() * darkFurs.length)],
      rng,
      { alpha: 0.45, curve: (rng() - 0.5) * 26 }
    );
  }

  // Shaggy ragged spine & haunch fur silhouette (critical for reference look!)
  for (let t = 0; t < 38; t++) {
    const frac = t / 37;
    const bx = 115 + frac * 520;
    const by = 115 + Math.sin(frac * Math.PI) * -32 + (frac > 0.65 ? (frac - 0.65) * 145 : 0);
    paintFurTuft(
      ctx,
      bx,
      by,
      -Math.PI * 0.55 + frac * 0.45,
      42 + rng() * 34,
      0.7,
      3,
      ['#070c12', '#101a24', '#223647', '#425b6e'],
      rng,
      11,
      0.52
    );
  }

  // Shaggy underbelly fur hanging down
  for (let t = 0; t < 26; t++) {
    const frac = t / 25;
    const bx = 155 + frac * 450;
    const by = 365 + Math.sin(frac * Math.PI) * 24;
    paintFurTuft(
      ctx,
      bx,
      by,
      Math.PI * 0.62,
      38 + rng() * 28,
      0.55,
      3,
      ['#080d14', '#162432', '#2f4556'],
      rng,
      10,
      0.46
    );
  }

  // Frosted silver-slate chest ruff sweeping toward the head/neck (matches reference image 1!)
  const frostColors = ['#698091', '#8ea4b5', '#b5c6d4', '#d4e1ea', '#4a6275'];
  for (let i = 0; i < 65; i++) {
    const sx = 490 + rng() * 165;
    const sy = 155 + rng() * 215;
    const a = -0.35 + (rng() - 0.5) * 1.1;
    const len = 45 + rng() * 75;
    dryBrushStroke(
      ctx,
      sx,
      sy,
      sx + Math.cos(a) * len,
      sy + Math.sin(a) * len,
      8 + rng() * 12,
      frostColors[Math.floor(rng() * frostColors.length)],
      rng,
      { bristles: 7, alpha: 0.42, curve: (rng() - 0.5) * 18 }
    );
  }

  applyPaperGrain(ctx, 768, 512, rng, 0.08);
  return toTexture(canvas);
}

function paintCatHead(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  const rng = createSeededRng(208391);

  // Ears (tall pointed tufted lynx/Icelandic forest cat ears)
  const drawEar = (bx: number, by: number, tx: number, ty: number, rx: number, ry: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.lineTo(rx, ry);
    ctx.closePath();
    const g = ctx.createLinearGradient(tx, ty, bx, by);
    g.addColorStop(0, '#c2d1dc');
    g.addColorStop(0.45, '#597082');
    g.addColorStop(1, '#182430');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();

    // Inner dark ear hollow
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bx + (rx - bx) * 0.25, by - 4);
    ctx.lineTo(tx + 3, ty + 24);
    ctx.lineTo(rx - (rx - bx) * 0.18, ry - 2);
    ctx.closePath();
    ctx.fillStyle = '#0e161f';
    ctx.fill();
    ctx.restore();

    // Ear tufts
    paintFurTuft(
      ctx,
      tx,
      ty + 6,
      -Math.PI * 0.5,
      26,
      0.5,
      4,
      ['#9fb3c2', '#dce7ef', '#4a6070'],
      rng,
      7,
      0.58
    );
  };

  // Back ear & front ear (head faces LEFT toward Sigga in side view!)
  drawEar(232, 162, 198, 52, 294, 148);
  drawEar(276, 168, 266, 46, 344, 174);

  // Cranium & snout mass (facing LEFT: muzzle at x ~ 115, cheeks at x ~ 260-380)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(118, 255); // nose bridge
  ctx.bezierCurveTo(132, 176, 205, 134, 305, 152);
  ctx.bezierCurveTo(395, 170, 422, 245, 388, 336);
  ctx.bezierCurveTo(348, 405, 228, 398, 152, 342);
  ctx.bezierCurveTo(112, 314, 102, 286, 118, 255);
  ctx.closePath();
  const faceGrad = ctx.createRadialGradient(195, 255, 22, 250, 260, 175);
  faceGrad.addColorStop(0, '#c8d7e2');
  faceGrad.addColorStop(0.45, '#7e95a7');
  faceGrad.addColorStop(0.82, '#2a3e4f');
  faceGrad.addColorStop(1, '#0e1721');
  ctx.fillStyle = faceGrad;
  ctx.fill();
  ctx.restore();

  // Wild sweeping silver-frosted cheek ruff radiating cleanly backward from the cheek (matching Reference Image 1!)
  const ruffLight = ['#cfdce6', '#a8bccb', '#7f98ab', '#566f82', '#e2edf5'];
  const ruffDark = ['#0d151f', '#1c2b38', '#33495b'];

  for (let i = 0; i < 95; i++) {
    // Sweep mainly rightward/backward (-0.95 to +1.05 rad) so fur flows back from the snout instead of spiky starburst!
    const a = -0.95 + rng() * 2.0;
    const r0 = 28 + rng() * 56;
    const sx = 235 + Math.cos(a) * r0 * 0.65;
    const sy = 264 + Math.sin(a) * r0 * 0.62;
    const len = 48 + rng() * 84;
    const col =
      rng() > 0.28
        ? ruffLight[Math.floor(rng() * ruffLight.length)]
        : ruffDark[Math.floor(rng() * ruffDark.length)];
    dryBrushStroke(
      ctx,
      sx,
      sy,
      sx + Math.cos(a) * len,
      sy + Math.sin(a) * len,
      10 + rng() * 12,
      col,
      rng,
      { bristles: 8, alpha: 0.46, curve: (rng() - 0.5) * 16 }
    );
  }

  // Deep dark charcoal brow & snout ridge so the glowing amber eye is unmistakable Focal Point #1
  gouacheDab(ctx, 182, 232, 62, 40, -0.14, '#070d14', 0.92, rng);
  gouacheDab(ctx, 132, 268, 42, 34, 0.08, '#0c151f', 0.9, rng);

  // Subtle dark feline nose leather
  ctx.save();
  ctx.fillStyle = '#2e2228';
  ctx.beginPath();
  ctx.moveTo(106, 268);
  ctx.quadraticCurveTo(118, 256, 130, 266);
  ctx.quadraticCurveTo(122, 282, 108, 278);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Upper fangs / snout whiskers
  for (let w = 0; w < 9; w++) {
    const wy = 278 + w * 6;
    dryBrushStroke(
      ctx,
      138,
      wy,
      235 + rng() * 45,
      wy + (w - 4) * 9,
      2.6,
      '#e4eff7',
      rng,
      { bristles: 3, alpha: 0.45, curve: 8 }
    );
  }

  // Subtle warm amber light bounce on the fur just under the eye socket
  paintRadialGlow(ctx, 185, 236, 8, 62, [
    [0, 'rgba(255, 200, 72, 0.35)'],
    [0.5, 'rgba(255, 160, 40, 0.12)'],
    [1, 'rgba(255, 160, 40, 0)']
  ]);

  applyPaperGrain(ctx, 512, 512, rng, 0.08);
  return toTexture(canvas);
}

function paintCatJaw(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(320, 220);
  const rng = createSeededRng(309111);

  // Dim cavernous mouth interior (warm-muted dark plum/maroon, zero gore)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(45, 72);
  ctx.lineTo(245, 58);
  ctx.lineTo(230, 142);
  ctx.quadraticCurveTo(125, 168, 52, 128);
  ctx.closePath();
  ctx.fillStyle = '#2d161b';
  ctx.fill();
  ctx.restore();

  // Lower jaw furred chin (shaggy silver-grey beard matching reference 1)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(46, 114);
  ctx.quadraticCurveTo(138, 136, 250, 104);
  ctx.lineTo(244, 162);
  ctx.quadraticCurveTo(132, 200, 46, 148);
  ctx.closePath();
  ctx.fillStyle = '#4e6576';
  ctx.fill();
  ctx.restore();

  paintFurTuft(
    ctx,
    130,
    158,
    Math.PI * 0.52,
    46,
    1.1,
    14,
    ['#c5d5e1', '#7d95a8', '#334859', '#e3edf5'],
    rng,
    9,
    0.58
  );

  // Stylized picture-book fangs (cream gouache)
  const fangs = [
    [62, 118, 58, 78, 76, 116],
    [88, 124, 92, 92, 104, 124],
    [116, 126, 122, 98, 134, 126],
    [68, 72, 62, 108, 82, 74],
    [104, 70, 108, 96, 118, 70]
  ];
  ctx.fillStyle = '#eef2f5';
  for (const [x1, y1, tx, ty, x2, y2] of fangs) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(tx, ty);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.fill();
  }

  applyPaperGrain(ctx, 320, 220, rng, 0.06);
  return toTexture(canvas);
}

/**
 * Focal Point #1: Blazing amber-gold Yule Cat eye with radial bloom and dark slit pupil.
 */
function paintCatEye(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);

  // Outer warm golden halo
  paintRadialGlow(ctx, 128, 128, 12, 120, [
    [0, 'rgba(255, 246, 180, 0.98)'],
    [0.22, 'rgba(255, 212, 66, 0.92)'],
    [0.48, 'rgba(255, 152, 26, 0.45)'],
    [0.78, 'rgba(220, 108, 12, 0.12)'],
    [1, 'rgba(220, 108, 12, 0)']
  ]);

  // Almond eye shape
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(72, 132);
  ctx.quadraticCurveTo(128, 86, 186, 122);
  ctx.quadraticCurveTo(132, 168, 72, 132);
  ctx.closePath();

  const irisGrad = ctx.createRadialGradient(126, 124, 6, 128, 128, 56);
  irisGrad.addColorStop(0, '#fffce0');
  irisGrad.addColorStop(0.45, '#ffe052');
  irisGrad.addColorStop(0.85, '#f29918');
  irisGrad.addColorStop(1, '#9c4c08');
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Sharp vertical feline slit pupil
  ctx.fillStyle = '#0c0805';
  ctx.beginPath();
  ctx.ellipse(122, 126, 7.5, 25, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Specular glint
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(112, 114, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return toTexture(canvas);
}

function paintCatLeg(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 384);
  const rng = createSeededRng(411223);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(96, 22);
  ctx.lineTo(188, 34);
  ctx.bezierCurveTo(180, 175, 162, 265, 154, 326);
  ctx.quadraticCurveTo(110, 355, 62, 336);
  ctx.quadraticCurveTo(54, 304, 84, 286);
  ctx.bezierCurveTo(86, 212, 82, 112, 96, 22);
  ctx.closePath();

  const g = ctx.createLinearGradient(60, 20, 180, 340);
  g.addColorStop(0, '#0a1017');
  g.addColorStop(0.6, '#152330');
  g.addColorStop(1, '#364d5e');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  // Frosted ankle & shaggy rear leg fur
  for (let i = 0; i < 48; i++) {
    const x = 84 + rng() * 94;
    const y = 32 + rng() * 290;
    const col = y > 220 && rng() > 0.45 ? '#8ca3b5' : rng() > 0.5 ? '#0b121a' : '#243848';
    dryBrushStroke(ctx, x, y, x - 12 + rng() * 14, y + 36 + rng() * 26, 12, col, rng, {
      alpha: 0.48
    });
  }

  paintFurTuft(
    ctx,
    166,
    160,
    0.35,
    34,
    0.7,
    8,
    ['#0c141d', '#243747', '#6c8496'],
    rng,
    9,
    0.5
  );

  applyPaperGrain(ctx, 256, 384, rng, 0.06);
  return toTexture(canvas);
}

function paintCatSwipePaw(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(384, 320);
  const rng = createSeededRng(519877);

  // Massive outstretched foreleg & broad frost-tipped paw (like reference 2)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(350, 72);
  ctx.bezierCurveTo(255, 86, 168, 128, 92, 178);
  ctx.bezierCurveTo(56, 202, 58, 254, 116, 262);
  ctx.bezierCurveTo(192, 270, 274, 212, 360, 178);
  ctx.closePath();

  const g = ctx.createLinearGradient(70, 240, 350, 90);
  g.addColorStop(0, '#a6bccb');
  g.addColorStop(0.35, '#4b6375');
  g.addColorStop(0.75, '#15222e');
  g.addColorStop(1, '#0a1017');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  // Dry brush fur along forearm
  for (let i = 0; i < 65; i++) {
    const t = rng();
    const x = 90 + t * 255;
    const y = 185 - t * 80 + (rng() - 0.5) * 65;
    const col = t < 0.35 ? '#bfd0dc' : t < 0.65 ? '#556e80' : '#101a24';
    dryBrushStroke(ctx, x, y, x - 34, y + 18, 11, col, rng, { alpha: 0.5 });
  }

  // Sharp pale crescent claws
  ctx.fillStyle = '#e7eff5';
  const claws = [
    [82, 194, 32, 224, 90, 212],
    [86, 218, 36, 254, 98, 234],
    [102, 238, 62, 282, 120, 252],
    [126, 248, 96, 294, 144, 258]
  ];
  for (const [x1, y1, tx, ty, x2, y2] of claws) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(tx + 12, ty - 14, tx, ty);
    ctx.quadraticCurveTo(tx + 24, ty - 4, x2, y2);
    ctx.closePath();
    ctx.fill();
  }

  applyPaperGrain(ctx, 384, 320, rng, 0.07);
  return toTexture(canvas);
}

function paintCatTail(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(384, 256);
  const rng = createSeededRng(611921);

  for (let i = 0; i < 90; i++) {
    const t = i / 89;
    const x = 40 + t * 300;
    const y = 165 - Math.sin(t * Math.PI * 0.9) * 85;
    const col = rng() > 0.72 ? '#344c5e' : rng() > 0.35 ? '#0f1822' : '#070b11';
    dryBrushStroke(
      ctx,
      x,
      y,
      x + 36 + rng() * 24,
      y - 16 + (rng() - 0.5) * 42,
      24 + (1 - t) * 18,
      col,
      rng,
      { alpha: 0.52 }
    );
  }
  applyPaperGrain(ctx, 384, 256, rng, 0.06);
  return toTexture(canvas);
}

/**
 * Draws the standalone cut-to-black glowing Yule Cat eye for the zero-gore Caught screen.
 */
export function renderCaughtEyeToCanvas(canvas: HTMLCanvasElement, time: number): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.floor(window.innerWidth * dpr);
  const h = Math.floor(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#030508';
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.46;
  const minDim = Math.min(w, h);
  const pulse = 1 + Math.sin(time * 3.2) * 0.04;
  const radius = minDim * 0.28 * pulse;

  // Slow predatory eyelid blink cycle (~every 2.1s)
  const blinkCycle = time % 2.1;
  let eyeOpen = 1.0;
  if (blinkCycle > 1.68 && blinkCycle < 2.02) {
    const u = (blinkCycle - 1.68) / 0.34;
    eyeOpen = Math.max(0.04, Math.abs(u * 2 - 1));
  }

  // Ambient amber bloom in pure darkness (dims softly during blink)
  paintRadialGlow(ctx, cx, cy, radius * 0.08, radius * 1.55, [
    [0, `rgba(255, 245, 175, ${(0.95 * (0.35 + eyeOpen * 0.65)).toFixed(2)})`],
    [0.24, `rgba(255, 206, 56, ${(0.78 * (0.3 + eyeOpen * 0.7)).toFixed(2)})`],
    [0.52, `rgba(235, 134, 18, ${(0.28 * (0.3 + eyeOpen * 0.7)).toFixed(2)})`],
    [1, 'rgba(0, 0, 0, 0)']
  ]);

  // Almond eye silhouette with slow eyelid closure
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(-radius * 0.72, radius * 0.06);
  ctx.quadraticCurveTo(0, -radius * 0.54 * eyeOpen, radius * 0.74, -radius * 0.06);
  ctx.quadraticCurveTo(0, radius * 0.54 * eyeOpen, -radius * 0.72, radius * 0.06);
  ctx.closePath();

  const iris = ctx.createRadialGradient(0, 0, radius * 0.05, 0, 0, radius * 0.65);
  iris.addColorStop(0, '#fffce0');
  iris.addColorStop(0.45, '#ffda42');
  iris.addColorStop(0.84, '#eb8e12');
  iris.addColorStop(1, '#5c2604');
  ctx.fillStyle = iris;
  ctx.fill();

  ctx.clip();

  // Subtle painted radial iris fibers
  ctx.strokeStyle = 'rgba(130, 52, 8, 0.24)';
  ctx.lineWidth = Math.max(1.2, radius * 0.012);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.14, Math.sin(a) * radius * 0.14);
    ctx.lineTo(Math.cos(a) * radius * 0.66, Math.sin(a) * radius * 0.66);
    ctx.stroke();
  }

  // Dilating feline slit pupil
  const pupilW = radius * (0.085 + Math.sin(time * 2.1) * 0.018);
  ctx.fillStyle = '#050403';
  ctx.beginPath();
  ctx.ellipse(0, 0, pupilW, radius * 0.36, 0.04, 0, Math.PI * 2);
  ctx.fill();

  // Specular moonlight glint
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(-radius * 0.14, -radius * 0.13, radius * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Drifting warm snow embers floating across the dark Caught frame
  for (let i = 0; i < 22; i++) {
    const seed = i * 19.37;
    const ex = ((seed * 41.7 - time * (26 + (i % 4) * 11)) % (w + 40) + (w + 40)) % (w + 40) - 20;
    const ey = ((seed * 29.1 + time * (18 + (i % 5) * 9)) % (h + 40) + (h + 40)) % (h + 40) - 20;
    const dist = Math.hypot(ex - cx, ey - cy) / (minDim * 0.65);
    const emberWarm = Math.max(0.15, 1 - dist);
    const sz = (1.6 + (i % 3) * 1.1) * dpr;
    ctx.fillStyle = `rgba(255, ${Math.round(185 + emberWarm * 55)}, ${Math.round(95 + emberWarm * 80)}, ${(0.22 + emberWarm * 0.55).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(ex, ey, sz, 0, Math.PI * 2);
    ctx.fill();
  }
}
