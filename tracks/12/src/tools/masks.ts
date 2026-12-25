import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
import { fft, hann, hz, noteName, readRaw, SR, toMono } from "../../../../common/src/index.ts";
import { GRID } from "../plan.ts";
import { QUOTES } from "../music.ts";
const root = fileURLToPath(new URL("../../.cache/", import.meta.url));
const wanted = process.argv.slice(2).map(Number);
const files = ["stem", "return"].flatMap((kind) => readdirSync(root + kind).map((name) => [kind + " " + name.replace(".f32", ""), toMono(readRaw(root + kind + "/" + name))] as const));
const spectrum = (audio: Float32Array, from: number, size: number): Float64Array => {
  const real = new Float64Array(32768); const imaginary = new Float64Array(32768); const window = hann(size);
  for (let index = 0; index < size; index += 1) real[index] = (audio[from + index] ?? 0) * window[index]!;
  fft(real, imaginary);
  return Float64Array.from({ length: 16384 }, (_, bin) => real[bin]! ** 2 + imaginary[bin]! ** 2);
};
const near = (power: Float64Array, f: number, width = 50): number => {
  const low = Math.floor((f * 2 ** (-width / 1200) * 32768) / SR); const high = Math.ceil((f * 2 ** (width / 1200) * 32768) / SR);
  let top = 1e-14; for (let bin = low; bin <= high; bin += 1) top = Math.max(top, power[bin]!); return top;
};
for (const { track, notes } of QUOTES.filter((item) => wanted.includes(item.track))) {
  console.log("曲", track);
  for (const note of [notes[0]!, notes[1]!, notes[3]!]) {
    const from = GRID.sample(note.step) + 480;
    const size = Math.min(8192, Math.max(2048, Math.round(GRID.sec(note.len) * SR * 0.85)));
    console.log(" ", noteName(note.midi), "1〜6倍音の強さ(dB)");
    for (const [name, audio] of files) {
      const power = spectrum(audio, from, size);
      const levels = [1, 2, 3, 4, 5, 6].map((partial) => 10 * Math.log10(near(power, hz(note.midi) * partial)));
      if (Math.max(...levels) > 0) console.log("   ", name.padEnd(14), levels.map((level) => level.toFixed(0).padStart(5)).join(""));
    }
  }
}
