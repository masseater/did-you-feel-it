import { readRaw, SR, toMono, type Hit } from "../../../common/src/index.ts";
import { grid } from "../src/theory.ts";

const song = (await import("../src/song.ts")).default;
const names = process.argv.slice(2);

const onsetOf = (mono: Float32Array, expected: number): { ms: number; rise: number } | undefined => {
  const hop = 24;
  const from = expected - 720;
  const energy = new Float64Array(110);
  for (let cell = 0; cell < 110; cell += 1) {
    let total = 1e-12;
    for (let index = 0; index < hop * 2; index += 1) total += (mono[from + cell * hop + index] ?? 0) ** 2;
    energy[cell] = total;
  }
  let best = -1;
  let rise = 0;
  for (let cell = 2; cell < 110; cell += 1) {
    const change = Math.sqrt(energy[cell]!) - Math.sqrt(energy[cell - 2]!);
    if (change > rise) {
      rise = change;
      best = cell;
    }
  }
  return best < 0 || rise < 1e-4 ? undefined : { ms: ((from + (best - 1) * hop - expected) / SR) * 1000, rise };
};

for (const name of names) {
  const part = song.parts[name]!;
  const mono = toMono(readRaw(new URL("../.cache/part/" + name + ".f32", import.meta.url).pathname));
  const counts = new Map<number, number>();
  const events = (part.events ?? []) as Hit[];
  for (const event of events) {
    const found = onsetOf(mono, grid.sample(event.step));
    const key = found === undefined ? Number.NaN : Math.round(found.ms);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  console.log(name, [...counts].sort((first, second) => first[0] - second[0]).map(([ms, count]) => String(ms) + "ms:" + String(count)).join(" "));
}
