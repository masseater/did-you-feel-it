import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { STEPS_PER_BAR } from "./core.ts";
import type { Hit, Note, Section } from "./score.ts";

const TICKS_PER_STEP = 240;

export type MidiPart = {
  name: string;
  notes: Note[];
  drum: boolean;
};

type Message = { tick: number; order: number; bytes: number[] };

const variable = (value: number): number[] => {
  const bytes = [value & 0x7f];
  let rest = value >>> 7;
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80);
    rest >>>= 7;
  }
  return bytes;
};

const text = (type: number, value: string): number[] => {
  const bytes = [...Buffer.from(value, "utf8")];
  return [0xff, type, ...variable(bytes.length), ...bytes];
};

const chunk = (messages: Message[]): Buffer => {
  const sorted = messages.toSorted((first, second) => first.tick - second.tick || first.order - second.order);
  const body: number[] = [];
  let previous = 0;
  for (const message of sorted) {
    body.push(...variable(message.tick - previous), ...message.bytes);
    previous = message.tick;
  }
  body.push(0, 0xff, 0x2f, 0);
  const header = Buffer.alloc(8);
  header.write("MTrk", 0, "latin1");
  header.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, Buffer.from(body)]);
};

const conductor = (title: string, bpm: number, list: readonly Section[]): Buffer => {
  const micros = Math.round(60_000_000 / bpm);
  return chunk([
    { tick: 0, order: 0, bytes: text(0x03, title) },
    { tick: 0, order: 1, bytes: [0xff, 0x51, 3, (micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff] },
    { tick: 0, order: 2, bytes: [0xff, 0x58, 4, 4, 2, 24, 8] },
    ...list.map((section) => ({
      tick: section.bar * STEPS_PER_BAR * TICKS_PER_STEP,
      order: 3,
      bytes: text(0x06, section.name),
    })),
  ]);
};

type Lane = { channel: number; cents: number; until: number };

const BEND_SEMITONES = 2;

const centsOf = (note: Note): number => Math.round((note.midi - Math.round(note.midi)) * 100);

const tickOf = (step: number): number => Math.max(0, Math.round(step * TICKS_PER_STEP));

const rangeBytes = (channel: number): number[][] =>
  [
    [101, 0],
    [100, 0],
    [6, BEND_SEMITONES],
    [38, 0],
  ].map(([control, value]) => [0xb0 | channel, control!, value!]);

const bendBytes = (channel: number, cents: number): number[] => {
  const value = Math.max(0, Math.min(16383, Math.round(8192 + (cents / (BEND_SEMITONES * 100)) * 8192)));
  return [0xe0 | channel, value & 0x7f, value >> 7];
};

const laneFor = (lanes: Lane[], cents: number, tick: number): Lane =>
  lanes.find((lane) => lane.cents === cents) ??
  lanes.filter((lane) => lane.until <= tick).toSorted((first, second) => first.until - second.until)[0] ??
  lanes.toSorted((first, second) => Math.abs(first.cents - cents) - Math.abs(second.cents - cents))[0]!;

const track = (part: MidiPart, home: number): Buffer => {
  const messages: Message[] = [{ tick: 0, order: 0, bytes: text(0x03, part.name) }];
  const spare = part.drum ? [] : Array.from({ length: 15 }, (_, index) => (home + index + 1) % 16).filter((channel) => channel !== 9);
  const lanes = [home, ...spare].map((channel): Lane => ({ channel, cents: 0, until: 0 }));
  const bent = new Set<number>();
  const placed = part.notes
    .toSorted((first, second) => first.step - second.step)
    .map((note) => {
      const tick = tickOf(note.step);
      const cents = part.drum ? 0 : centsOf(note);
      const lane = laneFor(lanes, cents, tick);
      if (lane.cents !== cents && lane.until <= tick) {
        if (!bent.has(lane.channel)) rangeBytes(lane.channel).forEach((bytes, index) => messages.push({ tick: 0, order: 0.1 + index / 100, bytes }));
        bent.add(lane.channel);
        messages.push({ tick, order: 1.5, bytes: bendBytes(lane.channel, cents) });
        lane.cents = cents;
      }
      lane.until = Math.max(lane.until, tickOf(note.step + note.len));
      return { note, channel: lane.channel, key: Math.max(0, Math.min(127, Math.round(note.midi))) };
    });
  for (const group of Map.groupBy(placed, ({ channel, key }) => channel * 128 + key).values()) {
    group.forEach(({ note, channel, key }, index) => {
      const start = tickOf(note.step);
      const next = group[index + 1];
      const limit = next === undefined ? Number.POSITIVE_INFINITY : Math.round(next.note.step * TICKS_PER_STEP);
      const end = Math.max(start + 1, Math.min(limit, Math.round((note.step + note.len) * TICKS_PER_STEP)));
      const velocity = Math.max(1, Math.min(127, Math.round(note.vel * 127)));
      messages.push({ tick: start, order: 2, bytes: [0x90 | channel, key, velocity] });
      messages.push({ tick: end, order: 1, bytes: [0x80 | channel, key, 0] });
    });
  }
  return chunk(messages);
};

export const writeMidi = (
  path: string,
  options: { title: string; bpm: number; sections: readonly Section[]; parts: readonly MidiPart[] },
): void => {
  const header = Buffer.alloc(14);
  header.write("MThd", 0, "latin1");
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(1, 8);
  header.writeUInt16BE(options.parts.length + 1, 10);
  header.writeUInt16BE(TICKS_PER_STEP * 4, 12);
  let melodic = 0;
  const tracks = options.parts.map((part) => {
    if (part.drum) return track(part, 9);
    const channel = melodic % 15;
    melodic += 1;
    return track(part, channel < 9 ? channel : channel + 1);
  });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([header, conductor(options.title, options.bpm, options.sections), ...tracks]));
};

export const drumNotes = (events: readonly Hit[], key: number): Note[] =>
  events.map((event) => ({ step: event.step, len: 0.5, midi: key, vel: event.vel }));
