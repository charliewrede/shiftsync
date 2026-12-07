#!/usr/bin/env node
/**
 * Renders the ShiftSync icon (same design as public/favicon.svg) to PNG files
 * with no dependencies: shapes are rasterized with 4x4 supersampling and
 * encoded with Node's built-in zlib.
 *
 *   npm run icons
 */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// Shapes in a 512×512 design space, painted in order.
const rrect = (x, y, w, h, r, color, corners = [r, r, r, r]) => ({ x, y, w, h, corners, color: hex(color) });
function design({ fullBleed }) {
  return [
    fullBleed ? rrect(0, 0, 512, 512, 0, '#1a73e8') : rrect(0, 0, 512, 512, 112, '#1a73e8'),
    rrect(104, 120, 304, 288, 36, '#ffffff'),
    rrect(104, 120, 304, 64, 36, '#d2e3fc', [36, 36, 0, 0]),
    rrect(144, 212, 160, 40, 12, '#039be5'),
    rrect(184, 270, 184, 40, 12, '#e67c73'),
    rrect(144, 328, 200, 40, 12, '#33b679'),
  ];
}

/** Is (px,py) inside a rounded rect? corners = [tl, tr, br, bl]. */
function inside(s, px, py) {
  if (px < s.x || py < s.y || px >= s.x + s.w || py >= s.y + s.h) return false;
  const [tl, tr, br, bl] = s.corners;
  const check = (cx, cy, r) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
  if (tl && px < s.x + tl && py < s.y + tl) return check(s.x + tl, s.y + tl, tl);
  if (tr && px > s.x + s.w - tr && py < s.y + tr) return check(s.x + s.w - tr, s.y + tr, tr);
  if (br && px > s.x + s.w - br && py > s.y + s.h - br) return check(s.x + s.w - br, s.y + s.h - br, br);
  if (bl && px < s.x + bl && py > s.y + s.h - bl) return check(s.x + bl, s.y + s.h - bl, bl);
  return true;
}

function render(size, opts) {
  const shapes = design(opts);
  const SS = 4;
  const scale = 512 / size;
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const dx = (x + (sx + 0.5) / SS) * scale;
          const dy = (y + (sy + 0.5) / SS) * scale;
          let color = null;
          for (const s of shapes) if (inside(s, dx, dy)) color = s.color;
          if (color) { r += color[0]; g += color[1]; b += color[2]; a += 1; }
        }
      }
      const i = (y * size + x) * 4;
      // Un-premultiply so partially covered edge pixels keep their true color.
      px[i] = a ? Math.round(r / a) : 0;
      px[i + 1] = a ? Math.round(g / a) : 0;
      px[i + 2] = a ? Math.round(b / a) : 0;
      px[i + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  return encodePng(size, size, px);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const files = [
  ['pwa-192.png', 192, { fullBleed: false }],
  ['pwa-512.png', 512, { fullBleed: false }],
  ['maskable-512.png', 512, { fullBleed: true }],
  // iOS applies its own rounded mask, so the touch icon is full-bleed.
  ['apple-touch-icon.png', 180, { fullBleed: true }],
];
for (const [name, size, opts] of files) {
  writeFileSync(join(out, name), render(size, opts));
  console.log(`wrote public/${name}`);
}
