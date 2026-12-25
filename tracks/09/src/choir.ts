import { db, fade, mixInto, random, settle, SR, stereo, varispeed, type Grid, type Note, type Stereo } from "../../../common/src/index.ts";
import { cut, entriesOf, levelGain, type Entry } from "./bank.ts";

const SINGERS = 9;

const nearest = (kind: "belt" | "long", singer: number, vowel: string, target: number, needSec: number): Entry | undefined => {
  let best: Entry | undefined;
  let cost = Number.POSITIVE_INFINITY;
  for (const entry of entriesOf("women").values()) {
    if (!entry.key.startsWith(kind + "/" + String(singer) + "/" + vowel + "/")) continue;
    const away = Math.abs((entry.midi ?? 0) - target);
    const short = Math.max(0, needSec - entry.length / SR) * 6;
    const total = away + short;
    if (total < cost) {
      cost = total;
      best = entry;
    }
  }
  return cost < 7 ? best : undefined;
};

type SingOptions = {
  kind?: "belt" | "long";
  vowelOf?: (note: Note) => string;
  takes?: number;
  scoopCents?: number;
  attackSec?: number;
  releaseSec?: number;
  looseSec?: number;
  spread?: number;
  rangeDb?: number;
  seed?: string;
  settleDepth?: number;
};

export const sing = (grid: Grid, notes: readonly Note[], options: SingOptions = {}): Stereo => {
  const out = stereo(grid.length);
  const source = random("09/sing/" + (options.seed ?? "crowd"));
  const kind = options.kind ?? "belt";
  const release = options.releaseSec ?? 0.09;
  const chords = Map.groupBy(notes, (note) => note.step);
  for (const chord of chords.values()) {
    const voices = chord.toSorted((first, second) => first.midi - second.midi);
    for (let take = 0; take < (options.takes ?? 2); take += 1) {
      for (let singer = 1; singer <= SINGERS; singer += 1) {
        const note = voices[(singer + take) % voices.length]!;
        const vowel = options.vowelOf?.(note) ?? note.tag ?? "a";
        const held = grid.sec(note.len);
        const entry = nearest(kind, singer, vowel, note.midi, held) ?? nearest("belt", singer, vowel, note.midi, held);
        if (entry === undefined) continue;
        const length = Math.round((held + release) * SR);
        const cents = source.gauss() * 7;
        const scoop = (options.scoopCents ?? 110) * source.range(0.5, 1.3);
        const rate = 2 ** ((note.midi + cents / 100 - (entry.midi ?? note.midi)) / 12);
        const speeds = new Float32Array(length);
        const sway = note.tag === "settle" ? settle(length, { depth: (options.settleDepth ?? 0.7) * source.range(0.8, 1.1), delaySec: 0.06 }) : undefined;
        for (let index = 0; index < length; index += 1) speeds[index] = rate * 2 ** ((-scoop / 1200) * Math.exp(-index / (0.028 * SR)) + (sway?.[index] ?? 0) / 12);
        const from = Math.min(entry.length * 0.2, 0.03 * SR);
        const raw = cut("women", entry.key);
        const usable = Math.min(length, Math.floor((entry.length - from) / rate));
        const piece = varispeed({ left: raw.left.subarray(from), right: raw.right.subarray(from) }, speeds.subarray(0, usable));
        const shaped = fade(piece, options.attackSec ?? 0.012, Math.min(release, usable / SR / 2));
        const late = Math.max(-0.008, source.gauss() * (options.looseSec ?? 0.009) + take * 0.007);
        const place = (((singer * 5 + take * 4) % 11) / 5 - 1) * (options.spread ?? 0.85);
        mixInto(out, shaped, (grid.sec(note.step) + late) * SR, {
          gain: levelGain("women", entry.key, -24, 0.06) * db((note.vel - 1) * (options.rangeDb ?? 16) + source.range(-2, 1)),
          pan: place,
        });
      }
    }
  }
  return out;
};
