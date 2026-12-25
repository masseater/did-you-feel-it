import { at, barsOf, createGrid, hush, sections, type Grid, type Hit, type Note } from "../../../common/src/index.ts";

export const TRACK = 3;
export const BPM = 174.6;

const UNTIL = Number(process.env["UNTIL_BAR"] ?? Number.POSITIVE_INFINITY);

export const PLAN = sections([
  ["静かな星", 16],
  ["前触れ", 16],
  ["落ち1 前半", 32],
  ["落ち1 後半", 32],
  ["磁場のねじれ", 24],
  ["閃光", 16],
  ["尾", 32],
  ["頂点", 16],
  ["回復", 16],
]).filter((section) => section.bar < UNTIL);

export const TAIL_SEC = 6;
export const BARS = barsOf(PLAN);
export const GRID = createGrid(BPM, BARS, TAIL_SEC);

export const TURN = 88;
export const QUARTER_TURN = 22;
export const DROP = at(32);
export const FLARE = at(120);

export const FLASHES = Array.from({ length: 36 }, (_, index) => DROP + (index - 5) * TURN).filter((step) => step >= 0 && step < at(200));

export const sec = (steps: number): number => GRID.sec(steps);

export const DROPS = [32, 120, 168] as const;
export const FILLS = [
  { to: 29, unit: 2 },
  { to: 48, unit: 0.5 },
  { to: 64, unit: 1 },
  { to: 80, unit: 1 },
  { to: 88, unit: 0.5 },
  { to: 96, unit: 1 },
  { to: 136, unit: 1 },
  { to: 152, unit: 0.5 },
  { to: 167, unit: 2 },
  { to: 184, unit: 1 },
] as const;

type Hole = { bar: number; from: number; until: number };

export const HOLES: readonly Hole[] = [
  { bar: 32, from: 1.5, until: 4 },
  { bar: 48, from: 1.5, until: 4 },
  { bar: 64, from: 1.5, until: 4 },
  { bar: 80, from: 1.5, until: 4 },
  { bar: 120, from: 2.2, until: 8 },
  { bar: 136, from: 1.5, until: 4 },
  { bar: 152, from: 1.5, until: 4 },
  { bar: 168, from: 1.5, until: 4 },
  { bar: 184, from: 2, until: 16 },
];

const WAITS: readonly Hole[] = DROPS.map((bar) => ({ bar: bar - 1, from: 3, until: 16 }));

export const stillness = (grid: Grid): Float32Array => {
  const out = new Float32Array(grid.length).fill(1);
  for (const { bar, from, until } of [...HOLES, ...WAITS]) {
    const gain = hush(grid, [bar], { from, until });
    for (let index = 0; index < out.length; index += 1) out[index]! *= gain[index]!;
  }
  return out;
};

export const still = <T extends Hit | Note>(events: readonly T[]): T[] =>
  events.flatMap((event) => {
    if (event.step >= at(BARS)) return [];
    let kept: T = event;
    for (const { bar, from, until } of [...HOLES, ...WAITS]) {
      const start = at(bar, from);
      if (kept.step >= start - 0.01 && kept.step < at(bar, until) - 0.01) return [];
      if ("len" in kept && kept.step < start && kept.step + kept.len > start) kept = { ...kept, len: start - kept.step };
    }
    return [kept];
  });
