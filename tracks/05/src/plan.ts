import { fileURLToPath } from "node:url";
import { barsOf, createGrid, midi, sample, sectionOf, sections, type Section, type Stereo } from "../../../common/src/index.ts";

export const BPM = 172;
export const TAIL_SEC = 5;

export const PLAN = sections([
  ["night", 16],
  ["approach", 8],
  ["A1", 24],
  ["B1", 16],
  ["A2", 24],
  ["B2", 16],
  ["A3", 24],
  ["B3", 16],
  ["A4", 24],
  ["eighth", 8],
]);

export const GRID = createGrid(BPM, barsOf(PLAN), TAIL_SEC);

const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));
export const asset = (path: string): Stereo => sample(ASSETS + path);

export type Pass = Section & {
  index: number;
  backward: boolean;
  tonic: number;
  awayDb: number;
  darkHz: number;
  wetDb: number;
  cut: number;
};

const NAMES = ["A1", "B1", "A2", "B2", "A3", "B3", "A4"] as const;

const LAST_FROM_BEHIND = { awayDb: -7.7, darkHz: 4200, wetDb: -5.5 };

export const PASSES: readonly Pass[] = NAMES.map((name, index) => ({
  ...sectionOf(PLAN, name),
  index,
  backward: index % 2 === 1,
  tonic: midi("G4") - 3 * index,
  awayDb: -2.2 * index,
  darkHz: 7200 * 0.72 ** index,
  wetDb: -11 + 2.1 * index,
  cut: 16 / 2 ** index,
  ...(name === "B3" ? LAST_FROM_BEHIND : {}),
}));

export const passNamed = (name: (typeof NAMES)[number]): Pass => {
  const found = PASSES.find((pass) => pass.name === name);
  if (found === undefined) throw new Error("通過がありません: " + name);
  return found;
};

export const TRACK = 5;
export const DROPS = [sectionOf(PLAN, "A1").bar, sectionOf(PLAN, "A3").bar] as const;
export const APPROACH = sectionOf(PLAN, "approach").bar;
export const EIGHTH = sectionOf(PLAN, "eighth").bar;
export const END = barsOf(PLAN);
