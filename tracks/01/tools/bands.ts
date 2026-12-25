import { readdirSync } from "node:fs";
import { bandLevels, peakOf, readRaw, type Stereo } from "../../../common/src/index.ts";
import { plan } from "../src/form.ts";
import { barSample } from "../src/theory.ts";

const [kind = "stem", section = "drop1"] = process.argv.slice(2);
const place = plan.find((item) => item.name === section);
const [from, to] = place === undefined ? section.split("-").map(Number) : [place.bar, place.bar + place.bars];
const folder = new URL("../.cache/" + kind + "/", import.meta.url).pathname;
const rows: Array<{ name: string; power: Record<string, number> }> = [];
for (const file of readdirSync(folder).sort()) {
  const audio = readRaw(folder + file);
  const piece: Stereo = { left: audio.left.subarray(barSample(from!), barSample(to!)), right: audio.right.subarray(barSample(from!), barSample(to!)) };
  if (peakOf(piece) < 1e-4) continue;
  let total = 0;
  for (let index = 0; index < piece.left.length; index += 1) total += piece.left[index]! ** 2 + piece.right[index]! ** 2;
  const bands = bandLevels(piece);
  rows.push({ name: file.replace(".f32", ""), power: Object.fromEntries(Object.entries(bands).map(([band, value]) => [band, 10 ** (value / 10) * total])) });
}
const names = Object.keys(rows[0]!.power);
const sums = Object.fromEntries(names.map((band) => [band, rows.reduce((total, row) => total + row.power[band]!, 0)]));
const all = Object.values(sums).reduce((total, value) => total + value, 0);
console.log("帯域ごとの内訳（%）".padEnd(14), names.map((band) => band.padStart(9)).join(""));
for (const row of rows) console.log(row.name.padEnd(14), names.map((band) => ((row.power[band]! / sums[band]!) * 100).toFixed(1).padStart(9)).join(""));
console.log("合計 dB".padEnd(14), names.map((band) => (10 * Math.log10(sums[band]! / all)).toFixed(1).padStart(9)).join(""));
