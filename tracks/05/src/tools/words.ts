import { readdirSync } from "node:fs";
import { readAudio, SR, toMono } from "../../../../common/src/index.ts";
import { powerSpectrum } from "../../../../common/src/fft.ts";
import { GRID } from "../plan.ts";
import { voiceHits } from "../voice.ts";

const dir = process.argv[2]!;
const wanted = process.argv.slice(3);
const files = readdirSync(dir).filter((name) => name.endsWith(".wav"));
const hits = voiceHits.map((hit, index, all) => ({ tag: hit.tag!, from: hit.step * GRID.stepSec, to: Math.min(hit.step * GRID.stepSec + 0.32, (all[index + 1]?.step ?? hit.step + 6) * GRID.stepSec) }));
const picked = hits.filter(({ tag }) => wanted.length === 0 || wanted.includes(tag));
const table = new Map<string, number[]>();
for (const file of files) {
  const audio = toMono(readAudio(dir + "/" + file));
  table.set(
    file.replace(".wav", ""),
    picked.map(({ from, to }) => {
      const spectrum = powerSpectrum(audio, 2048, Math.round(from * SR), Math.round(Math.max(to, from + 0.09) * SR));
      let power = 0;
      for (let index = Math.ceil((500 * 2048) / SR); index < (4000 * 2048) / SR; index += 1) power += spectrum[index]!;
      return 10 * Math.log10(power + 1e-20);
    }),
  );
}
console.log("500〜4000 Hz".padEnd(12), picked.map(({ tag }) => tag.slice(0, 7).padStart(8)).join(""));
const voice = table.get("voice")!;
for (const [name, values] of table) {
  if (name === "voice") continue;
  if (values.every((value, index) => value < voice[index]! - 24)) continue;
  console.log(name.padEnd(12), values.map((value, index) => (value - voice[index]!).toFixed(0).padStart(8)).join(""));
}
const total = picked.map((_, index) => {
  let power = 0;
  for (const [name, values] of table) if (name !== "voice") power += 10 ** (values[index]! / 10);
  return voice[index]! - 10 * Math.log10(power);
});
console.log("声−ほか".padEnd(9), total.map((value) => value.toFixed(0).padStart(8)).join(""));
