import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { random, SR, varispeed } from "../../../common/src/index.ts";
import type { Span } from "./choir.ts";

const RATE = 22050;
const HOP = 256;
const SPEAKERS = 109;

const LINES = {
  caused: "kˈɔːzd baɪ dˈɑːnsɪŋ!",
  jump: "dʒˈʌmp!",
  hey: "hˈeɪ!",
  oi: "ˈɔɪ!",
  everyone: "ˈɛvɹɪwˌɒn fˈɛlt ɪt!",
  oh: "ˈəʊ!",
  woah: "wˈəʊ!",
} as const;
const ALONE = { alone: "kˈɔːzd bˈaɪ dˈɑːnsɪŋ!" } as const;
export type Spoken = keyof typeof LINES | keyof typeof ALONE;

type Cast = { model: string; seed: number; every: number; slow: readonly [number, number]; noise: readonly [number, number]; lines: Readonly<Partial<Record<Spoken, string>>> };
const CASTS: readonly Cast[] = [
  { model: "en_GB-vctk-medium", seed: 103, every: 1, slow: [0.92, 1.12], noise: [0.8, 0.7], lines: LINES },
  { model: "en_US-libritts_r-medium", seed: 1, every: 8, slow: [0.95, 1.15], noise: [0.5, 0.5], lines: ALONE },
];

type Take = { speaker: number; from: number; to: number; spans: Span[] };
type Index = Record<Spoken, Take[]>;

type Field = { tag: number; start: number; from: number; to: number };

const varint = (bytes: Uint8Array, start: number): readonly [value: number, next: number] => {
  let value = 0;
  let weight = 1;
  let place = start;
  for (;;) {
    const byte = bytes[place]!;
    place += 1;
    value += (byte & 127) * weight;
    if (byte < 128) return [value, place];
    weight *= 128;
  }
};

const fieldsOf = function* (bytes: Uint8Array, from: number, to: number): Generator<Field> {
  let place = from;
  while (place < to) {
    const start = place;
    const [tag, body] = varint(bytes, place);
    const kind = tag & 7;
    if (kind === 2) {
      const [size, data] = varint(bytes, body);
      place = data + size;
      yield { tag, start, from: data, to: place };
      continue;
    }
    place = kind === 0 ? varint(bytes, body)[1] : body + (kind === 1 ? 8 : 4);
    yield { tag, start, from: body, to: place };
  }
};

const lengthPrefix = (value: number): number[] => (value < 128 ? [value] : [(value % 128) | 128, ...lengthPrefix(Math.floor(value / 128))]);

const GRAPH = 58;
const NODE = 10;
const NODE_OUTPUT = 18;
const NODE_ATTRIBUTE = 42;
const NODE_TYPE = 34;
const GRAPH_OUTPUT = 98;

const withDurations = (model: Uint8Array): { model: Uint8Array; output: string } => {
  const text = new TextDecoder();
  const graph = [...fieldsOf(model, 0, model.length)].find((field) => field.tag === GRAPH);
  if (graph === undefined) throw new Error("モデルにグラフがありません");
  let output = "";
  for (const node of fieldsOf(model, graph.from, graph.to)) {
    if (node.tag !== NODE) continue;
    const parts = [...fieldsOf(model, node.from, node.to)];
    const type = parts.find((part) => part.tag === NODE_TYPE);
    if (type === undefined || text.decode(model.subarray(type.from, type.to)) !== "Ceil") continue;
    const target = parts.find((part) => part.tag === NODE_OUTPUT)!;
    output = text.decode(model.subarray(target.from, target.to));
  }
  const name = new TextEncoder().encode(output);
  const added = [GRAPH_OUTPUT, ...lengthPrefix(name.length + 1 + lengthPrefix(name.length).length), NODE, ...lengthPrefix(name.length), ...name];
  return {
    output,
    model: Buffer.concat([
      model.subarray(0, graph.start),
      Uint8Array.from([GRAPH, ...lengthPrefix(graph.to - graph.from + added.length)]),
      model.subarray(graph.from, graph.to),
      Uint8Array.from(added),
      model.subarray(graph.to),
    ]),
  };
};

const withSeeds = (model: Uint8Array, seed: number): Uint8Array => {
  const text = new TextDecoder();
  const graph = [...fieldsOf(model, 0, model.length)].find((field) => field.tag === GRAPH);
  if (graph === undefined) throw new Error("モデルにグラフがありません");
  const pieces: Uint8Array[] = [];
  let kept = graph.from;
  let turn = 0;
  for (const node of fieldsOf(model, graph.from, graph.to)) {
    if (node.tag !== NODE) continue;
    const type = [...fieldsOf(model, node.from, node.to)].find((part) => part.tag === NODE_TYPE);
    if (type === undefined || text.decode(model.subarray(type.from, type.to)) !== "RandomNormalLike") continue;
    const attribute = [10, 4, ...new TextEncoder().encode("seed"), 21, ...new Uint8Array(Float32Array.of(seed + turn).buffer), 160, 1, 1];
    pieces.push(
      model.subarray(kept, node.start),
      Uint8Array.from([NODE, ...lengthPrefix(node.to - node.from + attribute.length + 2)]),
      model.subarray(node.from, node.to),
      Uint8Array.from([NODE_ATTRIBUTE, attribute.length, ...attribute]),
    );
    kept = node.to;
    turn += 1;
  }
  if (turn === 0) throw new Error("モデルに乱数がありません");
  const body = Buffer.concat([...pieces, model.subarray(kept, graph.to)]);
  return Buffer.concat([model.subarray(0, graph.start), Uint8Array.from([GRAPH, ...lengthPrefix(body.length)]), body, model.subarray(graph.to)]);
};

const symbolsOf = (line: string, table: Record<string, number[]>): string[] => {
  const letters = [...line];
  const out: string[] = [];
  for (let index = 0; index < letters.length; index += 1) {
    const pair = letters[index]! + (letters[index + 1] ?? "");
    if (letters[index + 1] !== undefined && pair in table) {
      out.push(pair);
      index += 1;
    } else {
      out.push(letters[index]!);
    }
  }
  return ["^", ...out, "$"];
};

const speakWith = async (cast: Cast, modelPath: string, folder: string): Promise<Partial<Index>> => {
  const table = (JSON.parse(readFileSync(modelPath + ".json", "utf8")) as { phoneme_id_map: Record<string, number[]> }).phoneme_id_map;
  const patched = withDurations(withSeeds(readFileSync(modelPath), cast.seed));
  const session = await InferenceSession.create(patched.model, { intraOpNumThreads: 1 });
  const dice = random("voices");
  const index: Partial<Index> = {};
  for (const [name, line] of Object.entries(cast.lines) as Array<[Spoken, string]>) {
    const symbols = symbolsOf(line, table);
    const ids = symbols.flatMap((symbol, place) => (place === symbols.length - 1 ? table[symbol]! : [...table[symbol]!, 0]));
    const takes: Take[] = [];
    const pieces: Float32Array[] = [];
    let cursor = 0;
    for (let speaker = 0; speaker < SPEAKERS * cast.every; speaker += cast.every) {
      const result = await session.run({
        input: new Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
        input_lengths: new Tensor("int64", BigInt64Array.of(BigInt(ids.length)), [1]),
        scales: new Tensor("float32", Float32Array.of(cast.noise[0], dice.range(...cast.slow), cast.noise[1]), [3]),
        sid: new Tensor("int64", BigInt64Array.of(BigInt(speaker)), [1]),
      });
      const audio = result["output"]!.data as Float32Array;
      const widths = result[patched.output]!.data as Float32Array;
      const peak = audio.reduce((top, value) => Math.max(top, Math.abs(value)), 0);
      let at = 0;
      let slot = 0;
      const spans = symbols.map((symbol, place): Span => {
        const count = place === symbols.length - 1 ? 1 : 2;
        const from = at;
        for (let step = 0; step < count; step += 1) at += (widths[slot + step] ?? 0) * HOP;
        slot += count;
        return [symbol, Number((from / RATE).toFixed(4)), Number((at / RATE).toFixed(4))];
      });
      pieces.push(audio.map((value) => (value / peak) * 0.97));
      takes.push({ speaker, from: cursor, to: cursor + audio.length, spans });
      cursor += audio.length;
    }
    const whole = new Int16Array(cursor);
    let place = 0;
    for (const piece of pieces) {
      for (const value of piece) whole[place++] = Math.round(value * 32767);
    }
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", "-", "-compression_level", "8", join(folder, name + ".flac")], {
      input: Buffer.from(whole.buffer),
    });
    index[name] = takes;
  }
  return index;
};

export const speakAll = async (modelAt: (model: string) => string, assets: string): Promise<void> => {
  const folder = join(assets, "voices");
  mkdirSync(folder, { recursive: true });
  const index: Partial<Index> = {};
  for (const cast of CASTS) Object.assign(index, await speakWith(cast, modelAt(cast.model), folder));
  writeFileSync(join(folder, "index.json"), JSON.stringify(index));
};

export const spokenBy = (assets: string): ((line: Spoken) => Array<{ audio: Float32Array; spans: Span[] }>) => {
  const folder = join(assets, "voices");
  const index = JSON.parse(readFileSync(join(folder, "index.json"), "utf8")) as Index;
  return (line) => {
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", join(folder, line + ".flac"), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
    const whole = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    return index[line].map(({ from, to, spans }) => ({ audio: varispeed(whole.slice(from, to), RATE / SR), spans }));
  };
};
