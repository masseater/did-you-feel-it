import { readFileSync } from "node:fs";
import { REPO, type Event, type Song } from "./score.ts";

export type Note = { track: number; words: Array<[string, number]> };
export type Sung = Note & { until: number };

type Line = { id: string; text: string; words: Array<{ word: string; from: number }> };
type Said = { id: string; event?: { part: string; tag: string }; song?: number; merge?: Array<[number, number]>; until?: number };

const lines = JSON.parse(readFileSync(REPO + "/common/voice/lines.json", "utf8")) as Line[];

const WHOLE: Record<number, Said> = {
  3: { id: "was-it-difficult-to-stand-and-or-walk", event: { part: "voice", tag: "whole" }, merge: [[5, 6]] },
  4: { id: "were-you-asleep", song: 30 * 16 + 7.5 },
  6: { id: "no-others-felt-it", event: { part: "voice", tag: "No others felt it." } },
  7: { id: "did-you-hear-creaking-or-other-noises", event: { part: "voice", tag: "Did you hear creaking or other noises?" } },
  8: { id: "everyone-or-almost-everyone-felt-it", song: 93 * 16 },
  9: { id: "how-would-you-describe-the-shaking", event: { part: "voice", tag: "How would you describe the shaking?" } },
  10: { id: "did-objects-rattle-topple-over-or-fall-off-shelves", event: { part: "voice", tag: "fall" }, until: 7 },
};

const SUNG: Record<number, { text: string; steps: number[] }> = { 8: { text: "Caused by dancing", steps: [0, 3.4, 6] } };

export const sungOf = ({ parts, bpm }: Song, track: number): Sung | undefined => {
  const sung = SUNG[track];
  if (!sung) return undefined;
  const step = 15 / bpm;
  const count = (part: string, from: number, to: number) => parts[part]!.events.filter(({ sec }) => sec > from && sec < to).length;
  const alone = parts["chant"]!.events.filter(({ sec }) => count("feet", sec - step / 2, sec + 15.5 * step) === 4 && count("kick", sec + step / 2, sec + 15.5 * step) === 0);
  if (alone.length !== 1) throw new Error("song " + track + " has " + alone.length + " bars where only the crowd sings");
  const from = alone[0]!.sec;
  return { track, words: sung.text.split(" ").map((text, index) => [text, from + sung.steps[index]! * step]), until: from + 16 * step };
};

const SPLIT: Record<number, { part: string; words: Array<[string, string]> }> = {
  2: { part: "question", words: [["did", "Did"], ["you", "you"], ["feel", "feel"], ["it", "it"]] },
  5: { part: "voice", words: [["some", "Some"], ["felt", "felt"], ["it", "it,"], ["most", "most"], ["did", "did"], ["not", "not."]] },
  11: { part: "lead", words: [["き", "き"], ["み", "み"], ["が", "が"], ["あ", "歩"], ["き", "き"], ["だ", "だ"], ["す", "す"]] },
};

export const wordsOf = (track: number, options: { parts: Record<string, Event[]>; from: number; knock: number; to: number; place: (sec: number) => number | undefined; step: number }): Note | undefined => {
  const { parts, from, knock, to, place, step } = options;
  const split = SPLIT[track];
  if (split) {
    const events = (parts[split.part] ?? []).filter((event) => event.sec >= from - 0.01 && event.sec < to);
    let index = 0;
    const words = split.words.flatMap(([tag, text]): Array<[string, number]> => {
      while (index < events.length && events[index]!.tag !== tag) index++;
      const event = events[index++];
      return event ? [[text, event.sec]] : [];
    });
    if (words.length !== split.words.length) throw new Error("words of " + track + ": " + words.length);
    return { track, words };
  }
  const whole = WHOLE[track];
  if (!whole) return undefined;
  const line = lines.find((one) => one.id === whole.id)!;
  const start = whole.event ? parts[whole.event.part]?.find((event) => event.tag === whole.event!.tag && event.sec >= from - 0.1)?.sec : place(whole.song! * step);
  if (start === undefined) throw new Error("line of " + track);
  const texts = line.text.split(" ");
  const heard = line.words.filter((_, index) => !whole.merge?.some(([, second]) => second === index));
  if (texts.length !== heard.length) throw new Error("count of " + track);
  return { track, words: texts.slice(0, whole.until).map((text, index): [string, number] => [text, start + heard[index]!.from]).filter(([, sec]) => sec < knock - 0.05) };
};
