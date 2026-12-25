import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  adsr,
  clamp,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  hz,
  ladder,
  lengthOf,
  lowpass,
  mixInto,
  noise,
  playAsk,
  random,
  sample,
  SAW,
  scale,
  seconds,
  settle,
  settledGain,
  sine,
  SR,
  stereo,
  sum,
  svf,
  toMono,
  toStereo,
  unison,
  varispeed,
  type Grid,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import type { Line } from "./harmony.ts";

const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));
const TUNING = JSON.parse(readFileSync(ASSETS + "tuning.json", "utf8")) as Record<string, number>;
const TRUSTED_CENTS = 45;

const monos = new Map<string, Float32Array>();
const mono = (id: string): Float32Array => {
  const known = monos.get(id);
  if (known !== undefined) return known;
  const audio = toMono(sample(ASSETS + id + ".flac"));
  monos.set(id, audio);
  return audio;
};

const centsOf = (id: string): number => {
  const measured = TUNING[id] ?? 0;
  return Math.abs(measured) <= TRUSTED_CENTS ? measured : 0;
};

type Zone = { midi: number; id: string };

const zones = (prefix: string, values: readonly number[], suffix = ""): Zone[] =>
  values.map((midi) => ({ midi, id: prefix + "/" + String(midi) + suffix }));

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index);

const nearest = (pool: readonly Zone[], midi: number): Zone =>
  pool.reduce((best, zone) => (Math.abs(zone.midi - midi) < Math.abs(best.midi - midi) ? zone : best));

const smooth = (amount: number): number => {
  const held = clamp(amount, 0, 1);
  return held * held * (3 - 2 * held);
};

const bowed = (zone: Zone, path: Float32Array, startSec = 0): Float32Array => {
  const source = mono(zone.id);
  const origin = zone.midi + centsOf(zone.id) / 100;
  const rate = path.map((value) => 2 ** ((value - origin) / 12));
  return varispeed(startSec === 0 ? source : source.subarray(seconds(startSec)), rate);
};

const levelled = (audio: Float32Array, targetDb: number, limitDb: number): Float32Array => {
  const rise = 1 - Math.exp(-1 / (0.02 * SR));
  const fall = 1 - Math.exp(-1 / (0.16 * SR));
  const out = new Float32Array(audio.length);
  let power = 1e-6;
  for (let index = 0; index < audio.length; index += 1) {
    const now = audio[index]! ** 2;
    power += (now > power ? rise : fall) * (now - power);
    const wanted = targetDb - 10 * Math.log10(power + 1e-9);
    out[index] = audio[index]! * db(clamp(wanted, -12, limitDb));
  }
  return out;
};

const envelope = (heldSec: number, length: number, attackSec: number, releaseSec: number): Float32Array => {
  const out = new Float32Array(length);
  const attack = Math.max(1, seconds(attackSec));
  const held = seconds(heldSec);
  const release = Math.max(1, seconds(releaseSec));
  const top = smooth(held / attack);
  for (let index = 0; index < length; index += 1) {
    out[index] = index < held ? smooth(index / attack) : top * (1 - smooth((index - held) / release));
  }
  return out;
};

const STEEL = zones("steel", range(52, 82));

export type SteelTone = { attackSec: number; slideSec: number; releaseSec: number; settleDepth: number };

const joined = (lines: readonly Line[]): Array<{ first: Line; after?: Line; before?: Line }> =>
  lines.flatMap((line, index) => {
    if (line.tag === "slip" || line.tag === "settle") return [];
    const after = line.slip === undefined ? undefined : lines[index + 1];
    const before = lines[index - 1];
    return [{ first: line, ...(after === undefined ? {} : { after }), ...(before === undefined ? {} : { before }) }];
  });

export const playSteelVoice = (grid: Grid, lines: readonly Line[], tone: SteelTone): Float32Array => {
  const out = stereo(grid.length);
  for (const { first, after, before } of joined(lines)) {
    const end = (after ?? first).step + (after ?? first).len;
    const heldSec = grid.sec(end - first.step);
    const close = before !== undefined && first.step - (before.step + before.len) < 1.5;
    const moves = close && before.midi !== first.midi;
    const release = 0.42;
    const length = seconds(heldSec + release);
    const slide = seconds(tone.slideSec);
    const path = new Float32Array(length);
    const slipFrom = first.slip === undefined ? length : grid.sample(first.slip.step) - grid.sample(first.step);
    const slipLength = first.slip === undefined ? 1 : seconds(grid.sec(first.slip.len));
    const shake = after?.tag === "settle" ? settle(length, { depth: tone.settleDepth, delaySec: (slipFrom + slipLength * 0.8) / SR }) : undefined;
    for (let index = 0; index < length; index += 1) {
      const entered = moves ? before.midi + (first.midi - before.midi) * smooth(index / slide) : first.midi;
      const target = first.slip?.to ?? first.midi;
      path[index] = entered + (target - first.midi) * smooth((index - slipFrom) / slipLength) + (shake?.[index] ?? 0);
    }
    const zone = nearest(STEEL, Math.round((first.midi + (first.slip?.to ?? first.midi)) / 2));
    const raw = levelled(bowed(zone, path, moves ? 0.09 : 0.02), -15, 20);
    const level = envelope(heldSec, length, moves ? 0.05 : tone.attackSec, close && moves ? 0.12 : release);
    mixInto(out, scale(raw, level), grid.sample(first.step), { gain: first.vel });
  }
  return out.left;
};

const scooped = (index: number, sec: number, depth: number): number => -depth * (1 - smooth(index / seconds(sec)));

const slideOf = (note: Note, before: Note | undefined): number =>
  note.glide === true && before !== undefined ? clamp(0.045 + Math.abs(note.midi - before.midi) * 0.014, 0.06, 0.13) : 0.075;

const lateness = (notes: readonly Note[]): number[] => {
  const source = random("04/steel-hand");
  return notes.map((note) => {
    const lag = source.range(0.004, 0.015);
    return seconds(note.step % 16 === 0 ? 0.003 : lag);
  });
};

export const playSteelLead = (grid: Grid, notes: readonly Note[]): Float32Array => {
  const out = stereo(grid.length);
  const late = lateness(notes);
  notes.forEach((note, index) => {
    const before = notes[index - 1];
    const next = notes[index + 1];
    const slides = note.glide === true && before !== undefined;
    const linked = next?.glide === true && next.step - (note.step + note.len) < 1.5;
    const heldSec = grid.sec(note.len);
    const release = linked ? 0.07 : 0.34;
    const length = seconds(heldSec + release);
    const slideSec = slideOf(note, before);
    const shake = settle(length, { depth: note.tag === "settle" ? 0.62 : 0.24, delaySec: slideSec });
    const path = new Float32Array(length);
    for (let place = 0; place < length; place += 1) {
      const entered = slides ? before.midi + (note.midi - before.midi) * smooth(place / seconds(slideSec)) : note.midi + scooped(place, slideSec, 0.9);
      path[place] = entered + shake[place]!;
    }
    const raw = levelled(bowed(nearest(STEEL, note.midi), path, slides ? 0.05 : 0), -14, 16);
    const level = envelope(heldSec, length, slides ? 0.018 : 0.006, release);
    mixInto(out, scale(raw, level), grid.sample(note.step) + late[index]!, { gain: db((note.vel - 1) * 14) });
  });
  return out.left;
};

type Slide = { step: number; delay: number; from: number; to: number; sec: number; level: number };

const slidesOf = (grid: Grid, lead: readonly Note[], voices: ReadonlyArray<readonly Line[]>): Slide[] => {
  const late = lateness(lead);
  return [
    ...lead.map((note, index): Slide => {
      const before = lead[index - 1];
      const from = note.glide === true && before !== undefined ? before.midi : note.midi - 0.9;
      return { step: note.step, delay: late[index]!, from, to: note.midi, sec: slideOf(note, before), level: clamp(0.35 + Math.abs(note.midi - from) * 0.13, 0.4, 1) };
    }),
    ...voices.flat().flatMap((line): Slide[] => (line.slip === undefined ? [] : [{ step: line.slip.step, delay: 0, from: line.midi, to: line.slip.to, sec: grid.sec(line.slip.len), level: 0.5 }])),
  ];
};

export const playScrape = (grid: Grid, lead: readonly Note[], voices: ReadonlyArray<readonly Line[]>): Stereo => {
  const out = stereo(grid.length);
  const strings = [mono("stir/3-1"), mono("stir/3-2")].map((audio) => highpass(audio, 1400, 24));
  slidesOf(grid, lead, voices).forEach((slide, index) => {
    const length = seconds(slide.sec + 0.05);
    const string = strings[index % strings.length]!;
    const begin = seconds(0.5 + ((index * 0.618) % 1) * 4);
    const rub = string.slice(begin, begin + length);
    const center = new Float32Array(length);
    const level = new Float32Array(length);
    for (let place = 0; place < length; place += 1) {
      const way = smooth(place / seconds(slide.sec));
      center[place] = clamp(hz(slide.from + (slide.to - slide.from) * way) * 6.5, 2600, 7200);
      level[place] = Math.sin(Math.PI * clamp(place / length, 0, 1)) ** 1.2;
    }
    mixInto(out, scale(svf(rub, "band", center, 0.8), level), grid.sample(slide.step) + slide.delay, { gain: slide.level, pan: index % 2 === 0 ? 0.12 : -0.12 });
  });
  return eq(out, [{ kind: "lowCut", hz: 1800, slope: 12 }, { kind: "highShelf", hz: 6500, db: 3 }]);
};

export const playSteelQuestion = (grid: Grid, notes: readonly Note[]): Float32Array =>
  playAsk(
    grid,
    notes,
    0.9,
    ({ note, semitones, heldSec, length }) => {
      const path = semitones.map((value, index) => note.midi + value + scooped(index, 0.05, 0.6));
      return scale(levelled(bowed(nearest(STEEL, note.midi - 2), path), -14, 18), envelope(heldSec, length, 0.006, 0.8));
    },
    { depth: 0.55 },
  ).left;

export const steelTone = (audio: Float32Array, options: { cutHz: number; brightDb: number; gainDb: number }): Float32Array =>
  drive(
    eq(audio, [
      { kind: "lowCut", hz: options.cutHz, slope: 24 },
      { kind: "bell", hz: 420, db: -2.5, q: 0.8 },
      { kind: "bell", hz: 2600, db: options.brightDb, q: 0.6 },
      { kind: "highShelf", hz: 5200, db: options.brightDb * 0.8 },
      { kind: "highCut", hz: 9500, slope: 12 },
    ]),
    { shape: "tube", gainDb: options.gainDb, trimDb: -options.gainDb * 0.6 },
  );

type Tine = { ratio: number; level: number; sec: number; beatHz: number };

const TINES: readonly Tine[] = [
  { ratio: 1, level: 1, sec: 2.4, beatHz: 0.45 },
  { ratio: 2.003, level: 0.05, sec: 0.7, beatHz: 0.6 },
  { ratio: 6.27, level: 0.26, sec: 0.42, beatHz: 1.1 },
  { ratio: 17.55, level: 0.12, sec: 0.12, beatHz: 2.4 },
];

const ring = (out: Float32Array, frequency: number, level: number, decaySec: number, phase: number): void => {
  const fall = Math.exp(-6.91 / (decaySec * SR));
  const angle = (2 * Math.PI * frequency) / SR;
  const turn = 2 * fall * Math.cos(angle);
  const shrink = fall * fall;
  let older = Math.sin(phase);
  let newer = fall * Math.sin(angle + phase);
  out[0]! += level * older;
  if (out.length > 1) out[1]! += level * newer;
  for (let index = 2; index < out.length; index += 1) {
    const value = turn * newer - shrink * older;
    older = newer;
    newer = value;
    out[index]! += level * value;
  }
};

const GLOCK = zones("glock", [79, 84, 91, 96]);
const strucks = new Map<number, Float32Array>();

const glockAt = (midi: number): Float32Array => {
  const known = strucks.get(midi);
  if (known !== undefined) return known;
  const zone = nearest(GLOCK, midi);
  const audio = varispeed(mono(zone.id), 2 ** ((midi - zone.midi - centsOf(zone.id) / 100) / 12));
  strucks.set(midi, audio);
  return audio;
};

const ASIDE = 0.68;

export const playBox = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  const source = random("04/box");
  notes.forEach((note, index) => {
    const choked = notes.slice(index + 1, index + 4).find((other) => grid.sec(other.step - note.step) < 2.2 && Math.abs(other.midi - note.midi) === 1);
    const release = choked === undefined ? 1.5 : 0.09;
    const heldSec = choked === undefined ? grid.sec(note.len) : Math.min(grid.sec(note.len), grid.sec(choked.step - note.step) - 0.03);
    const length = seconds(heldSec + release);
    const frequency = hz(note.midi) * 2 ** (source.range(-2.5, 2.5) / 1200);
    const lower = new Float32Array(length);
    const upper = new Float32Array(length);
    for (const tine of TINES) {
      const pitch = frequency * tine.ratio;
      if (pitch > 19000) continue;
      const decay = tine.sec * (523 / frequency) ** 0.5;
      const phase = source.next() * 0.6;
      ring(lower, pitch - tine.beatHz / 2, tine.level * 0.52, decay, phase);
      ring(upper, pitch + tine.beatHz / 2, tine.level * 0.48, decay, phase);
    }
    const middle = new Float32Array(length);
    const pluck = highpass(noise(seconds(0.006), source), 2500, 12);
    for (let place = 0; place < pluck.length; place += 1) middle[place]! += pluck[place]! * 0.14 * (1 - place / pluck.length);
    const struck = glockAt(note.midi);
    for (let place = 0; place < Math.min(length, struck.length); place += 1) middle[place]! += struck[place]! * 0.22;
    const wobble = note.tag === "settle" ? settledGain(length, { depthDb: 4, delaySec: 0.12 }) : undefined;
    const level = envelope(heldSec, length, 0.0008, release);
    const voice = stereo(length);
    for (let place = 0; place < length; place += 1) {
      const gain = level[place]! * (wobble?.[place] ?? 1);
      voice.left[place] = gain * (middle[place]! + 2 * (ASIDE * lower[place]! + (1 - ASIDE) * upper[place]!));
      voice.right[place] = gain * (middle[place]! + 2 * ((1 - ASIDE) * lower[place]! + ASIDE * upper[place]!));
    }
    mixInto(out, voice, grid.sample(note.step), { gain: 0.5 * db((note.vel - 1) * 16), pan: clamp((note.midi - 76) / 22, -0.4, 0.4) });
  });
  return eq(out, [{ kind: "lowCut", hz: 260, slope: 12 }, { kind: "highShelf", hz: 2600, db: 5 }]);
};

const RHODES = [45, 50, 55, 59, 62, 65, 71, 76, 81, 86];
const RHODES_SOFT = zones("rhodes", RHODES, "-2");
const RHODES_FULL = zones("rhodes", RHODES, "-4");

const SWAY_STEPS = 6;

const swayed = (grid: Grid, audio: Stereo): Stereo => {
  const turn = (2 * Math.PI) / (grid.sec(SWAY_STEPS) * SR);
  const out = stereo(audio.left.length);
  for (let index = 0; index < out.left.length; index += 1) {
    const depth = 0.42 * Math.sin(index * turn);
    out.left[index] = audio.left[index]! * (1 + depth);
    out.right[index] = audio.right[index]! * (1 - depth);
  }
  return out;
};

const LONGEST_KEY = 3.2;
const keys = new Map<string, Float32Array>();

const keyAt = (zone: Zone, midi: number): Float32Array => {
  const name = zone.id + "/" + String(midi);
  const known = keys.get(name);
  if (known !== undefined) return known;
  const audio = bowed(zone, new Float32Array(seconds(LONGEST_KEY)).fill(midi));
  keys.set(name, audio);
  return audio;
};

export const playRhodes = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  const chords = new Map<number, number>();
  notes.forEach((note) => {
    const heldSec = grid.sec(note.len);
    const release = 0.16;
    const length = seconds(heldSec + release);
    const zone = nearest(note.vel > 0.68 ? RHODES_FULL : RHODES_SOFT, note.midi);
    const order = chords.get(note.step) ?? 0;
    chords.set(note.step, order + 1);
    const late = Math.round(order * 0.004 * SR);
    const voice = keyAt(zone, note.midi).slice(0, length);
    const bell = new Float32Array(Math.min(length, seconds(0.5)));
    ring(bell, hz(note.midi) * 4.01, 0.035 * note.vel, 0.62, 0);
    for (let place = 0; place < bell.length; place += 1) voice[place]! += bell[place]!;
    mixInto(out, scale(voice, envelope(heldSec, length, 0.002, release)), grid.sample(note.step) + late, {
      gain: 0.4 * db((note.vel - 1) * 14 - (order === 3 ? 3.5 : 0)),
      pan: (order - 1.5) * 0.36,
    });
  });
  return swayed(grid, out);
};

export type BassPath = { frequency: Float32Array; level: Float32Array; brightness: Float32Array };

export const bassPath = (grid: Grid, notes: readonly Note[], options: { settleDepth: number; releaseSec: number }): BassPath => {
  const frequency = new Float32Array(grid.length).fill(hz(notes[0]?.midi ?? 36));
  const level = new Float32Array(grid.length);
  const brightness = new Float32Array(grid.length);
  notes.forEach((note, index) => {
    const before = notes[index - 1];
    const next = notes[index + 1];
    const start = grid.sample(note.step);
    const held = seconds(grid.sec(note.len));
    const release = seconds(options.releaseSec);
    const until = Math.min(grid.length, next === undefined ? start + held + release : Math.max(start + 1, grid.sample(next.step)));
    const glideSec = note.tag === "slip" ? grid.sec(12) : 0.095;
    const origin = note.glide === true && before !== undefined ? before.midi : note.midi;
    const slide = seconds(glideSec);
    const shake = note.tag === "settle" ? settle(until - start, { depth: options.settleDepth, delaySec: 0.03 }) : undefined;
    const attack = seconds(0.005);
    const entry = level[start - 1] ?? 0;
    const full = db((note.vel - 1) * 12);
    for (let place = start; place < until; place += 1) {
      const passed = place - start;
      const value = origin + (note.midi - origin) * smooth(passed / slide) + (shake?.[passed] ?? 0);
      frequency[place] = hz(value);
      level[place] = passed < attack ? entry + (full - entry) * smooth(passed / attack) : passed < held ? full : full * (1 - smooth((passed - held) / release));
      brightness[place] = Math.exp(-passed / (0.16 * SR)) * note.vel;
    }
  });
  return { frequency, level, brightness };
};

export const playSub = (path: BassPath, floor: Float32Array): Float32Array => {
  const length = path.frequency.length;
  const tone = sine(path.frequency, length);
  const warm = drive(tone, { shape: "tanh", gainDb: 3, trimDb: -1.5, bias: 0.06, oversample: 2 });
  const under = sine(path.frequency.map((value) => value / 2), length);
  for (let index = 0; index < length; index += 1) {
    const share = floor[index]! * smooth((path.frequency[index]! - 66) / 11) * (1 - smooth((path.frequency[index]! - 84) / 12));
    warm[index] = warm[index]! * (1 - 0.42 * share) + under[index]! * 0.6 * share;
  }
  return lowpass(scale(warm, path.level), 180, 24);
};

const within = (length: number, from: number, to: number, edge = 0.004): Float32Array => {
  const out = new Float32Array(length);
  const soft = seconds(edge);
  for (let index = Math.max(0, from); index < Math.min(length, to); index += 1) {
    out[index] = Math.min(1, (index - from) / soft, (to - index) / soft);
  }
  return out;
};

export const windowOf = (grid: Grid, spans: ReadonlyArray<readonly [fromStep: number, toStep: number]>): Float32Array => {
  const out = new Float32Array(grid.length);
  for (const [from, to] of spans) {
    const one = within(grid.length, grid.sample(from), grid.sample(to));
    for (let index = grid.sample(from); index < Math.min(grid.length, grid.sample(to)); index += 1) out[index] = one[index]!;
  }
  return out;
};

export const playWarmBass = (path: BassPath): Stereo => {
  const length = path.frequency.length;
  const cutoff = path.brightness.map((value) => 210 + 520 * value);
  const tone = ladder(unison(SAW, path.frequency, length, { voices: 3, cents: 7, spread: 0.6, seed: "04/warm" }), cutoff, { resonance: 0.12, drive: 1.4 });
  return highpass(scale(tone, path.level), 92, 24);
};

export const playReese = (grid: Grid, path: BassPath): Stereo => {
  const length = path.frequency.length;
  const bar = grid.barSec;
  const cutoff = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const day = index / SR / bar;
    const tideAt = 0.78 * Math.cos(2 * Math.PI * (day * 2 - 0.375)) + 0.22 * Math.cos(2 * Math.PI * (day - 0.1875));
    cutoff[index] = 330 * 2 ** (0.75 * tideAt + 1.25 * path.brightness[index]!);
  }
  const wide = unison(SAW, path.frequency, length, { voices: 4, cents: 19, spread: 0.75, seed: "04/reese" });
  const tone = drive(ladder(wide, cutoff, { resonance: 0.22, drive: 1.7 }), { shape: "soft", gainDb: 5, trimDb: -3 });
  return highpass(scale(tone, path.level), 104, 36);
};

const UPRIGHT = range(28, 52).flatMap((midi) => [1, 2].map((turn): Zone => ({ midi, id: "upright/" + String(midi) + "-" + String(turn) })));

export const playUpright = (grid: Grid, notes: readonly Note[]): Float32Array => {
  const out = stereo(grid.length);
  notes.forEach((note, index) => {
    const before = notes[index - 1];
    const heldSec = grid.sec(note.len);
    const length = seconds(heldSec + 0.09);
    const from = note.glide === true && before !== undefined && note.tag !== "slip" ? before.midi : note.midi;
    const shake = note.tag === "settle" ? settle(length, { depth: 0.9, delaySec: 0.03 }) : undefined;
    const path = new Float32Array(length);
    for (let place = 0; place < length; place += 1) path[place] = from + (note.midi - from) * smooth(place / seconds(0.095)) + (shake?.[place] ?? 0);
    const pool = UPRIGHT.filter((zone) => zone.midi === note.midi && Math.abs(TUNING[zone.id] ?? 0) < TRUSTED_CENTS);
    const zone = pool[index % Math.max(1, pool.length)] ?? nearest(UPRIGHT.filter(({ id }) => Math.abs(TUNING[id] ?? 0) < TRUSTED_CENTS), note.midi);
    const raw = levelled(bowed(zone, path, 0.012), -14, 9);
    mixInto(out, scale(raw, envelope(heldSec, length, 0.004, 0.09)), grid.sample(note.step), { gain: db((note.vel - 1) * 14) });
  });
  return out.left;
};

const THIN = 4;
const TRACK_HOP = 480;

const pitchTrack = (audio: Float32Array, expected: number): Float32Array => {
  const thin = Float32Array.from({ length: Math.floor(audio.length / THIN) }, (_, index) => {
    let total = 0;
    for (let place = 0; place < THIN; place += 1) total += audio[index * THIN + place]!;
    return total / THIN;
  });
  const rate = SR / THIN;
  const hop = TRACK_HOP / THIN;
  const size = 600;
  const count = Math.max(1, Math.floor((thin.length - size * 2) / hop));
  const center = rate / hz(expected);
  const low = Math.floor(center * 0.87);
  const high = Math.ceil(center * 1.15);
  const track = new Float32Array(count);
  const scores = new Float64Array(high - low + 1);
  for (let cell = 0; cell < count; cell += 1) {
    const from = cell * hop;
    let best = 0;
    for (let lag = low; lag <= high; lag += 1) {
      let cross = 0;
      let one = 1e-9;
      let other = 1e-9;
      for (let index = 0; index < size; index += 1) {
        const x = thin[from + index]!;
        const y = thin[from + index + lag] ?? 0;
        cross += x * y;
        one += x * x;
        other += y * y;
      }
      scores[lag - low] = cross / Math.sqrt(one * other);
      if (scores[lag - low]! > scores[best]!) best = lag - low;
    }
    const left = scores[best - 1] ?? scores[best]!;
    const right = scores[best + 1] ?? scores[best]!;
    const offset = (0.5 * (left - right)) / (left - 2 * scores[best]! + right || 1);
    const found = 12 * Math.log2(rate / (low + best + clamp(offset, -0.5, 0.5)) / hz(expected));
    track[cell] = scores[best]! > 0.6 ? found : (track[cell - 1] ?? 0);
  }
  return Float32Array.from({ length: count }, (_, cell) => {
    const near = Array.from(track.subarray(Math.max(0, cell - 7), Math.min(count, cell + 8))).toSorted((first, second) => first - second);
    return near[Math.floor(near.length / 2)] ?? 0;
  });
};

const HUM = zones("hum", range(40, 58));
const tracked = new Map<string, Float32Array>();

const sung = (zone: Zone, path: Float32Array, startSec: number): Float32Array => {
  const source = mono(zone.id);
  const known = tracked.get(zone.id) ?? pitchTrack(source, zone.midi);
  tracked.set(zone.id, known);
  const rate = new Float32Array(path.length);
  let position = seconds(startSec);
  for (let index = 0; index < path.length; index += 1) {
    const drift = known[Math.min(known.length - 1, Math.floor(position / TRACK_HOP))] ?? 0;
    rate[index] = 2 ** ((path[index]! - zone.midi - drift) / 12);
    position += rate[index]!;
  }
  return varispeed(source.subarray(seconds(startSec)), rate);
};

export const playHum = (grid: Grid, notes: readonly Note[], take: { offset: number; cents: number; startSec: number }): Float32Array => {
  const out = stereo(grid.length);
  notes.forEach((note, index) => {
    const before = notes[index - 1];
    const next = notes[index + 1];
    const joins = before !== undefined && note.step - (before.step + before.len) < 1.5;
    const linked = next !== undefined && next.step - (note.step + note.len) < 1.5;
    const slips = note.tag === "slip";
    const from = joins ? before.midi : note.midi - 0.8;
    const slideSec = slips ? grid.sec(12) : note.tag === "settle" ? grid.sec(3) : 0.14;
    const heldSec = grid.sec(note.len);
    const release = linked ? 0.16 : 0.45;
    const length = seconds(heldSec + release);
    const shake = settle(length, { depth: note.tag === "settle" ? 0.45 : 0.18, delaySec: slideSec });
    const path = new Float32Array(length);
    for (let place = 0; place < length; place += 1) path[place] = from + (note.midi - from) * smooth(place / seconds(slideSec)) + shake[place]! + take.cents / 100;
    const zone = nearest(HUM, clamp(note.midi + take.offset, 40, 58));
    const raw = levelled(sung(zone, path, take.startSec), -17, 10);
    mixInto(out, scale(raw, envelope(heldSec, length, joins ? 0.08 : 0.26, release)), grid.sample(note.step), { gain: note.vel });
  });
  return out.left;
};

export const humTone = (audio: Float32Array): Float32Array =>
  eq(lowpass(audio, 780, 24), [
    { kind: "lowCut", hz: 105, slope: 12 },
    { kind: "bell", hz: 250, db: 2.5, q: 0.9 },
    { kind: "bell", hz: 1050, db: 5, q: 1.6 },
  ]);

const VIOLINS = zones("violins", [69, 72, 76, 79, 83, 86]);

export const playViolins = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  notes.forEach((note, index) => {
    const before = notes[index - 1];
    const joins = before !== undefined && note.step - (before.step + before.len) < 1.5;
    const heldSec = grid.sec(note.len);
    const release = 0.5;
    const length = seconds(heldSec + release);
    const zone = nearest(VIOLINS, note.midi);
    const source = sample(ASSETS + zone.id + ".flac");
    const origin = zone.midi + centsOf(zone.id) / 100;
    const path = new Float32Array(length);
    const from = joins ? before.midi : note.midi;
    for (let place = 0; place < length; place += 1) path[place] = 2 ** ((from + (note.midi - from) * smooth(place / seconds(0.16)) - origin) / 12);
    const begin = seconds(joins ? 2.2 : 1.2);
    const raw = varispeed({ left: source.left.subarray(begin), right: source.right.subarray(begin) }, path);
    const both = { left: levelled(raw.left, -17, 18), right: levelled(raw.right, -17, 18) };
    mixInto(out, scale(both, envelope(heldSec, length, joins ? 0.16 : 0.55, release)), grid.sample(note.step), { gain: db((note.vel - 1) * 14) });
  });
  return eq(out, [{ kind: "lowCut", hz: 420, slope: 24 }, { kind: "highShelf", hz: 6000, db: 1 }]);
};

export const playChatter = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  const muted = new Map<string, Float32Array>();
  notes.forEach((note, index) => {
    const midi = clamp(note.midi, 54, 78);
    const id = "mute/" + String(midi) + "-" + String((index % 2) + 1);
    const heldSec = grid.sec(note.len);
    const length = seconds(heldSec + 0.05);
    const raw = muted.get(id) ?? bowed({ midi, id }, new Float32Array(seconds(0.3)).fill(midi), 0.019);
    muted.set(id, raw);
    mixInto(out, scale(raw.slice(0, length), envelope(heldSec, length, 0.0015, 0.05)), grid.sample(note.step), {
      gain: 0.8 * db((note.vel - 1) * 26),
      pan: [0.55, -0.35, 0.1, -0.6][index % 4] ?? 0,
    });
  });
  return eq(out, [{ kind: "lowCut", hz: 330, slope: 24 }, { kind: "bell", hz: 2400, db: 4, q: 0.7 }, { kind: "highShelf", hz: 5500, db: 8 }]);
};

export const playPad = (grid: Grid, voices: ReadonlyArray<readonly Line[]>, open: Float32Array): Stereo => {
  const out = stereo(grid.length);
  voices.forEach((lines, voice) => {
    for (const { first, after, before } of joined(lines)) {
      const end = (after ?? first).step + (after ?? first).len + 0.5;
      const heldSec = grid.sec(end - first.step);
      const length = seconds(heldSec + 0.5);
      const slipFrom = first.slip === undefined ? length : grid.sample(first.slip.step) - grid.sample(first.step);
      const slipLength = first.slip === undefined ? 1 : seconds(grid.sec(first.slip.len));
      const from = before !== undefined && first.step - (before.step + before.len) < 1.5 ? before.midi : first.midi;
      const frequency = new Float32Array(length);
      const target = first.slip?.to ?? first.midi;
      for (let index = 0; index < length; index += 1) {
        frequency[index] = hz(from + (first.midi - from) * smooth(index / seconds(0.12)) + (target - first.midi) * smooth((index - slipFrom) / slipLength));
      }
      const tone = unison(SAW, frequency, length, { voices: 5, cents: 13, spread: 0.95, seed: "04/pad/" + String(voice) });
      mixInto(out, scale(tone, envelope(heldSec, length, 0.22, 0.45)), grid.sample(first.step), { gain: (voice === 3 ? 0.11 : 0.16) * first.vel });
    }
  });
  const cutoff = new Float32Array(grid.length);
  for (let index = 0; index < grid.length; index += 1) {
    const day = index / SR / grid.barSec;
    cutoff[index] = open[index]! * 2 ** (0.45 * Math.cos(2 * Math.PI * (day * 2 - 0.375)));
  }
  return highpass(lowpass(out, cutoff, 24), 210, 24);
};

export const swelled = (audio: Float32Array | Stereo, points: ReadonlyArray<readonly [sec: number, level: number]>): Stereo =>
  scale(toStereo(audio), curve(points.map(([sec, level]) => [sec, level] as const), lengthOf(audio)));

export const plucked = (frequency: number, length: number, decaySec: number): Float32Array =>
  fade(
    sine(frequency, length).map((value, index) => value * Math.exp(-index / (decaySec * SR))),
    0.0006,
    0.004,
  );

export const shapeOf = adsr;
