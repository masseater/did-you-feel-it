import { fileURLToPath } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
import { at, fft, hann, readRaw, SR, toMono, hz, type Grid } from "../../../../common/src/index.ts";
import { GRID } from "../plan.ts";
import { windowOf } from "../time.ts";
import { MELODY } from "../music.ts";
const args = process.argv.slice(2);
const tag = args.find((item) => item.startsWith("--tag="))?.slice(6);
const who = args.includes("--who");
const pairs = args.filter((item) => !item.startsWith("--")).map((item) => item.split(":") as [string, string]);
const root = tag === undefined ? fileURLToPath(new URL("../../.cache/", import.meta.url)) : "/dev/shm/t12-" + tag + "/";
const range = tag === undefined ? { from: 0, to: 214 } : (JSON.parse(readFileSync(root + "range.json", "utf8")) as { from: number; to: number });
const grid: Grid = tag === undefined ? GRID : windowOf(GRID, [range.from - Math.min(2, range.from), range.to], 1);
const files = tag === undefined
  ? ["stem", "return"].flatMap((kind) => readdirSync(root + kind).map((name) => [kind + " " + name.replace(".f32", ""), root + kind + "/" + name] as const))
  : readdirSync(root).filter((name) => /^(stem|return)-/u.test(name)).map((name) => [name.replace("-", " ").replace(".f32", ""), root + name] as const);
const audio = new Map(files.map(([name, path]) => [name, toMono(readRaw(path))] as const));
const SIZE = 8192;
const window = hann(SIZE);
const power = (source: Float32Array, from: number): Float64Array => {
  const real = new Float64Array(SIZE); const imaginary = new Float64Array(SIZE);
  for (let index = 0; index < SIZE; index += 1) real[index] = (source[from + index] ?? 0) * window[index]!;
  fft(real, imaginary);
  return Float64Array.from({ length: SIZE / 2 }, (_, bin) => real[bin]! ** 2 + imaginary[bin]! ** 2);
};
const near = (spectrum: Float64Array, f: number, width: number): number => {
  const low = Math.floor((f * 2 ** (-width / 24) * SIZE) / SR); const high = Math.ceil((f * 2 ** (width / 24) * SIZE) / SR);
  let total = 0; for (let bin = low; bin <= high; bin += 1) total += spectrum[bin]!; return total + 1e-12;
};
const PARTIALS = [0.5, 1, 2, 3, 4, 6];
const middle = (values: number[]): number => values.toSorted((x, y) => x - y)[Math.floor(values.length / 2)]!;
for (const [stemName, which] of pairs) {
  const target = audio.get("stem " + stemName)!;
  const list = MELODY[which as keyof typeof MELODY].filter((note) => note.len >= 1.5 && note.step >= at(range.from) && note.step + note.len <= at(range.to));
  if (list.length === 0) {
    console.log((stemName + " " + which).padEnd(16), "この範囲では鳴らない");
    continue;
  }
  const others = new Float32Array(target.length);
  for (const [name, source] of audio) if (name !== "stem " + stemName) for (let index = 0; index < others.length; index += 1) others[index]! += source[index]!;
  const compare = (source: Float32Array): number[][] => list.map((note) => {
    const from = grid.sample(note.step) + 600;
    const a = power(target, from); const b = power(source, from);
    return PARTIALS.map((partial) => 10 * Math.log10(near(a, hz(note.midi) * partial, 4) / near(b, hz(note.midi) * partial, 4)));
  });
  const rows = compare(others);
  const line = (values: number[][]): string => PARTIALS.map((_, column) => middle(values.map((row) => row[column]!)).toFixed(1).padStart(7)).join("");
  console.log((stemName + " " + which).padEnd(16), String(rows.length).padStart(3), "音 ", line(rows), "  2つ以上の倍音で上回る割合", (rows.filter((row) => row.filter((value) => value > 0).length >= 2).length / rows.length).toFixed(2));
  if (who) for (const [name, source] of audio) if (name !== "stem " + stemName) { const text = line(compare(source)); if (!text.includes("1") || Number(text.slice(0, 7)) < 60) console.log("   対 " + name.padEnd(12), text); }
}
