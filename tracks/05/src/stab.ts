import {
  adsr,
  crush,
  curve,
  db,
  drive,
  duck,
  echo,
  eq,
  hz,
  lowpass,
  mixInto,
  noise,
  normalize,
  random,
  reverb,
  SAW,
  scale,
  SQUARE,
  SR,
  stereo,
  sum,
  toStereo,
  unison,
  type Grid,
  type Stereo,
} from "../../../common/src/index.ts";
import { snares } from "./drums.ts";
import { stabNotes } from "./music.ts";

const LENGTH = Math.round(0.42 * SR);

const made = new Map<number, Stereo>();
const struck = (midi: number): Stereo => {
  const known = made.get(midi);
  if (known !== undefined) return known;
  const source = random("05/stab/" + String(midi));
  const frequency = hz(midi);
  const saws = unison(SAW, frequency, LENGTH, { voices: 5, cents: 17, spread: 0.7, seed: "a" + String(midi) });
  const reeds = unison(SQUARE, frequency / 2, LENGTH, { voices: 2, cents: 7, spread: 0.2, seed: "b" + String(midi) });
  const puff = toStereo(scale(noise(LENGTH, source, "pink"), curve([[0, 0.5], [0.02, 0]], LENGTH)));
  const bright = curve([[0, 900], [0.012, 5200], [0.16, 1300], [0.42, 600]], LENGTH);
  const level = adsr({ attack: 0.002, decay: 0.13, sustain: 0.18, release: 0.12 }, 0.2, LENGTH);
  const voiced = scale(lowpass(sum(saws, scale(reeds, db(-5)), scale(puff, db(-10))), bright, 24), level);
  const sampled = crush(normalize(voiced), { bits: 11, rateHz: 21000, mix: 0.85 });
  made.set(midi, sampled);
  return sampled;
};

export const renderStab = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  for (const note of stabNotes) {
    const start = grid.sample(note.step);
    if (start > grid.length || start < -SR) continue;
    mixInto(out, struck(note.midi), start, { gain: 0.3 * db((note.vel - 1) * 24) });
  }
  return out;
};

export const thrown = (audio: Stereo, grid: Grid): Stereo => {
  const dry = eq(drive(audio, { shape: "soft", gainDb: 5, trimDb: -3 }), [
    { kind: "lowCut", hz: 260, slope: 24 },
    { kind: "bell", hz: 1200, db: 2.5, q: 0.9 },
    { kind: "highCut", hz: 9500, slope: 12 },
  ]);
  const back = scale(echo(dry, { sec: grid.stepSec * 3, feedback: 0.5, pingPong: true, lowHz: 420, highHz: 3400, drive: 1.4 }), db(-7));
  const hall = scale(reverb(sum(dry, back), { decaySec: 1.8, size: 0.9, preDelayMs: 18, dampHz: 5200, lowCutHz: 380 }), db(-9));
  return scale(sum(dry, back, hall), duck(grid, snares, { depthDb: 3, attackMs: 2, holdMs: 30, releaseMs: 90 }));
};
