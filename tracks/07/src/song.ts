import {
  at,
  byTime,
  clip,
  convolveStereo,
  db,
  defineSong,
  duck,
  eq,
  highpass,
  impulse,
  layer,
  lowpass,
  mixInto,
  normalize,
  produce,
  reverb,
  scale,
  seconds,
  stereo,
  strike,
  sum,
  transient,
  vault,
  width,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import * as air from "./air.ts";
import * as approach from "./approach.ts";
import * as bass from "./bass.ts";
import * as iron from "./iron.ts";
import * as kit from "./kit.ts";
import * as maker from "./maker.ts";
import { distant, graze, lastStop, reflect, replying, ride, stillness, sweep } from "./moves.ts";
import { BPM, grid, plan, TAIL_SEC } from "./plan.ts";
import * as quake from "./quake.ts";
import * as score from "./score.ts";

const { DROP1, CLOSING, RESUME, THICKEST, SHADOW, DROP2, BRANCHES, ANTIPODE, RETURN } = score;

const kicks = score.kick;
const backbeat = byTime(kicks, score.snare);

const late = (hit: Hit): boolean => hit.step >= at(DROP2);
const early = (hit: Hit): boolean => hit.step < at(DROP2);
const usual = (hit: Hit): boolean => !score.halved(hit);
const pairs = byTime(score.goingDown, score.comingBack).filter(score.halved);
const silenced = (hit: Hit): Hit => (score.resting(hit) ? { ...hit, vel: Number.NEGATIVE_INFINITY } : hit);

const still = stillness(grid);
const ending = lastStop(grid, 4);

const shadowLift = (amount: number): Float32Array => ride(grid, [[103.9, 0], [104, amount], [119.8, amount], [120, 0]]);

const alone = replying(grid);

const rests = (audio: Stereo): Stereo => scale(scale(audio, still), ending);
const stops = (audio: Stereo): Stereo => scale(rests(audio), alone);

const spots = (list: ReadonlyArray<readonly [bar: number, step: number, tag: string, vel: number]>): Hit[] =>
  list.map(([bar, step, tag, vel]) => ({ step: at(bar, step), vel, tag }));

const impacts = spots([
  [0, 0, "big", 1],
  [29, 0, "small", 0.6],
  [DROP1, 0, "big", 0.9],
  [49, 0, "small", 0.75],
  [CLOSING, 0, "small", 0.8],
  [RESUME, 0, "small", 0.75],
  [81, 0, "small", 0.8],
  [THICKEST, 0, "small", 0.9],
  [SHADOW, 0, "shadow", 1],
  [DROP2, 0, "big", 1],
  [BRANCHES, 0, "small", 0.85],
  [BRANCHES + 1, 0, "small", 0.8],
  [RETURN, 0, "big", 1],
]);

const rises = spots([
  [22, 0, "gong", 0.6],
  [27, 8, "climb", 1],
  [46, 8, "inhale", 0.5],
  [62, 0, "crash", 0.8],
  [70, 0, "gong", 0.5],
  [78, 8, "inhale", 0.5],
  [86, 0, "crash", 0.6],
  [126, 0, "gong", 0.45],
  [138, 12, "climb2", 1],
  [158, 0, "crash", 0.8],
  [174, 0, "crash", 0.9],
  [178, 0, "climb3", 0.9],
]);

const rendered = (name: string): Stereo => {
  const barSec = grid.sec(16);
  if (name === "gong") return air.backwards(barSec * 2, "gong");
  if (name === "crash") return air.backwards(barSec * 2, "crash");
  if (name === "climb") return air.climb(barSec * 4, 88, { from: 0.35, to: 6 });
  if (name === "climb2") return air.climb(barSec * 4.75, 142, { from: 0.35, to: 8 });
  if (name === "climb3") return air.climb(barSec * 2, 168, { from: 0.8, to: 9 });
  if (name === "inhale") return iron.inhale("df", barSec * 1.5);
  throw new Error("音がありません: " + name);
};

const lay = (events: readonly Hit[], rangeDb: number, make: (tag: string) => Stereo): Stereo => {
  const out = stereo(grid.length);
  for (const event of events) mixInto(out, make(event.tag ?? ""), grid.sample(event.step), { gain: db((event.vel - 1) * rangeDb) });
  return out;
};

const drums = (audio: Stereo): Stereo => graze(reflect(audio, grid, 1), grid, 420);

const chopped = (events: readonly Hit[], slices: readonly Stereo[]): Stereo => {
  const out = stereo(grid.length);
  for (const hit of events) {
    const piece = slices[Number(hit.tag)];
    if (piece !== undefined) mixInto(out, piece, grid.sample(hit.step) - seconds(kit.SLICE_LEAD), { gain: db((hit.vel - 1) * 18) });
  }
  return out;
};

const phrase = (from: number, to: number): Note[] => score.mid.filter((note) => note.step >= at(from) && note.step < at(to));

const primaryBodies = (): Stereo[] =>
  quake.primary().map((box, index) => normalize(layer({ audio: maker.handKnock(index * 2), gainDb: 0 }, { audio: box, gainDb: -3 }), 0));

export default defineSong({
  track: score.TRACK,
  title: "P′",
  bpm: BPM,
  sections: plan,
  tailSec: TAIL_SEC,
  parts: {
    kick: { stem: "kick", kind: "drum", events: kicks, render: () => strike(grid, kicks, kit.kick(), { velocityDb: 14 }) },
    snare: {
      stem: "snare",
      kind: "drum",
      events: score.snare,
      render: () =>
        sum(
          strike(grid, score.snare.filter(early), maker.coredSnare(1, 4), { velocityDb: 16 }),
          scale(strike(grid, score.snare.filter(late), maker.coredSnare(0, 9), { velocityDb: 16 }), db(1)),
          scale(strike(grid, score.snare.filter(score.halved), highpass(quake.secondary(), 85, 24)), db(-6)),
        ),
    },
    unwind: { stem: "snare", kind: "drum", events: score.unwind, render: () => maker.unwinding(grid, score.unwind, DROP2) },
    rim: { stem: "snare", kind: "drum", events: score.rim, render: () => scale(strike(grid, score.rim, highpass(kit.boxTap(1, 3), 240, 24)), db(-5)) },
    ghost: {
      stem: "snare",
      kind: "drum",
      events: score.ghost,
      render: () =>
        kit.strikeLayers(grid, score.ghostTakes, kit.ghosts(1), {
          velocityDb: 20,
          wander: 2,
          seed: "ghost",
          pan: (_, index) => (index % 2 === 0 ? -0.08 : 0.1),
          rests: score.ghostless,
        }),
    },
    hat: {
      stem: "hats",
      kind: "drum",
      events: score.hat,
      render: () => {
        const rests = score.hatless;
        const middle = kit.strikeLayers(grid, score.hatTakes, kit.hatClosed(), { velocityDb: 17, seed: "hat", pan: () => 0.1, rests });
        const left = kit.strikeLayers(grid, score.hatTakes, kit.hatClosed(), { velocityDb: 15, wander: 2.4, seed: "hat-left", pan: () => -0.95, rests });
        const right = kit.strikeLayers(grid, score.hatTakes, kit.hatClosed(), { velocityDb: 15, wander: 2.4, seed: "hat-right", pan: () => 0.95, rests });
        return sum(scale(middle, db(-1.5)), scale(left, db(-6)), scale(right, db(-6)));
      },
    },
    open: { stem: "hats", kind: "drum", events: score.open, render: () => scale(strike(grid, score.open, kit.hatOpen(), { pan: -0.16 }), db(-4)) },
    ride: { stem: "hats", kind: "drum", events: score.ride, render: () => scale(strike(grid, score.ride, kit.ride(), { pan: 0.22 }), db(-5)) },
    crash: {
      stem: "hats",
      kind: "drum",
      events: score.crash,
      render: () =>
        scale(
          sum(...([1, 2, 3] as const).map((index) => strike(grid, score.crash.filter((hit) => hit.tag === String(index)), kit.crash(index), { maxSec: 4 }))),
          db(-5),
        ),
    },
    card: {
      stem: "paper",
      kind: "drum",
      events: score.card,
      render: () => {
        const turned = (hits: readonly Hit[]): Stereo => strike(grid, hits, kit.cardFlicks(), { velocityDb: 16, pan: (_, index) => (index % 2 === 0 ? -0.45 : 0.4) });
        return sum(turned(score.cardTakes.map(silenced)), turned(score.tick));
      },
    },
    gather: {
      stem: "paper",
      kind: "drum",
      events: score.gather,
      render: () =>
        scale(
          strike(grid, score.gatherTakes.map(silenced), kit.cardFlicks(), { velocityDb: 14, pan: (hit) => Number(hit.tag) * 0.95 }),
          ride(grid, [[DROP2 + 7.99, 3], [DROP2 + 8, 6], [ANTIPODE - 0.1, 6], [ANTIPODE, 3]]),
        ),
    },
    box: {
      stem: "paper",
      kind: "drum",
      events: score.box,
      render: () =>
        sum(
          ...([1, 2, 3, 4, 5] as const).map((index) =>
            strike(grid, score.box.filter((hit) => usual(hit) && hit.tag === String(index)), kit.boxTap(index, index === 1 ? -5 : -1), {
              velocityDb: 16,
              pan: { 1: 0, 2: -0.3, 3: 0.28, 4: 0.35, 5: -0.05 }[index],
            }),
          ),
          approach.boxed(grid, score.box.filter(score.halved)),
        ),
    },
    boxKick: { stem: "quake", kind: "drum", events: score.boxKick, render: () => scale(strike(grid, score.boxKick, quake.secondary(), { velocityDb: 14 }), db(-1)) },
    boxSnare: {
      stem: "paper",
      kind: "drum",
      events: score.boxSnare,
      render: () => sum(strike(grid, score.boxSnare, kit.boxTap(5, -1), { velocityDb: 16 }), scale(strike(grid, score.boxSnare, kit.cardFlicks(), { velocityDb: 16 }), db(-3))),
    },
    riffle: { stem: "paper", kind: "fx", events: score.riffle, render: () => strike(grid, score.riffle, kit.cardRiffle(), { velocityDb: 16, maxSec: grid.sec(8.9) }) },
    loose: { stem: "loose", kind: "drum", events: score.loose, render: () => chopped(score.loose, kit.breakSlices("break-a", BPM)) },
    loose2: { stem: "loose", kind: "drum", events: score.loose2, render: () => chopped(score.loose2, kit.lowBreak(BPM)) },
    primary: {
      stem: "quake",
      kind: "drum",
      events: score.pKnock,
      render: () => quake.knock(grid, score.pKnock, { waveDb: -5, bodyDb: -5, lengthSec: 0.5, bodies: primaryBodies() }),
    },
    secondary: {
      stem: "quake",
      kind: "drum",
      events: score.sKnock,
      render: () => quake.knock(grid, score.sKnock, { waveDb: -12, bodyDb: 0, lengthSec: 0.6, bodies: [quake.secondary()] }),
    },
    downgoing: {
      stem: "quake",
      kind: "drum",
      events: score.goingDown,
      render: () => sum(scale(quake.pair(grid, score.goingDown.filter(usual), false), db(-3)), approach.sent(grid, score.goingDown.filter(score.halved))),
    },
    echo: {
      stem: "quake",
      kind: "drum",
      events: score.comingBack,
      render: () => sum(scale(quake.pair(grid, score.comingBack.filter(usual), true), db(1)), approach.returned(grid, score.comingBack.filter(score.halved))),
    },
    bed: {
      stem: "bed",
      kind: "fx",
      render: () =>
        scale(
          quake.bed(grid, [[1, RETURN]]),
          ride(grid, [
            [0, -15], [16, -15], [24, -19], [29, -15], [31.9, -12], [32, -19], [96, -18], [98, -16], [104, -16], [104.01, -7],
            [120, -10], [128, -15], [136, -14], [143.9, -11], [144, -19], [176, -18], [180, -16],
          ]),
        ),
    },
    station: {
      stem: "bed",
      kind: "fx",
      render: () =>
        scale(
          quake.stationNoise(grid, [
            { from: 0, to: 32, degrees: [44, 114] },
            { from: SHADOW, to: 136, degrees: [112, 114] },
            { from: RETURN, to: RETURN + 2, degrees: [114, 112] },
          ]),
          ride(grid, [[0, -30], [16, -34], [31, -38], [31.9, -60], [103, -60], [104, -20], [120, -25], [134, -50], [179, -60], [180, -28], [181.4, -29.9], [181.9, -90]]),
        ),
    },
    hiss: {
      stem: "bed",
      kind: "fx",
      render: () =>
        scale(
          eq(quake.stationNoise(grid, [{ from: DROP1, to: SHADOW, degrees: [112, 120], semitones: 14 }, { from: DROP2, to: RETURN, degrees: [120, 112], semitones: 14 }]), [
            { kind: "lowCut", hz: 4200, slope: 24 },
            { kind: "highShelf", hz: 8000, db: 6 },
          ]),
          ride(grid, [[DROP1, -15], [CLOSING, -13], [RESUME - 0.1, -5], [RESUME, -13], [98, -13], [102, -40], [DROP2, -12], [RETURN, -10]]),
        ),
    },
    sub: { stem: "sub", kind: "note", events: score.bass, render: () => bass.sub(grid, score.bass) },
    drone: { stem: "sub", kind: "note", events: score.drone, render: () => scale(air.drone(grid, score.drone), db(-13)) },
    swell: { stem: "sub", kind: "note", events: score.swell, render: () => scale(air.lowSwell(grid, score.swell), db(-10)) },
    pulse: { stem: "sub", kind: "fx", events: score.pulse, render: () => scale(strike(grid, score.pulse, air.heartbeat()), db(2)) },
    riffIntro: { stem: "bass", kind: "note", events: score.intro, render: () => scale(bass.midBass(grid, score.intro), ride(grid, [[20, -14], [28, -4], [29, -4]])) },
    riff1: { stem: "bass", kind: "note", events: phrase(DROP1, CLOSING), render: () => bass.midBass(grid, phrase(DROP1, CLOSING)) },
    riff2: { stem: "bass", kind: "note", events: phrase(CLOSING, SHADOW), render: () => bass.midBass(grid, phrase(CLOSING, SHADOW)) },
    riff3: { stem: "bass", kind: "note", events: phrase(DROP2, RETURN + 4), render: () => bass.midBass(grid, phrase(DROP2, RETURN + 4)) },
    creak: {
      stem: "creak",
      kind: "fx",
      events: score.creak,
      render: () => {
        const out = stereo(grid.length);
        score.creak.forEach((hit, index) => {
          const second = hit.step >= at(DROP2);
          mixInto(out, bass.creakGrowl(Number(hit.tag ?? 0) + index, second ? 46.25 : 65.41, grid.sec(9.4), second), grid.sample(hit.step), { gain: db((hit.vel - 1) * 14) });
        });
        return out;
      },
    },
    door: {
      stem: "creak",
      kind: "fx",
      events: score.shadowCreak,
      render: () => scale(lay(score.shadowCreak, 16, (tag) => air.creakLong(tag as "door")), db(-9)),
    },
    ping: {
      stem: "iron",
      kind: "note",
      events: score.ping,
      render: () =>
        sum(
          iron.strikeDeep(grid, score.ping.filter((note) => note.tag === "settle")),
          scale(iron.strikeIron(grid, score.ping.filter((note) => note.tag === "riff"), { ringSec: 0.7 }), db(-5)),
        ),
    },
    focus: { stem: "iron", kind: "note", events: score.focus, render: () => scale(iron.strikeIron(grid, score.focus, { ringSec: 0.55 }), db(-3)) },
    branches: {
      stem: "iron",
      kind: "note",
      events: score.branches,
      render: () => scale(iron.strikeIron(grid, score.branches, { ringSec: (note) => (note.step === at(DROP2) ? 2.6 : 0.6) }), db(2)),
    },
    lateRiff: {
      stem: "iron",
      kind: "note",
      events: score.lateRiff,
      render: () => scale(iron.strikeIron(grid, score.lateRiff, { ringSec: 0.7, spread: 0.7 }), db(5)),
    },
    converge: {
      stem: "iron",
      kind: "note",
      events: score.converge,
      render: () =>
        scale(
          iron.strikeIron(grid, score.converge, {
            ringSec: (note) => (note.step >= at(RETURN) ? 3 : 0.4),
            pan: (note) => (Number(note.tag) * Math.max(0, at(RETURN) - note.step)) / 64,
          }),
          db(-5),
        ),
    },
    third: { stem: "iron", kind: "note", events: score.third, render: () => scale(maker.lastWord(grid, score.third), db(-4)) },
    pad: {
      stem: "pad",
      kind: "note",
      events: score.pad,
      render: () =>
        quake.resonate(quake.bed(grid, [[8, RETURN + 3]], 0.08), grid, score.pad, {
          q: 90,
          tones: [[1, 1], [2, 0.55], [3, 0.28], [4, 0.16], [6, 0.08]],
          attackSec: 1.6,
          releaseSec: 0.5,
        }),
    },
    impact: { stem: "fx", kind: "fx", events: impacts, render: () => lay(impacts, 12, (tag) => air.impact(tag as "big")) },
    rise: { stem: "fx", kind: "fx", events: rises, render: () => scale(lay(rises, 12, rendered), db(-7)) },
    knock: { stem: "hand", kind: "drum", events: score.knock, render: () => maker.knockBeforeDrop(grid, score.knock) },
    question: { stem: "hand", kind: "note", events: score.question, render: () => scale(maker.askOnGlass(grid, score.question), db(-4)) },
    needle: {
      stem: "hand",
      kind: "fx",
      events: score.writing,
      render: () => {
        const out = stereo(grid.length);
        score.writing.forEach((hit, index) => {
          const last = index === score.writing.length - 1;
          const bar = Math.floor(hit.step / 16);
          const until = score.HOLES.find((hole) => hole.bar === bar)?.until ?? 4;
          const audio = hit.tag === "hole" ? maker.writeHole(bar, grid.sec(until - 1.55)) : last ? maker.lifted() : maker.stroke(index);
          mixInto(out, audio, grid.sample(hit.step), { gain: db(-7 + (hit.vel - 1) * 12) });
        });
        const lines = [
          { from: 0, to: 17, level: ride(grid, [[0, -7], [1, -9], [8, -12], [13, -17], [17, -40]]), degree: (bar: number): number => bar },
          { from: RETURN + 0.25, to: RETURN + 1.75, level: ride(grid, [[RETURN, -7], [RETURN + 1, -8], [RETURN + 1.7, -26]]), degree: (): number => 174 },
        ];
        for (const { from, to, level, degree } of lines) {
          const line = stereo(grid.length);
          mixInto(line, maker.placed(maker.writeBars(grid, from, to, degree)), grid.sample(from * 16));
          mixInto(out, scale(line, level), 0);
        }
        return out;
      },
    },
    call: {
      stem: "voice",
      kind: "voice",
      events: score.calls,
      render: () => {
        const out = stereo(grid.length);
        for (const { step, tag } of score.calls) {
          const { from, vowel, to } = tag === "creaking" ? { from: 0.553, vowel: 0.655, to: 1.17 } : { from: 1.392, vowel: 1.66, to: 2.3 };
          mixInto(out, air.speak("phone", from, to), grid.sample(step) - seconds(vowel - from));
        }
        return out;
      },
    },
    voice: {
      stem: "voice",
      kind: "voice",
      events: score.voice,
      render: () => {
        const out = stereo(grid.length);
        mixInto(out, air.speak("phone"), grid.sample(score.voiceSteps.ask), { gain: 1 });
        mixInto(out, air.speak("close"), grid.sample(score.voiceSteps.shadowAsk), { gain: db(-1) });
        mixInto(out, air.speak("phone", 1.215, 2.34), grid.sample(score.voiceSteps.others), { gain: 1 });
        return out;
      },
    },
  },
  stems: {
    kick: { gain: -3, insert: (audio) => stops(distant(graze(clip(audio, { ceilingDb: -0.5, softness: 0.3 }), grid, 420), grid)) },
    snare: { gain: -2.5, insert: (audio) => stops(distant(drums(clip(audio, { ceilingDb: -0.5, softness: 0.3 })), grid)), sends: { box: -18, room: -11 } },
    hats: {
      gain: -9.5,
      insert: (audio) =>
        stops(distant(drums(scale(audio, duck(grid, score.snare, { depthDb: 3, releaseMs: 60 }))), grid)),
      sends: { room: -8.5 },
    },
    loose: { gain: -8.5, insert: (audio) => stops(drums(scale(audio, duck(grid, score.snare, { depthDb: 4, releaseMs: 50 })))), sends: { room: -7 } },
    paper: { gain: -9, insert: (audio) => rests(drums(transient(audio, { attackDb: 2 }))), sends: { box: -15, room: -14 } },
    quake: { gain: -7, insert: (audio) => stops(graze(audio, grid)), sends: { box: -17, mantle: -20 } },
    bed: {
      gain: 2,
      insert: (audio) => scale(graze(scale(highpass(audio, 130, 24), duck(grid, backbeat, { depthDb: 9, releaseMs: 170 })), grid), still),
    },
    sub: {
      gain: -10.5,
      insert: (audio) => stops(scale(lowpass(audio, 190, 24), duck(grid, kicks, { depthDb: 9, holdMs: 45, releaseMs: 75 }))),
    },
    bass: {
      gain: -2.5,
      insert: (audio) =>
        stops(
          scale(
            distant(graze(reflect(scale(bass.midInsert(audio, grid, kicks, byTime(score.snare, score.unwind)), duck(grid, pairs, { depthDb: 8, holdMs: 45, releaseMs: 130 })), grid, 0.8), grid, 300), grid),
            ride(grid, [[63.99, 0], [64, -0.5], [71.9, -0.5], [72, 0], [98, 0], [104, -9], [104.01, 0]]),
          ),
        ),
      sends: { room: -20 },
    },
    creak: { gain: -8, insert: (audio) => stops(scale(scale(audio, duck(grid, backbeat, { depthDb: 5, releaseMs: 90 })), shadowLift(2.5))), sends: { box: -18, mantle: -14 } },
    iron: { gain: -8, insert: (audio) => scale(scale(scale(audio, duck(grid, backbeat, { depthDb: 3, releaseMs: 90 })), still), shadowLift(3)), sends: { mantle: -11 } },
    pad: {
      gain: -3,
      insert: (audio) => {
        const dark = lowpass(highpass(audio, 170, 24), sweep(grid, [[8, 500], [30, 2400], [32, 900], [64, 1300], [98, 3800], [104, 280], [120, 700], [136, 1100], [144, 1800], [176, 3600], [180, 5000]]), 12);
        const level = ride(grid, [[8, -8], [16, -4], [30, 0], [31.9, -2], [32, -5], [64, -4], [98, 0], [103.9, -3], [104, -4], [120, -3], [136, 0], [143.4, 3], [144, -4], [160, -4], [161, 5], [175, 7], [176, -1], [180, 0]]);
        return stops(graze(scale(scale(width(dark, 1.3), level), duck(grid, backbeat, { depthDb: 7, releaseMs: 190 })), grid));
      },
      sends: { mantle: -16 },
    },
    fx: { gain: -8, insert: stops, sends: { mantle: -18 } },
    voice: { gain: -7, sends: { mantle: -12, box: -14 } },
    hand: { gain: -9, insert: (audio) => scale(audio, shadowLift(2)), sends: { mantle: -16 } },
  },
  returns: {
    room: {
      process: (audio) =>
        scale(
          eq(convolveStereo(audio, impulse("chamber", { decaySec: 0.42, dampHz: 9500, attackMs: 0.5, early: 22, lowCutHz: 420 })), [{ kind: "highShelf", hz: 7000, db: 2 }]),
          still,
        ),
    },
    box: { process: (audio) => scale(vault(audio), still) },
    mantle: {
      process: (audio) =>
        scale(scale(reverb(audio, { decaySec: 4.6, size: 1.5, preDelayMs: 26, dampHz: 2600, lowCutHz: 260 }), duck(grid, backbeat, { depthDb: 5, releaseMs: 160 })), still),
    },
  },
  master: { lufs: -9, glueDb: 1, eq: [] },
  allowedClashes: [],
});

if (import.meta.main) void produce(import.meta.filename);
