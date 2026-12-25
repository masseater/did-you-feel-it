import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
import { fft, hann, hz, noteName, readAudio, readRaw, SR, toMono } from "../../../../common/src/index.ts";
import { GRID } from "../plan.ts";
import { QUOTES } from "../music.ts";
import { quoteFile } from "../quotes.ts";
const root = fileURLToPath(new URL("../../.cache/", import.meta.url));
const quotes = toMono(readRaw(root + "stem/quotes.f32"));
const others = new Float32Array(quotes.length);
const mix = new Float32Array(quotes.length);
for (const kind of ["stem", "return"]) for (const name of readdirSync(root + kind)) {
  const audio = toMono(readRaw(root + kind + "/" + name));
  for (let index = 0; index < mix.length; index += 1) { mix[index]! += audio[index]!; if (kind === "stem" && name !== "quotes.f32") others[index]! += audio[index]!; }
}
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
const pitchOf = (power: Float64Array, low: number, high: number): number => {
  let best = 0; let found = 0;
  for (let midi = low; midi <= high; midi += 0.1) {
    const f = hz(midi); let score = 0;
    for (let partial = 1; partial <= 8 && f * partial < 9000; partial += 1) score += Math.sqrt(near(power, f * partial, 20)) / partial ** 0.6;
    const half = Math.sqrt(near(power, f / 2, 20)) + Math.sqrt(near(power, f * 1.5, 20));
    score -= half * 0.6;
    if (score > best) { best = score; found = midi; }
  }
  return found;
};
const dB = (value: number): string => (10 * Math.log10(value)).toFixed(0).padStart(4);
for (const { track, step, notes } of QUOTES) {
  const dry = toMono(readAudio(quoteFile(track)));
  const lines = notes.map((note) => {
    const from = GRID.sample(note.step) + 480;
    const size = Math.min(8192, Math.max(2048, Math.round(GRID.sec(note.len) * SR * 0.85)));
    const own = spectrum(quotes, from, size); const rest = spectrum(others, from, size); const all = spectrum(mix, from, size);
    const local = from - GRID.sample(step) + Math.round(0.1 * SR);
    const alone = spectrum(dry, local, size);
    const margins = [1, 2, 3, 4, 5, 6].map((partial) => near(own, hz(note.midi) * partial) / near(rest, hz(note.midi) * partial));
    const wins = margins.filter((value) => value > 2).length;
    return { note, wins, margins, alone: pitchOf(alone, note.midi - 9, note.midi + 9), heard: pitchOf(all, note.midi - 9, note.midi + 9) };
  });
  console.log(String(track).padStart(2, "0"), "小節", (step / 16).toFixed(0), lines.map(({ note, wins, margins, alone, heard }) => noteName(note.midi).padEnd(3) + " 素材" + (alone - note.midi).toFixed(1) + " 混ぜ" + (heard - note.midi).toFixed(1) + " [" + margins.map(dB).join("") + " ]" + wins).join(" | "));
}
