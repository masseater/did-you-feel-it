import { loudness, bandLevels, correlation, createGrid, barsOf, STEPS_PER_BAR, readAudio } from "../../../../common/src/index.ts";
const song = (await import("../song.ts")).default as any;
const grid = createGrid(song.bpm, barsOf(song.sections), song.tailSec);
const a = readAudio(process.argv[2] ?? new URL("../../.cache/draft.wav", import.meta.url).pathname);
const secs = song.sections as Array<{ name: string; bar: number; bars: number }>;
for (const s of secs) {
  const from = grid.sample(s.bar * STEPS_PER_BAR), to = Math.min(a.left.length, grid.sample((s.bar + s.bars) * STEPS_PER_BAR));
  const cut = { left: a.left.subarray(from, to), right: a.right.subarray(from, to) };
  console.log(s.name.padEnd(9), String(s.bar).padStart(4), loudness(cut).integrated.toFixed(1).padStart(6), "corr", correlation(cut).toFixed(2), Object.entries(bandLevels(cut)).map(([k, v]) => k + " " + v.toFixed(0)).join(" "));
}
