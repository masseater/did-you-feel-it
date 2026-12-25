import { readdirSync } from "node:fs";
import { bandLevels, createGrid, barsOf, STEPS_PER_BAR, mixInto, stereo, rmsDb, highpass, lowpass } from "../../../../common/src/index.ts";
import { readRaw } from "../../../../common/src/wav.ts";
const song = (await import("../song.ts")).default as any;
const grid = createGrid(song.bpm, barsOf(song.sections), song.tailSec);
const cache = new URL("../../.cache/", import.meta.url).pathname;
const fore = (process.argv[2] ?? "voice").split(",");
const rest = stereo(grid.length), front = stereo(grid.length);
for (const kind of ["stem", "return"]) for (const f of readdirSync(cache + kind)) {
  const name = f.replace(".f32", "");
  if (kind === "stem" && song.stems[name] === undefined) continue;
  mixInto(kind === "stem" && fore.includes(name) ? front : rest, readRaw(cache + kind + "/" + f), 0);
}
const edges = [150, 300, 600, 1200, 2400, 4800, 9600];
console.log("section   " + edges.slice(0, -1).map((e, i) => (e + "-" + edges[i + 1]).padStart(11)).join("") + "   300-4800");
const cutBand = (a: any, lo: number, hi: number) => highpass(lowpass(a, hi, 24), lo, 24);
const bands = edges.slice(0, -1).map((lo, i) => [cutBand(front, lo, edges[i + 1]!), cutBand(rest, lo, edges[i + 1]!)] as const);
const wide = [cutBand(front, 300, 4800), cutBand(rest, 300, 4800)] as const;
for (const s of song.sections) {
  const from = grid.sample(s.bar * STEPS_PER_BAR), to = Math.min(grid.length, grid.sample((s.bar + s.bars) * STEPS_PER_BAR));
  const row = [...bands, wide].map(([f, r]) => (rmsDb(f, from, to) - rmsDb(r, from, to)).toFixed(1).padStart(11)).join("");
  console.log(s.name.padEnd(10) + row);
}
