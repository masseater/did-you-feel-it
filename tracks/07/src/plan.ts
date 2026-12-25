import { barsOf, createGrid, sections, swing, type Hit, type Note } from "../../../common/src/index.ts";

export const BPM = 174;
export const TAIL_SEC = 1.5;
export const SWING = 59;

export const plan = sections([
  ["epicentre", 16],
  ["approach", 16],
  ["drop 1", 32],
  ["echo closing", 34],
  ["diffraction", 6],
  ["shadow", 16],
  ["cards", 16],
  ["inner core", 8],
  ["drop 2 caustic", 16],
  ["drop 2 branches", 16],
  ["antipode", 4],
  ["return", 4],
]);

export const grid = createGrid(BPM, barsOf(plan), TAIL_SEC);

export const groove = <T extends Hit | Note>(events: readonly T[]): T[] =>
  swing(events, SWING).map((event, index) => (event.step === events[index]?.step ? event : { ...event, free: true }));
