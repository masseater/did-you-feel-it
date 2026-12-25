import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { bandLevels, correlation, db, loudness, mixInto, stereo, writeWav } from "../../../../common/src/index.ts";
import { master } from "../../../../common/src/master.ts";
import { at } from "../../../../common/src/score.ts";
import { grid } from "../plan.ts";
import song from "../song.ts";
import { readRange } from "./stems.ts";

const { values } = parseArgs({
  options: {
    from: { type: "string", default: "36" },
    to: { type: "string", default: "44" },
    gains: { type: "string", default: "" },
    lufs: { type: "string", default: "-6.8" },
    out: { type: "string" },
  },
});

const CACHE = fileURLToPath(new URL("../../.cache/", import.meta.url));
const from = grid.sample(at(Number(values.from)));
const to = grid.sample(at(Number(values.to)));
const trims = new Map(
  values.gains
    .split(",")
    .filter((item) => item !== "")
    .map((item): [string, number] => {
      const [name = "", value = "0"] = item.split("=");
      return [name, Number(value)];
    }),
);
const mix = stereo(to - from);
for (const folder of ["stem", "return"]) {
  for (const file of readdirSync(CACHE + folder)) {
    const name = file.replace(".f32", "");
    if (existsSync(CACHE + folder + "/" + file)) mixInto(mix, readRange(CACHE + folder + "/" + file, from, to), 0, { gain: db(trims.get(name) ?? 0) });
  }
}
const { audio, gainDb } = master(mix, { ...song.master, lufs: Number(values.lufs) });
if (values.out !== undefined) writeWav(values.out, audio, 24);
console.log(
  [
    values.gains.padEnd(24),
    "前 " + loudness(mix).integrated.toFixed(1) + " LUFS",
    "押し込み " + gainDb.toFixed(1),
    "相関 " + correlation(audio).toFixed(2),
    ...Object.entries(bandLevels(audio)).map(([name, value]) => name + " " + value.toFixed(1)),
  ].join("  "),
);
