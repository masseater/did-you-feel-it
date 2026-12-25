import { parseArgs } from "node:util";
import { loudness, peakOf, readAudio, readRaw, SR, toDb, type Stereo } from "../../../common/src/index.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { from: { type: "string", default: "0" }, to: { type: "string" }, step: { type: "string", default: "1" } } });
const path = positionals[0]!;
const audio = path.endsWith(".f32") ? readRaw(path) : readAudio(path);
const step = Number(values.step);
const from = Number(values.from);
const to = Number(values.to ?? audio.left.length / SR);
for (let sec = from; sec < to; sec += step) {
  const start = Math.round(sec * SR);
  const end = Math.min(audio.left.length, Math.round((sec + step) * SR));
  const piece: Stereo = { left: audio.left.subarray(start, end), right: audio.right.subarray(start, end) };
  let power = 0;
  for (let index = 0; index < piece.left.length; index += 1) power += (piece.left[index]! ** 2 + piece.right[index]! ** 2) / 2;
  const rms = 10 * Math.log10(power / Math.max(1, piece.left.length) + 1e-12);
  const lufs = step >= 0.4 ? loudness(piece).integrated.toFixed(1).padStart(7) : "";
  console.log(sec.toFixed(2).padStart(8), "RMS " + rms.toFixed(1).padStart(6), "peak " + toDb(peakOf(piece)).toFixed(1).padStart(6), lufs, "#".repeat(Math.max(0, Math.round((rms + 60) / 1.5))));
}
