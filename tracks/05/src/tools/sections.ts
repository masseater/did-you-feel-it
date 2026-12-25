import { bandLevels, loudness, readAudio } from "../../../../common/src/index.ts";
import { GRID, PLAN } from "../plan.ts";

const audio = readAudio(process.argv[2]!);
const cell = Number(process.argv[3] ?? 0);
const names = ["sub", "bass", "lowMid", "mid", "highMid", "presence", "air"] as const;
const market = [-3.5, -6.5, -9.6, -11.2, -13.7, -15.9, -16.1];
console.log("区間".padEnd(10), "LUFS".padStart(7), names.map((name) => name.padStart(9)).join(""));
console.log("市販の中央値".padEnd(4), "".padStart(7), market.map((value) => value.toFixed(1).padStart(9)).join(""));
for (const section of PLAN) {
  const width = cell > 0 ? cell : section.bars;
  for (let bar = section.bar; bar < section.bar + section.bars; bar += width) {
    const from = GRID.sample(bar * 16);
    const to = GRID.sample((bar + width) * 16);
    const cut = { left: audio.left.slice(from, to), right: audio.right.slice(from, to) };
    const bands = bandLevels(audio, from, to) as Record<string, number>;
    console.log((section.name + " " + bar).padEnd(12), loudness(cut).integrated.toFixed(1).padStart(7), names.map((name) => bands[name]!.toFixed(1).padStart(9)).join(""));
  }
}
