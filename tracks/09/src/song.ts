import {
  automate, barsOf, clip, compress, createGrid, curve, db, defineSong, drive, duck, eq, fade, highpass, hush, knocks, ladder, lowpass, mixInto, needle, noise, normalize, produce, reverb, reverse, scale, seated, seconds, SR, stereo, strokes, sum, svf, vault, voiceLine, width,
  type Hit, type Note, type Stereo,
} from "../../../common/src/index.ts";
import { cut } from "./bank.ts";
import { askOnBass, bow, pluck, quakeLine } from "./bass.ts";
import { fingers } from "./fingers.ts";
import { sing } from "./choir.ts";
import { crowdClaps, dori, foot, fumba, mkayamba, msindrio } from "./hands.ts";
import { crashSound, drumBus, flamSound, ghostFor, hatSound, kickSound, openHatSound, rideSound, snapped, snareSound, stack, stickSound, tomSound } from "./kit.ts";
import * as music from "./music.ts";
import { placeShots, remember, shorten } from "./players.ts";
import { boom, record, STATIONS, texture } from "./quake.ts";
import { crowdSticks, leadSticks } from "./sticks.ts";
import { CYCLE_STEPS } from "./warp.ts";
import { zither } from "./zither.ts";

const { at: C, barStep, bend, DROPS, HEADS } = music;
const grid = createGrid(music.BPM, barsOf(music.plan), 6);

const riff = bend(music.riff);
const sub = bend(music.subLine);
const reese = bend(music.reeseNotes);
const kick = bend(music.kick);
const snare = bend(music.snare);
const stick = bend(music.stick);
const ghost = bend(music.ghost);
const hat = bend(music.hat);
const openHat = bend(music.openHat);
const ride = bend(music.ride);
const tom = bend(music.tom);
const lead = bend(music.lead);
const crowdAnswer = bend(music.crowdAnswer);
const mbiwi = bend(music.mbiwi);
const msindrioHits = bend(music.msindrioHits);
const fumbaHits = bend(music.fumbaHits);
const doriHits = bend(music.doriHits);
const shakerHits = bend(music.shakerHits);
const clapHits = bend(music.clapHits);
const choirNotes = bend(music.choirNotes);
const zitherNotes = bend(music.zitherNotes);

type Piece = { audio: Stereo; at: number; gain: number; pan?: number };
const place = (pieces: readonly Piece[]): Stereo => {
  const out = stereo(grid.length);
  for (const piece of pieces) mixInto(out, piece.audio, piece.at, { gain: piece.gain, pan: piece.pan ?? 0 });
  return out;
};

const acrossWave = (step: number, seat: number): number => 5 * Math.cos(2 * Math.PI * ((step % CYCLE_STEPS) / CYCLE_STEPS - (seat + 1) / 2)) - 3;

const boomAt = (step: number, gain: number, echoes: number, shift = 0): Piece[] =>
  STATIONS.slice(0, echoes).map((station, index) => ({
    audio: boom(station.name, shift),
    at: grid.sample(step) + ((station.arrivalMin - STATIONS[0].arrivalMin) * 60 * SR) / 911.4,
    gain: gain * db(-3 * index),
  }));

const SILENT = DROPS.map((bar) => bar - 1);
const held = automate(
  grid,
  [
    [0, 0],
    [barStep(C.gather, 0), 0],
    [barStep(C.gather, 4), -1],
    [barStep(C.gather, 11), -1.6],
    [barStep(C.drop1, 0) - 0.1, -1.6],
    [barStep(C.drop1, 0), 0],
    [barStep(C.halve, 0), 0],
    [barStep(C.halve, 4), -1],
    [barStep(C.halve, 11), -2],
    [barStep(C.drop2, 0) - 0.1, -2],
    [barStep(C.drop2, 0), 0],
  ].map(([step, amount]) => [step!, db(amount!)] as const),
);
const stopped = (audio: Stereo): Stereo => scale(scale(audio, hush(grid, HEADS)), held);
const emptied = (audio: Stereo): Stereo => scale(stopped(audio), hush(grid, SILENT, { from: 0.2, until: 16 }));

const withSub = (value: number, other: number): Float32Array =>
  automate(
    grid,
    [
      [0, other],
      [barStep(C.drop1, 0) - 0.5, other],
      [barStep(C.drop1, 0), value],
      [barStep(C.record, 0) - 0.5, value],
      [barStep(C.record, 0), other],
      [barStep(C.drop2, 0) - 0.5, other],
      [barStep(C.drop2, 0), value],
      [barStep(C.hands, 0) - 0.5, value],
      [barStep(C.hands, 0), other],
    ].map(([step, amount]) => [step!, amount!] as const),
  );

const calmer = (calm: number, middle = 0): Float32Array =>
  automate(
    grid,
    [
      [0, calm],
      [barStep(C.gather, 0), calm],
      [barStep(C.gather, 11), calm * 0.7],
      [barStep(C.drop1, 0) - 0.1, calm * 0.7],
      [barStep(C.drop1, 0), 0],
      [barStep(C.record, 0) - 0.1, 0],
      [barStep(C.record, 0), middle],
      [barStep(C.halve, 0), middle],
      [barStep(C.halve, 10), middle * 0.5],
      [barStep(C.drop2, 0) - 0.1, middle * 0.5],
      [barStep(C.drop2, 0), 0],
      [barStep(C.hands, 0) - 0.1, 0],
      [barStep(C.hands, 0), calm],
    ].map(([step, amount]) => [step!, db(amount!)] as const),
  );

const besideVoice = automate(
  grid,
  music.WORDS.flatMap(({ step, roomDb = 0 }) => [[step, 1], [step + 0.6, db(roomDb)], [step + 8.5, db(roomDb)], [step + 9, 1]] as const),
);

const packed = ({ step }: Hit): boolean => step >= barStep(C.drop2, 0) && step < barStep(C.hands, 0);

const opening = (events: readonly Note[]): Float32Array => {
  const out = new Float32Array(grid.length);
  for (let index = 0; index < out.length; index += 1) {
    const step = (index / SR) / grid.stepSec;
    const cycle = Math.floor(step / CYCLE_STEPS);
    const turn = (step - cycle * CYCLE_STEPS) / CYCLE_STEPS;
    const swell = 0.5 - 0.5 * Math.cos(2 * Math.PI * turn);
    const beat = (step % 4) / 4;
    const pulses = cycle === C.switch ? (music.swayAt(step) > 0.5 ? 3 : 2) : 0;
    const wobble = pulses === 0 ? 1 : 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(2 * Math.PI * beat * pulses));
    const bright = cycle === C.drop2 || cycle === C.switch;
    out[index] = (bright ? 1100 + 1100 * swell : 520 + 700 * swell) * wobble;
  }
  for (const note of events) {
    if (note.glide === true) continue;
    const from = grid.sample(note.step);
    const peak = 2600 + 1400 * note.vel;
    for (let index = 0; index < 0.4 * SR && from + index < out.length; index += 1) {
      const level = peak * Math.exp(-index / (0.075 * SR)) * Math.min(1, index / (0.006 * SR));
      out[from + index] = Math.max(out[from + index]!, level);
    }
  }
  return out;
};

const forward = automate(grid, [[0, 1], [barStep(C.drop2, 0) - 0.1, 1], [barStep(C.drop2, 0), db(2)], [barStep(C.loud, 0) - 0.1, db(2)], [barStep(C.loud, 0), 1]]);

const behind = automate(grid, [[0, 1], [barStep(C.both, 0) - 0.1, 1], [barStep(C.both, 0), db(-12)], [barStep(C.both, 11, 8), db(-12)], [barStep(C.all, 0), 1]]);

const REESE_LAYERS = [
  { layer: "ff", bow: "down", cents: 0, pan: 0, gain: 1 },
  { layer: "f", bow: "down", cents: -13, pan: -0.7, gain: 0.8 },
  { layer: "f", bow: "up", cents: 12, pan: 0.7, gain: 0.8 },
  { layer: "mf", bow: "down", cents: 19, pan: -0.3, gain: 0.5, skip: 1 },
  { layer: "mf", bow: "up", cents: -20, pan: 0.3, gain: 0.5, skip: 1 },
] as const;

const PAD_LAYERS = [
  { layer: "mf", bow: "down", cents: -5, pan: -0.6, gain: 0.8 },
  { layer: "mf", bow: "up", cents: 6, pan: 0.6, gain: 0.8 },
  { layer: "p", bow: "down", cents: 0, pan: 0, gain: 0.7 },
] as const;

const knockSound = remember((id) => {
  const index = Number(id);
  const same = knocks({ hz: 174.6, from: 0.8 });
  return seated(
    normalize(
      stack(0.6, [
        snapped({ audio: normalize(same[index % same.length]!, -1), gain: 0.9 }),
        snapped({ audio: fade(normalize(lowpass(cut("thumps", "noise/slap_knuckle_1"), 1800, 12), -1), 0, 0.5), gain: 0.42 }),
      ]),
      -1,
    ),
    { roomDb: -8 },
  );
});

const bars = (count: number): number => (grid.sec(count * 16) * SR) | 0;

export default defineSong({
  track: music.TRACK,
  title: "Twelve Bars Off Mayotte",
  bpm: music.BPM,
  sections: music.plan,
  tailSec: 6,
  parts: {
    kick: { stem: "drums", kind: "drum", events: kick, render: () => placeShots(grid, kick, (_, { take }) => [{ audio: kickSound(take("kick", 4)), gain: 0.82 }], { rangeDb: 16, seed: "kick", human: { db: 0.5 } }) },
    snare: { stem: "drums", kind: "drum", events: snare, render: () => placeShots(grid, snare, (hit, { take }) => [{ audio: snareSound(take("snare", 8)), gain: 0.78 }, ...(hit.tag === "flam" ? [{ audio: flamSound(take("flam", 6)), gain: 0.42, align: "hit" as const }] : [])], { rangeDb: 20, seed: "snare", human: { db: 0.7 } }) },
    stick: { stem: "drums", kind: "drum", midiKey: 37, events: stick, render: () => placeShots(grid, stick, (_, { take }) => [{ audio: stickSound(take("stick", 5)), gain: 0.42 }], { seed: "stick", human: { ms: 1, db: 1 } }) },
    ghost: {
      stem: "drums",
      kind: "drum",
      events: ghost,
      render: () => placeShots(grid, ghost, (hit, { take }) => [{ audio: ghostFor(hit.vel, take("ghost", 12)), gain: 0.55, maxSec: 0.16, fadeSec: 0.08 }], { rangeDb: 14, seed: "ghost", human: { ms: 1.7, db: 1.8, lateMs: 1.5 } }),
    },
    tom: {
      stem: "drums",
      kind: "drum",
      midiKey: 45,
      events: tom,
      render: () =>
        placeShots(
          grid,
          tom,
          (hit, { index }) => {
            const order = hit.tag === "loosen" ? tom.filter((other) => other.tag === "loosen" && other.step <= hit.step).length - 1 : index;
            const high = hit.tag === "loosen" ? order % 6 < 3 : index % 8 >= 4;
            const tune = hit.tag === "loosen" ? -(order % 3) * 2 : (index % 4) - 2;
            return [{ audio: tomSound((high ? "htom/" : "ltom/") + String(11 + (index % 4)) + "/" + String(tune)), gain: 0.72, pan: high ? 0.3 : -0.3, align: "hit" }];
          },
          { rangeDb: 16, seed: "tom", human: { ms: 1, db: 1 } },
        ),
    },
    hat: {
      stem: "tops",
      kind: "drum",
      events: hat,
      render: () =>
        placeShots(
          grid,
          hat,
          (hit, { index, source, take }) => {
            const accent = hit.vel > 0.6;
            const audio = hatSound(accent, index % 2 === 1, take(accent ? "accent" : "light", 4));
            return packed(hit)
              ? [{ audio, gain: 1.44, pan: 0.2, maxSec: (accent ? 0.065 : 0.045) * source.range(0.85, 1.15), fadeSec: 0.045 }]
              : [{ audio, gain: 1.08, pan: 0.2, maxSec: accent ? 0.1 : 0.06, fadeSec: 0.05 }];
          },
          { rangeDb: 19, seed: "hat", human: { ms: 1.3, db: 1.6 } },
        ),
    },
    openHat: {
      stem: "tops",
      kind: "drum",
      midiKey: 46,
      events: openHat,
      render: () =>
        placeShots(grid, openHat, (hit, { take }) => [{ audio: openHatSound((hit.vel > 0.7 ? "4/" : "3/") + String(take("open", 3) + 1)), gain: 0.5, pan: 0.2, maxSec: packed(hit) ? 0.12 : 0.15, fadeSec: 0.05 }], { rangeDb: 14, seed: "openHat", human: { ms: 1, db: 1.2 } }),
    },
    ride: {
      stem: "tops",
      kind: "drum",
      events: ride,
      render: () =>
        placeShots(
          grid,
          ride,
          (hit, { take }) => [{ audio: rideSound(hit.vel > 0.9 ? "bell/2/" + String(take("bell", 3) + 1) : "ride/" + (hit.vel > 0.6 ? "3/" : "2/") + String(take("ride", 4) + 1)), gain: hit.vel > 0.9 ? 0.2 : 0.3, pan: -0.28, maxSec: 0.7, fadeSec: 0.4 }],
          { rangeDb: 12, seed: "ride", human: { ms: 1.2, db: 1.2 } },
        ),
    },
    crash: {
      stem: "tops",
      kind: "fx",
      midiKey: 49,
      events: music.crash,
      render: () => placeShots(grid, music.crash, (hit, { index, take }) => [{ audio: crashSound((hit.vel > 0.9 ? "sizzle/3/" : "crash/3/") + String(take("crash", 4) + 1)), gain: 0.36, pan: index % 2 === 0 ? -0.3 : 0.32 }], { seed: "crash", human: { db: 0.8 } }),
    },
    mkayamba: { stem: "tops", kind: "fx", midiKey: 70, events: shakerHits, render: () => scale(mkayamba(grid, shakerHits, (hit) => (packed(hit) ? "tight" : "loose")), 0.36) },
    sticksLead: { stem: "sticks", kind: "drum", midiKey: 75, events: lead, render: () => scale(leadSticks(grid, lead), 0.7) },
    sticksAnswer: { stem: "sticks", kind: "fx", midiKey: 75, events: crowdAnswer, render: () => scale(crowdSticks(grid, crowdAnswer, music.crowdCount), 0.3) },
    sticksWeave: { stem: "sticks", kind: "fx", midiKey: 76, events: mbiwi, render: () => scale(crowdSticks(grid, mbiwi, music.crowdCount, { waveDb: acrossWave }), 0.55) },
    msindrio: { stem: "hands", kind: "drum", midiKey: 64, events: msindrioHits, render: () => msindrio(grid, msindrioHits) },
    fumba: { stem: "hands", kind: "drum", midiKey: 63, events: fumbaHits, render: () => fumba(grid, fumbaHits) },
    dori: { stem: "hands", kind: "drum", midiKey: 60, events: doriHits, render: () => dori(grid, doriHits) },
    claps: { stem: "hands", kind: "fx", midiKey: 39, events: clapHits, render: () => scale(crowdClaps(grid, clapHits, () => 14), 0.5) },
    foot: { stem: "hands", kind: "drum", midiKey: 35, events: music.footHits, render: () => foot(grid, music.footHits) },
    bass: { stem: "bass", kind: "note", events: riff, render: () => pluck(grid, riff) },
    fingers: { stem: "fingers", kind: "fx", render: () => fingers(grid, riff) },
    question: { stem: "solo", kind: "note", events: music.askNotes, render: () => askOnBass(grid, music.askNotes) },
    reese: {
      stem: "reese",
      kind: "note",
      events: reese,
      render: () => bow(grid, reese, REESE_LAYERS, { attackSec: 0.007, releaseSec: 0.05, slideSec: 0.11, settleDepth: 0.9, rangeDb: 8, choke: true, seed: "reese" }),
    },
    sub: { stem: "sub", kind: "note", events: sub, render: () => quakeLine(grid, sub) },
    choir: { stem: "choir", kind: "voice", events: choirNotes, render: () => sing(grid, choirNotes, { takes: 3 }) },
    chorus: {
      stem: "chorus",
      kind: "voice",
      events: music.longVoices,
      render: () =>
        sing(grid, music.longVoices, {
          kind: "long",
          takes: 2,
          attackSec: 0.05,
          releaseSec: 0.25,
          scoopCents: 60,
          looseSec: 0.014,
          vowelOf: (note) => (note.step < barStep(C.record, 0) ? "o" : note.step < barStep(C.loud, 0) ? "o" : "a"),
          seed: "chorus",
        }),
    },
    bowed: {
      stem: "strings",
      kind: "note",
      events: music.bowedNotes,
      render: () => bow(grid, music.bowedNotes, PAD_LAYERS, { attackSec: 0.18, releaseSec: 0.5, settleDepth: 0.8, seed: "pad" }),
    },
    zither: { stem: "zither", kind: "note", events: zitherNotes, render: () => zither(grid, zitherNotes) },
    quake: {
      stem: "quake",
      kind: "fx",
      events: [C.call, C.drop1, C.record, C.drop2, C.all].map((cycle): Hit => ({ step: barStep(cycle, 0), vel: 1 })),
      render: () =>
        place([
          ...boomAt(barStep(C.call, 0), 0.75, 4),
          ...boomAt(barStep(C.drop1, 0), 0.6, 7),
          ...boomAt(barStep(C.record, 0), 0.8, 7),
          ...boomAt(barStep(C.record, 4), 0.5, 4, -2),
          ...boomAt(barStep(C.record, 8), 0.6, 5, -5),
          ...[1, 2, 3, 5, 6, 7, 9, 10, 11].map((bar): Piece => ({ audio: boom(STATIONS[bar % STATIONS.length]!.name, bar < 4 ? 0 : bar < 8 ? -2 : -5), at: grid.sample(barStep(C.record, bar)), gain: 0.34 })),
          ...music.HALVING.flatMap((step, index) => boomAt(barStep(C.halve, 0, step), 0.4 + index * 0.04, 1, -5)),
          ...boomAt(barStep(C.drop2, 0), 0.6, 7),
          ...boomAt(barStep(C.all, 0), 0.5, 5),
          ...boomAt(barStep(C.hands, 0), 0.6, 7),
        ]),
    },
    knock: { stem: "hand", kind: "drum", midiKey: 77, events: music.knock, render: () => placeShots(grid, music.knock, (_, { index }) => [{ audio: knockSound(String(index)), gain: 0.9, align: "hit" }], { rangeDb: 12, seed: "knock" }) },
    needle: {
      stem: "hand",
      kind: "fx",
      midiKey: 78,
      events: [...music.holeStrokes, ...music.askStrokes].toSorted((first, second) => first.step - second.step),
      render: () => {
        const wave = record("kmbo");
        const pool = strokes({ from: 0.45, to: 0.75 });
        const holes = music.holeStrokes.map((hit, index): Piece => ({ audio: seated(fade(normalize(pool[(index * 7) % pool.length]!, -6), 0.004, 0.03)), at: grid.sample(hit.step), gain: 0.55 }));
        const asked = music.askStrokes.map((hit, index): Piece => ({ audio: seated(normalize(pool[(index * 5 + 3) % pool.length]!, -6)), at: grid.sample(hit.step), gain: 0.6 }));
        const writing = (from: number, count: number, gain: number, seed: string): Piece => ({ audio: seated(normalize(needle(wave, bars(count), { seed }), -8)), at: grid.sample(from), gain });
        return place([
          ...holes,
          ...asked,
          writing(barStep(C.call, 0), 11, 0.34, "first"),
          writing(barStep(C.record, 0), 12, 0.62, "record"),
          { audio: seated(normalize(needle(wave, seconds(6.6), { seed: "last" }), -8)), at: grid.sample(barStep(C.again, 11, 2)), gain: 0.7 },
        ]);
      },
    },
    air: {
      stem: "air",
      kind: "fx",
      render: ({ length, random }) => {
        const sea = { left: noise(length, random("sea-left"), "pink"), right: noise(length, random("sea-right"), "pink") };
        const swell = curve(
          Array.from({ length: Math.ceil(length / SR) * 2 + 2 }, (_, index) => {
            const turn = (index * 0.5) / 17;
            return [index * 0.5, 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(2 * Math.PI * turn)) ** 2] as const;
          }),
          length,
        );
        return scale(lowpass(highpass(sea, 300, 12), 5200, 12), swell);
      },
    },
    riser: {
      stem: "air",
      kind: "fx",
      render: () => {
        const pull = (step: number, sec: number, gain: number): Piece => {
          const source = cut("crash", "crash/sizzle/3/2");
          const frames = Math.round(sec * SR);
          const tail = fade(reverse({ left: source.left.slice(0, frames), right: source.right.slice(0, frames) }), 0.4, 0.01);
          return { audio: normalize(highpass(tail, 400, 12), -3), at: grid.sample(step) - frames, gain };
        };
        const ghosts = [C.gather, C.halve].flatMap((cycle) =>
          STATIONS.slice(0, 6).map((station, index): Piece => ({ audio: reverse(texture(station.name)), at: grid.sample(barStep(cycle, 5 + index * 0.7)), gain: 0.18 + index * 0.05, pan: index % 2 === 0 ? -0.6 : 0.6 })),
        );
        return scale(place([pull(barStep(C.one, 0), 2.5, 0.35), pull(barStep(C.gather, 10), 3.4, 0.7), pull(barStep(C.halve, 10), 4.2, 0.8), pull(barStep(C.lament, 0), 3, 0.4), ...ghosts]), db(15));
      },
    },
    voice: {
      stem: "voice",
      kind: "fx",
      events: music.WORDS.map(({ step, text }): Hit => ({ step, vel: 1, tag: text })),
      render: () => place(music.WORDS.map(({ step, line, lift, endSec = Infinity }): Piece => ({ audio: shorten(voiceLine((step >= barStep(C.again, 0) ? "dry/" : "") + line), endSec, 0.05), at: grid.sample(step), gain: 0.72 * db(lift) }))),
    },
  },
  stems: {
    drums: { gain: 0, insert: (audio) => stopped(width(eq(drumBus(audio), [{ kind: "highShelf", hz: 9500, db: 3.5 }]), 0.85)), sends: { room: -16 } },
    tops: { gain: 3, insert: (audio) => stopped(clip(width(eq(audio, [{ kind: "highShelf", hz: 6500, db: 5 }]), 0.4), { ceilingDb: -6, softness: 0.4 })), sends: { room: -18 } },
    sticks: {
      gain: -1.5,
      insert: (audio) => stopped(eq(compress(audio, { thresholdDb: -16, ratio: 4, attackMs: 1.5, releaseMs: 60, makeupDb: 2 }), [{ kind: "bell", hz: 2600, db: -3, q: 1.2 }])),
      sends: { room: -7, hall: -14 },
    },
    hands: { gain: -5.5, insert: (audio) => stopped(scale(eq(compress(highpass(audio, 42, 24), { thresholdDb: -18, ratio: 3, attackMs: 8, releaseMs: 90, makeupDb: 3 }), [{ kind: "bell", hz: 118, db: -2.5, q: 0.9 }, { kind: "highShelf", hz: 1900, db: 4 }]), behind)), sends: { room: -9, hall: -20 } },
    bass: {
      gain: -3.5,
      insert: (audio) => {
        const pressed = compress(audio, { thresholdDb: -20, ratio: 4, attackMs: 12, releaseMs: 110, makeupDb: 6 });
        const grit = drive(svf(svf(pressed, "high", 260, 0.7), "low", 3200, 0.7), { shape: "tube", gainDb: 14, trimDb: -8 });
        const joined = highpass(sum(pressed, scale(grit, db(-7))), withSub(78, 38), 24);
        const toned = eq(joined, [{ kind: "bell", hz: 230, db: -2, q: 1 }, { kind: "bell", hz: 900, db: 2.5, q: 0.8 }]);
        return stopped(scale(scale(toned, duck(grid, kick, { depthDb: 2.5, releaseMs: 70 })), calmer(-3, -1)));
      },
      sends: { room: -20 },
    },
    fingers: { gain: -9, insert: (audio) => stopped(scale(compress(audio, { thresholdDb: -24, ratio: 3, attackMs: 2, releaseMs: 60, makeupDb: 3 }), duck(grid, [...kick, ...snare], { depthDb: 2, releaseMs: 60 }))), sends: { room: -10 } },
    solo: { gain: -5, insert: (audio) => compress(audio, { thresholdDb: -18, ratio: 3, attackMs: 15, releaseMs: 140, makeupDb: 4 }), sends: { room: -14, hall: -18 } },
    reese: {
      gain: -1,
      insert: (audio) => {
        const pushed = drive(highpass(audio, 70, 12), { shape: "tanh", gainDb: 13, trimDb: -7 });
        const moving = ladder(pushed, opening(reese), { resonance: 0.32, drive: 1.6 });
        const teeth = drive(svf(svf(pushed, "high", 500, 0.7), "low", 4200, 0.7), { shape: "fold", gainDb: 7, trimDb: -13 });
        const joined = highpass(sum(moving, scale(teeth, db(-9))), 96, 24);
        const pressed = compress(joined, { thresholdDb: -18, ratio: 4, attackMs: 6, releaseMs: 80, makeupDb: 4 });
        return stopped(scale(scale(eq(pressed, [{ kind: "bell", hz: 320, db: -2, q: 0.9 }]), duck(grid, [...kick, ...snare], { depthDb: 3.5, releaseMs: 80 })), forward));
      },
      sends: { room: -22 },
    },
    sub: {
      gain: -9,
      insert: (audio) => stopped(scale(lowpass(drive(audio, { shape: "tanh", gainDb: 3, trimDb: -2 }), 260, 24), duck(grid, kick, { depthDb: 14, holdMs: 50, releaseMs: 140 }))),
    },
    choir: {
      gain: -4.5,
      insert: (audio) =>
        stopped(scale(eq(highpass(drive(compress(audio, { thresholdDb: -22, ratio: 3, attackMs: 5, releaseMs: 90, makeupDb: 4 }), { shape: "soft", gainDb: 3, trimDb: -2 }), 260, 24), [{ kind: "bell", hz: 3000, db: 3, q: 0.8 }]), behind)),
      sends: { hall: -9, room: -14 },
    },
    chorus: {
      gain: -5,
      insert: (audio) => stopped(scale(eq(highpass(compress(audio, { thresholdDb: -24, ratio: 3, attackMs: 20, releaseMs: 200, makeupDb: 5 }), 230, 24), [{ kind: "highShelf", hz: 6000, db: 3 }]), duck(grid, [...kick, ...snare], { depthDb: 3, releaseMs: 120 }))),
      sends: { hall: -6 },
    },
    strings: {
      gain: -10,
      insert: (audio) => stopped(scale(highpass(audio, withSub(170, 45), 24), duck(grid, [...kick, ...snare], { depthDb: 2.5, releaseMs: 120 }))),
      sends: { hall: -9 },
    },
    zither: { gain: -3, insert: (audio) => stopped(scale(eq(compress(audio, { thresholdDb: -20, ratio: 3, attackMs: 3, releaseMs: 90, makeupDb: 4 }), [{ kind: "highShelf", hz: 4000, db: 3 }]), behind)), sends: { room: -12, hall: -14 } },
    quake: { gain: -4, insert: emptied },
    hand: { gain: -3, sends: { room: -14 } },
    air: { gain: -26, insert: (audio) => scale(emptied(audio), hush(grid, [202], { from: 6, until: 100 })), sends: { hall: -10 } },
    voice: { gain: 0, sends: { room: -12, hall: -12 } },
  },
  returns: {
    room: { process: (audio) => scale(scale(width(vault(audio), 0.85), calmer(1.5)), besideVoice) },
    hall: { process: (audio) => width(reverb(audio, { decaySec: 2.2, size: 1.1, preDelayMs: 22, dampHz: 6000, lowCutHz: 300 }), 0.95) },
  },
  master: { lufs: -9, glueDb: 1.5 },
});


if (import.meta.main) void produce(import.meta.filename);
