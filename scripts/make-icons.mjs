// Procedurally paints the app icons (no art assets exist): a night-blue square,
// a peach horizon, white fur strokes, the amber eye and a red cap.
// Run: node scripts/make-icons.mjs   (writes public/icon-*.png)
import fs from 'node:fs';
import zlib from 'node:zlib';

const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const NIGHT = hex(0x050d22), COBALT = hex(0x1d4a8a), PEACH = hex(0xf2ad80), FUR = hex(0xeef2f8), EYE = hex(0xffc21f), RED = hex(0xd2302a);

function rng(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function paint(N) {
  const px = new Float32Array(N * N * 3);
  const put = (x, y, c, a) => {
    if (x < 0 || y < 0 || x >= N || y >= N || a <= 0) return;
    const i = (y * N + x) * 3;
    for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - a) + c[k] * a;
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const v = y / N;
      const t = Math.max(0, Math.min(1, (v - 0.35) / 0.4));
      const glow = Math.max(0, 1 - Math.abs(v - 0.72) / 0.12) * 0.55;
      for (let k = 0; k < 3; k++) px[(y * N + x) * 3 + k] = NIGHT[k] * (1 - t) + COBALT[k] * t;
      put(x, y, PEACH, glow);
    }
  const r = rng(7);
  // Dry-brush fur strokes sweeping down-left.
  for (let s = 0; s < 70; s++) {
    const x0 = N * (0.35 + r() * 0.7), y0 = N * (0.05 + r() * 0.55);
    const len = N * (0.15 + r() * 0.25), w = N * (0.01 + r() * 0.02);
    const ang = Math.PI * (0.72 + r() * 0.12);
    const dark = x0 > N * 0.85;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const cx = x0 + Math.cos(ang) * i, cy = y0 + Math.sin(ang) * i * 0.6;
      const ww = w * Math.sin(Math.PI * Math.min(1, u * 1.2 + 0.05));
      for (let j = -ww; j <= ww; j++) {
        if (r() < 0.35) continue; // dry edges
        put(Math.round(cx), Math.round(cy + j), dark ? NIGHT : FUR, 0.55 * (1 - u * 0.6));
      }
    }
  }
  // The eye.
  const ex = N * 0.42, ey = N * 0.38;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = Math.hypot((x - ex) / 1.4, y - ey) / N;
      put(x, y, EYE, Math.max(0, 1 - d / 0.11) ** 1.5);
    }
  // A tiny red cap.
  const cx = N * 0.2, cy = N * 0.82;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if (Math.hypot(x - cx, (y - cy) * 1.3) < N * 0.06 && y < cy + N * 0.02) put(x, y, RED, 1);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if (Math.hypot(x - cx, y - (cy - N * 0.06)) < N * 0.022) put(x, y, FUR, 1);
  return px;
}

function png(N, px) {
  const raw = Buffer.alloc(N * (N * 3 + 1));
  for (let y = 0; y < N; y++) {
    raw[y * (N * 3 + 1)] = 0;
    for (let i = 0; i < N * 3; i++) raw[y * (N * 3 + 1) + 1 + i] = Math.max(0, Math.min(255, Math.round(px[y * N * 3 + i])));
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(N, 0);
  ihdr.writeUInt32BE(N, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const [N, name] of [[192, 'icon-192.png'], [512, 'icon-512.png'], [180, 'apple-touch-icon.png']]) {
  fs.writeFileSync(new URL(`../public/${name}`, import.meta.url), png(N, paint(N)));
  console.log('wrote', name);
}
