import { readFileSync } from "node:fs";
import { REPO, type Event, type Song } from "../../trailer/build/score.ts";

export type Said = { words: Array<[string, number]>; silent?: true; until?: number };

type Line = { id: string; text: string; words: Array<{ word: string; from: number }> };
type Sung = { text: string; bar: number; steps: number[] };
type Say = { id: string; part?: string; tag?: string; at?: number[]; only?: number; words?: [number, number]; each?: true; silent?: true };

const lines = JSON.parse(readFileSync(REPO + "/common/voice/lines.json", "utf8")) as Line[];
const STAND = "was-it-difficult-to-stand-and-or-walk";

const SAY: Record<number, Say[]> = {
  1: [{ id: "at-what-time-did-you-feel-the-earthquake", part: "voice" }],
  2: [{ id: "did-you-feel-it", part: "question", each: true, silent: true }],
  3: [
    { id: STAND, part: "voice", tag: "whole" },
    { id: STAND, part: "voice", tag: "asked", words: [0, 6] },
    { id: STAND, part: "voice", tag: "difficult", words: [2, 3] },
    { id: STAND, part: "voice", tag: "stand", words: [4, 5] },
    { id: STAND, part: "voice", tag: "finished", words: [5, 7] },
  ],
  4: [{ id: "were-you-asleep", at: [30 * 16 + 7.5, 110 * 16 + 7.5] }],
  5: [
    { id: "did-you-notice-any-swinging-of-doors-or-other-free-hanging-objects", part: "voice", each: true, only: 0 },
    { id: "some-felt-it-most-did-not", part: "voice", each: true, only: 1 },
  ],
  6: [
    { id: "did-others-nearby-feel-it", part: "voice", tag: "Did others nearby feel it?" },
    { id: "no-others-felt-it", part: "voice", tag: "No others felt it." },
  ],
  7: [
    { id: "did-you-hear-creaking-or-other-noises", part: "voice", tag: "Did you hear creaking or other noises?" },
    { id: "did-you-hear-creaking-or-other-noises", part: "voice", tag: "or other noises?", words: [4, 7] },
  ],
  8: [
    { id: "did-others-nearby-feel-it", part: "voice", only: 0 },
    { id: "did-others-nearby-feel-it", part: "voice", only: 1 },
    { id: "everyone-or-almost-everyone-felt-it", part: "voice", only: 2 },
  ],
  9: [
    { id: "how-would-you-describe-the-shaking", part: "voice", tag: "How would you describe the shaking?" },
    ...(["not-felt", "weak", "moderate", "strong", "violent"] as const).map((id): Say => ({ id, part: "voice", tag: (id[0]!.toUpperCase() + id.slice(1)).replace("-", " ") + "." })),
  ],
  10: [
    { id: "did-objects-rattle-topple-over-or-fall-off-shelves", part: "voice", tag: "question" },
    { id: "did-objects-rattle-topple-over-or-fall-off-shelves", part: "voice", tag: "fall", words: [0, 7] },
    { id: "no", part: "answer" },
  ],
  12: [{ id: "did-you-feel-it", part: "voice", each: true }],
};

const SUNG: Record<number, Sung[]> = { 8: [{ text: "Caused by dancing", bar: 128, steps: [0, 3.4, 6] }] };

const timed = ({ text, words }: Line) => {
  const texts = text.split(" ");
  const times = words.map((word) => word.from);
  if (times.length === texts.length + 1) times.splice(texts.indexOf("and/or") + 1, 1);
  if (times.length && times.length !== texts.length) throw new Error("words of " + text);
  return { texts, times };
};

const grouped = (events: Event[]) => {
  const groups: Event[][] = [];
  for (const event of events) {
    const last = groups.at(-1)?.at(-1);
    if (last && event.sec - last.sec < 1.5) groups.at(-1)!.push(event);
    else groups.push([event]);
  }
  return groups;
};

export const saidOf = (song: Song, track: number): Said[] => {
  const step = 15 / song.bpm;
  const sung = (SUNG[track] ?? []).map(({ text, bar, steps }): Said => ({ silent: true, until: (bar + 1) * 16 * step, words: text.split(" ").map((word, index) => [word, (bar * 16 + steps[index]!) * step]) }));
  return (SAY[track] ?? [])
    .flatMap((say): Said[] => {
      const { texts, times } = timed(lines.find((line) => line.id === say.id)!);
      const flag = say.silent ? { silent: true as const } : {};
      const events = say.part ? song.parts[say.part]!.events : [];
      if (say.each) {
        return grouped(events)
          .filter((_, index) => say.only === undefined || index === say.only)
          .map((group) => {
            if (group.length !== texts.length) throw new Error(say.id + ": " + group.length + " of " + texts.length);
            return { ...flag, words: texts.map((text, index): [string, number] => [text, group[index]!.sec]) };
          });
      }
      const [from, to] = say.words ?? [0, texts.length];
      const starts = say.at?.map((at) => at * step) ?? events.filter((event, index) => (say.tag === undefined || event.tag === say.tag) && (say.only === undefined || index === say.only)).map((event) => event.sec);
      if (!starts.length) throw new Error("nobody says " + say.id + " in " + track);
      const lead = say.words ? times[from]! : 0;
      return starts.map((start) => ({ ...flag, words: texts.slice(from, to).map((text, index): [string, number] => [text, start + times[from + index]! - lead]) }));
    })
    .concat(sung)
    .sort((a, b) => a.words[0]![1] - b.words[0]![1]);
};
