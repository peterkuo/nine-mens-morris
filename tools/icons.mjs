// Minimalist Nine Men's Morris concentric squares & stones emblem icon.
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

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx = n / 2;
  const cy = n / 2;
  const stroke = Math.max(2, n * 0.028);
  const r1 = n * 0.36; // outer square half-size
  const r2 = n * 0.22; // middle square half-size
  const r3 = n * 0.09; // inner square half-size
  const stoneR = n * 0.068;

  // 3-stone mill along top-outer line + 1 contrasting black stone
  const whiteStones = [
    [cx - r1, cy - r1],
    [cx, cy - r1],
    [cx + r1, cy - r1]
  ];
  const blackStones = [
    [cx - r2, cy + r2],
    [cx + r2, cy + r2]
  ];

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = Math.abs(x + 0.5 - cx);
      const dy = Math.abs(y + 0.5 - cy);
      let color = 0x38574a; // calm deep pine green backdrop

      // Warm maple board square
      if (dx <= n * 0.43 && dy <= n * 0.43) {
        color = 0xf4f1e8;
      }

      // Draw concentric squares + spokes
      const onBox = (r) =>
        (Math.abs(dx - r) <= stroke / 2 && dy <= r + stroke / 2) ||
        (Math.abs(dy - r) <= stroke / 2 && dx <= r + stroke / 2);
      const onSpoke =
        (dx <= stroke / 2 && dy >= r3 && dy <= r1) ||
        (dy <= stroke / 2 && dx >= r3 && dx <= r1);
      if (onBox(r1) || onBox(r2) || onBox(r3) || onSpoke) {
        color = 0x38574a;
      }

      // Stones
      for (const [sx, sy] of whiteStones) {
        const d = Math.hypot(x + 0.5 - sx, y + 0.5 - sy);
        if (d <= stoneR) color = 0xfffdf7;
        else if (d <= stoneR + stroke * 0.7) color = 0x38574a;
      }
      for (const [sx, sy] of blackStones) {
        const d = Math.hypot(x + 0.5 - sx, y + 0.5 - sy);
        if (d <= stoneR) color = 0x2c2a26;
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
