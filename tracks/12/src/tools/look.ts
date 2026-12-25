import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bands, CENTERS, decode } from "./bands.ts";
import { PLAN, GRID } from "../plan.ts";
import { loudness } from "../../../../common/src/measure.ts";
import { readRaw } from "../../../../common/src/wav.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const REF = [-9.1, -4.8, -9.5, -10.4, -10.2, -12.3, -14.9, -17.5, -17.1, -24.5];
const file = process.argv[2] ?? ROOT + "out/draft.mp3";
const mode = process.argv[3] ?? "sections";

const show = (values: readonly number[]): string => values.map((value) => value.toFixed(1).padStart(6)).join("");

if (mode === "sections") {
  const { l, r } = decode(file);
  console.log("区間".padEnd(12), "LUFS".padStart(6), "|", CENTERS.map((c) => String(c).padStart(6)).join(""), "| 広がり");
  console.log("参照".padEnd(12), "  -8.4", "|", show(REF));
  for (const section of PLAN) {
    const from = GRID.sample(section.bar * 16);
    const to = Math.min(l.length, GRID.sample((section.bar + section.bars) * 16));
    const cut = { left: l.slice(from, to), right: r.slice(from, to) };
    const b = bands(cut.left, cut.right);
    console.log(section.name.padEnd(12), loudness(cut).integrated.toFixed(1).padStart(6), "|", show(b.level), "|", b.width.map((x) => x.toFixed(0).padStart(4)).join(""));
  }
}

if (mode === "stems") {
  const names = process.argv[4]?.split(",");
  const wanted = names ?? ["theme", "drop1a", "hollow", "break", "drop2a", "drop2c", "chord"];
  const kinds = ["stem", "return"].filter((kind) => existsSync(ROOT + ".cache/" + kind));
  console.log("".padEnd(16), wanted.map((name) => name.padStart(9)).join(""));
  for (const kind of kinds) {
    for (const entry of readdirSync(ROOT + ".cache/" + kind)) {
      const audio = readRaw(ROOT + ".cache/" + kind + "/" + entry);
      const cells = wanted.map((name) => {
        const section = PLAN.find((item) => item.name === name)!;
        const from = GRID.sample(section.bar * 16);
        const to = GRID.sample((section.bar + section.bars) * 16);
        return loudness({ left: audio.left.subarray(from, to), right: audio.right.subarray(from, to) }).integrated;
      });
      console.log((kind + "/" + entry.replace(".f32", "")).padEnd(16), cells.map((value) => value.toFixed(1).padStart(9)).join(""));
    }
  }
}

if (mode === "parts") {
  const section = PLAN.find((item) => item.name === (process.argv[4] ?? "drop1a"))!;
  const from = GRID.sample(section.bar * 16);
  const to = GRID.sample((section.bar + section.bars) * 16);
  for (const kind of ["part", "stem", "return"]) {
    for (const entry of readdirSync(ROOT + ".cache/" + kind)) {
      const audio = readRaw(ROOT + ".cache/" + kind + "/" + entry);
      const cut = { left: audio.left.slice(from, to), right: audio.right.slice(from, to) };
      const level = loudness(cut).integrated;
      if (level < -90) continue;
      const b = bands(cut.left, cut.right);
      console.log((kind + "/" + entry.replace(".f32", "")).padEnd(18), level.toFixed(1).padStart(6), "|", show(b.level));
    }
  }
}
