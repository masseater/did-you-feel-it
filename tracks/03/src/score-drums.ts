import { at, byTime, hits, humanize, knockAt, loosen, type Hit } from "../../../common/src/index.ts";
import { BARS, DROPS, FILLS, still, TRACK } from "./plan.ts";

type Lane = "kick" | "snare" | "ghost" | "hat" | "hat3" | "open" | "ride" | "loopKick" | "loopSnare" | "loopGhost" | "loopHat";
type Bar = Partial<Record<Lane, string>>;

const score: Bar[] = Array.from({ length: 200 }, () => ({}));

const lay = (bar: number, pattern: readonly Bar[], times = 1): void => {
  for (let turn = 0; turn < times; turn += 1) {
    pattern.forEach((item, index) => {
      const target = bar + turn * pattern.length + index;
      score[target] = { ...score[target], ...item };
    });
  }
};
const lanes = (lane: Lane, patterns: readonly string[]): Bar[] => patterns.map((pattern) => ({ [lane]: pattern }));

const LOOP: Bar[] = [
  { loopKick: "X.........x.....", loopSnare: "....X.......X...", loopGhost: ".......5.6....34", loopHat: "8.6.8.6.8.6.8.6." },
  { loopKick: "X.........x.....", loopSnare: "....X.......X...", loopGhost: ".......5.6..3..5", loopHat: "8.6.8.6.8.668.6." },
  { loopKick: "X.........x.....", loopSnare: "....X.......X...", loopGhost: ".......5.6....34", loopHat: "8.6.8.6.8.6.8.6." },
  { loopKick: "X......5..x.....", loopSnare: "....X.......X..5", loopGhost: ".3.....5.6....56", loopHat: "8.6.8.6.8.6.8.66" },
];
const LOOP_BUSY: Bar[] = [
  { loopKick: "X.x.......x.....", loopSnare: "....X..6.6..X...", loopGhost: "..4....5.6.3..34", loopHat: "8.688.6.8.6.8.6." },
  { loopKick: "X.x.......x..5..", loopSnare: "....X..6.6..X..6", loopGhost: "..4..4.5.6.3..5.", loopHat: "8.688.6.8.668.6." },
  { loopKick: "X.x.......x.....", loopSnare: "....X..6.6..X...", loopGhost: "..4....5.6.3..34", loopHat: "8.688.6.8.6.8.6." },
  { loopKick: "X......5..xx....", loopSnare: "....X..6..6.X.6.", loopGhost: ".34..4.5.6....56", loopHat: "8.6.8.668.6.8.66" },
];

const KICK = [
  "X.........X.....",
  "X.........X.....",
  "X.........X.....",
  "X......x..X.....",
  "X.........X.....",
  "X.........X.....",
  "X..x......X.....",
  "X.........X..x..",
];
const SNARE = [
  "....X.......X...",
  "....X.......X...",
  "....X.......X...",
  "....X.......X...",
  "....X.......X...",
  "....X.......X...",
  "....X.......X...",
  "....X.......X..x",
];
const GHOST = [
  ".......o.4....3.",
  ".......o.4.....4",
  ".......o.4....3.",
  ".......4.5....45",
  ".......o.4....3.",
  ".......o.4.....4",
  ".......o.4....3.",
  ".......4.5....5.",
];
const HAT = [
  "x.7.6.7.x.7.6.72",
  "x.7.6.7.x.726.7.",
  "x.7.6.7.x.7.6.72",
  "x.7.6.72x.7.6.7.",
  "x.7.6.7.x.7.6.72",
  "x.7.6.7.x.726.7.",
  "x.7.6.7.x.7.6.72",
  "x.7.6.72x.7.6...",
];
const HAT_FULL = ["x47463745746374x", "x474637457463746", "x47463745746374x", "x4746374x7463766"];
const OPEN = ["", "..............6.", "", "......5.........", "", "..............6.", "", ""];
const OPEN_OFF = ["..7...7...7...7.", "..7...7...7...7.", "..7...7...7...7.", "..7...7...7....."];
const RIDE = ["x.4.6.4.x.4.6.4.", "x.4.6.4.x.4.6.44", "x.4.6.4.x.4.6.4.", "x.4.6.4.x.4.6.4."];

const beat = (bar: number, times: number): void => {
  lay(bar, lanes("kick", KICK), times);
  lay(bar, lanes("snare", SNARE), times);
  lay(bar, lanes("ghost", GHOST), times);
};

lay(8, LOOP, 2);
lay(17, [
  { kick: "X.........5.....", snare: "........X.......", ghost: "...........3..2." },
  { kick: "X...............", snare: "........X.......", ghost: "...3.......3...." },
  { kick: "X......5..5.....", snare: "........X......4", ghost: "...........3..2." },
  { kick: "X...............", snare: "........X.......", ghost: "...3.......3..3." },
  { kick: "X.........5.....", snare: "........X.......", ghost: "...........3..2." },
  { kick: "X...............", snare: "........X.......", ghost: "...3.......3...." },
  { kick: "X......5..5.....", snare: "........X......4", ghost: "...........3..2." },
]);
lay(24, LOOP);
lay(24, [
  { kick: "X.........X.....", snare: "....X.......X...", ghost: ".......o.4....3.", hat: "x.5.6.5.x.5.6.5." },
  { kick: "X.........X.....", snare: "....X.......X...", ghost: ".......o.4.....4", hat: "x.5.6.5.x.526.5." },
  { kick: "X.........X.....", snare: "....X.......X...", ghost: ".......o.4....3.", hat: "x.6.6.6.x.6.6.62" },
  { kick: "X.........X.....", snare: "....X.......X...", ghost: "", hat: "x.6.6.6.x.6.6.6." },
  { kick: "X...............", hat: "x...6...5...4..." },
  { kick: "X..............." },
]);

beat(32, 4);
lay(32, lanes("hat", HAT), 4);
lay(32, lanes("open", OPEN), 4);
lay(32, LOOP, 8);
lay(48, lanes("ride", RIDE), 4);
lay(62, [{ kick: "X.........X.....", snare: "....X.......X...", ghost: "", hat: "x...x...x...x...", ride: "", open: "" }]);

beat(64, 4);
lay(64, lanes("hat", HAT_FULL), 8);
lay(64, lanes("ride", RIDE), 8);
lay(64, LOOP_BUSY, 8);
lay(80, lanes("open", OPEN_OFF), 2);

const HALF: Bar[] = [
  { kick: "X.........X.....", snare: "........X.......", ghost: ".....3.....4..3.", hat: "x.6.7.6.x.6.7.66" },
  { kick: "X..X......X..X..", snare: "........X.......", ghost: "......3....4...4", hat: "x.6.7.666.6.7.6." },
  { kick: "X.........X.....", snare: "........X.......", ghost: ".....3.....4..3.", hat: "x.6.7.6.x.6.7.66" },
  { kick: "X..X.....X...X..", snare: "........X......x", ghost: "......3....4....", hat: "x.6.7.6.x.......", hat3: "..................765432" },
];
const LOOP_HALF: Bar[] = [
  { loopKick: "X.........x.....", loopSnare: "........X.......", loopGhost: "...4..5....5..4.", loopHat: "8.6.8.6.8.6.8.6." },
  { loopKick: "X.........x.....", loopSnare: "........X.......", loopGhost: ".4....5..5....45", loopHat: "8.6.8.6.8.6.8.6." },
];
lay(88, HALF);
lay(88, LOOP_HALF, 2);
lay(88, lanes("ride", ["x...5...x...5...", "x...5...x...5.5."]), 2);
lay(92, lanes("open", OPEN_OFF));
lay(120, HALF, 4);
lay(124, LOOP_HALF, 6);
lay(128, lanes("ride", ["x...5...x...5...", "x...5...x...5.5."]), 4);
lay(134, [{ kick: "X.........X.....", snare: "........X.......", ghost: "", hat: "x...x...x...x...", ride: "" }]);

beat(136, 3);
lay(136, lanes("hat", HAT));
lay(144, lanes("hat", HAT_FULL), 4);
lay(136, LOOP_BUSY, 6);
lay(144, lanes("ride", RIDE), 4);
lay(152, lanes("open", OPEN_OFF), 2);
lay(160, [
  { kick: "X...............", snare: "....X.......X...", ghost: "", hat: "x...6...x...6..." },
  { kick: "X...............", snare: "....X.......X...", ghost: ".......3.4.....", hat: "x...6...x...6..." },
  { kick: "X...............", snare: "....X.......X...", ghost: "", hat: "x...6...x...6..." },
  { kick: "X...............", snare: "............X...", ghost: ".......3.4.....", hat: "x...6...x...6..." },
  { kick: "X...............", snare: "............X...", ghost: "", hat: "x...5...4...3..." },
  { kick: "X...............", snare: "", ghost: "" },
  { kick: "X...............", snare: "", ghost: "" },
  { kick: "X...............", snare: "", ghost: "" },
]);

beat(168, 2);
lay(168, lanes("hat", HAT_FULL), 4);
lay(168, lanes("ride", RIDE), 4);
lay(168, lanes("open", OPEN_OFF), 4);
lay(168, LOOP_BUSY, 4);
lay(172, [{ kick: "X.x.......X....." }]);
lay(179, [{ kick: "X......x..X..x.." }]);

lay(184, [
  { kick: "X..............." },
  { kick: "X.........X.....", snare: "....X.......X...", ghost: GHOST[1]! },
  { kick: "X.........X.....", snare: "....X.......X...", ghost: GHOST[2]! },
  { kick: "X.........X.....", snare: "....X.......X...", ghost: "" },
  { kick: "X...............", snare: "........7......." },
  { kick: "X...............", snare: "........6......." },
  { kick: "X...............", snare: "........5......." },
  { kick: "X...............", snare: "........4......." },
]);
lay(185, LOOP.slice(0, 3));

const cleared = new Map<number, number>();
for (const { to, unit } of FILLS) {
  const start = at(to) - 16 * unit;
  for (let bar = Math.floor(start / 16); bar < to; bar += 1) cleared.set(bar, Math.max(0, start - at(bar)));
}

const read = (lane: Lane, res = 1): Hit[] =>
  still(
    score.slice(0, BARS).flatMap((bar, index) =>
      hits(bar[lane] ?? "", { bar: index, res }).filter((hit) => {
        const from = cleared.get(index);
        return from === undefined || hit.step - at(index) < from || (lane === "kick" && hit.step === at(index));
      }),
    ),
  );

export const kick = read("kick");
export const snare = read("snare");
export const ghost = humanize(read("ghost"), "ghost", 0.12);
export const hat = humanize(byTime(read("hat"), read("hat3", 2 / 3)), "hat", 0.1);
export const open = humanize(read("open"), "open", 0.08);
export const ride = humanize(read("ride"), "ride", 0.08);
export const loop = {
  kick: read("loopKick"),
  snare: read("loopSnare"),
  ghost: humanize(read("loopGhost"), "loop-ghost", 0.12),
  hat: humanize(read("loopHat"), "loop-hat", 0.1),
};
export const fill = FILLS.filter(({ to }) => to <= BARS).flatMap(({ to, unit }) => loosen(to, { unit }));
export const knock = DROPS.filter((bar) => bar < BARS).map((bar) => knockAt(TRACK, bar));
export const crash: Hit[] = [
  { step: at(24), vel: 0.6 },
  { step: at(32), vel: 1 },
  { step: at(48), vel: 0.9 },
  { step: at(64), vel: 1 },
  { step: at(80), vel: 0.9 },
  { step: at(88), vel: 1 },
  { step: at(96), vel: 1 },
  { step: at(120), vel: 1 },
  { step: at(128), vel: 0.8 },
  { step: at(136), vel: 1 },
  { step: at(152), vel: 0.9 },
  { step: at(168), vel: 1 },
  { step: at(176), vel: 0.9 },
  { step: at(184), vel: 1 },
].filter((hit) => hit.step < at(BARS));
