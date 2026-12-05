#!/usr/bin/env node
/**
 * Generates QuietWeb's PNG icons procedurally (no binary assets in the repo, no image deps).
 * Motif: a lens (ring) with a signal bar beneath it, on a black tile; the "off" set is muted grey.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function sample(x, y, muted) {
  // x,y in [-1,1] -> u,v in the 64-unit space of the SVG mark
  const u = (x + 1) * 32;
  const v = (y + 1) * 32;
  // black rounded tile
  const r = 14;
  const qx = Math.max(Math.abs(u - 32) - (32 - r), 0);
  const qy = Math.max(Math.abs(v - 32) - (32 - r), 0);
  if (Math.hypot(qx, qy) > r) return null;
  let col = [0, 0, 0];
  // ring: circle at (29,29), r 15, stroke 8
  if (Math.abs(Math.hypot(u - 29, v - 29) - 15) < 4) col = muted ? [120, 118, 112] : [245, 243, 238];
  // signal bar: x 36..58, y 45..54
  if (u >= 36 && u <= 58 && v >= 45 && v <= 54) col = muted ? [70, 68, 64] : [77, 124, 255];
  return col;
}

function render(size, muted) {
  const SS = 4;
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      let rs = 0, gs = 0, bs = 0, a = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const x = ((px + (sx + 0.5) / SS) / size) * 2 - 1;
          const y = ((py + (sy + 0.5) / SS) / size) * 2 - 1;
          const c = sample(x, y, muted);
          if (c) {
            rs += c[0];
            gs += c[1];
            bs += c[2];
            a++;
          }
        }
      const i = (py * size + px) * 4;
      const n = SS * SS;
      buf[i] = a ? rs / a : 0;
      buf[i + 1] = a ? gs / a : 0;
      buf[i + 2] = a ? bs / a : 0;
      buf[i + 3] = Math.round((a / n) * 255);
    }
  return png(size, buf);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(resolve(out, `icon-${size}.png`), render(size, false));
  writeFileSync(resolve(out, `icon-off-${size}.png`), render(size, true));
}
console.log('Icons written to', out);
