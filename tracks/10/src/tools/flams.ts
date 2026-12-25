import { readFileSync } from "node:fs";
import { highpass, readAudio, SR, toMono } from "../../../../common/src/index.ts";

type Event = { sec: number; bar: number; step: number };
type Part = { stem: string; events: Event[] };

const REACH = { fromMs: 30, toMs: 4 };
const RISE_DB = 7;
const DIP_DB = 4;
const CLIMB_DB = 6;
const QUIETER_DB = 14;
const STRONG = 0.6;

const [out, wanted, ...options] = process.argv.slice(2);
if (out === undefined || wanted === undefined) throw new Error("使い方: node src/tools/flams.ts 曲の out フォルダ パート,パート [--list]");

const { parts } = JSON.parse(readFileSync(out + "/events.json", "utf8")) as { parts: Record<string, Part> };
const names = wanted.split(",");
const partOf = (name: string): Part => {
  const part = parts[name];
  if (part === undefined) throw new Error("パートがありません: " + name);
  return part;
};
const { stem } = partOf(names[0]!);

const mono = toMono(highpass(readAudio(out + "/stems/" + stem + ".wav"), 1200, 24));
const cell = SR / 1000;
const levels = Float64Array.from({ length: Math.floor(mono.length / cell) }, (_, ms) => {
  let power = 0;
  for (let index = 0; index < cell; index += 1) power += mono[ms * cell + index]! ** 2;
  return 10 * Math.log10(power / cell + 1e-10);
});

const loudest = (fromMs: number, toMs: number): number => {
  let best = -100;
  for (let ms = Math.max(0, fromMs); ms <= Math.min(levels.length - 1, toMs); ms += 1) best = Math.max(best, levels[ms]!);
  return best;
};

const written = Object.values(parts)
  .filter((part) => part.stem === stem)
  .flatMap(({ events }) => events.map(({ sec }) => sec * 1000))
  .toSorted((one, other) => one - other);
const isWritten = (ms: number): boolean => {
  let low = 0;
  let high = written.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (written[middle]! < ms - 3) low = middle + 1;
    else high = middle;
  }
  return low < written.length && written[low]! <= ms + 3;
};

const events = names.flatMap((name) => partOf(name).events).toSorted((one, other) => one.sec - other.sec);
const hits = events.map((event) => {
  const ms = Math.round(event.sec * 1000);
  return { ...event, ms, peak: loudest(ms - 1, ms + 12) };
});
const strongFrom = hits.map(({ peak }) => peak).toSorted((one, other) => one - other)[Math.floor(hits.length * STRONG)]!;

const earlyHead = (ms: number, peak: number): number | undefined => {
  for (let place = Math.max(4, ms - REACH.fromMs); place <= ms - REACH.toMs; place += 1) {
    const before = (levels[place - 2]! + levels[place - 3]! + levels[place - 4]!) / 3;
    const head = loudest(place, place + 2);
    if (head - before < RISE_DB || peak - head > QUIETER_DB || isWritten(place + 1)) continue;
    let crest = place;
    for (let near = place; near <= place + 4 && near < ms + 2; near += 1) if (levels[near]! > levels[crest]!) crest = near;
    let valley = 100;
    for (let near = crest; near < ms + 4; near += 1) valley = Math.min(valley, levels[near]!);
    if (levels[crest]! - valley >= DIP_DB && peak - valley >= CLIMB_DB) return ms - place;
  }
  return undefined;
};

const doubled = hits.flatMap(({ bar, step, ms, peak }) => {
  const earlyMs = earlyHead(ms, peak);
  return earlyMs === undefined ? [] : [{ bar, step, earlyMs, strong: peak >= strongFrom }];
});

const share = (some: number, all: number): string => String(some) + "/" + String(all) + " (" + ((100 * some) / Math.max(1, all)).toFixed(1) + "%)";
console.log(
  [
    names.join("+"),
    "二度打ち " + share(doubled.length, hits.length),
    "強い打だけ " + share(doubled.filter(({ strong }) => strong).length, hits.filter(({ peak }) => peak >= strongFrom).length),
    "早い頭の中央値 " + String(doubled.map(({ earlyMs }) => earlyMs).toSorted((one, other) => one - other)[doubled.length >> 1] ?? 0) + " ms",
  ].join("  "),
);
if (options.includes("--list")) console.log(doubled.map(({ bar, step, earlyMs }) => String(bar) + "." + String(step) + "(-" + String(earlyMs) + "ms)").join(" "));
