import { basename } from "node:path";
import { BANDS, fft, highpass, loudness, lowpass, readAudio, scale, seconds, slice, SR, toDb, toMono, type Stereo } from "../../../../common/src/index.ts";

const SIZE = 4096;
const window = Float64Array.from({ length: SIZE }, (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / SIZE));
const windowPower = window.reduce((total, value) => total + value * value, 0);

const bandsAt = (audio: Stereo, center: number): number[] => {
  const powers = BANDS.map(() => 0);
  for (const channel of [audio.left, audio.right]) {
    const real = new Float64Array(SIZE);
    const imaginary = new Float64Array(SIZE);
    for (let index = 0; index < SIZE; index += 1) real[index] = (channel[center - SIZE / 2 + index] ?? 0) * window[index]!;
    fft(real, imaginary);
    BANDS.forEach(([, low, high], band) => {
      for (let bin = Math.ceil((low * SIZE) / SR); bin < (high * SIZE) / SR; bin += 1) {
        powers[band]! += (2 * (real[bin]! ** 2 + imaginary[bin]! ** 2)) / (SIZE * windowPower) / 2;
      }
    });
  }
  return powers.map((power) => 10 * Math.log10(power + 1e-15));
};

const flux = (mono: Float32Array, hop: number): Float64Array => {
  const count = Math.floor(mono.length / hop);
  const energy = Float64Array.from({ length: count }, (_, cell) => {
    let total = 1e-9;
    for (let index = 0; index < hop; index += 1) total += mono[cell * hop + index]! ** 2;
    return Math.log(total);
  });
  return Float64Array.from({ length: count }, (_, cell) => (cell < 2 ? 0 : Math.max(0, energy[cell]! - energy[cell - 2]!)));
};

const median = (values: readonly number[]): number => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

const fold = (values: Float64Array, period: number): { phase: number; score: number } => {
  let best = { phase: 0, score: -1 };
  for (let phase = 0; phase < period; phase += 1) {
    let total = 0;
    let count = 0;
    for (let place = phase; place < values.length; place += period) {
      total += values[Math.round(place)] ?? 0;
      count += 1;
    }
    if (total / count > best.score) best = { phase, score: total / count };
  }
  return best;
};

const summary = (audio: Stereo): { bpm: number; snare: number[]; kick: number[]; between: number[] } => {
  const hop = 96;
  const mono = toMono(audio);
  const high = flux(highpass(mono, 1800, 24), hop);
  const low = flux(lowpass(highpass(mono, 70, 12), 220, 24), hop);
  let best = { bpm: 174, phase: 0, score: -1 };
  for (let bpm = 171; bpm <= 177; bpm += 0.05) {
    const found = fold(high, (120 / bpm) * (SR / hop));
    if (found.score > best.score) best = { bpm, ...found };
  }
  const period = (120 / best.bpm) * SR;
  const snareAt = best.phase * hop;
  const beat = period / 2;
  const kickPhase = ((snareAt + beat) % period) / hop;
  let kickShift = 0;
  let strongest = 0;
  for (let shift = -12; shift <= 12; shift += 1) {
    let total = 0;
    for (let place = kickPhase + shift; place < low.length; place += period / hop) total += low[Math.round(place)] ?? 0;
    if (total > strongest) {
      strongest = total;
      kickShift = shift;
    }
  }
  const collect = (start: number, offset: number): number[] => {
    const rows: number[][] = [];
    for (let place = start; place + SIZE < mono.length; place += period) if (place > SIZE) rows.push(bandsAt(audio, Math.round(place + offset)));
    return BANDS.map((_, band) => median(rows.map((row) => row[band]!)));
  };
  return {
    bpm: best.bpm,
    snare: collect(snareAt, seconds(0.028)),
    kick: collect((snareAt + beat) % period, seconds(0.028) + kickShift * hop * 0),
    between: collect((snareAt + beat * 0.5) % period, seconds(0.028)),
  };
};

const [rangeFrom, rangeTo, ...files] = process.argv.slice(2);
console.log("              " + BANDS.map(([name]) => name.padStart(9)).join(""));
const all: Array<{ snare: number[]; kick: number[]; between: number[] }> = [];
for (const file of files) {
  const whole = readAudio(file);
  const from = Number(rangeFrom);
  const to = Number(rangeTo);
  let audio = to > 0 ? slice(whole, seconds(from), seconds(to)) : whole;
  if (to <= 0) {
    const span = seconds(11.03);
    let best = { from: 0, lufs: -99 };
    for (let start = 0; start + span <= whole.left.length; start += seconds(1)) {
      const lufs = loudness(slice(whole, start, start + span)).integrated;
      if (lufs > best.lufs) best = { from: start, lufs };
    }
    audio = slice(whole, best.from, best.from + span);
  }
  const level = loudness(audio).integrated;
  const evened = scale(audio, 10 ** (-level / 20));
  const row = summary(evened);
  all.push(row);
  console.log(basename(file) + "  " + level.toFixed(1) + " LUFS  " + row.bpm.toFixed(2) + " BPM");
  for (const name of ["snare", "kick", "between"] as const) console.log("  " + name.padEnd(12) + row[name].map((value) => value.toFixed(1).padStart(9)).join(""));
}
if (all.length > 1) {
  console.log("中央値");
  for (const name of ["snare", "kick", "between"] as const) {
    console.log("  " + name.padEnd(12) + BANDS.map((_, band) => median(all.map((row) => row[name][band]!)).toFixed(1).padStart(9)).join(""));
  }
}
void toDb;
