import { at, barsOf, createGrid, sectionOf, sections } from "../../../common/src/index.ts";

export const BPM = 173;
export const TAIL_SEC = 6;

export const plan = sections([
  ["intro", 16],
  ["beat", 16],
  ["build1", 8],
  ["slip1", 4],
  ["stickA1", 20],
  ["stickA2", 24],
  ["break", 16],
  ["build2", 16],
  ["slip2", 4],
  ["stickB1", 28],
  ["build3", 8],
  ["stickB2", 24],
  ["outro", 16],
]);

export const grid = createGrid(BPM, barsOf(plan), TAIL_SEC);

export const barOf = (name: string): number => sectionOf(plan, name).bar;
export const endOf = (name: string): number => sectionOf(plan, name).bar + sectionOf(plan, name).bars;

export const FIRST_SLIP = at(40);
export const SECOND_SLIP = at(120);
export const FIRST_STOP = 52;
export const SECOND_STOP = 56;
