import { createGrid, highpass, readRaw, SR, toMono, type Hit } from "../../../../common/src/index.ts";
import song from "../song.ts";

const root = new URL("../../.cache/part/", import.meta.url).pathname;
const grid = createGrid(song.bpm, 204, 6);
const HOP = 12;

const landings = (name: string): Array<{ sec: number; offMs: number }> => {
  const swell = name === "mkayamba";
  const mono = highpass(toMono(readRaw(root + name + ".f32")), swell ? 1400 : 500, 12);
  const steps = [...new Set((song.parts[name]!.events as readonly Hit[]).map((event) => event.step))].toSorted((first, second) => first - second);
  const width = swell ? 48 : 4;
  return steps.map((step, index) => {
    const at = grid.sec(step);
    const before = index === 0 ? 1 : at - grid.sec(steps[index - 1]!);
    const after = index === steps.length - 1 ? 1 : grid.sec(steps[index + 1]!) - at;
    const from = Math.round((at - Math.min(0.045, before * 0.45)) * SR);
    const to = Math.round((at + Math.min(0.06, after * 0.45)) * SR);
    const levels = Array.from({ length: Math.ceil((to - from) / HOP) }, (_, cell) => {
      let total = 0;
      for (let place = 0; place < width * HOP; place += 1) total += (mono[from + cell * HOP + place] ?? 0) ** 2;
      return Math.sqrt(total);
    });
    const peak = Math.max(...levels);
    const top = levels.indexOf(peak);
    const floor = Math.min(...levels.slice(0, top + 1));
    const base = levels.lastIndexOf(floor, top);
    const found = levels.findIndex((level, cell) => cell >= base && level >= floor + (peak - floor) * (swell ? 0.72 : 0.3));
    return { sec: at, offMs: ((from + (found + width / 2) * HOP) / SR - at) * 1000 };
  });
};

const names = process.argv[2]?.split(",") ?? ["kick", "snare", "stick", "ghost", "tom", "hat", "openHat", "ride", "mkayamba", "sticksLead", "msindrio", "fumba", "dori", "foot", "knock"];
for (const name of names) {
  const rows = landings(name);
  const sorted = rows.map((row) => row.offMs).toSorted((first, second) => first - second);
  const at = (share: number): number => sorted[Math.round((sorted.length - 1) * share)]!;
  const far = rows.filter((row) => Math.abs(row.offMs - at(0.5)) > 10);
  console.log(name.padEnd(11), String(rows.length).padStart(5) + " 打", "中央値 " + at(0.5).toFixed(1) + " ms", "5〜95% " + at(0.05).toFixed(1) + "〜" + at(0.95).toFixed(1) + " ms", "10 ms を超えるずれ " + String(far.length), far.slice(0, 6).map((row) => row.sec.toFixed(2) + " 秒 " + row.offMs.toFixed(0) + " ms").join("、"));
}
