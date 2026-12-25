import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { fft, hann } from "../../../../common/src/fft.ts";
import { toMono } from "../../../../common/src/core.ts";
import { readAudio } from "../../../../common/src/wav.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    rate: { type: "string" },
    from: { type: "string", default: "0" },
    to: { type: "string" },
    low: { type: "string", default: "30" },
    high: { type: "string", default: "18000" },
    size: { type: "string", default: "4096" },
    width: { type: "string", default: "1500" },
    height: { type: "string", default: "420" },
    range: { type: "string", default: "70" },
    linear: { type: "boolean", default: false },
    whiten: { type: "boolean", default: false },
    lines: { type: "string", default: "" },
    marks: { type: "string", default: "" },
  },
});

const [input = "", output = "out.png"] = positionals;
const raw = input.endsWith(".f32") && values.rate !== undefined;
const rate = Number(values.rate ?? 48000);
const load = (): Float32Array => {
  if (!raw) return toMono(readAudio(input));
  const file = readFileSync(input);
  return new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
};
const audio = load();
const from = Math.round(Number(values.from) * rate);
const to = Math.min(audio.length, values.to === undefined ? audio.length : Math.round(Number(values.to) * rate));
const size = Number(values.size);
const width = Number(values.width);
const height = Number(values.height);
const low = Number(values.low);
const high = Math.min(Number(values.high), rate / 2);
const window = hann(size);
const frequencyAt = (row: number): number => {
  const amount = 1 - row / (height - 1);
  return values.linear ? low + (high - low) * amount : low * (high / low) ** amount;
};
const grid = new Float64Array(width * height);
const real = new Float64Array(size);
const imaginary = new Float64Array(size);
for (let column = 0; column < width; column += 1) {
  const center = from + ((column + 0.5) / width) * (to - from);
  const start = Math.round(center - size / 2);
  for (let index = 0; index < size; index += 1) {
    real[index] = (audio[start + index] ?? 0) * window[index]!;
    imaginary[index] = 0;
  }
  fft(real, imaginary);
  for (let row = 0; row < height; row += 1) {
    const upper = (frequencyAt(row - 0.5) * size) / rate;
    const lower = (frequencyAt(row + 0.5) * size) / rate;
    const first = Math.max(0, Math.floor(lower));
    const last = Math.min(size / 2, Math.max(first + 1, Math.ceil(upper)));
    let best = 0;
    for (let bin = first; bin <= last; bin += 1) best = Math.max(best, real[bin]! ** 2 + imaginary[bin]! ** 2);
    grid[row * width + column] = 10 * Math.log10(best + 1e-20);
  }
}
if (values.whiten) {
  for (let row = 0; row < height; row += 1) {
    const line = [...grid.subarray(row * width, (row + 1) * width)].sort((a, b) => a - b);
    const middle = line[Math.floor(width / 2)] ?? 0;
    for (let column = 0; column < width; column += 1) grid[row * width + column]! -= middle;
  }
}
const sorted = Float64Array.from(grid).sort();
const top = sorted[Math.floor(sorted.length * 0.9995)] ?? 0;
const range = Number(values.range);
const stops = [
  [0, 0, 4],
  [40, 11, 84],
  [101, 21, 110],
  [159, 42, 99],
  [212, 72, 66],
  [245, 125, 21],
  [250, 193, 39],
  [252, 255, 164],
];
const image = Buffer.alloc(width * height * 3);
for (let index = 0; index < grid.length; index += 1) {
  const amount = Math.max(0, Math.min(1, (grid[index]! - (top - range)) / range)) * (stops.length - 1);
  const whole = Math.min(stops.length - 2, Math.floor(amount));
  for (let channel = 0; channel < 3; channel += 1) {
    const first = stops[whole]![channel]!;
    const second = stops[whole + 1]![channel]!;
    image[index * 3 + channel] = Math.round(first + (second - first) * (amount - whole));
  }
}
const paint = (row: number, column: number, color: readonly number[]): void => {
  if (row < 0 || row >= height || column < 0 || column >= width) return;
  for (let channel = 0; channel < 3; channel += 1) image[(row * width + column) * 3 + channel] = color[channel]!;
};
for (const text of values.lines.split(",").filter((item) => item !== "")) {
  let row = 0;
  while (row < height && frequencyAt(row) > Number(text)) row += 1;
  for (let column = 0; column < width; column += 6) {
    paint(row, column, [120, 220, 255]);
    paint(row, column + 1, [120, 220, 255]);
  }
}
for (const text of values.marks.split(",").filter((item) => item !== "")) {
  const column = Math.round(((Number(text) * rate - from) / (to - from)) * width);
  for (let row = 0; row < height; row += 5) {
    paint(row, column, [255, 255, 255]);
    paint(row + 1, column, [255, 255, 255]);
  }
}
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-i", "-", output], {
  input: image,
});
