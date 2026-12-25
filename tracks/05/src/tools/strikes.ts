import { readAudio, SR, toMono } from "../../../../common/src/index.ts";
import { countNotes } from "../music.ts";
import { GRID } from "../plan.ts";

const audio = toMono(readAudio(process.argv[2]!));
const levelAt = (hz: number, center: number): number => {
  const half = 720;
  let re = 0;
  let im = 0;
  let norm = 0;
  for (let index = -half; index < half; index += 1) {
    const shape = 0.5 + 0.5 * Math.cos((Math.PI * index) / half);
    const value = (audio[center + index] ?? 0) * shape;
    re += value * Math.cos((2 * Math.PI * hz * index) / SR);
    im += value * Math.sin((2 * Math.PI * hz * index) / SR);
    norm += shape;
  }
  return 20 * Math.log10((2 * Math.hypot(re, im)) / norm + 1e-9);
};
for (const bar of [...new Set(countNotes.map((note) => Math.floor(note.step / 16)))]) {
  const notes = countNotes.filter((note) => Math.floor(note.step / 16) === bar);
  const hz = 440 * 2 ** ((notes[0]!.midi - 69) / 12);
  const from = notes[0]!.step - 2;
  const cells: string[] = [];
  for (let step = from; step < notes.at(-1)!.step + 8; step += 1) cells.push(levelAt(hz, GRID.sample(step) + 1000).toFixed(0).padStart(4));
  console.log(String(bar).padStart(4), hz.toFixed(0).padStart(5) + "Hz", cells.join(""));
}
