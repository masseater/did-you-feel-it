import { readFileSync } from "node:fs";
import { highpass, lowpass } from "../../../../common/src/filter.ts";
import { readWav, SR } from "../../../../common/src/index.ts";
const path = process.argv[2]!;
const offsetBar = Number(process.argv[3] ?? 0);
const audio = readWav(path);
const band = (channel: Float32Array): Float32Array => lowpass(highpass(channel, 400, 24), 3500, 24);
const left = band(audio.left);
const right = band(audio.right);
const bar = (16 * 60) / 172 / 4;
const passes = [["A1", 24, 24], ["B1", 48, 16], ["A2", 64, 24], ["B2", 88, 16], ["A3", 104, 24], ["B3", 128, 16], ["A4", 144, 24]] as const;
const difference = (from: number, to: number): string => {
  const s = Math.round((from - offsetBar) * bar * SR), e = Math.round((to - offsetBar) * bar * SR);
  if (s < 0 || e > left.length) return "   ·";
  let l = 1e-12, r = 1e-12;
  for (let i = s; i < e; i += 1) { l += left[i]! ** 2; r += right[i]! ** 2; }
  return (10 * Math.log10(l / r)).toFixed(1).padStart(6);
};
console.log("左 − 右（dB、400〜3500 Hz）。頭の6小節を半小節ごと、続けて6等分");
for (const [name, start, bars] of passes) {
  console.log(name, Array.from({ length: 12 }, (_, i) => difference(start + i / 2, start + (i + 1) / 2)).join(""), " | ", Array.from({ length: 6 }, (_, i) => difference(start + (bars / 6) * i, start + (bars / 6) * (i + 1))).join(""));
}
