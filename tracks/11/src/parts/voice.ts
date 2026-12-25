import { existsSync, readFileSync } from "node:fs";
import {
  at,
  automate,
  chorus,
  compress,
  db,
  drive,
  echo,
  eq,
  fade,
  gained,
  highpass,
  limit,
  lowpass,
  mixInto,
  pitched,
  readAudio,
  reverb,
  rmsDb,
  scale,
  slice,
  SR,
  stereo,
  sum,
  svf,
  toMono,
  toStereo,
  type Grid,
  type Note,
  type Part,
  type Stereo,
} from "../../../../common/src/index.ts";
import { ASSETS, clearOf, closed, dip, holed, OPENING_HOP, openingOf, parted, rested, type Opening } from "../tools.ts";
import { lines, sungNotes, type Line, type Role } from "../melody.ts";
import { BRIDGE, CHANT, DROP1, DROP2, DROP3, FILL_RESTS, grid as whole, HUSHED, LAST, ROLL1, STOP, STROLL_RESTS, WEEK1, type Span } from "../form.ts";
import { kickHits, snareHits } from "./club.ts";

type Phone = { ph: string; at: number; dur: number };
type Take = { startSec: number; phones: Phone[]; pitch: number[]; frameSec: number };

const loaded = new Map<string, { audio: Float32Array; meta: Take }>();

export const take = (id: string, index: number): { audio: Float32Array; meta: Take } => {
  const name = id + "-" + String(index);
  const known = loaded.get(name);
  if (known !== undefined) return known;
  const path = ASSETS + "voice/" + name;
  if (!existsSync(path + ".wav")) throw new Error("歌がありません: " + name);
  const found = { audio: toMono(readAudio(path + ".wav")), meta: JSON.parse(readFileSync(path + ".json", "utf8")) as Take };
  loaded.set(name, found);
  return found;
};

type Splice = readonly [fromBar: number, take: number];
const COMPS: Record<string, readonly Splice[]> = {
  v1a: [[0, 2], [3, 0], [4, 2]],
  x1: [[0, 1], [1, 0], [2.35, 1], [4, 0], [4.6, 2]],
  x2: [[0, 0], [1, 2], [2, 0], [4, 2]],
};
const LEADS: Record<string, number> = { p1: 1, p2: 1, q1: 2, c1a: 1, c1b: 1, c1e: 1, c1g: 2, c1h: 2, c2a: 2, c2b: 1, c2c: 2, c3a: 2, c3d: 1, c3e: 1, c3f: 2 };
const ORDER: Record<string, readonly number[]> = {
  v1a: [2, 1, 0],
  g5: [1, 2, 0],
  g6: [1, 2, 0],
  q1: [1, 2, 0],
  c1c: [1, 0, 2],
  c1g: [1, 2, 0],
  c1h: [0, 2, 1],
  c2f: [2, 0, 1],
  c2h: [0, 2, 1],
  b2: [1, 2, 0],
  s4: [1, 2, 0],
  c3f: [0, 2, 1],
  c3h: [0, 2, 1],
  x1: [0, 2, 1],
  z1: [1, 0, 2],
};
const SAME: Record<string, readonly [id: string, take: number, bars: number]> = {
  v2b: ["v1b", 0, 7],
  c2e: ["c1e", 1, DROP2 - DROP1],
  c2g: ["c1g", 1, DROP2 - DROP1],
  c3c: ["c3a", 2, 4],
  w1: ["c3a", 2, WEEK1 + 5 - DROP3],
};

const order = (line: Line): readonly number[] => ORDER[line.id] ?? line.cast.map((_, index) => index);

type Placed = { audio: Float32Array; startSec: number };

const spliced = (line: Line, splices: readonly Splice[]): Placed => {
  const first = take(line.id, splices[0]![1]);
  const out = new Float32Array(first.audio.length);
  splices.forEach(([fromBar, number], index) => {
    const { audio, meta } = take(line.id, number);
    const shift = Math.round((meta.startSec - first.meta.startSec) * SR);
    const edge = (bar: number): number => Math.round((whole.sec(at(line.bar + bar, -1)) - first.meta.startSec) * SR);
    const from = index === 0 ? 0 : edge(fromBar);
    const next = splices[index + 1];
    const to = next === undefined ? out.length : edge(next[0]);
    const soft = 480;
    for (let place = Math.max(0, from - soft); place < Math.min(out.length, to + soft); place += 1) {
      const rise = index === 0 ? 1 : Math.min(1, Math.max(0, (place - from + soft) / (2 * soft)));
      const fall = next === undefined ? 1 : Math.min(1, Math.max(0, (to + soft - place) / (2 * soft)));
      out[place]! += (audio[place - shift] ?? 0) * Math.sin((rise * Math.PI) / 2) * Math.sin((fall * Math.PI) / 2);
    }
  });
  return { audio: out, startSec: first.meta.startSec };
};

const takeOf = (line: Line, slot: number): number | undefined => (slot === 0 ? LEADS[line.id] : undefined) ?? order(line)[slot];

const placedTake = (grid: Grid, line: Line, slot: number): Placed | undefined => {
  const same = SAME[line.id];
  if (same !== undefined && slot === 0) {
    const { audio, meta } = take(same[0], same[1]);
    return { audio, startSec: meta.startSec + same[2] * grid.barSec };
  }
  const comp = COMPS[line.id];
  if (comp !== undefined && slot === 0) return spliced(line, comp);
  const number = takeOf(line, slot);
  if (number === undefined) return undefined;
  const { audio, meta } = take(line.id, number);
  return { audio, startSec: meta.startSec };
};

const phonesOf = (line: Line, slot: number): Phone[] => {
  const same = slot === 0 ? SAME[line.id] : undefined;
  if (same !== undefined) return take(same[0], same[1]).meta.phones.map((phone) => ({ ...phone, at: phone.at + same[2] * whole.barSec }));
  const number = takeOf(line, slot);
  return number === undefined ? [] : take(line.id, number).meta.phones;
};

type Where = { slot: number; gainDb?: (line: Line) => number; pan?: number; lateMs?: number };

const place = (grid: Grid, which: (line: Line) => boolean, where: Where): Stereo => {
  const out = stereo(grid.length);
  for (const line of lines.filter(which)) {
    const placed = placedTake(grid, line, where.slot);
    if (placed === undefined) continue;
    mixInto(out, toStereo(placed.audio), Math.round((placed.startSec + (where.lateMs ?? 0) / 1000) * SR) + grid.sample(0), {
      gain: db(where.gainDb?.(line) ?? 0),
      pan: where.pan ?? 0,
    });
  }
  return out;
};

const deEss = (audio: Stereo, amount: number): Stereo => {
  const hiss = svf(audio, "band", 7200, 0.93);
  const kept = compress(hiss, { thresholdDb: -38, ratio: 1 + amount, attackMs: 0.6, releaseMs: 55, kneeDb: 8 });
  return sum(audio, scale(hiss, -1), kept);
};

type Tone = { driveDb: number; airDb: number; lowDb: number; squeeze: number; ess?: number; faceDb?: number };

const chain = (audio: Stereo, tone: Tone): Stereo => {
  const cut = highpass(audio, 124, 24);
  const warm = drive(cut, { shape: "tube", gainDb: tone.driveDb, bias: 0.08, trimDb: -tone.driveDb * 0.7 });
  const fast = compress(warm, { thresholdDb: -20, ratio: 3.5, attackMs: 3, releaseMs: 70, kneeDb: 8, makeupDb: 3 });
  const slow = compress(fast, { thresholdDb: -24, ratio: 1 + tone.squeeze, attackMs: 18, releaseMs: 190, kneeDb: 10, makeupDb: 2.5 });
  const smooth = deEss(slow, tone.ess ?? 2.4);
  const shaped = eq(smooth, [
    { kind: "bell", hz: 310, db: tone.lowDb, q: 0.9 },
    { kind: "bell", hz: 900, db: -1.5, q: 1.1 },
    { kind: "bell", hz: 3600, db: tone.faceDb ?? 2.2, q: 0.8 },
    { kind: "highShelf", hz: 9000, db: tone.airDb },
  ]);
  const fizz = highpass(drive(highpass(shaped, 5200, 24), { shape: "soft", gainDb: 12, trimDb: -9 }), 8500, 24);
  return limit(sum(shaped, gained(fizz, -13)), { ceilingDb: -3, releaseMs: 60 });
};

const is = (...roles: Role[]) => (line: Line): boolean => roles.includes(line.role);
const isHook = (line: Line): boolean => /^(?:c\d|x\d|w1)/u.test(line.id);
export const titleBars = lines.filter((line) => line.role === "lead" && isHook(line) && line.notes[0]?.text === "And").map(({ bar }) => bar);
const crowded = (line: Line): number => (/^(?:c3|x\d)/u.test(line.id) ? 0.8 : 0);

const leadGain = (line: Line): number => {
  if (/^v\db/u.test(line.id) || line.id === "w0" || line.id === "w2") return -0.5;
  if (/^v\da/u.test(line.id)) return 1;
  if (line.id.startsWith("p")) return 1.2;
  if (/^[qg]/u.test(line.id)) return -0.5;
  if (/^[bs]\d/u.test(line.id)) return 0.5;
  return 0;
};

const wordAt = (id: string, index: number, vowel: string, from = 0): Float32Array => {
  const { audio, meta } = take(id, index);
  const phone = meta.phones.filter(({ ph }) => ph === vowel)[from];
  if (phone === undefined) throw new Error("切り出す音がありません: " + id + " " + vowel);
  const start = Math.round((phone.at - meta.startSec - 0.045) * SR);
  return toMono(fade(slice(toStereo(audio), start, start + Math.round((phone.dur + 0.06) * SR)), 0.004, 0.05));
};

type Chop = { step: number; len: number; midi: number; vel: number; word: "day" | "Sun" };
const PHRASE: ReadonlyArray<readonly [step: number, len: number, midi: number, vel: number, word: Chop["word"]]> = [
  [3, 2, 75, 0.9, "Sun"],
  [6, 3, 72, 0.8, "day"],
  [11, 2, 70, 0.7, "day"],
  [14, 1, 70, 0.6, "Sun"],
  [19, 2, 75, 0.9, "Sun"],
  [22, 2, 72, 0.7, "day"],
  [24, 1, 72, 0.6, "day"],
  [26, 5, 70, 0.9, "day"],
];
const LATER: ReadonlyArray<readonly [step: number, len: number, midi: number, vel: number, word: Chop["word"]]> = [
  [6, 1, 82, 0.6, "Sun"],
  [7, 1, 82, 0.7, "Sun"],
  [14, 1, 79, 0.7, "day"],
  [15, 1, 82, 0.8, "Sun"],
  [22, 1, 82, 0.6, "Sun"],
  [23, 1, 82, 0.7, "Sun"],
  [30, 1, 84, 0.7, "day"],
  [31, 1, 82, 0.8, "Sun"],
];
const chopsFrom = (bar: number, phrase: typeof PHRASE): Chop[] => phrase.map(([step, len, midi, vel, word]) => ({ step: at(bar, step), len, midi, vel, word }));
const chopList: Chop[] = [
  ...[0, 2, 4, 6, 8, 10, 12].flatMap((bars) =>
    chopsFrom(ROLL1 + bars, PHRASE).map((chop) => (bars >= 8 && chop.midi === 70 && chop.step < at(ROLL1 + bars + 1) ? { ...chop, midi: 75 } : chop)),
  ),
  ...[DROP2 + 4, DROP2 + 12 - 2].flatMap((bar) => chopsFrom(bar, LATER)),
];
const toNote = ({ step, len, midi, vel, word }: Chop): Note => ({ step, len, midi, vel, tag: word });
const chopNotes = rested(holed(clearOf(chopList.map(toNote), sungNotes(["lead", "low", "high", "choir"])), HUSHED), FILL_RESTS);

const OPEN_SOUND = /^(?:SP|AP|cl|N|(?:ja|en)\/(?:[aiueoAIUEON]|a[aehowxy]+|e[hry]|i[hy]|o[wy]|u[hw]))$/u;
const VOWEL = /\/(?:[aiueoAIUEON]|a[aehowxy]+|e[hry]|i[hy]|o[wy]|u[hw])$/u;
const HISS = /\/(?:s|sh|ts|ch|z|j|zh)$/u;
const BREATH = /\/(?:f|h|hy|hh)$/u;
const NOISE = /\/(?:s|sh|ts|ch|z|j|zh|t|k|f|h|hh|p|th|v)$/u;

const bend = (out: Float32Array, grid: Grid, fromSec: number, toSec: number, gainDb: number, rampSec: number): void => {
  const gain = db(gainDb);
  const ramp = Math.round(rampSec * SR);
  const from = Math.round(fromSec * SR) + grid.sample(0);
  const to = Math.round(toSec * SR) + grid.sample(0);
  for (let index = Math.max(0, from - ramp); index < Math.min(out.length, to + ramp); index += 1) {
    const value = 1 + (gain - 1) * Math.min(1, (index - from + ramp) / ramp, (to + ramp - index) / ramp);
    out[index] = gain >= 1 ? Math.max(out[index]!, value) : Math.min(out[index]!, value);
  }
};

export const leadPhones = (): Phone[] => lines.filter(is("lead")).flatMap((line) => phonesOf(line, 0));

const during = (grid: Grid, sounds: RegExp, gainDb: number, rampSec: number): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  for (const { ph, at: from, dur } of leadPhones()) if (sounds.test(ph)) bend(out, grid, from, from + dur, gainDb, rampSec);
  return out;
};

export const hisses = (grid: Grid, depthDb: number): Float32Array => during(grid, NOISE, -depthDb, 0.012);

type Faint = { sounds: RegExp; lowHz: number; highHz: number; depth: number; shut: readonly Span[] };
const FAINT: readonly Faint[] = [
  { sounds: BREATH, lowHz: 900, highHz: 9000, depth: 2, shut: [] },
  { sounds: /\/(?:n|m|ny|my|ng|gy)$/u, lowHz: 250, highHz: 3200, depth: 2, shut: STROLL_RESTS },
  { sounds: /\/(?:k|t|p|ky|ch|g|d|b)$/u, lowHz: 1000, highHz: 9000, depth: 2, shut: [...STROLL_RESTS, ...FILL_RESTS] },
  { sounds: /\/(?:r|w|y|ry|v|z|j)$/u, lowHz: 400, highHz: 5000, depth: 1.5, shut: STROLL_RESTS },
];
const ENGLISH = 1.4;
const inside = (sec: number, spans: readonly Span[]): boolean => spans.some(([from, to]) => sec >= whole.sec(from - 1) && sec < whole.sec(to));

let opened: Opening | undefined;
export const leadOpening = (): Opening => {
  if (opened !== undefined) return opened;
  const phones = leadPhones();
  opened = openingOf(place(whole, is("lead"), { slot: 0, gainDb: leadGain }).left).map(({ hz, depth }) => {
    const wider = depth.slice();
    for (const { ph, at: from, dur } of phones) {
      const share = ph.startsWith("en/") ? ENGLISH : 1;
      const least = FAINT.find(({ sounds, lowHz, highHz, shut }) => sounds.test(ph) && hz >= lowHz && hz <= highHz && !inside(from, shut))?.depth ?? 0;
      const first = Math.max(0, Math.floor((from * SR) / OPENING_HOP) - 1);
      const last = Math.min(depth.length - 1, Math.ceil(((from + dur) * SR) / OPENING_HOP));
      for (let frame = first; frame <= last; frame += 1) wider[frame] = Math.max(wider[frame]!, depth[frame]! * share, least);
    }
    return { hz, depth: wider };
  });
  return opened;
};

const softened = (grid: Grid, which: (line: Line) => boolean, slot: number, lateMs: number): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  for (const phone of lines.filter(which).flatMap((line) => phonesOf(line, slot))) {
    if (!OPEN_SOUND.test(phone.ph)) bend(out, grid, phone.at + lateMs / 1000, phone.at + phone.dur + lateMs / 1000, -9.9, 0.01);
  }
  return out;
};

const STRUCK = [...kickHits, ...snareHits].map(({ step }) => whole.sec(step));
const inHole = (sec: number): boolean => HUSHED.some((bar) => sec > whole.sec(at(bar, 1)) && sec < whole.sec(at(bar, 3.9)));

const consonantLift = (line: Line, ph: string): number => {
  if (HISS.test(ph)) return isHook(line) ? 4.5 : 1.5;
  if (!isHook(line)) return 3;
  return BREATH.test(ph) ? 4 : 6;
};

const vowelLift = (before: string, { dur }: Phone, from: number): number => {
  if (BREATH.test(before)) return 0;
  if (VOWEL.test(before) && dur < 0.078) return 4.5;
  return STRUCK.some((sec) => Math.abs(sec - from) < 0.03) ? 3 : 0;
};

const said = (grid: Grid, voiced: Stereo): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  const lift = (from: number, to: number, gainDb: number): void => bend(out, grid, from, to, gainDb, 0.005);
  const sample = (sec: number): number => Math.min(grid.length, Math.max(0, Math.round(sec * SR) + grid.sample(0)));
  const levelOf = ({ at: from, dur }: Phone): number => rmsDb(voiced, sample(from), sample(from + dur));
  for (const line of lines.filter(is("lead"))) {
    const heads = /^p\d/u.test(line.id);
    const phones = phonesOf(line, 0);
    const vowels = phones.flatMap((phone, place) => (VOWEL.test(phone.ph) ? [{ place, level: levelOf(phone) }] : []));
    const beside = (index: number): number => Math.max(...vowels.toSorted((a, b) => Math.abs(a.place - index) - Math.abs(b.place - index)).slice(0, 2).map(({ level }) => level));
    phones.forEach((phone, index) => {
      const { ph, at: from, dur } = phone;
      const before = phones[index - 1]?.ph ?? "SP";
      if (VOWEL.test(ph)) lift(from - 0.004, from + Math.min(dur, 0.11), vowelLift(before, phone, from));
      if (OPEN_SOUND.test(ph) || (ph.startsWith("en/") && inHole(from))) return;
      const first = heads && ["SP", "AP"].includes(before);
      const room = isHook(line) ? Math.max(0, beside(index) + 1 - levelOf(phone)) : Infinity;
      lift(from, from + dur, Math.min(consonantLift(line, ph), room) + (first ? 2 : 0));
      if (first) lift(from + dur, from + dur + 0.045, 2.5);
    });
  }
  return out;
};

const eased = (grid: Grid): Float32Array =>
  automate(grid, [
    [0, 1],
    ...HUSHED.filter((bar) => bar < WEEK1).flatMap((bar): [number, number][] => [
      [at(bar, 1.5), 1],
      [at(bar, 2.1), db(-2)],
      [at(bar, 3.8), db(-2)],
      [at(bar, 4), 1],
    ]),
  ]);

const throws = (grid: Grid, dry: Stereo): Stereo => {
  const open = new Float32Array(grid.length);
  for (const line of lines.filter(is("lead"))) {
    const sung = line.notes.filter((note) => note.kind === "note" || note.kind === "hold");
    const end = sung.at(-1);
    if (end === undefined) continue;
    const from = grid.sample(end.step + Math.max(0, end.len - 4));
    const to = grid.sample(end.step + end.len);
    for (let index = from; index < to; index += 1) open[index] = Math.min(1, (index - from) / 2400, (to - index) / 1200);
  }
  const echoed = lowpass(echo(scale(dry, open), { sec: 3 * grid.stepSec, feedback: 0.48, pingPong: true, lowHz: 480, highHz: 4200 }), 6500, 12);
  return scale(echoed, dip(grid, sungNotes(["lead"]), 12));
};

const CHOIR_RESTS = FILL_RESTS.map(([from, to]) => [from - 1, to] as const);

const callsOf = (grid: Grid): Stereo => {
  const dry = place(grid, is("call"), { slot: 0, gainDb: (line) => (line.bar >= STOP ? 1 : 0) });
  const horn = compress(
    drive(eq(highpass(lowpass(dry, 3600, 24), 430, 24), [{ kind: "bell", hz: 1700, db: 6, q: 1.2 }]), { shape: "diode", gainDb: 9, trimDb: -6 }),
    { thresholdDb: -20, ratio: 4, makeupDb: 4 },
  );
  const station = echo(horn, { sec: 0.093, feedback: 0.32, pingPong: true, lowHz: 500, highHz: 3000 });
  return sum(horn, gained(station, -9), gained(reverb(horn, { decaySec: 1.9, size: 1.3, preDelayMs: 28, dampHz: 3200, lowCutHz: 500 }), -11));
};

export const voice: Record<string, Part> = {
  lead: {
    stem: "voice",
    kind: "voice",
    events: sungNotes(["lead"]),
    render: ({ grid }) => {
      const lead = is("lead");
      const near = chain(place(grid, (line) => lead(line) && !isHook(line), { slot: 0, gainDb: leadGain }), { driveDb: 4, airDb: 3.8, lowDb: 1, squeeze: 1.2 });
      const open = chain(place(grid, (line) => lead(line) && isHook(line), { slot: 0 }), { driveDb: 6, airDb: 3.5, lowDb: 0.8, squeeze: 1.8, ess: 1.2, faceDb: 3.2 });
      const louder = new Float32Array(grid.length).fill(1);
      for (const line of lines.filter((item) => lead(item) && crowded(item) > 0)) {
        const end = line.notes.at(-1)!;
        louder.fill(db(crowded(line)), grid.sample(at(line.bar)), grid.sample(end.step + end.len));
      }
      const voiced = sum(gained(near, -1.5), scale(open, louder));
      const lifted = scale(scale(voiced, said(grid, voiced)), eased(grid));
      const dry = parted(lifted, during(grid, BREATH, -9, 0.005), 4500, 0.7, "high");
      return sum(dry, gained(throws(grid, dry), -11));
    },
  },
  double: {
    stem: "backing",
    kind: "fx",
    render: ({ grid }) => {
      const doubled = (line: Line): boolean => line.role === "lead" && (isHook(line) || line.bar >= LAST);
      const left = scale(place(grid, doubled, { slot: 1, pan: -0.85, lateMs: 9 }), softened(grid, doubled, 1, 9));
      const right = scale(place(grid, doubled, { slot: 2, pan: 0.85, lateMs: 16 }), softened(grid, doubled, 2, 16));
      return chain(sum(left, right), { driveDb: 3, airDb: 4, lowDb: -2, squeeze: 2 });
    },
  },
  harmony: {
    stem: "backing",
    kind: "voice",
    events: sungNotes(["low", "high"]),
    render: ({ grid }) => {
      const tone: Tone = { driveDb: 3, airDb: 2, lowDb: -1, squeeze: 2 };
      const sides = [
        { which: is("low"), slot: 0, pan: -0.55, lateMs: 0 },
        { which: is("low"), slot: 1, pan: 0.7, lateMs: 13 },
        { which: is("high"), slot: 0, pan: 0.5, lateMs: 5 },
        { which: is("high"), slot: 1, pan: -0.75, lateMs: 17 },
      ];
      const base = sum(...sides.map(({ which, ...where }) => scale(place(grid, which, where), softened(grid, which, where.slot, where.lateMs))));
      const lonely = place(grid, (line) => line.role === "low" && line.cast.length === 1, { slot: 0, pan: 0.6, lateMs: 21 });
      return chain(sum(base, gained(lonely, -3)), tone);
    },
  },
  calls: {
    stem: "calls",
    kind: "voice",
    events: sungNotes(["call"]),
    render: ({ grid }) => callsOf(grid),
  },
  crowd: {
    stem: "crowd",
    kind: "voice",
    events: rested(sungNotes(["crowd"]), FILL_RESTS),
    render: ({ grid }) => {
      const people = [
        { slot: 0, pan: -0.35, lateMs: 0, gain: 0 },
        { slot: 1, pan: 0.3, lateMs: 7, gain: 1 },
        { slot: 2, pan: 0.75, lateMs: 15, gain: -2 },
        { slot: 3, pan: -0.8, lateMs: 21, gain: 0 },
        { slot: 0, pan: 0.95, lateMs: 34, gain: -6 },
        { slot: 1, pan: -0.95, lateMs: 41, gain: -6 },
      ];
      const together = sum(...people.map(({ slot, pan, lateMs, gain }) => place(grid, is("crowd"), { slot, pan, lateMs, gainDb: () => gain })));
      const loud = compress(drive(highpass(together, 130, 24), { shape: "tube", gainDb: 10, trimDb: -7 }), { thresholdDb: -20, ratio: 4, attackMs: 4, releaseMs: 60, makeupDb: 4 });
      const nearing = automate(grid, [
        [0, 800],
        [at(CHANT), 800],
        [at(CHANT + 1), 1500],
        [at(CHANT + 2), 3200],
        [at(CHANT + 3), 9000],
        [at(WEEK1) - 1, 17000],
        [at(WEEK1), 17000],
      ]);
      const wide = chorus(eq(lowpass(loud, nearing, 12), [{ kind: "bell", hz: 1400, db: 2, q: 0.8 }]), { mix: 0.35, depthMs: 4, rateHz: 0.7 });
      const shouted = scale(wide, closed(grid, FILL_RESTS));
      return sum(shouted, gained(reverb(shouted, { decaySec: 0.9, size: 0.9, preDelayMs: 9, dampHz: 6000, lowCutHz: 300 }), -13));
    },
  },
  choir: {
    stem: "choir",
    kind: "voice",
    events: rested(sungNotes(["choir"]), CHOIR_RESTS),
    render: ({ grid }) => {
      const sides = [
        { voice: "A", slot: 0, pan: -0.8, lateMs: 0 },
        { voice: "A", slot: 1, pan: 0.45, lateMs: 14 },
        { voice: "B", slot: 0, pan: 0.8, lateMs: 6 },
        { voice: "B", slot: 1, pan: -0.45, lateMs: 19 },
        { voice: "C", slot: 0, pan: -0.2, lateMs: 3 },
        { voice: "C", slot: 1, pan: 0.25, lateMs: 23 },
      ];
      const together = sum(...sides.map(({ voice: name, ...where }) => place(grid, (line) => line.role === "choir" && line.id.endsWith(name), where)));
      const soft = compress(highpass(together, 220, 12), { thresholdDb: -24, ratio: 2.5, attackMs: 20, releaseMs: 200, makeupDb: 4 });
      const distance = automate(grid, [
        [0, 1100],
        [at(DROP2 + 4), 1100],
        [at(DROP2 + 8), 3400],
        [at(BRIDGE), 2400],
        [at(DROP3) - 1, 2400],
        [at(DROP3), 9000],
        [at(LAST), 9000],
      ]);
      return scale(chorus(lowpass(soft, distance, 12), { mix: 0.4, depthMs: 6, rateHz: 0.35 }), closed(grid, CHOIR_RESTS, 0.12));
    },
  },
  chops: {
    stem: "chops",
    kind: "voice",
    events: chopNotes,
    render: ({ grid }) => {
      const out = stereo(grid.length);
      const sun = wordAt("c1a", 0, "en/ah");
      const day = wordAt("c1a", 0, "en/ey", 1);
      chopNotes.forEach((note, index) => {
        const isSun = note.tag === "Sun";
        const tuned = pitched(isSun ? sun : day, note.midi - (isSun ? 75 : 72));
        const length = Math.round(note.len * grid.stepSec * SR);
        const cut = fade(toStereo(tuned.slice(0, length)), 0.002, Math.min(0.05, note.len * grid.stepSec * 0.4));
        mixInto(out, cut, grid.sample(note.step), { gain: note.vel, pan: index % 2 === 0 ? -0.5 : 0.5 });
      });
      return chain(out, { driveDb: 7, airDb: 4, lowDb: -2, squeeze: 3 });
    },
  },
};

