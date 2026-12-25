import {
  chop,
  gained,
  highpass,
  hits,
  humanize,
  byTime,
  mixInto,
  stereo,
  strike,
  sum,
  type Grid,
  type Hit,
  type Part,
  type Stereo,
} from "../../../../common/src/index.ts";
import { DROP1, isWeekend, LAST, STOP, STROLL_RESTS } from "../form.ts";
import { asset, byLevel, everyBar, inTurn, rested } from "../tools.ts";
import { crowdOf, feet } from "./feet.ts";

const write = (bars: readonly number[], pattern: (bar: number) => string, vel = 1, tag?: string): Hit[] =>
  bars.flatMap((bar) => hits(pattern(bar), { bar, vel, ...(tag === undefined ? {} : { tag }) }));

const city = everyBar(7, STOP, (bar) => !isWeekend(bar));
const again = [LAST, LAST + 1, LAST + 2] as const;
const played = [...city, ...again];

const KICK = ["X.........X.....", "X.....o...X.....", "X.........X..o..", "X.....o...X.....", "X..............."];
const SNARE = ["....X.......X...", "....X.......X...", "....X.......X...", "....X.......X...", "....X..........."];
const GHOST = [".......g.g.....g", ".......g.o......", "..g....g.g....g.", ".......g.o.....g", "................"];
const HAT = ["x.o.x.o.x.o.x.o.", "x.o.x.o.x.o.xgo.", "x.o.xgo.x.o.x.o.", "x.o.x.o.x.ogx.o.", "x.o.x.o.x......."];
const THINNING = ["X.........X.....", "X.........X.....", "X..............."];

const kick = write(played, (bar) => (bar >= LAST ? THINNING[bar - LAST]! : KICK[bar % 7]!));
const snare = write(played, (bar) => (bar === LAST + 2 ? "....X..........." : SNARE[bar % 7]!));
const ghost = humanize(write(city, (bar) => GHOST[bar % 7]!), "ghost", 0.15);
const hat = humanize(rested(write([...city, LAST, LAST + 1], (bar) => HAT[bar % 7]!), STROLL_RESTS), "hat", 0.1);
const open = write(city.filter((bar) => bar % 7 === 3), () => "..............o.");
const side = write(everyBar(12, STOP, (bar) => bar % 7 === 5), () => "....g.......g...");

const walk = humanize(
  byTime(
    write(everyBar(0, 4), () => "X.o.x.o.X.o.x.o."),
    write(everyBar(7, STOP, (bar) => bar % 7 < 4), (bar) => (bar % 2 === 0 ? "..o...o...o...o." : "..o...o.g.o...og"), 0.8),
  ),
  "walk",
  0.18,
);
const climb = write([30], () => "X.x.x.x.X.x.X...", 1, "stairs");
const running = byTime(
  write([LAST + 1], () => "g...g...g...g..."),
  write([LAST + 2], () => "o...o...o...o..."),
  write([LAST + 3], () => "x...x...x...x..."),
).map((hit): Hit => ({ ...hit, tag: "run" }));

const close = (kind: "kick" | "snare", from = 0, to = 5): Stereo[] =>
  (kind === "kick" ? [3, 5, 6, 7, 8] : [1, 2, 3, 4, 5]).slice(from, to).map((index) => asset("kit/" + kind + "-close-" + String(index)));
const room = (kind: "kick" | "snare", from = 0, to = 5): Stereo[] =>
  (kind === "kick" ? [3, 5, 6, 7, 8] : [1, 2, 3, 4, 5]).slice(from, to).map((index) => asset("kit/" + kind + "-room-" + String(index)));

export const loopBars = (grid: Grid, bars: readonly number[], names: readonly string[], cut: number): Stereo => {
  const out = stereo(grid.length);
  const parts = names.flatMap((name) => chop(highpass(asset("loop/" + name), cut, 24), 2, { fadeMs: 4 }));
  for (const [index, bar] of bars.entries()) mixInto(out, parts[index % parts.length]!, grid.sample(bar * 16));
  return out;
};

export const streetHits = byTime(kick, snare);

export const street: Record<string, Part> = {
  "street-kick": {
    stem: "street",
    kind: "drum",
    midiKey: 36,
    events: kick,
    render: ({ grid }) =>
      sum(
        byLevel(grid, kick, close("kick"), { velocityDb: 10 }),
        gained(byLevel(grid, kick, room("kick"), { velocityDb: 10 }), -7),
        gained(strike(grid, kick, highpass(asset("drop/kick-click"), 1200, 24), { velocityDb: 24 }), -15),
      ),
  },
  "street-snare": {
    stem: "street",
    kind: "drum",
    midiKey: 38,
    events: snare,
    render: ({ grid }) =>
      sum(byLevel(grid, snare, close("snare"), { velocityDb: 12 }), gained(byLevel(grid, snare, room("snare"), { velocityDb: 12 }), -4)),
  },
  "street-ghost": {
    stem: "street",
    kind: "drum",
    midiKey: 40,
    events: ghost,
    render: ({ grid }) =>
      sum(
        byLevel(grid, ghost, close("snare", 0, 3), { velocityDb: 16, offsetMs: 4 }),
        gained(byLevel(grid, ghost, room("snare", 0, 3), { velocityDb: 16, offsetMs: 4 }), -4),
      ),
  },
  "street-hat": {
    stem: "street",
    kind: "drum",
    midiKey: 42,
    events: hat,
    render: ({ grid }) =>
      inTurn(grid, hat, [1, 2, 3, 4, 5, 6].map((index) => asset("kit/hat-" + String(index))), "street hat", { pan: 0.3, velocityDb: 18 }),
  },
  "street-open": {
    stem: "street",
    kind: "drum",
    midiKey: 46,
    events: open,
    render: ({ grid }) =>
      inTurn(grid, open, [2, 4, 6].map((index) => asset("kit/hat-open-" + String(index))), "street open", { pan: 0.3, maxSec: 0.32, fadeSec: 0.12 }),
  },
  "weekend-side": {
    stem: "street",
    kind: "drum",
    midiKey: 37,
    events: side,
    render: ({ grid }) =>
      sum(strike(grid, side, asset("kit/side-close-3"), { pan: -0.15 }), gained(strike(grid, side, asset("kit/side-room-3"), { pan: -0.15 }), -2)),
  },
  "street-loop": {
    stem: "street",
    kind: "fx",
    render: ({ grid }) => loopBars(grid, city.filter((bar) => bar % 7 < 4), ["f1", "a1"], 380),
  },
  walkers: {
    stem: "foley",
    kind: "drum",
    midiKey: 75,
    events: walk,
    render: ({ grid }) =>
      inTurn(grid, walk, crowdOf("concrete", 3, [9, 17, 26]), "walkers", { pan: (_, index) => [-0.6, 0.45, -0.2, 0.7][index % 4]!, velocityDb: 16 }),
  },
  climb: {
    stem: "foley",
    kind: "drum",
    midiKey: 76,
    events: climb,
    render: ({ grid }) => inTurn(grid, climb, feet("stairs"), "climb", { pan: (hit) => -0.6 + (hit.step - 480) * 0.05, velocityDb: 12 }),
  },
  running: {
    stem: "foley",
    kind: "drum",
    midiKey: 76,
    events: running,
    render: ({ grid }) => inTurn(grid, running, feet("stairs"), "running", { pan: (_, index) => (index % 2 === 0 ? -0.62 : -0.42), velocityDb: 20 }),
  },
};

export const quietDays = everyBar(5, DROP1, isWeekend);
