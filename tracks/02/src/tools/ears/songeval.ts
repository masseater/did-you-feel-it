import { execFileSync } from "node:child_process";
import * as ort from "onnxruntime-node";
import { model } from "./model.ts";
import { fft } from "../../../../../common/src/index.ts";
const MODEL = model("songeval.onnx", "aaatmy/songeval-muq6-onnx/resolve/main/songeval_muq6_fp32.onnx");
const AXES = ["まとまり", "音楽性", "覚えやすさ", "構成の明瞭さ", "自然さ"];
const SR = 24000;
const SIZE = 2048;
const HOP = 240;
const MELS = 128;
const mel = (hz: number): number => 2595 * Math.log10(1 + hz / 700);
const hz = (value: number): number => 700 * (10 ** (value / 2595) - 1);
const points = Array.from({ length: MELS + 2 }, (_, index) => hz((mel(SR / 2) * index) / (MELS + 1)));
const bank = Array.from({ length: MELS }, (_, band) => {
  const cells: Array<[number, number]> = [];
  for (let bin = 0; bin <= SIZE / 2; bin += 1) {
    const f = (bin * SR) / SIZE;
    const down = (f - points[band]!) / (points[band + 1]! - points[band]!);
    const up = (points[band + 2]! - f) / (points[band + 2]! - points[band + 1]!);
    const value = Math.max(0, Math.min(down, up));
    if (value > 0) cells.push([bin, value]);
  }
  return cells;
});
const window = Float64Array.from({ length: SIZE }, (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / SIZE));
const logMel = (audio: Float32Array): { data: Float32Array; frames: number } => {
  const frames = Math.floor(audio.length / HOP);
  const data = new Float32Array(MELS * frames);
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  const at = (index: number): number => { const n = audio.length; const i = index < 0 ? -index : index >= n ? 2 * n - 2 - index : index; return audio[i] ?? 0; };
  for (let frame = 0; frame < frames; frame += 1) {
    const from = frame * HOP - SIZE / 2;
    for (let index = 0; index < SIZE; index += 1) { real[index] = at(from + index) * window[index]!; imaginary[index] = 0; }
    fft(real, imaginary);
    bank.forEach((cells, band) => {
      let total = 0;
      for (const [bin, weight] of cells) total += weight * (real[bin]! ** 2 + imaginary[bin]! ** 2);
      data[band * frames + frame] = (10 * Math.log10(Math.max(total, 1e-10)) - 6.768444971712967) / 18.417922652295623;
    });
  }
  return { data, frames };
};
const pcmOf = (file: string, from: number, sec: number): Float32Array => {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-ss", String(from), "-t", String(sec), "-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "-"], { maxBuffer: 1 << 29 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
};
const session = await ort.InferenceSession.create(MODEL, { intraOpNumThreads: 4 });
for (const item of process.argv.slice(2)) {
  const [file, from = "0", sec = "30"] = item.split(":") as [string, string?, string?];
  const { data, frames } = logMel(pcmOf(file, Number(from), Number(sec)));
  const out = await session.run({ mel: new ort.Tensor("float32", data, [1, MELS, frames]) });
  const scores = [...(Object.values(out)[0]!.data as Float32Array)];
  console.log((file.split("/").at(-1)! + " " + from + "+" + sec).padEnd(48), scores.map((value, index) => AXES[index] + " " + value.toFixed(2)).join("  "), " 平均", (scores.reduce((a, b) => a + b, 0) / 5).toFixed(2));
}
