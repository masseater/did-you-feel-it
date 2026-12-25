import {
  at,
  byTime,
  clip,
  compress,
  db,
  defineSong,
  duck,
  eq,
  gained,
  highpass,
  lfo,
  lowpass,
  mixInto,
  playAsk,
  produce,
  scale,
  squash,
  stereo,
  strike,
  sum,
  vault,
  width,
  type Grid,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { crash as crashSound, ghosts, hats, kick as kickSound, openHat, rides } from "./kit.ts";
import { along, beam, pausing } from "./light.ts";
import { anchorVoice, fallVoice, fiveVoice, growlVoice, gunVoice, lay, leadVoice, mouthVoice, peelVoice, questionVoice, restVoice, roarVoice, saidKey, stabVoice, subLine } from "./parts-bass.ts";
import { coredSnare, HOLE_STROKES, loosened, touch, writing } from "./parts-hand.ts";
import { reese, twisted } from "./parts-reese.ts";
import { bellQuestion, bellVoice, choirVoice, drop, earthField, flatBurst, hall, heart, muffled, phoned, reversedCrash, risingRadio, summitVoice, sweepingLight, veilVoice, whistler } from "./parts-space.ts";
import { breakLoop, crackle, scraped } from "./parts-tops.ts";
import { lines, speech } from "./parts-voice.ts";
import { BPM, FLARE, FLASHES, PLAN, stillness, TAIL_SEC, TRACK } from "./plan.ts";
import { above, sides } from "./sides.ts";
import * as bass from "./score-bass.ts";
import * as drums from "./score-drums.ts";
import * as music from "./score-music.ts";

type Move = ReadonlyArray<readonly [step: number, value: number]>;

const DULL: Move = [
  [at(0), 700],
  [at(8), 700],
  [at(16), 2600],
  [at(16, 15), 260],
  [at(24), 900],
  [at(27), 5000],
  [at(29), 16000],
  [at(32) - 0.01, 16000],
  [at(32), 20000],
  [at(184), 20000],
  [at(186), 9000],
  [at(188), 1800],
  [at(192), 500],
];
const DRUM_LEVEL: Move = [
  [at(16), -3],
  [at(32) - 0.01, -2],
  [at(32), 0],
  [at(160) - 0.01, 0],
  [at(160), -2.5],
  [at(168) - 0.01, -2.5],
  [at(168), 0],
  [at(184), 0],
  [at(188), -4],
  [at(192), -12],
];
const REST_LEVEL: Move = [
  [at(16), -3],
  [at(32) - 0.01, -3],
  [at(32), 0],
  [at(160) - 0.01, 0],
  [at(160), -3],
  [at(168) - 0.01, -3],
  [at(168), 0],
];
const TOPS_LEVEL: Move = [
  ...REST_LEVEL.slice(0, 3),
  [at(115, 7) - 1, 0],
  [at(115, 7), -6],
  [at(117) - 0.01, -6],
  [at(117), 0],
  ...REST_LEVEL.slice(3),
];

const OPENING: Move = [
  [at(168), 2000],
  [at(176), 4000],
  [at(183), 7000],
];
const RISING: Move = [
  [at(168), -1],
  [at(176) - 0.01, -0.5],
  [at(176), 2],
  [at(182), 3.5],
];

const WIDE_TOP: Move = [
  [at(64) - 0.01, -1],
  [at(64), 0],
  [at(80) - 0.01, 0],
  [at(80), -6.5],
  [at(96), -6.5],
  [at(120), -1],
  [at(136) - 0.01, -1],
  [at(136), 0],
  [at(152) - 0.01, 0],
  [at(152), -6.5],
];

const OUTSIDE_DROPS = [
  [0, at(32)],
  [at(96), at(120)],
  [at(160), at(168)],
  [at(184), at(210)],
] as const;

const moved = (audio: Stereo, grid: Grid, move: Move): Stereo => scale(audio, along(grid, move).map(db));
const quiet = (audio: Stereo, grid: Grid): Stereo => scale(audio, stillness(grid));
const heavy = (events: readonly Hit[]): Hit[] => events.filter((hit) => hit.vel > 0.6);
const pumps = byTime(heavy(drums.kick), heavy(drums.snare), heavy(drums.fill));
const talking: Note[] = byTime(bass.mouth, bass.stab, bass.growl, bass.fall, bass.gun, bass.rest);
const vowelOf = (note: Note): number => (note.tag === "a" ? 1 : 0);
const drawn = (grid: Grid, place: (out: Stereo) => void): Stereo => {
  const out = stereo(grid.length);
  place(out);
  return out;
};

export default defineSong({
  track: TRACK,
  title: "Saturated",
  bpm: BPM,
  sections: PLAN,
  tailSec: TAIL_SEC,
  parts: {
    kick: { stem: "drums", kind: "drum", events: drums.kick, render: ({ grid }) => strike(grid, drums.kick, kickSound(), { velocityDb: 10 }) },
    snare: { stem: "drums", kind: "drum", events: drums.snare, render: ({ grid }) => strike(grid, drums.snare, coredSnare(), { velocityDb: 14, offsetMs: 4, choke: true }) },
    ghost: { stem: "drums", kind: "drum", events: drums.ghost, render: ({ grid }) => gained(strike(grid, drums.ghost, ghosts(), { velocityDb: 18, pan: 0.12, offsetMs: 7 }), -7) },
    hat: {
      stem: "tops",
      kind: "drum",
      events: drums.hat,
      render: ({ grid }) => gained(strike(grid, drums.hat, hats(), { velocityDb: 14, pan: (_, index) => (index % 2 === 0 ? -0.4 : -0.05), choke: true }), -3),
    },
    open: { stem: "tops", kind: "drum", events: drums.open, render: ({ grid }) => gained(strike(grid, drums.open, openHat(), { velocityDb: 14, pan: -0.2, choke: true }), -7) },
    ride: { stem: "tops", kind: "drum", events: drums.ride, render: ({ grid }) => gained(strike(grid, drums.ride, rides(), { velocityDb: 14, pan: -0.25 }), -13) },
    crash: { stem: "tops", kind: "drum", events: drums.crash, render: ({ grid }) => gained(strike(grid, drums.crash, crashSound(), { velocityDb: 12, offsetMs: 4 }), -6) },
    loop: {
      stem: "tops",
      kind: "drum",
      events: byTime(drums.loop.kick, drums.loop.snare),
      render: ({ grid }) => muffled(gained(breakLoop(grid, drums.loop), -5), along(grid, DULL)),
    },
    crackle: { stem: "tops", kind: "drum", events: music.sparks, render: ({ grid }) => gained(crackle(grid, music.sparks), -3) },
    scrap: { stem: "tops", kind: "drum", events: music.scraps, render: ({ grid }) => gained(scraped(grid, music.scraps), -6) },

    fill: { stem: "drums", kind: "drum", events: drums.fill, render: ({ grid }) => gained(loosened(grid, drums.fill), 1) },
    knock: { stem: "hand", kind: "drum", events: drums.knock, render: ({ grid }) => strike(grid, drums.knock, touch()) },

    sub: { stem: "sub", kind: "note", events: bass.sub, render: ({ grid }) => subLine(grid, bass.sub) },
    under: { stem: "sub", kind: "note", events: music.under, render: ({ grid }) => subLine(grid, music.under) },
    heart: { stem: "sub", kind: "note", events: music.heartbeat, render: ({ grid }) => lay(grid, music.heartbeat, heart) },

    anchor: { stem: "bass", kind: "note", events: bass.anchor, render: ({ grid }) => lay(grid, bass.anchor, anchorVoice) },
    growl: { stem: "bass", kind: "note", events: bass.growl, render: ({ grid }) => lay(grid, bass.growl, growlVoice) },
    mouth: { stem: "bass", kind: "note", events: bass.mouth, render: ({ grid }) => lay(grid, bass.mouth, mouthVoice, saidKey) },
    fall: { stem: "bass", kind: "note", events: bass.fall, render: ({ grid }) => lay(grid, bass.fall, fallVoice) },
    gun: {
      stem: "bass",
      kind: "note",
      events: bass.gun,
      render: ({ grid }) =>
        lay(
          grid,
          bass.gun,
          (note, index) => gunVoice(note, index % 6),
          (note, index) => String(note.midi) + "/" + String(index % 6),
        ),
    },
    stab: { stem: "bass", kind: "note", events: bass.stab, render: ({ grid }) => lay(grid, bass.stab, stabVoice) },
    rest: { stem: "bass", kind: "note", events: bass.rest, render: ({ grid }) => lay(grid, bass.rest, restVoice) },
    plea: { stem: "bass", kind: "note", events: bass.question, render: ({ grid }) => playAsk(grid, bass.question, 0.06, questionVoice) },
    roll: {
      stem: "bass",
      kind: "note",
      events: bass.roll,
      render: ({ grid }) => {
        const light = beam(grid, { main: 0.5, side: 0.25, floor: 0, riseSteps: 12, fallSteps: 20 });
        const sway = lfo(1 / grid.sec(32), grid.length, { shape: "triangle" });
        const turning = reese(grid, bass.rolling, {
          seed: "roll",
          open: light.map((value, index) => Math.min(1, 0.42 + value + 0.16 * sway[index]!)),
          phase: sway.map((value) => 0.5 + 0.5 * value),
          drivenDb: 16,
        });
        return scale(eq(gained(turning, 1), [{ kind: "bell", hz: 625, db: -3, q: 1 }]), pausing(grid, bass.pauses));
      },
    },
    lit: { stem: "bass", kind: "note", events: bass.lit, render: ({ grid }) => lay(grid, bass.lit, mouthVoice, saidKey) },
    roar: { stem: "bass", kind: "note", events: bass.roar, render: ({ grid }) => lay(grid, bass.roar, roarVoice) },
    reply: { stem: "bass", kind: "note", events: bass.reply, render: ({ grid }) => lay(grid, bass.reply, mouthVoice, saidKey) },
    five: { stem: "bass", kind: "note", events: bass.five, render: ({ grid }) => scale(lay(grid, bass.five, fiveVoice), beam(grid, { main: 1, side: 0.8, floor: 0.45, riseSteps: 20, fallSteps: 24 })) },

    bed: {
      stem: "reese",
      kind: "note",
      events: bass.bed,
      render: ({ grid }) =>
        scale(
          highpass(
            reese(grid, bass.bedding, {
              seed: "bed",
              open: beam(grid, { main: 0.95, side: 0.6, floor: 0.3, riseSteps: 18, fallSteps: 18 }),
              phase: beam(grid, { main: 1, side: 0.7, floor: 0, riseSteps: 22, fallSteps: 22 }),
            }),
            330,
            24,
          ),
          pausing(grid, bass.breaths),
        ),
    },
    twist: { stem: "reese", kind: "note", events: music.twist, render: ({ grid }) => twisted(grid, music.twist, at(98), at(117)) },

    bell: { stem: "music", kind: "note", events: music.bell, render: ({ grid }) => gained(lay(grid, music.bell, bellVoice), -3) },
    choir: { stem: "music", kind: "note", events: music.choir, render: ({ grid }) => gained(lay(grid, music.choir, (note) => choirVoice(note, vowelOf(note))), -10) },
    veil: { stem: "music", kind: "note", events: music.veil, render: ({ grid }) => gained(highpass(lay(grid, music.veil, veilVoice), 330, 12), -5) },
    third: { stem: "music", kind: "note", events: music.third, render: ({ grid }) => gained(lay(grid, music.third, (note) => choirVoice(note, 1, 1)), -5) },
    question: { stem: "music", kind: "note", events: music.question, render: ({ grid }) => gained(playAsk(grid, music.question, 3.2, bellQuestion), -2) },
    lead: { stem: "music", kind: "note", events: music.lead, render: ({ grid }) => gained(lay(grid, music.lead, leadVoice), -1) },
    summit: {
      stem: "music",
      kind: "note",
      events: music.summit,
      render: ({ grid }) => gained(moved(lowpass(lay(grid, music.summit, summitVoice), along(grid, OPENING), 12), grid, RISING), 2),
    },
    shadow: { stem: "music", kind: "note", events: music.shadow, render: ({ grid }) => phoned(lay(grid, music.shadow, mouthVoice)) },
    peel: {
      stem: "music",
      kind: "note",
      events: music.peel,
      render: ({ grid }) => gained(lay(grid, music.peel, peelVoice(at(184), 160), (note) => [note.step, note.midi].join("/")), 3),
    },

    voice: { stem: "voice", kind: "voice", events: lines, render: ({ grid }) => speech(grid) },
    needle: {
      stem: "hand",
      kind: "fx",
      events: byTime(HOLE_STROKES, music.strokes),
      render: ({ grid }) => writing(grid, music.strokes),
    },

    earth: {
      stem: "space",
      kind: "fx",
      render: ({ grid }) =>
        earthField(grid, [
          { from: 0, to: at(16), gainDb: -12, fadeIn: 0.05, fadeOut: 0.02, ringDb: 4 },
          { from: at(16, 12), to: at(24), gainDb: -17, fadeIn: 1, fadeOut: 4, ringDb: 4 },
          { from: at(96), to: at(117), flareAt: FLARE, gainDb: -13, fadeIn: 6, fadeOut: 0.01, ringDb: 5 },
          { from: at(117), to: at(121), flareAt: FLARE, gainDb: -7, fadeIn: 0.01, fadeOut: 0.5, ringDb: 5 },
          { from: at(185), to: at(197), gainDb: -12, fadeIn: 6, fadeOut: 2, ringDb: 4 },
        ]),
    },
    light: { stem: "space", kind: "fx", events: FLASHES.map((step) => ({ step, vel: 1, tag: "flash", free: true })), render: ({ grid }) => gained(sweepingLight(grid, { from: 0, to: at(117), main: 1, side: 0.45 }), -14) },
    burst: {
      stem: "space",
      kind: "fx",
      events: music.bursts,
      render: ({ grid }) =>
        drawn(grid, (out) => {
          mixInto(out, flatBurst(1, -4), grid.sample(at(16)));
          mixInto(out, flatBurst(0.2, 0), grid.sample(FLARE));
        }),
    },
    riser: {
      stem: "space",
      kind: "fx",
      render: ({ grid }) =>
        sum(
          gained(risingRadio(grid, at(23), at(29)), -9),
          gained(risingRadio(grid, at(58), at(64)), -13),
          gained(risingRadio(grid, at(90), at(96)), -13),
          gained(risingRadio(grid, at(105), at(117)), -10),
          gained(risingRadio(grid, at(161), at(167)), -10),
          gained(reversedCrash(grid, music.swells), -9),
        ),
    },
    impact: {
      stem: "space",
      kind: "fx",
      events: [...music.booms, { step: FLARE, vel: 1 }],
      render: ({ grid }) => sum(gained(drop(grid, music.booms), -6), gained(drop(grid, [{ step: FLARE, vel: 1 }]), 1)),
    },
    whistle: { stem: "space", kind: "fx", events: music.falls, render: ({ grid }) => gained(whistler(grid, music.falls), -16) },
  },
  stems: {
    drums: {
      gain: -3,
      sends: { room: -14 },
      insert: (audio, { grid }) =>
        moved(
          muffled(
            quiet(
              clip(
                eq(compress(audio, { thresholdDb: -14, ratio: 2.5, attackMs: 12, releaseMs: 70, mix: 0.6 }), [
                  { kind: "bell", hz: 390, db: -1.5, q: 1 },
                  { kind: "highShelf", hz: 2800, db: 2 },
                ]),
                { ceilingDb: -1, softness: 0.4 },
              ),
              grid,
            ),
            along(grid, DULL),
          ),
          grid,
          DRUM_LEVEL,
        ),
    },
    tops: {
      gain: -6,
      sends: { room: -16, wide: 1.1 },
      insert: (audio, { grid }) =>
        moved(
          scale(
            quiet(
              eq(width(compress(audio, { thresholdDb: -20, ratio: 2.5, attackMs: 6, releaseMs: 60, makeupDb: 3, mix: 0.7 }), 0.6), [
                { kind: "bell", hz: 3400, db: 3, q: 0.6 },
                { kind: "highShelf", hz: 8500, db: 7 },
              ]),
              grid,
            ),
            duck(grid, pumps, { depthDb: 3, holdMs: 20, releaseMs: 60 }),
          ),
          grid,
          TOPS_LEVEL,
        ),
    },
    sub: {
      gain: -9,
      insert: (audio, { grid }) => moved(scale(quiet(audio, grid), duck(grid, drums.kick, { depthDb: 16, attackMs: 1.5, holdMs: 85, releaseMs: 75 })), grid, REST_LEVEL),
    },
    bass: {
      gain: 0.5,
      sends: { room: -22, wide: 2.3 },
      insert: (audio, { grid }) => {
        const flat = squash(audio, { amount: 0.55 });
        const shaped = eq(width(flat, 0.4), [
          { kind: "lowCut", hz: 95, slope: 24 },
          { kind: "highShelf", hz: 5000, db: 3 },
        ]);
        const pumped = scale(shaped, duck(grid, pumps, { depthDb: 12, holdMs: 35, releaseMs: 85 }));
        return quiet(clip(gained(pumped, 3), { ceilingDb: 0, softness: 0.5 }), grid);
      },
    },
    reese: {
      gain: -9,
      insert: (audio, { grid }) =>
        scale(
          eq(quiet(audio, grid), [
            { kind: "lowCut", hz: 110, slope: 24 },
            { kind: "highShelf", hz: 4000, db: 3 },
          ]),
          duck(grid, byTime(pumps, talking), { depthDb: 12, holdMs: 40, releaseMs: 90 }),
        ),
    },
    music: { gain: -8, sends: { hall: -7 }, insert: (audio, { grid }) => scale(quiet(audio, grid), duck(grid, pumps, { depthDb: 7, holdMs: 20, releaseMs: 120 })) },
    voice: { gain: -5, sends: { hall: -16 } },
    space: { gain: -4, sends: { hall: -12 }, insert: (audio, { grid }) => quiet(highpass(audio, 30, 12), grid) },
    hand: { gain: -7 },
  },
  returns: {
    room: { process: (audio, { grid }) => quiet(scale(vault(audio), duck(grid, pumps, { depthDb: 5, holdMs: 15, releaseMs: 90 })), grid) },
    wide: {
      process: (audio, { grid }) =>
        above(
          eq(sides(scale(audio, pausing(grid, OUTSIDE_DROPS))), [
            { kind: "lowCut", hz: 500, slope: 12 },
            { kind: "bell", hz: 2700, db: 4.2, q: 0.7 },
          ]),
          5500,
          along(grid, WIDE_TOP).map(db),
        ),
    },
    hall: { gain: 3, process: (audio, { grid }) => quiet(scale(width(hall(audio), 1.2), duck(grid, pumps, { depthDb: 6, holdMs: 15, releaseMs: 120 })), grid) },
  },
  master: { lufs: -8 },
});

if (import.meta.main) void produce(import.meta.filename);
