import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { highpass, lowpass, mixInto, scale, SR, stereo, varispeed, writeWav } from "../../../../common/src/index.ts";
import { ASSETS } from "../source.ts";
import { readMseed } from "./mseed.ts";
import { DAYS, recordOf, startOf, stations, type Station } from "./stations.ts";

const OUT = join(ASSETS, "ground");
const BAR_SEC = 240 / 170;
const REAL_SEC = 60;
const SPEED = REAL_SEC / BAR_SEC;

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((first, second) => first - second);
  return sorted.length === 0 ? Number.NaN : sorted[sorted.length >> 1]!;
};

const stretch = (samples: Float32Array, rate: number, speed: number): Float32Array => varispeed(samples, (rate * speed) / SR);

const loadDays = (station: Station): Array<Float32Array[]> =>
  Array.from({ length: DAYS }, (_, day) =>
    readMseed(readFileSync(recordOf(station, day)))
      .filter(({ samples, rate }) => samples.length >= REAL_SEC * rate)
      .map(({ samples, rate }) => {
        let mean = 0;
        for (const value of samples) mean += value;
        mean /= samples.length;
        const velocity = Float32Array.from(samples, (value) => ((value - mean) / station.sensitivity) * 1e9);
        const audible = stretch(velocity, rate, SPEED);
        return lowpass(highpass(audible, 4 * SPEED, 24), 14 * SPEED, 24);
      }),
  );

const rms = (audio: Float32Array): number => {
  let power = 0;
  const skip = Math.min(4800, audio.length >> 3);
  for (let index = skip; index < audio.length; index += 1) power += audio[index]! ** 2;
  return Math.sqrt(power / Math.max(1, audio.length - skip));
};

const calmest = (windows: readonly Float32Array[]): Float32Array[] => {
  const middle = median(windows.map(rms));
  return windows.toSorted((first, second) => Math.abs(rms(first) - middle) - Math.abs(rms(second) - middle));
};

const make = (): void => {
  mkdirSync(OUT, { recursive: true });
  const barFrames = Math.round(BAR_SEC * SR);
  const mix = stereo(Math.ceil(DAYS * BAR_SEC * SR) + SR);
  const report: Record<string, unknown> = { speed: SPEED, note: "1小節に1日、60秒ぶんの揺れを入れた。levels は 4〜14 Hz の速度の実効値(nm/s)の中央値", days: DAYS, firstDay: new Date(startOf(0, 0)).toISOString().slice(0, 10) };

  for (const station of stations) {
    const days = loadDays(station);
    const levels = days.map((windows) => median(windows.map(rms)));
    const before = median(levels.slice(0, 33).filter((_, day) => day % 7 < 5));
    report[station.folder] = { station: station.name, place: station.place, before, levels: levels.map((level) => (Number.isNaN(level) ? null : Number(level.toFixed(2)))) };
    days.forEach((windows, day) => {
      const chosen = calmest(windows);
      if (chosen.length === 0) return;
      const start = Math.round(day * BAR_SEC * SR);
      const overlap = Math.round(0.012 * SR);
      const main = chosen[0]!;
      const bar = new Float32Array(barFrames + overlap);
      for (let index = 0; index < bar.length; index += 1) {
        const edge = Math.min(1, index / overlap, (bar.length - index) / overlap);
        bar[index] = (main[Math.min(main.length - 1, index + 2400)] ?? 0) * Math.sqrt(Math.max(0, edge));
      }
      const wanted = levels[day]! / before;
      const levelled = scale(bar, (0.1 * wanted) / Math.max(1e-9, rms(bar)));
      const quick = chosen.slice(1, 5).flatMap((window) => [...varispeed(window, 4)]);
      const bright = new Float32Array(barFrames + overlap);
      for (let index = 0; index < bright.length; index += 1) {
        const edge = Math.min(1, index / overlap, (bright.length - index) / overlap);
        bright[index] = (quick[index % Math.max(1, quick.length)] ?? 0) * Math.sqrt(Math.max(0, edge));
      }
      const airy = scale(bright, (0.06 * wanted) / Math.max(1e-9, rms(bright)));
      const place = station.side === "left" ? -0.82 : 0.82;
      mixInto(mix, levelled, start - overlap / 2, { pan: place });
      mixInto(mix, airy, start - overlap / 2, { pan: place });
    });
  }

  const wav = join(OUT, "ground.wav");
  writeWav(wav, mix);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-ar", "32000", "-sample_fmt", "s16", join(OUT, "ground.flac")]);
  rmSync(wav);
  writeFileSync(join(OUT, "ground.json"), JSON.stringify(report, null, 1));
};

if (!existsSync(join(OUT, "ground.flac"))) {
  make();
  console.log("地面の記録を音にした");
}
