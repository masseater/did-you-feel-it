import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { fft, hann, SR, toMono, type Stereo } from "../../../../common/src/index.ts";

type Color = readonly [number, number, number];

const HEAT: readonly Color[] = [
  [8, 6, 20],
  [50, 12, 90],
  [140, 30, 110],
  [220, 70, 60],
  [252, 165, 30],
  [255, 250, 190],
];

const heat = (amount: number): Color => {
  const place = Math.max(0, Math.min(0.9999, amount)) * (HEAT.length - 1);
  const lower = Math.floor(place);
  const part = place - lower;
  const from = HEAT[lower]!;
  const to = HEAT[lower + 1]!;
  return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part, from[2] + (to[2] - from[2]) * part];
};

export type Canvas = { width: number; height: number; pixels: Uint8Array };

export const canvas = (width: number, height: number): Canvas => ({
  width,
  height,
  pixels: new Uint8Array(width * height * 3).fill(14),
});

const dot = (target: Canvas, x: number, y: number, color: Color, alpha = 1): void => {
  const column = Math.floor(x);
  const row = Math.floor(y);
  if (column < 0 || row < 0 || column >= target.width || row >= target.height) return;
  const at = (row * target.width + column) * 3;
  for (let part = 0; part < 3; part += 1) {
    target.pixels[at + part] = target.pixels[at + part]! * (1 - alpha) + color[part]! * alpha;
  }
};

const vertical = (target: Canvas, x: number, from: number, to: number, color: Color, alpha = 1): void => {
  for (let y = from; y <= to; y += 1) dot(target, x, y, color, alpha);
};

export const save = (target: Canvas, path: string): void => {
  const stride = target.width * 3;
  const raw = Buffer.alloc((stride + 1) * target.height);
  for (let row = 0; row < target.height; row += 1) {
    raw.set(target.pixels.subarray(row * stride, (row + 1) * stride), row * (stride + 1) + 1);
  }
  const chunk = (name: string, data: Buffer): Buffer => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(name, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(target.width, 0);
  header.writeUInt32BE(target.height, 4);
  header[8] = 8;
  header[9] = 2;
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(raw, { level: 6 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
};

export type SpectrogramOptions = {
  top: number;
  height: number;
  from?: number;
  to?: number;
  size?: number;
  lowHz?: number;
  highHz?: number;
  floorDb?: number;
  ceilDb?: number;
  stepSec?: number;
  firstStepSec?: number;
};

const WAVE = 44;
const GUIDES = [46.25, 92.5, 150, 625, 1840, 5000, 10000];

export const spectrogram = (target: Canvas, audio: Stereo | Float32Array, options: SpectrogramOptions): void => {
  const mono = toMono(audio);
  const from = Math.round((options.from ?? 0) * SR);
  const to = Math.round((options.to ?? mono.length / SR) * SR);
  const size = options.size ?? 4096;
  const lowHz = options.lowHz ?? 30;
  const highHz = options.highHz ?? 16000;
  const floorDb = options.floorDb ?? -78;
  const ceilDb = options.ceilDb ?? -14;
  const window = hann(size);
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  const rows = options.height - WAVE;
  const place = (sec: number): number => ((sec * SR - from) / (to - from)) * target.width;
  for (let column = 0; column < target.width; column += 1) {
    const start = Math.round(from + ((column + 0.5) / target.width) * (to - from) - size / 2);
    for (let index = 0; index < size; index += 1) {
      real[index] = (mono[start + index] ?? 0) * window[index]!;
      imaginary[index] = 0;
    }
    fft(real, imaginary);
    for (let row = 0; row < rows; row += 1) {
      const upper = lowHz * (highHz / lowHz) ** (1 - row / rows);
      const lower = lowHz * (highHz / lowHz) ** (1 - (row + 1) / rows);
      const first = Math.max(1, Math.floor((lower * size) / SR));
      const last = Math.max(first, Math.floor((upper * size) / SR));
      let power = 0;
      for (let bin = first; bin <= last; bin += 1) power = Math.max(power, real[bin]! ** 2 + imaginary[bin]! ** 2);
      const level = 10 * Math.log10(power / (size * size * 0.0625) + 1e-15) + 3 * Math.log2(Math.max(upper, 60) / 1000);
      dot(target, column, options.top + row, heat((level - floorDb) / (ceilDb - floorDb)));
    }
    let peak = 0;
    const begin = Math.floor(from + (column / target.width) * (to - from));
    const end = Math.floor(from + ((column + 1) / target.width) * (to - from));
    for (let index = begin; index < end; index += 1) peak = Math.max(peak, Math.abs(mono[index] ?? 0));
    const half = Math.min(WAVE / 2 - 1, peak * (WAVE / 2 - 1));
    const middle = options.top + rows + WAVE / 2;
    vertical(target, column, middle - half, middle + half, peak >= 0.999 ? [255, 80, 80] : [120, 190, 220]);
  }
  for (const guide of GUIDES) {
    const y = options.top + rows * (1 - Math.log(guide / lowHz) / Math.log(highHz / lowHz));
    for (let x = 0; x < target.width; x += 1) dot(target, x, y, [120, 180, 255], 0.22);
  }
  if (options.stepSec !== undefined) {
    const stepSec = options.stepSec;
    const origin = options.firstStepSec ?? 0;
    for (let step = Math.ceil((from / SR - origin) / stepSec); origin + step * stepSec < to / SR; step += 1) {
      const strong = ((step % 16) + 16) % 16 === 0;
      if (!strong && step % 4 !== 0) continue;
      vertical(
        target,
        place(origin + step * stepSec),
        options.top,
        options.top + options.height - 1,
        strong ? [120, 255, 200] : [255, 255, 255],
        strong ? 0.45 : 0.14,
      );
    }
  }
};
