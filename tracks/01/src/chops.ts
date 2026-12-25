import { at, byTime, type Hit } from "../../../common/src/index.ts";
import { kick, snare } from "./beats.ts";
import { cutHits, cutsOf, type Cut } from "./drums.ts";
import { loosening, outsideHoles, waiting, WINDOW } from "./form.ts";

const written = (text: string): Cut[] =>
  text.split("|").flatMap((bar, index) =>
    bar
      .trim()
      .split(/\s+/u)
      .flatMap((token, step) => {
        if (token === ".") return [];
        const [slice, pitch] = token.split("@");
        return [{ step: at(index, step), slice: Number(slice), ...(pitch === undefined ? {} : { pitch: Number(pitch) }) }];
      }),
  );

const playable = (hits: Hit[]): Hit[] =>
  outsideHoles(hits).filter((hit) => {
    const bar = Math.floor(hit.step / 16);
    return !loosening(bar) && !waiting(bar);
  });

const lay = (from: number, to: number, cycle: ReadonlyArray<readonly Cut[]>, bars: number, vel: number): Hit[] => {
  const out: Hit[] = [];
  for (let bar = from, turn = 0; bar < to; bar += bars, turn += 1) {
    out.push(...cutHits(cycle[turn % cycle.length]!, bar, vel).filter((hit) => hit.step < at(to)));
  }
  return out;
};

const FUNKY = [cutsOf("funky", [0, 1]), cutsOf("funky", [0, 1]), cutsOf("funky", [1, 1]), cutsOf("funky", [0, 1])];

const AMEN = [
  cutsOf("amen", [0, 1, 0, 3]),
  written(
    "0 1 2 3 4 . 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 . 22 23 24 25 26 27 28 29 30 31 | 32 . 34 . 36 . 38 39 40 41 42 . 44 45 46 . | 0 . 2 . 4 . 0 7 10 11 26 27 12 . 28@2 28@-2",
  ),
  cutsOf("amen", [0, 1, 2, 3]),
  written(
    "0 1 2 3 4 . 6 7 8 9 10 11 12 13 14 15 | 0 . 0 . 4 . 22 23 26 . 26 27 12 13 14 15 | 32 33 34 . 36 . 38 39 40 41 42 . 44 45 46 . | 48 49 50 51 52 . 54 55 0@3 . 2@3 . 12 . 14 15",
  ),
];

const THINK = [cutsOf("think", [0])];

export const breakTop: Hit[] = playable(byTime(lay(40, 54, FUNKY, 2, 0.7), lay(64, 94, FUNKY, 2, 1), lay(112, 126, FUNKY, 2, 0.75)));
export const breakThink: Hit[] = playable(
  byTime(lay(80, 94, THINK, 1, 0.8), lay(96, 112, THINK, 1, 1), lay(192, WINDOW.from, THINK, 1, 1), lay(WINDOW.to, 222, THINK, 1, 1), lay(224, 232, THINK, 1, 0.7)),
);
export const breakAmen: Hit[] = playable(byTime(lay(160, 190, AMEN, 4, 1), lay(192, WINDOW.from, AMEN, 4, 0.8), lay(WINDOW.to, 222, AMEN, 4, 1)));

const BARE = [
  cutsOf("amen", [0, 1, 2, 3]),
  written(
    "0 1 2 3 4 . 6 7 8 9 10 11 12 13 14 15 | 16 17 18 19 20 . 22 23 24 25 26 27 28 29 30 31 | 32 . 34 . 36 . 38 39 40 41 42 . 44 45 46 . | 48 49 50 51 52 . 54 55 28 . 30 . 28 . 28 28",
  ),
];

export const breakBare: Hit[] = lay(WINDOW.from, WINDOW.to, BARE, 4, 1);

const LAST = [
  written(
    "0 . 0 . 4 . 28@2 . 10 . 10 11 12 . 28@2 28@4 | 16 . 18 . 20 . 22 23 26 . 26 27 28 . 28@3 . | 0 . 2 . 4 . 28@3 7 10 11 26 27 12 . 28@2 28@-2 | 48 49 50 51 52 . 54 55 28 . 28@2 . 28@3 28@3 28@5 28@5",
  ),
  written("0 . 0 0 4 . 28@3 . 10 . 10 11 12 . 28@3 28@5 | 16 17 18 19 20 . 28 . 28@1 . 28@2 28@2 28@3 28@3 28@5 28@7"),
];

const struck = new Set([...kick, ...snare].map(({ step }) => step));

export const breakLast: Hit[] = lay(WINDOW.to, 222, LAST, 4, 1).map((hit) => (struck.has(hit.step) ? { ...hit, vel: 0.8 } : hit));

const NEARING = [
  ". . . . . . . . . . . . 12 . . .",
  ". . . . . . . . . . 10 . 12 . . .",
  ". . . . 4 . . . . . 10 . 12 . . .",
  ". . . . 4 . . 7 . . 10 11 12 . . 15",
  "0 . 2 . 4 . . 7 . . 10 11 12 . . .",
  "0 . 2 . 4 . . 7 . 9 10 11 12 . . 15",
  "0 . 2 . 4 . 6 7 . 9 10 11 12 . 14 15",
  "16 . 18 . 20 . 22 23 . 25 26 27 28 . 30 31",
  "0 1 2 3 4 . 6 7 8 9 10 11 12 13 14 15",
  "16 17 18 19 20 . 22 23 24 25 26 27 28 29 30 31",
  "0 1 2 3 4 . 6 7 8 9 10 11 12 . . .",
] as const;

export const FAR = { from: 140, to: 140 + NEARING.length } as const;

export const breakFar: Hit[] = NEARING.flatMap((text, index) => cutHits(written(text), FAR.from + index, 0.55 + (0.45 * index) / (NEARING.length - 1)));
