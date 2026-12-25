import { type Song } from "../../../../common/src/index.ts";
const song = ((await import("../song.ts")) as { default: Song }).default;
for (const bar of process.argv.slice(2).map(Number)) {
  console.log("小節", bar);
  for (const [name, part] of Object.entries(song.parts)) {
    const events = (part.events ?? []).filter((event) => event.step >= bar * 16 && event.step < bar * 16 + 16);
    if (events.length === 0) continue;
    console.log("  " + name.padEnd(9), events.map((event) => Number((event.step - bar * 16).toFixed(2)) + ("midi" in event ? ":" + event.midi + "/" + Number(event.len.toFixed(1)) : "")).join(" "));
  }
}
