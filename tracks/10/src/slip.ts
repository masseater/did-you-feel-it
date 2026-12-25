import data from "./data/slips.json" with { type: "json" };
import { SR } from "../../../common/src/index.ts";
import { FIRST_SLIP, FIRST_STOP, grid, SECOND_SLIP, SECOND_STOP } from "./plan.ts";

type Slip = { semitones: number; start: number; stop: number; offsets: readonly number[] };

const shape = (name: "slip1" | "slip2", semitones: number): readonly number[] => {
  const pitches = data[name].ridge.map((point) => 12 * Math.log2(point[1]!));
  const middle = pitches.map((_, index) => {
    const near = pitches.slice(Math.max(0, index - 3), index + 4).toSorted((first, second) => first - second);
    return near[Math.floor(near.length / 2)]!;
  });
  const smooth = middle.map((_, index) => {
    let total = 0;
    let weight = 0;
    for (let reach = -8; reach <= 8; reach += 1) {
      const value = middle[Math.max(0, Math.min(middle.length - 1, index + reach))]!;
      const amount = Math.exp(-0.5 * (reach / 3.2) ** 2);
      total += value * amount;
      weight += amount;
    }
    return total / weight;
  });
  const first = smooth[0]!;
  const settled = smooth.slice(-Math.round(smooth.length * 0.14)).toSorted((one, two) => one - two);
  const last = settled[Math.floor(settled.length / 2)]!;
  const landing = Math.round(smooth.length * 0.1);
  return smooth.map((value, index) => {
    const height = ((value - last) / (first - last)) * semitones;
    const left = smooth.length - 1 - index;
    return left < landing ? height * (left / landing) : height;
  });
};

export const SLIPS = {
  first: { semitones: 27, start: FIRST_SLIP, stop: FIRST_STOP, offsets: shape("slip1", 27) },
  second: { semitones: 20, start: SECOND_SLIP, stop: SECOND_STOP, offsets: shape("slip2", 20) },
} satisfies Record<string, Slip>;

export const slipAt = (slip: Slip, step: number): number => {
  const place = ((step - slip.start) / slip.stop) * (slip.offsets.length - 1);
  if (place <= 0) return slip.semitones;
  if (place >= slip.offsets.length - 1) return 0;
  const whole = Math.floor(place);
  return slip.offsets[whole]! + (slip.offsets[whole + 1]! - slip.offsets[whole]!) * (place - whole);
};

export const slipCurve = (slip: Slip, length: number): Float32Array => {
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) out[index] = slipAt(slip, slip.start + index / SR / grid.stepSec);
  return out;
};
