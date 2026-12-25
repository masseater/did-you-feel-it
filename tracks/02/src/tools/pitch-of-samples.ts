import { readdirSync } from "node:fs";
import { lengthOf, loudness, noteName, sample, seconds, slice, SR, toMono } from "../../../../common/src/index.ts";
import { SAMPLES } from "../plan.ts";

const periodOf = (mono: Float32Array, from: number, lowHz: number, highHz: number): number => {
  const size = 9600;
  const best = { lag: 0, score: 0 };
  const scoreAt = (lag: number): number => {
    let cross = 0;
    let first = 1e-12;
    let second = 1e-12;
    for (let index = 0; index < size; index += 1) {
      const a = mono[from + index]!;
      const b = mono[from + index + lag]!;
      cross += a * b;
      first += a * a;
      second += b * b;
    }
    return cross / Math.sqrt(first * second);
  };
  const scores: number[] = [];
  const low = Math.floor(SR / highHz);
  const high = Math.ceil(SR / lowHz);
  for (let lag = low; lag <= high; lag += 1) scores.push(scoreAt(lag));
  const top = Math.max(...scores);
  for (let index = 1; index < scores.length - 1; index += 1) {
    if (scores[index]! > top - 0.03 && scores[index]! >= scores[index - 1]! && scores[index]! >= scores[index + 1]!) {
      const shift = (0.5 * (scores[index - 1]! - scores[index + 1]!)) / (scores[index - 1]! - 2 * scores[index]! + scores[index + 1]!);
      best.lag = low + index + shift;
      best.score = scores[index]!;
      break;
    }
  }
  return SR / best.lag;
};

for (const folder of process.argv.slice(2)) {
  for (const file of readdirSync(SAMPLES + folder).toSorted()) {
    const audio = sample(SAMPLES + folder + "/" + file);
    const mono = toMono(audio);
    const middle = [0.5, 0.9, 1.3].map((sec) => periodOf(mono, seconds(sec), 60, 1700)).toSorted((a, b) => a - b)[1]!;
    const midi = 69 + 12 * Math.log2(middle / 440);
    console.log(
      (folder + "/" + file).padEnd(28),
      (lengthOf(audio) / SR).toFixed(1).padStart(5) + " s",
      middle.toFixed(1).padStart(8) + " Hz",
      noteName(midi).padEnd(4),
      midi.toFixed(2),
      loudness(slice(audio, 0, seconds(3))).integrated.toFixed(1) + " LUFS",
    );
  }
}
