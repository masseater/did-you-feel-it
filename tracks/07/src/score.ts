import { ask, at, byTime, hits, knockAt, loosen, notes, random, type Hit, type Note } from "../../../common/src/index.ts";
import { gapAt } from "./earth.ts";
import { groove } from "./plan.ts";

export const TRACK = 7;

export const DROP1 = 32;
export const CLOSING = 64;
export const RESUME = 72;
export const THICKEST = 88;
export const DIFFRACTION = 98;
export const SHADOW = 104;
export const CARDS = 120;
export const CORE = 136;
export const DROP2 = 144;
export const BRANCHES = 160;
export const ANTIPODE = 176;
export const RETURN = 180;

const SILENT1 = 29;

const atHalfSpeed = (bar: number): boolean => bar >= CLOSING && bar < RESUME;

export const paceOf = (bar: number): number => (atHalfSpeed(bar) ? 2 : 1);

export const coreGap = (bar: number): number => (gapAt(bar).core ?? 0) * paceOf(bar);

export const DROPS = [DROP1, DROP2] as const;
export const HOLES = [
  { bar: DROP1, until: 4 },
  { bar: 48, until: 16 },
  { bar: CLOSING, until: coreGap(CLOSING) },
  { bar: 80, until: 16 },
  { bar: DROP2, until: 4 },
  { bar: BRANCHES, until: 16 },
] as const;
export const REPLY = { bar: 171, from: 8, until: 16 } as const;
export const THIRDS = [15, 23, 39, 47, 55, 71, 87, 95, 151, 167] as const;
export const FILLS = [24, SILENT1, 48, CLOSING, 80, BRANCHES, ANTIPODE, RETURN] as const;

const range = (from: number, to: number): number[] => Array.from({ length: to - from }, (_, index) => from + index);

const every = <T>(from: number, to: number, make: (bar: number, index: number) => readonly T[]): T[] =>
  range(from, to).flatMap((bar, index) => [...make(bar, index)]);

const pick = <T>(list: readonly T[], index: number): T => {
  const found = list[((index % list.length) + list.length) % list.length];
  if (found === undefined) throw new Error("空の列です");
  return found;
};

const loop = (from: number, to: number, patterns: readonly string[]): Hit[] =>
  every(from, to, (bar, index) => hits(pick(patterns, index), { bar }));

const fine = <T extends Hit | Note>(event: T): T => ({ ...event, free: true });

const barOf = (event: { step: number }): number => Math.floor(event.step / 16);

export const halved = (event: { step: number }): boolean => atHalfSpeed(barOf(event));

export const inReply = (event: { step: number }): boolean => barOf(event) === REPLY.bar && event.step - at(REPLY.bar) > REPLY.from - 0.6;

const apart = <T extends { step: number }>(events: readonly T[]): T[] => events.filter((event) => !inReply(event));

const fillBars = new Set<number>(FILLS.filter((bar) => bar > DROP1).map((bar) => bar - 1));

const holes = new Map<number, number>(HOLES.map(({ bar, until }) => [bar, until]));
const takenHoles = new Map<number, number>([...holes, [CLOSING, 4], [BRANCHES, 0]]);

const inHole = (event: { step: number }, spans: ReadonlyMap<number, number> = holes): boolean => {
  const step = event.step - at(barOf(event));
  return step > 0.6 && step < (spans.get(barOf(event)) ?? 0) - 0.1;
};

const outsideFills = <T extends Hit | Note>(events: readonly T[], spans?: ReadonlyMap<number, number>): T[] =>
  events.filter((event) => !fillBars.has(barOf(event)) && !inHole(event, spans));

export const resting = (event: { step: number }): boolean => halved(event) || inHole(event);

const rested = <T extends { step: number }>(events: readonly T[]): T[] => events.filter((event) => !resting(event));

export const pKnock: Hit[] = every(1, SILENT1, (bar) => hits("X...............", { bar, vel: bar < 17 ? 0.95 : 0.72, tag: "p" }));

export const sKnock: Hit[] = every(1, 16, (bar) => {
  const step = Math.round(gapAt(bar).s ?? 0);
  return groove([{ step: at(bar, step), vel: 0.8 + 0.012 * bar, tag: "s" }]);
});

export const knock: Hit[] = DROPS.map((bar) => knockAt(TRACK, bar));

export const goingDown: Hit[] = outsideFills(every(DROP1, DIFFRACTION, (bar) => hits("X...............", { bar, vel: 0.8, tag: "p" })));

export const echoStep = (bar: number): number => Math.max(1, Math.round(coreGap(Math.floor(bar / 4) * 4 + 1)));

export const comingBack: Hit[] = outsideFills([
  ...rested(every(DROP1, 80, (bar) => groove([{ step: at(bar, echoStep(bar)), vel: 0.85, tag: "pcp" }]))).filter(
    (hit) => Math.abs((hit.step % 16) - 4) > 0.4 && Math.abs((hit.step % 16) - 12) > 0.4,
  ),
  ...every(CLOSING, RESUME, (bar) => [fine<Hit>({ step: at(bar) + coreGap(bar), vel: 0.85, tag: "pcp" })]),
  ...every(80, 94, (bar) => [fine<Hit>({ step: at(bar) + coreGap(bar), vel: 0.8, tag: "pcp" })]),
]);

export const kick: Hit[] = byTime(
  hits("X", { bar: 0 }),
  outsideFills(
    byTime(
      loop(17, 24, ["X.........X.....", "X.........X.....", "X.........X.....", "X.....x...X....."]),
      loop(24, SILENT1 - 1, ["X.........X.....", "X.........X....."]),
      loop(DROP1, 48, ["X.........X.....", "X.........X.....", "X.........X.....", "X......x..X....."]),
      loop(49, CLOSING, ["X.........X.....", "X......x..X.....", "X.........X.....", "X.x.......X....."]),
      loop(CLOSING, RESUME, ["X..............."]),
      loop(RESUME, 80, ["X.........X.....", "X.........X.....", "X.........X...x.", "X......x..X....."]),
      loop(80, THICKEST, ["X.........X.....", "X......x..X....."]),
      loop(THICKEST, 96, ["X.........X..x..", "X..x......X.....", "X.........X..x..", "X..x...x..X....."]),
      loop(96, SHADOW, ["X.........X....."]),
      loop(DROP2, BRANCHES, ["X.....x...X.....", "X.........X.....", "X.....x...X.....", "X.x...x...X....."]),
      loop(BRANCHES, 172, ["X.........X.....", "X.........X.....", "X.........X.....", "X......x..X....."]),
      loop(172, ANTIPODE, ["X.....x...X.....", "X......x..X.....", "X.....x...X...x.", "X.x...x...X....."]),
      loop(ANTIPODE, RETURN - 1, ["X.....x...X.....", "X...x...X...x..."]),
    ),
  ),
  [48, 79, BRANCHES - 1, ANTIPODE - 1, RETURN - 1].flatMap((bar) => hits("X", { bar })),
  hits("X", { bar: SILENT1 - 1 }),
  hits("X", { bar: RETURN }),
).filter((hit) => !inReply(hit));

export const snare: Hit[] = apart(outsideFills(
  byTime(
    loop(24, SILENT1 - 1, ["....X.......X..."]),
    loop(DROP1, CLOSING, ["....X.......X..."]),
    loop(CLOSING, RESUME, ["........X......."]),
    loop(RESUME, SHADOW, ["....X.......X..."]),
    loop(DROP2, RETURN - 1, ["....X.......X..."]),
  ),
));

export const rim: Hit[] = loop(17, 23, ["....X.......X..."]);

export const unwind: Hit[] = byTime(
  loosen(24, { unit: 0.5, vel: 0.7 }),
  loosen(SILENT1, { vel: 0.9 }),
  loosen(48),
  loosen(CLOSING),
  loosen(80),
  loosen(BRANCHES),
  loosen(ANTIPODE),
  loosen(RETURN),
);

const GHOSTS = [".......3.5.....2", "..2....3.4....3.", ".......4.5.....3", "..2....3.5.3..42"] as const;

const GATHERING_GHOSTS = [
  [".4.....4.4.....4", ".4.....5.4.....3"],
  ["..4...5...4...5.", "..4...5...4...4."],
  ["...5.4.....5.4..", "...5.4.....5.43."],
] as const;

const stageOf = (bar: number): number => Math.floor((bar - DROP2) / 8);

const GATHER_SPAN = [16, 12, 8, 4, 2] as const;

const beforeVoice = (bar: number): boolean => (THIRDS as readonly number[]).includes(bar + 1);

const yielding = (hit: Hit): boolean => {
  const bar = barOf(hit);
  return bar >= DROP2 + 8 && bar < ANTIPODE && !beforeVoice(bar) && hit.step - at(bar) > 15.4 - pick(GATHER_SPAN, stageOf(bar));
};

const drags = (bar: number): Hit[] => [3, 3.5, 4.5, 11, 11.5, 12.5].map((step, index) => ({ step: at(bar, step), vel: index % 3 === 1 ? 0.62 : 0.5 }));

const gatheringGhosts = (from: number, to: number): Hit[] =>
  every(from, to, (bar, index) => {
    const patterns = GATHERING_GHOSTS[stageOf(bar)];
    return patterns === undefined ? drags(bar) : hits(pick(patterns, index), { bar });
  });

export const ghostTakes: Hit[] = groove(
  outsideFills(
    byTime(
      loop(20, SILENT1 - 1, [".......2.3......", ".......3.4.....2"]),
      loop(DROP1, DIFFRACTION, GHOSTS),
      loop(DIFFRACTION, 100, [".......2.3......"]),
      gatheringGhosts(DROP2, RETURN - 1),
    ),
    takenHoles,
  ).filter((hit) => barOf(hit) !== 23),
);
export const ghostless = (hit: Hit): boolean => resting(hit) || inReply(hit);
export const ghost: Hit[] = ghostTakes.filter((hit) => !ghostless(hit));

const HATS = ["5.8.4.9.6.7.4.9.", "5.8.4.9.6.7.4.94", "5.8.4.936.7.4.9.", "5.8.4.9.6.7.4395"] as const;
const HATS_FULL = ["638393945373839.", "6383939463738394", "6383939453738393", "6383939463748495"] as const;

const SKIPPED = "skipped";

const thinned = (from: number, to: number): Hit[] => {
  const kept = new Map(loop(from, to, HATS).map((hit) => [hit.step, hit] as const));
  return loop(from, to, HATS_FULL).map((hit) => kept.get(hit.step) ?? { ...hit, tag: SKIPPED });
};

export const hatTakes: Hit[] = groove(
  outsideFills(
    byTime(
      loop(17, 24, ["....2...4...3...", "..3...4...3...4."]),
      loop(24, SILENT1 - 1, HATS),
      loop(DROP1, 48, HATS),
      loop(49, DIFFRACTION, HATS_FULL),
      loop(DIFFRACTION, 103, HATS),
      loop(DROP2, BRANCHES, HATS_FULL),
      thinned(BRANCHES, BRANCHES + 8),
      loop(BRANCHES + 8, RETURN - 1, HATS_FULL),
    ),
    takenHoles,
  ),
);
export const hatless = (hit: Hit): boolean => resting(hit) || inReply(hit) || hit.tag === SKIPPED || (barOf(hit) > 80 && barOf(hit) < 84) || yielding(hit);
export const hat: Hit[] = hatTakes.filter((hit) => !hatless(hit));

export const open: Hit[] = apart(outsideFills(
  byTime(
    loop(40, 48, ["................", "..............x."]),
    loop(56, CLOSING, ["......x.......x."]),
    loop(RESUME, 80, ["......x.......x."]),
    loop(THICKEST, 96, ["......x.......x."]),
    loop(DROP2 + 8, BRANCHES, ["..x...x...x...x."]),
    loop(BRANCHES + 8, RETURN - 1, ["..x...x...x...x."]),
  ),
));

export const ride: Hit[] = apart(outsideFills(
  byTime(
    loop(80, THICKEST, ["X...x...X...x..."]),
    loop(THICKEST, 96, ["X.x.X.x.X.x.X.x."]),
    loop(BRANCHES + 8, 172, ["X...x...X...x..."]),
    loop(172, RETURN - 1, ["X.x.X.x.X.x.X.x."]),
  ),
));

export const crash: Hit[] = [
  hits("X", { bar: DROP1, tag: "1" }),
  hits("x", { bar: 48, tag: "2" }),
  hits("X", { bar: 49, tag: "3" }),
  hits("X", { bar: CLOSING, tag: "1" }),
  hits("x", { bar: RESUME, tag: "2" }),
  hits("x", { bar: 80, tag: "3" }),
  hits("X", { bar: 81, tag: "2" }),
  hits("X", { bar: THICKEST, tag: "1" }),
  hits("X", { bar: DROP2, tag: "1" }),
  hits("x", { bar: DROP2 + 8, tag: "2" }),
  hits("x", { bar: BRANCHES, tag: "3" }),
  hits("X", { bar: BRANCHES + 1, tag: "2" }),
  hits("x", { bar: BRANCHES + 8, tag: "1" }),
  hits("X", { bar: ANTIPODE, tag: "2" }),
  hits("X", { bar: RETURN, tag: "1" }),
].flat();

const BREAK_A = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 28, 29, 30, 31] as const;
const BREAK_B = [0, 33, 34, 35, 4, 5, 38, 39, 40, 41, 10, 43, 60, 61, 62, 63] as const;

const slices = (from: number, to: number, order: ReadonlyArray<readonly number[]>, vel: number): Hit[] =>
  every(from, to, (bar, index) =>
    pick(order, index).map((number, step) => ({ step: at(bar, step), vel: step % 4 === 0 ? vel : vel * 0.94, tag: String(number) })),
  );

export const branchShift = (bar: number): number => Math.round(gapAt(Math.floor(bar / 4) * 4).ab ?? 0);

export const loose: Hit[] = outsideFills(
  byTime(
    slices(50, CLOSING, [BREAK_A, BREAK_A, BREAK_A, BREAK_B], 0.62),
    slices(RESUME, 81, [BREAK_A, BREAK_B], 0.66),
    slices(THICKEST, DIFFRACTION, [BREAK_A, BREAK_B], 0.66),
    slices(DROP2, BRANCHES, [BREAK_A, BREAK_B, BREAK_A, BREAK_B], 0.9),
    slices(BRANCHES, ANTIPODE, [BREAK_B, BREAK_A, BREAK_B, BREAK_A], 0.95),
    slices(ANTIPODE, RETURN - 1, [BREAK_B, BREAK_A], 1),
  ),
).filter((hit) => !yielding(hit) && !inReply(hit));

const runOf = (bar: number): number[] => Array.from({ length: 16 }, (_, step) => bar * 16 + step);

export const loose2: Hit[] = slices(THICKEST, 96, [0, 1, 2, 3].map(runOf), 0.9);

export const riffle: Hit[] = [
  { step: at(127, 7), vel: 0.75 },
  { step: at(135, 7), vel: 0.85 },
];

export const boxKick: Hit[] = loop(CARDS, 142, ["X.........x.....", "X.........x.....", "X.....x...x.....", "X..x......x....."]);
export const boxSnare: Hit[] = loop(CARDS, 142, ["....X.......X...", "....X.......X..3"]);

const CARD_TICKS = ["2131323121314132", "2131323121413143"] as const;
const CARD_GROOVE = [".3.4..3..4.3..4.", ".3.4..3..4.3.345"] as const;

export const cardTakes: Hit[] = groove(
  outsideFills(
    byTime(
      loop(0, 8, CARD_TICKS),
      loop(8, 17, ["3142434132415243", "3142434132425354"]),
      loop(17, SILENT1 - 1, CARD_GROOVE),
      loop(DROP1, DIFFRACTION, CARD_GROOVE),
      loop(CARDS, 128, ["5.3.7.3.4.6.7.3.", "5.3.7.3543647.35"]),
      loop(128, 142, ["6243736452647364", "6243736452647586"]),
    ),
    takenHoles,
  ),
);

const TICKS = [".2423253.3534364", ".2423253.3534375", ".3534364.4645475"] as const;
const HURRY = [12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5].map((step, index) => ({ step: at(RESUME - 1, step), vel: 0.42 + 0.075 * index }));

const besideEcho = (hit: Hit): boolean => Math.abs(hit.step - at(barOf(hit)) - coreGap(barOf(hit))) < 0.4;

export const tick: Hit[] = outsideFills(
  groove(
    byTime(
      every(CLOSING, RESUME, (bar, index) => hits(pick(TICKS, index < 4 ? index % 2 : 2), { bar })).filter((hit) => hit.step < at(RESUME - 1, 12)),
      HURRY,
    ),
  ).filter((hit) => !besideEcho(hit)),
);
export const card: Hit[] = byTime(rested(cardTakes), tick);

export const gatherTakes: Hit[] = outsideFills(
  every(DROP2, RETURN - 1, (bar) => {
    const span = pick(GATHER_SPAN, stageOf(bar));
    return Array.from({ length: 8 }, (_, order): Hit => {
      const side = order % 2 === 0 ? -1 : 1;
      return { step: at(bar + 1) - span * (1 - order / 8), vel: 0.5 + 0.055 * order, tag: String(side * (span / 16)) };
    });
  }),
  takenHoles,
);
export const gather: Hit[] = rested(gatherTakes);

const boxed = (bar: number, index: number): string => (index % 2 === 0 ? "3" : bar >= CARDS ? "4" : "2");

export const box: Hit[] = byTime(
  groove(
    outsideFills(
      byTime(
        loop(24, SILENT1 - 1, ["...x......o..x..", "...x..o......x.."]).map((hit) => ({ ...hit, tag: "3" })),
        rested(
          every(DROP1, DIFFRACTION, (bar, index) =>
            hits(pick(["...o.........6..", "...o..5......7..", "...o.........6..", "...o..5..6...7.5"], index), { bar, tag: boxed(bar, index) }),
          ),
        ),
        every(CARDS, 142, (bar, index) => hits(pick(["..5....4.6...5..", "..5....4.6..4.56"], index), { bar, tag: boxed(bar, index) })),
        every(DROP2, RETURN - 1, (bar, index) => hits(pick(["..5......6...6..", "..5......6..3.76"], index), { bar, tag: boxed(bar, index) })),
      ),
    ),
  ),
  every(CLOSING, RESUME, (bar, index) => [fine<Hit>({ step: at(bar, 8) + coreGap(bar), vel: 0.7, tag: boxed(bar, index) })]),
).filter((hit) => !inReply(hit));

const RIFF_A = "C1! - - - . . C2 . . . Eb1 - . C1 . Bb1?";
const RIFF_B = "C1! - - - . . C2 . . . G1! - . F1 . Eb1";
const RIFF_C = "C1! - - - . . C2 . . . G1! - - - - .";
const RIFF_CREAK = "C1! - - - . . . . . . . . . . . .";
const RIFF_LONG = "C1! - - - - - - - - . . . . . . .";
const RIFF_LOW = "C1! - - - . . . . . . Eb1 - . F1 . Eb1";
const RIFF_UP = "C1! - - - . . Eb1 . . . F1 - . G1 . Bb1";
const RIFF_DOWN = "C2! - - - . . Bb1 . . . G1! - . F1 . Eb1";
const RIFF_TOP = "C1! - - - . . Eb1 . . . G1! - - - - .";
const RIFF_OVER = "C1! - - - . . F1 . . . G1 - . Bb1? . C2?";

const BACK_B = "C1! Eb1 . F1 . . F#1! - - . C2 . . . . .";
const BACK_A = "C1! Bb1 . C1 . . Eb1 - - . C2 . . . . .";
const BACK_C = "C1! Eb1 . F1 . . F#1! - - - - - - - - .";
const BACK_CREAK = "C1! Eb1 . F1 . . . . . . . . . . . .";
const BACK_LONG = "F#1! - - - - - - - - - C2 . . . Eb1 .";
const BACK_HIT = "C1! . . . . . F#1! - - . C2 . . . . .";
const BACK_GAP = "C1! . . . . . F#1! - - - - - - - - .";

const AB_B = "Ab1! Eb1 . F1 . . F#1! - - . C2 . . . . .";
const AB_A = "Ab1! F#1 . Ab1 . . Eb1 - - . C2 . . . . .";
const BB_B = "Bb1! Eb1 . F1 . . F#1! - - . C2 . . . . .";
const BB_A = "Bb1! Ab1 . Bb1 . . F1 - - . D2 . . . . .";
const BB_REPLY = "Bb1! Ab1 . Bb1 . . F1 - . . . . . . . .";
const D_B = "D1! D2 . F1 . . F#1! - - . C2 . . . . .";
const D_END = "D1! D2 . F1 . . . . . . . . . . . .";
const D_A = "D1! C2 . D1 . . F#1! - - . C2 . . . . .";

const SETTLING = new Map<string, number>([
  [RIFF_C, 10],
  [RIFF_TOP, 10],
  [RIFF_LONG, 0],
  [BACK_C, 6],
  [BACK_GAP, 6],
  [BACK_LONG, 0],
]);

const FLOOR = new Map<string, string>([
  [RIFF_A, "C1! - - - - - C2 ~C1 - - Eb1 - - C1 - Bb1?"],
  [RIFF_B, "C1! - - - - - C2 ~C1 - - G1! - - ~F1 - ~Eb1"],
  [RIFF_C, "C1! - - - - - C2 ~C1 - - G1! - - - - ."],
  [RIFF_CREAK, "C1! - - - - . C1! - - - - - - - - ."],
  [RIFF_LONG, "C1! - - - - - - - - - - - . . . ."],
  [RIFF_LOW, "C1! - - - - - - - - - Eb1 - - ~F1 - ~Eb1"],
  [RIFF_UP, "C1! - - - - - Eb1 - - - ~F1 - - ~G1 - ~Bb1"],
  [RIFF_DOWN, "C1! - - - - - Bb1 ~C1 - - G1! - - ~F1 - ~Eb1"],
  [RIFF_TOP, "C1! - - - - - Eb1 ~C1 - - G1! - - - - ."],
  [RIFF_OVER, "C1! - - - - - F1 - - - ~G1 - - ~Bb1 - ~C2"],
  [BACK_B, "C1! Eb1 - F1 - - ~F#1! - - - C2 ~C1 - - - ."],
  [BACK_A, "C1! Bb1 - ~C1 - - Eb1 - - - C2 ~C1 - - - ."],
  [BACK_C, "C1! Eb1 - F1 - - F#1! - - - - - - - - ."],
  [BACK_CREAK, "C1! Eb1 - F1 - . F#1! - - - - - - - - ."],
  [BACK_LONG, "F#1! - - - - - - - - - C2 ~C1 - - Eb1 -"],
  [BACK_HIT, "C1! . . . . . F#1! - - - C2 ~C1 - - - ."],
  [BACK_GAP, "C1! . . . . . F#1! - - - - - - - - ."],
  [AB_B, "Ab1! - - - - - ~F#1! - - - C2 ~Ab1 - - - ."],
  [AB_A, "Ab1! - - - - - Eb1 - - - C2 ~Ab1 - - - ."],
  [BB_B, "Bb1! - - - - - ~F#1! - - - C2 ~Bb1 - - - ."],
  [BB_A, "Bb1! - - - - - F1 - - - D2 ~Bb1 - - - ."],
  [BB_REPLY, "Bb1! - - - - - F1 - . . . . . . . ."],
  [D_B, "D1! - - - - - ~F#1! - - - D2 ~D1 - - - ."],
  [D_A, "D1! - - - - - F#1! - - - C2 ~D1 - - - ."],
  [D_END, "D1! - - - - - . . . . . . . . . ."],
]);

const FLOOR_SETTLING = new Map<string, number>([...SETTLING, [RIFF_CREAK, 6], [BACK_CREAK, 6], [D_END, 0]]);

const riffs = {
  a: [RIFF_A, RIFF_B, RIFF_A, RIFF_C, RIFF_A, RIFF_B, RIFF_A, RIFF_CREAK],
  b: [RIFF_A, RIFF_B, RIFF_LONG, RIFF_B, RIFF_A, RIFF_B, RIFF_A, RIFF_CREAK],
  answer: [RIFF_A, RIFF_LONG, RIFF_A, RIFF_C, RIFF_A, RIFF_LONG, RIFF_A, RIFF_CREAK],
  low: [RIFF_LOW, RIFF_LOW, RIFF_LOW, RIFF_C, RIFF_A, RIFF_B, RIFF_A, RIFF_CREAK],
  thin: [RIFF_A, RIFF_LOW, RIFF_LONG, RIFF_LOW, RIFF_C, RIFF_LOW, RIFF_LONG, RIFF_CREAK],
  climb: [RIFF_UP, RIFF_DOWN, RIFF_UP, RIFF_TOP, RIFF_DOWN, RIFF_UP, RIFF_OVER, RIFF_CREAK],
  back: [BACK_B, BACK_A, BACK_B, BACK_C, BACK_B, BACK_A, BACK_B, BACK_CREAK],
  backLong: [BACK_LONG, BACK_B, BACK_A, BACK_GAP, BACK_A, BACK_B, BACK_LONG, BACK_CREAK],
} as const;

const LINES: ReadonlyArray<readonly [from: number, bars: readonly string[]]> = [
  [DROP1, riffs.a],
  [DROP1 + 8, riffs.b],
  [DROP1 + 16, riffs.low],
  [DROP1 + 24, riffs.answer],
  [RESUME - 1, [RIFF_CREAK]],
  [RESUME, riffs.a],
  [80, riffs.thin],
  [THICKEST, riffs.climb],
  [CLOSING + 32, [RIFF_A, RIFF_B]],
  [DIFFRACTION, [RIFF_LOW, RIFF_LOW, RIFF_LONG, RIFF_LONG, RIFF_LONG, RIFF_LONG]],
  [DROP2, [BACK_HIT, ...riffs.back.slice(1)]],
  [DROP2 + 8, riffs.backLong],
  [BRANCHES, [AB_B, AB_A, BB_B, BB_A, BACK_B, BACK_A, BACK_B, BACK_CREAK]],
  [BRANCHES + 8, [AB_B, AB_A, BB_B, BB_REPLY, D_B, D_A, D_B, D_END]],
  [ANTIPODE, [BACK_B, BACK_A, BACK_A, "C1! . . . . . . . . . . . . . . ."]],
];

const lineBars: ReadonlyArray<readonly [bar: number, pattern: string]> = LINES.flatMap(([from, bars]) =>
  bars.map((pattern, index) => [from + index, pattern] as const),
);

const marked = (list: readonly Note[], bar: number, place: number | undefined): Note[] =>
  place === undefined ? [...list] : list.map((note) => (Math.abs(note.step - at(bar, place)) < 0.01 ? { ...note, tag: "settle" } : note));

const cutAtFill = (note: Note): boolean => !inHole(note) && (!fillBars.has(barOf(note)) || note.step - at(barOf(note)) < 8);

const stopped = (note: Note): Note => (holes.has(barOf(note)) && note.step - at(barOf(note)) < 0.5 ? { ...note, len: 1.4 } : note);

const joined = (list: readonly Note[]): Note[] =>
  list.map((note, index) => {
    const next = list[index + 1];
    const barEnd = at(barOf(note) + 1) - 0.35;
    const end = next !== undefined && next.glide === true && next.step - (note.step + note.len) < 0.7 ? next.step : note.step + note.len * 0.95;
    return { ...note, len: Math.min(end, barEnd) - note.step };
  });

const SLOW_TURNS = new Map<number, ReadonlyArray<readonly [step: number, len: number, midi: number]>>([
  [CLOSING + 2, [[12, 1.9, 36]]],
  [CLOSING + 3, [[10, 3.6, 29], [14, 1.65, 27]]],
  [CLOSING + 6, [[12, 1.9, 36]]],
]);

const pulled = (bar: number): Note[] => {
  const gap = coreGap(bar);
  const turns = SLOW_TURNS.get(bar) ?? [];
  const end = (turns[0]?.[0] ?? 14.75) - 0.35;
  return [
    { step: at(bar), len: bar === CLOSING ? 1.4 : gap - 0.35, midi: 24, vel: 1 },
    fine<Note>({ step: at(bar) + gap, len: end - gap, midi: 24, vel: 0.8 + (0.2 * (bar - CLOSING)) / 7, ...(bar === CLOSING ? { tag: "settle" } : {}) }),
    ...turns.map(([step, len, midi]): Note => ({ step: at(bar, step), len, midi, vel: 0.85 })),
  ];
};

const HELD: Note[] = every(CLOSING, RESUME - 1, pulled);

export const bass: Note[] = byTime(
  joined(
    groove(lineBars.flatMap(([bar, pattern]) => marked(notes(FLOOR.get(pattern) ?? pattern, { bar }), bar, FLOOR_SETTLING.get(pattern))).filter(cutAtFill)),
  ).map(stopped),
  HELD,
);

export const CREAK_BARS: readonly number[] = lineBars
  .filter(([bar, pattern]) => (pattern === RIFF_CREAK || pattern === BACK_CREAK) && !fillBars.has(bar))
  .map(([bar]) => bar);

export const mid: Note[] = byTime(
  groove(lineBars.flatMap(([bar, pattern]) => marked(notes(pattern, { bar, gate: 0.94 }), bar, SETTLING.get(pattern))).filter(cutAtFill)).map(stopped),
  HELD,
).map((note) => ({ ...note, midi: note.midi + 12 }));

export const intro: Note[] = groove(
  every(20, SILENT1 - 1, (bar, index) => notes(pick([RIFF_A, RIFF_B], index), { bar, gate: 0.94 })).map((note) => ({ ...note, midi: note.midi + 12 })),
);

export const drone: Note[] = notes("C1 " + "- ".repeat(SILENT1 * 16 - 1).trim(), { bar: 0 });

export const swell: Note[] = [
  { step: at(SHADOW), len: 40, midi: 24, vel: 0.9, tag: "fall" },
  { step: at(CARDS), len: 16 * 8 - 1, midi: 24, vel: 0.5 },
  { step: at(128), len: 16 * 8 - 1, midi: 24, vel: 0.62 },
  { step: at(CORE), len: 16 * 4 - 1, midi: 30, vel: 0.8 },
  { step: at(140), len: 16 * 2.9, midi: 30, vel: 1, tag: "rise" },
  { step: at(RETURN), len: 40, midi: 24, vel: 1, tag: "fall" },
];

export const pulse: Hit[] = [
  ...every(SHADOW + 1, CARDS, (bar) => hits("X...............", { bar, vel: 0.55 })),
  ...every(142, DROP2, (bar) => hits("X...............", { bar, vel: 0.6 })),
];

const FS5 = 78;

const lone = (degree: number, vel: number): Note[] => {
  const bar = Math.floor(degree);
  return [{ step: at(bar, Math.round((degree - bar) * 16)), len: 24, midi: FS5, vel, tag: "settle" }];
};

export const ping: Note[] = byTime(
  lone(110.7, 0.85),
  lone(116.5, 0.6),
  lone(124.4, 0.85),
  groove(
    [128, 130, 132].flatMap((bar, index) =>
      [0, 6, 10, 13, 15].map((step, order) => ({
        step: at(bar, step),
        len: order === 0 ? 5 : 1.8,
        midi: FS5,
        vel: 0.42 + index * 0.08 + (order === 0 ? 0.12 : 0),
        tag: "riff",
      })),
    ),
  ),
  lone(135.0, 0.95),
);

export type Branch = "df" | "bc" | "ab";

const BRANCH_NOTE: Record<Branch, number> = { df: 78, bc: 72, ab: 74 };
const THIRD = 75;

export const focus: Note[] = every(CORE, DROP2, (bar, index) => {
  const gap = DROP2 - bar;
  const vel = 0.5 + 0.055 * index;
  return (["df", "bc", "ab"] as const).flatMap((name, order): Note[] => {
    const step = order * gap;
    return step >= 16 ? [] : [{ step: at(bar, step), len: Math.min(4, gap), midi: BRANCH_NOTE[name], vel: order === 0 ? vel + 0.08 : vel, tag: name }];
  });
});

const LATE_RIFF = {
  ab: [[0, 68], [1, 72], [3, 74], [6, 78], [10, 84]],
  bb: [[0, 70], [1, 72], [3, 74], [6, 78], [10, 86]],
  c: [[0, 72], [1, 74], [3, 72], [6, 78], [10, 84]],
  d: [[0, 74], [1, 72], [3, 74], [6, 78], [10, 86]],
} as const;

const GROUND: ReadonlyArray<keyof typeof LATE_RIFF> = ["ab", "ab", "bb", "bb", "c", "c", "c", "c", "ab", "ab", "bb", "bb", "d", "d", "d", "d"];

export const lateRiff: Note[] = every(BRANCHES + 1, ANTIPODE - 1, (bar) =>
  bar === BRANCHES + 7
    ? []
    : LATE_RIFF[GROUND[bar - BRANCHES] ?? "c"].map(([step, midi], order): Note => ({
        step: at(bar, step + branchShift(bar)),
        len: 3,
        midi,
        vel: order === 0 || order === 3 ? 0.95 : 0.8,
        tag: "ab",
      })),
).filter((note) => note.step < at(ANTIPODE - 1));

export const branches: Note[] = every(DROP2, ANTIPODE + 1, (bar, index) => {
  if (bar > BRANCHES && bar < ANTIPODE && index % 8 !== 7) return [];
  if (fillBars.has(bar) || (index % 2 === 1 && bar < BRANCHES && index % 8 !== 7)) return [];
  const gap = gapAt(bar);
  const told = index % 8 === 7;
  const last = told ? THIRD : BRANCH_NOTE.ab;
  const list: Note[] = [{ step: at(bar), len: 3, midi: BRANCH_NOTE.df, vel: index === 0 ? 1 : 0.8, tag: "df" }];
  if (bar === BRANCHES) return [...list, { step: at(bar), len: 3, midi: BRANCH_NOTE.ab, vel: 0.8, tag: "ab" }];
  if (bar === DROP2) {
    list.push({ step: at(bar), len: 3, midi: BRANCH_NOTE.bc, vel: 1, tag: "bc" }, { step: at(bar), len: 3, midi: last, vel: 1, tag: "ab" });
  } else {
    if (gap.bc !== undefined) list.push(fine({ step: at(bar) + Math.max(0, gap.bc), len: 3, midi: BRANCH_NOTE.bc, vel: 0.75, tag: "bc" }));
    if (gap.ab !== undefined) list.push(fine({ step: at(bar) + Math.max(0, gap.ab), len: 3, midi: last, vel: 0.72, tag: "ab" }));
  }
  return list;
});

export const converge: Note[] = [
  ...every(ANTIPODE, RETURN, (bar, index) => {
    const count = [4, 6, 8, 16][index] ?? 4;
    return Array.from({ length: count }, (_, order): Note =>
      fine({
        step: at(bar) + (order * 16) / count,
        len: 1.5,
        midi: pick([72, 74, 78, 84], order),
        vel: 0.45 + 0.12 * index,
        tag: String(order % 2 === 0 ? -1 : 1),
      }),
    );
  }),
  { step: at(RETURN), len: 24, midi: 78, vel: 1, tag: "0" },
  { step: at(RETURN), len: 24, midi: 72, vel: 1, tag: "0" },
  { step: at(RETURN), len: 24, midi: 74, vel: 0.9, tag: "0" },
];

const OPEN1 = ["C3", "G3", "D4"] as const;
const OPEN2 = ["C3", "A3", "D4"] as const;

const chord = (bar: number, bars: number, names: readonly [string, string, string]): Note[] => [
  ...notes(names[0] + "+" + names[1] + " " + "- ".repeat(bars * 16 - 2).trim(), { bar, vel: 0.65 }),
  ...notes(names[2] + " " + "- ".repeat((bars - 1) * 16 - 2).trim(), { bar, vel: 0.65 }),
  ...((THIRDS as readonly number[]).includes(bar + bars - 1) ? [{ step: at(bar + bars - 1), len: 14, midi: 63, vel: 0.85 }] : []),
];

const PHRASES: ReadonlyArray<readonly [bar: number, bars: number, names: readonly [string, string, string]]> = [
  [8, 8, OPEN1],
  [16, 8, OPEN1],
  [24, 5, OPEN1],
  ...[32, 40, 48, 56, 64, 72, 80, 88].map((bar) => [bar, 8, OPEN1] as const),
  [96, 8, OPEN1],
  ...[144, 152].map((bar) => [bar, 8, OPEN2] as const),
  [164, 4, OPEN2],
];

const held = (names: string, bar: number, bars: number, vel: number): Note[] => notes(names + " " + "- ".repeat(bars * 16 - 2).trim(), { bar, vel });

export const pad: Note[] = [
  ...PHRASES.flatMap(([bar, bars, names]) => chord(bar, bars, names)),
  ...held("C3+Ab3+D4", BRANCHES, 4, 0.65),
  ...held("C3+Ab3+D4", BRANCHES + 8, 4, 0.65),
  ...held("C3+A3+D4", BRANCHES + 12, 4, 0.65),
  ...held("C3+A3", CARDS, 16, 0.7),
  ...held("D4", 128, 8, 0.6),
  ...held("A3+C4+D4", CORE, 7, 0.75),
  ...held("C3+A3+D4", ANTIPODE, 3, 0.7),
];

export const third: Note[] = THIRDS.map((bar) => ({
  step: at(bar),
  len: 14,
  midi: 75,
  vel: 0.8,
  tag: "settle",
}));

export const ASKS = [
  { at: at(12, 8), unit: 1 },
  { at: at(114, 4), unit: 1.5 },
  { at: at(182), unit: 2 },
] as const;

const asked = ASKS.map(({ at: step, unit }) => ask(step, 67, { unit, vel: 0.9, hold: 5 }));

export const question: Note[] = asked.flatMap((one) => one.notes);

export const writing: Hit[] = byTime(
  HOLES.map(({ bar }) => ({ step: at(bar, 1.5), vel: bar === CLOSING ? 0.53 : 0.9, tag: "hole", free: true })),
  asked.map(({ stroke }) => stroke),
);

export const voiceSteps = { ask: at(29, 12), shadowAsk: at(106), others: at(142, 4) } as const;

export const voice: Hit[] = [
  { step: voiceSteps.ask, vel: 1, tag: "Did you hear creaking or other noises?" },
  { step: voiceSteps.shadowAsk, vel: 1, tag: "Did you hear creaking or other noises?" },
  { step: voiceSteps.others, vel: 1, tag: "or other noises?" },
];

export const calls: Hit[] = [
  { step: at(39), vel: 1, tag: "creaking" },
  { step: at(71), vel: 1, tag: "creaking" },
  { step: at(95), vel: 1, tag: "creaking" },
  { step: at(151), vel: 1, tag: "other noises" },
  { step: at(167), vel: 1, tag: "other noises" },
];

const creakRandom = random("creak");

export const creak: Hit[] = CREAK_BARS.map((bar) => ({ step: at(bar, 6), vel: 0.9, tag: String(creakRandom.int(0, 2)) }));

export const shadowCreak: Hit[] = [
  { step: at(108, 4), vel: 0.9, tag: "door" },
  { step: at(109, 10), vel: 0.6, tag: "tick" },
  { step: at(112, 10), vel: 0.7, tag: "front" },
  { step: at(118), vel: 0.6, tag: "cathedral" },
];
