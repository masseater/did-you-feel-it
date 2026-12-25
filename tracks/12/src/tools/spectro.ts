import { closeSync, openSync, readSync, statSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fft, hann, readAudio } from "../../../../common/src/index.ts";
import { GRID, PLAN } from "../plan.ts";

const SR = 48000;
const [file = "", fromBar = "0", toBar = "8", out = "/tmp/out.png", lowHz = "30", highHz = "18000", side = "mono"] = process.argv.slice(2);
const start = Math.max(0, GRID.sample(Number(fromBar) * 16));
const stop = GRID.sample(Number(toBar) * 16);
const width = 1800;
const height = 760;
const envelopeRows = 120;

const readCut = (path: string, from: number, to: number): { left: Float32Array; right: Float32Array } => {
  if (path.endsWith(".mp3")) {
    const whole = readAudio(path);
    return { left: whole.left.slice(from, to), right: whole.right.slice(from, to) };
  }
  const raw = path.endsWith(".f32");
  const handle = openSync(path, "r");
  const total = statSync(path).size;
  const count = to - from;
  const left = new Float32Array(count);
  const right = new Float32Array(count);
  if (raw) {
    const half = total / 8;
    const a = Buffer.alloc(count * 4);
    const b = Buffer.alloc(count * 4);
    readSync(handle, a, 0, a.length, from * 4);
    readSync(handle, b, 0, b.length, (half + from) * 4);
    left.set(new Float32Array(a.buffer, a.byteOffset, count));
    right.set(new Float32Array(b.buffer, b.byteOffset, count));
  } else {
    const head = Buffer.alloc(4096);
    readSync(handle, head, 0, 4096, 0);
    let offset = 12;
    while (head.toString("latin1", offset, offset + 4) !== "data") offset += 8 + head.readUInt32LE(offset + 4);
    const body = Buffer.alloc(count * 6);
    readSync(handle, body, 0, body.length, offset + 8 + from * 6);
    for (let index = 0; index < count; index += 1) {
      left[index] = body.readIntLE(index * 6, 3) / 8388608;
      right[index] = body.readIntLE(index * 6 + 3, 3) / 8388608;
    }
  }
  closeSync(handle);
  return { left, right };
};

const margin = 16384;
const head = Math.min(margin, start);
const cut = readCut(file, start - head, stop + 1);
const mono = new Float32Array(cut.left.length + margin * 2);
for (let index = 0; index < cut.left.length; index += 1) {
  const value = side === "side" ? (cut.left[index]! - cut.right[index]!) / 2 : (cut.left[index]! + cut.right[index]!) / 2;
  mono[index + margin - head] = value;
}

const SIZES = [16384, 8192, 4096, 2048, 1024];
const LIMITS = [120, 300, 900, 3000, 1e9];
const lo = Math.log2(Number(lowHz));
const hi = Math.log2(Number(highHz));
const image = new Float32Array(width * height).fill(-120);

SIZES.forEach((size, level) => {
  const bottom = level === 0 ? 0 : LIMITS[level - 1]!;
  const rows = Array.from({ length: height }, (_, row) => ({ row, hz: 2 ** (hi - ((row + 0.5) / height) * (hi - lo)) })).filter(({ hz }) => hz >= bottom && hz < LIMITS[level]!);
  if (rows.length === 0) return;
  const window = hann(size);
  const total = window.reduce((sumOf, value) => sumOf + value, 0);
  for (let column = 0; column < width; column += 1) {
    const centre = margin + Math.round(((column + 0.5) / width) * (stop - start));
    const real = new Float64Array(size);
    const imaginary = new Float64Array(size);
    for (let index = 0; index < size; index += 1) real[index] = (mono[centre - size / 2 + index] ?? 0) * window[index]!;
    fft(real, imaginary);
    for (const { row, hz } of rows) {
      const span = (2 ** ((hi - lo) / height) - 1) * hz;
      const from = Math.floor(((hz - span / 2) * size) / SR);
      const to = Math.max(from + 1, Math.ceil(((hz + span / 2) * size) / SR));
      let top = 0;
      for (let bin = from; bin <= to; bin += 1) top = Math.max(top, real[bin]! ** 2 + imaginary[bin]! ** 2);
      image[row * width + column] = 10 * Math.log10((4 * top) / (total * total) + 1e-13);
    }
  }
});

const STOPS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-84, 0, 0, 6],
  [-66, 30, 14, 70],
  [-52, 105, 25, 110],
  [-40, 185, 55, 85],
  [-28, 240, 110, 40],
  [-18, 252, 190, 60],
  [-6, 255, 255, 235],
];

const colour = (value: number): readonly [number, number, number] => {
  let index = 0;
  while (index + 2 < STOPS.length && STOPS[index + 1]![0] < value) index += 1;
  const from = STOPS[index]!;
  const to = STOPS[index + 1]!;
  const amount = Math.max(0, Math.min(1, (value - from[0]) / (to[0] - from[0])));
  return [from[1] + (to[1] - from[1]) * amount, from[2] + (to[2] - from[2]) * amount, from[3] + (to[3] - from[3]) * amount];
};

const fullHeight = height + envelopeRows + 24;
const fullWidth = width + 60;
const pixels = new Uint8Array(fullWidth * fullHeight * 3).fill(18);
const put = (x: number, y: number, [r, g, b]: readonly [number, number, number]): void => {
  if (x < 0 || y < 0 || x >= fullWidth || y >= fullHeight) return;
  pixels.set([r, g, b], (y * fullWidth + x) * 3);
};

for (let row = 0; row < height; row += 1) for (let column = 0; column < width; column += 1) put(column + 60, row, colour(image[row * width + column]!));

const FONT: Record<string, string> = {
  "0": "757", "1": "262", "2": "717", "3": "737", "4": "571", "5": "747", "6": "477", "7": "711", "8": "777", "9": "771", k: "565", ".": "001",
};
const GLYPHS: Record<string, readonly number[]> = {
  "0": [7, 5, 5, 5, 7], "1": [2, 6, 2, 2, 7], "2": [7, 1, 7, 4, 7], "3": [7, 1, 7, 1, 7], "4": [5, 5, 7, 1, 1], "5": [7, 4, 7, 1, 7], "6": [7, 4, 7, 5, 7], "7": [7, 1, 2, 2, 2], "8": [7, 5, 7, 5, 7], "9": [7, 5, 7, 1, 7], k: [5, 5, 6, 5, 5], "-": [0, 0, 7, 0, 0], ".": [0, 0, 0, 0, 2],
};
void FONT;
const write = (text: string, x: number, y: number, shade: readonly [number, number, number] = [220, 220, 220]): void => {
  [...text].forEach((letter, index) => {
    const glyph = GLYPHS[letter];
    if (glyph === undefined) return;
    glyph.forEach((bits, line) => {
      for (let bit = 0; bit < 3; bit += 1) if ((bits >> (2 - bit)) & 1) for (let dx = 0; dx < 2; dx += 1) for (let dy = 0; dy < 2; dy += 1) put(x + index * 8 + bit * 2 + dx, y + line * 2 + dy, shade);
    });
  });
};

for (const hz of [41, 55, 82, 110, 165, 220, 330, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000, 15000]) {
  const row = Math.round(((hi - Math.log2(hz)) / (hi - lo)) * height);
  if (row < 0 || row >= height) continue;
  write(String(hz), 4, row - 5);
  for (let column = 54; column < 60; column += 1) put(column, row, [220, 220, 220]);
}

const bars = Number(toBar) - Number(fromBar);
for (let bar = 0; bar <= bars; bar += bars > 64 ? 8 : 1) {
  const x = 60 + Math.round((bar / bars) * width);
  const isSection = PLAN.some((section) => section.bar === Number(fromBar) + bar);
  for (let y = 0; y < height; y += isSection ? 1 : 4) put(x, y, isSection ? [90, 220, 255] : [150, 150, 150]);
  if (bars <= 32 || bar % 8 === 0) write(String(Number(fromBar) + bar), x + 3, height + envelopeRows + 8);
}

const level = Float32Array.from({ length: width }, (_, column) => {
  const from = head + Math.floor((column / width) * (stop - start));
  const to = head + Math.floor(((column + 1) / width) * (stop - start));
  let power = 0;
  for (let index = from; index < to; index += 1) power += (cut.left[index]! ** 2 + cut.right[index]! ** 2) / 2;
  return 10 * Math.log10(power / Math.max(1, to - from) + 1e-12);
});
for (let column = 0; column < width; column += 1) {
  const y = height + envelopeRows - Math.round(Math.max(0, Math.min(1, (level[column]! + 48) / 48)) * envelopeRows);
  for (let row = y; row < height + envelopeRows; row += 1) put(60 + column, row, [80, 150, 210]);
}
for (const value of [-6, -12, -24, -36]) {
  const y = height + envelopeRows - Math.round(((value + 48) / 48) * envelopeRows);
  for (let column = 0; column < width; column += 6) put(60 + column, y, [120, 120, 120]);
  write(String(value), 28, y - 5);
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
const crc = (data: Uint8Array): number => {
  let value = 0xffffffff;
  for (const byte of data) value = crcTable[(value ^ byte) & 255]! ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
};
const chunk = (kind: string, body: Uint8Array): Buffer => {
  const data = Buffer.concat([Buffer.from(kind, "latin1"), body]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc(data));
  return Buffer.concat([size, data, check]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(fullWidth, 0);
header.writeUInt32BE(fullHeight, 4);
header.set([8, 2, 0, 0, 0], 8);
const lines = Buffer.alloc((fullWidth * 3 + 1) * fullHeight);
for (let row = 0; row < fullHeight; row += 1) lines.set(pixels.subarray(row * fullWidth * 3, (row + 1) * fullWidth * 3), row * (fullWidth * 3 + 1) + 1);
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(lines)), chunk("IEND", Buffer.alloc(0))]));
