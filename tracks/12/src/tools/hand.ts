import { readFileSync } from "node:fs";
import { at, readWav, rmsDb, toDb, type Grid, type Stereo } from "../../../../common/src/index.ts";
import { fillHeard, needleHeard } from "../../../../common/src/hand-heard.ts";
import { GRID } from "../plan.ts";
import { AFTERSHOCKS, FILL, FILL_BELL, FILL_KICK, FILL_ORGAN } from "../music.ts";
const tag = process.argv[2] ?? "preview";
const cache = "/dev/shm/t12-" + tag;
const range = JSON.parse(readFileSync(cache + "/range.json", "utf8")) as { from: number; to: number };
const master = readWav(cache + "/mix.wav");
const zero = GRID.sample(at(range.from));
const grid = { ...GRID, sample: (step: number) => GRID.sample(step) - zero, sec: (step: number) => GRID.sec(step) - zero / 48000 } as Grid;
const local = { ...grid, sec: (step: number) => GRID.sec(step) - zero / 48000 } as Grid;
const firsts = new Map<number, number>();
for (const list of [FILL, FILL_KICK, FILL_BELL, FILL_ORGAN, AFTERSHOCKS]) {
  const steps = [...new Set(list.map((event) => event.step))].toSorted((a, b) => a - b);
  for (let index = 0; index + 5 < steps.length; index += 1) {
    const unit = steps[index + 1]! - steps[index]!;
    if ([1, 1, 2, 3, 4].every((gap, place) => Math.abs(steps[index + place + 1]! - steps[index + place]! - gap * unit) < 0.01)) firsts.set(steps[index]!, unit);
  }
}
for (const [step, unit] of [...firsts].toSorted((a, b) => a[0] - b[0])) {
  if (step < at(range.from) || step + 17 * unit > at(range.to)) continue;
  const { hits, clear } = fillHeard(master, local, step, unit);
  console.log("フィル", (step / 16).toFixed(1), "速さ", unit, "聞こえる", hits + "/6", "はっきり", clear.toFixed(2), hits >= 5 && clear >= 1.2 ? "○" : "×");
}
const peak = (audio: Stereo, a: number, b: number): number => { let top = 0; for (let i = a; i < b; i += 1) top = Math.max(top, Math.abs(audio.left[i] ?? 0), Math.abs(audio.right[i] ?? 0)); return toDb(top); };
for (const bar of [32, 48, 104, 120, 136]) {
  if (bar < range.from || bar + 4 > range.to) continue;
  const drop = at(bar);
  const hit = rmsDb(master, grid.sample(drop), grid.sample(drop + 1.4));
  const after = rmsDb(master, grid.sample(drop + 2.3), grid.sample(drop + 3.8));
  console.log("穴", bar, "一撃との差", (hit - after).toFixed(1), "dB  針", needleHeard(master, grid, drop).toFixed(1), "dB  頂点", peak(master, grid.sample(drop + 2.3), grid.sample(drop + 3.8)).toFixed(1));
}
