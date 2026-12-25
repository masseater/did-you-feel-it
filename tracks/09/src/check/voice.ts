import { readdirSync } from "node:fs";
import { createGrid, highpass, lowpass, readRaw, SR, type Stereo } from "../../../../common/src/index.ts";
import { BPM, WORDS } from "../music.ts";

const root = new URL("../../.cache/stem/", import.meta.url).pathname;
const grid = createGrid(BPM, 204, 6);
const speech = (audio: Stereo): Stereo => lowpass(highpass(audio, 400, 24), 4500, 24);
const energy = (audio: Stereo, from: number, to: number): number => {
  let total = 0;
  for (let index = from; index < to; index += 1) total += audio.left[index]! ** 2 + audio.right[index]! ** 2;
  return total / (2 * (to - from));
};

const voice = readRaw(root + "voice.f32");
const others: Stereo = { left: new Float32Array(voice.left.length), right: new Float32Array(voice.left.length) };
for (const file of readdirSync(root).filter((name) => name !== "voice.f32")) {
  const audio = readRaw(root + file);
  for (let index = 0; index < voice.left.length; index += 1) {
    others.left[index]! += audio.left[index]!;
    others.right[index]! += audio.right[index]!;
  }
}
const [near, far] = [speech(voice), speech(others)];
console.log("声とほかの音の差（400〜4,500 Hz、20 ms ごとの中央値）");
for (const { step, text } of WORDS) {
  const from = grid.sample(step);
  const cells = Array.from({ length: 160 }, (_, cell) => from + cell * 960)
    .filter((at) => at + 960 < voice.left.length && energy(near, at, at + 960) > 3e-6)
    .map((at) => 10 * Math.log10(energy(near, at, at + 960) / (energy(far, at, at + 960) + 1e-12)))
    .toSorted((first, second) => first - second);
  console.log((from / SR).toFixed(2).padStart(7) + " 秒", text.padEnd(38), cells[Math.floor(cells.length / 2)]!.toFixed(1).padStart(5) + " dB");
}
