import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { lengthOf, peakOf, SR, toDb, toMono, type Stereo } from "../src/core.ts";
import { fft, hann } from "../src/fft.ts";
import { lowpass } from "../src/filter.ts";
import { bandLevels, correlation, strongestHz } from "../src/measure.ts";
import { readAudio } from "../src/wav.ts";

const HERE = import.meta.dirname;
const PACKS = join(HERE, "packs");

export type Shot = {
  file: string;
  kind: string;
  sec: number;
  peakDb: number;
  hz: number;
  centroidHz: number;
  tailSec: number;
  attackMs: number;
  width: number;
};

export type Struck = { sec: number; step: number; kind: "kick" | "snare" | "hat"; vel: number };
export type Break = { file: string; bpm: number; bars: number; sec: number; hits: Struck[] };

const KINDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/kick|_kik|\bbd\b/iu, "kick"],
  [/flam/iu, "flam"],
  [/sdst|sidestick/iu, "sidestick"],
  [/snr|snare|_sd\b/iu, "snare"],
  [/rim/iu, "rim"],
  [/pdhat|pdl|pedal/iu, "hat-pedal"],
  [/ophat|open|hlfop|ohat/iu, "hat-open"],
  [/clhat|clsd|hat|\bhh/iu, "hat"],
  [/ride/iu, "ride"],
  [/crash|trash|splash|china/iu, "crash"],
  [/cym/iu, "cymbal"],
  [/tom/iu, "tom"],
  [/clap/iu, "clap"],
  [/tamb/iu, "tambourine"],
  [/shak/iu, "shaker"],
  [/cow|bell/iu, "bell"],
  [/fx/iu, "fx"],
  [/perc/iu, "perc"],
];

const files = (path: string): string[] =>
  readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const inside = join(path, entry.name);
    if (entry.isDirectory()) return files(inside);
    return /\.(?:wav|aif|aiff)$/iu.test(entry.name) ? [inside] : [];
  });

const kindOf = (file: string): string => KINDS.find(([pattern]) => pattern.test(file.split("/").at(-1) ?? ""))?.[1] ?? "other";

const isBeat = (file: string): boolean =>
  /break|beat|drum machine jungle/iu.test(file.split("/").at(-1) ?? "") && !/bass|synth|pad/iu.test(file.split("/").at(-1) ?? "");
const isMusical = (file: string): boolean => /bass|synth|pad|multis|string|basslines/iu.test(file);

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

const centroidOf = (audio: Stereo): number => {
  const bands = [30, 45, 90, 200, 550, 1700, 4600, 10500];
  const levels = Object.values(bandLevels(audio)).map((value) => 10 ** (value / 10));
  let top = 0;
  let total = 1e-12;
  levels.forEach((power, index) => {
    top += Math.log(bands[index + 1] ?? 1000) * power;
    total += power;
  });
  return Math.exp(top / total);
};

const shotOf = (path: string, audio: Stereo): Shot => {
  const mono = toMono(audio);
  const peak = peakOf(audio);
  const hop = 48;
  const levels: number[] = [];
  for (let start = 0; start < mono.length; start += hop) {
    let high = 0;
    for (let index = start; index < Math.min(mono.length, start + hop); index += 1) high = Math.max(high, Math.abs(mono[index]!));
    levels.push(high);
  }
  const loudest = levels.indexOf(Math.max(...levels));
  let first = 0;
  while (first < loudest && levels[first]! < peak * 0.05) first += 1;
  let last = levels.length - 1;
  while (last > loudest && levels[last]! < peak * 10 ** (-30 / 20)) last -= 1;
  const kind = kindOf(path);
  const range = kind === "kick" ? [30, 160] : kind === "snare" || kind === "tom" ? [90, 420] : [90, 8000];
  return {
    file: relative(HERE, path),
    kind,
    sec: round(lengthOf(audio) / SR, 3),
    peakDb: round(toDb(peak), 1),
    hz: round(strongestHz(audio, range[0]!, range[1]!), 1),
    centroidHz: Math.round(centroidOf(audio)),
    tailSec: round(((last - loudest) * hop) / SR, 3),
    attackMs: round(((loudest - first) * hop * 1000) / SR, 1),
    width: round(1 - correlation(audio), 2),
  };
};

const SIZE = 1024;
const HOP = 120;
const window = hann(SIZE);
const BANDS = [
  [30, 110],
  [160, 2400],
  [6000, 16000],
] as const;

const bandFlux = (mono: Float32Array): Float32Array[] => {
  const frames = Math.floor(mono.length / HOP);
  const levels = BANDS.map(() => new Float32Array(frames));
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  for (let frame = 0; frame < frames; frame += 1) {
    const start = frame * HOP - SIZE / 4;
    for (let index = 0; index < SIZE; index += 1) {
      real[index] = (mono[start + index] ?? 0) * window[index]!;
      imaginary[index] = 0;
    }
    fft(real, imaginary);
    BANDS.forEach(([low, high], band) => {
      let power = 0;
      for (let bin = Math.max(1, Math.floor((low * SIZE) / SR)); bin <= (high * SIZE) / SR; bin += 1) {
        power += real[bin]! ** 2 + imaginary[bin]! ** 2;
      }
      levels[band]![frame] = Math.sqrt(power);
    });
  }
  return levels;
};

const hitsOf = (audio: Stereo, bpm: number, bars: number): Struck[] => {
  const mono = toMono(audio);
  const levels = bandFlux(mono);
  const tops = levels.map((level) => Math.max(...level) + 1e-9);
  const frames = levels[0]!.length;
  const rises = levels.map((level, band) =>
    Float32Array.from({ length: frames }, (_, frame) => Math.max(0, level[frame]! - (level[Math.max(0, frame - 4)] ?? 0)) / tops[band]!),
  );
  const total = Float32Array.from({ length: frames }, (_, frame) => rises[0]![frame]! + rises[1]![frame]! + 0.6 * rises[2]![frame]!);
  const found: Struck[] = [];
  const guard = Math.round((0.045 * SR) / HOP);
  const quiet = lowpass(mono, 16000, 12);
  for (let frame = 0; frame < frames; frame += 1) {
    const value = total[frame]!;
    if (value < 0.16) continue;
    let best = true;
    for (let near = Math.max(0, frame - guard); near <= Math.min(frames - 1, frame + guard); near += 1) {
      if (total[near]! > value || (total[near]! === value && near < frame)) best = false;
    }
    if (!best) continue;
    const at = (band: number): number => {
      let high = 0;
      for (let near = Math.max(0, frame - 3); near <= Math.min(frames - 1, frame + 6); near += 1) high = Math.max(high, rises[band]![near]!);
      return high;
    };
    const [low, middle, high] = [at(0), at(1), at(2)];
    const center = frame * HOP;
    let start = center;
    let steepest = 0;
    for (let cell = center - 960; cell < center + 480; cell += 24) {
      if (cell < 24) continue;
      let before = 1e-9;
      let after = 1e-9;
      for (let index = 0; index < 48; index += 1) {
        before += (quiet[cell - 48 + index] ?? 0) ** 2;
        after += (quiet[cell + index] ?? 0) ** 2;
      }
      const rise = Math.sqrt(after) - Math.sqrt(before);
      if (rise > steepest) {
        steepest = rise;
        start = cell;
      }
    }
    const kind = low > 0.3 && low > middle * 0.9 ? "kick" : middle > 0.28 ? "snare" : "hat";
    const sec = Math.max(0, start / SR);
    found.push({
      sec: round(sec, 4),
      step: round((sec * bpm) / 15, 2),
      kind,
      vel: round(Math.min(1, Math.max(low, middle, high * 0.7)), 2),
    });
  }
  return found.filter((hit) => hit.step < bars * 16 - 0.05);
};

const breakOf = (path: string, audio: Stereo): Break | undefined => {
  const sec = lengthOf(audio) / SR;
  const name = path.split("/").at(-1) ?? "";
  const written = Number(/(?<bpm>\d{2,3})\s?bpm/iu.exec(name)?.groups?.["bpm"] ?? /_(?<bpm>1[2-8]\d)[-_]/u.exec(name)?.groups?.["bpm"] ?? 0);
  const candidates = [0.5, 1, 2, 4, 8].map((bars) => ({ bars, bpm: (bars * 240) / sec }));
  const near = candidates
    .filter(({ bpm }) => (written > 40 ? Math.abs(bpm / written - 1) < 0.06 : bpm > 70 && bpm < 190))
    .toSorted((first, second) => Math.abs(first.bpm - written) - Math.abs(second.bpm - written))[0];
  if (near === undefined) return undefined;
  return { file: relative(HERE, path), bpm: round(near.bpm, 2), bars: near.bars, sec: round(sec, 3), hits: hitsOf(audio, near.bpm, near.bars) };
};

if (!existsSync(PACKS)) throw new Error("先に node fetch.ts を実行してください");
const shots: Shot[] = [];
const breaks: Break[] = [];
const skipped: string[] = [];
for (const path of files(PACKS).toSorted()) {
  if (statSync(path).size < 200) continue;
  if (isMusical(relative(PACKS, path))) continue;
  const audio = readAudio(path);
  if (lengthOf(audio) === 0) continue;
  const sec = lengthOf(audio) / SR;
  if (isBeat(path) || (sec > 1.2 && /loop/iu.test(path))) {
    const row = breakOf(path, audio);
    if (row === undefined) skipped.push(relative(HERE, path));
    else breaks.push(row);
    continue;
  }
  shots.push(shotOf(path, audio));
}
const line = (rows: readonly object[]): string => "[\n" + rows.map((row) => JSON.stringify(row)).join(",\n") + "\n]\n";
writeFileSync(join(HERE, "shots.json"), line(shots));
writeFileSync(join(HERE, "breaks.json"), line(breaks));
console.log("単発 " + String(shots.length) + "、ブレイク " + String(breaks.length) + "、小節数が読めないもの " + String(skipped.length));
