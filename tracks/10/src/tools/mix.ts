import { bandLevels, db, loudness, peakOf, scale, STEPS_PER_BAR, toDb, type Stereo } from "../../../../common/src/index.ts";
import { readRaw } from "../../../../common/src/wav.ts";
import { grid } from "../plan.ts";
import song from "../song.ts";

const cache = new URL("../../.cache/", import.meta.url).pathname;
const [bars = "40-44,48-56,64-72,88-100,124-132,140-148,169-176,184-192", moves = ""] = process.argv.slice(2);
const wanted = bars.split(",").map((span) => span.split("-").map(Number) as [number, number]);
const gains = new Map(moves.split(",").filter((move) => move !== "").map((move) => {
  const [name, value] = move.split("=");
  return [name!, db(Number(value))] as const;
}));
const names = [...Object.keys(song.stems).map((name) => ["stem", name] as const), ...Object.keys(song.returns ?? {}).map((name) => ["return", name] as const)];
const audio = names.map(([kind, name]) => [name, readRaw(cache + kind + "/" + name + ".f32")] as const);
const pad = (value: number, digits: number, width: number): string => value.toFixed(digits).padStart(width);
for (const [from, to] of wanted) {
  const start = grid.sample(from * STEPS_PER_BAR);
  const stop = grid.sample(to * STEPS_PER_BAR);
  console.log("bars " + from + "-" + to);
  const total: Stereo = { left: new Float32Array(stop - start), right: new Float32Array(stop - start) };
  const rows = audio.map(([name, source]) => {
    const piece = scale({ left: source.left.subarray(start, stop), right: source.right.subarray(start, stop) }, gains.get(name) ?? 1);
    for (let index = 0; index < total.left.length; index += 1) {
      total.left[index]! += piece.left[index]!;
      total.right[index]! += piece.right[index]!;
    }
    return [name, piece] as const;
  });
  const whole = loudness(total).integrated;
  for (const [name, piece] of rows) {
    const level = loudness(piece).integrated;
    if (level < -60) continue;
    console.log("  " + name.padEnd(8) + pad(level, 1, 7) + " LUFS  対全体 " + pad(level - whole, 1, 6) + "  peak " + pad(toDb(peakOf(piece)), 1, 6) + "  " + Object.values(bandLevels(piece)).map((value) => pad(value, 0, 4)).join(""));
  }
  console.log("  " + "SUM".padEnd(8) + pad(whole, 1, 7) + " LUFS                 peak " + pad(toDb(peakOf(total)), 1, 6) + "  " + Object.values(bandLevels(total)).map((value) => pad(value, 1, 6)).join(""));
}
