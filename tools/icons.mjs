// Minimalist Portuguese final pay & severance ledger icon for pt-rescisao-calc.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inRoundedRect(x, y, left, top, right, bottom, r) {
  if (x < left || x > right || y < top || y > bottom) return false;
  const cx = x < left + r ? left + r : x > right - r ? right - r : x;
  const cy = y < top + r ? top + r : y > bottom - r ? bottom - r : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const docLeft = n * 0.25;
  const docRight = n * 0.75;
  const docTop = n * 0.16;
  const docBottom = n * 0.84;
  const docR = n * 0.05;
  const fold = n * 0.13;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let color = 0x1f4e5f; // Deep Atlantic slate-pine

      const inDoc = inRoundedRect(px, py, docLeft, docTop, docRight, docBottom, docR);
      const inFoldCut = (px > docRight - fold) && (py < docTop + fold) &&
        ((px - (docRight - fold)) + (docTop + fold - py) > fold);

      if (inDoc && !inFoldCut) {
        color = 0xf5f3ec; // Warm paper
        if (px >= docRight - fold && py <= docTop + fold) {
          color = 0xd6d2c4;
        }
        // Top accent bar
        if (px >= docLeft + n * 0.07 && px <= docRight - fold - n * 0.03 &&
            py >= docTop + n * 0.09 && py <= docTop + n * 0.15) {
          color = 0x1f4e5f;
        }
        // Ledger lines
        if (px >= docLeft + n * 0.07 && px <= docRight - n * 0.07) {
          if (py >= docTop + n * 0.25 && py <= docTop + n * 0.29) color = 0x5c737c;
          if (py >= docTop + n * 0.35 && py <= docTop + n * 0.39) color = 0x5c737c;
          if (py >= docTop + n * 0.45 && py <= docTop + n * 0.49) color = 0x5c737c;
        }
        // Bottom total highlight bar
        if (px >= docLeft + n * 0.07 && px <= docRight - n * 0.07 &&
            py >= docBottom - n * 0.14 && py <= docBottom - n * 0.08) {
          color = 0x2c5e4f;
        }
      }

      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
