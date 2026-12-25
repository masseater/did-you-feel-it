import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { fft, hann } from "../../../../common/src/fft.ts";

const SIZE = 1024;
const HOP = 441;
const MELS = 128;
const CHUNK = 1500;
const BORDER = 6;
const FPS = 50;
const NEAR_SEC = 0.07;

const models = new URL("../../.sources/beat-this/", import.meta.url).pathname;
mkdirSync(models, { recursive: true });
const fetched = async (name: string): Promise<string> => {
  if (!existsSync(models + name)) {
    const response = await fetch("https://huggingface.co/musetric/beat-this-onnx/resolve/main/" + name);
    if (!response.ok) throw new Error(String(response.status) + " " + name);
    writeFileSync(models + name, new Uint8Array(await response.arrayBuffer()));
  }
  return models + name;
};

const bank = new Float32Array(Uint8Array.from(readFileSync(await fetched("mel-filterbank.bin"))).buffer);
const session = await InferenceSession.create(await fetched("beat_this.onnx"), { logSeverityLevel: 3 });

const mels = (audio: Float32Array): { frames: number; levels: Float32Array } => {
  const frames = 1 + Math.floor(audio.length / HOP);
  const levels = new Float32Array(frames * MELS);
  const window = hann(SIZE);
  for (let frame = 0; frame < frames; frame += 1) {
    const real = new Float64Array(SIZE);
    const imaginary = new Float64Array(SIZE);
    for (let index = 0; index < SIZE; index += 1) {
      const place = Math.abs(frame * HOP - SIZE / 2 + index);
      real[index] = (audio[place < audio.length ? place : 2 * audio.length - 2 - place] ?? 0) * window[index]!;
    }
    fft(real, imaginary);
    for (let mel = 0; mel < MELS; mel += 1) {
      let total = 0;
      for (let bin = 0; bin <= SIZE / 2; bin += 1) total += (Math.hypot(real[bin]!, imaginary[bin]!) / Math.sqrt(SIZE)) * bank[bin * MELS + mel]!;
      levels[frame * MELS + mel] = Math.log1p(1000 * total);
    }
  }
  return { frames, levels };
};

const listen = async (audio: Float32Array): Promise<Record<"beat" | "downbeat", Float32Array>> => {
  const { frames, levels } = mels(audio);
  const heard = { beat: new Float32Array(frames).fill(-1000), downbeat: new Float32Array(frames).fill(-1000) };
  for (let start = -BORDER; start < frames - BORDER; start += CHUNK - 2 * BORDER) {
    const input = new Float32Array(CHUNK * MELS);
    for (let frame = Math.max(0, -start); frame < CHUNK && start + frame < frames; frame += 1) {
      input.set(levels.subarray((start + frame) * MELS, (start + frame + 1) * MELS), frame * MELS);
    }
    const result = await session.run({ spect: new Tensor("float32", input, [1, CHUNK, MELS]) });
    for (const name of ["beat", "downbeat"] as const) {
      const values = result[name]!.data as Float32Array;
      for (let frame = BORDER; frame < CHUNK - BORDER; frame += 1) if (start + frame < frames) heard[name][start + frame] = values[frame]!;
    }
  }
  return heard;
};

const peaks = (values: Float32Array): number[] => {
  const found: number[] = [];
  values.forEach((value, index) => {
    const top = value > 0 && values.subarray(Math.max(0, index - 3), index + 4).every((near) => near <= value);
    if (top && index - (found.at(-1) ?? -10) > 1) found.push(index);
  });
  return found.map((frame) => frame / FPS);
};

const [path, bpm, bars] = process.argv.slice(2);
if (path === undefined || bpm === undefined || bars === undefined) throw new Error("node src/tools/downbeats.ts 音声 BPM 小節数");
const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-ac", "1", "-ar", "22050", "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
const { beat, downbeat } = await listen(new Float32Array(Uint8Array.from(pcm).buffer));
const beats = peaks(beat);
const heads = peaks(downbeat);
const barSec = 240 / Number(bpm);
const gap = (places: readonly number[], sec: number): number => places.reduce((best, place) => (Math.abs(place - sec) < Math.abs(best) ? place - sec : best), Infinity);

const marks: string[] = [];
const errors: number[] = [];
for (let bar = 0; bar < Number(bars); bar += 1) {
  const off = gap(heads, bar * barSec);
  if (Math.abs(off) < NEAR_SEC) errors.push(off * 1000);
  const elsewhere = [1, 2, 3].find((phase) => Math.abs(gap(heads, (bar + phase / 4) * barSec)) < NEAR_SEC);
  marks.push(Math.abs(off) < NEAR_SEC ? "|" : elsewhere === undefined ? "." : String(elsewhere + 1));
}
for (let bar = 0; bar < marks.length; bar += 40) console.log(String(bar).padStart(3) + " " + marks.slice(bar, bar + 40).join(""));
const middle = errors.toSorted((first, second) => first - second)[Math.floor(errors.length / 2)] ?? 0;
const found = Array.from({ length: Number(bars) * 4 }, (_, index) => gap(beats, (index * barSec) / 4)).filter((off) => Math.abs(off) < NEAR_SEC).length;
console.log("小節の頭 " + String(errors.length) + "/" + bars + "、ずれの中央値 " + middle.toFixed(1) + " ms、拍 " + String(found) + "/" + String(Number(bars) * 4));
console.log("| は狙いどおり、数字は別の拍を小節の頭と答えた小節、. は答えのない小節");
