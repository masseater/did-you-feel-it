import { eq, highpass, readAudio, createGrid, barsOf, rmsDb } from "../../../../common/src/index.ts";
const song = (await import("../song.ts")).default as any;
const grid = createGrid(song.bpm, barsOf(song.sections), song.tailSec);
const file = process.argv[2] ?? new URL("../../.cache/draft.wav", import.meta.url).pathname;
const a = eq(highpass(readAudio(file), 38, 12), [{ kind: "highShelf", hz: 1500, db: 4 }]);
for (const s of song.sections) {
  const row: string[] = [];
  for (let b = s.bar; b < s.bar + s.bars; b += 1) row.push((rmsDb(a, grid.sample(b * 16), grid.sample(b * 16 + 16)) - 0.7 + 3).toFixed(0).padStart(4));
  console.log(s.name.padEnd(9), String(s.bar).padStart(3), row.join(""));
}
const from = grid.sample(182 * 16);
const tail: string[] = [];
for (let t = 0; t < 8; t += 1) tail.push(rmsDb(a, from + t * 24000, Math.min(a.left.length, from + (t + 1) * 24000)).toFixed(0));
console.log("tail 0.5s cells", tail.join(" "));
