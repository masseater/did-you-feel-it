import { fileURLToPath } from "node:url";
import { decode } from "./bands.ts";
import { GRID } from "../plan.ts";
import { loudness } from "../../../../common/src/measure.ts";
const file = process.argv[2] ?? fileURLToPath(new URL("../../out/draft.mp3", import.meta.url));
const from = Number(process.argv[3] ?? "0");
const to = Number(process.argv[4] ?? "214");
const size = Number(process.argv[5] ?? "2");
const { l, r } = decode(file);
const rows: string[] = [];
for (let bar = from; bar < to; bar += size) {
  const a = GRID.sample(bar * 16);
  const b = Math.min(l.length, GRID.sample((bar + size) * 16));
  const value = loudness({ left: l.slice(a, b), right: r.slice(a, b) }).integrated;
  rows.push(String(bar).padStart(4) + value.toFixed(1).padStart(7) + " " + "#".repeat(Math.max(0, Math.round((value + 24) * 2))));
}
const half = Math.ceil(rows.length / 2);
for (let index = 0; index < half; index += 1) console.log(rows[index]!.padEnd(52) + (rows[index + half] ?? ""));
