import { at, byTime, hits, humanize, knockAt, loosen, swing, type Hit } from "../../../common/src/index.ts";
import { RAVELS } from "./music.ts";
import { BAR, DROPS, everyBar, holed, HOLES, isUnravelled, LOOSENED, TRACK } from "./plan.ts";

type Written = ReadonlyArray<readonly [bar: number, pattern: string]>;

const drums = (written: Written, options: { vel?: number; tag?: string } = {}): Hit[] =>
  written.flatMap(([bar, pattern]) => hits(pattern, { bar, ...options }));

const each = (from: number, to: number, patterns: readonly string[]): Written =>
  everyBar(from, to).map((bar, index) => [bar, patterns[index % patterns.length]!] as const);

const loose = <T extends { step: number }>(events: readonly T[]): Array<T & { free: true }> =>
  swing(events, 54).map((event) => ({ ...event, free: true }));

const DROP_BARS = [
  ...everyBar(BAR.drop1a, BAR.break),
  ...everyBar(BAR.drop2a, BAR.half),
  ...everyBar(BAR.last, BAR.outro),
];
const LEAN = [36, 37, 38, 39, 108, 109, 110, 111];
const FULL = DROP_BARS.filter((bar) => !isUnravelled(bar) && !LEAN.includes(bar));

const GAPS: ReadonlyArray<readonly [bar: number, from: number]> = [
  [39, 8],
  [47, 8],
  [51, 8],
  [55, 8],
  [63, 8],
  [66, 8],
  [111, 8],
  [119, 8],
  [123, 8],
  [127, 8],
  [135, 8],
  [139, 8],
  [151, 8],
];

const inGap = (step: number): boolean => GAPS.some(([bar, from]) => step >= at(bar, from) && step < at(bar + 1));
const gapped = <T extends Hit>(events: readonly T[]): T[] => holed(events.filter(({ step }) => !inGap(step)));

const TWO = "X.........X.....";
const PUSHED = "X.....g...X.....";
const SYNCED = "X.....x...X.....";
const STEPPED = "X..x......X.....";
const FOUR = "X...X...X...X...";
const EIGHTHS = "X.X.X.X.X.X.X.X.";
const RUSH = "X.X.X.X.XXXXXXXX";
const ONE = "X...............";
const HELD = "X.....x.........";

const kickRows: Written = [
  ...each(BAR.intro, 19, [TWO, TWO, TWO, PUSHED]),
  [19, ONE],
  ...each(BAR.build1, 28, [ONE, ONE, ONE, "X.........x....."]),
  ...each(28, 32, [FOUR]),
  ...each(32, 34, [EIGHTHS]),
  [34, RUSH],
  ...each(BAR.drop1a, 40, [TWO, TWO, PUSHED, HELD]),
  ...each(40, 44, [TWO, TWO, SYNCED, ONE]),
  ...each(44, 48, [TWO, TWO, PUSHED, HELD]),
  ...each(48, BAR.drop1b, [TWO, TWO, SYNCED, "X.......X......."]),
  ...each(BAR.drop1b, 56, [TWO, PUSHED, TWO, HELD]),
  ...each(56, 60, [TWO, PUSHED, "X.....x...X..g..", ONE]),
  ...each(60, 64, [TWO, PUSHED, TWO, HELD]),
  ...each(64, BAR.break, [TWO, SYNCED, HELD, ONE]),
  ...each(100, 105, [FOUR]),
  [105, EIGHTHS],
  [106, RUSH],
  ...each(BAR.drop2a, 112, [FOUR, FOUR, FOUR, "X...X..........."]),
  ...each(112, 116, [FOUR, FOUR, FOUR, ONE]),
  ...each(116, 120, [FOUR, FOUR, FOUR, "X...X..........."]),
  ...each(120, BAR.drop2b, [FOUR, FOUR, FOUR, "X...X...X......."]),
  ...each(BAR.drop2b, 128, [STEPPED, PUSHED, STEPPED, HELD]),
  ...each(128, 132, [STEPPED, PUSHED, "X.....x...X..x..", ONE]),
  ...each(132, 136, [STEPPED, PUSHED, STEPPED, HELD]),
  ...each(136, BAR.half, [STEPPED, PUSHED, "X.....x...X..x..", HELD]),
  ...each(BAR.half, 146, [ONE]),
  [146, FOUR],
  [147, "X.X.X.X........."],
  ...each(BAR.last, 152, [STEPPED, PUSHED, STEPPED, HELD]),
  ...each(152, BAR.outro, [STEPPED, PUSHED, STEPPED, "X.....x...X..x.."]),
  ...each(BAR.outro, 164, [TWO]),
  ...each(164, 168, [ONE]),
];

const BACK = "....X.......X...";
const HALF = "........X.......";
const RAG = "....X.......X.xx";

const snareRows: Written = [
  ...each(12, 19, [BACK]),
  ...each(BAR.build1, 28, [HALF]),
  ...each(28, 34, [BACK]),
  ...DROP_BARS.map((bar) => [bar, bar === 67 ? "....X..........." : bar === 139 || bar === 155 ? RAG : BACK] as const),
  ...each(BAR.half, 146, [HALF]),
  [146, BACK],
  [147, "....X..........."],
  ...each(100, 104, [HALF]),
  ...each(104, 107, [BACK]),
  ...each(BAR.outro, 162, [BACK]),
  ...each(162, 164, [HALF]),
];

const climbing = (hit: Hit): Hit => {
  const bar = hit.step / 16;
  const rise = (from: number, to: number): Hit => ({ ...hit, vel: hit.vel * (0.55 + (0.25 * (bar - from)) / (to - from)) });
  if (bar >= BAR.build1 && bar < 35) return rise(BAR.build1, 35);
  if (bar >= 100 && bar < 107) return rise(100, 107);
  if (bar >= 164) return { ...hit, vel: hit.vel * 0.55 };
  return hit;
};

export const kick = holed(drums(kickRows)).map(climbing);
export const snare = holed(drums(snareRows)).map(climbing);

export const ghost = loose(
  gapped(
    humanize(
      byTime(
        drums(each(12, 19, [".......g.g.....g", ".......g.g....g."])),
        drums(FULL.map((bar) => [bar, [".......g.g.....g", "..g....o.g....g.", ".......g.g.....o", "..g....g.o...g.g"][bar % 4]!] as const)),
      ),
      "ghost",
      0.2,
    ),
  ),
);

const EASY = "x.o.x.o.x.o.x.o.";
const BUSY = ["XgogXgogXgogXgog", "XgogXgogXgogXgog", "XgogXgogXgogXgog", "XgogXgooXgogXoog"] as const;

export const hat = loose(
  gapped(
    humanize(
      byTime(
        drums(each(BAR.intro, 8, [EASY]), { vel: 0.7 }),
        drums(each(8, 19, [...BUSY]), { vel: 0.8 }),
        drums(each(BAR.build1, 28, ["g.g.g.g.g.g.g.g.", "gggggggggggggggg"]), { vel: 0.9 }),
        drums(LEAN.map((bar) => [bar, EASY] as const), { vel: 0.85 }),
        drums(FULL.map((bar) => [bar, BUSY[bar % 4]!] as const)),
        drums(each(BAR.half, 146, ["o.g.o.g.o.g.o.g.", "................"])),
        drums(each(BAR.outro, 162, [BUSY[0]]), { vel: 0.8 }),
      ),
      "hat",
      0.14,
    ),
  ),
);

const OFFBEATS = "..x...x...x...x.";

export const open = gapped(
  byTime(
    drums(each(8, 19, [OFFBEATS]), { vel: 0.8 }),
    drums([...LEAN, ...FULL].map((bar) => [bar, bar < BAR.break ? OFFBEATS : "..X...X...X...X."] as const)),
    drums(each(BAR.outro, 160, [OFFBEATS]), { vel: 0.7 }),
  ),
);

export const ride = gapped(
  byTime(
    drums(FULL.filter((bar) => bar >= BAR.drop1b && bar < BAR.break).map((bar) => [bar, "x...o...x...o..."] as const)),
    drums(FULL.filter((bar) => bar >= BAR.drop2b && bar < BAR.half).map((bar) => [bar, "x.o.x.o.x.o.x.o."] as const)),
    drums(each(BAR.half, 146, ["x...x...x...x...", "................"])),
    drums(each(BAR.last, BAR.outro, ["X.o.x.o.X.o.x.o."])),
  ),
);

export const crash = holed(
  byTime(
    drums([4, 12, 20, 44, 60, 116, 132, 140, 156].map((bar) => [bar, ONE] as const)),
    drums([40, 48, 56, 64, 112, 120, 128, 136, 142, 144, 152].map((bar) => [bar, "x..............."] as const), { vel: 0.8 }),
    HOLES.flatMap((bar) => drums([[bar, "X...X..........."]])),
  ),
);

export const breakBars = [...everyBar(8, 19), ...FULL.filter((bar) => bar < BAR.break || bar >= BAR.drop2b), ...everyBar(BAR.outro, 162)];
export const shuffleBars = FULL.filter((bar) => bar >= BAR.drop2a && bar < BAR.drop2b);
export const cutout = gapped;

const heart = (bar: number): string => (bar < 80 ? ONE : bar < 88 ? "X.......o......." : "X...o...x...o...");

export const quakes = byTime(
  drums(each(BAR.intro, 19, ["X..o..o..x..o.o."]), { vel: 0.9, tag: "tom" }),
  drums(everyBar(BAR.break, 90).map((bar) => [bar, heart(bar)] as const), { tag: "heart" }),
  drums([[90, ONE], [91, ONE]], { vel: 0.8, tag: "heart" }),
  drums(everyBar(BAR.build2, 107).map((bar) => [bar, bar < 100 ? ONE : "X.......o......."] as const), { vel: 0.85, tag: "heart" }),
  drums(DROPS.map((bar) => [bar, "X"] as const), { tag: "landing" }),
);

export const loosened = byTime(...LOOSENED.map(({ toBar, unit }) => loosen(toBar, { unit, vel: toBar === 168 ? 0.85 : 1 })));

export const knocking = DROPS.map((bar) => knockAt(TRACK, bar));

const rolled = (bar: number, starts: readonly number[], from: number, to: number): Hit[] =>
  starts.map((step, index) => ({
    step: at(bar, step),
    vel: from + ((to - from) * index) / (starts.length - 1),
    tag: "ravel",
    ...(Number.isInteger(step * 4) ? {} : { free: true }),
  }));

const spaced = (from: number, to: number, gap: number): number[] =>
  Array.from({ length: Math.round((to - from) / gap) }, (_, index) => from + index * gap);

const SIXTEENTHS = [...spaced(0, 3, 1), ...spaced(3, 6, 0.5)];
const DOTTED = [...spaced(0, 3, 1.5), ...spaced(3, 6, 0.75), ...spaced(6, 9, 0.375)];

export const ravel = RAVELS.flatMap(({ bar, dotted }) => rolled(bar, dotted ? DOTTED : SIXTEENTHS, 0.82, 0.98));
