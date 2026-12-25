import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { at, highpass, loudness, lowpass, readAudio, seconds, slice, SR, toMono, type Stereo } from "../../../../common/src/index.ts";
import { powerSpectrum } from "../../../../common/src/fft.ts";
import { grid } from "../plan.ts";

type Texture = { third: number[]; crest: number[]; together: number[]; flat: number[] };

const CENTERS = Array.from({ length: 27 }, (_, index) => 40 * 2 ** (index / 3));
const SPLITS = [[30, 120], [120, 400], [400, 1500], [1500, 5000], [5000, 14000]] as const;

const measured = (audio: Stereo): Texture => {
  const size = 16384;
  const mono = toMono(audio);
  const spectrum = powerSpectrum(mono, size);
  const bin = SR / size;
  const within = (low: number, high: number): number[] =>
    Array.from({ length: Math.max(1, Math.ceil(high / bin) - Math.ceil(low / bin)) }, (_, index) => spectrum[Math.ceil(low / bin) + index]! + 1e-18);
  const raw = CENTERS.map((hertz) => 10 * Math.log10(within(hertz * 2 ** (-1 / 6), hertz * 2 ** (1 / 6)).reduce((total, value) => total + value, 0)));
  const whole = 10 * Math.log10(raw.reduce((total, value) => total + 10 ** (value / 10), 0));
  const bands = SPLITS.map(([low, high]) => lowpass(highpass(audio, low, 24), high, 24));
  return {
    third: raw.map((value) => value - whole),
    crest: bands.map(({ left, right }) => {
      let top = 0;
      let power = 0;
      for (let index = 0; index < left.length; index += 1) {
        top = Math.max(top, Math.abs(left[index]!), Math.abs(right[index]!));
        power += left[index]! ** 2 + right[index]! ** 2;
      }
      return 20 * Math.log10(top) - 10 * Math.log10(power / (2 * left.length));
    }),
    together: bands.map(({ left, right }) => {
      let both = 0;
      let one = 1e-12;
      let two = 1e-12;
      for (let index = 0; index < left.length; index += 1) {
        both += left[index]! * right[index]!;
        one += left[index]! ** 2;
        two += right[index]! ** 2;
      }
      return both / Math.sqrt(one * two);
    }),
    flat: SPLITS.map(([low, high]) => {
      const cells = within(low, high);
      const logMean = cells.reduce((total, value) => total + Math.log(value), 0) / cells.length;
      const mean = cells.reduce((total, value) => total + value, 0) / cells.length;
      return 10 * Math.log10(Math.exp(logMean) / mean);
    }),
  };
};

const SAVED = fileURLToPath(new URL("../../assets/dancefloor-texture.json", import.meta.url));
const { values, positionals } = parseArgs({ allowPositionals: true, options: { learn: { type: "string" }, file: { type: "string" } } });

if (values.learn !== undefined) {
  const folder = values.learn;
  const span = seconds(11.03);
  const all = readdirSync(folder)
    .filter((name) => name.endsWith(".m4a"))
    .map((name) => {
      const audio = readAudio(folder + "/" + name);
      let best = { from: 0, lufs: -99 };
      for (let from = 0; from + span <= audio.left.length; from += seconds(2)) {
        const lufs = loudness(slice(audio, from, from + span)).integrated;
        if (lufs > best.lufs) best = { from, lufs };
      }
      return measured(slice(audio, best.from, best.from + span));
    });
  const spread = (pick: (texture: Texture) => number[]): Array<[number, number, number]> =>
    pick(all[0]!).map((_, index) => {
      const sorted = all.map((texture) => pick(texture)[index]!).toSorted((a, b) => a - b);
      const place = (share: number): number => Number(sorted[Math.round(share * (sorted.length - 1))]!.toFixed(2));
      return [place(0.15), place(0.5), place(0.85)];
    });
  writeFileSync(SAVED, JSON.stringify({ count: all.length, third: spread((t) => t.third), crest: spread((t) => t.crest), together: spread((t) => t.together.map((value) => value * 10)), flat: spread((t) => t.flat) }));
}

if (!existsSync(SAVED)) throw new Error("先に --learn 音の置き場 を実行する");
const known = JSON.parse(readFileSync(SAVED, "utf8")) as Record<keyof Texture, Array<[number, number, number]>>;
const file = values.file ?? fileURLToPath(new URL("../../.cache/draft.wav", import.meta.url));
const audio = readAudio(file);
const spans = positionals.map((item) => item.split("-").map(Number) as [number, number]);
const mine = spans.map(([from, to]) => measured(slice(audio, grid.sample(at(from)), grid.sample(at(to)))));
const table = (title: string, names: readonly string[], pick: (texture: Texture) => number[], key: keyof Texture): void => {
  console.log(title.padEnd(12) + "   市販 15%/50%/85%        " + positionals.map((item) => item.padStart(9)).join(""));
  names.forEach((name, index) => {
    const [low, middle, high] = known[key][index]!;
    const cells = mine.map((texture) => {
      const value = pick(texture)[index]!;
      return (value.toFixed(1) + (value < low ? "↓" : value > high ? "↑" : " ")).padStart(9);
    });
    console.log(name.padStart(10) + "  " + [low, middle, high].map((value) => value.toFixed(1).padStart(7)).join("") + "   " + cells.join(""));
  });
};
table("3分の1オクターブ", CENTERS.map((hertz) => hertz.toFixed(0)), (t) => t.third, "third");
const names = SPLITS.map((pair) => pair.join("-"));
table("山と平均の差", names, (t) => t.crest, "crest");
table("左右の相関", names, (t) => t.together.map((value) => value * 10), "together");
table("平らさ", names, (t) => t.flat, "flat");
