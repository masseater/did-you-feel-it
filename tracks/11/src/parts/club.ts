import {
  byTime,
  clip,
  cored,
  drive,
  gained,
  highpass,
  hits,
  humanize,
  knocks,
  layer,
  lowpass,
  midi,
  pan,
  pitched,
  playZones,
  scale,
  strike,
  sum,
  transient,
  type Hit,
  type Note,
  type Part,
  type Stereo,
} from "../../../../common/src/index.ts";
import { BRIDGE, CHANT, DROP1, DROP2, DROP3, FILL_RESTS, HEAVY, HUSHED, ROLL1, WEEK1, WEEK2 } from "../form.ts";
import { asset, byLevel, closed, everyBar, holed, inTurn, onsetMs, rested, tight } from "../tools.ts";
import { feet } from "./feet.ts";
import { loopBars } from "./street.ts";

const FILLS = HEAVY.map((bar) => bar - 1);
const HALVES = [DROP1 + 13, DROP2 + 13, DROP3 + 13];
const first = everyBar(DROP1, DROP1 + 13);
const roll = everyBar(ROLL1, ROLL1 + 14);
const second = everyBar(DROP2, DROP2 + 13);
const third = everyBar(DROP3, DROP3 + 13);
const weeks = [...everyBar(WEEK1, WEEK1 + 5), ...everyBar(WEEK2, WEEK2 + 5)];
const endings = [DROP1 + 15, DROP2 + 15, DROP3 + 15];
const chant = everyBar(CHANT, CHANT + 3);
const full = [...first, ...roll, ...second, ...third, ...weeks];
const driven = full.filter((bar) => !FILLS.includes(bar));
const late = [...third, ...weeks];

const write = (bars: readonly number[], pattern: (bar: number) => string, vel = 1): Hit[] =>
  holed(bars.flatMap((bar) => hits(pattern(bar), { bar, vel })), HUSHED);
const pick = (list: readonly string[], index: number): string => list[index % list.length]!;

const KICKS = {
  first: ["X.........X.....", "X.....x...X.....", "X.........X.....", "X.....x...X..o.."],
  roll: ["X.........X.....", "X.....X...X.....", "X.........X..x..", "X.....X...X....."],
  second: ["X.....x...X.....", "X.........X..x..", "X.....x...X.....", "X..x......X..x.."],
  third: ["X.........X.....", "X.........X.....", "X.....x...X.....", "X.........X..x.."],
  weeks: ["X.....x...X.....", "X.....x...X..x..", "X.....x...X.....", "X.....x...X..x..", "X.....x...X....."],
} as const;

const kicksOf = (bar: number): string => {
  if (FILLS.includes(bar)) return "X...............";
  if (bar < ROLL1) return pick(KICKS.first, bar - DROP1);
  if (bar < DROP2) return pick(KICKS.roll, bar - ROLL1);
  if (bar < DROP3) return pick(KICKS.second, bar - DROP2);
  if (bar < CHANT) return pick(KICKS.third, bar - DROP3);
  return pick(KICKS.weeks, bar % 7);
};

const kick = byTime(write(full, kicksOf), write([...HALVES, ...endings], () => "X..............."));
const snare = byTime(
  write(driven, () => "....X.......X..."),
  write(full.filter((bar) => FILLS.includes(bar)), () => "....X..........."),
  write(HALVES, () => "........X......."),
);
const GHOSTS = [".......g.g.....g", ".......g.o......", "..g....g.g.....g", ".......g.o.g...."];
const ROLLING = [".g.....g.o.....g", ".......g.g.g....", ".g.....g.o.....g", "..g....o.g.g..g."];
const ghost = humanize(
  write(driven, (bar) => pick(bar >= ROLL1 && bar < ROLL1 + 14 ? ROLLING : GHOSTS, bar)),
  "club ghost",
  0.15,
);
const hat = humanize(write(driven, () => "..X...X...X...X."), "club hat", 0.06);
const tick = humanize(
  write(driven, (bar) => ((bar >= ROLL1 + 8 && bar < ROLL1 + 14) || bar >= DROP2 ? "xoxoxoxoxoxoxoxo" : "ogogogogogogogog")),
  "club tick",
  0.12,
);
const open = write(
  driven.filter((bar) => (bar < ROLL1 ? bar % 2 === 0 : bar >= ROLL1 + 8)),
  (bar) => (bar < ROLL1 ? "..............x." : "..x...x...x...x."),
);
const ride = write(
  driven.filter((bar) => (bar >= ROLL1 + 8 && bar < DROP2) || bar >= DROP2 + 8),
  (bar) => (bar >= DROP3 ? "X.o.X.o.X.o.X.o." : "X...x...X...x..."),
);
const crash = write(
  [DROP1, DROP1 + 8, ROLL1, ROLL1 + 8, DROP2, DROP2 + 4, DROP2 + 8, BRIDGE, DROP3, DROP3 + 4, DROP3 + 8, DROP3 + 12, WEEK1, WEEK2],
  () => "X...............",
);

const BREAK_KICKS = ["X.X.......XX....", "X.X.......XX....", "X.X.......X.....", "X.XX......X....."];
const BREAK_SNARES = ["....X..o.o..X..o", "....X..o.o..X..o", "....X..o.o....X.", ".o..X..o.o..X.x."];
const lateBars = late.filter((bar) => !FILLS.includes(bar));
const breakKick = write(lateBars, (bar) => pick(BREAK_KICKS, bar < CHANT ? bar - DROP3 : bar % 7));
const breakSnare = humanize(write(lateBars, (bar) => pick(BREAK_SNARES, bar < CHANT ? bar - DROP3 : bar % 7)), "break snare", 0.06);

const clapBars = [...second.filter((bar) => bar >= DROP2 + 4), ...late].filter((bar) => !FILLS.includes(bar));
const clap = byTime(
  write(clapBars, () => "....X.......X..."),
  write(chant, (bar) => pick(["....x.......x...", "....x.......x...", "....X.......X.x."], bar - CHANT)),
);

const panRiff = (bar: number, vel: number): Note[] => {
  const friday = bar % 7 === 4;
  const tone = (step: number, name: string, by = 1): Note => ({ step: bar * 16 + step, len: 1.5, midi: midi(name), vel: vel * by });
  return [
    tone(0, "Bb5"),
    tone(2, "Bb5", 0.8),
    tone(4, "Bb5", 0.95),
    tone(6, "Bb5", 0.8),
    tone(8, "Bb5", 0.9),
    tone(10, "Eb6", 1.05),
    friday ? tone(12, "D6") : tone(13, "C6"),
  ];
};
const pans = rested(holed(byTime(chant.flatMap((bar) => panRiff(bar, 0.62 + (bar - CHANT) * 0.12)), weeks.flatMap((bar) => panRiff(bar, 0.82))), HUSHED), FILL_RESTS);

const footsteps = byTime(
  hits("X.x.X.x.X.x.X...", { bar: DROP1 + 14, tag: "steps" }),
  hits("X.x.X.x.X.x.X...", { bar: DROP2 + 14, tag: "steps" }),
  hits("X.x.X.x.X.x.X...", { bar: DROP3 + 14, tag: "steps" }),
);

const clubKick = (): Stereo =>
  clip(
    drive(
      transient(
        layer(
          { audio: pitched(asset("drop/kick-punch"), -1.07), gainDb: -2 },
          { audio: pitched(asset("drop/kick-sub"), -0.36), gainDb: -10 },
          { audio: tight(highpass(asset("drop/kick"), 190, 24)), gainDb: 10 },
          { audio: tight(highpass(asset("drop/kick-click"), 1200, 24)), gainDb: 14 },
          { audio: tight(highpass(asset("kit/kick-close-8"), 140, 12)), gainDb: 3 },
          { audio: highpass(asset("kit/kick-room-8"), 180, 12), gainDb: 0 },
        ),
        { attackDb: 2 },
      ),
      { shape: "soft", gainDb: 8, trimDb: -3 },
    ),
    { ceilingDb: -0.3, softness: 0.4 },
  );

const clubSnare = (): Stereo =>
  clip(
    drive(
      cored(
        layer(
          { audio: asset("drop/snare-body"), gainDb: 0 },
          { audio: highpass(asset("drop/snare-crack"), 260, 12), gainDb: -3 },
          { audio: highpass(asset("drop/snare-full"), 700, 12), gainDb: -6 },
          { audio: highpass(asset("drop/snare-drawer"), 320, 12), gainDb: -9 },
          { audio: highpass(asset("kit/snare-room-5"), 240, 12), gainDb: -6 },
        ),
        { mixDb: -8, take: knocks({ from: 0.5 }).length - 1 },
      ),
      { shape: "soft", gainDb: 4, trimDb: -2.5 },
    ),
    { ceilingDb: -0.3, softness: 0.4 },
  );

const PEOPLE = [1, 2, 3, 4, 5, 6] as const;
const handclaps = (): Stereo[] => {
  const people = new Map(PEOPLE.map((person) => [person, tight(highpass(asset("clap/" + String(person)), 500, 12))]));
  return ([2, 5, 3] as const).map((leader, turn) =>
    layer(
      { audio: people.get(leader)! },
      ...PEOPLE.filter((person) => person !== leader).map((person, place) => ({
        audio: pan(pitched(people.get(person)!, (((person + turn) * 5) % 4) - 1.5), [-0.9, 0.8, -0.45, 0.55, 0.95][place]!),
        gainDb: -9 - place,
        delayMs: 7 + ((place * 3 + turn) % 5) * 5,
      })),
    ),
  );
};

const kitOf = (kind: "kick" | "snare", mic: "close" | "room"): Stereo[] =>
  (kind === "kick" ? [3, 5, 6, 7, 8] : [1, 2, 3, 4, 5]).map((index) => asset("kit/" + kind + "-" + mic + "-" + String(index)));

export const club: Record<string, Part> = {
  kick: {
    stem: "club",
    kind: "drum",
    midiKey: 36,
    events: kick,
    render: ({ grid }) => strike(grid, kick, clubKick(), { velocityDb: 16 }),
  },
  snare: {
    stem: "club",
    kind: "drum",
    midiKey: 38,
    events: snare,
    render: ({ grid }) => strike(grid, snare, clubSnare(), { velocityDb: 16 }),
  },
  ghost: {
    stem: "club",
    kind: "drum",
    midiKey: 40,
    events: ghost,
    render: ({ grid }) =>
      inTurn(grid, ghost, [asset("drop/snare-snap"), ...kitOf("snare", "close").slice(1, 4)].map((audio) => tight(highpass(audio, 180, 12))), "ghost", { velocityDb: 20 }),
  },
  "break-kick": {
    stem: "break",
    kind: "drum",
    midiKey: 36,
    events: breakKick,
    render: ({ grid }) =>
      sum(byLevel(grid, breakKick, kitOf("kick", "close"), { velocityDb: 10 }), byLevel(grid, breakKick, kitOf("kick", "room"), { velocityDb: 10 })),
  },
  "break-snare": {
    stem: "break",
    kind: "drum",
    midiKey: 38,
    events: breakSnare,
    render: ({ grid }) =>
      sum(byLevel(grid, breakSnare, kitOf("snare", "close"), { velocityDb: 14 }), byLevel(grid, breakSnare, kitOf("snare", "room"), { velocityDb: 14 })),
  },
  hat: {
    stem: "tops",
    kind: "drum",
    midiKey: 42,
    events: hat,
    render: ({ grid }) => inTurn(grid, hat, [asset("drop/hat-1"), asset("drop/hat-2")], "hat", { pan: 0.18, velocityDb: 18 }),
  },
  "salt-shaker": {
    stem: "tops",
    kind: "drum",
    midiKey: 70,
    events: tick,
    render: ({ grid }) =>
      inTurn(
        grid,
        tick,
        [1, 2, 3].map((index) => tight(transient(highpass(asset("home/shaker-" + String(index)), 3000, 24), { attackDb: 4, sustainDb: -8 }))),
        "salt",
        { pan: (hit) => (Math.round(hit.step) % 4 < 2 ? -0.45 : -0.75), maxSec: 0.09, fadeSec: 0.04, velocityDb: 16 },
      ),
  },
  "open-hat": {
    stem: "tops",
    kind: "drum",
    midiKey: 46,
    events: open,
    render: ({ grid }) => strike(grid, open, asset("drop/hat-open"), { pan: 0.45, maxSec: 0.16, fadeSec: 0.08 }),
  },
  ride: {
    stem: "tops",
    kind: "drum",
    midiKey: 51,
    events: ride,
    render: ({ grid }) => inTurn(grid, ride, [asset("drop/ride-1"), asset("drop/ride-2")], "ride", { pan: -0.45, maxSec: 0.7, fadeSec: 0.3, velocityDb: 18 }),
  },
  crash: {
    stem: "tops",
    kind: "drum",
    midiKey: 49,
    events: crash,
    render: ({ grid }) => {
      const swell = asset("drop/crash-1");
      return sum(
        strike(grid, crash, asset("drop/crash-2"), { pan: 0.35 }),
        gained(strike(grid, crash, swell, { pan: -0.4, offsetMs: onsetMs(swell) }), -6),
      );
    },
  },
  "club-loop": {
    stem: "tops",
    kind: "fx",
    render: ({ grid }) =>
      scale(
        sum(
          loopBars(grid, first, ["a1", "a2"], 700),
          loopBars(grid, roll, ["c1", "c4"], 900),
          loopBars(grid, second, ["f2", "a2"], 620),
          gained(loopBars(grid, late, ["c4", "f2"], 1100), -2),
        ),
        closed(grid, FILL_RESTS),
      ),
  },
  claps: {
    stem: "window",
    kind: "drum",
    midiKey: 39,
    events: clap,
    render: ({ grid }) => inTurn(grid, clap, handclaps(), "claps", { velocityDb: 14 }),
  },
  pans: {
    stem: "window",
    kind: "note",
    events: pans,
    render: ({ grid }) => {
      const zones = [
        { midi: 82, audio: pitched(asset("home/pan-3"), 1.25) },
        { midi: 84, audio: pitched(asset("home/pan-1"), -0.26) },
        { midi: 87, audio: pitched(asset("home/pan-1"), 2.74) },
        { midi: 86, audio: pitched(asset("home/pan-1"), 1.74) },
      ];
      const lid = highpass(asset("home/frying-2"), 2400, 24);
      const clank = strike(grid, pans.map(({ step, vel }) => ({ step, vel })), lid, { pan: 0.7, velocityDb: 18 });
      return sum(playZones(grid, pans, zones, { releaseSec: 0.09, velocityDb: 18, pan: (_, index) => (index % 2 === 0 ? 0.5 : 0.8) }), gained(clank, -7));
    },
  },
  footsteps: {
    stem: "foley",
    kind: "drum",
    midiKey: 77,
    events: footsteps,
    render: ({ grid }) => {
      const dry = inTurn(grid, footsteps, feet("stairs"), "footsteps", {
        pan: (hit) => (Math.round(hit.step / 2) % 2 === 0 ? -0.2 : 0.2),
        velocityDb: 10,
      });
      return sum(dry, gained(lowpass(dry, 5000, 12), -6));
    },
  },
};

export const kickHits = kick;
export const snareHits = snare;
