import {
  at,
  byTime,
  clip,
  convolveStereo,
  db,
  defineSong,
  drive,
  duck,
  eq,
  fade,
  gained,
  highpass,
  humanize,
  hush,
  knocks,
  lowpass,
  mixInto,
  needle,
  produce,
  sample,
  scale,
  seated,
  seconds,
  slice,
  SR,
  stereo,
  strike,
  strokes,
  sum,
  toStereo,
  width,
  type Grid,
  type Note,
  type RenderContext,
  type Stereo,
} from "../../../common/src/index.ts";
import { deep, gateOf, reese } from "./bass.ts";
import { boom } from "./boom.ts";
import { bowed, chime } from "./bowed.ts";
import { bells, bus, crashes, ghosts, hats, kick, looseHats, openHats, rides, snare } from "./drums.ts";
import {
  AFTERSHOCKS,
  CHORD,
  DROP_BASS,
  DRUM_LEVEL,
  DRUMS,
  EARTH_BAR,
  EARTH_CHORD,
  FIFTHS,
  FILL,
  FILL_BELL,
  FILL_KICK,
  FILL_ORGAN,
  HEADS,
  HYMN,
  KNOCKS,
  LAST_QUESTION,
  LEFT_BEHIND,
  MELODY,
  PILE,
  QUESTIONS,
  QUOTES,
  REED_BASS,
  RING_BRIGHT,
  RING_DRIVE,
  RING_LUFS,
  ROOT,
  SCRATCHES,
  THIRD,
  THIRD_LABELS,
  TONES_LEVEL,
  TONICS,
  TRACK,
  WALKED,
  plain,
} from "./music.ts";
import { asking, pipes, ranks, type Rank } from "./organ.ts";
import { BARS, BPM, FIFTH, NEUTRAL, PLAN, TAIL_SEC, barOf } from "./plan.ts";
import { QUOTE_LEAD_SEC, quoteFile } from "./quotes.ts";
import { ring, type RingNote, type Shade } from "./ring.ts";
import { ASSETS } from "./sources.ts";
import { audible, gainOf, inside, shadeOf, windows, type Span } from "./time.ts";
import { askedAloud, ASKED_LEAD_SEC } from "./voice.ts";

const DROP_SPANS: readonly Span[] = [
  [barOf("drop1a"), barOf("hollow")],
  [barOf("drop2a"), barOf("subtract")],
];

const UNDA_HZ = 1.4333;

const glassWide = (grid: Grid, list: readonly RingNote[]): Stereo =>
  sum(
    bowed(
      grid,
      list.filter((note) => note.midi < 63),
      { above: 12 },
    ),
    bowed(
      grid,
      list.filter((note) => note.midi >= 63),
    ),
  );

const glassy = (grid: Grid, list: readonly RingNote[]): Stereo => {
  const middle = list.filter((note) => note.midi > 46 && note.midi < 63);
  return sum(bowed(grid, middle, { above: 12 }), gained(bowed(grid, middle, { above: 24 }), -7));
};

const tones = (stem: string, list: readonly RingNote[], events: readonly Note[] = plain(list)) =>
  ({
    stem,
    kind: "note",
    events,
    render: ({ grid }: RenderContext) => sum(gained(ring(grid, list, RING_BRIGHT), -10), gained(glassy(grid, list), 0)),
  }) as const;

const stacked = (list: readonly RingNote[]) =>
  ({
    stem: "tones",
    kind: "note",
    events: plain(list),
    render: ({ grid }: RenderContext) => sum(gained(ring(grid, list, RING_BRIGHT), -10), glassWide(grid, list)),
  }) as const;

const STRIKES = byTime([{ step: 0, vel: 1 }], AFTERSHOCKS, [{ step: at(CHORD), vel: 0.36 }]);

const CHORD_BELLS = [64, 64 + NEUTRAL, 64 + FIFTH, 76] as const;

const bellsAt = (step: number): readonly number[] => {
  const shaken = AFTERSHOCKS.findIndex((hit) => hit.step === step);
  if (shaken < 0) return CHORD_BELLS;
  const arriving = TONICS.filter(({ moves }) => moves === shaken).map(({ target }) => target + 12 * Math.max(0, Math.ceil((64 - target) / 12)) - 12 * Math.max(0, Math.ceil((target - 84) / 12)));
  return [...new Set([64, ...arriving])];
};

const EARTH_BELLS: readonly Note[] = STRIKES.flatMap(({ step, vel }) => bellsAt(step).map((midi, index) => ({ step, len: 40, midi, vel: vel * [1, 0.8, 0.86, 0.6][index]! })));

const punch = (grid: Grid, kickDb: number, snareDb: number, releaseMs = 120): Float32Array => {
  const low = duck(grid, DRUMS.kick, { depthDb: kickDb, holdMs: 20, releaseMs });
  const high = duck(grid, DRUMS.snare, { depthDb: snareDb, holdMs: 15, releaseMs: releaseMs * 0.8 });
  return low.map((value, index) => value * high[index]!);
};

const held = (audio: Stereo, grid: Grid, floorDb?: number): Stereo => scale(audio, hush(grid, HEADS, floorDb === undefined ? {} : { floorDb }));

const energy = (response: Stereo): Stereo => {
  let power = 0;
  for (let index = 0; index < response.left.length; index += 1) power += response.left[index]! ** 2 + response.right[index]! ** 2;
  return scale(response, 1 / Math.sqrt(power / 2));
};

const undaMaris = (
  grid: Grid,
  score: readonly Note[],
  rank: Rank,
  options: { above?: number; spread?: number; releaseSec?: number; perBar?: number } = {},
): Stereo => {
  const list = audible(grid, score);
  if (list.length === 0) return stereo(grid.length);
  const above = options.above ?? 0;
  const pitches = list.map((note) => note.midi + above);
  const zones = ranks(rank, Math.min(...pitches), Math.max(...pitches));
  const half = ((options.perBar ?? 4) / 4) * UNDA_HZ;
  const spread = options.spread ?? 0.5;
  const shared = { above, releaseSec: options.releaseSec ?? 0.16, earlyMs: 12 };
  return sum(pipes(grid, list, zones, { ...shared, beatHz: -half, pan: -spread }), pipes(grid, list, zones, { ...shared, beatHz: half, pan: spread }));
};

const plenum = (grid: Grid, list: readonly Note[]): Stereo =>
  sum(
    undaMaris(grid, list, "principal", { spread: 0.35, releaseSec: 0.1 }),
    gained(undaMaris(grid, list, "principal", { above: 12, spread: 0.7, releaseSec: 0.1 }), -5),
    gained(undaMaris(grid, list, "principal", { above: -12, spread: 0.6, releaseSec: 0.1, perBar: 2 }), -4),
  );

const askWith = (grid: Grid, list: readonly Note[], rank: Rank, above = 0, spread = 0.4): Stereo => {
  const pitches = list.map((note) => note.midi + above);
  const bar = Math.floor(Math.min(...list.map((note) => note.step)) / 16);
  return windows(grid, [[bar, bar + 2]], 0.5, (local) => {
    const zones = ranks(rank, Math.min(...pitches), Math.max(...pitches));
    return sum(
      asking(local, list, zones, { above, beatHz: -UNDA_HZ, pan: -spread }),
      asking(local, list, zones, { above, beatHz: UNDA_HZ, pan: spread }),
    );
  });
};

const QUIET_LEAD = byTime(MELODY.ring, MELODY.solo);
const LEAD = byTime(MELODY.drop2a, MELODY.drop2b, MELODY.drop2c);
const ROOM_FOR_LEAD: Shade = [
  [0, 4],
  [at(barOf("drop2a")), 4],
  [at(barOf("drop2a")), 5],
  [at(barOf("drop2c")), 5],
  [at(barOf("drop2c")), 8],
];

const makingRoom = (audio: Stereo, grid: Grid): Stereo => {
  const sung = byTime(MELODY.answer, LEAD).map((note) => ({ ...note, vel: 1 }));
  const gate = gateOf(grid, sung, 12, 90);
  const depth = shadeOf(grid, ROOM_FOR_LEAD);
  const low = lowpass(audio, 420, 12);
  const high = sum(audio, scale(low, -1));
  return sum(low, scale(high, gate.map((value, index) => db(-value * depth[index]!))));
};

const SNARES = (): Stereo[] => [snare(47, 1), snare(48, 2), snare(49, 3)];

export default defineSong({
  track: TRACK,
  title: "Still Ringing",
  bpm: BPM,
  sections: PLAN,
  tailSec: TAIL_SEC,
  parts: {
    root: tones("ring", ROOT),
    third: tones("ring", THIRD, THIRD_LABELS),
    fifth: tones("ring", FIFTHS),
    earthchord: tones("ring", EARTH_CHORD),
    pile: stacked(PILE),
    left: stacked(LEFT_BEHIND),
    flute: {
      stem: "organ",
      kind: "note",
      events: QUIET_LEAD,
      render: ({ grid }) => sum(undaMaris(grid, QUIET_LEAD, "flute"), gained(undaMaris(grid, QUIET_LEAD, "flute", { above: 12, spread: 0.7 }), -10)),
    },
    principal: {
      stem: "organ",
      kind: "note",
      events: MELODY.theme,
      render: ({ grid }) =>
        sum(undaMaris(grid, MELODY.theme, "principal"), gained(undaMaris(grid, MELODY.theme, "flute", { above: 12, spread: 0.8 }), -8)),
    },
    walked: {
      stem: "organ",
      kind: "note",
      events: WALKED,
      render: ({ grid }) =>
        windows(grid, [[barOf("theme"), barOf("drop1a")]], 0.3, (local) => gained(pipes(local, WALKED, ranks("flute", 40, 48), { releaseSec: 0.12, earlyMs: 14 }), -4)),
    },
    answer: {
      stem: "lead",
      kind: "note",
      events: MELODY.answer,
      render: ({ grid }) =>
        gained(sum(undaMaris(grid, MELODY.answer, "flute", { releaseSec: 0.12 }), gained(undaMaris(grid, MELODY.answer, "principal", { above: 12, spread: 0.7 }), -8)), 0.5),
    },
    lead: { stem: "lead", kind: "note", events: LEAD, render: ({ grid }) => plenum(grid, LEAD) },
    question: {
      stem: "organ",
      kind: "note",
      events: QUESTIONS.flatMap(({ notes }) => notes),
      render: ({ grid }) => {
        const [first, second, last] = QUESTIONS;
        return sum(
          askWith(grid, first.notes, "flute"),
          gained(askWith(grid, first.notes, "principal", 12, 0.6), -12),
          askWith(grid, second.notes, "principal"),
          gained(askWith(grid, second.notes, "principal", 12, 0.6), -7),
          gained(askWith(grid, last.notes, "principal"), -3),
          gained(askWith(grid, last.notes, "flute", 12, 0.6), -6),
        );
      },
    },
    soprano: {
      stem: "choir",
      kind: "note",
      events: MELODY.hymn,
      render: ({ grid }) =>
        sum(undaMaris(grid, MELODY.hymn, "principal"), gained(undaMaris(grid, MELODY.hymn, "principal", { above: 12, spread: 0.7 }), -9)),
    },
    alto: { stem: "choir", kind: "note", events: HYMN.alto, render: ({ grid }) => undaMaris(grid, HYMN.alto, "principal", { spread: 0.6 }) },
    tenor: { stem: "choir", kind: "note", events: HYMN.tenor, render: ({ grid }) => undaMaris(grid, HYMN.tenor, "principal", { spread: 0.75, perBar: 2 }) },
    pedal: {
      stem: "choir",
      kind: "note",
      events: HYMN.bass,
      render: ({ grid }) =>
        windows(grid, [[barOf("break") + 8, barOf("gather")]], 0.5, (local) =>
          sum(
            gained(pipes(local, HYMN.bass, ranks("reed", 38, 52), { releaseSec: 0.2, earlyMs: 12 }), -7),
            gained(pipes(local, HYMN.bass, ranks("principal", 38, 52), { releaseSec: 0.2, earlyMs: 12 }), -1),
            gained(pipes(local, HYMN.bass, ranks("principal", 26, 40), { above: -12, releaseSec: 0.2, earlyMs: 12 }), 0),
          ),
        ),
    },
    sub: {
      stem: "bass",
      kind: "note",
      events: DROP_BASS,
      render: ({ grid }) =>
        windows(grid, DROP_SPANS, 0.2, (local, span) => gained(toStereo(deep(local, inside(DROP_BASS, span))), -7)),
    },
    reese: {
      stem: "bass",
      kind: "note",
      events: DROP_BASS,
      sounding: 12,
      render: ({ grid }) =>
        windows(grid, DROP_SPANS, 0.2, (local, span) =>
          scale(
            reese(local, inside(DROP_BASS, span).map((note) => ({ ...note, midi: note.midi + 12 })), {
              perBar: [
                [at(32), 1],
                [at(48), 1],
                [at(48), 2],
                [at(104), 2],
                [at(104), 1],
                [at(120), 1],
                [at(120), 2],
                [at(136), 2],
                [at(136), 4],
              ],
              cutoff: [
                [at(32), 1500],
                [at(47), 2300],
                [at(48), 1900],
                [at(63), 3400],
                [at(104), 1400],
                [at(119), 2200],
                [at(120), 2000],
                [at(135), 3600],
                [at(136), 3000],
                [at(152), 5200],
              ],
              driveDb: [
                [at(32), 11],
                [at(63), 14],
                [at(104), 11],
                [at(152), 16],
              ],
            }),
            db(-6),
          ),
        ),
    },
    reed: {
      stem: "bass",
      kind: "note",
      events: REED_BASS,
      sounding: 12,
      render: ({ grid }) =>
        windows(grid, [[48, 64], [136, 152]], 0.2, (local) =>
          highpass(pipes(local, REED_BASS, ranks("reed", 40, 56), { above: 12, releaseSec: 0.05, earlyMs: 14 }), 110, 24),
        ),
    },
    stabs: {
      stem: "lead",
      kind: "note",
      events: FILL_ORGAN,
      render: ({ grid }) => plenum(grid, FILL_ORGAN),
    },
    kick: {
      stem: "drums",
      kind: "drum",
      events: DRUMS.kick,
      render: ({ grid }) => strike(grid, humanize(DRUMS.kick, "kick", 0.03), [kick(1), kick(2)], { velocityDb: 14, choke: true, fadeSec: 0.01 }),
    },
    snare: {
      stem: "drums",
      kind: "drum",
      events: DRUMS.snare,
      render: ({ grid }) => strike(grid, humanize(DRUMS.snare, "snare", 0.02), SNARES(), { velocityDb: 14 }),
    },
    fill: {
      stem: "drums",
      kind: "drum",
      events: FILL,
      render: ({ grid }) => gained(strike(grid, FILL, SNARES(), { velocityDb: 13, choke: true, fadeSec: 0.01, pitch: (hit) => (1 - hit.vel) * -5 }), 1),
    },
    kickroll: {
      stem: "drums",
      kind: "drum",
      events: FILL_KICK,
      render: ({ grid }) => strike(grid, FILL_KICK, kick(2), { velocityDb: 14, choke: true, fadeSec: 0.006, pitch: (hit) => (1 - hit.vel) * -6 }),
    },
    bell: {
      stem: "drums",
      kind: "drum",
      midiKey: 53,
      events: FILL_BELL,
      render: ({ grid }) => gained(strike(grid, FILL_BELL, bells(), { velocityDb: 13, pan: 0.2, fadeSec: 0.2 }), -1),
    },
    ghost: {
      stem: "drums",
      kind: "drum",
      events: DRUMS.ghost,
      render: ({ grid }) => gained(strike(grid, humanize(DRUMS.ghost, "ghost", 0.12), ghosts(), { velocityDb: 20 }), 0),
    },
    hat: {
      stem: "drums",
      kind: "drum",
      events: DRUMS.hat,
      render: ({ grid }) => gained(strike(grid, humanize(DRUMS.hat, "hat", 0.1), [...hats(4), ...hats(5)], { velocityDb: 22, pan: 0.22 }), -7),
    },
    open: {
      stem: "drums",
      kind: "drum",
      events: DRUMS.open,
      render: ({ grid }) => gained(strike(grid, humanize(DRUMS.open, "open", 0.1), [...looseHats(5), ...openHats()], { velocityDb: 20, pan: -0.25, maxSec: 0.16, fadeSec: 0.05 }), -9),
    },
    ride: {
      stem: "drums",
      kind: "drum",
      events: DRUMS.ride,
      render: ({ grid }) => gained(strike(grid, humanize(DRUMS.ride, "ride", 0.08), [...rides(7), ...rides(9)], { velocityDb: 20, pan: 0.35, maxSec: 0.5, fadeSec: 0.2 }), -8),
    },
    crash: {
      stem: "drums",
      kind: "drum",
      events: DRUMS.crash,
      render: ({ grid }) => gained(strike(grid, DRUMS.crash, crashes(), { velocityDb: 20 }), -7),
    },
    knock: {
      stem: "hand",
      kind: "drum",
      events: KNOCKS,
      render: ({ grid }) => strike(grid, KNOCKS, knocks({ hz: 202, from: 0.85 })),
    },
    needle: {
      stem: "hand",
      kind: "fx",
      events: SCRATCHES,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const pool = strokes({ from: 0.35, to: 0.65 });
        SCRATCHES.forEach((hit, index) => mixInto(out, seated(pool[(index * 7) % pool.length]!), grid.sample(hit.step), { gain: db(-7) * hit.vel }));
        const shock = needle(sample(ASSETS + "earth/strike.wav"), seconds(4), { seed: "shock", floor: 0.03 });
        mixInto(out, seated(fade(shock, 0.001, 1)), 0, { gain: db(-11) });
        return sum(
          out,
          windows(grid, [[EARTH_BAR + 2, BARS]], TAIL_SEC, (local) =>
            gained(seated(fade(needle(sample(ASSETS + "earth/hum.wav"), local.length, { seed: "calm", floor: 0.1, exponent: 1.2 }), 6, 3)), -15),
          ),
        );
      },
    },
    aftershock: {
      stem: "earth",
      kind: "drum",
      events: STRIKES,
      render: ({ grid }) => gained(strike(grid, STRIKES, boom(), { velocityDb: 13 }), 3),
    },
    chime: {
      stem: "earth",
      kind: "note",
      events: EARTH_BELLS,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const pool = new Map(EARTH_BELLS.map(({ midi }) => [midi, chime(midi, 6)]));
        const place = [-0.3, 0.3, -0.1, 0.1];
        EARTH_BELLS.forEach(({ step, midi, vel }, index) =>
          mixInto(out, pool.get(midi)!, grid.sample(step), { gain: db(-12 + (vel - 1) * 15), pan: place[index % 4]! }),
        );
        return out;
      },
    },
    sea: {
      stem: "earth",
      kind: "fx",
      events: [
        { step: 0, vel: 0.8 },
        { step: at(EARTH_BAR + 1), vel: 0.6 },
      ],
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const sea = sample(ASSETS + "earth/sea.wav");
        mixInto(out, fade(sea, 0.02, 2), 0);
        mixInto(out, fade(sea, 4, 5), grid.sample(at(EARTH_BAR + 1)));
        return scale(
          out,
          gainOf(grid, [
            [0, -3],
            ...[1, 2, 4, 7, 11].flatMap((bar, index): Array<readonly [number, number]> => [
              [at(bar), -3 - index * 3.5],
              [at(bar), -3 - (index + 1) * 3.5],
            ]),
            [at(16), -20.5],
            [at(16), -60],
            [at(EARTH_BAR), -60],
            [at(EARTH_BAR), -18],
            [at(EARTH_BAR + 6), -13],
            [at(BARS - 4), -14],
            [at(BARS), -18],
          ]),
        );
      },
    },
    hum: {
      stem: "earth",
      kind: "fx",
      events: [
        { step: 0, vel: 0.6 },
        { step: at(EARTH_BAR + 1), vel: 0.8 },
      ],
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const hum = sample(ASSETS + "earth/hum.wav");
        mixInto(out, fade(hum, 0.02, 2), 0);
        mixInto(out, fade(hum, 4, 5), grid.sample(at(EARTH_BAR + 1)));
        return scale(
          out,
          gainOf(grid, [
            [0, -16],
            [at(16), -10],
            [at(16), -60],
            [at(EARTH_BAR), -60],
            [at(EARTH_BAR), -11],
            [at(EARTH_BAR + 6), -7],
            [at(BARS - 4), -8],
            [at(BARS), -12],
          ]),
        );
      },
    },
    voice: {
      stem: "voice",
      kind: "voice",
      events: LAST_QUESTION.notes.map((note) => ({ ...note, tag: "ask" })),
      render: ({ grid }) => {
        const out = stereo(grid.length);
        mixInto(out, askedAloud(grid.stepSec, 3), grid.sample(LAST_QUESTION.step) - Math.round(ASKED_LEAD_SEC * SR), { gain: db(-3) });
        return out;
      },
    },
    quotes: {
      stem: "quotes",
      kind: "note",
      events: QUOTES.flatMap(({ notes }) => notes),
      render: ({ grid }) => {
        const out = stereo(grid.length);
        for (const { track, step, notes, recorded } of QUOTES) {
          if (recorded) mixInto(out, sample(quoteFile(track)), grid.sample(step) - seconds(QUOTE_LEAD_SEC), { gain: db(track === 10 ? 3 : 0) });
          else mixInto(out, askWith(grid, notes, track % 2 === 0 ? "principal" : "flute"), 0);
        }
        return out;
      },
    },
  },
  stems: {
    ring: {
      gain: 0,
      insert: (audio, { grid }) => {
        const given = shadeOf(grid, RING_DRIVE, 60);
        const target = shadeOf(grid, RING_LUFS, 60);
        const pressed = drive(gained(audio, -8), { shape: "tanh", gainDb: given, trimDb: 0 });
        const levelled = scale(pressed, target.map((lufs, index) => db(lufs + 17 - 0.97 * given[index]! + 0.007 * given[index]! ** 2)));
        const ducked = scale(levelled, punch(grid, 4, 3));
        return eq(ducked, [{ kind: "lowCut", hz: 70, slope: 12 }]);
      },
      sends: { hall: -14 },
    },
    tones: {
      gain: -8,
      insert: (audio, { grid }) => scale(drive(audio, { shape: "tanh", gainDb: 4, trimDb: -3 }), gainOf(grid, TONES_LEVEL)),
      sends: { hall: -12 },
    },
    organ: {
      gain: -2.5,
      insert: (audio, { grid }) => scale(held(eq(audio, [{ kind: "lowCut", hz: 150, slope: 12 }]), grid), punch(grid, 1.5, 1.5)),
      sends: { hall: -9 },
    },
    lead: {
      gain: 0.5,
      insert: (audio, { grid }) => {
        const shaped = eq(drive(audio, { shape: "tanh", gainDb: 6, trimDb: -4 }), [{ kind: "lowCut", hz: 240, slope: 12 }, { kind: "bell", hz: 2600, db: -3.5, q: 0.6 }]);
        return scale(held(shaped, grid), punch(grid, 2.5, 2.5));
      },
      sends: { hall: -14 },
    },
    choir: { gain: -4, insert: (audio) => eq(audio, [{ kind: "lowCut", hz: 38, slope: 12 }]), sends: { hall: -8 } },
    bass: { gain: 0, insert: (audio, { grid }) => scale(held(makingRoom(audio, grid), grid), punch(grid, 7, 3, 90)) },
    drums: {
      gain: 1.5,
      insert: (audio, { grid }) => {
        const pressed = scale(held(bus(audio), grid), gainOf(grid, DRUM_LEVEL, 200));
        const walls: Span = [barOf("theme"), barOf("drop1a")];
        const behind = windows(grid, [walls], 0, (local) =>
          width(gained(lowpass(slice(pressed, local.offset, local.offset + local.length), 1900, 12), -3), 0.5),
        );
        const open = scale(pressed, gainOf(grid, [[at(walls[0]), 0], [at(walls[0]), -90], [at(walls[1]), -90], [at(walls[1]), 0]], 4000));
        return sum(clip(open, { ceilingDb: -0.5, softness: 0.3 }), behind);
      },
      sends: { room: -20 },
    },
    hand: { gain: 0, sends: { hall: -24 } },
    earth: { gain: -4, sends: { hall: -14 } },
    voice: { gain: 2, sends: { hall: -20 } },
    quotes: { gain: 1, sends: { hall: -16 } },
  },
  returns: {
    hall: {
      gain: 0,
      process: (audio, { grid }) =>
        held(convolveStereo(eq(audio, [{ kind: "lowCut", hz: 160, slope: 12 }]), energy(sample(ASSETS + "room/minster.wav"))), grid, -22),
    },
    room: {
      gain: 0,
      process: (audio, { grid }) => {
        const short = fade(slice(sample(ASSETS + "room/minster.wav"), 0, seconds(0.35)), 0, 0.3);
        return held(convolveStereo(eq(audio, [{ kind: "lowCut", hz: 300, slope: 12 }]), energy(short)), grid);
      },
    },
  },
  master: { lufs: -10, glueDb: 1.5 },
  allowedClashes: [
    { parts: ["pile", "pile"], reason: "12曲の主音を全部重ねる場面" },
    { parts: ["pile", "root"], reason: "12曲の主音を全部重ねる場面" },
    { parts: ["left", "left"], reason: "12曲の主音を1つずつ残していく場面" },
    { parts: ["chime", "left"], reason: "余震の鐘が、いまから寄っていく先の高さを先に鳴らす" },
    { parts: ["left", "root"], reason: "12曲の主音を1つずつ残していく場面" },
    { parts: ["quotes", "left"], reason: "ほかの曲の問いが元の調のまま通り過ぎる場面" },
    { parts: ["quotes", "root"], reason: "ほかの曲の問いが元の調のまま通り過ぎる場面" },
    { parts: ["sub", "root"], reason: "8小節の終わりで E へ戻る導音 D♯。0T3 の高さ" },
    { parts: ["reese", "root"], reason: "8小節の終わりで E へ戻る導音 D♯。0T3 の高さ" },
    { parts: ["reed", "root"], reason: "8小節の終わりで E へ戻る導音 D♯。0T3 の高さ" },
  ],
});

if (import.meta.main) void produce(import.meta.filename);
