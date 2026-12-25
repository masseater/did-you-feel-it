import type { Moves } from "../../mv/stage/src/pose.ts";
import { Trace } from "../../mv/stage/src/trace.ts";
import { smooth } from "../../mv/stage/src/track.ts";
import { Crowd, knock, lengthOf, lettering, place, TITLES } from "../../trailer/src/marks.ts";
import { ink, wordOf } from "../../trailer/src/pen.ts";
import { damped, dice, recordOf, SOLID, WIPED } from "../../trailer/src/records.ts";
import { arriving, hearing, PLAYS, type Cue, type Desk, type Shot } from "../../trailer/src/rows.ts";
import { returning, returnOf } from "./return.ts";
import { actOf, homeOf, strolling, type Act } from "./scenes.ts";
import { inRow, type Phrase, type Said, type SongPath, type Tune } from "./sheet.ts";

export type Span = { from: number; to: number; line: number; y: number; high: number; words: Array<{ sec: number; done: number; end: number }> };

const GAP = 0.62;
export const NOTE = 84;
const LONGEST = 3300;
const OVER = 236;
const AHEAD = 110;

const ASKED = ["Did", "you", "feel"];
const SLOWEST = 2.3;
const ROOM = 900;
const LARGEST = 130;

export const askedOf = (tune: Tune, path: SongPath): Said[] => {
  const asking = (part: string) => (tune.row.parts[part] ?? []).filter((hit) => hit.tag === "ask").map(({ sec }) => sec);
  const notes = [...new Set(Object.keys(tune.row.parts).filter((part) => part !== "needle").flatMap(asking))].sort((a, b) => a - b);
  const said = tune.said.map((one) => (one.silent && one.words.at(-1)![0] === "it?" ? { ...one, words: one.words.slice(0, -1), ends: one.words.at(-1)![1] } : one));
  const asked = asking("needle").flatMap((ends): Said[] => {
    const secs = notes.filter((sec) => sec > ends - SLOWEST && sec < ends).slice(0, ASKED.length);
    const from = secs[0];
    if (from === undefined || secs.length < ASKED.length || tune.phraseAt(from).beat || path.wide - path.spot(from).x < ROOM) return [];
    return said.some(({ words }) => words[0]![1] < ends && words.at(-1)![1] > from - 0.3) ? [] : [{ words: ASKED.map((text, index): [string, number] => [text, secs[index]!]), ends }];
  });
  return [...said, ...asked].sort((a, b) => a.words[0]![1] - b.words[0]![1]);
};

export const wordsOf = (tune: Tune, path: SongPath, acts: Act[]) => {
  const trace = new Trace();
  const spans: Span[] = [];
  tune.said.forEach(({ words, silent, until, ends }, turn) => {
    const drawn = words.map(([text], index) => wordOf(text, tune.line * 13 + turn * 3 + index * 5 + 2));
    const spot = path.spot(words[0]![1]);
    const units = drawn.reduce((sum, word) => sum + word.end + GAP, -GAP);
    const room = until ?? (silent && tune.waits.find(([knock, drop]) => words[0]![1] >= knock - 0.05 && words[0]![1] < drop)?.[1]);
    const still = silent || !!ends;
    const scale = ends ? Math.min(LARGEST, (path.spot(ends).x - spot.x - 20) / units) : Math.min(NOTE, (room ? path.spot(room).x - spot.x - 200 : LONGEST) / units);
    const long = units * scale;
    const over = still ? 0 : Math.max(0, spot.x + AHEAD + long - (path.wide - 90));
    const next = over > path.round - spot.x;
    const start = still ? spot.x : next ? AHEAD : spot.x + AHEAD - over;
    const line = spot.line + Number(next);
    const far = line * path.round + start;
    const rise = [0, 0.25, 0.5, 0.75, 1].reduce((sum, u) => sum + path.rise(path.sec(far + long * u)) / 5, 0);
    const above = actOf(acts, tune.phraseAt(words[0]![1]))?.above?.(words[0]![1]) ?? 0;
    const lift = still ? (tune.line === 6 ? -44 - scale : 44 + above) : tune.line === 6 ? OVER - 640 : OVER;
    const level = (x: number) => path.base(line * path.round + x) + (ends ? path.rise(path.sec(line * path.round + x)) : rise) + lift;
    const calm = ends && Math.min(ends + 0.6, ...[...tune.phrases.filter((phrase) => phrase.beat), ...fillsOf(tune)].flatMap(({ from }) => (from > ends ? from - 0.03 : [])));
    let free = start;
    const written: Span["words"] = [];
    words.forEach(([, sec], index) => {
      const x = still ? Math.max(free, Math.min(path.spot(sec).x, start + long - drawn.slice(index).reduce((sum, word) => sum + word.end + GAP, -GAP) * scale)) : free;
      free = x + (drawn[index]!.end + GAP) * scale;
      const next = words[index + 1]?.[1];
      const pace = until ? (next ?? sec + (until - sec) * 0.7) - sec : Math.min(0.3, (next ?? sec + 0.34) - sec);
      written.push({ sec, done: sec + pace, end: x + drawn[index]!.end * scale });
      ink(trace, drawn[index]!, x, level(x + (drawn[index]!.end * scale) / 2), scale, (u) => sec + u * pace);
    });
    spans.push({ from: start - 90, to: room ? path.spot(room).x - 20 : calm ? path.spot(calm).x : start + long + 140, line, y: level(start + long / 2), high: scale, words: written });
  });
  return { trace, spans };
};

const TITLE = 150;
const CLEAR = 310;

export const titleOf = (tune: Tune, path: SongPath) => {
  const trace = new Trace();
  const lines = TITLES[tune.line]!;
  const seed = tune.line * 7 + 3;
  const wide = Math.max(...lines.map((text) => lengthOf(text, seed) * TITLE)) + (tune.seam ? 0 : CLEAR);
  const from = path.far(0) - 150 - wide;
  const y = path.base(from);
  const total = lines.join("").length;
  let written = 0;
  lines.forEach((text, index) => {
    const [start, part] = [written / total, text.length / total];
    written += text.length;
    lettering(trace, text, from, y + 110 + (lines.length - 1 - index) * TITLE * 2.55, TITLE, seed, (u) => (start + u * part) * 1.4 - 1.5);
  });
  return { trace, wide };
};

const STROKE = 8.5;
const TALL = 205;

const zigzag = (tune: Tune) => {
  const { score } = tune;
  const cells = Array.from({ length: Math.floor(score.seconds * 20) }, (_, index) => score.loud(index / 20)).sort((a, b) => a - b);
  const most = Math.max(0.02, cells[Math.floor(cells.length * 0.94)]!);
  return (sec: number, stroke: number) => (4 + TALL * (tune.line === 6 ? 0.42 : 1) * Math.min(1.12, score.loud(sec) / most) ** 0.72 * (0.42 + 0.58 * dice(stroke + tune.line * 1000))) * (stroke % 2 ? 1 : -1);
};

const day = (tune: Tune, home: { from: number; to: number }, sec: number, stroke: number) => {
  const at = sec / tune.bar;
  const bar = Math.floor(at + 1e-4);
  const still = bar >= home.from && bar < home.to;
  const high = still ? 46 : bar % 7 < 5 ? 116 : 30;
  return (stroke % 2 ? 1 : -1) * (high * Math.sin(Math.PI * Math.min(1, Math.max(0, at - bar))) ** 0.7 + 6) * (0.45 + 0.55 * dice(stroke));
};

const swinging = ({ row, line }: Tune) => {
  const hits = line === SOLID || line === WIPED ? [] : [...(row.parts["pulse"] ?? []).map(({ sec }) => ({ sec, high: 150 })), ...["sub", "bass"].flatMap((part) => (row.parts[part] ?? []).filter((hit) => hit.tag === "settle").map(({ sec }) => ({ sec, high: 84 })))].sort((a, b) => a.sec - b.sec || a.high - b.high);
  let next = 0;
  return (sec: number) => {
    while (next < hits.length && hits[next]!.sec <= sec) next++;
    const hit = hits[next - 1];
    return hit && sec - hit.sec < 1.2 ? hit.high * damped(sec - hit.sec) : 0;
  };
};

export const groundOf = (tune: Tune, path: SongPath, acts: Act[]) => {
  const { score, row, line, phrases } = tune;
  const trace = new Trace();
  const heavy = new Trace();
  const tall = zigzag(tune);
  const fine = line === SOLID ? 480 : 240;
  const records = new Map<Phrase, ReturnType<typeof recordOf>>();
  const recordIn = (phrase: Phrase) => {
    const known = records.get(phrase);
    if (known) return known;
    const made = recordOf(score, { ...row, drop: phrase.from, end: phrase.to }, line === 10 ? 0 : line);
    records.set(phrase, made);
    return made;
  };
  const calm = new Map(
    phrases.map((phrase) => {
      const share = actOf(acts, phrase)?.calm ?? 1;
      return [phrase, typeof share === "number" ? () => share : share] as const;
    }),
  );
  let last = -1e9;
  let stroke = 0;
  let solid = false;
  let line_ = -1;
  let after = -1e9;
  const last_ = phrases.at(-1)!;
  const swing = swinging(tune);
  const home = homeOf(tune);
  for (let index = 0; index < score.seconds * fine; index++) {
    const sec = index / fine;
    const { x, y, line: now } = path.spot(sec);
    if (now !== line_) {
      trace.lift(4);
      heavy.lift(4);
      line_ = now;
      last = -1e9;
    }
    if (x < 26 || x > path.wide - 26) continue;
    const phrase = tune.phraseAt(sec);
    const asked = tune.asked(sec);
    const sway = tune.sway(sec);
    if (tune.held(sec)) {
      if (x - last < (sway ? STROKE : 20)) continue;
      if (solid) trace.lift();
      solid = false;
      last = x;
      trace.add(x, y, sway, sec);
      continue;
    }
    const jagged = line === 10 || !phrase.beat;
    if (jagged && x - last < STROKE) continue;
    if (jagged || x - last > 3 || line === SOLID) {
      last = x;
      if (jagged) stroke++;
      const thick = line === SOLID && phrase.beat;
      if (phrase.beat) after = sec;
      const past = sec - after;
      const settle = !phrase.beat && past < 1 && sec < last_.to ? 150 * damped(past) : 0;
      const wave = swing(sec) + (!phrase.beat ? tall(sec, stroke) * calm.get(phrase)!(sec) * smooth(0.7, 1.6, asked) + settle + sway : line === 10 ? day(tune, home, sec, stroke) : recordIn(phrase).wave(sec, inRow(phrase, sec), stroke));
      if (thick !== solid) (thick ? trace : heavy).lift();
      solid = thick;
      (thick ? heavy : trace).add(x, y, wave, sec);
    }
  }
  trace.lift(4);
  heavy.lift(4);
  return { trace, heavy };
};

export const knocksOf = (tune: Tune, path: SongPath, spans: Span[]) => {
  const trace = new Trace();
  for (const sec of [...tune.waits.map(([sec]) => sec), ...tune.doors]) {
    const { x, y, line } = path.spot(sec);
    const under = spans.some((span) => span.line === line && x > span.from && x < span.to);
    knock(trace, x, y, sec, (tune.line === 6 ? -1 : 1) * (under ? -1 : 1));
  }
  return trace;
};

const MORE = ["snare", "kick"];
const SUNG: Record<number, string[]> = { 0: ["calls", "solo"], 11: ["flute", "soprano"] };
const THINNER = [1, 0.88, 0.76, 0.66, 0.56, 0.48];
const LANDS = 16 / 11;
const BREAK = 8;

export type Fill = { from: number; to: number; struck: Cue[] };

export const fillsOf = ({ row }: Tune) => {
  const hits = Object.values(row.parts)
    .flatMap((all) => all.filter((hit) => hit.tag === "loosen").map(({ sec }) => ({ sec })))
    .sort((a, b) => a.sec - b.sec)
    .filter((hit, index, all) => !index || hit.sec - all[index - 1]!.sec > 0.01);
  return Array.from({ length: Math.floor(hits.length / THINNER.length) }, (_, turn): Fill => {
    const six = hits.slice(turn * THINNER.length, (turn + 1) * THINNER.length);
    const [{ sec: from }, { sec: last }] = [six[0]!, six.at(-1)!];
    return { from, to: from + (last - from) * LANDS, struck: six.map(({ sec }) => ({ sec, strong: true })) };
  });
};

const thinned = (shots: Shot[], struck: Cue[]) =>
  shots.map((shot) => {
    const thinner = THINNER[struck.findIndex((cue) => cue.sec === shot.strike)]!;
    return { ...shot, bold: shot.bold * thinner, thin: shot.thin * thinner, body: shot.body * thinner };
  });

export const crowdOf = function* (tune: Tune, path: SongPath, moves: Moves, spans: Span[], acts: Act[]) {
  const { score, row, line, phrases } = tune;
  const crowd = new Crowd();
  const opened = phrases.findIndex((phrase) => phrase.drop && phrase.from > tune.waits[0]![0]);
  const inside = ({ strike }: Shot) => {
    const { x, line: on } = path.spot(strike);
    return spans.some((span) => span.line === on && x > span.from && x < span.to);
  };
  const back = line === 11 ? returnOf(score, row) : undefined;
  const until = back ? back.asked[0]![0]!.sec - 0.1 : Infinity;
  const fills = fillsOf(tune);
  for (const phrase of phrases) {
    if (phrase.from > until) break;
    const desk: Desk = { score, row: { ...row, from: phrase.from, knock: phrase.from, drop: phrase.from, end: phrase.to - 0.026 }, line, path, moves, flowing: !phrase.drop, ...(SUNG[line] && !phrase.beat ? { more: SUNG[line] } : {}) };
    const act = actOf(acts, phrase);
    const usual = line === 11 ? hearing : line === 1 && (!phrase.beat || phrases.indexOf(phrase) < opened) ? strolling : PLAYS[line]!;
    let shots = act ? act.play(desk, phrase) : usual(desk);
    const count = new Set(shots.map((shot) => shot.strike)).size;
    if (phrase.beat && !act) {
      const drummed = () => usual({ ...desk, more: MORE });
      if (count < phrase.bars * 1.8) shots = drummed();
      const within = (from: number) => (sec: number) => sec >= from && sec < from + tune.bar;
      const alone = Array.from({ length: phrase.bars }, (_, at) => within(phrase.from + at * tune.bar - 0.02)).filter((inBar) => tune.beats.filter(({ sec }) => inBar(sec)).length >= BREAK && !shots.some(({ strike }) => inBar(strike)));
      if (alone.length) shots = [...shots, ...drummed().filter(({ strike }) => alone.some((inBar) => inBar(strike)))];
    }
    for (const { from, to, struck } of fills) {
      if (from < phrase.from - 0.02 || from > phrase.to - 0.02) continue;
      shots = [...shots.filter(({ strike }) => strike < from - 0.02 || strike > to - 0.02), ...thinned((act?.struck ?? usual)({ ...desk, struck, flowing: true }), struck)];
    }
    place(crowd, shots.filter((shot) => !inside(shot) && shot.strike < until), line);
    yield crowd;
  }
  if (line === 11) place(crowd, [...arriving({ score, row, line, path, moves }), ...(back ? returning({ score, row, line, path, moves }, back) : [])], line);
  return crowd;
};
