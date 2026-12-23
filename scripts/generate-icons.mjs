// Renders FinTrack's PWA PNG icons (same artwork as public/favicon.svg) with no dependencies:
// a tiny anti-aliased rasteriser + Node's zlib for the PNG encoder. Run: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// Two colours only: a green stack of cash on black.
const BLACK = [0, 0, 0];
const GREEN = [0x34, 0xd3, 0x99];
const NOTES = [
  { x: 10, y: 13, w: 44, h: 26, r: 5.5 },
  { x: 14, y: 42.5, w: 36, h: 3.6, r: 1.8 },
  { x: 19, y: 49.5, w: 26, h: 3.6, r: 1.8 },
];
const HOLES = [
  { x: 32, y: 26, r: 6.6 },
  { x: 17.6, y: 26, r: 2.2 },
  { x: 46.4, y: 26, r: 2.2 },
];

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

function inRounded(u, v, x, y, w, h, radius) {
  if (u < x || v < y || u > x + w || v > y + h) return false;
  const cx = Math.min(Math.max(u, x + radius), x + w - radius), cy = Math.min(Math.max(v, y + radius), y + h - radius);
  return Math.hypot(u - cx, v - cy) <= radius;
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
      const printed = NOTES.some((n) => inRounded(u, v, n.x, n.y, n.w, n.h, n.r)) && !HOLES.some((c) => Math.hypot(u - c.x, v - c.y) <= c.r);
      const color = printed ? GREEN : BLACK;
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
