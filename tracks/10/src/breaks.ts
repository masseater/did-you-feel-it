import { highpass, mixInto, slice, SR, stereo, toMono, varispeed, fade, db, type Grid, type Hit, type Stereo } from "../../../common/src/index.ts";
import { raw } from "./assets.ts";

const CELLS = 64;
const HOP = 24;

const onsets = (): number[] => {
  const audio = highpass(toMono(raw("amen")), 150, 12);
  const size = audio.length / CELLS;
  const level = Array.from({ length: Math.floor(audio.length / HOP) }, (_, cell) => {
    let total = 1e-12;
    for (let index = cell * HOP; index < cell * HOP + 96; index += 1) total += (audio[index] ?? 0) ** 2;
    return 10 * Math.log10(total / 96);
  });
  const held: number[] = [];
  for (const value of level) held.push(Math.max(value, (held.at(-1) ?? value) - 0.16));
  return Array.from({ length: CELLS }, (_, cell) => {
    const center = Math.round((cell * size) / HOP);
    const loudest = Math.max(...level.slice(Math.max(0, center - 40), center + 80));
    for (let place = center - 40; cell > 0 && place < center + 80; place += 1) {
      const before = held[place - 1]!;
      const reach = Math.max(...level.slice(place, place + 6));
      if (reach < loudest - 12 || reach < before + 6) continue;
      return (place + level.slice(place).findIndex((value) => value > before + 3)) * HOP;
    }
    return center * HOP;
  });
};

export const slices = (grid: Grid, events: readonly Hit[], pitchAt: (step: number) => number): Stereo => {
  const source = raw("amen");
  const places = onsets();
  const speed = source.left.length / CELLS / (grid.stepSec * SR);
  const out = stereo(grid.length);
  events.forEach((hit, index) => {
    const next = events[index + 1]?.step ?? hit.step + 4;
    const from = places[Number(hit.tag)]!;
    const rate = speed * 2 ** (pitchAt(hit.step) / 12);
    const written = grid.sample(Math.min(next, hit.step + 4)) - grid.sample(hit.step);
    const following = places[Number(hit.tag) + Math.min(4, Math.round(next - hit.step))] ?? source.left.length;
    const length = Math.min(written, Math.floor((following - from) / rate) - 48);
    const piece = varispeed(slice(source, from, from + Math.ceil(length * rate) + 64), rate);
    mixInto(out, fade(slice(piece, 0, length), 0.0004, 0.006), grid.sample(hit.step), { gain: db((hit.vel - 1) * 18) });
  });
  return out;
};
