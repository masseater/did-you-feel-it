import { at, byTime, hits, type Hit, type Note } from "../../../common/src/index.ts";
import { groove, hook, HOOK_CHORDS, line, skank, tagged, walk, whoa } from "./score.ts";

export const AIR_BARS = [3, 7, 15, 23, 39, 47, 63] as const;

const rest = "";
const bars = (rows: readonly string[]): string => rows.join(" | ");

export const lead: Note[] = byTime(
  hook(0, "lead", "air", 0.92),
  hook(4, "lead", "air"),
  hook(8, "lead", "go"),
  hook(12, "lead", "air"),
  groove(
    line(
      16,
      bars([
        rest, "14:E5/1.3", rest, "4:F#4/1.4 6:A4/1.4 8:D5/1.4 10:F#5/4.4f!", rest, "14:C#5/1.3", rest, "0:A4/1.6c 3:A4/1.6c 10:A5/2l!",
        rest, rest, rest, rest,
        "0:C#5/1.6c 3:C#5/1.6c 6:F#5/3.1s! 10:F#5/1.8! 13:F#5/1.8!", "0:D5/1.6c 3:D5/1.6c 6:G5/2r!",
        rest, "0:A4/1.6c! 3:A4/1.6c!",
      ]),
    ),
  ),
  [48, 52, 56].flatMap((bar) => hook(bar, "lead", "go")),
  hook(60, "lead", "air"),
);

export const second: Note[] = byTime(
  hook(4, "second", "air"),
  hook(8, "second", "go"),
  hook(12, "second", "air"),
  groove(
    line(
      16,
      bars([
        rest, "14:C#5/1.3", rest, "4:D4/1.4 6:F#4/1.4 8:A4/1.4 10:D5/4.4f!", rest, "14:A4/1.3", rest, "0:F#4/1.6c 3:F#4/1.6c 10:F#5/2l!",
        rest, rest, rest, rest,
        "0:A4/1.6c 3:A4/1.6c 6:C#5/3.1s! 10:C#5/1.8! 13:C#5/1.8!", "0:B4/1.6c 3:B4/1.6c 6:D5/2r!",
        rest, "0:F#4/1.6c! 3:F#4/1.6c!",
      ]),
    ),
  ),
  [48, 52, 56].flatMap((bar) => hook(bar, "second", "go")),
  hook(60, "second", "air"),
);

export const third: Note[] = byTime(
  hook(0, "third", "air", 0.9),
  hook(4, "third", "air"),
  hook(8, "third", "go"),
  hook(12, "third", "air"),
  whoa(16, 0, "go", { up: -12, vel: 0.95 }),
  whoa(20, 1, "none", { up: -12, vel: 0.95 }).filter((note) => note.step < at(23)),
  groove(
    line(
      23,
      bars([
        "0:A3/1.6c 3:A3/1.6c 10:D4/2l!",
        rest, rest, rest, rest,
        "0:C#4/1.6c 3:C#4/1.6c 6:F#4/3.1s! 10:F#4/1.8! 13:F#4/1.8!", "0:D4/1.6c 3:D4/1.6c 6:G4/2r!",
        rest, "0:A3/1.6c! 3:A3/1.6c!",
      ]),
    ),
  ),
  hook(48, "third", "go"),
  hook(52, "third", "go"),
  whoa(56, 0, "go", { up: -12 }),
  hook(60, "third", "air"),
);


export const guitar: Note[] = byTime(
  skank(0, HOOK_CHORDS, { air: true }),
  skank(4, HOOK_CHORDS, { air: true }),
  skank(8, HOOK_CHORDS),
  skank(12, HOOK_CHORDS, { air: true }),
  skank(16, HOOK_CHORDS),
  skank(20, HOOK_CHORDS, { air: true }),
  skank(28, ["F#m"]),
  skank(29, ["G"], { places: [2, 6] }),
  ...[32, 36, 40, 44].map((bar) => skank(bar, ["A", "A", "A7", "A"], { len: 0.75, vel: 0.9, air: bar === 36 || bar === 44 })),
  ...[48, 52, 56].map((bar) => skank(bar, HOOK_CHORDS)),
  skank(60, HOOK_CHORDS, { air: true }),
);

const inside = (note: Note, from: number, to: number): boolean => note.step >= at(from) && note.step < at(to);
export const piano: Note[] = guitar.filter((note) => inside(note, 12, 16) || inside(note, 20, 32) || note.step >= at(48));

export const organ: Note[] = groove(
  byTime(
    ...[8, 12, 20].map((bar) => skank(bar, HOOK_CHORDS, { air: bar !== 8, places: [2, 3, 6, 7, 10, 11, 14, 15], len: 0.7, vel: 0.85 })),
    skank(28, ["F#m"], { places: [2, 3, 6, 7, 10, 11, 14, 15], len: 0.7 }),
    ...[48, 52, 56, 60].map((bar) => skank(bar, HOOK_CHORDS, { air: bar === 60, places: [2, 3, 6, 7, 10, 11, 14, 15], len: 0.7, vel: 0.85 })),
  ),
).map((note) => (note.step % 4 > 2.5 ? { ...note, vel: note.vel * 0.7 } : note));

export const upright: Note[] = byTime(
  walk(0, 0, "air"),
  walk(4, 1, "air"),
  walk(8, 0, "go"),
  walk(12, 1, "air"),
  walk(16, 0, "go"),
  walk(20, 1, "air"),
  line(
    24,
    [
      "0:D2/3.2! 4:D2/3.2 8:D2/3.2 12:D2/2.8", "0:D2/3.2! 4:F#2/3.2 8:D2/3.2 12:F#2/2.8",
      "0:E2/3.2! 4:E2/3.2 8:E2/3.2 12:E2/2.8", "0:E2/3.2! 4:B1/3.2 8:E2/3.2 12:B1/2.8",
      "0:F#2/3.2! 4:F#2/3.2 8:F#2/3.2 12:F#2/2.8", "0:G2/3.2! 4:G2/3.2", rest, "0:D2/2.4! 3:D2/1.6!",
    ].join(" | "),
  ),
);

const HIT = "0:A3/1.4slam! 6:C#4/3.5dan! 10:A3/4.4cing";
const CALL = [
  "0:A3/2.5cau 3:A3/2.4by 6:C#4/3.5dan! 10:A3/4.4cing",
  rest,
  "0:A3/2.5cau 3:A3/2.4by 6:G4/3.5dan! 10:E4/4.4cing",
] as const;

export const growl: Note[] = groove(
  byTime(
    line(32, [HIT, rest, CALL[2], "0:A3/2.2slam! 3:A3/2.2slam 6:A3/9.2settle!"].join(" | ")),
    line(36, [CALL[0], rest, "0:A3/2.5wow 3:A3/2.4wow 6:G4/3.5yoi! 10:E4/4.8six", "0:A3/2.2slam! 3:A3/2.2slam 10:A4/2leap!"].join(" | ")),
    line(40, [HIT, rest, CALL[2], "0:A3/2.2slam! 3:A3/2.2slam 6:E4/3.6chop! 10:G4/2.8yoi 13:E4/2.4by"].join(" | ")),
    line(44, [CALL[0], rest, "0:A3/2.5yoi 3:A3/2.4yoi 6:G4/9.2settle!", "0:A3/2.2slam! 3:A3/2.2slam 10:A4/2leap!"].join(" | ")),
    ...[48, 52, 56].map((bar) =>
      line(
        bar,
        [
          "0:A2/3.2walk! 4:C#3/3walk 8:E3/3.2walk 12:C#3/2.8walk", "0:F#2/3.2walk! 4:A2/3walk 8:C#3/3.2walk 12:A2/2.8walk",
          "0:G2/3.2walk! 4:A2/3walk 8:C#3/3.2walk 12:E3/2.8walk",
          bar === 52 ? "0:D3/2.2slam! 3:D3/2.2slam 6:A2/9.2settle!" : "0:D3/3.2walk! 4:A2/3walk 8:F#2/3.2walk 12:E2/2.8walk",
        ].join(" | "),
      ),
    ),
    line(
      60,
      [
        "0:A2/3.2walk! 4:C#3/3walk 8:E3/3.2walk 12:C#3/2.8walk", "0:F#2/3.2walk! 4:A2/3walk 8:C#3/3.2walk 12:A2/2.8walk",
        "0:G2/3.2walk! 4:A2/3walk 8:C#3/3.2walk 12:E3/2.8walk", "0:D3/2.2slam! 3:D3/2.2slam 10:A4/2leap!",
      ].join(" | "),
    ),
  ),
);

export const flats: Note[] = groove(
  byTime(
    line(33, "0:A3/2.5cau 3:A3/2.4by 6:E4/3.5dan! 10:C#4/5settle"),
    line(37, "0:A3/2.5cau 3:A3/2.4by 6:E4/3.5yoi! 10:C#4/5settle"),
    line(41, "0:A3/2.5cau 3:A3/2.4by 6:E4/3.5dan! 10:C#4/5settle"),
    line(45, "0:A3/2.5wow 3:A3/2.4wow 6:E4/3.5yoi! 10:C#4/5settle"),
  ),
);

const RIFF_SUB = "0:A1/2.6! 3:A1/2.6 6:A1/3.5! 10:A1/4.6";
export const sub: Note[] = groove(
  byTime(
    ...[32, 40].map((bar) =>
      line(bar, [RIFF_SUB, "0:A1/2.6! 3:A1/2.6 6:E1/3.5! 10:A1/4.6", "0:A1/2.6! 3:A1/2.6 6:G1/3.5! 10:G1/4.6", bar === 32 ? "0:A1/2.4! 3:A1/2.4 6:A1/9.2settle!" : "0:A1/2.4! 3:A1/2.4 6:E1/3.6! 10:G1/2.8 13:E1/2.4"].join(" | ")),
    ),
    ...[36, 44].map((bar) =>
      line(bar, [RIFF_SUB, "0:A1/2.6! 3:A1/2.6 6:E1/3.5! 10:A1/4.6", bar === 36 ? "0:A1/2.6! 3:A1/2.6 6:G1/3.5! 10:G1/4.8" : "0:A1/2.6! 3:A1/2.6 6:G1/9.2settle!", "0:A1/2.4! 3:A1/2.4 10:A2/1.9rise!"].join(" | ")),
    ),
    ...[48, 52, 56, 60].map((bar) =>
      line(
        bar,
        [
          "0:A1/5.5! 6:A1/3.6! 10:A1/4.8", "0:F#1/5.5! 6:F#1/3.6! 10:F#1/4.8", "0:G1/5.5! 6:G1/3.6! 10:G1/4.8",
          bar === 60 ? "0:D2/2.4! 3:D2/2.4 10:A2/1.9rise!" : bar === 52 ? "0:D2/2.4! 3:D2/2.4 6:A1/9.2settle!" : "0:D2/2.6! 3:D2/2.6 6:A1/3.6! 10:F#1/4.8",
        ].join(" | "),
      ),
    ),
  ),
);

export type Stamp = Hit & { people: number };
export const stamps: Stamp[] = [
  { step: at(4), vel: 0.8, people: 6 },
  { step: at(8), vel: 0.84, people: 60 },
  { step: at(16), vel: 0.9, people: 600 },
  { step: at(24), vel: 0.95, people: 6000 },
  ...[0, 1, 2, 3, 4].flatMap((bar) => [0, 4, 8, 12].map((step): Stamp => ({ step: at(24 + bar, step), vel: (step % 8 === 0 ? 0.74 : 0.66) + bar * 0.02, people: 6000 }))).slice(1),
  { step: at(29), vel: 0.8, people: 6000 },
  { step: at(29, 4), vel: 0.82, people: 6000 },
  { step: at(32), vel: 1, people: 36000 },
  { step: at(40), vel: 0.86, people: 36000 },
  { step: at(48), vel: 1, people: 36000 },
  { step: at(56), vel: 0.6, people: 6000 },
];

const SKA = {
  kick: "X.......x.......",
  snare: "....X.......X...",
  semi: "..X...x...X...x.",
  closed: "x...o...x...o...",
};
const skaBar = (bar: number, extra: Record<string, string> = {}): Hit[] => tagged(bar, { ...SKA, ...extra });

export const band: Hit[] = groove(
  byTime(
    tagged(0, { splash: "x..............." }, 0.8),
    skaBar(0),
    skaBar(1, { ghost: ".......o.......o" }),
    skaBar(2, { kick: "X.....x.x......." }),
    tagged(3, { kick: "X.......X.X.....", snare: "....X.xxX.......", semi: "..X.............", crash: "..........X.....", middle: ".........x......" }),
    skaBar(4, { tambourine: "..x...x...x...x.", crash: "x..............." }),
    skaBar(5, { ghost: ".......o.......o", tambourine: "..x...x...x...x." }),
    skaBar(6, { kick: "X.....x.x.......", tambourine: "..x...x...x...x." }),
    tagged(7, { kick: "X...x...X.X.....", snare: "..x.X.xxX.......", crash: "..........X.....", high: ".......x........", low: ".........X......" }),
    ...Array.from({ length: 16 }, (_, index) => index + 8).map((bar) => {
      const air = bar === 15 || bar === 23;
      if (air) return tagged(bar, { kick: "X...x.....X.....", snare: "....X.xxX.......", crash: "..........X.....", high: ".......x........", low: ".........X......" });
      const turn = bar % 4;
      return tagged(bar, {
        kick: turn === 1 ? "X.....x...X....." : turn === 3 ? "X..x......X.x..." : "X.........X.....",
        snare: "....X.......X...",
        ghost: turn === 3 ? ".......o.o..o.ox" : turn === 1 ? "..g....o.o.....o" : ".......o.o.....g",
        semi: "..X...x...X...x.",
        closed: bar < 16 ? "x...o...x...o..." : "",
        ride: bar < 16 ? "" : "X.x.X.x.X.x.X.x.",
        tambourine: "..x...x...x...x.",
        ...(bar === 8 || bar === 16 ? { crash: "X..............." } : {}),
      });
    }),
    tagged(28, { kick: "X...X...X...X...", snare: "x.x.x.x.xxxxxxxx", semi: "..X...X...X...X.", crash: "X..............." }),
    tagged(29, { snare: "xxxxXXXX........", kick: "X...X...........", crash: "........x......." }),
    tagged(31, { low: "X..X............" }),
    ...Array.from({ length: 32 }, (_, index) => index + 32).map((bar) => {
      if (AIR_BARS.includes(bar as never)) {
        return tagged(bar, { snare: "....X.ooxx......", ghost: "..o....o........", high: ".......x........", low: "........xX......", crash: "..........x....." }, 0.95);
      }
      const turn = bar % 4;
      const chorus = bar >= 48;
      return tagged(bar, {
        snare: "....X.......X...",
        ghost: ["..g....o.o.....o", ".......o.oo....g", "..o....o.o.....o", ".......o.o..o.ox"][turn] ?? "",
        semi: "..X...X...X...X.",
        closed: "x...o...x...o..x",
        ...(chorus ? { ride: "X.x.X.x.X.x.X.x.", tambourine: "..x...x...x...x." } : {}),
      });
    }),
  ),
);

const TWO_STEP = ["X.........X.....", "X.....x...X.....", "X.........X.....", "X..x......X..x.."] as const;
const drop = Array.from({ length: 32 }, (_, index) => index + 32);

export const kick: Hit[] = groove(
  byTime(
    ...Array.from({ length: 16 }, (_, index) => index + 8).map((bar) => hits(bar === 15 || bar === 23 ? "X.........X....." : (TWO_STEP[bar % 4] ?? ""), { bar })),
    hits("X...X...X...X...", { bar: 28, vel: 0.92 }),
    hits("X...X...........", { bar: 29 }),
    hits("X..X............", { bar: 31 }),
    ...drop.map((bar) => hits(AIR_BARS.includes(bar as never) ? "X..x......X....." : (TWO_STEP[bar % 4] ?? ""), { bar })),
  ),
);

export const snare: Hit[] = groove(
  byTime(
    ...Array.from({ length: 16 }, (_, index) => index + 8).map((bar) => hits(bar === 15 || bar === 23 ? "....X..........." : "....X.......X...", { bar, vel: 0.94 })),
    hits("5.5.6.6.67777888", { bar: 28 }),
    hits("9999XXXX........", { bar: 29 }),
    ...drop.map((bar) => hits(AIR_BARS.includes(bar as never) ? "....X...X......." : bar % 8 === 3 ? "....X.......X.xx" : "....X.......X...", { bar })),
  ),
);

export const hat: Hit[] = groove(
  byTime(
    ...Array.from({ length: 16 }, (_, index) => index + 8).map((bar) => hits(bar === 15 || bar === 23 ? "x.x.x.x.x......." : "x.o.x.o.x.o.x.oo", { bar, vel: 0.8 })),
    ...drop.map((bar) =>
      hits(AIR_BARS.includes(bar as never) ? "x.oox.o.x......." : bar % 2 === 0 ? "x.oox.o.x.oox.o." : "x.o.x.oox.o.x.oo", { bar, vel: 0.9 }),
    ),
  ),
);

export const open: Hit[] = byTime(
  ...Array.from({ length: 16 }, (_, index) => index + 8).map((bar) => hits(bar === 15 || bar === 23 ? "..x...x........." : "..x...x...x...x.", { bar, vel: 0.85 })),
  ...drop.map((bar) => hits(AIR_BARS.includes(bar as never) ? "..x...x........." : "..x...x...x...x.", { bar })),
);

export const ride: Hit[] = byTime(
  ...drop
    .filter((bar) => bar >= 40)
    .map((bar) => hits(AIR_BARS.includes(bar as never) ? "x...x..........." : bar >= 48 ? "X.x.X.x.X.x.X.x." : "x...x...x...x...", { bar, vel: bar >= 48 ? 1 : 0.85 })),
);

export const crash: Hit[] = byTime(...[8, 16, 24, 32, 40, 48, 56].map((bar) => hits("X", { bar, vel: bar % 16 === 0 ? 1 : 0.85 })));

export const clap: Hit[] = byTime(
  ...Array.from({ length: 8 }, (_, index) => index + 16).map((bar) => hits(bar === 23 ? "....X..........." : "....X.......X...", { bar })),
  ...[24, 25, 26].map((bar) => hits("..X...X...X...X.", { bar })),
  hits("X.x.X.x.X.x.X.x.", { bar: 28 }),
  hits("XXXXXXXX........", { bar: 29 }),
  ...drop.filter((bar) => bar >= 48).map((bar) => hits(AIR_BARS.includes(bar as never) ? "....X..........." : "....X.......X...", { bar })),
);

export const cups: Hit[] = groove(
  byTime(
    ...[33, 37, 41, 45].map((bar) => hits("X..x..X...x.x.x.", { bar })),
    ...[41, 49].map((bar) => hits("X.xxo.o.o...g...", { bar, vel: 0.95 })),
  ),
);

export type Chant = { step: number; name: string; vel: number; skip?: number };
export const chants: Chant[] = [
  { step: at(16), name: "whoa-a", vel: 0.9 },
  { step: at(20), name: "whoa-b", vel: 1 },
  { step: at(3, 10), name: "jump-6", vel: 0.7 },
  { step: at(7, 10), name: "jump-60", vel: 0.8 },
  { step: at(15, 10), name: "jump-600", vel: 0.9 },
  { step: at(23, 10), name: "jump-600", vel: 1 },
  ...[39, 47, 63].map((bar) => ({ step: at(bar, 10), name: "jump-all", vel: 1 })),
  { step: at(28), name: "hey-all", vel: 0.9 },
  { step: at(28, 8), name: "hey-all", vel: 0.92 },
  { step: at(28, 12), name: "hey-all", vel: 0.95 },
  { step: at(29), name: "hey-all", vel: 1 },
  { step: at(29, 4), name: "hey-all", vel: 1 },
  { step: at(35, 12), name: "oi-all", vel: 0.9 },
  { step: at(43, 12), name: "oi-all", vel: 0.9 },
  ...[48, 50, 52, 54, 56, 58, 60, 62].map((bar) => ({ step: at(bar, 14), name: "hey-all", vel: 0.85 })),
  { step: at(56), name: "whoa-a", vel: 1 },
];
