import { at, byTime, hits, swing, type Hit } from "../../../common/src/index.ts";
import { FILLS, inWindow, loosening, outsideHoles, thinned } from "./form.ts";

type Bars = Record<string, string>;

const KICKS: Bars = {
  a: "X.........X.....",
  b: "X.....x...X.....",
  c: "X..x......X.....",
  d: "X.........X..x..",
  e: "X.X.......X.....",
  o: "X...............",
};
const SNARES: Bars = {
  a: "....X.......X...",
  b: "....X.......X..o",
};
const GHOSTS: Bars = {
  a: ".......g.3.....g",
  b: "..2....3.g....2.",
  c: ".......3.3.g...3",
  d: "...2...g.3.....3",
};
const HATS: Bars = {
  a: "x.o.x.o.x.o.x.o.",
  b: "x.o.x.oox.o.x.oo",
  c: "x.ooxoo.xoo.x.oo",
  s: "o...o...o...o...",
};
const OPENS: Bars = {
  a: "..............x.",
  b: "......x.........",
  c: "..x...x...x...x.",
};
const RIDES: Bars = {
  a: "x.o.x.o.x.o.x.o.",
  b: "X.o.x.o.X.o.x.oo",
  s: "x...x...x...x...",
};

const drums = (book: Bars, blocks: ReadonlyArray<readonly [bar: number, order: string, vel?: number]>, through = false): Hit[] =>
  outsideHoles(
    byTime(
      ...blocks.map(([bar, order, vel]) =>
        [...order].flatMap((name, index) => {
          if (name === ".") return [];
          const place = bar + index;
          if (!through && loosening(place)) return [];
          const text = book[name];
          if (text === undefined) throw new Error("ドラムの型がありません: " + name);
          return hits(text, { bar: place, vel: vel ?? 1 });
        }),
      ),
    ),
  ).filter((hit) => !inWindow(hit.step) && !thinned(hit.step));

const loose = (events: readonly Hit[]): Hit[] =>
  swing(events, 54).map((hit) => (Number.isInteger(hit.step) ? hit : { ...hit, free: true }));

export const kick: Hit[] = drums(
  KICKS,
  [
    [24, "aabaaaba", 0.7],
    [32, "aabaaaoo", 0.75],
    [40, "aabaacbd", 0.85],
    [48, "aabaacoo", 0.9],
    [56, "o", 0.9],
    [64, "aabaacbd"],
    [72, "aabaacba"],
    [80, "aabaacbd"],
    [88, "aabaacoo"],
    [96, "aabaacbd"],
    [104, "oobaacbd"],
    [112, "aabaacba", 0.95],
    [120, "aabaaaoo", 0.85],
    [128, "o", 0.8],
    [160, "aabaecbd"],
    [168, "eabaecba"],
    [176, "eabaecbd"],
    [184, "eabaecoo"],
    [192, "aabaecbd"],
    [200, "eabaecbd"],
    [208, "eabaecbd"],
    [216, "eabaecoo"],
    [224, "aabaaaba", 0.9],
    [232, "aabaaaba", 0.75],
  ],
  true,
).map((hit) => (FILLS.some((bar) => hit.step === at(bar - 1)) ? { ...hit, tag: "floor" } : hit));

export const snare: Hit[] = drums(SNARES, [
  [24, "aaaaaaaa", 0.7],
  [32, "aaaaaaaa", 0.75],
  [40, "aaaaaaab", 0.85],
  [48, "aaaaaaaa", 0.9],
  [64, "aaabaaab"],
  [72, "aaabaaaa"],
  [80, "aaabaaab"],
  [88, "aaabaaaa"],
  [96, "aaabaaab"],
  [104, "aaabaaab"],
  [112, "aaabaaab", 0.95],
  [120, "aaaaaaaa", 0.85],
  [160, "aaabaaab"],
  [168, "aaabaaaa"],
  [176, "aaabaaab"],
  [184, "aaabaaaa"],
  [192, "aaabaaab"],
  [200, "aaabaaab"],
  [208, "aaabaaab"],
  [216, "aaabaaaa"],
  [224, "aaabaaab", 0.9],
  [232, "aaaaaaaa", 0.75],
]);

export const ghost: Hit[] = loose(
  drums(GHOSTS, [
    [24, "abacabac", 0.8],
    [32, "abacabac", 0.8],
    [40, "abacabdc"],
    [48, "abacabdc"],
    [64, "abacabdc"],
    [72, "abacabdc"],
    [80, "abacabdc"],
    [88, "abacabdc"],
    [96, "abacabdc"],
    [104, "abacabdc"],
    [112, "abacabdc"],
    [120, "abacabac", 0.9],
    [224, "abacabdc"],
    [232, "abacabac", 0.8],
  ]),
);

export const hat: Hit[] = loose(
  drums(HATS, [
    [32, "....ssss", 0.6],
    [40, "aabaaabc", 0.75],
    [48, "aabaaabc", 0.85],
    [64, "aabaaabc"],
    [72, "aabaaabc"],
    [80, "aabaaabc"],
    [88, "aabaaabc"],
    [96, "aabaaabc", 0.85],
    [104, "..baaabc", 0.85],
    [112, "aabaaabc", 0.9],
    [120, "aabaaabc", 0.7],
    [160, "bbcbbbcc"],
    [168, "bbcbbbcc"],
    [176, "bbcbbbcc"],
    [184, "bbcbbbcc"],
    [192, "bbcbbbcc", 0.8],
    [200, "bbcbbbcc", 0.8],
    [208, "bbcbbbcc", 0.85],
    [216, "bbcbbbcc", 0.85],
    [224, "aabaaaba", 0.8],
    [232, "ssssssss", 0.7],
  ]),
);

export const open: Hit[] = drums(OPENS, [
  [48, "...a...a", 0.8],
  [64, "...a...a"],
  [72, ".a.a.a.a"],
  [80, ".a.a.a.a"],
  [88, ".a.a.a.a"],
  [96, "bbbbbbbb", 0.7],
  [104, "bbbbbbbb", 0.7],
  [160, ".a.a.a.a"],
  [168, ".a.a.a.a"],
  [176, "abababab"],
  [184, "abababab"],
  [192, "cccccccc", 0.7],
  [200, "cccccccc", 0.7],
  [208, "cccccccc", 0.75],
  [216, "cccccccc", 0.75],
]);

export const ride: Hit[] = loose(
  drums(RIDES, [
    [88, "aaaaaaaa", 0.7],
    [96, "bbbbbbbb", 0.9],
    [104, "..bbbbbb", 0.95],
    [112, "aaaaaaaa", 0.7],
    [120, "ssssssss", 0.6],
    [184, "aaaaaaaa", 0.7],
    [192, "bbbbbbbb"],
    [200, "bbbbbbbb"],
    [208, "bbbbbbbb"],
    [216, "bbbbbbbb"],
    [224, "ssssssss", 0.7],
  ]),
);

export const crashLater: Hit[] = hits("X", { bar: 184, vel: 0.75 });

export const crashHeld: Hit[] = byTime(
  ...[64, 80, 96, 106, 160, 176, 192, 200, 208, 216, 224].map((bar) =>
    hits("X", { bar, vel: bar === 64 || bar === 160 || bar === 192 || bar === 216 ? 1 : 0.75 }),
  ),
  hits("x", { bar: 40, vel: 0.6 }),
);

export const crash: Hit[] = byTime(crashHeld, crashLater);
