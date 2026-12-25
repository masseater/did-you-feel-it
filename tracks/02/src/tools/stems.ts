import { closeSync, fstatSync, openSync, readdirSync, readSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bandLevels, correlation, loudness, peakOf, toDb, type Stereo } from "../../../../common/src/index.ts";
import { at } from "../../../../common/src/score.ts";
import { grid } from "../plan.ts";

const CACHE = fileURLToPath(new URL("../../.cache/", import.meta.url));

export const readRange = (path: string, from: number, to: number): Stereo => {
  const file = openSync(path, "r");
  const half = fstatSync(file).size / 2;
  const read = (offset: number): Float32Array => {
    const bytes = Buffer.alloc((to - from) * 4);
    readSync(file, bytes, 0, bytes.length, offset + from * 4);
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  };
  const audio = { left: read(0), right: read(half) };
  closeSync(file);
  return audio;
};

if (import.meta.main) {
const [kind = "stem", fromBar = "36", toBar = "44", only] = process.argv.slice(2);
const kinds = kind === "stem" ? ["stem", "return"] : [kind];
for (const folder of kinds) {
  for (const file of readdirSync(CACHE + folder).toSorted()) {
    if (only !== undefined && !only.split(",").includes(file.replace(".f32", ""))) continue;
    const audio = readRange(CACHE + folder + "/" + file, grid.sample(at(Number(fromBar))), grid.sample(at(Number(toBar))));
    const peak = toDb(peakOf(audio));
    if (peak < -70) continue;
    console.log(
      [
        file.replace(".f32", "").padEnd(10),
        loudness(audio).integrated.toFixed(1).padStart(6) + " LUFS",
        peak.toFixed(1).padStart(6) + " dBFS",
        correlation(audio).toFixed(2).padStart(6),
        ...Object.entries(bandLevels(audio)).map(([name, value]) => name + value.toFixed(0).padStart(4)),
      ].join("  "),
    );
  }
}
}
