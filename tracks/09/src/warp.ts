import { STEPS_PER_BAR } from "../../../common/src/index.ts";

export const CYCLE_BARS = 12;
export const CYCLE_STEPS = CYCLE_BARS * STEPS_PER_BAR;

export type Sway = (turn: number) => number;

export const breath = (low: number, high: number): Sway => (turn) => low + (high - low) * 0.5 * (1 - Math.cos(2 * Math.PI * turn));
export const steadyAt = (value: number): Sway => () => value;
export const switching = (values: readonly number[]): Sway => (turn) => values[Math.min(values.length - 1, Math.floor(turn * values.length))]!;

export const createWarp = (sways: readonly Sway[]) => {
  const swayAt = (step: number): number => {
    const cycle = Math.min(sways.length - 1, Math.max(0, Math.floor(step / CYCLE_STEPS)));
    return sways[cycle]!((step - cycle * CYCLE_STEPS) / CYCLE_STEPS);
  };

  const move = (step: number): number => {
    const beat = Math.floor(step / 4) * 4;
    const inside = step - beat;
    if (inside === 0) return step;
    const sway = swayAt(beat + 0.001);
    const first = 1 + sway / 3;
    const third = 3 - sway / 3;
    if (inside <= 1) return beat + inside * first;
    if (inside <= 2) return beat + first + (inside - 1) * (2 - first);
    if (inside <= 3) return beat + 2 + (inside - 2) * (third - 2);
    return beat + third + (inside - 3) * (4 - third);
  };

  const bend = <T extends { step: number; len?: number; tag?: string }>(events: readonly T[]): T[] =>
    events.map((event) => {
      if (event.tag === "loosen" || event.tag === "knock") return event;
      const step = move(event.step);
      return {
        ...event,
        step,
        ...(event.len === undefined ? {} : { len: move(event.step + event.len) - step }),
        ...(step === event.step ? {} : { free: true }),
      };
    });

  return { swayAt, move, bend };
};
