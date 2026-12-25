import { clamp, db, drive, eq, highpass, hz, lowpass, mixInto, random, SR, stereo, type Stereo } from "../../../common/src/index.ts";

export type Span = readonly [phoneme: string, from: number, to: number];
export type Speech = { audio: Float32Array; spans: readonly Span[]; marks: Marks; median: number };
type Marks = { at: Float64Array; period: Float64Array; voiced: Uint8Array };

const FRAME = 240;

const pitchTrack = (audio: Float32Array): Float32Array => {
  const ratio = 6;
  const small = new Float32Array(Math.floor(audio.length / ratio));
  const smooth = lowpass(audio, 900, 24);
  for (let index = 0; index < small.length; index += 1) small[index] = smooth[index * ratio]!;
  const rate = SR / ratio;
  const shortest = Math.floor(rate / 360);
  const longest = Math.ceil(rate / 70);
  const window = Math.round(rate * 0.032);
  const frames = Math.floor(audio.length / FRAME);
  const out = new Float32Array(frames);
  let previous = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    const center = Math.round((frame * FRAME) / ratio);
    const from = center - Math.floor((window + longest) / 2);
    if (from < 0 || from + window + longest >= small.length) continue;
    let energy = 1e-9;
    for (let index = 0; index < window; index += 1) energy += small[from + index]! ** 2;
    if (energy / window < 2e-5) {
      previous = 0;
      continue;
    }
    let best = 0;
    let lagAt = 0;
    const scores = new Float32Array(longest + 2);
    for (let lag = shortest; lag <= longest; lag += 1) {
      let cross = 0;
      let other = 1e-9;
      for (let index = 0; index < window; index += 1) {
        const value = small[from + index + lag]!;
        cross += small[from + index]! * value;
        other += value * value;
      }
      let score = cross / Math.sqrt(energy * other);
      if (previous > 0) score -= 0.12 * Math.abs(Math.log2(lag / previous));
      score -= 0.0006 * lag;
      scores[lag] = score;
    }
    for (let lag = shortest + 1; lag < longest; lag += 1) {
      const score = scores[lag]!;
      if (score > best && score >= scores[lag - 1]! && score >= scores[lag + 1]!) {
        best = score;
        lagAt = lag;
      }
    }
    if (best < 0.55 || lagAt === 0) {
      previous = 0;
      continue;
    }
    previous = lagAt;
    const before = scores[lagAt - 1] ?? 0;
    const after = scores[lagAt + 1] ?? 0;
    const bend = before - 2 * scores[lagAt]! + after;
    const exact = lagAt + (Math.abs(bend) > 1e-9 ? (0.5 * (before - after)) / bend : 0);
    out[frame] = rate / clamp(exact, shortest, longest);
  }
  return out;
};

const markPeriods = (audio: Float32Array, track: Float32Array): Marks => {
  const at: number[] = [];
  const period: number[] = [];
  const voiced: number[] = [];
  const soft = lowpass(audio, 700, 12);
  let place = 0;
  let locked = false;
  while (place < audio.length) {
    const pitch = track[Math.min(track.length - 1, Math.round(place / FRAME))] ?? 0;
    if (pitch <= 0) {
      at.push(place);
      period.push(240);
      voiced.push(0);
      place += 240;
      locked = false;
      continue;
    }
    const size = SR / pitch;
    const reach = locked ? size * 0.22 : size * 0.6;
    let best = Math.round(place);
    let high = -Infinity;
    for (let index = Math.max(0, Math.round(place - reach)); index <= Math.min(audio.length - 1, place + reach); index += 1) {
      const value = soft[index]! - (locked ? Math.abs(index - place) * 1e-6 : 0);
      if (value > high) {
        high = value;
        best = index;
      }
    }
    if (at.length > 0 && best <= at[at.length - 1]!) best = Math.round(at[at.length - 1]! + size * 0.5);
    at.push(best);
    period.push(size);
    voiced.push(1);
    locked = true;
    place = best + size;
  }
  return { at: Float64Array.from(at), period: Float64Array.from(period), voiced: Uint8Array.from(voiced) };
};

const VOICED = new Set(["z", "b", "d", "n", "m", "ŋ", "ɹ", "w", "l"]);

const hummed = (track: Float32Array, spans: readonly Span[]): Float32Array => {
  const out = track.slice();
  const reach = 20;
  for (const [phoneme, from, to] of spans) {
    if (!VOICED.has(phoneme)) continue;
    const last = Math.min(track.length - 1, Math.floor((to * SR) / FRAME));
    for (let frame = Math.ceil((from * SR) / FRAME); frame <= last; frame += 1) {
      if (track[frame]! > 0) continue;
      let before = frame;
      let after = frame;
      while (before > 0 && frame - before < reach && track[before] === 0) before -= 1;
      while (after < track.length - 1 && after - frame < reach && track[after] === 0) after += 1;
      const low = track[before]!;
      const high = track[after]!;
      if (low === 0 && high === 0) continue;
      out[frame] = low === 0 ? high : high === 0 ? low : low + ((high - low) * (frame - before)) / (after - before);
    }
  }
  return out;
};

export const listen = (audio: Float32Array, spans: readonly Span[]): Speech => {
  const track = hummed(pitchTrack(audio), spans);
  const heard = Array.from(track).filter((value) => value > 0).sort((first, second) => first - second);
  return { audio, spans, marks: markPeriods(audio, track), median: heard[Math.floor(heard.length / 2)] ?? 150 };
};

export type Anchor = readonly [source: number, target: number];

export const resing = (
  speech: Speech,
  anchors: readonly Anchor[],
  pitchAt: (sec: number) => number | undefined,
  options: { breath?: number } = {},
): Float32Array => {
  const { audio, marks } = speech;
  const first = anchors[0]!;
  const last = anchors[anchors.length - 1]!;
  const lead = first[1];
  const length = Math.round((last[1] - lead) * SR);
  const out = new Float32Array(length + 1200);
  const sourceAt = (target: number): number => {
    for (let index = 1; index < anchors.length; index += 1) {
      const next = anchors[index]!;
      if (target > next[1] && index < anchors.length - 1) continue;
      const before = anchors[index - 1]!;
      return before[0] + ((next[0] - before[0]) * (target - before[1])) / Math.max(1e-6, next[1] - before[1]);
    }
    return last[0];
  };
  let cursor = 0;
  let place = 0;
  while (place < length) {
    const target = lead + place / SR;
    const wanted = sourceAt(target) * SR;
    while (cursor + 1 < marks.at.length && Math.abs(marks.at[cursor + 1]! - wanted) <= Math.abs(marks.at[cursor]! - wanted)) cursor += 1;
    while (cursor > 0 && Math.abs(marks.at[cursor - 1]! - wanted) < Math.abs(marks.at[cursor]! - wanted)) cursor -= 1;
    const center = marks.at[cursor]!;
    const size = marks.period[cursor]!;
    const voiced = marks.voiced[cursor]! === 1;
    const pitch = pitchAt(target);
    const move = voiced && pitch !== undefined ? SR / pitch : size;
    const reach = Math.round(voiced ? Math.min(size, move * 1.6) : 240);
    const scaleBy = voiced ? Math.min(1.25, move / size) ** 0.5 : 1;
    for (let index = -reach; index <= reach; index += 1) {
      const from = Math.round(center) + index;
      const to = Math.round(place) + index;
      if (from < 0 || from >= audio.length || to < 0 || to >= out.length) continue;
      out[to]! += audio[from]! * (0.5 + 0.5 * Math.cos((Math.PI * index) / reach)) * scaleBy * (voiced ? 1 : (options.breath ?? 1));
    }
    place += move;
  }
  return out;
};

export const hold = (speech: Speech, sec: number, frequency: number, options: { attackSec: number; seed: string }): Float32Array => {
  const dice = random(options.seed);
  const from = speech.spans.find((span) => span[0] === "ə")!;
  const to = speech.spans.find((span) => span[0] === "ʊ")!;
  const low = Math.round(from[1] * SR);
  const high = Math.round((to[1] + (to[2] - to[1]) * 0.35) * SR);
  const { marks, audio } = speech;
  const inside = Array.from(marks.at.keys()).filter((index) => marks.voiced[index] === 1 && marks.at[index]! > low && marks.at[index]! < high);
  const release = 0.16;
  const length = Math.round((sec + release) * SR);
  const out = new Float32Array(length + 1200);
  if (inside.length < 4) return out;
  const rate = dice.range(4.7, 6);
  const phase = dice.range(0, 6);
  let place = 0;
  let cursor = 0;
  let heading = 1;
  while (place < length) {
    const at = place / SR;
    const mark = inside[clamp(Math.round(cursor + dice.gauss() * 1.2), 0, inside.length - 1)]!;
    const size = marks.period[mark]!;
    const bend = 2 ** ((0.16 * clamp((at - 0.25) / 0.4, 0, 1) * Math.sin(2 * Math.PI * rate * at + phase) - 0.7 * Math.exp(-at / 0.03) + dice.gauss() * 0.03) / 12);
    const move = SR / (frequency * bend);
    const reach = Math.round(Math.min(size, move * 1.6));
    const rise = Math.sin(clamp(at / options.attackSec, 0, 1) * (Math.PI / 2)) ** 2;
    const fall = at < sec ? 1 : Math.cos(clamp((at - sec) / release, 0, 1) * (Math.PI / 2)) ** 2;
    const gain = Math.min(1.25, move / size) ** 0.5 * rise * fall;
    for (let index = -reach; index <= reach; index += 1) {
      const source = Math.round(marks.at[mark]!) + index;
      const target = Math.round(place) + index;
      if (source < 0 || source >= audio.length || target < 0 || target >= out.length) continue;
      out[target]! += audio[source]! * (0.5 + 0.5 * Math.cos((Math.PI * index) / reach)) * gain;
    }
    place += move;
    cursor += heading * 0.6;
    if (cursor > inside.length - 1 || cursor < 0) heading = -heading;
  }
  return out;
};

export type Syllable = {
  onset: string;
  vowel: readonly string[];
  step: number;
  len: number;
  midi: number;
  from?: number;
  burstMs?: number;
  coda?: ReadonlyArray<readonly [phoneme: string, ms: number]>;
};

const find = (spans: readonly Span[], phoneme: string, after: number): number => {
  for (let index = after; index < spans.length; index += 1) if (spans[index]![0] === phoneme) return index;
  throw new Error("音素がありません: " + phoneme);
};

const burstIn = (audio: Float32Array, from: number, to: number): number => {
  const start = Math.max(0, Math.round((from - 0.03) * SR));
  const hiss = highpass(audio.slice(start, Math.round((to + 0.01) * SR)), 1500, 12);
  const hop = 96;
  const levels = Array.from({ length: Math.floor(hiss.length / hop) }, (_, frame) => {
    let power = 1e-9;
    for (let index = frame * hop; index < (frame + 1) * hop; index += 1) power += hiss[index]! ** 2;
    return 10 * Math.log10(power / hop);
  });
  let best = 0;
  let steepest = -Infinity;
  for (let frame = 3; frame + 2 < levels.length; frame += 1) {
    const rise = Math.max(-60, levels[frame]!, levels[frame + 1]!) - Math.max(-60, (levels[frame - 1]! + levels[frame - 2]! + levels[frame - 3]!) / 3);
    if (rise <= steepest) continue;
    steepest = rise;
    best = frame;
  }
  return (start + best * hop) / SR;
};

export const alignTo = (
  speech: Speech,
  words: readonly Syllable[],
  stepSec: number,
): { anchors: Anchor[]; pitchAt: (sec: number) => number } => {
  const anchors: Anchor[] = [];
  let cursor = 0;
  words.forEach((word, index) => {
    const { spans } = speech;
    const consonant = word.onset === "" ? -1 : find(spans, word.onset, cursor);
    const voicedAt = find(spans, word.vowel[0]!, Math.max(cursor, consonant));
    const stressed = voicedAt > 0 && (spans[voicedAt - 1]![0] === "ˈ" || spans[voicedAt - 1]![0] === "ˌ");
    const vowelAt = stressed ? voicedAt - 1 : voicedAt;
    let vowelEnd = voicedAt;
    for (const part of word.vowel.slice(1)) vowelEnd = find(spans, part, vowelEnd);
    cursor = vowelEnd + 1;
    const start = word.step * stepSec;
    const vowelFrom = spans[vowelAt]![1];
    const vowelTo = spans[vowelEnd]![2];
    const consonantFrom = consonant < 0 ? vowelFrom : spans[consonant]![1];
    const ahead = Math.min(0.075, vowelFrom - consonantFrom);
    if (consonant >= 0 && word.burstMs !== undefined) {
      const burst = burstIn(speech.audio, consonantFrom, vowelFrom);
      const lead = word.burstMs / 1000;
      anchors.push([burst - 0.03, start - lead - 0.03], [Math.min(burst, vowelFrom - 0.004), start - lead]);
    } else if (consonant >= 0) {
      anchors.push([vowelFrom - ahead, start - ahead]);
    }
    anchors.push([vowelFrom, start]);
    const next = words[index + 1];
    const tail = next === undefined ? Math.min(0.16, (spans[spans.length - 1]?.[2] ?? vowelTo) - vowelTo) : 0;
    const end = start + word.len * stepSec;
    anchors.push([vowelTo, Math.max(start + 0.05, end - 0.02)]);
    let closing = Math.max(start + 0.05, end - 0.02);
    for (const [phoneme, ms] of word.coda ?? []) {
      const place = find(spans, phoneme, cursor);
      cursor = place + 1;
      closing += ms / 1000;
      anchors.push([spans[place]![2], closing]);
    }
    if (next === undefined) anchors.push([vowelTo + tail, Math.max(start + 0.05, end - 0.02) + tail]);
  });
  const clean = anchors
    .toSorted((first, second) => first[1] - second[1])
    .filter((anchor, index, all) => index === 0 || anchor[1] - all[index - 1]![1] > 0.002);
  return {
    anchors: clean,
    pitchAt: (sec) => {
      let current = words[0]!;
      let index = 0;
      while (index + 1 < words.length && sec >= words[index + 1]!.step * stepSec - 0.012) {
        index += 1;
        current = words[index]!;
      }
      const passed = sec - current.step * stepSec;
      const start = current.from ?? words[index - 1]?.midi ?? current.midi - 2;
      const amount = clamp(passed / 0.055, 0, 1);
      return current.midi + (start - current.midi) * (1 - amount) ** 2;
    },
  };
};

export type Crowd = {
  people: number;
  seed: string;
  lateMs?: number;
  spread?: number;
  detune?: number;
  near?: number;
  yell?: number;
  breath?: number;
  octave?: (speech: Speech, index: number) => number;
};

export const assemble = (
  length: number,
  voices: readonly Speech[],
  words: readonly Syllable[],
  stepSec: number,
  crowd: Crowd,
): Stereo => {
  const out = stereo(length);
  const dice = random(crowd.seed);
  const padding = 0.1;
  for (let person = 0; person < crowd.people; person += 1) {
    const speech = voices[person % voices.length]!;
    const octave = crowd.octave?.(speech, person) ?? (speech.median < 160 ? 0 : dice.next() < 0.5 ? 0 : 12);
    const plan = alignTo(speech, words, stepSec);
    const drift = dice.gauss() * (crowd.detune ?? 0.22);
    const wobble = dice.range(4.6, 6.2);
    const phase = dice.range(0, 6);
    const sung = resing(
      speech,
      plan.anchors.map(([source, target]) => [source, target + padding] as const),
      (sec) => hz(plan.pitchAt(sec - padding) + octave + drift + 0.18 * Math.sin(2 * Math.PI * wobble * sec + phase)),
      { breath: crowd.breath ?? 1 },
    );
    const distance = dice.next();
    const near = crowd.near ?? 0.5;
    const shaped = lowpass(sung, 9000 - 5500 * distance * (1 - near * 0.5), 12);
    const late = dice.gauss() * ((crowd.lateMs ?? 16) / 1000) + distance * (crowd.spread ?? 0.02);
    mixInto(out, shaped, ((plan.anchors[0]?.[1] ?? 0) + late) * SR, {
      gain: db(-3 - 9 * distance),
      pan: dice.range(-0.95, 0.95),
    });
  }
  const push = crowd.yell ?? 6;
  return eq(drive(highpass(out, 140, 12), { shape: "tube", gainDb: push - 10 * Math.log10(crowd.people), trimDb: -2, oversample: 2 }), [
    { kind: "bell", hz: 2100, db: 3, q: 0.7 },
    { kind: "bell", hz: 420, db: -2, q: 0.9 },
  ]);
};
