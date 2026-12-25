import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import * as ort from "onnxruntime-node";
import { model } from "./model.ts";

const MODEL = model("aes.int8.onnx", "Microck/audiobox-aesthetics-onnx/resolve/main/aes.int8.onnx");
const AXES = ["CE", "CU", "PC", "PQ"] as const;
const MEAN = [5.06865, 5.73633, 3.18591, 6.57505];
const STD = [1.93029, 1.75669, 1.86637, 1.51466];

const pcmOf = (file: string, from: number, sec: number): Float32Array => {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-ss", String(from), "-t", String(sec), "-i", file, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
};

const session = await ort.InferenceSession.create(MODEL, { intraOpNumThreads: 4 });
const judge = async (pcm: Float32Array): Promise<number[]> => {
  const out = await session.run({ wav: new ort.Tensor("float32", pcm, [1, 1, pcm.length]) });
  const data = Object.values(out)[0]!.data as Float32Array;
  return [...data].map((value, index) => value * STD[index]! + MEAN[index]!);
};
const show = (name: string, scores: readonly number[]): void => console.log(name.padEnd(44), AXES.map((axis, index) => axis + " " + scores[index]!.toFixed(2)).join("  "));
const mean = (rows: number[][]): number[] => AXES.map((_, index) => rows.reduce((total, row) => total + row[index]!, 0) / rows.length);

const [mode, ...rest] = process.argv.slice(2);
if (mode === "folder") {
  const [folder, out] = rest as [string, string];
  const rows: Array<{ name: string; scores: number[] }> = [];
  for (const name of readdirSync(folder).filter((item) => item.endsWith(".m4a"))) {
    const scores = await judge(pcmOf(folder + "/" + name, 10, 10));
    rows.push({ name, scores });
    show(name, scores);
  }
  AXES.forEach((axis, index) => {
    const sorted = rows.map(({ scores }) => scores[index]!).toSorted((a, b) => a - b);
    console.log(axis, [0, 0.15, 0.5, 0.85, 1].map((share) => sorted[Math.round(share * (sorted.length - 1))]!.toFixed(2)).join(" "));
  });
  writeFileSync(out, JSON.stringify(rows));
} else {
  const [file, ...spans] = rest as [string, ...string[]];
  const all: number[][] = [];
  for (const span of spans) {
    const [label, from, sec = "10"] = span.split(":") as [string, string, string?];
    const scores = await judge(pcmOf(file!, Number(from), Number(sec)));
    all.push(scores);
    show(label + " " + from, scores);
  }
  show("平均", mean(all));
}
