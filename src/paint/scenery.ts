import { PALETTE as P } from '../config/palette';
import { Painter, mix } from './brush';

/**
 * Painted scenery. Each function paints one canvas with dry-brush strokes and
 * returns the Painter (call .texture()). Sizes are in pixels; the stage maps
 * them onto planes.
 */

type Stops = Array<[number, number]>;

function sample(stops: Stops, t: number): number {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (t <= t1) return mix(c0, c1, (t - t0) / (t1 - t0));
  }
  return stops[stops.length - 1][1];
}

/** Draws a stroke, and again across the seam, so the canvas tiles horizontally. */
function wrapDaub(p: Painter, x: number, y: number, len: number, w: number, a: number, c: number, alpha: number, dry = 0.5) {
  const m = len + w;
  p.daub(x, y, len, w, a, c, alpha, { dry });
  if (x < m) p.daub(x + p.w, y, len, w, a, c, alpha, { dry });
  if (x > p.w - m) p.daub(x - p.w, y, len, w, a, c, alpha, { dry });
}

/** The canvas covers the visible sky only (world y ≈ 63 at the top to -27 at the bottom). */
export const SKY_STOPS: Stops = [
  [0, P.skyTop],
  [0.2, P.skyMid],
  [0.34, P.cobalt],
  [0.42, P.skyLow],
  [0.48, P.horizonRose],
  [0.53, P.horizonPeach],
  [0.6, P.dusk],
  [1, P.cobalt],
];

export function paintSky(): Painter {
  const p = new Painter(1024, 512, 11);
  p.gradient(SKY_STOPS);
  // Warm glow low on the left, behind the farms (the reference's peach horizon).
  p.glow(300, 262, 300, 70, P.horizonGold, 0.5);
  // Broad, slightly tilted horizontal strokes in the local colour.
  for (let i = 0; i < 700; i++) {
    const y = p.rand(0, 512);
    const t = y / 512 + p.rand(-0.04, 0.04);
    const c = sample(SKY_STOPS, t);
    p.daub(p.rand(-40, 1064), y, p.rand(60, 260), p.rand(6, 26), p.rand(-0.06, 0.06), mix(c, p.r() < 0.5 ? 0xffffff : P.skyTop, p.rand(0, 0.12)), p.rand(0.25, 0.6), { dry: 0.6 });
  }
  // Sweeping blizzard streaks in the upper sky.
  for (let i = 0; i < 90; i++) {
    const y = p.rand(5, 200);
    p.daub(p.rand(0, 1024), y, p.rand(120, 360), p.rand(4, 12), -0.35 + p.rand(-0.1, 0.1), mix(sample(SKY_STOPS, y / 512), P.frost, 0.35), p.rand(0.12, 0.3), { dry: 0.8 });
  }
  p.grain(0.4);
  return p;
}

/** Tileable far mountain range with moonlit snowy faces. */
export function paintMountains(): Painter {
  const W = 2048;
  const H = 512;
  const p = new Painter(W, H, 23);
  const TAU = Math.PI * 2;
  const ridge = (x: number) => {
    const u = (x / W) * TAU;
    const v = 0.5 + 0.18 * Math.sin(u * 3 + 1) + 0.12 * Math.sin(u * 7 + 2) + 0.06 * Math.sin(u * 13) + 0.04 * Math.abs(Math.sin(u * 19));
    return H * (1 - v * 0.95);
  };
  const g = p.ctx;
  g.fillStyle = `#${P.mountainFar.toString(16).padStart(6, '0')}`;
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) g.lineTo(x, ridge(x));
  g.lineTo(W, H);
  g.fill();
  // Strokes follow the slope: lit faces on the left of each peak.
  for (let i = 0; i < 2600; i++) {
    const x = p.rand(0, W);
    const top = ridge(x);
    const y = top + p.rand(0, H - top) * Math.pow(p.r(), 0.8);
    const slope = (ridge(x + 6) - ridge(x - 6)) / 12;
    const lit = slope > 0.05 && y - top < 140 && p.r() < 0.7;
    const depth = (y - top) / (H - top + 1);
    let c = lit ? mix(P.mountainFar, P.mountainLit, p.rand(0.3, 0.9)) : mix(P.mountainFar, P.hillDark, p.rand(0, 0.6));
    c = mix(c, P.fog, depth * 0.7);
    const a = Math.atan(slope) * 0.9 + p.rand(-0.15, 0.15);
    wrapDaub(p, x, y, p.rand(20, 70), p.rand(3, 9), a, c, p.rand(0.4, 0.85));
  }
  // Mist low down.
  for (let i = 0; i < 260; i++) {
    const y = p.rand(H * 0.7, H);
    wrapDaub(p, p.rand(0, W), y, p.rand(80, 260), p.rand(8, 22), p.rand(-0.04, 0.04), mix(P.fog, P.dusk, p.r()), p.rand(0.2, 0.5), 0.7);
  }
  p.grain(0.35);
  return p;
}

/** Tileable mid-ground: rolling hills and bushy dark masses with snow on top. */
export function paintHills(): Painter {
  const W = 2048;
  const H = 320;
  const p = new Painter(W, H, 37);
  const TAU = Math.PI * 2;
  const crest = (x: number) => {
    const u = (x / W) * TAU;
    return H * (0.42 - 0.14 * Math.sin(u * 4 + 0.5) - 0.07 * Math.sin(u * 9 + 1.3) - 0.05 * Math.sin(u * 17));
  };
  const g = p.ctx;
  g.fillStyle = `#${P.hillDark.toString(16).padStart(6, '0')}`;
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) g.lineTo(x, crest(x) + 12);
  g.lineTo(W, H);
  g.fill();
  // Bush clumps: rounded bundles of short strokes.
  for (let k = 0; k < 46; k++) {
    const cx = p.rand(0, W);
    const cy = crest(cx) + p.rand(-10, 30);
    const rad = p.rand(30, 90);
    for (let i = 0; i < 40; i++) {
      const a = p.rand(0, Math.PI * 2);
      const rr = rad * Math.sqrt(p.r());
      const x = cx + Math.cos(a) * rr * 1.3;
      const y = cy + Math.sin(a) * rr * 0.8;
      const top = y < cy - rad * 0.2;
      const c = top ? mix(P.bush, P.dusk, p.rand(0, 0.6)) : mix(P.hillDark, P.bush, p.rand(0, 0.7));
      wrapDaub(p, x, y, p.rand(10, 30), p.rand(4, 9), p.rand(-1.2, 1.2), c, p.rand(0.5, 0.9));
    }
  }
  // Snow along the crests.
  for (let i = 0; i < 700; i++) {
    const x = p.rand(0, W);
    const y = crest(x) + p.rand(6, 90) * Math.pow(p.r(), 1.4) + 10;
    const slope = (crest(x + 5) - crest(x - 5)) / 10;
    wrapDaub(p, x, y, p.rand(14, 50), p.rand(3, 7), Math.atan(slope), mix(P.snowShadow, P.snowLit, p.rand(0, 0.7)), p.rand(0.25, 0.55));
  }
  // Body of the hills.
  for (let i = 0; i < 900; i++) {
    const x = p.rand(0, W);
    const top = crest(x) + 40;
    const y = top + p.rand(0, H - top);
    wrapDaub(p, x, y, p.rand(30, 90), p.rand(4, 12), p.rand(-0.1, 0.1), mix(P.hillDark, P.snowShadow, p.rand(0, 0.6)), p.rand(0.3, 0.7));
  }
  p.grain(0.35);
  return p;
}

/** Snowfield texture for the ground plane: u tiles along the run, v runs far (top) to near (bottom). */
export function paintGround(): Painter {
  const p = new Painter(1024, 512, 41);
  p.gradient([
    [0, P.skyLow],
    [0.3, P.dusk],
    [0.62, P.snowShadow],
    [0.8, P.snowLit],
    [1, P.snowNear],
  ]);
  for (let i = 0; i < 2200; i++) {
    const y = p.rand(0, 512);
    const t = y / 512;
    const near = 0.3 + t;
    const base = t < 0.6 ? mix(P.skyLow, P.snowShadow, t / 0.6) : mix(P.snowShadow, P.snowNear, (t - 0.6) / 0.4);
    const roll = p.r();
    const c = roll < 0.2 ? mix(base, P.snowWhite, p.rand(0.2, 0.7)) : roll < 0.5 ? mix(base, P.snowShadow, p.rand(0.2, 0.6)) : mix(base, P.frost, p.rand(0, 0.4));
    wrapDaub(p, p.rand(0, 1024), y, p.rand(40, 160) * near, p.rand(3, 12) * near, p.rand(-0.05, 0.05), c, p.rand(0.35, 0.8), 0.65);
  }
  p.grain(0.4);
  return p;
}

/** A low band of blowing mist (tileable) that softens where the snowfield meets the hills. */
export function paintMist(): Painter {
  const W = 1024;
  const H = 128;
  const p = new Painter(W, H, 47);
  for (let i = 0; i < 500; i++) {
    const y = p.rand(10, H - 6);
    const t = y / H;
    const a = Math.sin(t * Math.PI) * p.rand(0.2, 0.55);
    wrapDaub(p, p.rand(0, W), y, p.rand(80, 240), p.rand(6, 20), p.rand(-0.03, 0.03), mix(P.dusk, P.frost, p.rand(0.1, 0.7)), a, 0.75);
  }
  return p;
}

/** A ragged foreground snowdrift band (tileable), seen edge-on at the bottom of the frame. */
export function paintDrift(): Painter {
  const W = 1024;
  const H = 160;
  const p = new Painter(W, H, 43);
  const TAU = Math.PI * 2;
  const edge = (x: number) => H * (0.35 + 0.12 * Math.sin((x / W) * TAU * 3) + 0.06 * Math.sin((x / W) * TAU * 11 + 1));
  for (let i = 0; i < 1500; i++) {
    const x = p.rand(0, W);
    const top = edge(x);
    const y = top + p.rand(0, H - top);
    const t = (y - top) / (H - top);
    const c = mix(mix(P.snowWhite, P.snowNear, p.r()), P.snowLit, t * 0.8);
    wrapDaub(p, x, y, p.rand(30, 110), p.rand(4, 14), p.rand(-0.12, 0.12), c, p.rand(0.5, 0.95), 0.5);
  }
  p.grain(0.4);
  return p;
}

/** A row of turf farmhouses with snowy roofs; `lit` adds a warm window and fairy lights. */
export function paintFarm(seed: number, lit: boolean): Painter {
  const p = new Painter(640, 384, seed);
  const ground = 360;
  const houses = 3;
  for (let k = 0; k < houses; k++) {
    const cx = 110 + k * 200 + p.rand(-15, 15);
    const hw = p.rand(70, 95);
    const wallTop = ground - p.rand(80, 110);
    const peak = wallTop - p.rand(80, 120);
    // Gable wall: vertical dark strokes.
    for (let i = 0; i < 120; i++) {
      const x = cx + p.rand(-hw, hw);
      const yTop = wallTop + (peak - wallTop) * Math.max(0, 1 - Math.abs(x - cx) / hw);
      const y = p.rand(yTop, ground);
      p.daub(x, y, p.rand(16, 40), p.rand(4, 10), Math.PI / 2 + p.rand(-0.15, 0.15), mix(P.houseDark, P.hillDark, p.rand(0, 0.6)), 0.9, { dry: 0.3 });
    }
    // Snow roof: thick white strokes along both slopes.
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 60; i++) {
        const u = p.r();
        const x = cx + side * (hw + 12) * u;
        const y = peak + (wallTop - peak) * u - p.rand(0, 10);
        const a = Math.atan2(wallTop - peak, side * (hw + 12));
        p.daub(x, y, p.rand(20, 50), p.rand(6, 14), a, mix(P.snowLit, P.snowWhite, p.rand(0, 0.8)), p.rand(0.6, 1));
      }
    }
    if (lit && k === 1) {
      p.glow(cx, ground - 50, 70, 50, P.windowWarm, 0.35);
      for (let i = 0; i < 10; i++) p.daub(cx + p.rand(-14, 14), ground - 50 + p.rand(-12, 12), 16, 8, p.rand(0, 3), mix(P.windowWarm, P.horizonGold, p.r()), 0.9, { dry: 0.1 });
      // Fairy lights along the roof edge.
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        const x = cx - (hw + 10) + u * (hw + 10) * 2;
        const y = peak + (wallTop - peak) * Math.abs(u * 2 - 1) + 6;
        p.daub(x, y, 5, 5, 0, i % 2 ? P.fairyRed : P.fairyGreen, 0.95, { dry: 0, bristles: 2 });
      }
    }
  }
  // Snow banked against the houses.
  for (let i = 0; i < 160; i++) p.daub(p.rand(0, 640), ground + p.rand(-14, 20), p.rand(30, 90), p.rand(5, 14), p.rand(-0.08, 0.08), mix(P.snowShadow, P.snowLit, p.r()), p.rand(0.5, 0.9));
  p.grain(0.35);
  return p;
}

/** Fence: 2.6 x 1.6 units at 100 px/unit. Base at the bottom of the canvas. */
export function paintFence(seed: number): Painter {
  const p = new Painter(260, 160, seed);
  const wood = () => mix(P.wood, P.woodShadow, p.rand(0, 0.7));
  for (const x of [40, 130, 220]) for (let i = 0; i < 3; i++) p.stroke(x + p.rand(-4, 4), 158, x + p.rand(-4, 4), 52 + p.rand(-4, 6), p.rand(10, 14), wood(), 0.95, { dry: 0.2 });
  for (const y of [118, 78]) for (let i = 0; i < 3; i++) p.stroke(18, y + p.rand(-3, 3), 242, y + p.rand(-3, 3), p.rand(9, 12), wood(), 0.95, { dry: 0.35 });
  // Snow caps.
  for (let i = 0; i < 26; i++) p.daub(p.rand(20, 240), 72 + p.rand(-5, 3), p.rand(20, 50), p.rand(5, 9), p.rand(-0.1, 0.1), mix(P.snowLit, P.snowWhite, p.r()), 0.9);
  for (const x of [40, 130, 220]) p.daub(x, 50, 22, 9, 0, P.snowWhite, 0.95);
  p.grain(0.3);
  return p;
}

/** Fish-drying rack: 3.8 x 3.6 units at 80 px/unit. */
export function paintRack(seed: number): Painter {
  const p = new Painter(304, 288, seed);
  const wood = () => mix(P.wood, P.woodShadow, p.rand(0, 0.7));
  for (const x of [24, 280]) for (let i = 0; i < 3; i++) p.stroke(x + p.rand(-4, 4), 288, x + p.rand(-4, 4), 40, p.rand(12, 16), wood(), 0.95, { dry: 0.25 });
  for (let i = 0; i < 3; i++) p.stroke(10, 48 + p.rand(-4, 4), 294, 48 + p.rand(-4, 4), p.rand(12, 16), wood(), 0.95, { dry: 0.3 });
  // Hanging dried fish: the low gap is obvious, slide under.
  for (let k = 0; k < 7; k++) {
    const x = 52 + k * 33 + p.rand(-4, 4);
    p.stroke(x, 52, x, 64, 2, P.woodShadow, 0.9, { dry: 0 });
    for (let i = 0; i < 3; i++) p.stroke(x + p.rand(-3, 3), 64, x + p.rand(-4, 4), 180 + p.rand(-8, 8), p.rand(9, 13), mix(P.fish, P.snowShadow, p.rand(0, 0.5)), 0.95, { dry: 0.3, taper: 0.9 });
    p.daub(x, 182, 16, 12, 0, mix(P.fish, P.frost, 0.3), 0.9, { dry: 0.2 });
  }
  for (let i = 0; i < 14; i++) p.daub(p.rand(14, 290), 40 + p.rand(-4, 2), p.rand(20, 50), p.rand(5, 8), 0, mix(P.snowLit, P.snowWhite, p.r()), 0.9);
  p.grain(0.3);
  return p;
}

/** Hay pile: 4 x 2.4 units at 64 px/unit. */
export function paintHay(seed: number): Painter {
  const p = new Painter(256, 154, seed);
  for (let i = 0; i < 260; i++) {
    const a = p.rand(Math.PI, Math.PI * 2);
    const rr = Math.sqrt(p.r());
    const x = 128 + Math.cos(a) * rr * 116;
    const y = 152 + Math.sin(a) * rr * 140;
    const lit = y < 80 || x < 100;
    p.daub(x, y, p.rand(14, 34), p.rand(2, 5), p.rand(-1.4, 1.4), lit ? mix(P.hay, P.hayLit, p.r()) : mix(P.hay, P.woodShadow, p.rand(0, 0.5)), 0.85, { dry: 0.4 });
  }
  for (let i = 0; i < 40; i++) p.daub(128 + p.rand(-70, 70), 26 + p.rand(-8, 16), p.rand(16, 40), p.rand(5, 9), p.rand(-0.3, 0.3), mix(P.snowLit, P.snowWhite, p.r()), 0.85);
  p.grain(0.3);
  return p;
}

/** A turf roof seen from the front (platform): w x h units at 48 px/unit, snow cap on top. */
export function paintTurfFront(seed: number, wUnits: number, hUnits: number): Painter {
  const pw = Math.min(2048, Math.round(wUnits * 48));
  const ph = Math.round((hUnits + 0.5) * 48);
  const p = new Painter(pw, ph, seed);
  for (let i = 0; i < (pw * ph) / 140; i++) {
    const x = p.rand(0, pw);
    const y = p.rand(20, ph);
    p.daub(x, y, p.rand(14, 36), p.rand(4, 9), p.rand(-0.3, 0.3), mix(P.turf, P.turfShadow, p.rand(0, 0.8)), 0.9);
  }
  for (let i = 0; i < pw / 6; i++) p.daub(p.rand(0, pw), p.rand(6, 26), p.rand(20, 50), p.rand(6, 12), p.rand(-0.06, 0.06), mix(P.snowLit, P.snowWhite, p.r()), 0.95);
  p.grain(0.3);
  return p;
}

/** Ice strip, tileable, seen from above. */
export function paintIce(): Painter {
  const p = new Painter(512, 96, 53);
  for (let i = 0; i < 260; i++) {
    const y = p.rand(6, 90);
    const edge = Math.sin((y / 96) * Math.PI);
    wrapDaub(p, p.rand(0, 512), y, p.rand(30, 120), p.rand(3, 10), p.rand(-0.05, 0.05), mix(P.ice, p.r() < 0.3 ? P.snowWhite : P.frost, p.r()), p.rand(0.3, 0.7) * edge, 0.6);
  }
  p.grain(0.25);
  return p;
}

/** A farmhouse with a door: 10 x 7.5 units at 51.2 px/unit. `lit` = warm window (a child saved). */
export function paintHome(seed: number, lit = true): Painter {
  const p = new Painter(512, 384, seed);
  const ground = 380;
  if (lit) p.glow(170, 260, 140, 110, P.windowWarm, 0.3);
  for (let i = 0; i < 260; i++) {
    const x = p.rand(50, 462);
    const top = 220 - Math.max(0, 1 - Math.abs(x - 256) / 206) * 150;
    p.daub(x, p.rand(top, ground), p.rand(20, 50), p.rand(5, 12), Math.PI / 2 + p.rand(-0.12, 0.12), mix(P.houseDark, P.nightBlue, p.rand(0, 0.5)), 0.95, { dry: 0.25 });
  }
  for (let side = -1; side <= 1; side += 2)
    for (let i = 0; i < 70; i++) {
      const u = p.r();
      const x = 256 + side * 220 * u;
      const y = 66 + 154 * u - p.rand(0, 10);
      p.daub(x, y, p.rand(24, 60), p.rand(7, 15), Math.atan2(154, side * 220), mix(P.snowLit, P.snowWhite, p.rand(0, 0.8)), 0.95);
    }
  // Window and door.
  for (let i = 0; i < 26; i++) p.daub(170 + p.rand(-24, 24), 270 + p.rand(-18, 18), 22, 10, p.rand(0, 3), lit ? mix(P.windowWarm, P.horizonGold, p.r()) : mix(P.nightBlue, P.skyTop, p.r()), 0.95, { dry: 0.1 });
  for (let i = 0; i < 18; i++) p.daub(330 + p.rand(-20, 20), 320 + p.rand(-50, 50), 30, 10, Math.PI / 2, mix(P.wood, P.woodShadow, p.r()), 0.95);
  p.grain(0.3);
  return p;
}

/** A ball of wool: 0.7 units at 96 px/unit. */
export function paintWoolBall(seed: number): Painter {
  const p = new Painter(64, 64, seed);
  for (let i = 0; i < 30; i++) {
    const a = p.rand(0, Math.PI * 2);
    const rr = p.rand(0, 22);
    p.daub(32 + Math.cos(a) * rr, 32 + Math.sin(a) * rr, p.rand(14, 26), p.rand(2, 4), a + Math.PI / 2, mix(P.woolBall, P.frost, p.rand(0, 0.5)), 0.9, { dry: 0.2, bristles: 3 });
  }
  p.stroke(34, 34, 50, 56, 3, P.woolBall, 0.9, { dry: 0, bend: 0.4 });
  return p;
}

/** A paw print in the snow, seen from above: 0.9 x 0.9 units. */
export function paintPawPrint(seed: number): Painter {
  const p = new Painter(64, 64, seed);
  const c = () => mix(P.snowShadow, P.catStreak, p.rand(0.2, 0.6));
  for (let i = 0; i < 6; i++) p.daub(32 + p.rand(-4, 4), 40 + p.rand(-4, 4), 20, 9, p.rand(0, 3), c(), 0.7, { dry: 0.3 });
  for (const [x, y] of [[16, 20], [27, 12], [39, 12], [50, 20]]) p.daub(x, y, 9, 7, p.rand(0, 3), c(), 0.75, { dry: 0.3, bristles: 3 });
  return p;
}

/** Snow that tiles in both directions (the road in the midnight charge). */
export function paintSnowTile(): Painter {
  const W = 512;
  const p = new Painter(W, W, 59);
  p.fill(P.snowShadow);
  for (let i = 0; i < 900; i++) {
    const x = p.rand(0, W);
    const y = p.rand(0, W);
    const c = mix(mix(P.snowShadow, P.snowLit, p.r()), p.r() < 0.2 ? P.snowWhite : P.dusk, p.rand(0, 0.4));
    for (const dy of [0, -W, W]) {
      if (y + dy < -40 || y + dy > W + 40) continue;
      wrapDaub(p, x, y + dy, p.rand(30, 110), p.rand(4, 12), p.rand(-0.06, 0.06), c, p.rand(0.4, 0.85), 0.6);
    }
  }
  p.grain(0.35);
  return p;
}
