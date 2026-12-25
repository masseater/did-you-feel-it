import { existsSync, readdirSync, readFileSync } from "node:fs";
import { bandLevels, clip, db, highpass, limit, loudness, lowpass, mixInto, readRaw, scale, slice, SR, stereo, toDb, type Note, type Song, type Stereo } from "../../../../common/src/index.ts";
import { powerSpectrum } from "../../../../common/src/fft.ts";
import { pitchHeard } from "../../../../common/src/hand-heard.ts";
import { GRID } from "../plan.ts";

const [cache = "", ...spans] = process.argv.slice(2);
const dir = new URL("../../.cache/" + (cache === "" || cache === "full" ? "" : cache + "/"), import.meta.url).pathname;
const whole = !existsSync(dir + "window.json");
const offset = whole ? 0 : GRID.sample((JSON.parse(readFileSync(dir + "window.json", "utf8")) as { from: number }).from * 16);
const grid = { ...GRID, sample: (step: number): number => GRID.sample(step) - offset };
const files = whole
  ? ["stem", "return"].flatMap((kind) => readdirSync(dir + kind).map((name) => ({ name: name.replace(".f32", ""), path: dir + kind + "/" + name })))
  : readdirSync(dir).filter((name) => /^(stem|return)\./u.test(name)).map((name) => ({ name: name.split(".")[1]!, path: dir + name }));
const stems = files.map(({ name, path }) => ({ name, audio: readRaw(path) }));
const song = ((await import("../song.ts")) as { default: Song }).default;

const SUNG = ["horn", "chime", "ground"] as const;
const SUNG_PARTS = ["horn", "chime", "bow", "lead"] as const;
const SPLITS = [[30, 120], [120, 400], [400, 1500], [1500, 5000], [5000, 14000]] as const;
const power = (audio: Stereo, low: number, high: number): number => {
  const size = 8192;
  let total = 1e-18;
  for (const channel of [audio.left, audio.right]) {
    const spectrum = powerSpectrum(channel, size);
    for (let bin = Math.ceil((low * size) / SR); bin < (high * size) / SR; bin += 1) total += spectrum[bin]!;
  }
  return total;
};
const mixOf = (chosen: readonly { audio: Stereo }[], from: number, to: number): Stereo => {
  const out = stereo(to - from);
  for (const { audio } of chosen) mixInto(out, slice(audio, from, to), 0);
  return out;
};
const crestOf = ({ left, right }: Stereo): number => {
  let top = 0;
  let total = 0;
  for (let index = 0; index < left.length; index += 1) {
    top = Math.max(top, Math.abs(left[index]!), Math.abs(right[index]!));
    total += left[index]! ** 2 + right[index]! ** 2;
  }
  return toDb(top) - 10 * Math.log10(total / (2 * left.length));
};
const middle = (values: readonly number[]): number => values.toSorted((first, second) => first - second)[Math.floor(values.length / 2)] ?? Number.NaN;
const show = (values: readonly number[], width = 6): string => values.map((value) => value.toFixed(1).padStart(width)).join("");

const total = stereo(stems[0]!.audio.left.length);
for (const { audio } of stems) mixInto(total, audio, 0);
const { loudness: { masterGainDb } } = JSON.parse(readFileSync(new URL("../../out/report.json", import.meta.url), "utf8")) as { loudness: { masterGainDb: number } };
const finished = limit(clip(scale(highpass(total, 22, 12), db(masterGainDb)), { ceilingDb: 0.2, softness: 0.35 }), { ceilingDb: -1.1, lookaheadMs: 1.5, releaseMs: 45 });
console.log(
  "小節".padEnd(10) + "LUFS  | 旋律−ほか 全帯域、300〜4000 Hz（ホルン＋鐘、弦も足す）| 高さの際立ち ホルン 鐘 弦 | 山と平均の差 30- 120- 400- 1500- 5000- | 同じ値の1小節ごとの中央値 | sub bass lowM mid hiM pres air | 音の数 旋律 ベース 太鼓",
);
for (const span of spans) {
  const [first, last] = span.split("-").map(Number) as [number, number];
  const from = grid.sample(first * 16);
  const to = grid.sample(last * 16);
  const margin = (names: readonly string[], low: number, high: number): number =>
    10 *
    Math.log10(
      power(mixOf(stems.filter(({ name }) => names.includes(name)), from, to), low, high) /
        power(mixOf(stems.filter(({ name }) => !names.includes(name)), from, to), low, high),
    );
  const cut = slice(finished, from, to);
  const split = SPLITS.map(([low, high]) => lowpass(highpass(cut, low, 24), high, 24));
  const bars = Array.from({ length: last - first }, (_, bar) => [grid.sample((first + bar) * 16) - from, grid.sample((first + bar + 1) * 16) - from] as const);
  const events = Object.entries(song.parts).map(([name, part]) => ({
    name,
    kind: part.kind,
    list: (part.events ?? []).filter((event) => event.step >= first * 16 && event.step < last * 16),
  }));
  const salience = (names: readonly string[]): number =>
    middle(events.filter(({ name }) => names.includes(name)).flatMap(({ list }) => (list as Note[]).map((note) => pitchHeard(finished, { ...grid, sec: (step) => GRID.sec(step) - offset / SR }, note))));
  const count = (test: (item: { name: string; kind: string }) => boolean): string => String(events.filter(test).reduce((sum, { list }) => sum + list.length, 0)).padStart(5);
  console.log(
    span.padEnd(10) +
      loudness(cut).integrated.toFixed(1).padStart(5) +
      " |" + show([margin(SUNG.slice(0, 2), 20, 16000), margin(SUNG.slice(0, 2), 300, 4000), margin(SUNG, 300, 4000)], 7) +
      " |" + show([salience(["horn"]), salience(["chime"]), salience(["bow", "lead"])]) +
      " |" + show(split.map(crestOf)) +
      " |" + show(split.map((band) => middle(bars.map(([start, end]) => crestOf(slice(band, start, end)))))) +
      " |" + show(Object.values(bandLevels(cut))) +
      " |" + count(({ name }) => (SUNG_PARTS as readonly string[]).includes(name)) + count(({ name }) => name === "sub") + count(({ kind }) => kind === "drum"),
  );
}
