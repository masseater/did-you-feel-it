import { clamp, db, fade, highpass, mixInto, random, settle, SR, stereo, varispeed, type Grid, type Note, type Stereo } from "../../../common/src/index.ts";
import { cut, entriesOf, levelGain, type Entry } from "./bank.ts";
import { pitchOf } from "./bass.ts";
import { createPlayer } from "./human.ts";

const LAYERS = ["mf", "f", "ff"] as const;

const nearest = (layer: string, target: number): Entry[] =>
  [...entriesOf("zither").values()]
    .filter((entry) => entry.key.includes("/" + layer + "/"))
    .toSorted((first, second) => Math.abs(pitchOf(first) - target) - Math.abs(pitchOf(second) - target));

export const zither = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  const source = random("09/zither");
  const player = createPlayer("zither", { ms: 3.2, db: 1.5 });
  notes.forEach((note, index) => {
    const vel = clamp(note.vel + source.gauss() * 0.07, 0.15, 1);
    const layer = LAYERS[vel > 0.8 ? 2 : vel > 0.5 ? 1 : 0]!;
    const choices = nearest(layer, note.midi).slice(0, 3).filter((entry, rank) => rank === 0 || Math.abs(pitchOf(entry) - note.midi) < 3.6);
    const entry = choices[player.take(layer + String(note.midi), choices.length)]!;
    const ring = grid.sec(note.len) + 0.55;
    const length = Math.round(ring * SR);
    const pull = source.gauss() * 0.03;
    const base = 2 ** ((note.midi + pull - pitchOf(entry)) / 12);
    const bite = 0.03 + vel * 0.1;
    const sway = note.len >= 1.9 && note.tag !== "drone" ? settle(length, { depth: 0.28, delaySec: 0.05 }) : undefined;
    const speeds = Float32Array.from({ length }, (_, position) => base * 2 ** ((bite * Math.exp(-position / (0.05 * SR)) + (sway?.[position] ?? 0)) / 12));
    const audio = fade(highpass(varispeed(cut("zither", entry.key), speeds), 140, 12), 0.0005, 0.45);
    const low = note.midi < 68;
    mixInto(out, audio, (grid.sec(note.step) + player.lateSec(note.step)) * SR, {
      gain: db((vel - 1) * 14) * player.gain() * levelGain("zither", entry.key, low ? -20 : -18, 0.03),
      pan: low ? 0.12 : 0.42 + 0.2 * (index % 2 === 0 ? 1 : -1),
    });
  });
  return out;
};
