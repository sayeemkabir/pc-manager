// Draws the app icons (a white pointer on a rounded square) as PNGs, no dependencies.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Pointer outline on a 12x20 grid.
const ARROW = [[0, 0], [0, 17], [4, 13], [7, 20], [9.5, 19], [6.5, 12.5], [12, 12.5]];
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inRoundRect(x, y, s, r) {
  const cx = Math.min(Math.max(x, r), s - r), cy = Math.min(Math.max(y, r), s - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function draw(size, bg) {
  const out = Buffer.alloc(size * size * 4);
  const scale = size / 26, ox = size * 0.27, oy = size * 0.14, SS = 4;
  const arrow = ARROW.map(([x, y]) => [ox + x * scale, oy + y * scale]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let bgHits = 0, fgHits = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
      if (inRoundRect(px, py, size, size * 0.22)) bgHits++;
      if (inPoly(px, py, arrow)) fgHits++;
    }
    const a = bgHits / (SS * SS), f = fgHits / (SS * SS), i = (y * size + x) * 4;
    out[i] = Math.round(bg[0] * (1 - f) + 255 * f);
    out[i + 1] = Math.round(bg[1] * (1 - f) + 255 * f);
    out[i + 2] = Math.round(bg[2] * (1 - f) + 255 * f);
    out[i + 3] = Math.round(255 * Math.max(a, f));
  }
  return png(size, out);
}

const root = path.join(__dirname, '..');
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
fs.mkdirSync(path.join(root, 'build'), { recursive: true });
const BLUE = [37, 99, 235], GRAY = [120, 120, 130];
fs.writeFileSync(path.join(root, 'build', 'icon.png'), draw(256, BLUE));
fs.writeFileSync(path.join(root, 'assets', 'tray.png'), draw(64, BLUE));
fs.writeFileSync(path.join(root, 'assets', 'tray-paused.png'), draw(64, GRAY));
console.log('icons written');
