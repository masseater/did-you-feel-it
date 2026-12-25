import { spawnSync } from "node:child_process";

export const decode = (file: string, rate: number) => {
  const run = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"], { maxBuffer: 2 ** 30 });
  if (run.status !== 0) throw new Error("ffmpeg " + (run.stderr?.toString() || run.error?.message));
  return new Float32Array(run.stdout.buffer, run.stdout.byteOffset, run.stdout.byteLength / 4);
};

const pass = (data: Float64Array, [b0, b1, b2, a1, a2]: [number, number, number, number, number], back: boolean) => {
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let index = 0; index < data.length; index++) {
    const at = back ? data.length - 1 - index : index;
    const x = data[at]!;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    data[at] = y;
  }
};

export const filtered = (data: Float32Array, rate: number, cut: number, kind: "low" | "high") => {
  const w = (2 * Math.PI * cut) / rate;
  const c = Math.cos(w);
  const result = Float64Array.from(data);
  for (const q of [0.5412, 1.3066]) {
    const alpha = Math.sin(w) / (2 * q);
    const edge = kind === "low" ? 1 - c : 1 + c;
    const middle = kind === "low" ? edge : -edge;
    const a0 = 1 + alpha;
    const taps: [number, number, number, number, number] = [edge / 2 / a0, middle / a0, edge / 2 / a0, (-2 * c) / a0, (1 - alpha) / a0];
    pass(result, taps, false);
    pass(result, taps, true);
  }
  return result;
};

export const LOW = 92;
export const HIGH = 4800;
export const WAVE = 800;

export const lowWave = (sound: Float32Array) => {
  const low = filtered(sound, HIGH, LOW, "low");
  const hop = HIGH / WAVE;
  const wave = Float64Array.from({ length: Math.floor(low.length / hop) }, (_, index) => low[index * hop]!);
  const sizes = Float64Array.from(wave, Math.abs).sort();
  return { wave, peak: sizes[Math.floor(sizes.length * 0.9985)]! || 1 };
};

export const ENV = 100;

export const envelope = (sound: Float32Array) => {
  const hop = HIGH / ENV;
  const high = filtered(sound, HIGH, 45, "high");
  const sizes = Float64Array.from({ length: Math.floor(sound.length / hop) }, (_, cell) => {
    let sum = 0;
    for (let index = cell * hop; index < (cell + 1) * hop; index++) sum += high[index]! ** 2;
    return Math.sqrt(sum / hop);
  });
  const most = Float64Array.from(sizes).sort()[Math.floor(sizes.length * 0.998)]! || 1;
  return Uint8Array.from(sizes, (value) => Math.round(Math.min(1, Math.sqrt(value / most)) * 255));
};

export const loudness = (sound: Float32Array, cells: number) => {
  const size = sound.length / cells;
  const loud = Float64Array.from({ length: cells }, (_, cell) => {
    let sum = 0;
    const from = Math.floor(cell * size);
    const to = Math.min(sound.length, Math.max(from + 1, Math.floor((cell + 1) * size)));
    for (let index = from; index < to; index++) sum += sound[index]! ** 2;
    return Math.sqrt(sum / (to - from));
  });
  const most = loud.reduce((top, value) => Math.max(top, value), 1e-9);
  return Uint8Array.from(loud, (value) => Math.round((value / most) * 255));
};
