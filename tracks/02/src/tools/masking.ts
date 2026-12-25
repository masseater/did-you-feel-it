import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { at, mixInto, SR, stereo, toMono, type Stereo } from "../../../../common/src/index.ts";
import { fft, hann } from "../../../../common/src/fft.ts";
import { grid } from "../plan.ts";
import { readRange } from "./stems.ts";

const [target = "lead", fromBar = "36", toBar = "44"] = process.argv.slice(2);
const CACHE = fileURLToPath(new URL("../../.cache/", import.meta.url));
const from = grid.sample(at(Number(fromBar)));
const to = grid.sample(at(Number(toBar)));
const folderOf = (name: string): string => (existsSync(CACHE + "stem/" + name + ".f32") ? "stem/" : "part/");

const wanted = toMono(readRange(CACHE + folderOf(target) + target + ".f32", from, to));
const rest: Stereo = stereo(to - from);
for (const folder of ["stem", "return"]) {
  for (const file of readdirSync(CACHE + folder)) {
    if (file === target + ".f32") continue;
    mixInto(rest, readRange(CACHE + folder + "/" + file, from, to), 0);
  }
}
const others = toMono(rest);

const SIZE = 4096;
const HOP = 1024;
const window = hann(SIZE);
const EDGES = Array.from({ length: 25 }, (_, index) => 200 * (9000 / 200) ** (index / 24));

const bandsOf = (audio: Float32Array, start: number): number[] => {
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  for (let index = 0; index < SIZE; index += 1) real[index] = (audio[start + index] ?? 0) * window[index]!;
  fft(real, imaginary);
  return EDGES.slice(1).map((high, index) => {
    const first = Math.ceil((EDGES[index]! * SIZE) / SR);
    const last = Math.max(first + 1, Math.ceil((high * SIZE) / SR));
    let total = 1e-12;
    for (let bin = first; bin < last; bin += 1) total += real[bin]! ** 2 + imaginary[bin]! ** 2;
    return total;
  });
};

const rows: Array<{ own: number[]; other: number[]; level: number }> = [];
for (let start = 0; start + SIZE < wanted.length; start += HOP) {
  const own = bandsOf(wanted, start);
  rows.push({ own, other: bandsOf(others, start), level: own.reduce((total, value) => total + value, 0) });
}
const loudest = rows.reduce((top, { level }) => Math.max(top, level), 0);
const active = rows.filter(({ level }) => level > loudest / 300);
const heard = active.map(({ own, other }) => own.filter((value, index) => 10 * Math.log10(value / other[index]!) > -3).length);
const best = active.map(({ own, other }) => Math.max(...own.map((value, index) => 10 * Math.log10(value / other[index]!)))).toSorted((a, b) => a - b);
const share = (count: number): string => ((heard.filter((value) => value >= count).length / Math.max(1, active.length)) * 100).toFixed(0) + "%";
const perBand = EDGES.slice(1).map((high, band) => {
  const ratios = active.map(({ own, other }) => 10 * Math.log10(own[band]! / other[band]!)).toSorted((a, b) => a - b);
  return Math.round(Math.sqrt(high * EDGES[band]!)) + ":" + (ratios[Math.floor(ratios.length / 2)] ?? -99).toFixed(0);
});
console.log(
  [
    target.padEnd(8),
    fromBar + "〜" + toBar,
    "鳴っている枠 " + String(active.length),
    "1帯域以上で聞こえる " + share(1),
    "4帯域以上 " + share(4),
    "一番よく抜ける帯域の差の中央値 " + (best[Math.floor(best.length / 2)] ?? -99).toFixed(1) + " dB",
  ].join("  "),
);
console.log("  " + perBand.join(" "));
