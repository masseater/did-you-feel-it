import { noteName } from "../../../../common/src/index.ts";
import song from "../song.ts";
import { GRID } from "../plan.ts";

type Tone = { part: string; from: number; to: number; midi: number; vel: number };
const tones: Tone[] = Object.entries(song.parts).flatMap(([part, item]) =>
  item.kind === "note" || item.kind === "voice"
    ? (item.events as Array<{ step: number; len: number; midi: number; vel: number }>).map((note) => ({ part, from: GRID.sec(note.step), to: GRID.sec(note.step + note.len), midi: note.midi + (item.sounding ?? 0), vel: note.vel }))
    : [],
);
const rows: Array<{ first: Tone; second: Tone; long: number; gap: number; allowed: boolean }> = [];
for (let a = 0; a < tones.length; a += 1) for (let b = a + 1; b < tones.length; b += 1) {
  const first = tones[a]!;
  const second = tones[b]!;
  const long = Math.min(first.to, second.to) - Math.max(first.from, second.from);
  if (long < 0.06) continue;
  const gap = Math.abs(first.midi - second.midi);
  const folded = gap % 12;
  const near = Math.min(folded, 12 - folded);
  if (gap < 0.6 || near < 0.6 || near > 1.4 || folded > 6) continue;
  const allowed = (song.allowedClashes ?? []).some(({ parts: [x, y] }) => (x === first.part && y === second.part) || (y === first.part && x === second.part));
  rows.push({ first, second, long, gap, allowed });
}
rows.sort((x, y) => y.long - x.long);
const close = rows.filter((row) => row.gap < 14);
console.log("全部", rows.length, "許可済み", rows.filter((row) => row.allowed).length, "近い（13半音以内）", close.length);
const show = (list: typeof rows): void => list.forEach(({ first, second, long, gap, allowed }) => console.log((allowed ? "許可 " : "だめ ") + Math.max(first.from, second.from).toFixed(2).padStart(7) + " 秒 " + long.toFixed(2).padStart(6) + " 秒間 " + first.part + " " + noteName(first.midi) + " × " + second.part + " " + noteName(second.midi) + "  " + gap.toFixed(2)));
show(rows.filter((row) => !row.allowed).slice(0, 30));
console.log("--- 近い組を長い順に");
show(close.slice(0, 30));
