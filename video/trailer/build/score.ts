import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { decode, ENV, envelope, HIGH, loudness, lowWave, WAVE } from "./sound.ts";

export type Event = { sec: number; vel?: number; dur?: number; midi?: number; tag?: string };
export type Part = { kind: string; events: Event[] };
export type Song = { track: string; title: string; bpm: number; durationSec: number; sections: Array<{ name: string; bar: number; bars: number; sec: number }>; parts: Record<string, Part> };

export const REPO = resolve(import.meta.dirname, "../../..");
export const SHARED = "/mnt/project-files/album";

export const find = (...places: string[]) => {
  const found = places.find((place) => existsSync(place));
  if (!found) throw new Error("none of " + places.join(", "));
  return found;
};

export const placed = (path: string) => [REPO + "/" + path, SHARED + "/" + path];

export const heard = (given = "") => resolve(given || find(...placed("video/trailer/trailer.wav")));

export const idOf = (track: number) => String(track).padStart(2, "0");

export const readSong = (track: number, folder?: string): Song => {
  const own = folder + "/" + idOf(track) + "/events.json";
  const both = placed("tracks/" + idOf(track) + "/out/events.json");
  const texts = (folder && existsSync(own) ? [own] : both.filter((place) => existsSync(place))).map((place) => readFileSync(place, "utf8"));
  if (!texts.length) throw new Error("none of " + both.join(", "));
  if (new Set(texts).size > 1) throw new Error(both.join(" and ") + " differ");
  const song = JSON.parse(texts[0]!) as Omit<Song, "parts"> & { parts: Record<string, Part> | Array<Part & { name: string }> };
  const parts = Array.isArray(song.parts) ? Object.fromEntries(song.parts.map((part) => [part.name, part])) : song.parts;
  return { ...song, parts };
};

export type RowSource = { head: Record<string, unknown>; parts: Record<string, Event[]> };

const raw = (view: ArrayBufferView) => Buffer.from(view.buffer, view.byteOffset, view.byteLength);

export const pack = (audio: string, cells: number, rows: RowSource[], head: Record<string, unknown> = {}, seconds = Infinity) => {
  const sound = decode(audio, HIGH).subarray(0, seconds * HIGH);
  const { wave, peak } = lowWave(sound);
  const ground = Int8Array.from(wave, (value) => Math.round(Math.max(-1, Math.min(1, value / peak)) * 127));
  const overview = loudness(sound, cells);
  const force = envelope(sound);
  const all = rows.flatMap((row) => Object.values(row.parts).flat());
  const tags = [...new Set(["", ...all.map((event) => event.tag ?? "")])];
  const text = Buffer.from(
    JSON.stringify({
      ...head,
      seconds: sound.length / HIGH,
      waveRate: WAVE,
      waveCount: ground.length,
      overviewCount: overview.length,
      forceRate: ENV,
      forceCount: force.length,
      tags,
      rows: rows.map((row) => ({ ...row.head, parts: Object.entries(row.parts).map(([name, events]) => [name, events.length]) })),
    }),
  );
  const size = Buffer.alloc(4);
  size.writeUInt32LE(text.length);
  const pad = Buffer.alloc((4 - ((4 + text.length) % 4)) % 4);
  return Buffer.concat([
    size,
    text,
    pad,
    raw(Float32Array.from(all, (event) => event.sec)),
    raw(Float32Array.from(all, (event) => event.dur ?? 0)),
    raw(Uint8Array.from(all, (event) => Math.round(Math.min(1, event.vel ?? 1) * 255))),
    raw(Uint8Array.from(all, (event) => event.midi ?? 0)),
    raw(Uint8Array.from(all, (event) => tags.indexOf(event.tag ?? ""))),
    raw(overview),
    raw(force),
    raw(ground),
  ]);
};
