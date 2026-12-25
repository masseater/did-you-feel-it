import { db, fade, hann, lengthOf, mixInto, pitched, seconds, slice, stereo, toMono, voiceLine, type Stereo } from "../../../common/src/index.ts";

const FRAME = 1536;
const HOP = FRAME / 2;
const REACH = 420;

export const stretch = (source: Stereo, factor: number): Stereo => {
  const guide = toMono(source);
  const window = hann(FRAME);
  const length = Math.round(lengthOf(source) * factor);
  const out = stereo(length + FRAME);
  let last = 0;
  for (let place = 0; place < length; place += HOP) {
    const aim = Math.round(place / factor);
    let best = aim;
    if (place > 0) {
      const wanted = last + HOP;
      let score = Number.NEGATIVE_INFINITY;
      for (let shift = -REACH; shift <= REACH; shift += 1) {
        const from = aim + shift;
        if (from < 0) continue;
        let cross = 0;
        let power = 1e-9;
        for (let index = 0; index < HOP; index += 3) {
          const here = guide[from + index] ?? 0;
          cross += here * (guide[wanted + index] ?? 0);
          power += here * here;
        }
        const value = cross / Math.sqrt(power);
        if (value > score) {
          score = value;
          best = from;
        }
      }
    }
    for (let index = 0; index < FRAME; index += 1) {
      const weight = place === 0 && index < HOP ? 1 : window[index]!;
      out.left[place + index]! += (source.left[best + index] ?? 0) * weight;
      out.right[place + index]! += (source.right[best + index] ?? 0) * weight;
    }
    last = best;
  }
  return slice(out, 0, length);
};

const WORDS = [
  { word: "Did", from: 0.045, to: 0.235, step: 0, onset: 0.07 },
  { word: "you", from: 0.235, to: 0.487, step: 2, onset: 0.24 },
  { word: "feel", from: 0.487, to: 0.835, step: 5, onset: 0.5 },
  { word: "it?", from: 0.835, to: 1.224, step: 10, onset: 0.89 },
] as const;

export const askedAloud = (stepSec: number, semitones: number): Stereo => {
  const recorded = voiceLine("dry/did-you-feel-it");
  const raised = pitched(stretch(recorded, 2 ** (semitones / 12)), semitones);
  const lead = 0.07;
  const out = stereo(seconds(10 * stepSec + 1));
  WORDS.forEach(({ from, to, step, onset }) => {
    const word = fade(slice(raised, seconds(from), seconds(to)), 0.006, 0.02);
    mixInto(out, word, seconds(lead + step * stepSec - (onset - from)), { gain: db(0) });
  });
  return out;
};

export const ASKED_LEAD_SEC = 0.07;
