import { fileURLToPath } from "node:url";
import { at, normalize, writeWav } from "../../../../common/src/index.ts";
import { grid } from "../plan.ts";
import { readRange } from "./stems.ts";

const [name = "part/lead", fromStep = "576", toStep = "704", out = "cut.wav"] = process.argv.slice(2);
const place = (value: string): number => {
  const [bar = "0", step = "0"] = value.split(".");
  return grid.sample(at(Number(bar), Number(step)));
};
const cache = fileURLToPath(new URL("../../.cache/", import.meta.url));
writeWav(out, normalize(readRange(cache + name + ".f32", place(fromStep), place(toStep)), -3), 16);
