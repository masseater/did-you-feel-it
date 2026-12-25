import { noteName } from "../../../../common/src/index.ts";
const song = (await import("../song.ts")).default as any;
const stepSec = 15 / 170;
const list = Object.entries(song.parts as Record<string, any>)
  .filter(([, p]) => p.kind === "note" || p.kind === "voice")
  .flatMap(([part, p]) => (p.events ?? []).filter((e: any) => "midi" in e).map((n: any) => ({ part, from: n.step * stepSec, to: (n.step + n.len) * stepSec, step: n.step, midi: n.midi + (p.sounding ?? 0) })))
  .sort((a: any, b: any) => a.from - b.from);
const seen = new Map<string, string[]>();
let count = 0;
list.forEach((a: any, i: number) => {
  for (let j = i + 1; j < list.length; j += 1) {
    const b = list[j]!;
    if (b.from >= a.to) break;
    if (Math.min(a.to, b.to) - b.from < 0.06) continue;
    const r = Math.abs(a.midi - b.midi) % 12;
    if (r < 0.6 || r > 1.4) continue;
    count += 1;
    const key = [a.part + " " + noteName(a.midi), b.part + " " + noteName(b.midi)].sort().join(" x ");
    const at = Math.floor(b.step / 16) + "." + Number((b.step % 16).toFixed(1));
    seen.set(key, [...(seen.get(key) ?? []), at]);
  }
});
for (const [key, places] of seen) console.log(key, places.length, places.slice(0, 10).join(" "));
console.log("total", count);
const g = list.filter((n: any) => Math.round(n.midi) % 12 === 7 && n.step < 45 * 16);
console.log("G before 45:", g.map((n: any) => n.part + "@" + (n.step / 16).toFixed(2)).join(" ") || "none");
