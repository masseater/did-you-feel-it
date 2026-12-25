import {
  at,
  automate,
  byTime,
  chorus,
  clip,
  compress,
  curve,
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
  toStereo,
  vault,
  width,
  type Part,
  type Stereo,
} from "../../../common/src/index.ts";
import { playBreath, playGrains, playKnock, playNeedle, playOcean, playRecord, playSinging, playSwell, playVoice } from "./earth.ts";
import { BPM, plan, TAIL } from "./harmony.ts";
import {
  bassPath,
  humTone,
  playBox,
  playChatter,
  playHum,
  playPad,
  playReese,
  playRhodes,
  playScrape,
  playSteelLead,
  playSteelQuestion,
  playSteelVoice,
  playSub,
  playUpright,
  playViolins,
  playWarmBass,
  steelTone,
  windowOf,
  type SteelTone,
} from "./instruments.ts";
import {
  playBrush,
  playCrash,
  playFill,
  playGhost,
  playHat,
  playKick,
  playLoop,
  playOpenHat,
  playRide,
  playShaker,
  playSideLoop,
  playSnap,
  playSnare,
  playStick,
  playStir,
} from "./kit.ts";
import { LEVELS } from "./levels.ts";
import * as score from "./score.ts";

const { grid, HEADS, DROPS } = score;
const answered = score.cues.answer;
const listening = automate(grid, [[0, 1], [answered - 1.4, 1], [answered, db(-2)], [answered + 15, db(-2)], [answered + 20, 1]]);
const quiet = hush(grid, HEADS).map((value, index) => value * listening[index]!);

const bassOptions = { settleDepth: 1.15, releaseSec: 0.045 };
const WARM = [[0, at(score.DROP2)], [at(score.THIN), at(score.ASCENT)], [at(score.WAKING), at(score.END)]] as const;
const GROWL = [[at(score.DROP2), at(score.THIN)], [at(score.ASCENT), at(score.WAKING)]] as const;
const FLOOR = [[at(score.DROP1), at(104)], [at(score.DROP2), at(score.END)]] as const;

const ROCKING: SteelTone = { attackSec: 0.2, slideSec: 0.17, releaseSec: 0.4, settleDepth: 0.5 };
const STILL: SteelTone = { attackSec: 0.42, slideSec: 0.17, releaseSec: 0.45, settleDepth: 0.4 };

const chordSteel = (audio: Float32Array, pan: number): Stereo => {
  const out = stereo(audio.length);
  mixInto(out, steelTone(audio, { cutHz: 170, brightDb: 6, gainDb: 4 }), 0, { pan });
  return out;
};

const steelVoice = (name: keyof typeof score.steelVoices, tone: SteelTone, pan: number): Part => ({
  stem: "chords",
  kind: "note",
  events: score.steelVoices[name],
  render: () => chordSteel(playSteelVoice(grid, score.steelVoices[name], tone), pan),
});

const BREATH = { from: 168, until: 172 } as const;
const breathing = <T extends { step: number }>(events: readonly T[]): T[] => events.filter(({ step }) => step < at(BREATH.from) || step >= at(BREATH.until));
const open = windowOf(grid, [[0, at(BREATH.from) - 0.1], [at(BREATH.until) - 0.1, at(score.END + 8)]]);
const rested = (audio: Float32Array | Stereo): Stereo => scale(toStereo(audio), open);
const kicks = breathing(score.kick);

const kickDuck = duck(grid, kicks, { depthDb: 9, attackMs: 1.5, holdMs: 32, releaseMs: 105 });
const snareDuck = duck(grid, score.snare, { depthDb: 3, attackMs: 1.5, holdMs: 20, releaseMs: 90 });
const pump = duck(grid, byTime(kicks, score.snare), { depthDb: 4.2, attackMs: 2, holdMs: 30, releaseMs: 170 });
const gentle = duck(grid, byTime(kicks, score.snare), { depthDb: 1.8, attackMs: 2, holdMs: 20, releaseMs: 120 });

type Ride = ReadonlyArray<readonly [bar: number, levelDb: number]>;
const riding = (points: Ride): Float32Array => automate(grid, points.map(([bar, levelDb]) => [at(bar), levelDb] as const)).map((value) => db(value));

const bassRide = riding([[16, -8], [24, -8], [30, -10], [31.9, -8], [32, 0], [63.9, 0], [64, -3.5], [79.9, -3], [80, -8], [103.9, -6], [104, -8], [110, -10], [111.9, -8], [112, 0], [135.9, 0], [136, -3], [143.9, -3], [144, 0], [175.9, 0], [176, -2], [184, -4], [188, -7]]);

type Closing = { kind: "low" | "high"; from: number; until: number; points: ReadonlyArray<readonly [bar: number, hz: number]> };

const CLOSINGS: readonly Closing[] = [
  { kind: "low", from: 24, until: score.DROP1, points: [[24, 17000], [25, 12000], [28, 4600], [30, 1900], [32, 1500]] },
  { kind: "high", from: 104, until: score.DROP2, points: [[104, 24], [105, 90], [108, 260], [110, 420], [112, 420]] },
];

const closing = (audio: Stereo): Stereo => {
  const out = { left: audio.left.slice(), right: audio.right.slice() };
  const seam = 480;
  for (const { kind, from, until, points } of CLOSINGS) {
    const start = grid.sample(at(from));
    const end = Math.min(out.left.length, grid.sample(at(until)));
    const cut = { left: audio.left.slice(start, end), right: audio.right.slice(start, end) };
    const cutoff = curve(points.map(([bar, hz]) => [grid.sec(at(bar - from)), Math.log2(hz)] as const), end - start).map((value) => 2 ** value);
    const shut = kind === "low" ? lowpass(cut, cutoff, 12) : highpass(cut, cutoff, 12);
    for (let index = 0; index < end - start; index += 1) {
      const share = Math.min(1, index / seam);
      out.left[start + index] = cut.left[index]! * (1 - share) + shut.left[index]! * share;
      out.right[start + index] = cut.right[index]! * (1 - share) + shut.right[index]! * share;
    }
  }
  return out;
};

const humRide = riding([[47.9, 0], [48, 4], [56, 4], [56.5, 0]]);
const cleared = (audio: Stereo): Stereo => eq(audio, [{ kind: "bell", hz: 640, db: -2.5, q: 1.4 }]);
const awake = automate(grid, [[0, 0], [at(31.9), 0], [at(32), 1], [at(103), 1], [at(106), 0], [at(111.9), 0], [at(112), 1], [at(192), 1]]);
const asleep = awake.map((value) => 1 - value);
const sharpened = (audio: Stereo, shelfDb: number, bellDb: number): Stereo =>
  sum(scale(audio, asleep), scale(eq(audio, [{ kind: "highShelf", hz: 4200, db: shelfDb, q: 0.7 }, { kind: "bell", hz: 4700, db: bellDb, q: 0.7 }]), awake));
const drumRide = riding([[15.9, 0], [16, -2], [24, -2], [30, -3], [31.9, -3], [32, 0], [103.9, 0], [104, -1.5], [110, -3], [111.9, -3], [112, 0]]);
const padOpen = automate(grid, [
  [0, 700],
  [at(16), 950],
  [at(30), 1300],
  [at(32), 1700],
  [at(64), 1100],
  [at(80), 800],
  [at(110), 2600],
  [at(112), 2400],
  [at(144), 3000],
  [at(176), 1800],
  [at(192), 600],
]);

const leveled = (parts: Record<string, Part>): Record<string, Part> =>
  Object.fromEntries(
    Object.entries(parts).map(([name, part]) => {
      const level = LEVELS[name];
      if (level === undefined) throw new Error("levels.ts に音量がありません: " + name);
      return [name, { ...part, render: (context) => scale(toStereo(part.render(context)), db(level)) } satisfies Part];
    }),
  );

export default defineSong({
  track: score.TRACK,
  title: "Fourteen Months",
  bpm: BPM,
  sections: plan,
  tailSec: TAIL,
  parts: leveled({
    kick: { stem: "drums", kind: "drum", events: kicks, render: () => rested(playKick(grid, score.kick, at(score.DROP2))) },
    snare: { stem: "drums", kind: "drum", events: score.snare, render: () => playSnare(grid, score.snare, at(score.DROP2)) },
    ghost: { stem: "drums", kind: "drum", events: score.ghost, render: () => playGhost(grid, score.ghost) },
    brush: { stem: "drums", kind: "drum", events: score.brush, render: () => playBrush(grid, score.brush) },
    stick: { stem: "drums", kind: "drum", events: breathing(score.stick), render: () => rested(playStick(grid, score.stick)) },
    fill: { stem: "drums", kind: "drum", events: score.fill, render: () => playFill(grid, score.fill) },
    loopA: { stem: "tops", kind: "drum", events: score.loopA, midiKey: 35, render: () => playLoop(grid, score.LOOP_A, score.loopA, 3) },
    loopB: { stem: "tops", kind: "drum", events: breathing(score.loopB), midiKey: 35, render: () => rested(playLoop(grid, score.LOOP_B, score.loopB, 3)) },
    loopSide: { stem: "tops", kind: "drum", events: score.loopSide, midiKey: 35, render: () => playSideLoop(grid, score.LOOP_SIDE, score.loopSide, 2) },
    hat: { stem: "tops", kind: "drum", events: score.hat, render: () => playHat(grid, score.hat) },
    openHat: { stem: "tops", kind: "drum", events: score.openHat, render: () => playOpenHat(grid, score.openHat) },
    shaker: { stem: "tops", kind: "drum", events: score.shaker, render: () => playShaker(grid, score.shaker) },
    ride: { stem: "tops", kind: "drum", events: score.ride, render: () => playRide(grid, score.ride) },
    crash: { stem: "tops", kind: "drum", events: score.crash, render: () => playCrash(grid, score.crash) },
    snap: { stem: "tops", kind: "drum", events: score.snap, midiKey: 39, render: () => playSnap(grid, score.snap) },
    stir: { stem: "tops", kind: "fx", events: score.stir, midiKey: 82, render: () => playStir(grid, score.stir) },
    bass: { stem: "bass", kind: "note", events: breathing(score.bass), render: () => rested(playSub(bassPath(grid, score.bass, bassOptions), windowOf(grid, FLOOR))) },
    bassWarm: {
      stem: "bass",
      kind: "fx",
      render: () => rested(scale(playWarmBass(bassPath(grid, score.bass, bassOptions)), windowOf(grid, WARM))),
    },
    bassWood: { stem: "bass", kind: "fx", render: () => rested(highpass(playUpright(grid, score.bass), 96, 24)) },
    bassGrowl: { stem: "bass", kind: "fx", render: () => rested(scale(playReese(grid, bassPath(grid, score.bass, bassOptions)), windowOf(grid, GROWL))) },
    steel1: steelVoice("steel1", ROCKING, -0.12),
    steel2: steelVoice("steel2", STILL, 0.8),
    steel3: steelVoice("steel3", STILL, -0.8),
    steel4: steelVoice("steel4", STILL, 0.4),
    pad: { stem: "chords", kind: "fx", render: () => width(playPad(grid, Object.values(score.steelVoices), padOpen), 1.25) },
    rhodes: { stem: "keys", kind: "note", events: score.rhodes, render: () => playRhodes(grid, score.rhodes) },
    chatter: { stem: "keys", kind: "note", events: score.chatter, render: () => playChatter(grid, score.chatter) },
    box: { stem: "lead", kind: "note", events: score.box, render: () => playBox(grid, score.box) },
    steelLead: {
      stem: "lead",
      kind: "note",
      events: byTime(score.steelLead, score.steelEntry),
      render: () => chorus(steelTone(sum(playSteelLead(grid, score.steelLead), playSteelLead(grid, score.steelEntry)).left, { cutHz: 230, brightDb: 5, gainDb: 5 }), { depthMs: 1.6, delayMs: 11, rateHz: 0.4, voices: 2, mix: 0.38 }),
    },
    scrape: { stem: "lead", kind: "fx", render: () => sum(playScrape(grid, score.steelLead, Object.values(score.steelVoices)), playScrape(grid, score.steelEntry, [])) },
    question: { stem: "lead", kind: "note", events: score.question, render: () => steelTone(playSteelQuestion(grid, score.question), { cutHz: 230, brightDb: 6, gainDb: 5 }) },
    violins: { stem: "lead", kind: "note", events: score.violins, render: () => width(playViolins(grid, score.violins), 1.35) },
    hum: {
      stem: "hum",
      kind: "voice",
      events: score.hum,
      render: () => {
        const out = stereo(grid.length);
        mixInto(out, playHum(grid, score.hum, { offset: 0, cents: 0, startSec: 0.35 }), 0);
        mixInto(out, playHum(grid, score.hum, { offset: 1, cents: 6, startSec: 0.6 }), 520, { gain: 0.78, pan: -0.8 });
        mixInto(out, playHum(grid, score.hum, { offset: -1, cents: -7, startSec: 0.85 }), 830, { gain: 0.78, pan: 0.8 });
        return { left: humTone(out.left), right: humTone(out.right) };
      },
    },
    grains: { stem: "earth", kind: "fx", render: () => playGrains(grid, score.TREMOR, 30) },
    record: { stem: "earth", kind: "fx", render: () => playRecord(grid) },
    singing: { stem: "earth", kind: "fx", render: () => playSinging(grid, Object.values(score.steelVoices)) },
    ocean: { stem: "earth", kind: "fx", render: () => playOcean(grid) },
    swell: { stem: "earth", kind: "fx", render: () => playSwell(grid, [48, 64, 128, 160]) },
    knock: { stem: "hand", kind: "drum", events: score.knock, midiKey: 37, render: () => playKnock(grid, score.knock) },
    needle: { stem: "hand", kind: "fx", events: score.needle, midiKey: 70, render: () => playNeedle(grid, score.needle) },
    breath: { stem: "hand", kind: "fx", render: () => playBreath(grid, DROPS) },
    voice: {
      stem: "hand",
      kind: "voice",
      render: () =>
        playVoice(grid, [
          [score.cues.firstQuestion, "were-you-asleep", -5, -16],
          [score.cues.secondQuestion, "were-you-asleep", -5, -16],
          [score.cues.answer, "slept-through-it", -1, -18],
        ]),
    },
  }),
  stems: {
    drums: {
      gain: -1.5,
      insert: (audio) => {
        const dense = compress(audio, { thresholdDb: -22, ratio: 5, attackMs: 9, releaseMs: 80, makeupDb: 9 });
        return scale(scale(closing(clip(sharpened(sum(audio, scale(dense, db(-14))), 2.8, 2), { ceilingDb: 0, softness: 0.4 })), quiet), drumRide);
      },
      sends: { room: -16, hall: -34 },
    },
    tops: { gain: -2.3, insert: (audio) => scale(scale(closing(clip(sharpened(audio, 2, 4.3), { ceilingDb: 1, softness: 0.4 })), quiet), drumRide), sends: { room: -24, hall: -27 } },
    bass: { gain: -6.5, insert: (audio) => scale(scale(scale(scale(audio, quiet), kickDuck), snareDuck), bassRide) },
    chords: { gain: -8, insert: (audio) => scale(scale(closing(cleared(audio)), quiet), pump), sends: { hall: -9 } },
    keys: { gain: -9, insert: (audio) => scale(scale(closing(cleared(audio)), quiet), pump), sends: { hall: -13, echo: -16 } },
    lead: { gain: -7.5, insert: (audio) => scale(scale(closing(audio), quiet), gentle), sends: { hall: -10, echo: -13 } },
    hum: { gain: -9, insert: (audio) => scale(scale(scale(audio, quiet), gentle), humRide), sends: { hall: -11 } },
    earth: { gain: -10.5, insert: (audio) => scale(audio, quiet), sends: { hall: -12 } },
    hand: { gain: -6.5, sends: { hall: -20 } },
  },
  returns: {
    room: { process: (audio) => vault(audio) },
    hall: {
      process: (audio) =>
        scale(eq(reverb(audio, { decaySec: 2.9, size: 1.25, preDelayMs: 22, dampHz: 6500, lowCutHz: 260 }), [{ kind: "lowCut", hz: 260, slope: 12 }, { kind: "bell", hz: 420, db: -2.5, q: 0.8 }]), pump),
    },
    echo: { process: (audio) => scale(echo(audio, { sec: grid.sec(6), feedback: 0.4, pingPong: true, lowHz: 420, highHz: 4200 }), gentle) },
  },
  master: { lufs: -10, glueDb: 1.4 },
});

if (import.meta.main) void produce(import.meta.filename);
