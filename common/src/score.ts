import { midi, random, SR, STEPS_PER_BAR } from "./core.ts";

export type Hit = {
  step: number;
  vel: number;
  tag?: string;
  free?: boolean;
};

export type Note = {
  step: number;
  len: number;
  midi: number;
  vel: number;
  glide?: boolean;
  tag?: string;
  free?: boolean;
};

export type Section = { name: string; bar: number; bars: number };

export type Grid = {
  bpm: number;
  bars: number;
  stepSec: number;
  barSec: number;
  length: number;
  sec: (step: number) => number;
  sample: (step: number) => number;
  stepOf: (sec: number) => number;
};

export const at = (bar: number, step = 0): number => bar * STEPS_PER_BAR + step;

export const createGrid = (bpm: number, bars: number, tailSec: number): Grid => {
  const stepSec = 15 / bpm;
  return {
    bpm,
    bars,
    stepSec,
    barSec: stepSec * STEPS_PER_BAR,
    length: Math.ceil((bars * STEPS_PER_BAR * stepSec + tailSec) * SR),
    sec: (step) => step * stepSec,
    sample: (step) => Math.round(step * stepSec * SR),
    stepOf: (sec) => sec / stepSec,
  };
};

export const sections = (parts: ReadonlyArray<readonly [name: string, bars: number]>): Section[] => {
  let bar = 0;
  return parts.map(([name, bars]) => {
    const section = { name, bar, bars };
    bar += bars;
    return section;
  });
};

export const barsOf = (list: readonly Section[]): number =>
  list.reduce((total, section) => Math.max(total, section.bar + section.bars), 0);

export const sectionOf = (list: readonly Section[], name: string): Section => {
  const found = list.find((section) => section.name === name);
  if (found === undefined) throw new Error("区間がありません: " + name);
  return found;
};

const HIT_LEVEL: Record<string, number> = { X: 1, x: 0.8, o: 0.5, g: 0.25 };

export const hits = (
  pattern: string,
  options: { bar?: number; res?: number; vel?: number; tag?: string } = {},
): Hit[] => {
  const res = options.res ?? 1;
  const start = at(options.bar ?? 0);
  const gain = options.vel ?? 1;
  return [...pattern.replaceAll(/[\s|]/gu, "")].flatMap((symbol, index) => {
    if (symbol === "." || symbol === "-") return [];
    const level = HIT_LEVEL[symbol] ?? Number(symbol) / 9;
    if (!Number.isFinite(level)) throw new Error("打点として読めない文字です: " + symbol);
    const hit: Hit = { step: start + index * res, vel: level * gain };
    return [options.tag === undefined ? hit : { ...hit, tag: options.tag }];
  });
};

export const notes = (
  pattern: string,
  options: { bar?: number; res?: number; vel?: number; transpose?: number; gate?: number; tag?: string } = {},
): Note[] => {
  const res = options.res ?? 1;
  const start = at(options.bar ?? 0);
  const out: Note[] = [];
  let open: Note[] = [];
  const tokens = pattern
    .replaceAll("|", " ")
    .split(/\s+/u)
    .filter((token) => token !== "");
  tokens.forEach((token, index) => {
    if (token === "-") {
      for (const note of open) note.len += res;
      return;
    }
    if (token === ".") {
      open = [];
      return;
    }
    const glide = token.startsWith("~");
    const accent = token.endsWith("!") ? 1 : token.endsWith("?") ? 0.5 : 0.8;
    const body = token.replaceAll(/[~!?]/gu, "");
    open = body.split("+").map((name) => ({
      step: start + index * res,
      len: res,
      midi: midi(name) + (options.transpose ?? 0),
      vel: accent * (options.vel ?? 1),
      ...(glide ? { glide } : {}),
      ...(options.tag === undefined ? {} : { tag: options.tag }),
    }));
    out.push(...open);
  });
  const gate = options.gate ?? 1;
  return gate === 1 ? out : out.map((note) => ({ ...note, len: note.len * gate }));
};

type Timed = { step: number };

export const shift = <T extends Timed>(events: readonly T[], bars: number, steps = 0): T[] =>
  events.map((event) => ({ ...event, step: event.step + at(bars, steps) }));

export const repeat = <T extends Timed>(events: readonly T[], everyBars: number, times: number): T[] =>
  Array.from({ length: times }, (_, index) => shift(events, index * everyBars)).flat();

export const within = <T extends Timed>(events: readonly T[], fromBar: number, toBar: number): T[] =>
  events.filter((event) => event.step >= at(fromBar) && event.step < at(toBar));

export const without = <T extends Timed>(events: readonly T[], fromBar: number, toBar: number): T[] =>
  events.filter((event) => event.step < at(fromBar) || event.step >= at(toBar));

export const transpose = (events: readonly Note[], semitones: number): Note[] =>
  events.map((event) => ({ ...event, midi: event.midi + semitones }));

export const swing = <T extends Timed>(events: readonly T[], percent: number): T[] => {
  const delay = percent / 50 - 1;
  return events.map((event) => {
    const position = ((event.step % 2) + 2) % 2;
    const moved = position <= 1 ? position * (1 + delay) : 1 + delay + (position - 1) * (1 - delay);
    return { ...event, step: event.step - position + moved };
  });
};

export const humanize = <T extends Timed & { vel: number }>(
  events: readonly T[],
  seed: string,
  amount = 0.08,
): T[] => {
  const source = random(seed);
  return events.map((event) => ({
    ...event,
    vel: Math.min(1, Math.max(0.02, event.vel * (1 + source.range(-amount, amount)))),
  }));
};

export const byTime = <T extends Timed>(...lists: ReadonlyArray<readonly T[]>): T[] =>
  lists.flat().sort((first, second) => first.step - second.step);
