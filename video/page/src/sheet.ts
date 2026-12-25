import { clamp, smooth } from "../../mv/stage/src/track.ts";
import { damped, HANG } from "../../trailer/src/records.ts";
import type { Hit, Row, Score } from "../../trailer/src/score.ts";
import { DROP, END, PITCH, SEAM, type Spot } from "../../trailer/src/sheet.ts";

export const BAR = 940;
const INSET = 150;
const STRUCK = 230;
const PHRASE = 4;
const SWAYED = 170;
const SWAYS = 1.4;

export type Said = { words: Array<[string, number]>; silent?: true; until?: number; ends?: number };
export type Phrase = { from: number; to: number; bar: number; bars: number; beat: boolean; drop: boolean };

type Head = { waits: Array<[number, number]>; said: Said[]; sections: Array<[number, number, string]>; seam: number; turn: number };

export class Tune {
  readonly row: Row;
  readonly bar: number;
  readonly waits: Array<[number, number]>;
  readonly doors: number[];
  said: Said[];
  readonly seam: number;
  readonly turn: number;
  readonly phrases: Phrase[];
  readonly beats: Hit[];

  constructor(
    readonly score: Score,
    readonly line: number,
  ) {
    const row = (this.row = score.rows[0]!);
    const bar = (this.bar = row.step * 16);
    const { waits, said, sections, seam, turn } = score.head as Head;
    this.waits = waits;
    this.doors = line === 10 ? (row.parts["door"] ?? []).map(({ sec }) => sec) : [];
    this.said = said;
    this.seam = seam;
    this.turn = turn;
    this.beats = score.hits(row, Object.keys(row.parts).filter((part) => /(^|-)(kick|snare)$/.test(part)));
    const spans = sections.flatMap(([from, bars]) => {
      const cuts = Array.from({ length: Math.max(1, Math.round(bars / PHRASE)) }, (_, index) => from + index * PHRASE);
      return cuts.map((at, index) => [at, (cuts[index + 1] ?? from + bars) - at] as const);
    });
    let before = false;
    this.phrases = spans.map(([at, bars]) => {
      const [from, to] = [at * bar, (at + bars) * bar];
      const beat = this.beats.filter((hit) => hit.sec > from - 0.02 && hit.sec < to - 0.02).length >= bars * 1.5;
      const drop = beat && (!before || waits.some((wait) => wait[1] > wait[0] && Math.abs(wait[1] - from) < 0.03));
      before = beat;
      return { from, to, bar: at, bars, beat, drop };
    });
  }

  section(name: string) {
    const [bar, bars] = (this.score.head as Head).sections.find((section) => section[2] === name) ?? [Infinity, 0];
    return { from: bar, to: bar + bars };
  }

  phraseAt(sec: number) {
    const { phrases } = this;
    return phrases[Math.max(0, phrases.findLastIndex((phrase) => phrase.from <= sec + 1e-3))]!;
  }

  held(sec: number) {
    return this.waits.some(([knock, drop]) => sec >= knock - 0.004 && sec < drop - 0.002) || this.said.some(({ words, ends }) => ends && sec >= words[0]![1] - 0.05 && sec < ends);
  }

  asked(sec: number) {
    return sec - (this.said.findLast(({ ends }) => ends && ends <= sec)?.ends ?? -Infinity);
  }

  sway(sec: number) {
    const since = this.asked(sec);
    return since < SWAYS ? (this.line === 6 ? -SWAYED : SWAYED) * damped(since) : 0;
  }
}

const SLIP = 64;

const riseOf = (tune: Tune) => {
  const { line, bar, row } = tune;
  if (line === 6) return () => HANG;
  if (line === 0) return (sec: number) => 64 * (1 - Math.cos((sec / bar / 4.75) * Math.PI * 2));
  if (line === 5) return (sec: number) => 78 * Math.sin((sec / bar) * 0.75 * Math.PI * 2);
  if (line === 3)
    return (sec: number) => {
      const { from, to, beat } = tune.phraseAt(sec);
      const far = clamp((sec - from) / (to - from));
      return beat ? 112 * (far < 0.76 ? far / 0.76 : smooth(1, 0.76, far)) : 0;
    };
  if (line === 9)
    return (sec: number) => {
      const { from, to, beat } = tune.phraseAt(sec);
      if (!beat) return 0;
      const slips = [22, 44].reduce((sum, step) => sum + SLIP * smooth(from + step * row.step, from + step * row.step + 0.024, sec), 0);
      return slips - 2 * SLIP * clamp((sec - from) / (to - from));
    };
  return () => 0;
};

export class SongPath {
  readonly wide: number;
  readonly round: number;
  readonly lines: number;
  private readonly start: number;
  private readonly pace: number;
  private readonly lift: (sec: number) => number;

  constructor(tune: Tune) {
    this.round = tune.turn * BAR;
    this.wide = this.round - SEAM;
    this.start = this.round - tune.seam * BAR + (tune.seam ? INSET : STRUCK);
    this.pace = BAR / tune.bar;
    this.lift = riseOf(tune);
    this.lines = this.lineOf(this.far(tune.score.seconds)) + 1;
  }

  private lineOf(far: number) {
    return Math.floor((far + SEAM / 2) / this.round);
  }

  far(sec: number) {
    return this.start + sec * this.pace;
  }

  sec(far: number) {
    return (far - this.start) / this.pace;
  }

  rise(sec: number) {
    return this.lift(sec);
  }

  base(far: number) {
    return (-PITCH * far) / this.round;
  }

  spot(sec: number): Spot {
    const far = this.far(sec);
    const line = this.lineOf(far);
    return { x: far - line * this.round, y: this.base(far) + this.rise(sec), line };
  }

  get turn() {
    return this.round / this.pace;
  }
}

export const inRow = (phrase: Phrase, sec: number) => DROP + (END - DROP) * clamp((sec - phrase.from) / (phrase.to - phrase.from));
