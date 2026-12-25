import {
  at,
  automate,
  clip,
  comb,
  compress,
  cored,
  db,
  drive,
  eq,
  fade,
  highpass,
  lengthOf,
  lowpass,
  mixInto,
  peakOf,
  random,
  reverb,
  rmsDb,
  sample,
  scale,
  slice,
  SR,
  stereo,
  transient,
  varispeed,
  type EqMove,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { breakLayer, breakRate, breakSlice, LEAD, onsetsOf, roomOf, type BreakName } from "./breaks.ts";
import { banked, kitShots, type Shot } from "./kit.ts";
import { LOW_REED } from "./theory.ts";

const PACK = "packs/dnb-essentials/D_B Essentials/Drum Hits/";

const unit = (audio: Stereo): Stereo => scale(audio, 1 / Math.max(1e-6, peakOf(audio)));

const crop = (audio: Stereo, seconds: number, fadeSec: number): Stereo =>
  fade(slice(audio, 0, Math.min(lengthOf(audio), Math.round(seconds * SR))), 0.0002, fadeSec);

const anchorOf = (audio: Stereo, share: number, withinMs: number): number => {
  const reach = Math.min(lengthOf(audio), Math.round((withinMs / 1000) * SR));
  let top = 0;
  for (let index = 0; index < reach; index += 1) top = Math.max(top, Math.abs(audio.left[index]! + audio.right[index]!));
  let place = 0;
  while (place < reach && Math.abs(audio.left[place]! + audio.right[place]!) < top * share) place += 1;
  return place;
};

const poised = (audio: Stereo, share = 0.45, withinMs = 13): Stereo => {
  const start = Math.max(0, anchorOf(audio, share, withinMs) - 14);
  return fade(slice(audio, start, lengthOf(audio) - start), 0.00015, 0.001);
};

const snapped = (audio: Stereo, boostDb: number, ms: number): Stereo => {
  const shape = new Float32Array(lengthOf(audio));
  for (let index = 0; index < shape.length; index += 1) shape[index] = db(boostDb * Math.exp(-index / ((ms / 1000) * SR)));
  return scale(audio, shape);
};

export const kickShots = (): Shot[] =>
  [0, 1, 2, 3].map((round) => ({
    level: 1,
    audio: banked("made/kick_" + String(round), () => {
      const hard = kitShots("kick").filter((shot) => shot.level === 1)[round]!.audio;
      const deep = drive(unit(crop(poised(varispeed(hard, 0.69), 0.4), 0.25, 0.17)), { shape: "tube", gainDb: 9, trimDb: -3 });
      const tops = stereo(Math.round(0.13 * SR));
      mixInto(tops, crop(poised(highpass(hard, 150, 24)), 0.12, 0.07), 0, { gain: 0.5 });
      mixInto(tops, unit(crop(poised(highpass(breakLayer("eel", round % 2 === 0 ? 0 : 16, { rate: 1.12, steps: 2 }), 210, 24)), 0.13, 0.08)), 0, { gain: 0.36 });
      mixInto(tops, unit(crop(poised(highpass(breakLayer("amen", [0, 32, 0, 32][round]!, { steps: 1 }), 1500, 24)), 0.075, 0.045)), 0, { gain: 0.34 });
      mixInto(tops, unit(crop(poised(highpass(sample(PACK + "Jungle Kick 09.wav"), 800, 24)), 0.06, 0.04)), 0, { gain: 0.3 });
      const mix = stereo(Math.round(0.32 * SR));
      mixInto(mix, deep, 0, { gain: 1 });
      mixInto(mix, snapped(tops, 12.5, 2), 0);
      const shaped = eq(transient(unit(mix), { attackDb: 3, sustainDb: -5 }), [
        { kind: "bell", hz: 57, db: 1.5, q: 1.1 },
        { kind: "bell", hz: 150, db: 4, q: 0.8 },
        { kind: "bell", hz: 330, db: -2, q: 0.9 },
        { kind: "bell", hz: 3800, db: 5, q: 0.8 },
      ]);
      return unit(clip(scale(unit(shaped), db(4)), { ceilingDb: 0, softness: 0.4 }));
    }),
  }));

export const floorShots = (): Shot[] =>
  kickShots().map(({ level, audio }) => ({ level, audio: unit(lowpass(audio, 120, 24)) }));

export const snareShots = (): Shot[] =>
  [0, 1, 2, 3].map((round) => ({
    level: 1,
    audio: banked("made/snare_" + String(round), () => {
      const shots = kitShots("snare");
      const body = snapped(poised(varispeed(shots[shots.length - 1 - round]!.audio, 0.955)), 3, 3);
      const amen = snapped(poised(highpass(unit(breakLayer("amen", [4, 20, 12, 28][round]!, { steps: 2 })), 260, 24)), 4, 2);
      const think = snapped(poised(highpass(unit(breakLayer("think", round % 2 === 0 ? 4 : 12, { rate: 1.3, steps: 2 })), 900, 24)), 5, 2);
      const mix = stereo(Math.round(0.5 * SR));
      mixInto(mix, crop(body, 0.42, 0.26), 0, { gain: 1 });
      mixInto(mix, crop(unit(amen), 0.3, 0.17), 0, { gain: 0.62 });
      mixInto(mix, crop(unit(think), 0.14, 0.09), 0, { gain: 0.34 });
      mixInto(mix, unit(crop(poised(highpass(sample(PACK + "D_B Snare 15.wav"), 900, 24)), 0.32, 0.2)), 0, { gain: 0.42 });
      const shaped = eq(unit(mix), [
        { kind: "lowCut", hz: 125, slope: 24 },
        { kind: "bell", hz: 215, db: -1.5, q: 1 },
        { kind: "bell", hz: 700, db: -1, q: 0.9 },
        { kind: "bell", hz: 2100, db: 1.5, q: 0.8 },
        { kind: "bell", hz: 5200, db: 2, q: 0.7 },
        { kind: "highShelf", hz: 9000, db: 2 },
      ]);
      const held = compress(highpass(shaped, 170, 12), { thresholdDb: -32, ratio: 6, attackMs: 4, releaseMs: 45, makeupDb: 15 });
      const full = stereo(lengthOf(shaped));
      mixInto(full, shaped, 0, { gain: 1 });
      mixInto(full, fade(held, 0.002, 0.24), 0, { gain: 0.5 });
      const struck = cored(unit(snapped(full, 6, 1.6)), { hz: LOW_REED, mixDb: -11, take: round * 3 });
      return unit(clip(scale(struck, db(-9.5 - rmsDb(struck, 0, 7200))), { ceilingDb: 0, softness: 0.45 }));
    }),
  }));

export const crashShots = (): Shot[] => {
  const ticks = kitShots("hat").filter((shot) => shot.level > 0.8);
  return kitShots("crash")
    .filter((shot) => shot.level === 1)
    .map((shot, round) => ({
      level: 1,
      audio: banked("made/crash_" + String(round), () => {
        const mix = stereo(lengthOf(shot.audio));
        mixInto(mix, poised(shot.audio, 0.5, 14), 0, { gain: 1 });
        mixInto(mix, snapped(crop(poised(highpass(ticks[round % ticks.length]!.audio, 2500, 24)), 0.05, 0.035), 4, 2), 0, { gain: 0.8 });
        return unit(mix);
      }),
    }));
};

export type StrikeOptions = {
  seed: string;
  rangeDb: number;
  pan?: (hit: Hit) => number;
  cents?: number;
  semitones?: number;
  chokeBy?: readonly Hit[];
  levelled?: boolean;
};

export const strikeKit = (grid: Grid, events: readonly Hit[], pool: readonly Shot[], options: StrikeOptions): Stereo => {
  const out = stereo(grid.length);
  const chance = random("kit/" + options.seed);
  const levels = [...new Set(pool.map((shot) => shot.level))].sort((first, second) => first - second);
  const stops = (options.chokeBy ?? []).map((hit) => hit.step).sort((first, second) => first - second);
  let last = -1;
  const moved = new Map<string, Stereo>();
  for (const hit of events) {
    const wanted = options.levelled === false ? 1 : hit.vel;
    const level = levels.reduce((best, value) => (Math.abs(value - wanted) < Math.abs(best - wanted) ? value : best));
    const choices = pool.map((shot, index) => ({ shot, index })).filter((item) => Math.abs(item.shot.level - level) < 0.13);
    const fresh = choices.length > 1 ? choices.filter((item) => item.index !== last) : choices;
    const chosen = chance.pick(fresh);
    last = chosen.index;
    const cents = Math.round(chance.range(-(options.cents ?? 0), options.cents ?? 0) / 6) * 6;
    const key = String(chosen.index) + "/" + String(cents);
    let audio = moved.get(key);
    if (audio === undefined) {
      const ratio = 2 ** ((options.semitones ?? 0) / 12 + cents / 1200);
      audio = ratio === 1 ? chosen.shot.audio : varispeed(chosen.shot.audio, ratio);
      moved.set(key, audio);
    }
    const stop = stops.find((step) => step > hit.step + 0.01);
    const limit = stop === undefined ? Number.POSITIVE_INFINITY : Math.round(grid.sec(stop - hit.step) * SR);
    const played = limit < lengthOf(audio) ? fade(slice(audio, 0, limit), 0, 0.012) : audio;
    mixInto(out, played, grid.sample(hit.step) - Math.round(0.0005 * SR), {
      gain: db((Math.min(1, hit.vel) - 1) * options.rangeDb),
      pan: options.pan?.(hit) ?? 0,
    });
  }
  return out;
};

export type Cut = { step: number; slice: number; vel?: number; pitch?: number; steps?: number };

export const cutsOf = (name: BreakName, order: readonly number[]): Cut[] =>
  order.flatMap((bar, index) =>
    onsetsOf(name)
      .slice(bar * 16, bar * 16 + 16)
      .flatMap((onset, step) => (onset === undefined ? [] : [{ step: at(index, step), slice: bar * 16 + step }])),
  );

export const cutHits = (cuts: readonly Cut[], bar: number, vel = 1): Hit[] =>
  cuts.map((cut) => ({
    step: at(bar) + cut.step,
    vel: (cut.vel ?? 1) * vel,
    tag: String(cut.slice) + (cut.pitch === undefined ? "" : "@" + String(cut.pitch)) + (cut.steps === undefined ? "" : "x" + String(cut.steps)),
  }));

export const playBreak = (
  grid: Grid,
  events: readonly Hit[],
  name: BreakName,
  options: { eq?: readonly EqMove[]; rangeDb?: number; semitones?: number; maxSteps?: number } = {},
): Stereo => {
  const out = stereo(grid.length);
  const ordered = events.toSorted((first, second) => first.step - second.step);
  const numberOf = (hit: Hit): number => Number.parseInt(hit.tag!, 10);
  ordered.forEach((hit, index) => {
    const [head, long] = hit.tag!.split("x");
    const [number, pitch] = head!.split("@");
    const next = ordered[index + 1];
    const gap = next === undefined ? 4 : next.step - hit.step;
    const steps = Math.min(options.maxSteps ?? 4, long === undefined ? gap : Math.min(gap, Number(long)));
    const semitones = (options.semitones ?? 0) + Number(pitch ?? 0);
    const rate = breakRate(name) * 2 ** (semitones / 12);
    const audio = breakSlice(name, Number(number), { rate, steps: 4, ...(options.eq === undefined ? {} : { eq: options.eq }) });
    const lead = Math.round(LEAD / rate);
    const room = Math.round(roomOf(name, Number(number), steps, next === undefined ? Number(number) : numberOf(next), rate));
    const length = Math.min(lengthOf(audio), lead + Math.max(Math.round(0.02 * SR), room));
    const cut = fade(slice(audio, 0, length), 0.0003, Math.min(0.006, length / SR / 4));
    mixInto(out, cut, grid.sample(hit.step) - lead, { gain: db((Math.min(1, hit.vel) - 1) * (options.rangeDb ?? 20)) });
  });
  return out;
};

export const throughTube = (audio: Stereo, wet: Float32Array, options: { frequency?: number; feedback?: number; dampingHz?: number } = {}): Stereo => {
  const frequency = options.frequency ?? LOW_REED;
  const tube = comb(audio, frequency * 2, { feedback: -(options.feedback ?? 0.88), dampingHz: options.dampingHz ?? 2600 });
  const far = lowpass(tube, 2400, 12);
  const out = stereo(audio.left.length);
  for (let index = 0; index < out.left.length; index += 1) {
    const amount = wet[index]!;
    const dry = Math.cos((amount * Math.PI) / 2);
    const through = Math.sin((amount * Math.PI) / 2) * 0.42;
    out.left[index] = audio.left[index]! * dry + far.left[index]! * through;
    out.right[index] = audio.right[index]! * dry + far.right[index]! * through;
  }
  return out;
};

export const approaching = (grid: Grid, events: readonly Hit[]): Stereo => {
  const from = Math.min(...events.map((hit) => hit.step));
  const to = Math.max(...events.map((hit) => hit.step));
  const raw = playBreak(grid, events, "amen", { eq: [{ kind: "lowCut", hz: 260, slope: 24 }], rangeDb: 14 });
  const tube = throughTube(raw, automate(grid, [[from, 1], [to, 0.5]]));
  const near = scale(lowpass(tube, automate(grid, [[from, 1400], [to, 5600]]), 12), automate(grid, [[from, 2.5], [to, 5]]).map((value) => db(value)));
  const out = stereo(grid.length);
  mixInto(out, near, 0);
  mixInto(out, reverb(near, { decaySec: 3.4, size: 1.3, preDelayMs: 40, dampHz: 3600, lowCutHz: 260 }), 0, { gain: 0.6 });
  return scale(out, automate(grid, [[to + 1, 0], [Math.ceil(to / 16) * 16, -70]]).map((value) => db(value)));
};

export const drumBus = (audio: Stereo): Stereo => {
  const crushed = compress(highpass(audio, 90, 12), { thresholdDb: -26, ratio: 8, attackMs: 2, releaseMs: 70, makeupDb: 10 });
  const thick = drive(crushed, { shape: "tanh", gainDb: 5, trimDb: -5 });
  const mixed = stereo(audio.left.length);
  mixInto(mixed, audio, 0, { gain: 1 });
  mixInto(mixed, thick, 0, { gain: 0.2 });
  return clip(mixed, { ceilingDb: 0.5, softness: 0.5 });
};
