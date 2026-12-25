import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pipeline, Tensor } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
import { fade, normalize, SR, toMono, type Stereo } from "../src/core.ts";
import { drive } from "../src/distort.ts";
import { compress } from "../src/dynamics.ts";
import { eq, highpass, lowpass } from "../src/filter.ts";
import { varispeed } from "../src/sampler.ts";
import { readAudio, writeWav } from "../src/wav.ts";
import { LINES, type Line } from "./lines.ts";

const HERE = import.meta.dirname;
const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX-timestamped";
const BLEND = [
  ["bf_emma", 0.5],
  ["bf_isabella", 0.3],
  ["af_nicole", 0.2],
] as const;
const RATE = 24000;

const voices = BLEND.map(([name, weight]) => {
  const file = readFileSync(join(HERE, "node_modules/kokoro-js/voices", name + ".bin"));
  return { weight, data: new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)) };
});

const styleFor = (tokens: number): Float32Array => {
  const row = Math.min(Math.max(tokens - 2, 0), 509) * 256;
  const out = new Float32Array(256);
  for (const { weight, data } of voices) {
    for (let index = 0; index < 256; index += 1) out[index]! += data[row + index]! * weight;
  }
  return out;
};

type Spoken = { audio: Float32Array; durations: number[]; ids: number[] };

const tts = await KokoroTTS.from_pretrained(MODEL, { dtype: "fp32", device: "cpu" });
let spoken: Spoken = { audio: new Float32Array(), durations: [], ids: [] };

Object.assign(tts, {
  generate_from_ids: async (ids: Tensor, options: { speed: number }) => {
    const count = ids.dims.at(-1) ?? 0;
    const model = tts.model as unknown as (input: object) => Promise<{ waveform: Tensor; durations: Tensor }>;
    const result = await model({
      input_ids: ids,
      style: new Tensor("float32", styleFor(count), [1, 256]),
      speed: new Tensor("float32", [options.speed], [1]),
    });
    spoken = {
      audio: Float32Array.from(result.waveform.data as Float32Array),
      durations: Array.from(result.durations.data as ArrayLike<number | bigint>, Number),
      ids: Array.from(ids.data as ArrayLike<bigint>, Number),
    };
    return spoken;
  },
});

const wordsOf = (line: Line, take: Spoken, start: number, length: number): Array<{ word: string; from: number; to: number }> => {
  const tokenizer = tts.tokenizer as unknown as { decode: (ids: number[]) => string };
  const words = (line.say ?? line.text).split(" ");
  const groups: Array<{ from: number; to: number }> = [];
  const unit = take.audio.length / RATE / take.durations.reduce((total, value) => total + value, 0);
  let at = 0;
  let open: { from: number; to: number } | undefined;
  take.ids.forEach((id, index) => {
    const length = (take.durations[index] ?? 0) * unit;
    const symbol = tokenizer.decode([id]);
    const sounding = index > 0 && index < take.ids.length - 1 && !/^[\s.,?!;:]*$/u.test(symbol);
    if (sounding) {
      open ??= { from: at, to: at };
      open.to = at + length;
    } else if (open !== undefined) {
      groups.push(open);
      open = undefined;
    }
    at += length;
  });
  if (open !== undefined) groups.push(open);
  const round = (value: number): number => Number(Math.max(0, value - start).toFixed(3));
  if (groups.length !== words.length) return [];
  return words.map((word, index) => ({ word, from: round(groups[index]!.from), to: Math.min(length, round(groups[index]!.to)) }));
};

const resample = (audio: Float32Array): Float32Array => {
  const doubled = new Float32Array(audio.length * 2);
  return varispeed(audio, Float32Array.from({ length: doubled.length }, () => 0.5));
};

const edges = (audio: Float32Array): readonly [number, number] => {
  const threshold = 0.012;
  let from = 0;
  let to = audio.length - 1;
  while (from < audio.length && Math.abs(audio[from]!) < threshold) from += 1;
  while (to > from && Math.abs(audio[to]!) < threshold) to -= 1;
  return [Math.max(0, from - Math.round(0.012 * SR)), Math.min(audio.length, to + Math.round(0.09 * SR))];
};

const both = (audio: Float32Array): Stereo => ({ left: audio, right: audio });

const clean = (audio: Float32Array): Float32Array => {
  const shaped = eq(highpass(audio, 70, 24), [
    { kind: "bell", hz: 260, db: -1.5, q: 1 },
    { kind: "bell", hz: 3200, db: 1.5, q: 0.9 },
    { kind: "highShelf", hz: 7500, db: 2 },
  ]);
  return normalize(compress(shaped, { thresholdDb: -24, ratio: 2.5, attackMs: 4, releaseMs: 90, makeupDb: 4 }), -3);
};

const phoneLine = (audio: Float32Array): Float32Array => {
  const narrow = lowpass(highpass(audio, 330, 24), 3300, 36);
  const peaked = eq(narrow, [
    { kind: "bell", hz: 1050, db: 3.5, q: 1.4 },
    { kind: "bell", hz: 2300, db: 4, q: 1.8 },
  ]);
  const pressed = compress(normalize(peaked, -6), { thresholdDb: -26, ratio: 5, attackMs: 2, releaseMs: 70, makeupDb: 8 });
  const grit = drive(pressed, { shape: "diode", gainDb: 9, bias: 0.08, mix: 0.45, trimDb: -4 });
  return normalize(lowpass(highpass(grit, 280, 24), 3600, 48), -3);
};

mkdirSync(join(HERE, "dry"), { recursive: true });
const wanted = process.argv.slice(2);
const chosen = LINES.filter((line) => wanted.length === 0 || wanted.includes(line.id));
const table = join(HERE, "lines.json");
const known: Array<{ id: string }> = existsSync(table) ? (JSON.parse(readFileSync(table, "utf8")) as Array<{ id: string }>) : [];
const listing = new Map<string, object>(known.map((entry) => [entry.id, entry]));
for (const line of chosen) {
  await tts.generate(line.say ?? line.text, { voice: "bf_emma", speed: line.speed ?? 0.92 });
  const wide = resample(spoken.audio);
  const [from, to] = edges(wide);
  const cut = fade(wide.slice(from, to), 0.004, 0.06);
  writeWav(join(HERE, "dry", line.id + ".wav"), both(clean(cut)), 24);
  writeWav(join(HERE, line.id + ".wav"), both(phoneLine(cut)), 24);
  listing.set(line.id, {
    id: line.id,
    kind: line.kind,
    text: line.text,
    durationSec: Number((cut.length / SR).toFixed(3)),
    words: wordsOf(line, spoken, from / SR, Number((cut.length / SR).toFixed(3))),
  });
}

writeFileSync(table, JSON.stringify(LINES.map((line) => listing.get(line.id)), null, 2));

const hear = await pipeline("automatic-speech-recognition", "onnx-community/whisper-small.en", { dtype: "fp32", device: "cpu" });
const plain = (text: string): string => text.toLowerCase().replaceAll(/[^a-z ]/gu, " ").replaceAll(/\s+/gu, " ").trim();
let missed = 0;
for (const line of chosen) {
  const file = join(HERE, line.id + ".wav");
  const mono = toMono(readAudio(file));
  const small = varispeed(lowpass(mono, 7600, 48), 3);
  const heard = (await hear(small)) as { text: string };
  const same = plain(heard.text) === plain(line.say ?? line.text);
  if (!same) missed += 1;
  console.log((same ? "✓ " : "✗ ") + line.id + (same ? "" : " → " + heard.text));
}
console.log(String(chosen.length - missed) + "/" + String(chosen.length) + " 行を文字起こしで聞き取れた");
