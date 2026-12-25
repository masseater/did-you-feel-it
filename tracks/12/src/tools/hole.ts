import { readFileSync, readdirSync } from "node:fs";
import { at, readRaw, rmsDb } from "../../../../common/src/index.ts";
import { GRID } from "../plan.ts";
import { windowOf } from "../time.ts";
const tag = process.argv[2] ?? "a";
const bar = Number(process.argv[3] ?? "32");
const cache = "/dev/shm/t12-" + tag;
const { from, to } = JSON.parse(readFileSync(cache + "/range.json", "utf8")) as { from: number; to: number };
const grid = windowOf(GRID, [from - Math.min(2, from), to], 1);
for (const name of readdirSync(cache).filter((file) => /^(stem|return)-/u.test(file))) {
  const audio = readRaw(cache + "/" + name);
  const cell = (a: number, b: number): string => rmsDb(audio, grid.sample(at(bar) + a), grid.sample(at(bar) + b)).toFixed(1).padStart(8);
  console.log(name.padEnd(18), cell(-4, 0), cell(0, 1.4), cell(1.6, 2.3), cell(2.3, 3.0), cell(3.0, 3.8), cell(4, 6));
}
