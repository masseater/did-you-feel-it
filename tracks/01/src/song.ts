import {
  at,
  automate,
  byTime,
  db,
  defineSong,
  duck,
  echo,
  eq,
  highpass,
  hush,
  lowpass,
  mixInto,
  produce,
  reverb,
  scale,
  stereo,
  sum,
  vault,
  type Grid,
  type Hit,
  type Note,
  type Song,
  type Stereo,
} from "../../../common/src/index.ts";
import { airFlow, inhales } from "./air.ts";
import * as beats from "./beats.ts";
import { breakAmen, breakBare, breakThink, breakTop } from "./chops.ts";
import { crashShots, drumBus, floorShots, kickShots, playBreak, snareShots, strikeKit, throughTube } from "./drums.ts";
import { earthBed, earthClimb } from "./earth.ts";
import { DROPS, fills, HEADS, keys, loosening, plan, THIN, TRACK, WINDOW } from "./form.ts";
import { impacts, liftRiser, pullRiser, QUAKE_STEPS, quakeRoar, swells, washes } from "./fx.ts";
import { kitShots } from "./kit.ts";
import { peck, sing, wonder } from "./lead.ts";
import * as lines from "./lines.ts";
import { askingBass, closingDrone, middleDrone, openingDrone, reeseBass, subBass, throbBass } from "./low.ts";
import { fillHits, keysAt, needleHits, needles, speak, spokenBefore, VOICE_SEC } from "./maker.ts";
import { levelLine, reedPad, veil } from "./pads.ts";
import { pulsesOf } from "./pulse.ts";
import { BPM, grid, TAIL } from "./theory.ts";
import * as tunes from "./tunes.ts";

const inDrop = (bar: number): boolean => (bar >= 64 && bar < 128) || (bar >= 160 && bar < 232);
const inWindow = (bar: number): boolean => bar >= WINDOW.from && bar < WINDOW.to;

const waits = DROPS.map((bar) => bar - 1);

const quiet = (line: Grid): Float32Array => {
  const holes = hush(line, HEADS);
  const rests = hush(line, waits, { from: -4, until: 16 });
  return holes.map((value, index) => value * rests[index]!);
};

const fading = (line: Grid): Float32Array => {
  const holes = hush(line, HEADS, { floorDb: -14 });
  const rests = automate(line, [[at(0), 0], ...waits.flatMap((bar): Array<[number, number]> => [[at(bar) - 4, 0], [at(bar) - 1, -60], [at(bar, 15.9), -60], [at(bar + 1), 0]])]);
  return holes.map((value, index) => value * db(rests[index]!));
};

const beating = byTime<Hit>(beats.kick, beats.snare);

const inDb = (line: Grid, points: ReadonlyArray<readonly [step: number, value: number]>): Float32Array => automate(line, points).map((value) => db(value));

const bump = (from: number, to: number, value: number, edge = 2): Array<readonly [number, number]> => [
  [from - edge, 0],
  [from, value],
  [to - edge, value],
  [to, 0],
];

const spoken = [
  { step: spokenBefore(grid, 19, 3), dry: false, gainDb: 0 },
  { step: spokenBefore(grid, 133, 3), dry: true, gainDb: 1 },
] as const;

const underVoice = (line: Grid): Float32Array =>
  inDb(
    line,
    spoken.flatMap(({ step }) => bump(step - 2, step + line.stepOf(VOICE_SEC) + 3, -7, 6)),
  );

const gasps: ReadonlyArray<readonly [number, number]> = [
  [at(6), -21],
  [at(129), -21],
  [at(136), -22],
  [at(214), -13],
  [at(250), -21],
];

const breezes = [
  { from: 72, to: 80, gainDb: -11, rate: 1, depth: 0.6 },
  { from: 80, to: 94, gainDb: -8, rate: 1, depth: 0.6 },
  { from: 96.25, to: 112, gainDb: -5, rate: 2, depth: 0.45 },
  { from: 112, to: 126, gainDb: -9, rate: 1, depth: 0.6 },
  { from: 134, to: 151, gainDb: -24, rate: 1, depth: 0 },
  { from: 168, to: 176, gainDb: -8, rate: 2, depth: 0.5 },
  { from: 184, to: 190, gainDb: -7, rate: 2, depth: 0.5 },
  { from: 192.25, to: 208, gainDb: -5, rate: 2, depth: 0.45 },
  { from: 208, to: 216, gainDb: -10, rate: 1, depth: 0.8 },
  { from: 216, to: 222, gainDb: -4, rate: 2, depth: 0.45 },
  { from: 224, to: 240, gainDb: -12, rate: 1, depth: 0.6 },
] as const;

const droneNotes: Note[] = [
  { step: at(1), len: at(18), midi: 50, vel: 0.6, tag: "drone" },
  { step: at(19), len: at(37), midi: 50, vel: 0.8, tag: "drone" },
  { step: at(19), len: at(37), midi: 51, vel: 0.8, tag: "drone" },
  { step: at(112), len: at(16), midi: 50, vel: 0.5, tag: "drone" },
  { step: at(112), len: at(16), midi: 51, vel: 0.5, tag: "drone" },
  { step: at(131), len: at(20), midi: 50, vel: 0.5, tag: "drone" },
  { step: at(131), len: at(20), midi: 51, vel: 0.5, tag: "drone" },
  { step: at(224), len: at(25.5), midi: 50, vel: 0.7, tag: "drone" },
  { step: at(224), len: at(7), midi: 51, vel: 0.7, tag: "drone" },
];

const quakes: Hit[] = QUAKE_STEPS.map((step, index): Hit => ({ step, vel: index === 0 ? 1 : 0.7, tag: "quake", free: true }));

const alternating = (_: Note, index: number): number => [-0.7, 0.5, -0.35, 0.75, -0.55, 0.3, 0.65, -0.8][index % 8]!;

const drumPan = (amount: number) => (hit: Hit): number => (Math.round(hit.step * 2) % 4 < 2 ? amount : -amount * 0.6);

const lead = (events: readonly Note[], seed: string, far: number): Stereo => {
  const near = sing(grid, events, { seed });
  const left = sing(grid, events, { seed: seed + "/left", level: 2, detuneCents: 9, lateMs: 11 });
  const right = sing(grid, events, { seed: seed + "/right", level: 2, detuneCents: -8, lateMs: 17 });
  const out = stereo(grid.length);
  mixInto(out, near, 0, { gain: 1 });
  mixInto(out, left, 0, { gain: far, pan: -0.8 });
  mixInto(out, right, 0, { gain: far, pan: 0.8 });
  return out;
};

const HEADROOM = 1.5;

const lowered = (stems: Song["stems"]): Song["stems"] =>
  Object.fromEntries(Object.entries(stems).map(([name, stem]) => [name, { ...stem, gain: (stem.gain ?? 0) - HEADROOM }]));

export default defineSong({
  track: TRACK,
  title: "Ten-Kilometre Clarinet",
  bpm: BPM,
  sections: plan,
  tailSec: TAIL,
  parts: {
    kick: {
      stem: "drums",
      kind: "drum",
      events: beats.kick,
      render: () => {
        const floor = (hit: Hit): boolean => hit.tag === "floor";
        return sum(
          strikeKit(grid, beats.kick.filter((hit) => !floor(hit)), kickShots(), { seed: "kick", rangeDb: 14 }),
          strikeKit(grid, beats.kick.filter(floor), floorShots(), { seed: "floor", rangeDb: 14 }),
        );
      },
    },
    snare: { stem: "drums", kind: "drum", events: beats.snare, render: () => strikeKit(grid, beats.snare, snareShots(), { seed: "snare", rangeDb: 20 }) },
    ghost: {
      stem: "drums",
      kind: "drum",
      events: beats.ghost,
      render: () => scale(strikeKit(grid, beats.ghost, kitShots("ghost"), { seed: "ghost", rangeDb: 16, cents: 18 }), db(-1)),
    },
    hat: {
      stem: "drums",
      kind: "drum",
      events: beats.hat,
      render: () => scale(strikeKit(grid, beats.hat, kitShots("hat"), { seed: "hat", rangeDb: 16, cents: 24, pan: drumPan(0.24) }), db(-7)),
    },
    open: {
      stem: "drums",
      kind: "drum",
      events: beats.open,
      render: () => scale(strikeKit(grid, beats.open, kitShots("half"), { seed: "open", rangeDb: 14, chokeBy: beats.hat, pan: () => -0.3 }), db(-11)),
    },
    ride: {
      stem: "drums",
      kind: "drum",
      events: beats.ride,
      render: () => scale(strikeKit(grid, beats.ride, kitShots("ride"), { seed: "ride", rangeDb: 14, pan: () => 0.35 }), db(-11.5)),
    },
    crash: {
      stem: "drums",
      kind: "drum",
      events: beats.crash,
      render: () => scale(strikeKit(grid, beats.crash, crashShots(), { seed: "crash", rangeDb: 12, pan: () => 0.15 }), db(-7)),
    },
    fill: { stem: "drums", kind: "drum", events: fills, render: () => scale(fillHits(grid), db(-1)) },
    breakTop: {
      stem: "breaks",
      kind: "drum",
      events: breakTop,
      render: () => playBreak(grid, breakTop, "funky", { eq: [{ kind: "lowCut", hz: 260, slope: 24 }] }),
    },
    breakThink: {
      stem: "breaks",
      kind: "drum",
      events: breakThink,
      render: () => scale(playBreak(grid, breakThink, "think", { eq: [{ kind: "lowCut", hz: 420, slope: 24 }] }), db(-0.5)),
    },
    breakAmen: {
      stem: "breaks",
      kind: "drum",
      events: breakAmen,
      render: () => scale(playBreak(grid, breakAmen, "amen", { eq: [{ kind: "lowCut", hz: 190, slope: 24 }] }), db(3.5)),
    },
    breakBare: {
      stem: "drums",
      kind: "drum",
      events: breakBare,
      render: () => {
        const raw = playBreak(grid, breakBare, "amen", { eq: [{ kind: "lowCut", hz: 48, slope: 24 }, { kind: "bell", hz: 95, db: 4, q: 1 }] });
        const opening = automate(grid, [[at(0), 3800], [at(WINDOW.from), 3800], [at(WINDOW.from + 4), 5600], [at(WINDOW.to), 14000]]);
        return scale(lowpass(raw, opening, 12), db(2));
      },
    },
    sub: { stem: "sub", kind: "note", events: lines.sub, render: () => subBass(grid, lines.sub) },
    throb: { stem: "bass", kind: "note", events: lines.throb, render: () => throbBass(grid, lines.throb) },
    reese: { stem: "bass", kind: "note", events: lines.reese, render: () => scale(reeseBass(grid, lines.reese), db(-2)) },
    bassAsk: { stem: "bass", kind: "note", events: lines.bassAsk, render: () => askingBass(grid, lines.bassAsk) },
    drone: { stem: "drone", kind: "note", events: droneNotes, render: () => sum(openingDrone(grid), middleDrone(grid), closingDrone(grid)) },
    riser: { stem: "drone", kind: "fx", render: () => sum(liftRiser(grid), pullRiser(grid)) },
    hook: { stem: "clarinet", kind: "note", events: tunes.hook, render: () => lead(tunes.hook, "hook", 0.38) },
    calls: { stem: "clarinet", kind: "note", events: tunes.calls, render: () => sing(grid, tunes.calls, { seed: "calls" }) },
    crest: {
      stem: "clarinet",
      kind: "note",
      events: tunes.crest,
      render: () => sum(scale(lead(tunes.crest, "crest", 0.5), 0.7), scale(sing(grid, tunes.crest, { seed: "crest/low", octave: -1, level: 2 }), 0.4)),
    },
    harmony: { stem: "clarinet", kind: "note", events: tunes.harmony, render: () => scale(lead(tunes.harmony, "harmony", 0.5), 0.54) },
    solo: { stem: "clarinet", kind: "note", events: tunes.solo, render: () => sing(grid, tunes.solo, { seed: "solo", settleDepth: 0.6 }) },
    question: { stem: "clarinet", kind: "note", events: tunes.question, render: () => wonder(grid, tunes.question) },
    gasp: { stem: "clarinet", kind: "fx", render: () => inhales(grid, gasps) },
    riff: {
      stem: "clarinet",
      kind: "note",
      events: tunes.riff,
      render: () => peck(grid, tunes.riff, { seed: "riff", lengthSec: 0.26, decaySec: 0.16, pan: (note) => (note.midi < 68 ? -0.15 : 0.2) }),
    },
    arp: {
      stem: "arp",
      kind: "note",
      events: tunes.arp,
      render: () => peck(grid, tunes.arp, { seed: "arp", lengthSec: 0.2, decaySec: 0.09, pan: alternating }),
    },
    pads: {
      stem: "pads",
      kind: "note",
      events: tunes.pads,
      render: () => {
        const shared = {
          rate: (bar: number) => (loosening(bar) ? 0.125 : bar < 24 || (bar >= 133 && bar < 160) ? 0.5 : bar >= 176 && bar < 192 ? 2 : 1),
          inverted: (bar: number) => inDrop(bar) && !loosening(bar),
          attackSec: (bar: number) => (loosening(bar) ? 0.4 : inDrop(bar) ? 0.05 : 0.9),
          releaseSec: 0.35,
        };
        const body = reedPad(grid, tunes.padVoices, { ...shared, seed: "body", level: 2, spread: 0.65 });
        const air = reedPad(grid, tunes.padVoices, { ...shared, seed: "air", level: 1, spread: 0.95, octave: 1 });
        const cutoff = automate(grid, [
          [at(0), 900], [at(40), 900], [at(56), 3200], [at(62), 600], [at(76), 1200], [at(80), 1300], [at(94), 2200], [at(96), 4200], [at(112), 3600], [at(126), 700],
          [at(133), 800], [at(150), 2200], [at(152), 900], [at(159), 4200], [at(168), 1800], [at(190), 2600], [at(192), 5200], [at(222), 5200], [at(224), 2600], [at(246), 700],
        ]);
        const level = levelLine([[0, -4], [40, -6], [56, 0], [63, 0], [68, -8], [80, -3], [96, 0], [112, -2], [126, -8], [133, -3], [150, 0], [168, -4], [192, 0], [224, -3], [246, -14]], grid.length);
        return scale(veil(sum(body, scale(air, 0.4)), cutoff, 150), level);
      },
    },
    pulse: { stem: "pulse", kind: "note", events: lines.pulses, render: () => pulsesOf(grid, lines.pulses, (bar) => (inDrop(bar) && !inWindow(bar) ? "under" : "bare")) },
    bed: { stem: "earth", kind: "fx", render: () => earthBed(grid) },
    climb: { stem: "earth", kind: "fx", render: () => earthClimb(grid) },
    quake: { stem: "earth", kind: "fx", events: quakes, render: () => scale(scale(quakeRoar(grid), duck(grid, beating, { depthDb: 6, releaseMs: 90 })), db(3)) },
    needle: { stem: "hand", kind: "fx", events: needleHits, render: () => needles(grid) },
    knock: { stem: "hand", kind: "drum", events: keys, render: () => scale(keysAt(grid, keys), db(-3)) },
    voice: {
      stem: "hand",
      kind: "voice",
      events: spoken.map(({ step }): Hit => ({ step, vel: 1, tag: "voice", free: true })),
      render: () => scale(speak(grid, spoken), db(-9)),
    },
    flow: { stem: "air", kind: "fx", render: () => airFlow(grid, breezes) },
    swell: { stem: "fx", kind: "fx", render: () => swells(grid) },
    impact: { stem: "fx", kind: "fx", render: () => impacts(grid) },
    wash: { stem: "fx", kind: "fx", render: () => washes(grid) },
  },
  stems: lowered({
    drums: {
      gain: 0,
      insert: (audio) => {
        const wet = automate(grid, [[at(0), 1], [at(24), 1], [at(40), 0.62], [at(54), 0], [at(112), 0], [at(126), 0.7], [at(128), 0], [at(224), 0], [at(238), 0.95]]);
        const lean = inDb(grid, [[at(0), 0], [at(39.9), 0], [at(40), -5], [at(55.9), -5], [at(56), 0]]);
        const bus = eq(drumBus(throughTube(audio, wet)), [{ kind: "bell", hz: 4500, db: -3.5, q: 0.6 }]);
        return scale(scale(bus, quiet(grid)), lean);
      },
      sends: { room: -22, hall: -30, air: -14 },
    },
    breaks: {
      gain: -7.5,
      insert: (audio) => {
        const lift = inDb(grid, [[at(39), 0], [at(40), -5], [at(56), -5], [at(57), 0], ...THIN.flatMap((bar) => bump(at(bar, 8), at(bar + 1), 4))]);
        return scale(scale(audio, quiet(grid)), lift);
      },
      sends: { room: -20, air: -4 },
    },
    sub: { gain: -4.5, insert: (audio) => scale(scale(audio, quiet(grid)), duck(grid, beats.kick, { depthDb: 7, releaseMs: 95 })) },
    bass: { gain: -5.5, insert: (audio) => scale(scale(audio, quiet(grid)), duck(grid, beating, { depthDb: 5, releaseMs: 90 })), sends: { room: -30 } },
    drone: { gain: -8, insert: (audio) => scale(scale(audio, quiet(grid)), underVoice(grid)), sends: { hall: -16 } },
    clarinet: {
      gain: -7.5,
      insert: (audio) => scale(scale(scale(highpass(audio, 130, 12), quiet(grid)), duck(grid, beats.snare, { depthDb: 1.5 })), underVoice(grid)),
      sends: { hall: -14, echo: -19, room: -28, air: -22 },
    },
    arp: {
      gain: -9,
      insert: (audio) =>
        scale(scale(scale(highpass(audio, 300, 12), quiet(grid)), duck(grid, beating, { depthDb: 3 })), inDb(grid, bump(at(WINDOW.from), at(WINDOW.to), 1.5, 8))),
      sends: { hall: -13, echo: -11, air: -14 },
    },
    pads: {
      gain: -11.5,
      insert: (audio) => scale(scale(scale(audio, quiet(grid)), duck(grid, beating, { depthDb: 4, releaseMs: 140 })), underVoice(grid)),
      sends: { hall: -13 },
    },
    pulse: {
      gain: -6,
      insert: (audio) => scale(scale(audio, quiet(grid)), inDb(grid, [[at(248.2), 0], [at(249.4), -18], [at(249.9), -90]])),
      sends: { hall: -14 },
    },
    earth: { gain: -8, insert: (audio) => scale(audio, quiet(grid)), sends: { hall: -18 } },
    hand: { gain: -2, sends: { hall: -26 } },
    air: { gain: -3, insert: (audio) => scale(scale(audio, quiet(grid)), duck(grid, beating, { depthDb: 7, releaseMs: 110 })) },
    fx: { gain: -10, insert: (audio) => scale(audio, quiet(grid)), sends: { hall: -16 } },
  }),
  returns: {
    room: { process: (audio) => scale(vault(audio), fading(grid)) },
    hall: {
      process: (audio) => scale(eq(reverb(audio, { decaySec: 4.6, size: 1.3, preDelayMs: 28, dampHz: 4200, lowCutHz: 190 }), [{ kind: "bell", hz: 420, db: -3, q: 0.7 }]), fading(grid)),
    },
    air: {
      process: (audio) => scale(reverb(audio, { decaySec: 1.2, size: 0.75, preDelayMs: 7, dampHz: 15000, lowCutHz: 3200 }), fading(grid)),
    },
    echo: { process: (audio) => scale(lowpass(highpass(echo(audio, { sec: grid.sec(3), feedback: 0.42, pingPong: true }), 350, 12), 5200, 12), fading(grid)) },
  },
  allowedClashes: [
    ["throb", "pads"],
    ["throb", "hook"],
    ["pads", "hook"],
    ["pads", "solo"],
    ["drone", "drone"],
    ["throb", "drone"],
    ["drone", "hook"],
    ["drone", "calls"],
    ["drone", "pads"],
    ["drone", "solo"],
    ["drone", "sub"],
    ["drone", "pulse"],
    ["drone", "arp"],
    ["drone", "question"],
  ].map(([first, second]) => ({ parts: [first!, second!] as const, reason: "曲の芯の2音（28秒の線 D と26秒の線 E♭）" })),
  master: { lufs: -10, glueDb: 1.5, prepare: (audio) => scale(audio, db(HEADROOM)) },
});

if (import.meta.main) void produce(import.meta.filename);
