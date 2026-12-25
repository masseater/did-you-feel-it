import { noteName, type Song } from "../../../../common/src/index.ts";
import { GRID } from "../plan.ts";

const song = ((await import("../song.ts")) as { default: Song }).default;
const notes = Object.entries(song.parts)
  .filter(([, part]) => part.kind === "note" || part.kind === "voice")
  .flatMap(([part, { events = [] }]) =>
    events.flatMap((event) => ("midi" in event ? [{ part, midi: event.midi, step: event.step, from: GRID.sec(event.step), to: GRID.sec(event.step + event.len) }] : [])),
  )
  .toSorted((first, second) => first.from - second.from);
let total = 0;
notes.forEach((first, index) => {
  for (const second of notes.slice(index + 1)) {
    if (second.from >= first.to) break;
    const rest = Math.abs(first.midi - second.midi) % 12;
    if (Math.min(first.to, second.to) - second.from < 0.06 || rest < 0.6 || rest > 1.4) continue;
    total += 1;
    console.log(Math.floor(second.step / 16) + " 小節目の " + (second.step % 16).toFixed(1), first.part, noteName(first.midi), "×", second.part, noteName(second.midi));
  }
});
console.log("半音のぶつかり", total, "組");
