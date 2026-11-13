// Generates icon-192.png / icon-512.png (dependency-free PNG writer). Run: node scripts/make-icons.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BG = [0x11, 0x14, 0x18], FG = [0x4a, 0xde, 0x80];
// Barbell on a 512 grid, kept inside the central 80% so it survives maskable cropping.
const RECTS = [[96, 240, 320, 32], [150, 170, 34, 172], [328, 170, 34, 172], [112, 204, 24, 104], [376, 204, 24, 104]];

function png(size) {
  const k = size / 512;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const inside = RECTS.some(([rx, ry, rw, rh]) => x >= rx * k && x < (rx + rw) * k && y >= ry * k && y < (ry + rh) * k);
      const c = inside ? FG : BG;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = 255;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const s of [192, 512]) writeFileSync(`icon-${s}.png`, png(s));
