import { readAudio } from "../../../../common/src/index.ts";
import { fillHeard, needleHeard, pitchHeard } from "../../../../common/src/hand-heard.ts";
const { grid } = await import("../form.ts");
const file = process.argv[2] ?? new URL("../../.cache/draft.wav", import.meta.url).pathname;
const a = readAudio(file);
const bars = [4, 11, 18, 25, 32, 34, 50, 58, 72, 82, 90, 106, 114, 147, 155, 165, 172];
for (const bar of bars) { const r = fillHeard(a, grid, bar * 16, 1); console.log(String(bar).padStart(4), r.hits + "/6", r.clear.toFixed(2), r.hits >= 5 && r.clear >= 1.2 ? "ok" : "--"); }
const r = fillHeard(a, grid, 181 * 16, 1); console.log(" 181", r.hits + "/6", r.clear.toFixed(2), r.hits >= 5 && r.clear >= 1.2 ? "ok" : "--");
console.log("needle", [43, 99, 140, 161].map((b) => needleHeard(a, grid, b * 16).toFixed(1)).join(" "));
const song = (await import("../song.ts")).default as any;
const q = song.parts.question.events.slice(-4);
console.log("ask", q.map((n: any) => pitchHeard(a, grid, n).toFixed(1)).join(" "));
