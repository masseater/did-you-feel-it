import { readdirSync } from "node:fs";
import { loudness, bandLevels, correlation, createGrid, barsOf, STEPS_PER_BAR } from "../../../../common/src/index.ts";
import { readRaw } from "../../../../common/src/wav.ts";
const song = (await import("../song.ts")).default as any;
const grid = createGrid(song.bpm, barsOf(song.sections), song.tailSec);
const cache = new URL("../../.cache/", import.meta.url).pathname;
const kind = process.argv[2] ?? "stem";
const secs = song.sections as Array<{ name: string; bar: number; bars: number }>;
console.log(" ".repeat(14) + secs.map((s) => s.name.slice(0, 6).padStart(7)).join(""));
const only = process.argv.slice(3);
for (const f of readdirSync(cache + kind).filter((n) => n.endsWith(".f32") && (only.length === 0 || only.includes(n.replace(".f32", ""))))) {
  const a = readRaw(cache + kind + "/" + f);
  const row = secs.map((s) => {
    const from = grid.sample(s.bar * STEPS_PER_BAR), to = grid.sample((s.bar + s.bars) * STEPS_PER_BAR);
    const l = loudness({ left: a.left.subarray(from, to), right: a.right.subarray(from, to) }).integrated;
    return (l < -65 || !Number.isFinite(l) ? "·" : l.toFixed(0)).padStart(7);
  });
  console.log(f.replace(".f32", "").padEnd(14) + row.join(""));
}
