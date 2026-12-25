import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bandLevels, loudness, readAudio, slice, SR, type Stereo } from "../../../common/src/index.ts";
import { BPM, END } from "../src/score.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CEILING_DB = -1.1;
const BAR_SEC = 240 / BPM;
const audio = readAudio(process.argv[2] ?? join(ROOT, "out", "master.wav"));
const bars = (from: number, to: number): Stereo => slice(audio, Math.round(from * BAR_SEC * SR), Math.round(to * BAR_SEC * SR));
const level = (from: number, to: number): number => loudness(bars(from, to)).integrated;

console.log("全体 " + loudness(audio).integrated.toFixed(2) + " LUFS");
console.log("落ちのピークと音量の差: " + [34, 50, 98, 130, 162].map((bar) => String(bar) + "–" + String(bar + 3) + " 小節目 " + (CEILING_DB - level(bar, bar + 4)).toFixed(2) + " dB").join("、"));
console.log("落差: " + [32, 96, 160].map((bar) => String(bar) + " 小節目 " + (level(bar, bar + 8) - level(bar - 8, bar - 0.375)).toFixed(2) + " LU").join("、"));
for (let bar = 0; bar < END; bar += 8) {
  const bands = Object.entries(bandLevels(bars(bar, bar + 8))).map(([name, value]) => name + " " + value.toFixed(1));
  console.log((String(bar) + "–" + String(bar + 7)).padEnd(8) + level(bar, bar + 8).toFixed(1).padStart(6) + " LUFS  " + bands.join("  "));
}
