// Renders FinTrack's PWA PNG icons (same artwork as public/favicon.svg) with no dependencies:
// a tiny anti-aliased rasteriser + Node's zlib for the PNG encoder. Run: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// Every part of the mark is a bright colour of its own: when iOS dark mode turns the icon's
// background black, the bars and the line still show.
const GRADIENT = [[0, [0x10, 0xc7, 0x8d]], [0.5, [0x1f, 0x7b, 0xff]], [1, [0x7a, 0x35, 0xf5]]];
const BARS = [
  { x: 13, y: 41, w: 9, h: 11, color: [0x7d, 0xff, 0xce] },
  { x: 27.5, y: 35, w: 9, h: 17, color: [0xff, 0xe0, 0x66] },
  { x: 42, y: 28, w: 9, h: 24, color: [0xff, 0x9d, 0x76] },
];
const WHITE = [0xff, 0xff, 0xff];
const LINE = [[14, 31], [26, 22], [35, 26], [48, 14]];
const DOT = { x: 49, y: 13.5, r: 4.2 };

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const byte of buf) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x += 1) pixel(x, y).forEach((v, i) => (raw[y * (size * 4 + 1) + 1 + x * 4 + i] = v));
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; header[9] = 6; header[10] = 0; header[11] = 0; header[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function segDist(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function inRounded(u, v, x, y, w, h, radius) {
  if (u < x || v < y || u > x + w || v > y + h) return false;
  const cx = Math.min(Math.max(u, x + radius), x + w - radius), cy = Math.min(Math.max(v, y + radius), y + h - radius);
  return Math.hypot(u - cx, v - cy) <= radius;
}

function gradientAt(t) {
  const [from, to] = t < GRADIENT[1][0] ? [GRADIENT[0], GRADIENT[1]] : [GRADIENT[1], GRADIENT[2]];
  const k = (t - from[0]) / (to[0] - from[0]);
  return from[1].map((c, i) => c + (to[1][i] - c) * k);
}

/** `inset`: fraction of the canvas the 64-unit artwork occupies (maskable icons need a safe zone). */
function render(size, { inset = 1, rounded = true } = {}) {
  const SS = 4;
  return png(size, (x, y) => {
    const sum = [0, 0, 0];
    let inside = 0;
    for (let sy = 0; sy < SS; sy += 1) for (let sx = 0; sx < SS; sx += 1) {
      const u0 = ((x + (sx + 0.5) / SS) / size) * 64, v0 = ((y + (sy + 0.5) / SS) / size) * 64;
      if (rounded && !inRounded(u0, v0, 0, 0, 64, 64, 15)) continue;
      inside += 1;
      const u = (u0 - 32) / inset + 32, v = (v0 - 32) / inset + 32;
      let color = gradientAt((u0 + v0) / 128);
      const bar = BARS.find((b) => inRounded(u, v, b.x, b.y, b.w, b.h, 3));
      if (bar) color = bar.color;
      let d = Infinity;
      for (let i = 0; i < LINE.length - 1; i += 1) d = Math.min(d, segDist(u, v, LINE[i], LINE[i + 1]));
      if (d <= 2.3 || Math.hypot(u - DOT.x, v - DOT.y) <= DOT.r) color = WHITE;
      color.forEach((c, i) => (sum[i] += c));
    }
    return [...sum.map((c) => (inside ? Math.round(c / inside) : 0)), Math.round((inside / (SS * SS)) * 255)];
  });
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', render(192));
writeFileSync('public/icons/icon-512.png', render(512));
writeFileSync('public/icons/icon-maskable-512.png', render(512, { inset: 0.72, rounded: false }));
writeFileSync('public/icons/apple-touch-icon.png', render(180, { rounded: false }));
console.log('Icons written to public/icons/');
