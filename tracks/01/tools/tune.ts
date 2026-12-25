import { readRaw, SR, toMono, type Note } from "../../../common/src/index.ts";
import { grid, tuned } from "../src/theory.ts";
const song = (await import("../src/song.ts")).default;
const refine = (mono: Float32Array, from: number, length: number, near: number): { hz: number; score: number } => {
  let best = -1;
  let found = near;
  const step = SR / near / 1200;
  const score = (lag: number): number => {
    const whole = Math.floor(lag);
    const part = lag - whole;
    let cross = 0;
    let first = 1e-12;
    let second = 1e-12;
    for (let index = 0; index < length; index += 1) {
      const a = mono[from + index] ?? 0;
      const b = (mono[from + index + whole] ?? 0) * (1 - part) + (mono[from + index + whole + 1] ?? 0) * part;
      cross += a * b;
      first += a * a;
      second += b * b;
    }
    return cross / Math.sqrt(first * second);
  };
  for (let multiple = 4; multiple <= 4; multiple += 1) {
    for (let cents = -120; cents <= 120; cents += 4) {
      const lag = (SR / near) * 2 ** (cents / 1200) * multiple;
      const value = score(lag);
      if (value > best) {
        best = value;
        found = near * 2 ** (-cents / 1200);
      }
    }
  }
  return { hz: found, score: best };
};
for (const name of process.argv.slice(2)) {
  const events = (song.parts[name]!.events ?? []) as Note[];
  const mono = toMono(readRaw(new URL("../.cache/part/" + name + ".f32", import.meta.url).pathname));
  const offs: Array<{ bar: number; midi: number; cents: number; score: number }> = [];
  for (const note of events) {
    const start = grid.sample(note.step);
    const seconds = grid.sec(note.step + note.len) - grid.sec(note.step);
    if (note.glide === true && note.tag === "ask") continue;
    const from = start + Math.round(Math.min(0.09, seconds * 0.45) * SR);
    const length = Math.round(Math.min(0.12, Math.max(0.03, seconds * 0.45)) * SR);
    const { hz, score } = refine(mono, from, length, tuned(note.midi));
    offs.push({ bar: note.step / 16, midi: note.midi, cents: 1200 * Math.log2(hz / tuned(note.midi)), score });
  }
  const sorted = offs.map((off) => Math.abs(off.cents)).sort((a, b) => a - b);
  const bad = offs.filter((off) => Math.abs(off.cents) > 25);
  console.log(name.padEnd(9), offs.length + " 音", "ずれの中央値 " + (sorted[Math.floor(sorted.length / 2)] ?? 0).toFixed(0) + " セント", "95% " + (sorted[Math.floor(sorted.length * 0.95)] ?? 0).toFixed(0), "25超 " + bad.length, bad.slice(0, 8).map((off) => off.bar.toFixed(2) + ":" + off.midi + "(" + off.cents.toFixed(0) + "," + off.score.toFixed(2) + ")").join(" "));
}
