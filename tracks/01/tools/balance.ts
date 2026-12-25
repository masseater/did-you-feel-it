import { closeSync, existsSync, fstatSync, openSync, readdirSync, readSync } from "node:fs";
import { bandLevels, clip, correlation, db, loudness, mixInto, scale, stereo, type Stereo } from "../../../common/src/index.ts";
import { plan } from "../src/form.ts";
import { barSample } from "../src/theory.ts";

const REFERENCE = { sub: -3.5, bass: -6.5, lowMid: -9.6, mid: -11.2, highMid: -13.7, presence: -15.9, air: -16.1 };

const piece = (path: string, from: number, to: number): Stereo => {
  const file = openSync(path, "r");
  const count = fstatSync(file).size / 8;
  const out = stereo(to - from);
  for (const [side, offset] of [[out.left, 0], [out.right, count]] as const) {
    readSync(file, side, 0, side.byteLength, (offset + from) * 4);
  }
  closeSync(file);
  return out;
};

const root = new URL("../.cache/", import.meta.url).pathname;
const moves = new Map(process.argv.slice(2).filter((word) => word.includes("=")).map((word) => word.split("=") as [string, string]));
const wanted = process.argv.slice(2).filter((word) => !word.includes("="));
const names = ["stem", "return"].flatMap((kind) => (existsSync(root + kind) ? readdirSync(root + kind).map((file) => [kind, file.replace(".f32", "")] as const) : []));
const push = Number(moves.get("push") ?? 0);
console.log("参考".padEnd(9) + "".padEnd(20) + Object.entries(REFERENCE).map(([band, value]) => band + " " + value.toFixed(1).padStart(6)).join("  "));
for (const section of plan) {
  if (wanted.length > 0 && !wanted.includes(section.name)) continue;
  const from = barSample(section.bar);
  const to = barSample(section.bar + section.bars);
  const mix = stereo(to - from);
  for (const [kind, name] of names) mixInto(mix, piece(root + kind + "/" + name + ".f32", from, to), 0, { gain: db(Number(moves.get(name) ?? 0)) });
  const pushed = push === 0 ? mix : clip(scale(mix, db(push)), { ceilingDb: 0, softness: 0.35, oversample: 1 });
  console.log(
    section.name.padEnd(9),
    loudness(pushed).integrated.toFixed(1).padStart(6),
    ("相関 " + correlation(pushed, 0, to - from).toFixed(2)).padEnd(10),
    Object.entries(bandLevels(pushed)).map(([band, value]) => band + " " + value.toFixed(1).padStart(6)).join("  "),
  );
}
