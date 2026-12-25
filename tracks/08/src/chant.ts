import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { hz, midi, mixInto, normalize, random, SR, stereo, writeWav, type Stereo } from "../../../common/src/index.ts";
import { alignTo, assemble, hold, listen, resing, type Crowd, type Speech, type Syllable } from "./choir.ts";
import { BPM, SUNG_LEAD } from "./score.ts";
import { doubt, towers } from "./second.ts";
import { spokenBy, type Spoken } from "./voices.ts";

const STEP = 15 / BPM;
const SPEAKER = 23;

const library = (assets: string): ((line: Spoken) => Speech[]) => {
  const spoken = spokenBy(assets);
  const heard = new Map<Spoken, Speech[]>();
  return (line) => {
    const known = heard.get(line);
    if (known !== undefined) return known;
    const made = spoken(line).map(({ audio, spans }) => listen(audio, spans));
    heard.set(line, made);
    return made;
  };
};

const caused = (tune: readonly [string, string, string, string]): Syllable[] => [
  { onset: "k", vowel: ["ɔ", "ː"], step: SUNG_LEAD, len: 1.5, midi: midi(tune[0]) },
  { onset: "b", vowel: ["aɪ"], step: SUNG_LEAD + 3.12, len: 2, midi: midi(tune[1]) },
  { onset: "d", vowel: ["ɑ", "ː"], step: SUNG_LEAD + 6, len: 2.6, midi: midi(tune[2]) },
  { onset: "s", vowel: ["ɪ", "ŋ"], step: SUNG_LEAD + 10, len: 4.2, midi: midi(tune[3]) },
];

const clearly = (tune: readonly [string, string, string, string]): Syllable[] => [
  { onset: "k", vowel: ["ɔ", "ː"], step: SUNG_LEAD, len: 1.9, midi: midi(tune[0]), burstMs: 48, coda: [["z", 60], ["d", 35]] },
  { onset: "b", vowel: ["a", "ɪ"], step: SUNG_LEAD + 3.4, len: 2, midi: midi(tune[1]), burstMs: 12 },
  { onset: "d", vowel: ["ɑ", "ː"], step: SUNG_LEAD + 6, len: 2.6, midi: midi(tune[2]), burstMs: 16 },
  { onset: "s", vowel: ["ɪ", "ŋ"], step: SUNG_LEAD + 10, len: 4.2, midi: midi(tune[3]) },
];

const everyone = (tune: readonly [string, string, string, string, string]): Syllable[] => [
  { onset: "", vowel: ["ɛ"], step: SUNG_LEAD, len: 1.7, midi: midi(tune[0]) },
  { onset: "ɹ", vowel: ["ɪ"], step: SUNG_LEAD + 2, len: 1, midi: midi(tune[1]) },
  { onset: "w", vowel: ["ɒ", "n"], step: SUNG_LEAD + 3.12, len: 2.5, midi: midi(tune[2]) },
  { onset: "f", vowel: ["ɛ", "l"], step: SUNG_LEAD + 6, len: 3.4, midi: midi(tune[3]) },
  { onset: "", vowel: ["ɪ"], step: SUNG_LEAD + 10, len: 1.6, midi: midi(tune[4]) },
];

const low = (speech: Speech): boolean => speech.median < 160;

const stage = (length: number, make: (out: Stereo) => void): Stereo => {
  const out = stereo(Math.round(length * STEP * SR));
  make(out);
  return out;
};

const WHOA = {
  "whoa-a": ["0:E4:7.4 8:C#4:3.6 12:E4:3.6", "0:F#4:7.4 8:E4:3.6 12:C#4:3.6", "0:E4:7.4 8:C#4:3.6 12:E4:3.6", "0:F#4:3.6 4:E4:3.6 8:D4:6.6"],
  "whoa-b": ["0:A4:7.4 8:E4:3.6 12:A4:3.6", "0:A4:7.4 8:F#4:3.6 12:E4:3.6", "0:G4:7.4 8:E4:3.6 12:G4:3.6", "0:F#4:3.6 4:E4:3.6 8:D4:1.7"],
} as const;

export type Choir = "shouts" | "whoas" | "words" | "floors";

export const makeChants = (assets: string, wanted: Choir): string[] => {
  const voices = library(assets);
  const target = join(assets, "chant");
  mkdirSync(target, { recursive: true });
  const written: string[] = [];
  const keep = (name: string, audio: Stereo): void => {
    writeWav(join(target, name + ".wav"), normalize(audio, -1.5), 24);
    written.push(name);
  };
  const shout = (line: Spoken, words: Syllable[], steps: number, crowd: Crowd): Stereo =>
    assemble(Math.round(steps * STEP * SR), voices(line), words, STEP, crowd);

  for (const [size, people] of wanted === "shouts" ? ([["6", 6], ["60", 60], ["600", 260], ["all", 520]] as const) : []) {
    const spread = { people, seed: "jump" + size, lateMs: size === "6" ? 9 : 14, detune: 1.6, near: size === "6" ? 1 : 0.6, yell: 9 };
    const upward = (speech: Speech, index: number): number => (low(speech) ? 0 : index % 3 === 0 ? 0 : 7);
    keep(
      "jump-" + size,
      shout("jump", [{ onset: "d", vowel: ["ʌ", "m"], step: SUNG_LEAD, len: 2, midi: midi("E4"), from: midi("A3") }], 9, { ...spread, octave: upward }),
    );
    if (size !== "all") continue;
    keep("hey-" + size, shout("hey", [{ onset: "h", vowel: ["eɪ"], step: SUNG_LEAD, len: 2.4, midi: midi("D4"), from: midi("F#4") }], 9, { ...spread, detune: 2, octave: upward }));
    keep("oi-" + size, shout("oi", [{ onset: "", vowel: ["ɔɪ"], step: SUNG_LEAD, len: 2.4, midi: midi("C#4"), from: midi("A3") }], 9, { ...spread, detune: 2, octave: upward }));
  }

  for (const [name, bars] of wanted === "whoas" ? Object.entries(WHOA) : []) {
    keep(
      name,
      stage(bars.length * 16 + SUNG_LEAD + 6, (out) => {
        let before = midi("A3");
        bars.forEach((bar, barIndex) => {
          for (const token of bar.split(" ")) {
            const [place, note, len] = token.split(":");
            const wanted = midi(note!);
            const long = Number(len) > 5;
            const sung = shout(
              long ? "woah" : "oh",
              [{ onset: long ? "w" : "", vowel: ["ə", "ʊ"], step: SUNG_LEAD, len: Number(len), midi: wanted, from: before + (wanted - before) * 0.4 }],
              Number(len) + SUNG_LEAD + 5,
              {
                people: 240,
                seed: name,
                lateMs: 24,
                detune: 0.26,
                near: 0.35,
                yell: 7,
                octave: (speech, index) => (name === "whoa-b" ? (low(speech) ? -12 : 0) : low(speech) ? (index % 5 < 3 ? 0 : -12) : index % 6 === 0 ? 12 : 0),
              },
            );
            mixInto(out, sung, Math.round((barIndex * 16 + Number(place)) * STEP * SR));
            before = wanted;
          }
        });
      }),
    );
  }

  if (wanted === "words") {
    const crowd = { people: 420, lateMs: 11, detune: 0.24, near: 0.8, yell: 8, breath: 1.15 };
    keep("caused-reply", shout("alone", clearly(["A3", "A3", "E4", "C#4"]), 22, { ...crowd, lateMs: 5, spread: 0.008, seed: "caused-2" }));
    for (const [name, tune] of [
      ["caused-1", ["A3", "A3", "C#4", "A3"]],
      ["caused-2", ["A3", "A3", "E4", "C#4"]],
    ] as const) {
      keep(name, shout("caused", caused(tune), 22, { ...crowd, seed: name }));
    }
    keep("caused-alone", shout("alone", clearly(["A3", "A3", "C#4", "A3"]), 22, { ...crowd, lateMs: 5, spread: 0.008, seed: "third" }));
    keep("everyone", shout("everyone", everyone(["A3", "A3", "A3", "D4", "A3"]), 20, { ...crowd, seed: "everyone" }));
    keep("everyone-3", shout("everyone", everyone(["A3", "A3", "A3", "G4", "E4"]), 20, { ...crowd, seed: "everyone-3" }));
    keep("caused-60", shout("alone", clearly(["A3", "A3", "E4", "C#4"]), 22, { people: 60, seed: "sixty", lateMs: 5, spread: 0.008, detune: 0.28, near: 1, yell: 6, breath: 1.15 }));
    keep("caused-600", shout("alone", clearly(["A3", "A3", "G4", "E4"]), 22, { people: 240, seed: "hundreds", lateMs: 5, spread: 0.008, detune: 0.26, near: 0.8, yell: 7, breath: 1.15 }));

    for (const [name, tune] of [
      ["talk-1", ["A2", "A2", "C#3", "A2"]],
      ["talk-3", ["A2", "A2", "G3", "E3"]],
    ] as const) {
      const speech = voices("caused")[SPEAKER]!;
      const plan = alignTo(speech, caused(tune), STEP);
      const sung = resing(speech, plan.anchors, (sec) => hz(plan.pitchAt(sec)), { breath: 1.5 });
      const out = stereo(Math.round(22 * STEP * SR));
      mixInto(out, sung, Math.round(plan.anchors[0]![1] * SR));
      keep(name, out);
    }
    keep("caused-6", shout("alone", clearly(["A3", "A3", "C#4", "A3"]), 22, { people: 6, seed: "few", lateMs: 5, spread: 0.008, detune: 0.3, near: 1, yell: 4 }));
  }

  for (const [name, notes] of wanted === "floors" ? ([["towers", towers], ["doubt", doubt]] as const) : []) {
    const first = Math.min(...notes.map((note) => note.step));
    const last = Math.max(...notes.map((note) => note.step + note.len));
    keep(
      name,
      stage(last - first + SUNG_LEAD + 6, (out) => {
        notes.forEach((note, order) => {
          const dice = random(name + String(name === "towers" ? order % 8 : note.midi));
          for (let person = 0; person < 11; person += 1) {
            const all = voices("oh");
            const suited = all.filter((speech) => (note.midi < 57 ? speech.median < 125 : note.midi < 65 ? speech.median < 210 : speech.median > 150));
            const speech = suited[Math.floor(dice.next() * suited.length)]!;
            const sung = hold(speech, note.len * STEP, hz(note.midi + dice.gauss() * 0.13), { attackSec: name === "towers" ? 0.09 : 0.03, seed: name + String(order) + "/" + String(person) });
            const place = (note.step - first + SUNG_LEAD) * STEP + Math.abs(dice.gauss()) * 0.02;
            mixInto(out, sung, Math.round(place * SR), { gain: 0.3, pan: dice.range(-0.8, 0.8) });
          }
        });
      }),
    );
  }
  return written;
};
