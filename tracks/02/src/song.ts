import {
  automate,
  breakHits,
  byTime,
  clip,
  compress,
  cored,
  db,
  defineSong,
  drive,
  duck,
  echo,
  eq,
  findBreaks,
  follow,
  highpass,
  hush,
  lowpass,
  mixInto,
  playBreak,
  produce,
  reverb,
  scale,
  SR,
  stereo,
  strike,
  sum,
  transient,
  vault,
  width,
  within,
  type EqMove,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { at } from "../../../common/src/score.ts";
import { breakBars, crash, cutout, ghost, hat, kick, knocking, loosened, open, quakes, ravel, ride, shuffleBars, snare } from "./drums.ts";
import { AMEN_BARS, buildBreak, buildCrash, buildGhosts, buildHats, buildKick, buildOpenHat, buildRide, buildSnare, opened, together } from "./kit.ts";
import { asks, bass, buried, counter, keys, lead, pads, stabs, strings, sub, violins } from "./music.ts";
import { renderNeedle, written } from "./needle.ts";
import { BAR, BPM, grid, HOLE, HOLES, plan, TAIL_SEC, TRACK, WAITS } from "./plan.ts";
import { impacts, renderBowedAsk, renderGround, renderImpacts, renderKeys, renderStrings, renderSwells, renderViolins, swells } from "./players.ts";
import { meltEvents, screamEvents } from "./screams.ts";
import { renderSpoken, renderSung, spokenEvents, sung } from "./speech.ts";
import { recordEvents, renderKnock, renderLoosened, renderMelts, renderQuakes, renderRavel, renderScreams, renderSeismogram } from "./tremor.ts";
import { polishBass, renderBass, renderLead, renderLeadAsk, renderPad, renderStab, renderSub, thicken } from "./voices.ts";

const level = (audio: Stereo, gainDb: number): Stereo => scale(audio, db(gainDb));

const openHz = (step: number): number => {
  const bar = step / 16;
  if (bar < BAR.drop1a) return 900 * (6500 / 900) ** ((bar - BAR.build1) / 14);
  if (bar < BAR.half) return 5200;
  if (bar < BAR.last) return 3200;
  return 7000;
};

const breakEvents: Hit[] = cutout(
  breakBars.flatMap((bar) =>
    Array.from({ length: 16 }, (_, step) => ({ step: at(bar, step), vel: 1, tag: "slice-" + String((bar % AMEN_BARS) * 16 + step) })),
  ),
);

const renderBreak = (): Stereo => {
  const out = stereo(grid.length);
  const { slices } = buildBreak(grid.stepSec);
  for (const { step, tag } of breakEvents) {
    const slice = slices[Number(tag?.slice(6))];
    if (slice !== undefined) mixInto(out, slice, grid.sample(step) - 12);
  }
  return opened(eq(out, [{ kind: "highShelf", hz: 4500, db: -2.5 }]), -5);
};

const renderKick = (): Stereo => {
  const full = eq(level(buildKick(), -1.5), [{ kind: "bell", hz: 900, db: 5, q: 0.8 }]);
  const lean = eq(full, [{ kind: "lowShelf", hz: 120, db: -2 }]);
  const steady = ({ step }: Hit): boolean => step >= at(BAR.drop2a, 1) && step < at(BAR.drop2b);
  return sum(strike(grid, kick.filter((hit) => !steady(hit)), full), strike(grid, kick.filter(steady), lean));
};

const [SHUFFLE] = findBreaks({ name: "Jungle Beat 03" });
const shuffleEvents = cutout(
  breakHits(SHUFFLE!, { bar: BAR.drop2a, times: 4, tightness: 1 }).filter(({ step }) => shuffleBars.includes(Math.floor(step / 16))),
);

const renderShuffle = (): Stereo => {
  const played = playBreak(grid, SHUFFLE!, shuffleEvents, { gain: ({ vel }) => 0.55 + 0.45 * vel });
  const top = transient(eq(played, [{ kind: "lowCut", hz: 380, slope: 24 }, { kind: "highShelf", hz: 6500, db: 2 }]), { attackDb: 4, sustainDb: -3 });
  return opened(drive(compress(top, { thresholdDb: -22, ratio: 3.5, attackMs: 4, releaseMs: 60, makeupDb: 6 }), { shape: "tanh", gainDb: 3 }), -7);
};

const muffled = (audio: Stereo): Stereo => {
  const cutoff = Float32Array.from({ length: grid.length }, (_, index) => {
    const bar = grid.stepOf(index / SR) / 16;
    if (bar < BAR.build1) return 700 * (4000 / 700) ** Math.max(0, (bar - BAR.intro) / 16);
    return 2600 * (320 / 2600) ** Math.min(1, Math.max(0, (bar - BAR.outro) / 12));
  });
  return lowpass(audio, cutoff, 24);
};

const [FIRST_ASK, SECOND_ASK, LAST_ASK] = asks;

const renderAsks = (): Stereo =>
  sum(
    level(lowpass(renderLeadAsk(FIRST_ASK!), 5200, 12), -4),
    level(renderBowedAsk(SECOND_ASK!), 2),
    level(renderBowedAsk(LAST_ASK!), 3),
    level(lowpass(renderLeadAsk(LAST_ASK!), 900, 24), -9),
  );

const drops = (events: readonly Hit[]): Hit[] => events.filter(({ vel }) => vel >= 0.7);
const beats = byTime(drops(kick), drops(snare));

const once = <T>(make: () => T): (() => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};

const holes = once(() => hush(grid, HOLES, { from: HOLE.from, until: HOLE.to }));
const waits = once(() => hush(grid, WAITS, { from: 0, until: 16 }));
const lift = once(() =>
  automate(grid, [
    [0, 1],
    [at(BAR.build1), db(-4)],
    [at(BAR.drop1a - 2), db(-7.5)],
    [at(BAR.drop1a) - 0.1, db(-7.5)],
    [at(BAR.drop1a), 1],
    [at(BAR.build2 + 4), 1],
    [at(BAR.build2 + 8), db(-2.5)],
    [at(BAR.drop2a - 2), db(-7)],
    [at(BAR.drop2a) - 0.1, db(-7)],
    [at(BAR.drop2a), 1],
  ]),
);
const thinned = once(() =>
  automate(grid, [
    [0, 24],
    [at(28), 24],
    [at(34), 320, -2],
    [at(BAR.drop1a) - 0.1, 260],
    [at(BAR.drop1a), 24],
    [at(100), 40],
    [at(103), 90],
    [at(106), 1100],
    [at(BAR.drop2a) - 0.1, 1100],
    [at(BAR.drop2a), 24],
  ]),
);

const driving = once(() =>
  automate(grid, [
    [0, 1],
    [at(100) - 0.1, 1],
    [at(100), db(3.5)],
    [at(103), db(5)],
    [at(106), db(1)],
    [at(BAR.drop2a) - 0.1, db(1)],
    [at(BAR.drop2a), 1],
  ]),
);

const UNVEILED = [141, 143, 145] as const;
const unveiled = (depthDb: number): Float32Array =>
  automate(grid, [[0, 1], ...UNVEILED.flatMap((bar): Array<[number, number]> => [[at(bar) - 1, 1], [at(bar), db(depthDb)], [at(bar + 1) - 1, db(depthDb)], [at(bar + 1) - 0.1, 1]])]);

const crowded = (depthDb: number): Float32Array =>
  automate(grid, [
    [0, 1],
    [at(BAR.drop1b) - 0.1, 1],
    [at(BAR.drop1b), db(depthDb)],
    [at(BAR.break), db(depthDb)],
    [at(BAR.break) + 0.1, 1],
    [at(BAR.drop2b) - 0.1, 1],
    [at(BAR.drop2b), db(depthDb)],
    [at(BAR.outro), db(depthDb)],
    [at(BAR.outro) + 0.1, 1],
  ]);

const activity = (list: readonly Note[]): Float32Array => {
  const active = new Float32Array(grid.length);
  for (const { step, len } of list) active.fill(1, grid.sample(step), grid.sample(step + len));
  return follow(active, 4, 45);
};
const riffing = once(() => activity(lead.filter(({ vel }) => vel >= 0.45)));
const singing = once(() => activity(sung));

const giveWay = (audio: Stereo, amount: Float32Array, move: EqMove): Stereo =>
  sum(scale(audio, amount.map((value) => 1 - value)), scale(eq(audio, [move]), amount));

const yielding = (audio: Stereo, depthDb: number): Stereo =>
  giveWay(giveWay(audio, riffing(), { kind: "bell", hz: 1900, db: depthDb, q: 0.55 }), singing(), {
    kind: "bell",
    hz: 1300,
    db: depthDb - 3,
    q: 0.45,
  });

const aside = (audio: Stereo): Stereo => giveWay(audio, singing(), { kind: "bell", hz: 2200, db: -9, q: 0.45 });

const pocketed = (audio: Stereo): Stereo => giveWay(audio, singing(), { kind: "bell", hz: 2300, db: -3, q: 0.6 });

const softer = once(() => automate(grid, [[0, db(-1.8)], [at(BAR.drop1a - 1), db(-1.8)], [at(BAR.drop1a) - 0.1, db(-1.8)], [at(BAR.drop1a), 1]]));

const opening = (audio: Stereo): Stereo => {
  const since = grid.sample(at(BAR.build1));
  const until = grid.sample(at(BAR.drop1a - 1));
  const sweep = Float32Array.from({ length: grid.length }, (_, index) => 620 * (15000 / 620) ** Math.min(1, Math.max(0, (grid.stepOf(index / SR) / 16 - BAR.build1) / 14)) );
  const filtered = lowpass(audio, sweep, 24);
  const out = { left: audio.left.slice(), right: audio.right.slice() };
  out.left.set(filtered.left.subarray(since, until), since);
  out.right.set(filtered.right.subarray(since, until), since);
  return scale(out, softer());
};

const silenced = (audio: Stereo): Stereo => scale(scale(scale(audio, holes()), waits()), lift());
const ducked = (audio: Stereo, depthDb: number, releaseMs: number, holdMs = 25): Stereo =>
  scale(audio, duck(grid, beats, { depthDb, releaseMs, holdMs }));
const echoed = (audio: Stereo, floorDb: number): Stereo =>
  scale(scale(audio, hush(grid, HOLES, { from: HOLE.from, until: HOLE.to, floorDb })), hush(grid, WAITS, { from: 0.3, until: 16, floorDb: -50 }));

const drumBus = (audio: Stereo): Stereo => {
  const glued = compress(audio, { thresholdDb: -11, ratio: 2, attackMs: 14, releaseMs: 90, kneeDb: 8 });
  const smashed = compress(highpass(audio, 140, 12), { thresholdDb: -32, ratio: 9, attackMs: 0.8, releaseMs: 75, makeupDb: 14 });
  const warm = drive(sum(glued, level(smashed, -15)), { shape: "tanh", gainDb: 2, trimDb: -1.6 });
  return highpass(clip(warm, { ceilingDb: -0.5, softness: 0.25 }), thinned(), 12);
};

export default defineSong({
  track: TRACK,
  title: "Thirty a Second",
  bpm: BPM,
  sections: plan,
  tailSec: TAIL_SEC,
  parts: {
    kick: { stem: "drums", kind: "drum", events: kick, render: renderKick },
    snare: {
      stem: "drums",
      kind: "drum",
      events: snare,
      render: () =>
        scale(eq(strike(grid, snare, together(([1, 2, 3] as const).map((take) => cored(buildSnare(take), { hz: 186, mixDb: -8, take })))), [{ kind: "bell", hz: 1500, db: 3, q: 0.6 }]), unveiled(-8)),
    },
    ghost: { stem: "drums", kind: "drum", events: ghost, render: () => level(strike(grid, ghost, buildGhosts(), { velocityDb: 20 }), -9) },
    hat: {
      stem: "drums",
      kind: "drum",
      events: hat,
      render: () => level(strike(grid, hat, buildHats(), { velocityDb: 18, pan: (_, index) => (index % 2 === 0 ? 0.16 : -0.12) }), -10),
    },
    open: { stem: "drums", kind: "drum", events: open, render: () => level(opened(strike(grid, open, buildOpenHat(), { pan: -0.18, maxSec: 0.19 }), -5), -13.5) },
    ride: { stem: "drums", kind: "drum", events: ride, render: () => level(opened(strike(grid, ride, buildRide(), { pan: 0.28, velocityDb: 16 }), -5), -17.5) },
    crash: {
      stem: "drums",
      kind: "drum",
      events: crash,
      render: () => level(strike(grid, crash, [buildCrash(1), buildCrash(2)], { velocityDb: 16 }), -11),
    },
    breaks: { stem: "drums", kind: "fx", events: breakEvents, render: () => level(renderBreak(), -8.5) },
    shuffle: { stem: "drums", kind: "fx", events: shuffleEvents, render: () => level(renderShuffle(), -8) },

    screams: { stem: "hits", kind: "fx", events: screamEvents, render: () => level(renderScreams(), -7.5) },
    unravel: { stem: "hits", kind: "fx", events: meltEvents, render: () => level(renderMelts(), -5) },
    loosen: { stem: "hits", kind: "drum", events: loosened, render: () => scale(level(renderLoosened(loosened), -2.5), unveiled(2)) },
    ravel: { stem: "hits", kind: "fx", events: ravel, render: () => level(renderRavel(ravel), -3.5) },
    quakes: { stem: "hits", kind: "drum", events: quakes, render: () => level(renderQuakes(quakes), -5) },
    record: { stem: "record", kind: "fx", events: recordEvents, render: () => level(renderSeismogram(), -7.5) },

    sub: { stem: "sub", kind: "note", events: sub, render: () => level(renderSub(sub), -8.5) },
    bass: { stem: "bass", kind: "note", events: bass, render: () => level(renderBass(bass), -1) },

    lead: { stem: "lead", kind: "note", events: lead, render: () => level(renderLead(lead), 1) },
    counter: { stem: "lead", kind: "note", events: counter, render: () => level(renderLead(counter), -8) },
    buried: { stem: "lead", kind: "note", events: buried, render: () => level(muffled(renderLead(buried)), -4) },

    stabs: { stem: "music", kind: "note", events: stabs, render: () => level(renderStab(stabs), -11) },
    pads: { stem: "music", kind: "note", events: pads, render: () => level(renderPad(pads, openHz), -18) },
    strings: { stem: "music", kind: "note", events: strings, render: () => level(renderStrings(strings), 0) },
    violins: { stem: "music", kind: "note", events: violins, render: () => level(renderViolins(violins), 0) },
    keys: { stem: "music", kind: "note", events: keys, render: () => level(renderKeys(keys), 0.5) },

    question: { stem: "voice", kind: "fx", events: spokenEvents, render: () => level(renderSpoken(), -4) },
    sung: { stem: "voice", kind: "voice", events: sung, render: () => level(renderSung(), -1) },

    knock: { stem: "hand", kind: "drum", events: knocking, render: () => level(renderKnock(knocking), -3) },
    ask: { stem: "hand", kind: "note", events: byTime(...asks), render: renderAsks },
    needle: { stem: "hand", kind: "fx", events: written, render: () => level(renderNeedle(), -5) },

    impacts: { stem: "fx", kind: "fx", events: impacts, render: () => level(renderImpacts(), -6) },
    swells: { stem: "fx", kind: "fx", events: swells, render: () => level(renderSwells(), -14) },
    ground: { stem: "fx", kind: "fx", render: () => level(renderGround(), -22) },
  },
  stems: {
    drums: { gain: -3, insert: (audio) => scale(silenced(pocketed(drumBus(audio))), driving()), sends: { room: -19 } },
    hits: { gain: -3, insert: silenced, sends: { room: -17, hall: -24 } },
    record: {
      gain: -3,
      insert: (audio) => scale(scale(yielding(audio, -5), lift()), duck(grid, within(beats, BAR.drop2a, BAR.outro), { depthDb: 8, releaseMs: 120 })),
      sends: { hall: -18 },
    },
    sub: { gain: -3, insert: (audio) => scale(silenced(ducked(audio, 7, 85, 30)), crowded(0.7)) },
    bass: { gain: -3, insert: (audio) => scale(silenced(ducked(yielding(polishBass(audio), -5), 5, 80)), crowded(-1)), sends: { room: -24 } },
    lead: { gain: -3, insert: (audio) => scale(silenced(scale(ducked(aside(thicken(opening(audio))), 3, 90), unveiled(-10))), crowded(-3)), sends: { delay: -13, hall: -17 } },
    music: { gain: -3, insert: (audio) => scale(silenced(scale(ducked(yielding(audio, -5), 4.5, 120), unveiled(-8))), crowded(-2)), sends: { hall: -14 } },
    voice: {
      gain: -3,
      insert: (audio) => scale(audio, duck(grid, within(beats, BAR.drop2a, BAR.outro), { depthDb: 2, releaseMs: 80 })),
      sends: { delay: -16, room: -15 },
    },
    hand: { gain: -3, sends: { room: -14, hall: -22 } },
    fx: { gain: -3, insert: silenced, sends: { hall: -16 } },
  },
  returns: {
    room: { process: (audio) => scale(highpass(vault(audio), 240, 12), hush(grid, HOLES, { from: HOLE.from, until: HOLE.to, floorDb: -12 })) },
    hall: {
      process: (audio) =>
        echoed(
          ducked(
            eq(width(reverb(audio, { decaySec: 2.9, size: 1.35, preDelayMs: 26, dampHz: 6200, lowCutHz: 260 }), 1.25), [
              { kind: "lowCut", hz: 260, slope: 24 },
              { kind: "bell", hz: 420, db: -2, q: 0.9 },
            ]),
            6,
            160,
          ),
          -15,
        ),
    },
    delay: {
      process: (audio) =>
        echoed(ducked(echo(audio, { sec: grid.stepSec * 3, feedback: 0.42, pingPong: true, lowHz: 420, highHz: 4600, drive: 1.4 }), 4, 120), -15),
    },
  },
  master: {
    lufs: -8,
    glueDb: 1.6,
    clipSoftness: 0.35,
    eq: [
      { kind: "lowShelf", hz: 105, db: -1.2 },
      { kind: "bell", hz: 86, db: -2.1, q: 1 },
      { kind: "highShelf", hz: 1300, db: 1.6 },
      { kind: "highShelf", hz: 4500, db: -2 },
      { kind: "highShelf", hz: 9500, db: -0.4 },
    ],
  },
});

if (import.meta.main) void produce(import.meta.filename);
