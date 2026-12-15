import * as THREE from 'three';
import {
  applyPaperGrain,
  createCanvas,
  createSeededRng,
  dryBrushStroke,
  gouacheDab,
  paintRadialGlow
} from './dryBrush';
import type { BoonId } from '../types';

export interface WorldTextureSet {
  sky: THREE.CanvasTexture;
  mountains: THREE.CanvasTexture;
  midHills: THREE.CanvasTexture;
  groundSnow: THREE.CanvasTexture;
  mist: THREE.CanvasTexture;
  snowflake: THREE.CanvasTexture;
  farmhouse: THREE.CanvasTexture;
  church: THREE.CanvasTexture;
  childWaiting: THREE.CanvasTexture;
  childSaved: THREE.CanvasTexture;
  siggaRunA: THREE.CanvasTexture;
  siggaRunB: THREE.CanvasTexture;
  siggaJump: THREE.CanvasTexture;
  siggaSlide: THREE.CanvasTexture;
  siggaKnit: THREE.CanvasTexture;
  fence: THREE.CanvasTexture;
  eaves: THREE.CanvasTexture;
  roofLedge: THREE.CanvasTexture;
  barnDoor: THREE.CanvasTexture;
  snowDrift: THREE.CanvasTexture;
  woolSkein: THREE.CanvasTexture;
  pompomDecoy: THREE.CanvasTexture;
  sausageDecoy: THREE.CanvasTexture;
  pawPrint: THREE.CanvasTexture;
  hubRoom: THREE.CanvasTexture;
  yuleLads: Record<BoonId, THREE.CanvasTexture>;
}

function toTex(canvas: HTMLCanvasElement, repeatX = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export function generateWorldTextures(): WorldTextureSet {
  return {
    sky: paintSky(),
    mountains: paintMountains(),
    midHills: paintMidHills(),
    groundSnow: paintGroundSnow(),
    mist: paintMist(),
    snowflake: paintSnowflake(),
    farmhouse: paintFarmhouse(),
    church: paintChurch(),
    childWaiting: paintChild(false),
    childSaved: paintChild(true),
    siggaRunA: paintSigga('runA'),
    siggaRunB: paintSigga('runB'),
    siggaJump: paintSigga('jump'),
    siggaSlide: paintSigga('slide'),
    siggaKnit: paintSigga('knit'),
    fence: paintFence(),
    eaves: paintEaves(),
    roofLedge: paintRoofLedge(),
    barnDoor: paintBarnDoor(),
    snowDrift: paintSnowDrift(),
    woolSkein: paintWoolSkein(),
    pompomDecoy: paintDecoy('pompom'),
    sausageDecoy: paintDecoy('sausage'),
    pawPrint: paintPawPrint(),
    hubRoom: paintHubRoom(),
    yuleLads: {
      hurdaskellir: paintYuleLad('hurdaskellir'),
      gluggagaegir: paintYuleLad('gluggagaegir'),
      bjugnakraekir: paintYuleLad('bjugnakraekir'),
      stufur: paintYuleLad('stufur'),
      stekkjarstaur: paintYuleLad('stekkjarstaur'),
      thvorusleikir: paintYuleLad('thvorusleikir')
    }
  };
}

function paintSky(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(1024, 512);
  const rng = createSeededRng(7001);

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#07111a');
  grad.addColorStop(0.45, '#122434');
  grad.addColorStop(0.78, '#213c50');
  grad.addColorStop(1, '#385468');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Painterly stormy winter clouds (broad gouache washes like reference image 1)
  const cloudCols = ['#0b1824', '#182f42', '#28465a', '#466477', '#5f7e90'];
  for (let i = 0; i < 95; i++) {
    const x = rng() * 1024;
    const y = 30 + rng() * 410;
    const col = cloudCols[Math.floor(rng() * cloudCols.length)];
    gouacheDab(ctx, x, y, 75 + rng() * 140, 28 + rng() * 58, (rng() - 0.5) * 0.35, col, 0.24, rng);
  }

  // Faint winter moon glow hidden behind clouds
  paintRadialGlow(ctx, 290, 128, 10, 210, [
    [0, 'rgba(192, 218, 232, 0.22)'],
    [0.5, 'rgba(120, 160, 185, 0.08)'],
    [1, 'rgba(120, 160, 185, 0)']
  ]);

  // Subtle distant stars high up
  for (let s = 0; s < 55; s++) {
    ctx.fillStyle = `rgba(220, 236, 248, ${0.15 + rng() * 0.38})`;
    ctx.beginPath();
    ctx.arc(rng() * 1024, rng() * 210, 0.8 + rng() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  applyPaperGrain(ctx, 1024, 512, rng, 0.05);
  return toTex(canvas);
}

function paintMountains(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(1024, 384);
  const rng = createSeededRng(7019);

  // Seamless repeating Icelandic ridge silhouette
  const heights: number[] = [];
  const segs = 32;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const h =
      180 -
      Math.sin(t * Math.PI * 2) * 58 -
      Math.sin(t * Math.PI * 4 + 1.1) * 44 -
      Math.cos(t * Math.PI * 6) * 26;
    heights.push(h);
  }

  ctx.beginPath();
  ctx.moveTo(0, 384);
  for (let i = 0; i <= segs; i++) {
    ctx.lineTo((i / segs) * 1024, heights[i]);
  }
  ctx.lineTo(1024, 384);
  ctx.closePath();

  const g = ctx.createLinearGradient(0, 70, 0, 384);
  g.addColorStop(0, '#2d4658');
  g.addColorStop(0.55, '#192c3b');
  g.addColorStop(1, '#101f2b');
  ctx.fillStyle = g;
  ctx.fill();

  // Dry-brush snow streaks on leeward ridges
  for (let i = 0; i < segs; i++) {
    const x0 = (i / segs) * 1024;
    const y0 = heights[i];
    const x1 = ((i + 1) / segs) * 1024;
    const y1 = heights[i + 1];
    if (y1 > y0) {
      dryBrushStroke(ctx, x0, y0 + 6, x1 + 18, y1 + 48, 22, '#698598', rng, {
        alpha: 0.35,
        bristles: 9
      });
    }
  }

  applyPaperGrain(ctx, 1024, 384, rng, 0.05);
  return toTex(canvas, true);
}

function paintMidHills(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(1024, 320);
  const rng = createSeededRng(7039);

  // Rolling snowy hills
  ctx.beginPath();
  ctx.moveTo(0, 320);
  for (let x = 0; x <= 1024; x += 16) {
    const t = (x / 1024) * Math.PI * 2;
    const y = 175 + Math.sin(t) * 28 + Math.cos(t * 2 + 0.6) * 18;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(1024, 320);
  ctx.closePath();

  const g = ctx.createLinearGradient(0, 140, 0, 320);
  g.addColorStop(0, '#6a8396');
  g.addColorStop(0.5, '#3b5466');
  g.addColorStop(1, '#1b2e3d');
  ctx.fillStyle = g;
  ctx.fill();

  // Dark snowy spruce/birch clusters along the crest
  for (let i = 0; i < 24; i++) {
    const tx = (i / 24) * 1024 + (rng() - 0.5) * 22;
    const t = (tx / 1024) * Math.PI * 2;
    const baseY = 178 + Math.sin(t) * 26 + Math.cos(t * 2 + 0.6) * 16;
    const h = 34 + rng() * 44;
    dryBrushStroke(ctx, tx, baseY + 6, tx, baseY - h, 14 + rng() * 10, '#13222e', rng, {
      alpha: 0.68,
      bristles: 8
    });
    // Snow dusting on branch tips
    dryBrushStroke(ctx, tx - 8, baseY - h * 0.55, tx + 8, baseY - h * 0.5, 6, '#9cb4c5', rng, {
      alpha: 0.38,
      bristles: 4
    });
  }

  applyPaperGrain(ctx, 1024, 320, rng, 0.05);
  return toTex(canvas, true);
}

function paintGroundSnow(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(1024, 256);
  const rng = createSeededRng(7057);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#9db4c5');
  grad.addColorStop(0.24, '#8aa3b6');
  grad.addColorStop(0.68, '#536c80');
  grad.addColorStop(1, '#223545');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // Seamless wrapping horizontal dry-brush snow crust drifts (no vertical repeat seam!)
  const cols = ['#cfe0eb', '#a6bccd', '#6d879b', '#41596b'];
  for (let i = 0; i < 110; i++) {
    const x = rng() * 1024;
    const y = 14 + rng() * 224;
    const len = 80 + rng() * 170;
    const dy = (rng() - 0.5) * 14;
    const w = 10 + rng() * 14;
    const col = cols[Math.floor(rng() * cols.length)];
    dryBrushStroke(ctx, x, y, x + len, y + dy, w, col, rng, { alpha: 0.3 });
    if (x + len > 1024) {
      dryBrushStroke(ctx, x - 1024, y, x + len - 1024, y + dy, w, col, rng, { alpha: 0.3 });
    }
  }

  applyPaperGrain(ctx, 1024, 256, rng, 0.05);
  return toTex(canvas, true);
}

function paintMist(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 256);
  const rng = createSeededRng(7079);

  for (let i = 0; i < 28; i++) {
    const x = 40 + rng() * 432;
    const y = 70 + rng() * 130;
    paintRadialGlow(ctx, x, y, 8, 55 + rng() * 85, [
      [0, 'rgba(182, 206, 222, 0.24)'],
      [0.55, 'rgba(138, 168, 188, 0.11)'],
      [1, 'rgba(138, 168, 188, 0)']
    ]);
  }
  return toTex(canvas, true);
}

function paintSnowflake(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(64, 64);
  paintRadialGlow(ctx, 32, 32, 2, 28, [
    [0, 'rgba(245, 250, 255, 0.96)'],
    [0.45, 'rgba(210, 228, 240, 0.55)'],
    [1, 'rgba(210, 228, 240, 0)']
  ]);
  return toTex(canvas);
}

/**
 * Icelandic dark-timber farmhouse with thick snow roof and warm glowing golden windows
 * casting golden light onto the snowdrift — directly honoring Reference Image 1.
 */
function paintFarmhouse(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(640, 512);
  const rng = createSeededRng(8101);

  // Warm golden snow spill glow on the ground beneath windows
  paintRadialGlow(ctx, 430, 442, 18, 155, [
    [0, 'rgba(255, 198, 86, 0.58)'],
    [0.5, 'rgba(245, 156, 48, 0.22)'],
    [1, 'rgba(245, 156, 48, 0)']
  ]);
  paintRadialGlow(ctx, 185, 438, 15, 125, [
    [0, 'rgba(255, 198, 86, 0.45)'],
    [0.55, 'rgba(245, 156, 48, 0.14)'],
    [1, 'rgba(245, 156, 48, 0)']
  ]);

  // Chimney smoke rising into dark sky
  for (let s = 0; s < 14; s++) {
    gouacheDab(
      ctx,
      515 + s * 6 + rng() * 14,
      152 - s * 10,
      20 + s * 3,
      14 + s * 2,
      -0.3,
      '#101c26',
      0.26,
      rng
    );
  }

  // Chimney
  ctx.fillStyle = '#0e1720';
  ctx.fillRect(496, 158, 24, 58);

  // Main weathered timber walls (front gable left + long side right, like reference 1)
  ctx.fillStyle = '#182531';
  ctx.beginPath();
  ctx.moveTo(106, 264);
  ctx.lineTo(188, 148);
  ctx.lineTo(256, 264);
  ctx.lineTo(256, 434);
  ctx.lineTo(106, 434);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#121d27';
  ctx.fillRect(254, 260, 294, 174);

  // Dry-brush vertical timber planks
  for (let x = 112; x < 544; x += 13) {
    const topY = x < 254 ? 260 - Math.max(0, 110 - Math.abs(x - 184) * 1.45) : 262;
    dryBrushStroke(
      ctx,
      x,
      topY,
      x,
      432,
      5,
      rng() > 0.5 ? '#0b1219' : '#263848',
      rng,
      { bristles: 4, alpha: 0.55 }
    );
  }

  // Steep pitched snow-laden roof
  ctx.beginPath();
  ctx.moveTo(88, 272);
  ctx.lineTo(188, 128);
  ctx.lineTo(486, 162);
  ctx.lineTo(568, 268);
  ctx.lineTo(252, 264);
  ctx.closePath();
  const roofGrad = ctx.createLinearGradient(180, 128, 450, 270);
  roofGrad.addColorStop(0, '#c8d7e2');
  roofGrad.addColorStop(0.45, '#7e97aa');
  roofGrad.addColorStop(0.85, '#3b5366');
  roofGrad.addColorStop(1, '#243848');
  ctx.fillStyle = roofGrad;
  ctx.fill();

  // Painterly snow brush strokes on roof & bright sunlit-cold roof rim
  for (let i = 0; i < 42; i++) {
    const t = rng();
    const x = 180 + t * 335;
    const y = 148 + rng() * 105;
    dryBrushStroke(ctx, x, y, x + 55, y + 18, 14, rng() > 0.4 ? '#9eb4c4' : '#526c7e', rng, {
      alpha: 0.42
    });
  }
  dryBrushStroke(ctx, 88, 272, 188, 128, 9, '#dce7ef', rng, { alpha: 0.85 });

  // Wooden front door (left gable)
  ctx.fillStyle = '#0c131a';
  ctx.fillRect(156, 336, 42, 98);
  dryBrushStroke(ctx, 156, 336, 156, 434, 4, '#2f4354', rng, { alpha: 0.7 });
  dryBrushStroke(ctx, 198, 336, 198, 434, 4, '#2f4354', rng, { alpha: 0.7 });

  // FOCAL POINT #1B: Warm golden-amber glowing 4-pane windows!
  const drawGlowingWindow = (wx: number, wy: number, ww: number, wh: number) => {
    paintRadialGlow(ctx, wx + ww * 0.5, wy + wh * 0.5, 6, Math.max(ww, wh) * 1.45, [
      [0, 'rgba(255, 232, 130, 0.85)'],
      [0.45, 'rgba(255, 178, 52, 0.35)'],
      [1, 'rgba(255, 160, 40, 0)']
    ]);
    const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
    wg.addColorStop(0, '#fff2a8');
    wg.addColorStop(0.55, '#ffc94d');
    wg.addColorStop(1, '#eb9224');
    ctx.fillStyle = wg;
    ctx.fillRect(wx, wy, ww, wh);

    // Timber muntins
    ctx.strokeStyle = '#1d1916';
    ctx.lineWidth = 4;
    ctx.strokeRect(wx, wy, ww, wh);
    ctx.beginPath();
    ctx.moveTo(wx + ww * 0.5, wy);
    ctx.lineTo(wx + ww * 0.5, wy + wh);
    ctx.moveTo(wx, wy + wh * 0.5);
    ctx.lineTo(wx + ww, wy + wh * 0.5);
    ctx.stroke();
  };

  drawGlowingWindow(120, 326, 26, 36);
  drawGlowingWindow(212, 328, 24, 34);
  drawGlowingWindow(382, 320, 74, 72);

  // Foreground snowdrifts banking against the timber foundation
  for (let i = 0; i < 18; i++) {
    const x = 95 + rng() * 470;
    const y = 428 + rng() * 24;
    gouacheDab(
      ctx,
      x,
      y,
      46 + rng() * 44,
      18 + rng() * 14,
      (rng() - 0.5) * 0.2,
      i % 3 === 0 ? '#d8e3ec' : '#8ea6b8',
      0.65,
      rng
    );
  }

  applyPaperGrain(ctx, 640, 512, rng, 0.06);
  return toTex(canvas);
}

function paintChurch(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 640);
  const rng = createSeededRng(8209);

  // Warm sanctuary golden aura
  paintRadialGlow(ctx, 256, 460, 28, 230, [
    [0, 'rgba(255, 224, 128, 0.62)'],
    [0.5, 'rgba(255, 178, 60, 0.22)'],
    [1, 'rgba(255, 178, 60, 0)']
  ]);

  // Classic Icelandic black-timber & white-trim wooden church with snow-topped steeple
  ctx.fillStyle = '#15222d';
  ctx.fillRect(136, 332, 240, 220);

  // Steep gable roof
  ctx.beginPath();
  ctx.moveTo(106, 344);
  ctx.lineTo(256, 198);
  ctx.lineTo(406, 344);
  ctx.closePath();
  ctx.fillStyle = '#b4c6d4';
  ctx.fill();

  // Bell tower / steeple
  ctx.fillStyle = '#192937';
  ctx.fillRect(216, 134, 80, 124);
  ctx.beginPath();
  ctx.moveTo(206, 138);
  ctx.lineTo(256, 46);
  ctx.lineTo(306, 138);
  ctx.closePath();
  ctx.fillStyle = '#c8d7e3';
  ctx.fill();

  // Subtle cross atop steeple
  ctx.strokeStyle = '#ffd978';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(256, 18);
  ctx.lineTo(256, 50);
  ctx.moveTo(244, 30);
  ctx.lineTo(268, 30);
  ctx.stroke();

  // Warm arched sanctuary doors & glowing lancet windows
  const drawArchGlow = (cx: number, bottomY: number, w: number, h: number) => {
    paintRadialGlow(ctx, cx, bottomY - h * 0.5, 6, w * 1.8, [
      [0, 'rgba(255, 240, 165, 0.9)'],
      [0.5, 'rgba(255, 184, 58, 0.35)'],
      [1, 'rgba(255, 184, 58, 0)']
    ]);
    ctx.fillStyle = '#ffdf7e';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.5, bottomY);
    ctx.lineTo(cx - w * 0.5, bottomY - h * 0.65);
    ctx.quadraticCurveTo(cx, bottomY - h * 1.15, cx + w * 0.5, bottomY - h * 0.65);
    ctx.lineTo(cx + w * 0.5, bottomY);
    ctx.closePath();
    ctx.fill();
  };

  drawArchGlow(256, 552, 62, 108);
  drawArchGlow(178, 456, 28, 68);
  drawArchGlow(334, 456, 28, 68);
  drawArchGlow(256, 212, 24, 42);

  // Snow banks at base
  for (let i = 0; i < 16; i++) {
    gouacheDab(ctx, 120 + rng() * 270, 555 + rng() * 18, 42, 16, 0, '#cfdce6', 0.72, rng);
  }

  applyPaperGrain(ctx, 512, 640, rng, 0.06);
  return toTex(canvas);
}

function paintChild(saved: boolean): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 320);
  const rng = createSeededRng(saved ? 9012 : 9011);

  // Faint glow marking waiting child — turns warm golden-crimson when gifted a garment!
  paintRadialGlow(ctx, 128, 175, 12, 118, saved
    ? [
        [0, 'rgba(255, 218, 112, 0.72)'],
        [0.55, 'rgba(240, 152, 54, 0.25)'],
        [1, 'rgba(240, 152, 54, 0)']
      ]
    : [
        [0, 'rgba(255, 232, 165, 0.42)'],
        [0.55, 'rgba(182, 206, 224, 0.14)'],
        [1, 'rgba(182, 206, 224, 0)']
      ]);

  // Boots
  ctx.fillStyle = '#18222c';
  ctx.fillRect(102, 248, 20, 34);
  ctx.fillRect(134, 248, 20, 34);

  // Tunic / Sweater
  ctx.fillStyle = saved ? '#c7323e' : '#536778';
  ctx.beginPath();
  ctx.moveTo(92, 156);
  ctx.lineTo(164, 156);
  ctx.lineTo(174, 254);
  ctx.lineTo(82, 254);
  ctx.closePath();
  ctx.fill();

  if (saved) {
    // Festive knit yoke pattern + cozy scarf
    dryBrushStroke(ctx, 90, 176, 166, 176, 12, '#f5d487', rng, { alpha: 0.9, bristles: 6 });
    dryBrushStroke(ctx, 102, 156, 162, 162, 16, '#e8b956', rng, { alpha: 0.95, bristles: 7 });
    dryBrushStroke(ctx, 154, 162, 178, 212, 14, '#e8b956', rng, { alpha: 0.9, bristles: 6 });
  } else {
    // Shivering arms hugged close
    dryBrushStroke(ctx, 96, 186, 158, 198, 14, '#3e5060', rng, { alpha: 0.85 });
  }

  // Head
  ctx.fillStyle = '#edd2be';
  ctx.beginPath();
  ctx.arc(128, 124, 26, 0, Math.PI * 2);
  ctx.fill();

  // Hair or new bright knitted cap!
  if (saved) {
    ctx.fillStyle = '#dc2638';
    ctx.beginPath();
    ctx.arc(128, 114, 29, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#f4f8fc';
    ctx.beginPath();
    ctx.arc(128, 78, 10, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#2d292a';
    ctx.beginPath();
    ctx.arc(128, 116, 27, Math.PI * 0.95, Math.PI * 0.05);
    ctx.fill();
  }

  // Eyes
  ctx.fillStyle = '#1a1a1f';
  ctx.beginPath();
  ctx.arc(118, 126, 3, 0, Math.PI * 2);
  ctx.arc(138, 126, 3, 0, Math.PI * 2);
  ctx.fill();

  applyPaperGrain(ctx, 256, 320, rng, 0.06);
  return toTex(canvas);
}

/**
 * Focal Point #2: Sigga in her iconic bright crimson red pompom cap & warm red wool sweater
 * (facing RIGHT as she sprints away from the Cat on the road, or facing the door when knitting).
 */
function paintSigga(pose: 'runA' | 'runB' | 'jump' | 'slide' | 'knit'): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  const rng = createSeededRng(
    pose === 'runA' ? 301 : pose === 'runB' ? 302 : pose === 'jump' ? 303 : pose === 'slide' ? 304 : 305
  );

  ctx.save();
  if (pose === 'slide') {
    ctx.translate(128, 178);
    ctx.rotate(-0.62);
    ctx.translate(-128, -150);
  } else if (pose === 'jump') {
    ctx.translate(0, -14);
  }

  // Subtle dark rim shadow so Sigga reads cleanly over white snow
  paintRadialGlow(ctx, 128, 150, 12, 86, [
    [0, 'rgba(10, 18, 28, 0.28)'],
    [1, 'rgba(10, 18, 28, 0)']
  ]);

  // Legs / dark woolen leggings & boots
  const drawLeg = (x0: number, y0: number, x1: number, y1: number) => {
    dryBrushStroke(ctx, x0, y0, x1, y1, 16, '#1a2430', rng, { alpha: 0.95, bristles: 7 });
    ctx.fillStyle = '#0f161f';
    ctx.beginPath();
    ctx.ellipse(x1 + 6, y1 + 4, 13, 7, 0.1, 0, Math.PI * 2);
    ctx.fill();
  };

  if (pose === 'runA') {
    drawLeg(122, 168, 92, 224);
    drawLeg(134, 168, 166, 218);
  } else if (pose === 'runB') {
    drawLeg(122, 168, 152, 222);
    drawLeg(134, 168, 102, 220);
  } else if (pose === 'jump') {
    drawLeg(120, 166, 94, 206);
    drawLeg(138, 166, 166, 198);
  } else if (pose === 'slide') {
    drawLeg(122, 168, 182, 206);
    drawLeg(134, 168, 172, 218);
  } else {
    drawLeg(118, 172, 114, 226);
    drawLeg(138, 172, 144, 226);
  }

  // Red wool sweater torso (leaning forward in sprint!)
  ctx.save();
  ctx.translate(128, 136);
  ctx.rotate(pose === 'knit' ? 0.06 : 0.24);
  ctx.fillStyle = '#b92637';
  ctx.beginPath();
  ctx.moveTo(-24, -26);
  ctx.lineTo(24, -26);
  ctx.lineTo(28, 36);
  ctx.lineTo(-28, 36);
  ctx.closePath();
  ctx.fill();

  // Dry-brush wool sweater texture & traditional pale Icelandic yoke band
  dryBrushStroke(ctx, -22, -14, 22, -14, 10, '#f2dfc2', rng, { alpha: 0.82, bristles: 6 });
  dryBrushStroke(ctx, -24, 4, 24, 6, 14, '#d93244', rng, { alpha: 0.6, bristles: 7 });

  // Arms
  if (pose === 'knit') {
    dryBrushStroke(ctx, 14, -10, 48, 8, 13, '#b92637', rng, { alpha: 0.95 });
    // Wooden knitting needles flashing!
    ctx.strokeStyle = '#f2c87d';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(36, 18);
    ctx.lineTo(74, -12);
    ctx.moveTo(40, -6);
    ctx.lineTo(74, 22);
    ctx.stroke();
  } else if (pose === 'runA') {
    dryBrushStroke(ctx, 10, -12, 42, 4, 12, '#b92637', rng, { alpha: 0.95 });
    dryBrushStroke(ctx, -10, -10, -40, 12, 12, '#961e2c', rng, { alpha: 0.95 });
  } else {
    dryBrushStroke(ctx, 10, -12, 34, 16, 12, '#b92637', rng, { alpha: 0.95 });
    dryBrushStroke(ctx, -10, -10, -34, -2, 12, '#961e2c', rng, { alpha: 0.95 });
  }
  ctx.restore();

  // Head (warm rosy picture-book face)
  const hx = pose === 'knit' ? 132 : 138;
  const hy = pose === 'knit' ? 92 : 90;
  ctx.fillStyle = '#f2d3be';
  ctx.beginPath();
  ctx.arc(hx, hy, 22, 0, Math.PI * 2);
  ctx.fill();

  // Determined expression
  ctx.fillStyle = '#1b1d24';
  ctx.beginPath();
  ctx.arc(hx + 10, hy - 2, 2.8, 0, Math.PI * 2);
  ctx.fill();
  // Rosy cold cheek
  ctx.fillStyle = 'rgba(220, 88, 92, 0.42)';
  ctx.beginPath();
  ctx.arc(hx + 6, hy + 6, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // FOCAL POINT #2: Bright Crimson Red Pompom Cap (vibrant dry-brush knit + fluffy white pompom!)
  ctx.save();
  ctx.translate(hx - 2, hy - 10);
  ctx.rotate(pose === 'knit' ? -0.15 : -0.35);

  // Subtle crimson halo so Sigga is instantly legible even in snow whiteouts
  paintRadialGlow(ctx, 0, -6, 6, 44, [
    [0, 'rgba(235, 42, 62, 0.35)'],
    [1, 'rgba(235, 42, 62, 0)']
  ]);

  ctx.fillStyle = '#e02438';
  ctx.beginPath();
  ctx.arc(0, 6, 25, Math.PI * 1.02, -0.02);
  ctx.quadraticCurveTo(8, -22, -26, -16);
  ctx.closePath();
  ctx.fill();

  // Knitted ribbing brim & crimson impasto strokes
  dryBrushStroke(ctx, -24, 6, 24, 6, 11, '#ff364c', rng, { alpha: 0.9, bristles: 7 });
  dryBrushStroke(ctx, -20, -4, 18, -8, 12, '#c81c2e', rng, { alpha: 0.85, bristles: 7 });

  // Snow-white fluffy pompom trailing back
  gouacheDab(ctx, -28, -18, 13, 13, 0, '#f5f9fc', 0.96, rng);
  gouacheDab(ctx, -26, -16, 8, 8, 0, '#ffffff', 0.9, rng);
  ctx.restore();

  ctx.restore();
  applyPaperGrain(ctx, 256, 256, rng, 0.06);
  return toTex(canvas);
}

function paintFence(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 192);
  const rng = createSeededRng(4011);

  // Weathered timber fence posts & rails with snow caps
  for (const px of [44, 128, 212]) {
    dryBrushStroke(ctx, px, 180, px + (rng() - 0.5) * 6, 52, 18, '#23323f', rng, { alpha: 0.95 });
    dryBrushStroke(ctx, px - 6, 52, px + 8, 52, 10, '#d8e5ee', rng, { alpha: 0.9 });
  }
  dryBrushStroke(ctx, 22, 86, 236, 84, 14, '#1b2833', rng, { alpha: 0.95 });
  dryBrushStroke(ctx, 24, 134, 234, 136, 14, '#1b2833', rng, { alpha: 0.95 });
  dryBrushStroke(ctx, 24, 78, 234, 76, 8, '#cbdbe6', rng, { alpha: 0.85 });

  applyPaperGrain(ctx, 256, 192, rng, 0.06);
  return toTex(canvas);
}

function paintEaves(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(320, 192);
  const rng = createSeededRng(4021);

  // Heavy low timber barn overhang with jagged blue-white icicles (Slide under!)
  ctx.fillStyle = '#182430';
  ctx.fillRect(14, 12, 292, 66);
  dryBrushStroke(ctx, 14, 24, 306, 24, 24, '#cadbe6', rng, { alpha: 0.88 });

  // Icicles hanging down
  for (let x = 28; x < 292; x += 22) {
    const len = 38 + rng() * 58;
    ctx.fillStyle = rng() > 0.4 ? '#b7d0e0' : '#dcecf5';
    ctx.beginPath();
    ctx.moveTo(x - 7, 74);
    ctx.lineTo(x + 7, 74);
    ctx.lineTo(x + (rng() - 0.5) * 5, 74 + len);
    ctx.closePath();
    ctx.fill();
  }

  applyPaperGrain(ctx, 320, 192, rng, 0.05);
  return toTex(canvas);
}

function paintRoofLedge(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(384, 224);
  const rng = createSeededRng(4033);

  // Low Icelandic turf shed roof — climbable with Mittens!
  ctx.fillStyle = '#1b2834';
  ctx.fillRect(28, 72, 328, 144);
  for (let x = 36; x < 350; x += 18) {
    dryBrushStroke(ctx, x, 76, x, 214, 6, '#101a23', rng, { alpha: 0.65 });
  }

  // Snow-blanketed timber eaves lip
  dryBrushStroke(ctx, 16, 68, 368, 68, 30, '#bdd0dd', rng, { alpha: 0.95 });
  dryBrushStroke(ctx, 18, 56, 366, 56, 14, '#e3eef5', rng, { alpha: 0.9 });

  // Climbable wooden rung marks on left face (visual affordance for Mittens)
  for (let y = 96; y <= 186; y += 30) {
    dryBrushStroke(ctx, 22, y, 52, y, 7, '#d9a44e', rng, { alpha: 0.85 });
  }

  applyPaperGrain(ctx, 384, 224, rng, 0.06);
  return toTex(canvas);
}

function paintBarnDoor(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 320);
  const rng = createSeededRng(4049);

  // Timber frame & swinging heavy barn door (highlights warmly when Hurðaskellir is active!)
  ctx.fillStyle = '#2d231d';
  ctx.fillRect(58, 32, 140, 276);
  for (let x = 68; x < 194; x += 18) {
    dryBrushStroke(ctx, x, 38, x, 302, 7, '#191310', rng, { alpha: 0.72 });
  }
  // Cross brace
  dryBrushStroke(ctx, 64, 48, 192, 290, 14, '#423328', rng, { alpha: 0.9 });
  dryBrushStroke(ctx, 192, 48, 64, 290, 14, '#423328', rng, { alpha: 0.9 });

  // Iron hinges & warm brass latch
  ctx.fillStyle = '#d9a243';
  ctx.fillRect(62, 78, 36, 10);
  ctx.fillRect(62, 238, 36, 10);
  ctx.beginPath();
  ctx.arc(178, 174, 8, 0, Math.PI * 2);
  ctx.fill();

  // Snow cap on top frame
  dryBrushStroke(ctx, 50, 30, 206, 30, 16, '#d6e4ee', rng, { alpha: 0.92 });
  applyPaperGrain(ctx, 256, 320, rng, 0.06);
  return toTex(canvas);
}

function paintSnowDrift(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 128);
  const rng = createSeededRng(4055);
  for (let i = 0; i < 12; i++) {
    gouacheDab(
      ctx,
      54 + rng() * 148,
      78 + rng() * 26,
      54 + rng() * 28,
      26 + rng() * 14,
      (rng() - 0.5) * 0.25,
      i % 2 === 0 ? '#d8e6f0' : '#9bb3c4',
      0.72,
      rng
    );
  }
  return toTex(canvas);
}

function paintWoolSkein(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 128);
  const rng = createSeededRng(5011);

  paintRadialGlow(ctx, 64, 64, 8, 56, [
    [0, 'rgba(255, 232, 168, 0.72)'],
    [0.55, 'rgba(240, 195, 110, 0.22)'],
    [1, 'rgba(240, 195, 110, 0)']
  ]);

  // Cozy hand-spun cream & crimson wool ball
  gouacheDab(ctx, 64, 64, 28, 25, 0.2, '#f5ebd6', 0.96, rng);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI;
    dryBrushStroke(
      ctx,
      64 - Math.cos(a) * 24,
      64 - Math.sin(a) * 24,
      64 + Math.cos(a) * 24,
      64 + Math.sin(a) * 24,
      5,
      i % 3 === 0 ? '#d94c52' : '#d6c3a3',
      rng,
      { alpha: 0.75, curve: 10 }
    );
  }
  // Trailing loose yarn tail
  dryBrushStroke(ctx, 84, 72, 112, 92, 4, '#f5ebd6', rng, { alpha: 0.9, curve: -12 });
  return toTex(canvas);
}

function paintDecoy(kind: 'pompom' | 'sausage'): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 128);
  const rng = createSeededRng(kind === 'pompom' ? 5021 : 5022);

  if (kind === 'pompom') {
    paintRadialGlow(ctx, 64, 64, 6, 52, [
      [0, 'rgba(255, 100, 110, 0.55)'],
      [1, 'rgba(255, 100, 110, 0)']
    ]);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      dryBrushStroke(
        ctx,
        64,
        64,
        64 + Math.cos(a) * 32,
        64 + Math.sin(a) * 32,
        7,
        i % 3 === 0 ? '#ffffff' : '#e0283d',
        rng,
        { alpha: 0.88 }
      );
    }
  } else {
    // Bjúgnakrækir smoked Icelandic sausage link!
    paintRadialGlow(ctx, 64, 64, 8, 54, [
      [0, 'rgba(255, 196, 98, 0.55)'],
      [1, 'rgba(255, 196, 98, 0)']
    ]);
    dryBrushStroke(ctx, 26, 72, 102, 54, 24, '#8f3822', rng, { alpha: 0.95, curve: -22 });
    dryBrushStroke(ctx, 32, 68, 96, 52, 10, '#cc6b3d', rng, { alpha: 0.75, curve: -20 });
    // Butcher twine knots
    ctx.strokeStyle = '#efe0c4';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(22, 74);
    ctx.lineTo(14, 78);
    ctx.moveTo(104, 52);
    ctx.lineTo(114, 48);
    ctx.stroke();
  }
  return toTex(canvas);
}

function paintPawPrint(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 128);
  const rng = createSeededRng(5099);

  // Heavy dark snow-pressed Yule Cat paw print
  gouacheDab(ctx, 64, 78, 30, 24, 0, '#0c1824', 0.82, rng);
  const toes = [
    [34, 46],
    [54, 34],
    [76, 34],
    [96, 48]
  ];
  for (const [tx, ty] of toes) {
    gouacheDab(ctx, tx, ty, 12, 15, 0, '#0c1824', 0.82, rng);
  }
  return toTex(canvas);
}

/**
 * Farmhouse Kitchen Hub backdrop: warm crackling stone hearth, wooden loom,
 * and frost-framed window looking out over the snowy valley!
 */
function paintHubRoom(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(1024, 576);
  const rng = createSeededRng(6001);

  // Dark cozy timber interior walls
  const bg = ctx.createLinearGradient(0, 0, 1024, 576);
  bg.addColorStop(0, '#14171f');
  bg.addColorStop(0.5, '#1d1c22');
  bg.addColorStop(1, '#121318');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 576);

  // Horizontal log/plank dry-brush walls
  for (let y = 16; y < 560; y += 36) {
    dryBrushStroke(ctx, 0, y, 1024, y + (rng() - 0.5) * 4, 18, '#28221e', rng, { alpha: 0.45 });
  }

  // Left: Warm stone hearth & crackling peat fire
  paintRadialGlow(ctx, 185, 395, 22, 310, [
    [0, 'rgba(255, 212, 92, 0.72)'],
    [0.35, 'rgba(235, 130, 38, 0.34)'],
    [0.75, 'rgba(165, 68, 22, 0.1)'],
    [1, 'rgba(0, 0, 0, 0)']
  ]);

  // Hearth stonework
  ctx.fillStyle = '#2c292b';
  ctx.fillRect(46, 175, 275, 340);
  ctx.fillStyle = '#120d0c';
  ctx.beginPath();
  ctx.arc(184, 415, 76, Math.PI, 0);
  ctx.lineTo(260, 495);
  ctx.lineTo(108, 495);
  ctx.closePath();
  ctx.fill();

  // Painted gouache flames
  gouacheDab(ctx, 184, 442, 46, 52, 0, '#e86820', 0.9, rng);
  gouacheDab(ctx, 184, 448, 28, 38, 0.1, '#ffbc3b', 0.95, rng);
  gouacheDab(ctx, 184, 462, 16, 22, 0, '#fff4b8', 0.95, rng);

  // Center-right: Tall frosted farmhouse window overlooking the midnight snowy valley!
  const wx = 412;
  const wy = 96;
  const ww = 290;
  const wh = 240;
  const skyGrad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
  skyGrad.addColorStop(0, '#0a1622');
  skyGrad.addColorStop(0.6, '#1f3a4e');
  skyGrad.addColorStop(1, '#7995a8');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(wx, wy, ww, wh);

  // Distant valley hills inside window
  ctx.fillStyle = '#253c4d';
  ctx.beginPath();
  ctx.moveTo(wx, wy + wh);
  ctx.lineTo(wx + 75, wy + 150);
  ctx.lineTo(wx + 195, wy + 178);
  ctx.lineTo(wx + ww, wy + 140);
  ctx.lineTo(wx + ww, wy + wh);
  ctx.closePath();
  ctx.fill();

  // Colossal Yule Cat silhouette & tiny glowing amber eye prowling on the distant ridge!
  ctx.fillStyle = '#070c12';
  ctx.beginPath();
  ctx.ellipse(wx + 188, wy + 156, 62, 30, -0.06, 0, Math.PI * 2);
  ctx.fill();
  paintRadialGlow(ctx, wx + 148, wy + 146, 1, 16, [
    [0, 'rgba(255, 232, 92, 0.98)'],
    [0.5, 'rgba(255, 165, 32, 0.45)'],
    [1, 'rgba(255, 165, 32, 0)']
  ]);

  // Window timber frame & muntins
  ctx.strokeStyle = '#241c17';
  ctx.lineWidth = 14;
  ctx.strokeRect(wx, wy, ww, wh);
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(wx + ww * 0.5, wy);
  ctx.lineTo(wx + ww * 0.5, wy + wh);
  ctx.moveTo(wx, wy + wh * 0.5);
  ctx.lineTo(wx + ww, wy + wh * 0.5);
  ctx.stroke();

  // Right: Traditional wooden Icelandic upright loom with red & cream wool skeins
  dryBrushStroke(ctx, 785, 118, 785, 512, 16, '#4d3726', rng, { alpha: 0.95 });
  dryBrushStroke(ctx, 945, 118, 945, 512, 16, '#4d3726', rng, { alpha: 0.95 });
  dryBrushStroke(ctx, 768, 134, 962, 134, 18, '#5c412d', rng, { alpha: 0.95 });
  dryBrushStroke(ctx, 772, 412, 958, 412, 14, '#5c412d', rng, { alpha: 0.95 });
  for (let x = 804; x <= 926; x += 12) {
    dryBrushStroke(ctx, x, 142, x, 410, 3, x % 24 === 0 ? '#d93848' : '#e8dcc4', rng, {
      alpha: 0.78
    });
  }

  applyPaperGrain(ctx, 1024, 576, rng, 0.06);
  return toTex(canvas);
}

function paintYuleLad(boon: BoonId): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 320);
  const rng = createSeededRng(boon.length * 1009 + 77);

  // Mischievous storybook folklore Yule Lad in weathered wool coat & pointed cap
  const palette: Record<BoonId, { coat: string; hat: string; glow: string }> = {
    hurdaskellir: { coat: '#3c2e28', hat: '#b84c2c', glow: 'rgba(217, 130, 43, 0.45)' },
    gluggagaegir: { coat: '#263848', hat: '#d6a438', glow: 'rgba(242, 193, 78, 0.48)' },
    bjugnakraekir: { coat: '#4a2924', hat: '#c95c38', glow: 'rgba(201, 92, 56, 0.48)' },
    stufur: { coat: '#2d4652', hat: '#6fb4c7', glow: 'rgba(111, 180, 199, 0.48)' },
    stekkjarstaur: { coat: '#4b4a3c', hat: '#e3d7b4', glow: 'rgba(214, 205, 160, 0.48)' },
    thvorusleikir: { coat: '#33334f', hat: '#9a8fd0', glow: 'rgba(160, 150, 225, 0.48)' }
  };
  const p = palette[boon];

  paintRadialGlow(ctx, 128, 165, 14, 118, [
    [0, p.glow],
    [1, 'rgba(0,0,0,0)']
  ]);

  const scale = boon === 'stufur' ? 0.76 : 1;
  ctx.save();
  ctx.translate(128, 285);
  ctx.scale(scale, scale);
  ctx.translate(-128, -285);

  // Coat
  ctx.fillStyle = p.coat;
  ctx.beginPath();
  ctx.moveTo(86, 148);
  ctx.lineTo(170, 148);
  ctx.lineTo(188, 272);
  ctx.lineTo(68, 272);
  ctx.closePath();
  ctx.fill();

  // Bushy frosty beard
  gouacheDab(ctx, 128, 168, 36, 44, 0, '#dce5ec', 0.94, rng);

  // Face
  ctx.fillStyle = '#e8c4ad';
  ctx.beginPath();
  ctx.arc(128, 122, 26, 0, Math.PI * 2);
  ctx.fill();

  // Twinkling eyes
  ctx.fillStyle = '#18181f';
  ctx.beginPath();
  ctx.arc(118, 120, 3.2, 0, Math.PI * 2);
  ctx.arc(138, 120, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Tall drooping Icelandic knit cap
  ctx.fillStyle = p.hat;
  ctx.beginPath();
  ctx.moveTo(94, 110);
  ctx.quadraticCurveTo(126, 26, 178, 72);
  ctx.quadraticCurveTo(154, 108, 160, 112);
  ctx.closePath();
  ctx.fill();

  // Signature prop
  if (boon === 'bjugnakraekir') {
    dryBrushStroke(ctx, 166, 188, 212, 164, 14, '#8f3822', rng, { alpha: 0.95, curve: -12 });
  } else if (boon === 'hurdaskellir') {
    dryBrushStroke(ctx, 174, 145, 206, 245, 16, '#5c3c28', rng, { alpha: 0.95 });
  } else if (boon === 'gluggagaegir') {
    ctx.strokeStyle = '#ffda66';
    ctx.lineWidth = 4;
    ctx.strokeRect(166, 148, 34, 42);
  }
  ctx.restore();

  applyPaperGrain(ctx, 256, 320, rng, 0.06);
  return toTex(canvas);
}
