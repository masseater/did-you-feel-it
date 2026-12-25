import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fft } from "../../../../common/src/fft.ts";
import { readAudio, SR, toMono } from "../../../../common/src/index.ts";

const [path, startText, durText, lowText, highText, out, sizeText, rangeText] = process.argv.slice(2);
const start = Number(startText);
const dur = Number(durText);
const low = Number(lowText);
const high = Number(highText);
const size = Number(sizeText ?? 4096);
const range = Number(rangeText ?? 70);
const mono = toMono(readAudio(path!));
const width = 1500;
const rows = 640;
const image = new Float64Array(width * rows);
let top = -300;
for (let column = 0; column < width; column += 1) {
  const center = Math.round((start + (column / width) * dur) * SR);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i += 1) re[i] = (mono[center - size / 2 + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  fft(re, im);
  for (let row = 0; row < rows; row += 1) {
    const f = low * (high / low) ** ((rows - 1 - row) / rows);
    const bin = (f * size) / SR;
    const b = Math.floor(bin);
    const w = bin - b;
    const p = (k: number): number => 10 * Math.log10(re[k]! ** 2 + im[k]! ** 2 + 1e-9);
    const value = p(b) * (1 - w) + p(b + 1) * w + 3 * Math.log2(f / 1000);
    image[row * width + column] = value;
    if (value > top) top = value;
  }
}
const rgb = Buffer.alloc(width * rows * 3);
const stops = [[0, 0, 0], [40, 10, 90], [170, 20, 90], [250, 120, 20], [255, 240, 150], [255, 255, 255]];
for (let i = 0; i < image.length; i += 1) {
  const v = Math.max(0, Math.min(0.9999, (image[i]! - (top - range)) / range)) * (stops.length - 1);
  const k = Math.floor(v);
  for (let c = 0; c < 3; c += 1) rgb[i * 3 + c] = Math.round(stops[k]![c]! + (stops[k + 1]![c]! - stops[k]![c]!) * (v - k));
}
const mark = (row: number, column: number): void => {
  if (row < 0 || row >= rows || column < 0 || column >= width) return;
  rgb.fill(255, (row * width + column) * 3, (row * width + column) * 3 + 3);
};
for (const f of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
  if (f < low || f > high) continue;
  const row = rows - 1 - Math.round((Math.log(f / low) / Math.log(high / low)) * rows);
  for (let c = 0; c < (String(f).startsWith("1") ? 40 : 18); c += 1) mark(row, c);
}
const tick = dur > 60 ? 10 : dur > 12 ? 1 : 0.1;
for (let t = Math.ceil(start / tick) * tick; t < start + dur; t += tick) {
  const column = Math.round(((t - start) / dur) * width);
  const major = Math.abs(t / (tick * 5) - Math.round(t / (tick * 5))) < 1e-6;
  for (let r = 0; r < (major ? 16 : 7); r += 1) mark(r, column);
}
const raw = out + ".rgb";
writeFileSync(raw, rgb);
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", width + "x" + rows, "-i", raw, out!]);
execFileSync("rm", ["-f", raw]);
