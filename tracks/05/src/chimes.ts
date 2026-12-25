import { db, echo, eq, fade, mixInto, normalize, pitched, reverb, reverse, scale, SR, stereo, sum, type Grid, type Stereo } from "../../../common/src/index.ts";
import { rideDb, type Move } from "./motion.ts";
import { chimeNotes, panOf } from "./music.ts";
import { led } from "./onset.ts";
import { asset, passNamed, PASSES } from "./plan.ts";

const HAND = [60, 62, 64, 66, 68, 70, 72, 74, 76, 78, 80, 81, 84, 86, 88, 90, 92, 94, 96] as const;
const VIBES = [53, 57, 60, 64, 67, 71, 74, 77, 81, 84, 88] as const;

const closest = (list: readonly number[], midi: number): number =>
  list.reduce((best, item) => (Math.abs(item - midi) < Math.abs(best - midi) ? item : best));

const made = new Map<string, Stereo>();
const ZONES = { hand: HAND, vibes: VIBES } as const;

export const barOf = (family: keyof typeof ZONES, midi: number): Stereo => {
  const key = family + String(midi);
  const known = made.get(key);
  if (known !== undefined) return known;
  const zone = closest(ZONES[family], midi);
  const tuned = led(pitched(asset("chimes/" + family + "_" + String(zone) + ".flac"), midi - zone), { searchMs: 40 });
  const length = Math.round((family === "hand" ? 1.5 : 0.9) * SR);
  const rung = normalize(fade({ left: tuned.left.slice(0, length), right: tuned.right.slice(0, length) }, 0, family === "hand" ? 1.1 : 0.6));
  made.set(key, rung);
  return rung;
};

const pulled = (audio: Stereo, sec: number): Stereo => {
  const frames = Math.round(sec * SR);
  const cut = { left: audio.left.slice(0, frames), right: audio.right.slice(0, frames) };
  return fade(reverse(cut), sec * 0.5, 0.002);
};

export const renderChimes = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const back = passNamed("B3");
  for (const note of chimeNotes) {
    const start = grid.sample(note.step) - Math.round(0.005 * SR);
    if (start > grid.length || start < -3 * SR) continue;
    const place = panOf(note.place, 0.85);
    const gain = db((note.vel - 1) * 22);
    const drawn = note.step >= back.bar * 16 && note.step < (back.bar + back.bars) * 16;
    if (drawn) {
      const sec = grid.sec(2.5);
      const from = start - Math.round(sec * SR);
      mixInto(out, pulled(barOf("hand", note.midi), sec), from, { gain: gain * 0.5, pan: place });
      mixInto(out, pulled(barOf("vibes", note.midi), sec), from, { gain: gain * 0.4, pan: place * 0.6 });
    }
    mixInto(out, barOf("hand", note.midi), start, { gain: gain * (drawn ? 0.42 : 0.5), pan: place });
    mixInto(out, barOf("vibes", note.midi), start, { gain: gain * (drawn ? 0.35 : 0.42), pan: place * 0.6 });
  }
  return out;
};

const LEVEL: readonly Move[] = PASSES.flatMap((pass): Move[] => {
  const level = [-2, -1, 0, 0, -1, -2.2, -2][pass.index]!;
  return [[pass.bar * 16 + 0.1, level], [(pass.bar + pass.bars) * 16 - 0.1, level]];
});

export const hung = (audio: Stereo, grid: Grid): Stereo => {
  const clear = scale(
    eq(audio, [
      { kind: "lowCut", hz: 330, slope: 24 },
      { kind: "bell", hz: 900, db: -2, q: 0.8 },
      { kind: "highShelf", hz: 5000, db: 4 },
    ]),
    rideDb(grid, [[0, 2], [24 * 16 - 0.1, 2], ...LEVEL]),
  );
  const behind = scale(echo(clear, { sec: grid.stepSec * 6, feedback: 0.42, pingPong: true, lowHz: 500, highHz: 4200 }), db(-9));
  const hall = scale(reverb(sum(clear, behind), { decaySec: 3.4, size: 1.2, preDelayMs: 22, dampHz: 6500, lowCutHz: 420 }), db(-6));
  return sum(clear, behind, hall);
};
