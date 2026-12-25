import { readFileSync } from "node:fs";
import * as ort from "onnxruntime-node";
import { model } from "./model.ts";
import { fft } from "../../../../../common/src/fft.ts";
import { lowpass, readAudio } from "../../../../../common/src/index.ts";

const HUB = "musetric/beat-this-onnx/resolve/main/";
const NET = model("beat_this.onnx", HUB + "beat_this.onnx");
const BANK = model("mel-filterbank.bin", HUB + "mel-filterbank.bin");
const CONFIG = model("beat_this.json", HUB + "config.json");
const [file = "", bpmText = "174", barsText = "172"] = process.argv.slice(2);
const bpm = Number(bpmText);
const RATE = 22050;
const HOP = 441;
const SIZE = 1024;
const MELS = 128;

const audio = readAudio(file);
const mono = Float32Array.from(audio.left, (value, index) => (value + audio.right[index]!) / 2);
const smooth = lowpass(mono, 10600, 48);
const ratio = 48000 / RATE;
const small = Float32Array.from({ length: Math.floor(mono.length / ratio) }, (_, index) => {
  const place = index * ratio;
  const whole = Math.floor(place);
  const part = place - whole;
  const a = smooth[whole - 1] ?? 0;
  const b = smooth[whole] ?? 0;
  const c = smooth[whole + 1] ?? 0;
  const d = smooth[whole + 2] ?? 0;
  return b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)));
});

const bank = new Float32Array(readFileSync(BANK).buffer.slice(0));
const bins = SIZE / 2 + 1;
const byBin = bank.length === bins * MELS;
if (!byBin) throw new Error("filterbank " + String(bank.length));
const frames = Math.floor(small.length / HOP) + 1;
const spect = new Float32Array(frames * MELS);
const window = Float64Array.from({ length: SIZE }, (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / SIZE));
const at = (index: number): number => small[index < 0 ? -index : index >= small.length ? 2 * small.length - 2 - index : index] ?? 0;
const config = JSON.parse(readFileSync(CONFIG, "utf8")) as Record<string, unknown>;
const melFirst = JSON.stringify(config).includes('"mels, bins"') || JSON.stringify(config).includes("[128,513]");
for (let frame = 0; frame < frames; frame += 1) {
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  const start = frame * HOP - SIZE / 2;
  for (let index = 0; index < SIZE; index += 1) real[index] = at(start + index) * window[index]!;
  fft(real, imaginary);
  for (let mel = 0; mel < MELS; mel += 1) {
    let total = 0;
    for (let bin = 0; bin < bins; bin += 1) {
      const weight = melFirst ? bank[mel * bins + bin]! : bank[bin * MELS + mel]!;
      if (weight !== 0) total += weight * Math.hypot(real[bin]!, imaginary[bin]!);
    }
    spect[frame * MELS + mel] = Math.log1p((1000 * total) / Math.sqrt(SIZE));
  }
}

const session = await ort.InferenceSession.create(NET);
const CHUNK = 1500;
const BORDER = 6;
const beat = new Float32Array(frames).fill(-1000);
const downbeat = new Float32Array(frames).fill(-1000);
const starts: number[] = [];
for (let start = -BORDER; start < frames - BORDER; start += CHUNK - 2 * BORDER) starts.push(start);
for (const start of starts.toReversed()) {
  const input = new Float32Array(CHUNK * MELS);
  for (let frame = 0; frame < CHUNK; frame += 1) {
    const source = start + frame;
    if (source >= 0 && source < frames) input.set(spect.subarray(source * MELS, (source + 1) * MELS), frame * MELS);
  }
  const result = await session.run({ [session.inputNames[0]!]: new ort.Tensor("float32", input, [1, CHUNK, MELS]) });
  const beats = result["beat"]!.data as Float32Array;
  const downs = result["downbeat"]!.data as Float32Array;
  for (let frame = BORDER; frame < CHUNK - BORDER; frame += 1) {
    const place = start + frame;
    if (place < 0 || place >= frames) continue;
    beat[place] = beats[frame]!;
    downbeat[place] = downs[frame]!;
  }
}

const peaks = (values: Float32Array): number[] => {
  const out: number[] = [];
  values.forEach((value, index) => {
    if (value <= 0) return;
    for (let other = Math.max(0, index - 3); other <= Math.min(values.length - 1, index + 3); other += 1) if (values[other]! > value) return;
    if (out.length > 0 && index - out.at(-1)! <= 1) return;
    out.push(index);
  });
  return out.map((index) => index / 50);
};

const beatSec = 60 / bpm;
const beats = peaks(beat);
const downs = peaks(downbeat).filter((sec) => sec < Number(barsText) * 4 * beatSec);
const places = [0, 0, 0, 0];
const wrong: string[] = [];
const offsets: number[] = [];
for (const sec of downs) {
  const nearest = Math.round(sec / beatSec);
  places[((nearest % 4) + 4) % 4]! += 1;
  if (nearest % 4 !== 0) wrong.push((sec / beatSec / 4).toFixed(2));
}
for (const sec of beats) offsets.push((sec / beatSec - Math.round(sec / beatSec)) * beatSec * 1000);
offsets.sort((a, b) => a - b);
console.log("beats", beats.length, "median offset", offsets[Math.floor(offsets.length / 2)]?.toFixed(1), "ms");
console.log("downbeats", downs.length, "on beat 1/2/3/4", places.join("/"), ((places[0]! / Math.max(1, downs.length)) * 100).toFixed(1) + "%");
console.log("wrong at bars", wrong.join(" "));
const found = new Set(downs.map((sec) => Math.round(sec / beatSec / 4)));
console.log("bars without a detected downbeat", Array.from({ length: Number(barsText) }, (_, bar) => bar).filter((bar) => !found.has(bar)).join(" "));
