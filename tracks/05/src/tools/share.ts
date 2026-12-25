import { readdirSync } from "node:fs";
import { BANDS, readAudio, SR, type Stereo } from "../../../../common/src/index.ts";
import { GRID, PLAN } from "../plan.ts";
import { powerSpectrum } from "../../../../common/src/fft.ts";

const [dir, ...wanted] = process.argv.slice(2);
const files = readdirSync(dir!).filter((name) => name.endsWith(".wav"));
const size = 16384;
const sections = PLAN.filter((section) => wanted.length === 0 || wanted.includes(section.name));
const powers = (audio: Stereo, from: number, to: number): number[] => {
  const spectra = [powerSpectrum(audio.left, size, from, to), powerSpectrum(audio.right, size, from, to)];
  return BANDS.map(([, low, high]) => {
    let power = 0;
    for (const spectrum of spectra) for (let index = Math.ceil((low * size) / SR); index < (high * size) / SR; index += 1) power += spectrum[index]!;
    return power;
  });
};
const table = new Map<string, Array<{ name: string; values: number[] }>>();
for (const file of files) {
  const audio = readAudio(dir + "/" + file);
  for (const section of sections) {
    const values = powers(audio, GRID.sample(section.bar * 16), GRID.sample((section.bar + section.bars) * 16));
    const rows = table.get(section.name) ?? [];
    rows.push({ name: file.replace(".wav", ""), values });
    table.set(section.name, rows);
  }
}
for (const [section, rows] of table) {
  const total = BANDS.map((_, band) => rows.reduce((sum, row) => sum + row.values[band]!, 0));
  console.log(section.padEnd(10) + BANDS.map(([name]) => name.padStart(9)).join("") + "   (各帯域に占める割合 %)");
  for (const row of rows) {
    const cells = row.values.map((value, band) => (100 * value) / total[band]!);
    if (cells.every((value) => value < 3)) continue;
    console.log("  " + row.name.padEnd(8) + cells.map((value) => value.toFixed(0).padStart(9)).join(""));
  }
}
