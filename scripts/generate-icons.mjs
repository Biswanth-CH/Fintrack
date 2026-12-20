// Renders FinTrack's PWA PNG icons (same artwork as public/favicon.svg) with no dependencies:
// a tiny anti-aliased rasteriser + Node's zlib for the PNG encoder. Run: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BRAND = [0x34, 0xd3, 0x99];
const INK = [0x04, 0x14, 0x0d];
const LINE = [[14, 42], [26, 30], [34, 36], [50, 20]];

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

function roundedCoverage(u, v, radius) {
  const cx = Math.min(Math.max(u, radius), 64 - radius), cy = Math.min(Math.max(v, radius), 64 - radius);
  return Math.hypot(u - cx, v - cy) <= radius ? 1 : 0;
}

/** `inset`: fraction of the canvas the 64-unit artwork occupies (maskable icons need a safe zone). */
function render(size, { inset = 1, rounded = true } = {}) {
  const SS = 4;
  return png(size, (x, y) => {
    let bg = 0, ink = 0;
    for (let sy = 0; sy < SS; sy += 1) for (let sx = 0; sx < SS; sx += 1) {
      const u0 = ((x + (sx + 0.5) / SS) / size) * 64, v0 = ((y + (sy + 0.5) / SS) / size) * 64;
      const u = (u0 - 32) / inset + 32, v = (v0 - 32) / inset + 32;
      const inside = rounded ? roundedCoverage(u0, v0, 16) : 1;
      bg += inside;
      let d = Infinity;
      for (let i = 0; i < LINE.length - 1; i += 1) d = Math.min(d, segDist(u, v, LINE[i], LINE[i + 1]));
      if (inside && (d <= 3 || Math.hypot(u - 50, v - 20) <= 4)) ink += 1;
    }
    const n = SS * SS, a = bg / n, t = bg ? ink / bg : 0;
    return [...BRAND.map((c, i) => Math.round(c * (1 - t) + INK[i] * t)), Math.round(a * 255)];
  });
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', render(192));
writeFileSync('public/icons/icon-512.png', render(512));
writeFileSync('public/icons/icon-maskable-512.png', render(512, { inset: 0.72, rounded: false }));
writeFileSync('public/icons/apple-touch-icon.png', render(180, { rounded: false }));
console.log('Icons written to public/icons/');
