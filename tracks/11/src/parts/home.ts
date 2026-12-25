import {
  at,
  byTime,
  curve,
  drive,
  eq,
  fade,
  gained,
  highpass,
  hits,
  humanize,
  layer,
  loopTo,
  loosen,
  lowpass,
  mixInto,
  pan,
  scale,
  seconds,
  slice,
  stereo,
  strike,
  sum,
  svf,
  toStereo,
  hz,
  type Hit,
  type Part,
  type Stereo,
} from "../../../../common/src/index.ts";
import { CHANT, DROP1, DROP3, FILL_RESTS, HUSHED, isWeekend, PRE2, ROLL1, STEPS, STOP, STROLL_RESTS, UPSTAIRS, VERSE2, WEEK1, WEEK2 } from "../form.ts";
import { chordAt } from "../harmony.ts";
import { aligned, asset, evened, everyBar, field, holed, inTurn, levelled, onsetMs, pieces, rested, tight } from "../tools.ts";
import { crowdOf, feet } from "./feet.ts";

const write = (bars: readonly number[], pattern: (bar: number) => string, vel = 1, tag?: string): Hit[] =>
  rested(holed(bars.flatMap((bar) => hits(pattern(bar), { bar, vel, ...(tag === undefined ? {} : { tag }) })), HUSHED), [...FILL_RESTS, ...STROLL_RESTS]);

const LIGHT = VERSE2 + 8;
const evening = everyBar(VERSE2, LIGHT);
const night = everyBar(LIGHT, PRE2);

const ceiling = byTime(
  write(evening.slice(0, 7), (bar) => (bar % 2 === 1 ? "X.....x...o....." : "X.....x........."), 0.9),
  write(night.slice(0, 7), (bar) => (bar % 2 === 1 ? "X.........X....." : "X.....o...X.....")),
);
const children = UPSTAIRS.flatMap((bar) => loosen(bar, { softer: 0.92 }));
const cupboard = write(evening.slice(0, 7), () => "........X.......");
const drawer = write(night.slice(0, 7), () => "....X.......X...");
const drawerGhost = humanize(write(night.slice(0, 7), (bar) => (bar % 2 === 1 ? ".......g.o......" : ".......o.g.....g")), "drawer ghost", 0.12);

const ticking = [
  ...everyBar(5, STOP, isWeekend),
  ...everyBar(STOP + 3, STOP + 7),
  ...everyBar(DROP1, DROP1 + 14),
  ...everyBar(ROLL1, ROLL1 + 14),
  ...everyBar(VERSE2, PRE2 + 7),
  CHANT + 3,
  WEEK1 + 5,
  WEEK2 + 5,
];
const ticks = humanize(
  write(ticking, (bar) => (bar === STOP + 6 ? "x...o...x......." : "x...o...x...o...")),
  "tick",
  0.05,
);
const spoons = humanize(
  byTime(
    write(everyBar(DROP1, DROP1 + 13), (bar) => (bar % 2 === 1 ? "..x...x...x..x.." : "..x...x...x...xo")),
    write(everyBar(ROLL1, ROLL1 + 14), () => "...x..x....x..x.", 0.85),
    write(evening.slice(2), (bar) => (bar % 2 === 1 ? "..o...o.....o..." : "..o...o...o..o.."), 0.7),
    write(night.slice(0, 7), (bar) => (bar % 2 === 1 ? "..x...x...x..x.." : "..x..ox...x..xo."), 0.8),
  ),
  "spoon",
  0.12,
);

const DOUBLING = ["X...............", "X...............", "X.......X.......", "X.......X.......", "X...X...X...X...", "X...X...X...X...", "X.x.X.x.X.x.X.x.", "XxxxXxxxXxxxXxxx"];
const march = byTime(
  DOUBLING.flatMap((pattern, index) => hits(pattern, { bar: STEPS + index, vel: 0.8 + index * 0.028, tag: "march" })),
  write([...everyBar(DROP3, DROP3 + 13), ...everyBar(CHANT, CHANT + 3), ...everyBar(WEEK1, WEEK1 + 5), ...everyBar(WEEK2, WEEK2 + 5)], () => "X...x...X...x...", 1, "march"),
);

const tickPool = (): Stereo[] =>
  aligned(evened(pieces(field("clock"), [0.235, 1.23, 2.23, 3.225, 4.225, 5.22, 6.22, 7.215, 8.215], 0.12, { preMs: 12 })), 0.8, -10).map((audio) =>
    tight(highpass(audio, 700, 24)),
  );

const drawerSnare = (): Stereo => {
  const slide = asset("home/drawer");
  return drive(
    layer(
      { audio: tight(slide), gainDb: 0 },
      { audio: highpass(tight(asset("home/cupboard")), 120, 12), gainDb: -5 },
      { audio: highpass(asset("kit/side-room-3"), 400, 12), gainDb: -6 },
    ),
    { shape: "tube", gainDb: 5, trimDb: -3 },
  );
};
const cupboardSnare = (): Stereo =>
  drive(
    layer(
      { audio: tight(asset("home/cupboard")), gainDb: 0 },
      { audio: highpass(tight(asset("home/fridge-door")), 180, 12), gainDb: 0 },
      { audio: highpass(tight(asset("home/drawer")), 700, 12), gainDb: -7 },
    ),
    { shape: "tube", gainDb: 6, trimDb: -4 },
  );

const across = (hit: Hit): number => Math.sin(((hit.step - at(VERSE2)) / 128) * Math.PI) * 0.55;

export const home: Record<string, Part> = {
  ceiling: {
    stem: "upstairs",
    kind: "drum",
    midiKey: 35,
    events: ceiling,
    render: ({ grid }) => inTurn(grid, ceiling, feet("overhead").map((audio) => tight(audio)), "ceiling", { pan: across, velocityDb: 14 }),
  },
  children: {
    stem: "upstairs",
    kind: "drum",
    midiKey: 41,
    events: children,
    render: ({ grid }) =>
      gained(inTurn(grid, children, feet("running").map((audio) => tight(audio)), "children", { pan: (_, index) => -0.6 + (index % 6) * 0.24, velocityDb: 10 }), 3),
  },
  cupboard: {
    stem: "room-kit",
    kind: "drum",
    midiKey: 38,
    events: cupboard,
    render: ({ grid }) => strike(grid, cupboard, cupboardSnare()),
  },
  drawer: {
    stem: "room-kit",
    kind: "drum",
    midiKey: 40,
    events: drawer,
    render: ({ grid }) => strike(grid, drawer, drawerSnare()),
  },
  "drawer-ghost": {
    stem: "room-kit",
    kind: "drum",
    midiKey: 40,
    events: drawerGhost,
    render: ({ grid }) =>
      inTurn(grid, drawerGhost, [asset("home/mug-3"), asset("kit/side-close-1"), asset("kit/side-close-5")].map((audio) => tight(highpass(audio, 250, 12))), "drawer ghost", { velocityDb: 16, maxSec: 0.12 }),
  },
  clock: {
    stem: "kitchen",
    kind: "drum",
    midiKey: 76,
    events: ticks,
    render: ({ grid }) => inTurn(grid, ticks, tickPool(), "clock", { pan: -0.6, velocityDb: 18 }),
  },
  spoons: {
    stem: "kitchen",
    kind: "drum",
    midiKey: 81,
    events: spoons,
    render: ({ grid }) =>
      inTurn(
        grid,
        spoons,
        [asset("home/tea-spoons"), asset("home/spoons"), asset("home/mug-2"), asset("home/mug-3")].map((audio) => tight(highpass(audio, 1800, 24))),
        "spoons",
        { pan: 0.7, maxSec: 0.1, fadeSec: 0.05, velocityDb: 18, pitch: (_, index) => [0, 2, -1, 1][index % 4]! },
      ),
  },
  march: {
    stem: "foley",
    kind: "drum",
    midiKey: 77,
    events: march,
    render: ({ grid }) => {
      const lone = march.filter((hit) => hit.step < at(STEPS + 2));
      const two = march.filter((hit) => hit.step >= at(STEPS + 2) && hit.step < at(STEPS + 4));
      const many = march.filter((hit) => hit.step >= at(STEPS + 4));
      const sides = { pan: (_: Hit, index: number) => [-0.5, 0.5, -0.15, 0.25][index % 4]!, velocityDb: 16 };
      return sum(
        gained(inTurn(grid, lone, feet("stairs"), "lone", sides), 2),
        inTurn(grid, two, crowdOf("stairs", 2, [12, 19]), "two", sides),
        inTurn(grid, many, crowdOf("concrete", 6, [7, 13, 19, 27, 35, 11]), "many", { ...sides, pan: (_, index) => [-0.6, 0.6, -0.3, 0.4][index % 4]! }),
      );
    },
  },
  fridge: {
    stem: "home",
    kind: "fx",
    render: ({ grid }) => {
      const out = stereo(grid.length);
      const motor = highpass(levelled(field("fridge"), -20), 60, 12);
      const span = 2 * grid.barSec;
      const length = seconds(span + 0.5);
      const hum = loopTo(motor, length + seconds(8), 0.4);
      for (let bar = VERSE2; bar < PRE2; bar += 2) {
        const { low, mid } = chordAt(bar);
        const from = seconds((bar - VERSE2) * 0.31);
        const source = slice(hum, from, from + length);
        const voices = [...low, ...mid, ...mid.map((pitch) => pitch + 12)].map((pitch, index) =>
          pan(gained(svf(svf(source, "band", hz(pitch), 45), "band", hz(pitch), 20), index < low.length ? 14 : 18), [-0.2, 0.2, -0.6, 0.6, 0, 0.5, -0.5, 0.8][index % 8]!),
        );
        mixInto(out, scale(fade(sum(...voices), 0.25, 0.45), curve([[0, 0.8], [span * 0.5, 1], [span + 0.5, 0.8]], length)), grid.sample(at(bar)));
      }
      const bare = slice(loopTo(motor, seconds(18 * grid.barSec), 0.5), 0, seconds(17 * grid.barSec));
      mixInto(out, gained(eq(fade(bare, 0.4, 0.8), [{ kind: "bell", hz: 240, db: -4, q: 1 }]), -17), grid.sample(at(VERSE2)));
      return out;
    },
  },
  handle: {
    stem: "home",
    kind: "fx",
    render: ({ grid }) => {
      const out = stereo(grid.length);
      const shut = asset("home/fridge-door");
      mixInto(out, gained(lowpass(shut, 5000, 12), -6), grid.sample(at(VERSE2)) - Math.round(onsetMs(shut) * 48), { pan: -0.3 });
      return toStereo(out);
    },
  },
};
