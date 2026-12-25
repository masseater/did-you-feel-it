import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildBank, type Group, type Slice } from "./build-bank.ts";
import type { Sung } from "./voices.ts";

const [, , raw, sungPath, assets] = process.argv;
if (raw === undefined || sungPath === undefined || assets === undefined) throw new Error("素材、音の一覧、assets を渡してください");
const sung = JSON.parse(readFileSync(sungPath, "utf8")) as Sung[];
const groups: Group[] = [];
const facts = new Map<string, { midi: number; spread: number; db: number; fresh: boolean; vowel: string; singer: number }>();

const add = (key: string, item: Sung, sec: number): void => {
  const lead = item.fresh ? 0.03 : -0.01;
  const file = join(raw, "vocalset/x/FULL", item.file);
  groups.push({ ref: file, entries: [{ key, file, from: Math.max(0, item.from - lead), sec: Math.min(sec, item.sec + lead) }] });
  facts.set(key, { midi: item.midi, spread: item.spread, db: item.db, fresh: item.fresh, vowel: item.vowel, singer: item.singer });
};

for (let singer = 1; singer <= 9; singer += 1) {
  for (const vowel of ["a", "e", "o"]) {
    for (let target = 58; target <= 76; target += 1) {
      const best = sung
        .filter((item) => item.singer === singer && item.vowel === vowel && item.kind.includes("belt") && Math.abs(item.midi - target) < 0.5 && item.sec >= 0.26 && item.spread < 30)
        .toSorted((first, second) => Math.min(second.sec, 1.2) - second.spread / 60 - (Math.min(first.sec, 1.2) - first.spread / 60))[0];
      if (best !== undefined) add(["belt", singer, vowel, target].join("/"), best, 1.6);
    }
    const long = sung
      .filter((item) => item.singer === singer && item.vowel === vowel && item.kind === "long_tones/straight" && item.sec >= 1.2)
      .toSorted((first, second) => second.sec - first.sec)[0];
    if (long !== undefined) add(["long", singer, vowel, Math.round(long.midi)].join("/"), long, 6);
  }
}
await buildBank("women", assets, groups);
const path = join(assets, "women.json");
const slices = JSON.parse(readFileSync(path, "utf8")) as Slice[];
writeFileSync(path, JSON.stringify(slices.map((slice) => ({ ...slice, ...facts.get(slice.key) }))));
const longs = slices.filter((slice) => slice.key.startsWith("long"));
console.log("長い音", longs.map((slice) => slice.key + " " + (slice.length / 48000).toFixed(1)).join("、"));
const belts = slices.filter((slice) => slice.key.startsWith("belt"));
for (let singer = 1; singer <= 9; singer += 1) {
  console.log(singer, ["a", "e", "o"].map((vowel) => vowel + ":" + belts.filter((slice) => slice.key.startsWith("belt/" + singer + "/" + vowel)).map((slice) => slice.key.split("/")[3]).join(",")).join("  "));
}
