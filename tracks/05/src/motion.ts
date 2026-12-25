import { db, lerp, type Grid } from "../../../common/src/index.ts";

export type Move = readonly [step: number, value: number];

const between = (from: number, to: number, amount: number, kind: "line" | "log"): number =>
  kind === "log" ? from * (to / from) ** amount : lerp(from, to, amount);

export const ride = (grid: Grid, moves: readonly Move[], kind: "line" | "log" = "line"): Float32Array => {
  const out = new Float32Array(grid.length);
  const points = moves.map(([step, value]) => ({ at: grid.sample(step), value }));
  const first = points[0];
  if (first === undefined) return out;
  let next = 0;
  for (let index = 0; index < out.length; index += 1) {
    while (next < points.length && points[next]!.at <= index) next += 1;
    const before = points[next - 1] ?? first;
    const after = points[next] ?? before;
    const span = after.at - before.at;
    out[index] = span <= 0 ? before.value : between(before.value, after.value, (index - before.at) / span, kind);
  }
  return out;
};

export const rideDb = (grid: Grid, moves: readonly Move[]): Float32Array => {
  const out = ride(grid, moves);
  for (let index = 0; index < out.length; index += 1) out[index] = db(out[index]!);
  return out;
};
