import { at, barsOf, createGrid, hits, midi, sections, swing, type Hit, type Note } from "../../../common/src/index.ts";

export const BPM = 176;
export const PLAN = sections([
  ["park", 8],
  ["arrive", 8],
  ["whoa", 8],
  ["build", 8],
  ["drop1", 16],
  ["chorus1", 16],
  ["flat", 8],
  ["towers", 8],
  ["fax", 8],
  ["answer", 8],
  ["drop2", 16],
  ["talk", 16],
  ["chorus2", 16],
  ["dub", 16],
  ["finale", 16],
  ["landed", 7],
]);
export const GRID = createGrid(BPM, barsOf(PLAN), 1.5);

export const END = 176;
export const KNOCKED = [32, 96, 160] as const;
export const HOLES = [32, 40, 96, 104, 160, END] as const;
export const FILLED = [28, 56, 120, 136, 168] as const;
export const EMPTIED = 78;
export const holeEnd = (bar: number): number => at(bar, bar === END ? 16 : 4);
export const SUNG_LEAD = 2;
export const SUNG_ALONE = 128;

export type Stop = { from: number; to: number; kept: readonly string[] };
export const STOPS: readonly Stop[] = [
  ...FILLED.map((bar): Stop => ({ from: at(bar - 1), to: at(bar), kept: ["fill", "stage", "hall"] })),
  { from: at(EMPTIED - 2), to: at(EMPTIED), kept: ["stairs", "stairwell", "stage", "hall"] },
  { from: at(SUNG_ALONE), to: at(SUNG_ALONE + 1), kept: ["crowd", "feet", "stage", "hall"] },
];
const SILENCES = [...HOLES.map((bar) => ({ from: at(bar), to: holeEnd(bar) })), ...STOPS];

export const hollow = <T extends { step: number; len?: number }>(events: readonly T[]): T[] =>
  events.flatMap((event) => {
    if (KNOCKED.some((bar) => event.step >= at(bar - 1, 3.9) && event.step < at(bar))) return [];
    const silence = SILENCES.find(({ from, to }) => event.step >= from && event.step < to - 0.05);
    if (silence === undefined) return [event];
    if (event.step > silence.from + 0.5) return [];
    return [event.len !== undefined && event.len > 1.4 ? { ...event, len: 1.4 } : event];
  });

export const cleared = <T extends { step: number }>(events: readonly T[]): T[] =>
  events.filter((event) => event.step < at(11, 7.9) || event.step >= at(12));

const CODES: Record<string, string> = { c: "crouch", s: "scoop", r: "rip", f: "fall", h: "hold", l: "leap" };

export const line = (bar: number, text: string, options: { vel?: number; tag?: string; up?: number } = {}): Note[] =>
  text.split("|").flatMap((part, index) =>
    part
      .trim()
      .split(/\s+/u)
      .filter((token) => token !== "")
      .flatMap((token) => {
        const found = /^([\d.]+):([A-G#b\d+]+)(?:\/([\d.]+))?([a-z]+)?([!?])?$/u.exec(token);
        if (found === null) throw new Error("譜面として読めません: " + token);
        const [, place, names, len, code, accent] = found;
        const tag = code === undefined ? options.tag : (CODES[code] ?? code);
        return (names ?? "").split("+").map((name): Note => ({
          step: at(bar + index, Number(place)),
          len: Number(len ?? "1"),
          midi: midi(name) + (options.up ?? 0),
          vel: Math.min(1, (accent === "!" ? 1 : accent === "?" ? 0.62 : 0.84) * (options.vel ?? 1)),
          ...(tag === undefined ? {} : { tag }),
        }));
      }),
  );

export const groove = <T extends Hit | Note>(events: readonly T[], percent = 56): T[] =>
  swing(events, percent).map((event, index) => (event.step === events[index]!.step ? event : { ...event, free: true }));

export type Ending = "air" | "go" | "none";

const LEAD = "0:A4/1.6c 3:A4/1.6c 6:C#5/3.1s! 10:A4/3 | 0:A4/1.6c 3:A4/1.6c 6:E5/3.1s! 10:C#5/3 | 0:A4/1.6c 3:A4/1.6c 6:G5/3.1s! 10:E5/3";
const SECOND = "0:E4/1.6c 3:E4/1.6c 6:A4/3.1s! 10:E4/3 | 0:F#4/1.6c 3:F#4/1.6c 6:C#5/3.1s! 10:A4/3 | 0:E4/1.6c 3:E4/1.6c 6:E5/3.1s! 10:C#5/3";
const THIRD = "0:A3/1.6c 3:A3/1.6c 6:C#4/3.1s! 10:A3/3 | 0:A3/1.6c 3:A3/1.6c 6:E4/3.1s! 10:C#4/3 | 0:A3/1.6c 3:A3/1.6c 6:G4/3.1s! 10:E4/3";
const LAST: Record<"lead" | "second" | "third", Record<Ending, string>> = {
  lead: { air: "0:A4/1.6c 3:A4/1.6c 10:A5/2l!", go: "0:A4/1.6c 3:A4/1.6c 6:F#5/3.1s! 10:A5/4.4f!", none: "0:A4/1.6c 3:A4/1.6c" },
  second: { air: "0:F#4/1.6c 3:F#4/1.6c 10:F#5/2l!", go: "0:F#4/1.6c 3:F#4/1.6c 6:D5/3.1s! 10:F#5/4.4f!", none: "0:F#4/1.6c 3:F#4/1.6c" },
  third: { air: "0:A3/1.6c 3:A3/1.6c 10:D4/2l!", go: "0:A3/1.6c 3:A3/1.6c 6:A3/3.1s! 10:D4/4.4f!", none: "0:A3/1.6c 3:A3/1.6c" },
};

export const hook = (bar: number, voice: "lead" | "second" | "third", ending: Ending, vel = 1): Note[] =>
  groove(line(bar, { lead: LEAD, second: SECOND, third: THIRD }[voice] + " | " + LAST[voice][ending], { vel }));

const WHOA = [
  "0:E4/7.4settle 8:C#4/3.6 12:E4/3.6 | 0:F#4/7.4settle 8:E4/3.6 12:C#4/3.6 | 0:E4/7.4settle 8:C#4/3.6 12:E4/3.6",
  "0:A4/7.4settle 8:E4/3.6 12:A4/3.6 | 0:A4/7.4settle 8:F#4/3.6 12:E4/3.6 | 0:G4/7.4settle 8:E4/3.6 12:G4/3.6",
] as const;
export const whoa = (bar: number, turn: 0 | 1, ending: Ending, options: { up?: number; vel?: number } = {}): Note[] =>
  line(bar, WHOA[turn] + " | " + (ending === "air" ? "0:F#4/3.6 4:E4/3.6 8:D4/1.8" : "0:F#4/3.6 4:E4/3.6 8:D4/7settle"), options);

export type Chord = "A" | "F#m" | "A7" | "D" | "E" | "G" | "Esus";
const SKANK: Record<Chord, string> = {
  A: "E4+A4+C#5+E5",
  "F#m": "E4+F#4+A4+C#5",
  A7: "E4+G4+C#5+E5",
  D: "F#4+A4+D5+F#5",
  E: "E4+G#4+B4+E5",
  G: "D4+G4+B4+D5",
  Esus: "E4+A4+B4+E5",
};
export const HOOK_CHORDS: readonly Chord[] = ["A", "F#m", "A7", "D"];

export const skank = (bar: number, chords: readonly Chord[], options: { vel?: number; len?: number; air?: boolean; places?: readonly number[] } = {}): Note[] =>
  chords.flatMap((chord, index) => {
    const places = options.places ?? [2, 6, 10, 14];
    const kept = options.air === true && index === chords.length - 1 ? places.filter((place) => place < 10) : places;
    return line(bar + index, kept.map((place) => String(place) + ":" + SKANK[chord] + "/" + String(options.len ?? 1)).join(" "), {
      vel: options.vel ?? 0.95,
    });
  });

const WALK = [
  "0:A1/3.2! 4:C#2/3.2 8:E2/3.2 12:F#2/2.8 | 0:F#1/3.2! 4:A1/3.2 8:C#2/3.2 12:E2/2.8 | 0:G1/3.2! 4:A1/3.2 8:C#2/3.2 12:E2/2.8",
  "0:A1/3.2! 4:E2/3.2 8:C#2/3.2 12:A1/2.8 | 0:F#1/3.2! 4:C#2/3.2 8:A1/3.2 12:C#2/2.8 | 0:G1/3.2! 4:B1/3.2 8:C#2/3.2 12:E2/2.8",
] as const;
export const walk = (bar: number, turn: 0 | 1, ending: Ending, vel = 1): Note[] =>
  line(bar, WALK[turn] + " | " + (ending === "air" ? "0:D2/3.2! 4:A1/3.2 8:F#1/1.8" : "0:D2/3.2! 4:A1/3.2 8:F#1/3.2 12:E1/2.8"), { vel });

export const tagged = (bar: number, rows: Record<string, string>, vel = 1): Hit[] =>
  Object.entries(rows).flatMap(([tag, pattern]) => hits(pattern, { bar, tag, vel }));
