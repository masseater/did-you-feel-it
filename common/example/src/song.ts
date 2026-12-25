import {
  adsr, ask, at, barsOf, byTime, cored, createGrid, defineSong, drive, duck, highpass, hits, hush, knockAt, knocks, ladder, loosen, lowpass,
  mixInto, needle, notes, play, playAsk, produce, repeat, sample, SAW, scale, seated, seconds, sections, settled, sine, stereo, strike,
  strokes, sum, TRIANGLE, oscillate, unison, vault, voiceLine, without, type Hit, type Note,
} from "../../src/index.ts";

const TRACK = 9;
const HITS = "packs/dnb-essentials/D_B Essentials/Drum Hits/";
const plan = sections([
  ["intro", 8],
  ["drop1", 16],
  ["break", 8],
  ["drop2", 16],
  ["outro", 8],
]);
const grid = createGrid(174, barsOf(plan), 5);
const DROPS = [8, 32];
const HEADS = [8, 16, 32, 40];
const FILLS = [16, 24, 40, 48];

const inDrops = <T extends { step: number }>(pattern: readonly T[]): T[] =>
  FILLS.reduce<T[]>((left, bar) => without(left, bar - 1, bar), [...repeat(pattern, 1, 16).map((hit) => ({ ...hit, step: hit.step + at(8) })), ...repeat(pattern, 1, 16).map((hit) => ({ ...hit, step: hit.step + at(32) }))]);

const kick = inDrops(hits("X.........X....."));
const snare = inDrops(hits("....X.......X..."));
const hat = inDrops(hits("x.o.x.o.x.o.x.oo"));
const fill = FILLS.flatMap((bar) => loosen(bar));
const knock = DROPS.map((bar) => knockAt(TRACK, bar));

const phrase: Note[] = notes("A1 - - . A1 . G1 - . . E1 - - . . . | A1 - - . . . D2 - E2 - - - - - . .").map((note, index, all) =>
  index === all.length - 1 ? { ...note, tag: "settle" } : note,
);
const bass = FILLS.reduce<Note[]>(
  (left, bar) => left.filter((note) => note.step < at(bar - 1, 8) || note.step >= at(bar)),
  [...repeat(phrase, 2, 8).map((note) => ({ ...note, step: note.step + at(8) })), ...repeat(phrase, 2, 8).map((note) => ({ ...note, step: note.step + at(32) }))],
);

const open = repeat(notes("A2+E3+B3 - - - - - - - - - - - - - . .", { bar: 0 }), 1, 6);
const answer: Note[] = [{ step: at(7), len: 14, midi: 48, vel: 0.8, tag: "settle" }];
const chords = [8, 16, 24, 32, 40].flatMap((bar) => open.map((note) => ({ ...note, step: note.step + at(bar) })));
const third = [8, 24, 32].flatMap((bar) => answer.map((note) => ({ ...note, step: note.step + at(bar - 1) })));

const asks = [ask(at(4), 76), ask(at(28), 76), ask(at(52), 76)];
const question = asks.flatMap(({ notes: list }) => list);
const writing: Hit[] = byTime(HEADS.map((bar) => ({ step: at(bar, 1.6), vel: 0.9, tag: "needle", free: true })), asks.map(({ stroke }) => stroke));

const record = Float32Array.from({ length: 9000 }, (_, index) => {
  const shock = index < 1200 ? 0 : Math.exp(-(index - 1200) / 1500);
  return shock * Math.sin(index * 0.21) + 0.03 * Math.sin(index * 0.013);
});

export default defineSong({
  track: TRACK,
  title: "癖の見本",
  bpm: 174,
  sections: plan,
  tailSec: 5,
  parts: {
    kick: { stem: "drums", kind: "drum", events: kick, render: () => strike(grid, kick, sample(HITS + "D_B Kick 10.wav")) },
    snare: {
      stem: "drums",
      kind: "drum",
      events: snare,
      render: () => strike(grid, snare, cored(sample(HITS + "D_B Snare 15.wav"), { hz: 165, mixDb: -8 })),
    },
    hat: { stem: "drums", kind: "drum", events: hat, render: () => scale(strike(grid, hat, sample(HITS + "D_B Hat 04.wav"), { pan: 0.2 }), 0.4) },
    fill: {
      stem: "drums",
      kind: "drum",
      events: fill,
      render: () => strike(grid, fill, cored(sample(HITS + "Jungle Snare 16.wav"), { hz: 165, mixDb: -6 }), { choke: true, velocityDb: 14 }),
    },
    knock: { stem: "hand", kind: "drum", events: knock, render: () => scale(strike(grid, knock, knocks({ hz: 165, from: 0.8 })), 1.4) },
    bass: {
      stem: "bass",
      kind: "note",
      events: bass,
      render: () =>
        play(grid, bass, 0.04, ({ note, frequency, heldSec, length }) => {
          const moving = settled(frequency, length, { depth: note.tag === "settle" ? 1.4 : 0 });
          const level = adsr({ attack: 0.004, decay: 0.15, sustain: 0.85, release: 0.035 }, heldSec, length);
          const middle = highpass(drive(ladder(unison(SAW, moving, length, { voices: 5, cents: 18 }), 900, { resonance: 0.25, drive: 1.8 }), { gainDb: 10 }), 110, 24);
          return scale(sum(scale(sine(moving, length), 0.9), scale(middle, 0.32)), level);
        }),
    },
    chords: {
      stem: "music",
      kind: "note",
      events: chords,
      render: () =>
        play(grid, chords, 0.3, ({ frequency, heldSec, length }) =>
          scale(ladder(unison(SAW, frequency, length, { voices: 6, cents: 12 }), 1500), adsr({ attack: 0.02, decay: 0.4, sustain: 0.6, release: 0.25 }, heldSec, length)),
        ),
    },
    third: {
      stem: "music",
      kind: "note",
      events: third,
      render: () =>
        play(grid, third, 0.5, ({ frequency, heldSec, length }) =>
          scale(lowpass(unison(SAW, settled(frequency * 2, length, { depth: 0.5 }), length, { voices: 3, cents: 6 }), 2600), adsr({ attack: 0.03, decay: 0.3, sustain: 0.8, release: 0.45 }, heldSec, length)),
        ),
    },
    question: {
      stem: "music",
      kind: "note",
      events: question,
      render: () =>
        playAsk(grid, question, 0.4, ({ frequency, heldSec, length }) =>
          scale(oscillate(TRIANGLE, frequency, length), adsr({ attack: 0.008, decay: 0.2, sustain: 0.7, release: 0.35 }, heldSec, length)),
        ),
    },
    needle: {
      stem: "hand",
      kind: "fx",
      events: writing,
      render: () => {
        const out = stereo(grid.length);
        const pool = strokes({ from: 0.4, to: 0.7 });
        writing.forEach((hit, index) => mixInto(out, seated(pool[index % pool.length]!), grid.sample(hit.step), { gain: 0.16 * hit.vel }));
        mixInto(out, seated(needle(record, seconds(6))), grid.sample(at(53)), { gain: 0.12 });
        return out;
      },
    },
    voice: {
      stem: "hand",
      kind: "voice",
      render: () => {
        const out = stereo(grid.length);
        mixInto(out, voiceLine("did-you-feel-it"), grid.sample(at(30)), { gain: 0.5 });
        return out;
      },
    },
  },
  stems: {
    drums: { gain: 0, insert: (audio) => scale(audio, hush(grid, HEADS)), sends: { room: -20 } },
    bass: { gain: -5, insert: (audio) => scale(scale(audio, hush(grid, HEADS)), duck(grid, byTime(kick, snare), { depthDb: 5 })) },
    music: { gain: -13, insert: (audio) => scale(scale(audio, hush(grid, HEADS)), duck(grid, byTime(kick, snare), { depthDb: 3 })), sends: { room: -9 } },
    hand: { gain: 0, sends: { room: -14 } },
  },
  returns: { room: { process: (audio) => vault(audio) } },
  master: { lufs: -9 },
});

if (import.meta.main) void produce(import.meta.filename);
