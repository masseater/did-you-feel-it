import data from "./data/slips.json" with { type: "json" };
import {
  bend,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  hz,
  ladder,
  layer,
  loopTo,
  lowpass,
  mapStereo,
  mixInto,
  normalize,
  oscillate,
  pitched,
  random,
  scale,
  seconds,
  sine,
  slice,
  SR,
  stereo,
  toMono,
  toStereo,
  varispeed,
  type Stereo,
} from "../../../common/src/index.ts";
import { raw, struck } from "./assets.ts";
import { DAYS, throughShelf } from "./bass.ts";
import { front } from "./kit.ts";
import { grid } from "./plan.ts";
import { slipCurve, SLIPS } from "./slip.ts";

export type Which = "first" | "second";
const LANDING = 25;

export const slideLength = (which: Which): number => Math.round(SLIPS[which].stop * grid.stepSec * SR);

const pitchLine = (which: Which, length: number, amount = 1, landing = LANDING): Float32Array => {
  const offsets = slipCurve(SLIPS[which], length);
  return Float32Array.from({ length }, (_, index) => hz(landing + offsets[index]! * amount));
};

const centerBelow = (audio: Stereo, frequency: number): Stereo => {
  const middle = toMono(audio);
  const side = highpass(Float32Array.from(audio.left, (value, index) => (value - audio.right[index]!) / 2), frequency, 24);
  return { left: middle.map((value, index) => value + side[index]!), right: middle.map((value, index) => value - side[index]!) };
};

const held = (length: number): Float32Array => {
  const end = length / SR;
  return curve([[0, 0], [0.002, 1], [end * 0.6, 0.9], [end - 0.012, 1], [end - 0.002, 0]], length);
};

export const reese = (which: Which): Stereo => {
  const length = slideLength(which);
  const end = length / SR;
  const ground = pitchLine(which, length);
  const parts = [
    [1, 0, 13],
    [2, -4, 9],
    [1.47, -13, 11],
    [2.18, -15, 8],
    [3.27, -16, 7],
    [3.9, -18, 6],
  ] as const;
  const mix = stereo(length);
  const source = random("reese/" + which);
  for (const [ratio, gainDb, cents] of parts) {
    const line = bend(ground, 12 * Math.log2(ratio)) as Float32Array;
    const position = curve([[0, source.next()], [end * 0.5, source.next()], [end, source.next()]], length);
    const gain = db(gainDb) * 0.5;
    for (const [side, sign] of [["left", -1], ["right", 1]] as const) {
      for (const spread of [1, -0.45]) {
        const voice = oscillate(DAYS, bend(line, (sign * spread * cents) / 100), length, { phase: source.next(), position });
        const target = mix[side];
        for (let index = 0; index < length; index += 1) target[index]! += voice[index]! * gain;
      }
    }
  }
  const lead = oscillate(DAYS, ground, length, { position: 0.4 });
  const above = oscillate(DAYS, bend(ground, 12), length, { phase: 0.3, position: 0.8 });
  for (let index = 0; index < length; index += 1) {
    const center = lead[index]! * 0.9 + above[index]! * 0.5;
    mix.left[index]! += center;
    mix.right[index]! += center;
  }
  const hot = drive(normalize(mix), { shape: "tanh", gainDb: 12 });
  const opening = curve([[0, 9000], [end * 0.45, 4200, 1.5], [end * 0.8, 1500, 1], [end, 2600]], length);
  const filtered = ladder(hot, opening, { resonance: 0.3, drive: 1.5 });
  const body = throughShelf(normalize(filtered), 0.22);
  const barked = eq(body, [
    { kind: "lowCut", hz: 80, slope: 24 },
    { kind: "bell", hz: 300, db: -3, q: 0.9 },
    { kind: "bell", hz: 1300, db: 4, q: 0.7 },
  ]);
  const second = drive(normalize(barked), { shape: "tanh", gainDb: 9, bias: 0.1 });
  return scale(normalize(centerBelow(highpass(second, 70, 24), 260), -1), held(length));
};

export const undertow = (which: Which): Stereo => {
  const length = slideLength(which);
  const from = which === "first" ? 15 : 20;
  const share = from / SLIPS[which].semitones;
  const line = pitchLine(which, length, share);
  const out = new Float32Array(length);
  let phase = 0;
  for (let index = 0; index < length; index += 1) {
    const deep = Math.max(0, Math.min(1, (58 - line[index]!) / 22));
    out[index] = Math.sin(2 * Math.PI * phase) * (1 - 0.35 * deep) + Math.sin(4 * Math.PI * phase) * 0.55 * deep;
    phase += line[index]! / SR;
  }
  const warm = drive({ left: out, right: out.slice() }, { shape: "tanh", gainDb: 4 });
  return scale(warm, held(length));
};

const CHOIR_LANDING = 73;

export const choir = (which: Which): Stereo => {
  const record = data[which === "first" ? "slip1" : "slip2"];
  const length = slideLength(which);
  const out = stereo(length);
  const ground = pitchLine(which, length, 1, CHOIR_LANDING);
  const perMinute = length / record.minutes;
  const ridgeAt = (minute: number): number => {
    const next = record.ridge.findIndex((point) => point[0]! >= minute);
    return record.ridge[next < 0 ? record.ridge.length - 1 : next]![1]!;
  };
  const source = random("choir/" + which);
  const sing = (points: ReadonlyArray<readonly [minute: number, ratio: number, level: number]>, gain: number, pan: number): void => {
    const start = Math.max(0, Math.round(points[0]![0] * perMinute));
    const stop = Math.min(length, Math.round(points.at(-1)![0] * perMinute));
    if (stop - start < 400) return;
    const tone = new Float32Array(stop - start);
    let segment = 0;
    let phase = source.next();
    for (let index = 0; index < tone.length; index += 1) {
      const minute = (start + index) / perMinute;
      while (segment < points.length - 2 && points[segment + 1]![0] < minute) segment += 1;
      const [fromMinute, fromRatio, fromLevel] = points[segment]!;
      const [toMinute, toRatio, toLevel] = points[segment + 1]!;
      const amount = Math.max(0, Math.min(1, (minute - fromMinute) / Math.max(1e-6, toMinute - fromMinute)));
      const frequency = ground[start + index]! * (fromRatio + (toRatio - fromRatio) * amount);
      phase += frequency / SR;
      const turn = 2 * Math.PI * phase;
      const loud = frequency < 13000 ? db((fromLevel + (toLevel - fromLevel) * amount - 18) * 0.6) : 0;
      tone[index] = (Math.sin(turn) + 0.25 * Math.sin(2 * turn) + 0.1 * Math.sin(3 * turn)) * loud;
    }
    mixInto(out, fade(tone, 0.012, 0.012), start, { gain, pan });
  };
  sing([[0, 1, 18], [record.minutes, 1, 18]], 1, 0);
  for (const track of record.tracks) {
    const ratios = track.map((point) => point[1]! / ridgeAt(point[0]!));
    const middle = ratios.toSorted((one, two) => one - two)[Math.floor(ratios.length / 2)]!;
    if (middle > 0.88 && middle < 1.12) continue;
    const smooth = ratios.map((_, index) => {
      const near = ratios.slice(Math.max(0, index - 4), index + 5);
      return near.reduce((total, value) => total + value, 0) / near.length;
    });
    sing(track.map((point, index) => [point[0]!, smooth[index]!, point[2]!] as const), 0.5, source.range(-0.85, 0.85));
  }
  return scale(normalize(out, -1), held(length));
};

const CREAK = { first: { name: "creakLong", hz: 432, from: 1.7 }, second: { name: "creakSlow", hz: 351, from: 7 } } as const;

export const creak = (which: Which): Stereo => {
  const { name, hz: spoken, from } = CREAK[which];
  const length = slideLength(which);
  const line = pitchLine(which, length, 1, 61);
  const rate = line.map((value) => value / spoken);
  let used = 0;
  for (const value of rate) used += value;
  const turn = (startSec: number, cents: number): Float32Array => {
    const source = toMono(loopTo(slice(raw(name), seconds(startSec), seconds(from + 6.6)), Math.ceil(used * 1.02) + 4800, 0.3));
    return varispeed(source, rate.map((value) => value * 2 ** (cents / 1200)));
  };
  const wide = { left: turn(from, -9), right: turn(from + 0.9, 9) };
  const rough = drive(normalize(highpass(wide, 240, 24)), { shape: "fold", gainDb: 8 });
  const voiced = eq(layer({ audio: normalize(highpass(wide, 240, 24)), gainDb: 0 }, { audio: normalize(rough), gainDb: -7 }), [
    { kind: "bell", hz: 1500, db: 4, q: 0.7 },
    { kind: "highCut", hz: 7800, slope: 12 },
  ]);
  const pressed = normalize(drive(normalize(voiced), { shape: "tanh", gainDb: 6 }));
  const grit = lowpass(highpass(drive(normalize(highpass(pressed, 900, 24)), { shape: "fold", gainDb: 14 }), 2800, 24), 11000, 12);
  return scale(normalize(layer({ audio: pressed, gainDb: 0 }, { audio: normalize(grit), gainDb: -5 }), -1), held(length));
};

const RECORD_RATE = 200;
const LEAD_SEC = 60;

export const recording = (which: Which, speed: number, sec: number, band: readonly [lowHz: number, highHz: number]): Stereo => {
  const source = slice(raw(which === "first" ? "record-slip1" : "record-slip2"), (LEAD_SEC - 2) * RECORD_RATE);
  const rate = (speed * RECORD_RATE) / SR;
  const length = seconds(sec);
  const lead = Math.round((2 * RECORD_RATE) / rate);
  const played = mapStereo(source, (channel) => varispeed(channel, new Float32Array(length + lead).fill(rate)));
  const filtered = lowpass(highpass(played, band[0], 24), band[1], 24);
  return normalize(slice(filtered, lead), -1);
};

export const SLIP_SPEED = (which: Which): number => (data[which === "first" ? "slip1" : "slip2"].minutes * 60) / (slideLength(which) / SR);

const iron = (name: string, semitones: number, lowHz: number, sec: number): Stereo =>
  normalize(fade(highpass(slice(pitched(struck(name), semitones), 0, seconds(sec)), lowHz, 24), 0, sec * 0.8));

export const halt = (): Stereo => {
  const length = seconds(0.62);
  const fall = curve([[0, 5], [0.012, 2.4], [0.05, 1.3], [0.12, 1]], length);
  const thud = scale(sine(scale(fall, hz(LANDING + 12)), length), curve([[0, 0], [0.002, 1], [0.06, 0.9], [0.24, 0, 2]], length));
  const settling = [0.075, 0.137, 0.186, 0.224, 0.253, 0.275, 0.292, 0.305, 0.316];
  const rattle = stereo(length);
  settling.forEach((sec, index) => {
    const piece = pitched(struck(["tick2", "tick6", "tink", "tick5"][index % 4]!), [0, 3, -5, 1][index % 4]!);
    mixInto(rattle, normalize(fade(slice(piece, 0, seconds(0.07)), 0, 0.05)), seconds(sec), { gain: 0.5 * 0.86 ** index, pan: 0.25 + 0.05 * (index % 3) });
  });
  const block = layer(
    { audio: normalize(drive(thud, { shape: "tanh", gainDb: 9 })), gainDb: 0 },
    { audio: iron("kickBeater", 0, 150, 0.1), gainDb: -2 },
    { audio: iron("shelf4", 0, 90, 0.26), gainDb: -3 },
    { audio: iron("anvilB", -9, 180, 0.22), gainDb: -4 },
    { audio: iron("brakeC", -7, 200, 0.2), gainDb: -5 },
    { audio: iron("shelf3", -5, 200, 0.3), gainDb: -3 },
    { audio: iron("scrap3", -4, 500, 0.16), gainDb: -7 },
  );
  const stopped = scale(normalize(drive(normalize(block), { shape: "tanh", gainDb: 8 })), curve([[0, 1], [0.13, 0.9], [0.3, 0, 2]], block.left.length));
  return normalize(layer({ audio: stopped, gainDb: 0 }, { audio: rattle, gainDb: -7 }), -1);
};

export const impact = (offset: number, size: number): Stereo => {
  const length = seconds(3.2);
  const fall = curve([[0, 3.4], [0.02, 2], [0.07, 1.12], [0.2, 1]], length);
  const boom = sine(scale(fall, hz(LANDING + offset)), length);
  const swell = curve([[0, 0], [0.003, 1], [0.12, 0.85], [0.3 + size * 0.9, 0, 3.2]], length);
  const deep = drive(scale(boom, swell), { shape: "tanh", gainDb: 6 });
  const lift = offset * 0.35;
  const joined = layer(
    { audio: normalize(deep), gainDb: 0 },
    { audio: iron("kickBeater", 0, 150, 0.12), gainDb: -4 },
    { audio: iron("shelf1", lift - 5, 150, 2.6), gainDb: -4 },
    { audio: iron("scrap2", lift - 3, 500, 1.3), gainDb: -8 },
    { audio: iron("anvilA", lift - 7, 260, 2.2), gainDb: -8 },
    { audio: iron("iceKnock2", lift - 4, 120, 0.3), gainDb: -6 },
    { audio: iron("china", lift - 6, 700, 2.8), gainDb: -11 },
  );
  return normalize(front(drive(normalize(joined), { shape: "tanh", gainDb: 5 }), -3, 0.006, 0.022), -1);
};
