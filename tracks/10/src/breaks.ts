import { highpass, mixInto, slice, SR, stereo, toMono, varispeed, fade, db, type Grid, type Hit, type Stereo } from "../../../common/src/index.ts";
import { raw } from "./assets.ts";

const CELLS = 64;

const onsets = (): number[] => {
  const audio = highpass(toMono(raw("amen")), 150, 12);
  const size = audio.length / CELLS;
  const hop = 24;
  const level = Array.from({ length: Math.floor(audio.length / hop) }, (_, cell) => {
    let total = 0;
    for (let index = cell * hop; index < cell * hop + 96; index += 1) total += (audio[index] ?? 0) ** 2;
    return Math.sqrt(total / 96);
  });
  return Array.from({ length: CELLS }, (_, cell) => {
    const center = (cell * size) / hop;
    let best = Math.round(center);
    let rise = 0;
    for (let place = Math.max(4, Math.round(center - 24)); place < center + 90; place += 1) {
      const change = level[place]! - Math.min(level[place - 1]!, level[place - 2]!, level[place - 4]!);
      if (change > rise) {
        rise = change;
        best = place;
      }
    }
    return Math.max(0, best * hop - 24);
  });
};

export const slices = (grid: Grid, events: readonly Hit[], pitchAt: (step: number) => number): Stereo => {
  const source = raw("amen");
  const places = onsets();
  const speed = source.left.length / CELLS / (grid.stepSec * SR);
  const out = stereo(grid.length);
  events.forEach((hit, index) => {
    const next = events[index + 1]?.step ?? hit.step + 4;
    const length = grid.sample(Math.min(next, hit.step + 4)) - grid.sample(hit.step);
    const from = places[Number(hit.tag)]!;
    const rate = speed * 2 ** (pitchAt(hit.step) / 12);
    const piece = varispeed(slice(source, from, from + Math.ceil(length * rate) + 64), rate);
    mixInto(out, fade(slice(piece, 0, length), 0.0004, 0.006), grid.sample(hit.step), { gain: db((hit.vel - 1) * 18) });
  });
  return out;
};
