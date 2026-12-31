import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const size = 256;
const pixels = Buffer.alloc(size * size * 4);

function hex(value) {
  return [1, 3, 5].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
}

const paper = hex("#f6f3ec");
const bamboo = hex("#2d5a3d");
const leaf = hex("#d4e8da");
const amber = hex("#d7ad68");

function blend(base, top, alpha) {
  return base.map((channel, index) => Math.round(channel * (1 - alpha) + top[index] * alpha));
}

function roundedRect(x, y, inset, radius) {
  const left = inset;
  const right = size - inset - 1;
  const top = inset;
  const bottom = size - inset - 1;
  const qx = Math.max(left + radius - x, 0, x - (right - radius));
  const qy = Math.max(top + radius - y, 0, y - (bottom - radius));
  return qx * qx + qy * qy <= radius * radius;
}

function ellipse(x, y, cx, cy, rx, ry, rotation) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const dx = x - cx;
  const dy = y - cy;
  const px = dx * cos + dy * sin;
  const py = -dx * sin + dy * cos;
  return (px * px) / (rx * rx) + (py * py) / (ry * ry);
}

function segmentDistance(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared
    ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lengthSquared))
    : 0;
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

for (let y = 0; y < size; y += 1) {
  for (let x = 0; x < size; x += 1) {
    let color = [0, 0, 0];
    let alpha = 0;
    if (roundedRect(x, y, 5, 58)) {
      color = paper;
      alpha = 255;
      if (!roundedRect(x, y, 12, 51)) color = bamboo;
    }

    const sunDistance = Math.hypot(x - 128, y - 105);
    if (sunDistance <= 35 && alpha) color = sunDistance > 29 ? amber : blend(amber, paper, 0.18);

    for (let index = 0; index < 7; index += 1) {
      const angle = Math.PI + (Math.PI * index) / 6;
      const x1 = 128 + Math.cos(angle) * 47;
      const y1 = 119 + Math.sin(angle) * 47;
      const x2 = 128 + Math.cos(angle) * 59;
      const y2 = 119 + Math.sin(angle) * 59;
      if (segmentDistance(x, y, x1, y1, x2, y2) < 4 && alpha) color = amber;
    }

    if (segmentDistance(x, y, 59, 139, 197, 139) < 5 && alpha) color = bamboo;
    if (segmentDistance(x, y, 72, 166, 184, 166) < 4 && alpha) color = bamboo;
    if (segmentDistance(x, y, 72, 187, 161, 187) < 4 && alpha) color = leaf;
    if (segmentDistance(x, y, 72, 207, 177, 207) < 4 && alpha) color = bamboo;

    const offset = (y * size + x) * 4;
    const output = alpha ? blend(color, color, 1) : color;
    pixels[offset] = output[0];
    pixels[offset + 1] = output[1];
    pixels[offset + 2] = output[2];
    pixels[offset + 3] = alpha;
  }
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8;
ihdr[9] = 6;
const raw = Buffer.alloc((size * 4 + 1) * size);
for (let y = 0; y < size; y += 1) {
  const rowStart = y * (size * 4 + 1);
  raw[rowStart] = 0;
  pixels.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
}

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const output = resolve(scriptDirectory, "..", "assets", "icon.png");
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, png);
console.log(`Generated ${output}`);
