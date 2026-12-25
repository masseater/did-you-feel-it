import { at, byTime, clip, compress, db, defineSong, drive, duck, eq, produce, reverb, scale, sum, vault, type Grid, type Stereo } from "../../../common/src/index.ts";
import {
  doorHits,
  eruptionHits,
  passHits,
  renderBoom,
  renderDoors,
  renderNight,
  renderRecord,
  renderThump,
  renderTree,
  renderWind,
  treeHits,
} from "./air.ts";
import { renderReese, renderSub } from "./bass.ts";
import { chopHits, ground, renderChops } from "./chops.ts";
import { crossed } from "./crossing.ts";
import { hung, renderChimes } from "./chimes.ts";
import {
  amenHits,
  crashes,
  farHits,
  ghosts,
  hats,
  kicks,
  renderAmen,
  renderCrashes,
  renderFar,
  renderGhosts,
  renderHats,
  renderKick,
  renderRides,
  renderShakers,
  renderSlit,
  renderSnare,
  renderSucks,
  rides,
  shakers,
  slitHigh,
  slitLow,
  snares,
  sucks,
} from "./drums.ts";
import { grounded, renderBow, renderLead } from "./ground.ts";
import { distance, renderHorn, renderSwell } from "./horn.ts";
import { knockHits, loosenHits, needleHits, renderAsk, renderCount, renderKnock, renderLoosen, renderNeedle } from "./maker.ts";
import { askNotes, bassNotes, bowNotes, chimeNotes, countNotes, glassNotes, growlNotes, hornNotes, leadNotes, padNotes, stabNotes, swellNotes } from "./music.ts";
import { padBus, renderGlass, renderHaze, renderStrings } from "./pad.ts";
import { rideDb } from "./motion.ts";
import { BPM, passNamed, PLAN, TAIL_SEC, TRACK } from "./plan.ts";
import { renderStab, thrown } from "./stab.ts";
import { alone, breathless, holding, silences, withdrawn } from "./stops.ts";
import { renderVoice, voiceHits, yielding } from "./voice.ts";

const drumBus = (audio: Stereo): Stereo => {
  const glued = compress(audio, { thresholdDb: -14, ratio: 2.5, attackMs: 18, releaseMs: 90, makeupDb: 2 });
  const hot = drive(glued, { shape: "soft", gainDb: 3, trimDb: -2.4 });
  return clip(sum(scale(glued, db(-6)), scale(hot, db(-6))), { ceilingDb: -2, softness: 0.4 });
};

const still = (audio: Stereo, grid: Grid): Stereo => scale(audio, silences(grid));
const backed = (audio: Stereo, grid: Grid): Stereo => scale(audio, alone(grid));

const B3 = passNamed("B3");
const sixth = (audio: Stereo, grid: Grid, levelDb: number): Stereo =>
  scale(audio, rideDb(grid, [[at(B3.bar) - 0.2, 0], [at(B3.bar) - 0.1, levelDb], [at(B3.bar + B3.bars) - 0.4, levelDb], [at(B3.bar + B3.bars) - 0.15, 0]]));

const opened = (audio: Stereo): Stereo =>
  eq(audio, [
    { kind: "bell", hz: 540, db: -2, q: 0.7 },
    { kind: "highShelf", hz: 8500, db: 1.8 },
  ]);

export default defineSong({
  track: TRACK,
  title: "Seven Passes",
  bpm: BPM,
  sections: PLAN,
  tailSec: TAIL_SEC,
  parts: {
    amen: { stem: "break", kind: "drum", events: amenHits, render: ({ grid }) => renderAmen(grid) },
    far: { stem: "far", kind: "fx", events: farHits, render: ({ grid }) => renderFar(grid) },
    kick: { stem: "drums", kind: "drum", events: kicks, render: ({ grid }) => renderKick(grid) },
    snare: { stem: "drums", kind: "drum", events: snares, render: ({ grid }) => renderSnare(grid) },
    ghost: { stem: "drums", kind: "drum", events: ghosts, render: ({ grid }) => renderGhosts(grid) },
    loosen: { stem: "drums", kind: "drum", events: loosenHits, midiKey: 38, render: ({ grid }) => renderLoosen(grid) },
    shaker: { stem: "tops", kind: "drum", events: withdrawn(shakers), render: ({ grid }) => renderShakers(grid) },
    hat: { stem: "tops", kind: "drum", events: withdrawn(hats), render: ({ grid }) => renderHats(grid) },
    ride: { stem: "tops", kind: "drum", events: withdrawn(rides), render: ({ grid }) => renderRides(grid) },
    crash: { stem: "tops", kind: "drum", events: crashes, render: ({ grid }) => renderCrashes(grid) },
    suck: { stem: "tops", kind: "fx", events: sucks, render: ({ grid }) => renderSucks(grid) },
    slitLow: { stem: "perc", kind: "drum", midiKey: 76, events: withdrawn(slitLow), render: ({ grid }) => renderSlit(grid, "low") },
    slitHigh: { stem: "perc", kind: "drum", midiKey: 77, events: withdrawn(slitHigh), render: ({ grid }) => renderSlit(grid, "high") },
    sub: { stem: "sub", kind: "note", events: withdrawn(bassNotes), render: ({ grid }) => renderSub(grid) },
    reese: { stem: "reese", kind: "note", events: withdrawn(growlNotes), render: ({ grid }) => renderReese(grid) },
    horn: { stem: "horn", kind: "note", events: withdrawn(hornNotes), render: ({ grid }) => renderHorn(grid) },
    swell: { stem: "swell", kind: "note", events: swellNotes, render: ({ grid }) => renderSwell(grid) },
    lead: { stem: "ground", kind: "note", events: withdrawn(leadNotes), render: ({ grid }) => renderLead(grid) },
    bow: { stem: "ground", kind: "note", events: withdrawn(bowNotes), render: ({ grid }) => renderBow(grid) },
    strings: { stem: "pad", kind: "note", events: withdrawn(padNotes), render: ({ grid }) => renderStrings(grid) },
    haze: { stem: "pad", kind: "note", events: withdrawn(padNotes), render: ({ grid }) => renderHaze(grid) },
    glass: { stem: "pad", kind: "note", events: withdrawn(glassNotes), render: ({ grid }) => renderGlass(grid) },
    chime: { stem: "chime", kind: "note", events: withdrawn(chimeNotes), render: ({ grid }) => renderChimes(grid) },
    stab: { stem: "stab", kind: "note", events: withdrawn(stabNotes), render: ({ grid }) => renderStab(grid) },
    record: { stem: "record", kind: "fx", events: passHits, render: ({ grid }) => renderRecord(grid) },
    thump: { stem: "thump", kind: "fx", events: passHits, render: ({ grid }) => renderThump(grid) },
    eruption: { stem: "thump", kind: "fx", events: eruptionHits, render: ({ grid }) => renderBoom(grid) },
    wind: { stem: "air", kind: "fx", render: ({ grid }) => renderWind(grid) },
    tree: { stem: "air", kind: "fx", events: treeHits, render: ({ grid }) => renderTree(grid) },
    night: { stem: "air", kind: "fx", render: ({ grid }) => renderNight(grid) },
    door: { stem: "air", kind: "fx", events: doorHits, render: ({ grid }) => renderDoors(grid) },
    chop: { stem: "chop", kind: "fx", events: chopHits, render: ({ grid }) => renderChops(grid) },
    voice: { stem: "voice", kind: "voice", events: voiceHits, render: ({ grid }) => renderVoice(grid) },
    knock: { stem: "maker", kind: "drum", midiKey: 81, events: knockHits, render: ({ grid }) => renderKnock(grid) },
    count: { stem: "maker", kind: "note", events: countNotes, render: ({ grid }) => renderCount(grid) },
    ask: { stem: "maker", kind: "note", events: askNotes, render: ({ grid }) => renderAsk(grid) },
    needle: { stem: "maker", kind: "fx", events: needleHits, render: ({ grid }) => renderNeedle(grid) },
  },
  stems: {
    break: { gain: -6, insert: (audio, { grid }) => sixth(still(crossed(opened(drumBus(audio)), grid, { aboveHz: 330 }), grid), grid, -3), sends: { room: -22 } },
    far: { gain: -2, insert: (audio, { grid }) => still(drumBus(audio), grid), sends: { room: -14 } },
    drums: { gain: -2, insert: (audio, { grid }) => sixth(still(drumBus(audio), grid), grid, 2), sends: { room: -20 } },
    tops: { gain: -2.8, insert: (audio, { grid }) => sixth(still(crossed(backed(audio, grid), grid), grid), grid, -1), sends: { room: -18 } },
    perc: { gain: -9, insert: (audio, { grid }) => still(eq(backed(audio, grid), [{ kind: "lowCut", hz: 95 }]), grid), sends: { room: -10 } },
    sub: { gain: -1, insert: (audio, { grid }) => sixth(still(backed(audio, grid), grid), grid, -1) },
    reese: { gain: -4, insert: (audio, { grid }) => sixth(still(clip(crossed(backed(audio, grid), grid, { aboveHz: 330, share: 0.8 }), { ceilingDb: 3.2, softness: 0.1 }), grid), grid, -3.5), sends: { room: -26 } },
    horn: { gain: -5.5, insert: (audio, { grid }) => scale(distance(crossed(scale(backed(audio, grid), holding(grid)), grid), grid), breathless(grid)) },
    swell: { gain: -8, insert: (audio, { grid }) => still(yielding(audio, grid, 6), grid), sends: { hall: -8 } },
    ground: { gain: -4, insert: (audio, { grid }) => still(crossed(grounded(backed(audio, grid), grid), grid), grid), sends: { room: -14, hall: -15 } },
    pad: { gain: -10.5, insert: (audio, { grid }) => still(crossed(yielding(padBus(backed(audio, grid), grid), grid, 3.5), grid), grid), sends: { hall: -10 } },
    chime: { gain: -10.5, insert: (audio, { grid }) => scale(hung(crossed(scale(backed(audio, grid), holding(grid)), grid), grid), breathless(grid)) },
    stab: { gain: -0.5, insert: (audio, { grid }) => still(thrown(backed(audio, grid), grid), grid) },
    chop: { gain: -2, insert: (audio, { grid }) => still(ground(audio, grid), grid) },
    record: { gain: -7, insert: (audio, { grid }) => scale(scale(audio, duck(grid, byTime(kicks, snares), { depthDb: 3, releaseMs: 90 })), breathless(grid)) },
    thump: { gain: -7, insert: (audio, { grid }) => still(audio, grid) },
    air: { gain: -12, insert: (audio, { grid }) => still(audio, grid), sends: { hall: -12 } },
    voice: { gain: -2 },
    maker: { gain: -7 },
  },
  returns: {
    room: {
      process: (audio, { grid }) => scale(sum(reverb(audio, { decaySec: 0.7, size: 0.6, preDelayMs: 6, dampHz: 7500, lowCutHz: 260 }), scale(vault(audio), db(-6))), breathless(grid)),
    },
    hall: {
      process: (audio, { grid }) => scale(reverb(audio, { decaySec: 4.4, size: 1.4, preDelayMs: 30, dampHz: 5200, lowCutHz: 240 }), breathless(grid)),
    },
  },
  master: { lufs: -9.34 },
});

if (import.meta.main) void produce(import.meta.filename);
