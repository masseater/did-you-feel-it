import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fft } from "../../../../common/src/fft.ts";
import { readMseed } from "./mseed.ts";

const [path, startIso, minutes, topHz, out] = process.argv.slice(2);
const traces = readMseed(path!);
const rate = traces[0]!.rate;
const start = Date.parse(startIso!) / 1000;
const total = Math.round(Number(minutes) * 60 * rate);
const x = new Float64Array(total);
for (const t of traces) {
  const offset = Math.round((t.startSec - start) * rate);
  for (let i = 0; i < t.data.length; i += 1) if (offset + i >= 0 && offset + i < total) x[offset + i] = t.data[i]!;
}
const size = 2048;
const width = 1500;
const bins = Math.floor((Number(topHz) / rate) * size);
const rows = 700;
const image = new Float64Array(width * rows);
for (let column = 0; column < width; column += 1) {
  const center = Math.round((column / width) * total);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let mean = 0;
  for (let i = 0; i < size; i += 1) mean += x[center - size / 2 + i] ?? 0;
  mean /= size;
  for (let i = 0; i < size; i += 1) re[i] = ((x[center - size / 2 + i] ?? 0) - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  fft(re, im);
  for (let row = 0; row < rows; row += 1) {
    const bin = ((rows - 1 - row) / rows) * bins;
    const b = Math.floor(bin);
    const w = bin - b;
    const p = (k: number): number => 10 * Math.log10(re[k]! ** 2 + im[k]! ** 2 + 1e-3);
    image[row * width + column] = p(b) * (1 - w) + p(b + 1) * w;
  }
}
for (let row = 0; row < rows; row += 1) {
  const line = Array.from(image.subarray(row * width, (row + 1) * width)).sort((a, b) => a - b);
  const floor = line[Math.floor(width * 0.3)]!;
  for (let column = 0; column < width; column += 1) image[row * width + column]! -= floor;
}
const bytes = Buffer.alloc(width * rows);
for (let i = 0; i < image.length; i += 1) bytes[i] = Math.max(0, Math.min(255, (image[i]! / 28) * 255));
for (let m = 0; m < Number(minutes); m += 1) {
  const c = Math.round((m / Number(minutes)) * width);
  const tall = m % 5 === 0 ? 16 : 6;
  for (let r = 0; r < tall; r += 1) bytes[r * width + c] = 255;
}
for (let f = 0; f < Number(topHz); f += 5) {
  const r = rows - 1 - Math.round((f / Number(topHz)) * rows);
  if (r < 0) continue;
  const long = f % 10 === 0 ? 24 : 10;
  for (let c = 0; c < long; c += 1) bytes[r * width + c] = 255;
}
writeFileSync("/tmp/spec.gray", bytes);
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", width + "x" + rows, "-i", "/tmp/spec.gray", out!]);
