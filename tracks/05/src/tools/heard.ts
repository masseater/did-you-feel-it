import { checkHand } from "../../../../common/src/hand-check.ts";
import { fillHeard } from "../../../../common/src/hand-heard.ts";
import { at, readAudio, type Song } from "../../../../common/src/index.ts";
import { ticksOf } from "../../../../common/src/tick.ts";
import { FILLS } from "../maker.ts";
import { GRID } from "../plan.ts";

const song = ((await import("../song.ts")) as { default: Song }).default;
const master = readAudio(process.argv[2]!);
for (const item of checkHand(song, GRID, master, () => master)) console.log(item.ok ? "✓" : "✗", item.name, item.value);
for (const fill of FILLS) {
  const step = at(fill.to) - 16 * fill.unit;
  const { hits, clear } = fillHeard(master, GRID, step, fill.unit);
  console.log("フィル", fill.to, "単位", fill.unit, "聞こえる打", hits + "/6", "目立ち方", clear.toFixed(2));
}
const onsets = Object.values(song.parts).flatMap((part) => (part.events ?? []).map((event) => GRID.sec(event.step)));
console.log("段差", ticksOf(master, onsets).map((tick) => tick.sec.toFixed(3) + "(" + tick.db.toFixed(0) + ")").join(" "));
