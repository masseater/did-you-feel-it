import { join } from "node:path";
import { barsOf, createGrid, lengthOf, mixInto, peakOf, random, stereo, toDb, toStereo, writeRaw } from "../../../common/src/index.ts";

const song = (await import("../src/song.ts")).default;
const grid = createGrid(song.bpm, barsOf(song.sections), song.tailSec ?? 4);
for (const name of process.argv.slice(2)) {
  const part = song.parts[name];
  if (part === undefined) throw new Error("パートがありません: " + name);
  const started = performance.now();
  const audio = toStereo(part.render({ name, grid, sections: song.sections, length: grid.length, random: (seed: string) => random(String(song.track) + "/" + name + "/" + seed) }));
  const fitted = lengthOf(audio) === grid.length ? audio : stereo(grid.length);
  if (fitted !== audio) mixInto(fitted, audio, 0);
  writeRaw(join(import.meta.dirname, "../.cache/part", name + ".f32"), fitted);
  console.log(name.padEnd(12), ((performance.now() - started) / 1000).toFixed(1) + " s", toDb(peakOf(fitted)).toFixed(1) + " dBFS");
}
