import { noteName } from "../../../../common/src/index.ts";
import song from "../song.ts";

type Sound = { part: string; from: number; to: number; midi: number };
const sounds: Sound[] = Object.entries(song.parts)
  .filter(([, part]) => part.kind === "note" || part.kind === "voice")
  .flatMap(([part, item]) =>
    (item.events ?? []).flatMap((event) => ("midi" in event ? [{ part, from: event.step, to: event.step + event.len, midi: event.midi }] : [])),
  )
  .toSorted((one, two) => one.from - two.from);
const place = (step: number): string => String(Math.floor(step / 16)) + "." + (step % 16).toFixed(1);
let count = 0;
sounds.forEach((one, index) => {
  for (let other = index + 1; other < sounds.length; other += 1) {
    const two = sounds[other]!;
    if (two.from >= one.to) break;
    if (Math.min(one.to, two.to) - two.from < 0.7) continue;
    const rest = Math.abs(one.midi - two.midi) % 12;
    if (rest < 0.6 || rest > 1.4) continue;
    count += 1;
    if (count <= 40) console.log(place(two.from), one.part, noteName(one.midi), "×", two.part, noteName(two.midi));
  }
});
console.log(count + " 組");
