import { posed, type Name } from "../../mv/stage/src/people.ts";
import type { Moves } from "../../mv/stage/src/pose.ts";
import { Trace } from "../../mv/stage/src/trace.ts";
import { clamp, mix } from "../../mv/stage/src/track.ts";
import { Crowd, knock, lengthOf, lettering, place, TITLES } from "../../trailer/src/marks.ts";
import { ink, wordOf } from "../../trailer/src/pen.ts";
import { damped, dice, recordOf, SOLID, WIPED } from "../../trailer/src/records.ts";
import { arriving, cues, expose, hearing, PLAYS, stepped, type Choice, type Cue, type Desk, type Shot } from "../../trailer/src/rows.ts";
import { returning, returnOf } from "./return.ts";
import { inRow, type Phrase, type SongPath, type Tune } from "./sheet.ts";

export type Span = { from: number; to: number; line: number; y: number; high: number; words: Array<{ sec: number; done: number; end: number }> };

const GAP = 0.62;
export const NOTE = 84;
const LONGEST = 3300;
const OVER = 236;
const AHEAD = 110;

export const wordsOf = (tune: Tune, path: SongPath) => {
  const trace = new Trace();
  const spans: Span[] = [];
  tune.said.forEach(({ words, silent, until }, turn) => {
    const drawn = words.map(([text], index) => wordOf(text, tune.line * 13 + turn * 3 + index * 5 + 2));
    const spot = path.spot(words[0]![1]);
    const units = drawn.reduce((sum, word) => sum + word.end + GAP, -GAP);
    const room = until ?? (silent && tune.waits.find(([knock, drop]) => words[0]![1] >= knock - 0.05 && words[0]![1] < drop)?.[1]);
    const scale = Math.min(NOTE, (room ? path.spot(room).x - spot.x - 200 : LONGEST) / units);
    const long = units * scale;
    const over = silent ? 0 : Math.max(0, spot.x + AHEAD + long - (path.wide - 90));
    const next = over > path.round - spot.x;
    const start = silent ? spot.x : next ? AHEAD : spot.x + AHEAD - over;
    const line = spot.line + Number(next);
    const far = line * path.round + start;
    const rise = [0, 0.25, 0.5, 0.75, 1].reduce((sum, u) => sum + path.rise(path.sec(far + long * u)) / 5, 0);
    const lift = silent ? 44 : tune.line === 6 ? OVER - 640 : OVER;
    const level = (x: number) => path.base(line * path.round + x) + rise + lift;
    let free = start;
    const written: Span["words"] = [];
    words.forEach(([, sec], index) => {
      const x = silent ? Math.max(free, Math.min(path.spot(sec).x, start + long - drawn.slice(index).reduce((sum, word) => sum + word.end + GAP, -GAP) * scale)) : free;
      free = x + (drawn[index]!.end + GAP) * scale;
      const next = words[index + 1]?.[1];
      const pace = until ? (next ?? sec + (until - sec) * 0.7) - sec : Math.min(0.3, (next ?? sec + 0.34) - sec);
      written.push({ sec, done: sec + pace, end: x + drawn[index]!.end * scale });
      ink(trace, drawn[index]!, x, level(x + (drawn[index]!.end * scale) / 2), scale, (u) => sec + u * pace);
    });
    spans.push({ from: start - 90, to: room ? path.spot(room).x - 20 : start + long + 140, line, y: level(start + long / 2), high: scale, words: written });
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

const homeOf = (tune: Tune) => ({ from: tune.section("pre1").from, to: tune.section("chorus3").from });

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

export const groundOf = (tune: Tune, path: SongPath) => {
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
    if (tune.held(sec)) {
      if (x - last < 20) continue;
      if (solid) trace.lift();
      solid = false;
      last = x;
      trace.add(x, y, 0, sec);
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
      const wave = swing(sec) + (!phrase.beat ? tall(sec, stroke) + settle : line === 10 ? day(tune, home, sec, stroke) : recordIn(phrase).wave(sec, inRow(phrase, sec), stroke));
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

export type Fill = { from: number; to: number; struck: Cue[] };

const strolling = (desk: Desk) => expose(desk, cues(desk, ["kick", "snare"]), (sec) => stepped(desk.moves, "walker", desk.path.far(sec)));

const stepping = (desk: Desk, struck: Cue[], name: Name, size = 1) => expose(desk, struck, (sec, index) => ({ pose: posed(desk.moves, name, index * 0.5 + (sec - struck[index]!.sec) * 0.9) }), { size });

const STREET: Array<[Name, number]> = [
  ["commuter", 1],
  ["child", 0.7],
  ["stroller", 0.97],
  ["walker", 1],
  ["elder", 0.94],
  ["porter", 1],
  ["strider", 0.98],
];
const NEARER = [0.5, 1] as const;
const KNOCKING = 0.15;

const walked = (desk: Desk, name: Name, size = 1): Choice => (sec) => stepped(desk.moves, name, desk.path.far(sec), size);

const passing = (desk: Desk) => {
  const first = Math.round(desk.row.drop / (desk.row.step * 16));
  return cues(desk, ["walkers", "march", "lead", "harmony"], { gap: 0.1, strong: ["walkers", "march"] }).flatMap((cue, index) => {
    const [name, size] = STREET[(first + index) % STREET.length]!;
    return expose(desk, [cue], walked(desk, name, size), { size });
  });
};

const coming = (desk: Desk, from: number, to: number) =>
  cues(desk, ["running"], { strong: ["running"] }).flatMap((cue) => {
    const size = mix(...NEARER, clamp((cue.sec - from) / (to - from)));
    return expose(desk, [cue], walked(desk, "runner", size), { size });
  });

const knocking = (desk: Desk, sec: number) => expose(desk, [{ sec, strong: true }], () => ({ pose: posed(desk.moves, "washer", KNOCKING) }), { bold: 6.6, thin: 3.4 });

const sundayOf = (tune: Tune) => {
  const { row, bar, doors } = tune;
  const [home, steps, last] = [homeOf(tune), tune.section("steps"), tune.section("lastweek")];
  const arrival = row.parts["arrival"]?.[0]?.sec ?? Infinity;
  return (desk: Desk, phrase: Phrase): Shot[] => {
    if (desk.struck) return row.parts["children"]?.some((hit) => hit.sec === desk.struck![0]!.sec) ? stepping(desk, desk.struck, "child", 0.72) : stepping(desk, desk.struck, "stroller");
    if (phrase.bar >= last.from) return [...coming(desk, last.from * bar, arrival), ...doors.filter((sec) => sec >= phrase.from).flatMap((sec) => knocking(desk, sec))];
    if (phrase.bar >= steps.from && phrase.bar < steps.to) return expose(desk, cues(desk, ["march"], { strong: ["march"] }), walked(desk, "stroller"));
    if (phrase.bar >= home.from && phrase.bar < home.to) return PLAYS[10]!(desk).filter((shot) => shot.strike !== desk.row.end);
    const door = doors.find((sec) => sec > phrase.from - 0.02 && sec < phrase.to);
    return door === undefined ? passing(desk) : [...passing(desk).filter((shot) => shot.strike < door - 0.02 || shot.strike > door + bar), ...knocking(desk, door)];
  };
};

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

export const crowdOf = function* (tune: Tune, path: SongPath, moves: Moves, spans: Span[]) {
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
  const sunday = line === 10 ? sundayOf(tune) : undefined;
  for (const phrase of phrases) {
    if (phrase.from > until) break;
    const desk: Desk = { score, row: { ...row, from: phrase.from, knock: phrase.from, drop: phrase.from, end: phrase.to - 0.026 }, line, path, moves, flowing: !phrase.drop, ...(SUNG[line] && !phrase.beat ? { more: SUNG[line] } : {}) };
    const play = sunday ? (desk: Desk) => sunday(desk, phrase) : line === 11 ? hearing : line === 1 && (!phrase.beat || phrases.indexOf(phrase) < opened) ? strolling : PLAYS[line]!;
    let shots = play(desk);
    const count = new Set(shots.map((shot) => shot.strike)).size;
    if (phrase.beat && count < phrase.bars * 1.8 && !sunday) shots = play({ ...desk, more: MORE });
    for (const { from, to, struck } of fills) {
      if (from < phrase.from - 0.02 || from > phrase.to - 0.02) continue;
      shots = [...shots.filter(({ strike }) => strike < from - 0.02 || strike > to - 0.02), ...thinned(play({ ...desk, struck, flowing: true }), struck)];
    }
    place(crowd, shots.filter((shot) => !inside(shot) && shot.strike < until), line);
    yield crowd;
  }
  if (line === 11) place(crowd, [...arriving({ score, row, line, path, moves }), ...(back ? returning({ score, row, line, path, moves }, back) : [])], line);
  return crowd;
};
