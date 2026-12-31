// 產生 PWA 圖示（PNG + SVG）：node tools/make-icons.mjs
import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

const BG = [5, 7, 11], LINE = [53, 80, 107], FAINT = [79, 96, 116], ACC = [63, 224, 255];
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
/* safe：maskable 圖示要留安全邊界 */
function png(size, safe) {
  const px = Buffer.alloc(size * size * 3);
  const set = (x, y, c) => { const i = (y * size + x) * 3; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, BG);
  const m = size * safe, inner = size - 2 * m, gap = inner * 0.05, cell = (inner - 2 * gap) / 3;
  const frame = Math.max(1, Math.round(size / 64));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const ix = x - m, iy = y - m;
    if (ix < -gap * 1.6 || iy < -gap * 1.6 || ix > inner + gap * 1.6 || iy > inner + gap * 1.6) continue;
    const onFrame = (ix < -gap * 1.6 + frame || iy < -gap * 1.6 + frame || ix > inner + gap * 1.6 - frame || iy > inner + gap * 1.6 - frame);
    if (onFrame) { set(x, y, LINE); continue; }
    const cx = Math.floor(ix / (cell + gap)), cy = Math.floor(iy / (cell + gap));
    if (cx < 0 || cy < 0 || cx > 2 || cy > 2) continue;
    if (ix - cx * (cell + gap) > cell || iy - cy * (cell + gap) > cell) continue;
    set(x, y, cx === cy ? ACC : FAINT);
  }
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 3 + 1)] = 0; px.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
writeFileSync('icons/icon-192.png', png(192, 0.2));
writeFileSync('icons/icon-512.png', png(512, 0.2));
writeFileSync('icons/icon-180.png', png(180, 0.16));
writeFileSync('icons/maskable-512.png', png(512, 0.28));
const cells = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push(`<rect x="${14 + c * 12.4}" y="${14 + r * 12.4}" width="11" height="11" rx="1" fill="${r === c ? '#3fe0ff' : '#4f6074'}"/>`);
writeFileSync('icons/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#05070b"/><rect x="11.5" y="11.5" width="41" height="41" fill="none" stroke="#35506b"/>${cells.join('')}</svg>\n`);
console.log('圖示已產生');
