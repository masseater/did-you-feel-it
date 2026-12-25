import { at, random, varispeed } from "../../../common/src/index.ts";
import { APPROACH, asset, BPM, GRID, passNamed } from "./plan.ts";
import { aligned } from "./onset.ts";
import { HOLES } from "./stops.ts";
import { bar, type Break, type Cut, type Drum, type Mark } from "./slicer.ts";

const RECORDED_BPM = 140;

const MARKS: ReadonlyArray<readonly [Drum, string]> = [
  ["kick", "A0 A2 Aa Ab B0 B2 Ba Bb C0 C2 Ca D2 D3 Da"],
  ["snare", "A4 Ac B4 Bc C4 Ce D4 De"],
  ["ghost", "A7 A9 Af B7 B9 Bf C7 C9 D1 D7 D9"],
  ["ride", "A6 A8 Ae B6 B8 Be C6 C8 Cc D0 D6 D8 Dc"],
  ["crash", "Da"],
];

const LEVEL: Record<Drum, number> = { kick: 1, snare: 1, ghost: 0.5, ride: 0.5, crash: 0.9 };
const SOFTER = new Map([["Aa", 0.8], ["Ba", 0.8], ["A2", 0.9], ["B2", 0.9], ["C2", 0.9], ["D2", 0.85]]);

export const slotOf = (name: string): number =>
  "ABCD".indexOf(name.charAt(0)) * 16 + Number.parseInt(name.charAt(1), 16);

const marks: Mark[] = MARKS.flatMap(([drum, names]) =>
  names.split(" ").map((name) => ({ slot: slotOf(name), drum, vel: SOFTER.get(name) ?? LEVEL[drum] })),
);

export const amenMarks = marks;

const LATE_MS = "A7 7 B7 7 B9 8 Bf 4 C7 5 C9 9 D1 7 D7 3 D9 3 Bb 4 D3 4";
const EARLY_MS = "A4 -4 B4 -3 Aa -4 Ca -4 Ac -4 Bc -2 C0 -3 C2 -3 C4 -6 Ce -7";
const earlier = new Map<number, number>();
[LATE_MS, EARLY_MS].join(" ").split(" ").forEach((word, index, words) => {
  if (index % 2 === 0) earlier.set(slotOf(word), Number(words[index + 1]));
});

let read: Break | undefined;
export const recorded = (): Break => {
  read ??= { audio: varispeed(asset("breaks/amen.flac"), BPM / RECORDED_BPM), step: GRID.stepSec * 48000, marks };
  return read;
};

let held: Break | undefined;
export const amen = (): Break => {
  held ??= aligned(recorded(), earlier);
  return held;
};

export const marksOnly: Break = {
  audio: { left: new Float32Array(Math.round(64 * GRID.stepSec * 48000)), right: new Float32Array(0) },
  step: GRID.stepSec * 48000,
  marks,
};

const TAKES: Record<string, string> = {
  K: "A0 A2 B0 B2 C0 C2",
  k: "Aa Ba",
  d: "Ab Bb",
  c: "Da",
  S: "A4 C4 Ac Bc",
  s: "Ce De",
  g: "A7 B7 C7 D7",
  h: "A9 B9 C9 D9",
  q: "Af Bf D1",
  r: "A6 B6 C6 D6",
  R: "A8 B8 C8 D8 Ae Be",
};

const choice = random("05/takes");

export const letters = (index: number, line: string, extras: Record<string, string> = {}): Cut[] => {
  const tokens: string[] = [];
  let last = "";
  const pattern = [...line.replaceAll(" ", "")];
  for (const letter of pattern) {
    if (letter === "-") {
      const previous = tokens.pop() ?? ".*0";
      const [head = "", size = "1"] = previous.split("*");
      const digits = size.match(/^[\d.]+/u)?.[0] ?? "1";
      tokens.push(head + "*" + String(Number(digits) + 1) + size.slice(digits.length));
      continue;
    }
    if (letter === ".") {
      tokens.push(".*1");
      continue;
    }
    const special = extras[letter];
    if (special !== undefined) {
      const [head = "", ...changes] = special.split(" ");
      tokens.push(head + "*1" + changes.join(""));
      continue;
    }
    const pool = (TAKES[letter] ?? "").split(" ").filter((name) => name !== last);
    if (pool.length === 0) throw new Error("打の種類として読めません: " + letter);
    last = choice.pick(pool);
    tokens.push(last + "*1");
  }
  return bar(index, tokens.join(" "), 1);
};

const lines = (from: number, len: number, rows: readonly string[]): Cut[] =>
  rows.flatMap((row, index) => (row === "" ? [] : bar(from + index, row, len)));

const chopped = (from: number, rows: readonly string[], extras: Record<string, string> = {}): Cut[] =>
  rows.flatMap((row, index) => (row === "" ? [] : letters(from + index, row, extras)));

const times = (token: string, count: number): string => Array.from({ length: count }, () => token).join(" ");

const INTRO = 8;
export const intro: Cut[] = lines(INTRO, 16, ["A0", "B0", "A0", "C0", "A0", "B0", "A0", "D0"]);

export const approach: Cut[] = lines(APPROACH, 16, [
  "",
  "A0",
  "A0*8 A0*8",
  "A0*4 A4*4 A4*2 A4*2 A4*2 A4*2",
  "A0*1 A4*1 A4*1 A4*1 A4*1 A4*1 A4*1 A4*1 A4*1 A4*1 A4*1 A4*1 A4*4/8+0.3",
]);

const A1 = passNamed("A1").bar;
const first: Cut[] = lines(A1, 16, [
  "A0", "B0", "A0", "C0", "A0", "B0", "A0", "D0",
  "C0", "B0", "A0", "D0", "C0", "B0", "A0", "D0",
  "A0", "B0", "C0", "D0", "A0", "B0", "C0", "",
]);

const B1 = passNamed("B1").bar;
const second: Cut[] = lines(B1, 8, [
  "A0 C8", "B0 A8", "A0 D8", "C0 A8!",
  "A0 C8", "D0 B8", "A0 A8", "B0 D8",
  "C0 A8", "A0 D8", "C0 B8", "D0 A8!",
  "A0 C8", "B0 A8", "A0 D8", "",
]);

const A2 = passNamed("A2").bar;
const third: Cut[] = lines(A2, 4, [
  "A0 B4 A8 Ac", "B0 A4 C8 Bc", "A0 D4 B8 Ac", "C0 A4 D8 Dc",
  "B0 C4 A8 Bc", "A0 A4 C8 Ac", "D0 B4 A8 Ac^2", "A0 A4 A4^-3 Dc",
  "A0 C4 D8 Ac", "B0 A4 B8 Bc", "C0 D4 A8 Ac", "A0 A4^3 C8 Cc",
  "A0 B4 A8 Bc", "A0 A4 D8 Ac", "B0 D4 C8 Ac", "A0 A4 A4^-5 Dc",
  "A0 A4 A8 Ac", "A0 B4 .*4 Bc", "A0 A4 A8 .*4", "A0 C4 .*4 Ac",
  "A0 .*4 A8 Ac", "A0 A4 .*4 .*4", "", "",
]);

const B2 = passNamed("B2").bar;
const fourth: Cut[] = lines(B2 + 8, 2, [
  "A0 .*6 A8 .*6",
  "A0 .*2 A4 .*4 A9*2 Ac .*2",
  "A0 .*2 A4 A6 A8 .*2 Ac Ae",
  "A0 A2 A4 .*2 A8 Aa Ac .*2",
  "A0 A2 A4 A6 A8 Aa Ac Ae",
  "A0 A4 A4 A4 A4*1 A4*1 A4*1 A4*1 A4*2/4 A4*2/4",
]);

const HARD: Record<string, string> = {
  F: "A0",
  P: "A4 ^3",
  L: "A4 ^-4",
  T: "A4 ~2",
  B: "A4 !",
  Q: "Ac ^7",
  k: "Ab",
};

const A3 = passNamed("A3").bar;
const fifth: Cut[] = chopped(
  A3,
  [
    "F-K-S-gKRhK-S-rg",
    "K-gKS-rSRhkdS-gS",
    "K-K-S-rgRSkdSrgq",
    "KrKgS-KSRhkdS-PP",
    "K-K-S-rgRSkdS-rq",
    "KgKrS-KgRhK-SgKS",
    "K-rKS-gKRSkdS-Kg",
    "K-K-SPgSK-LgSPPP",
    "c-K-S-gSRhK-SrgS",
    "K-gKS-KgRSkdS-rL",
    "KgK-SrgKRhKSS-gK",
    "K-K-S-PgK-KdSgLL",
    "K-rgS-KSRhkdSrKg",
    "KSK-S-gKRSK-S-rP",
    "K-K-SrgSRhkdS-KS",
    "K-K-S-T-L-T-S-PQ",
    "c-KgS-rKRSkdS-gS",
    "K-K-SrKgRhK-SgrS",
    "KgrKS-gSK-kdSrgP",
    "K-KSS-KgRSKLS-LL",
    "F-K-S-gKRhkdS-rS",
    "KrgKS-KSRSK-SgKg",
    "K-K-SPKLRSkdSPgL",
    "",
  ],
  HARD,
);

const B3 = passNamed("B3").bar;
const sixth: Cut[] = lines(B3, 1, [
  "A0*2 A2*1 A7*1/2 A4*2 A6*1 A7*1/2 A8 A9*1/2 Aa Ab Ac*2 Ae*1/2 Af*1/2",
  "B0*2 B7*1/2 B2 A4*2 A7*1/2 A4*1^3 A8 B9*1/2 Aa*2 Ac*1 Ac*1/2 Af*1/2 A4*1/2",
  "A0*1/2 A0*1 A2*1 A7*1/2 C4*2 C7*1/2 Aa C8 A4*1/2 Aa*1 Ab*1 Ac*2 A4*2/4<-2",
  "A0*2 A2*2 A4*2 A4*2/8+1 A8*1/2 A9*1/2 Aa Ab Ac*2 A4*1^3 A4*1^5",
  "C0*2 C2*1 C7*1/2 A4*1 A4*1/2 A6*1/2 A7 A8*1/2 A4*1 Aa*2 Ac*2 Ae*1/2 A2*1",
  "A0*1 A9*1/2 A2*1 A7*1/2 B4*2 B6*1 B7*1/2 Da*2 A4*1/2 Ab Ac*2 A7*1/2 A4*1/2",
  "B0*2 A4*1/2 B2 A4*2 A7*1/2 A2 A8 A4*1/2 A9*1/2 Ab Bc*2 A4*1/2^3 A4*1/2^-3",
  "A0*16",
  "D9*1/2 A0*1 A2*1 A7*1/2 A4*2 A6*1/2 A7*1/2 A8 A4*1^4 Aa Ab Ac*1 A4*1/2 Ae Af*1/2",
  "A0*1/2 A2*1 A7*1/2 A2*1 A4*1 A7*1/2 A2 A4*1/2 A8*1/2 A9 Aa Ab Ac*2 A4*2/4+2",
  "C0*2 A7*1/2 C2 C4*2 A4*1/2 C9*1/2 C8 A4 Aa*1/2 Ab Ac*1 A4*1^-4 A4*1^-4 A4*1/2",
  "A0*2 A2*2 A4*2 Da*2/2 A4*2/8+2 Aa Ab Ac*2 A4*1/4 A4*1/4^3",
  "B0*1 A7*1/2 B2*1/2 B7 A4*2 A6*1/2 A9*1/2 A8*1/2 A9 Aa*1 Ab*1/2 Ac*2 Ae A4*1/2",
  "A0*1/2 A0 A4*1/2 A2 A4*2 A2*1/2 A7 Da*2 Aa*1/2 A4 Ac*2 A9*1/2 A7*1/2",
  "A0*2 A2*1 A4*1/2 A4*1 A4*1/2 A2 A7*1/2 A8*1/2 A4*1^3 Aa Ab*1/2 Ac*2 A4*1/4 A4*1/4^-3",
  "",
]);

const A4 = passNamed("A4").bar;
const scatter = random("05/grains");
const SKELETON = ["K", ".", "K", "g", "S", ".", "r", "g", "R", "h", "k", "d", "S", ".", "r", "q"] as const;

const grains = (index: number, share: number, drift: number, levelDb: number): Cut[] =>
  SKELETON.flatMap((letter, step): Cut[] => {
    const home = letter === "." ? "A" + ((step + 15) % 16).toString(16) : scatter.pick((TAKES[letter] ?? "A0").split(" "));
    const split = scatter.next() < share;
    const pieces = split ? 4 : 1;
    if (letter === "." && !split) return [];
    return Array.from({ length: pieces }, (_, piece): Cut => ({
      at: index * 16 + step + piece / pieces,
      len: 1 / pieces,
      slot: Math.max(0, slotOf(home) + (split ? (scatter.next() * 0.75 + (piece / pieces) * 0.25) * drift : 0)),
      pitch: split ? Math.round(scatter.range(-2, 2) * drift) : 0,
      repeat: 1,
      rise: 0,
      fall: 0,
      stretch: 1,
      gate: 1,
      db: levelDb - (split && piece > 0 ? 3 + scatter.next() * 4 : 0),
      backward: split && scatter.next() < 0.3 * drift,
    }));
  });

const seventh: Cut[] = Array.from({ length: 21 }, (_, index) => {
  const share = Math.min(1, 0.25 + index / 20);
  const drift = Math.max(0, (index - 6) / 17);
  const level = index < 16 ? 0 : -(index - 15) * 1.6;
  return grains(A4 + index, share, drift, level);
}).flat();

const resumed = (cut: Cut): Cut[] => {
  const crossed = HOLES.find((hole) => cut.at < at(hole.bar, hole.until) && cut.at + cut.len > at(hole.bar, 1.4));
  if (crossed === undefined) return [cut];
  const from = at(crossed.bar, 1.4);
  const until = at(crossed.bar, crossed.until);
  const before = cut.at < from - 0.01 ? [{ ...cut, len: Math.min(cut.len, from - cut.at), repeat: 1 }] : [];
  const left = cut.at + cut.len - until;
  const after =
    left > 0.01 && cut.repeat === 1 && cut.stretch === 1 && !cut.backward
      ? [{ ...cut, at: until, len: left, slot: cut.slot + (until - cut.at) * 2 ** (cut.pitch / 12) }]
      : [];
  return [...before, ...after];
};

export const body: Cut[] = [...first, ...second, ...third, ...fourth, ...fifth, ...sixth, ...seventh].flatMap(resumed);
export const everything: Cut[] = [...intro, ...approach, ...body];
