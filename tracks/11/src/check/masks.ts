import { parseArgs } from "node:util";
import { fft, hann, SR, type Stereo } from "../../../../common/src/index.ts";
import { leadPhones } from "../parts/voice.ts";
import song from "../song.ts";
import { mixed, partOf } from "./passage.ts";

const SIZE = 1024;
const HOP = 240;
const CENTRES = [160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000];
const WEIGHTS = [0.0083, 0.0095, 0.015, 0.0289, 0.044, 0.0578, 0.0653, 0.0711, 0.0818, 0.0844, 0.0882, 0.0898, 0.0868, 0.0844, 0.0771, 0.0527, 0.0364, 0.0185];
const TOTAL = WEIGHTS.reduce((sum, weight) => sum + weight, 0);

const bandsOf = (audio: Stereo): Float64Array[] => {
  const window = hann(SIZE);
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  return Array.from({ length: Math.floor(audio.left.length / HOP) }, (_, frame) => {
    const row = new Float64Array(CENTRES.length);
    for (const channel of [audio.left, audio.right]) {
      for (let index = 0; index < SIZE; index += 1) {
        real[index] = (channel[frame * HOP - SIZE / 2 + index] ?? 0) * window[index]!;
        imaginary[index] = 0;
      }
      fft(real, imaginary);
      CENTRES.forEach((centre, band) => {
        const from = (centre * 2 ** (-1 / 6) * SIZE) / SR;
        const to = (centre * 2 ** (1 / 6) * SIZE) / SR;
        for (let bin = Math.floor(from); bin <= Math.ceil(to); bin += 1) row[band]! += Math.max(0, Math.min(bin + 0.5, to) - Math.max(bin - 0.5, from)) * (real[bin]! ** 2 + imaginary[bin]! ** 2);
      });
    }
    return row;
  });
};

const heard = (voice: Float64Array, noise: Float64Array): number =>
  WEIGHTS.reduce((sum, weight, band) => sum + weight * Math.min(1, Math.max(0, (10 * Math.log10((voice[band]! + 1e-9) / (noise[band]! + 1e-9)) + 15) / 30)), 0) / TOTAL;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { fresh: { type: "string", default: "" }, open: { type: "string", default: "" } } });
const opened = values.open.split(",");
for (const span of positionals) {
  const [from = 0, to = 0] = span.split("-").map(Number);
  const { grid, stems, returns } = mixed(Math.max(0, from - 3), to + 1, values.fresh.split(","));
  const inside = Object.entries(song.parts).filter(([, { stem }]) => opened.includes(stem)).map(([name, { stem }]) => [stem + "/" + name, partOf(name, grid)] as const);
  const spectra = new Map([...[...stems, ...returns].filter(([name]) => !opened.includes(name)), ...inside].map(([name, audio]) => [name, bandsOf(audio)] as const));
  const voice = spectra.get("voice")!;
  spectra.delete("voice");
  const phones = leadPhones().filter(({ ph, at }) => at >= from * grid.barSec - 0.12 && at < to * grid.barSec - 0.03 && !["SP", "AP", "cl"].includes(ph));
  for (const { ph, at, dur } of phones) {
    const first = Math.max(0, Math.round(((at + grid.sec(0)) * SR) / HOP));
    const frames = Array.from({ length: Math.max(1, Math.round((dur * SR) / HOP)) }, (_, index) => first + index).filter((frame) => frame < voice.length);
    const masked = [...spectra].map(([name, own]) => {
      const gain = frames.reduce((sum, frame) => {
        const all = new Float64Array(CENTRES.length);
        for (const rows of spectra.values()) rows[frame]!.forEach((value, band) => (all[band]! += value));
        return sum + heard(voice[frame]!, all.map((value, band) => Math.max(0, value - own[frame]![band]!))) - heard(voice[frame]!, all);
      }, 0);
      return [name, gain / frames.length] as const;
    });
    const step = grid.stepOf(at + grid.sec(0));
    const top = masked.filter(([, gain]) => gain > 0.012).toSorted((one, two) => two[1] - one[1]).slice(0, 6);
    console.log((String(Math.floor(step / 16)) + "." + (step % 16).toFixed(1)).padEnd(9) + ph.padEnd(8) + top.map(([name, gain]) => name + " " + gain.toFixed(2)).join("  "));
  }
}
