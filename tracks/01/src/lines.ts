import { ask, at, byTime, notes, type Hit, type Note } from "../../../common/src/index.ts";
import { chordAt, HEADS, loosening, pulsing, WINDOW } from "./form.ts";
import { CHORDS, PULSES, type ChordName } from "./theory.ts";

export type Wobble = 1 | 2 | 3 | 4 | 8;
export type Throb = Note & { wobble: Wobble };

const SHAPES = {
  hold: "0 - - - - - - - - . 0 - - - - .",
  climb: "0 - - - . . 5 - - . 10 - - - - .",
  fall: "0 - - - . . 7 - - . 5 - - . 1 - .",
  fifth: "0 - - - - . 7 - - . 0 - - - - .",
  under: "0 - - - - . -5 - - . 0 - - - - .",
  end: "0 - - - . . . . 0 - - - - - - .",
  head: "0 - . . . . . . . . 0 - - - - .",
  long: "0 - - - - - - - - - - - - - . .",
} as const;

type Shape = keyof typeof SHAPES;

const settledShapes: readonly Shape[] = ["end", "long"];

const shaped = (bar: number, root: number, shape: Shape, vel = 0.8): Note[] => {
  const out: Note[] = [];
  SHAPES[shape].split(" ").forEach((token, step) => {
    if (token === ".") return;
    if (token === "-") {
      out.at(-1)!.len += 1;
      return;
    }
    out.push({ step: at(bar, step), len: 1, midi: root + Number(token), vel, tag: "sub" });
  });
  if (settledShapes.includes(shape)) out[out.length - 1] = { ...out.at(-1)!, tag: "settle" };
  return out;
};

export const BASS_ASKS = [79, 175] as const;

const asking = (bar: number): boolean => BASS_ASKS.some((place) => place === bar);

const shapeFor = (bar: number, from: number, chord: ChordName): Shape => {
  if (HEADS.some((head) => head === bar)) return "head";
  if (loosening(bar)) return "long";
  const inside = (bar - from) % 8;
  if (inside === 7) return "end";
  if (inside % 2 === 0) return "hold";
  if (chord === "D") return inside === 3 ? "fall" : "climb";
  if (chord === "C" || chord === "G" || chord === "Bb") return "under";
  return "fifth";
};

const walk = (from: number, to: number, options: { pedal?: boolean; vel?: number } = {}): Note[] => {
  const out: Note[] = [];
  for (let bar = from; bar < to; bar += 1) {
    if (asking(bar)) continue;
    const named = chordAt(bar) ?? "D";
    const chord = options.pedal === true && !pulsing(bar) ? "D" : named;
    out.push(...shaped(bar, CHORDS[chord].bass, shapeFor(bar, from, chord), options.vel));
  }
  return out;
};

const longFrom = (bar: number, midi: number, vel: number): Note => ({ step: at(bar), len: 26, midi, vel, tag: "settle" });

export const sub: Note[] = byTime(
  [
    longFrom(40, 26, 0.4),
    longFrom(42, 27, 0.4),
    longFrom(44, 36, 0.44),
    longFrom(46, 27, 0.44),
    longFrom(48, 31, 0.48),
    longFrom(50, 36, 0.5),
    longFrom(52, 26, 0.52),
    longFrom(54, 27, 0.52),
  ],
  walk(64, 96),
  walk(96, 126),
  walk(160, 192),
  walk(192, WINDOW.from),
  walk(WINDOW.to, 224),
  walk(224, 236, { vel: 0.72 }),
);

const throbbing = (bar: number, text: string, speeds: string, vel: number): Throb[] => {
  const rates = speeds.split(" ").map(Number) as Wobble[];
  return notes(text, { bar, vel, tag: "throb" }).map((note, index) => ({ ...note, wobble: rates[index]! }));
};

const settledLast = (list: Throb[]): Throb[] => list.map((note, index) => (index === list.length - 1 ? { ...note, tag: "settle" } : note));

const throbBar = (bar: number, vel: number): Throb[] => {
  if (HEADS.some((head) => head === bar)) return throbbing(bar, "D2 - . . . . . . . . D3 - - - - .", "2 4", vel);
  if (loosening(bar)) return [];
  const inside = bar % 8;
  if (inside === 7) return settledLast(throbbing(bar, "D2 - - - . . . . D2 - - - - - - .", "2 2", vel));
  if (inside === 3) return throbbing(bar, "D2 - - . . . D3 - . . D4 - - - . .", "2 4 8", vel);
  if (inside % 2 === 1) return throbbing(bar, "D2 - . . . . D3 - . . D2 - - - - .", "2 4 2", vel);
  if (inside === 2 || inside === 6) return throbbing(bar, "D2 - - - . . . . D3 - D3 - - - . .", "2 4 4", vel);
  return throbbing(bar, "D2 - - - . . . . . . D3 - - - . .", "2 4", vel);
};

const throbFor = (from: number, to: number, vel: number): Throb[] => {
  const out: Throb[] = [];
  for (let bar = from; bar < to; bar += 1) {
    if (pulsing(bar) || asking(bar)) continue;
    out.push(...throbBar(bar, vel));
  }
  return out;
};

export const throb: Throb[] = byTime(throbFor(64, 94, 0.9), throbFor(112, 120, 0.7));

const REESE: Record<ChordName, readonly [string, string, string, string]> = {
  D: ["D2 - - - - - . . . . D2 - - - - .", "2 4", "D2 - - . . . F2 - - . C3 - - - - .", "2 4 3"],
  Eb: ["Eb2 - - - - - . . . . Eb2 - - - - .", "2 4", "Eb2 - - . . . Bb2 - - . Eb2 - - - - .", "2 4 8"],
  F: ["F2 - - - - - . . . . F2 - - - - .", "2 4", "F2 - - . . . C3 - - . F2 - - - - .", "2 4 3"],
  Bb: ["Bb1 - - - - - . . . . Bb1 - - - - .", "2 4", "Bb1 - - . . . F2 - - . Bb1 - - - - .", "2 4 3"],
  C: ["C2 - - - - - . . . . C2 - - - - .", "2 4", "C2 - - . . . G2 - - . C2 - - - - .", "2 4 3"],
  G: ["G2 - - - - - . . . . G2 - - - - .", "2 4", "G2 - - . . . D2 - - . G2 - - - - .", "2 4 3"],
};

const HALVES = ["D2 - . . . . . . . . D2 - - - - .", "2 4", "0 - - - . . . . 0 - - - - - - .", "2 2"] as const;

const reeseFor = (from: number, to: number, vel: number): Throb[] => {
  const out: Throb[] = [];
  for (let bar = from; bar < to; bar += 1) {
    if (loosening(bar) || asking(bar)) continue;
    const chord = chordAt(bar) ?? "D";
    const shape = REESE[chord];
    const name = shape[0].split(" ")[0]!;
    if (HEADS.some((head) => head === bar)) out.push(...throbbing(bar, HALVES[0].replaceAll("D2", name), HALVES[1], vel));
    else if ((bar - from) % 8 === 7) out.push(...settledLast(throbbing(bar, HALVES[2].replaceAll("0", name), HALVES[3], vel)));
    else out.push(...throbbing(bar, shape[((bar - from) % 2) * 2]!, shape[((bar - from) % 2) * 2 + 1]!, vel));
  }
  return out;
};

export const reese: Throb[] = byTime(reeseFor(160, 192, 1), reeseFor(192, WINDOW.from, 0.8), reeseFor(WINDOW.to, 224, 0.9));

const bassQuestions = BASS_ASKS.map((bar) => ask(at(bar), 38, { vel: 0.95, hold: 4 }));
export const bassAsk: Note[] = bassQuestions.flatMap((item) => item.notes);
export const bassAnswers: Hit[] = bassQuestions.map((item) => item.stroke);

export const pulses: Note[] = PULSES.filter((bar) => bar > 0).map((bar) => ({
  step: at(bar),
  len: 32,
  midi: 27,
  vel: bar === 19 || bar === 133 || bar === 247 ? 1 : 0.85,
  tag: "pulse",
}));
