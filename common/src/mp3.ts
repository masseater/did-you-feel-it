import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { db, scale, seconds, toDb, type Stereo } from "./core.ts";
import { oversampled } from "./distort.ts";
import { loudness } from "./measure.ts";
import { readAudio, writeWav } from "./wav.ts";

export const ALBUM = { title: "Did You Feel It?", artist: "Proof Mass", genre: "Drum & Bass", date: "2026", tracks: 12 } as const;

type Named = { title: string; track: number };
type Options = { bitrate?: string; cover?: string };

export type Mp3 = { gapLu: number; truePeakDb: number; deepestDb: number };

const CEILING_DB = -0.3;
const LANDING = db(-0.35);
const REACH = seconds(0.004);
const TRIES = 12;

export const tagsOf = ({ title, track }: Named): string[] =>
  [
    "title=" + title,
    "album=" + ALBUM.title,
    "artist=" + ALBUM.artist,
    "album_artist=" + ALBUM.artist,
    "genre=" + ALBUM.genre,
    "track=" + String(track) + "/" + String(ALBUM.tracks),
    "date=" + ALBUM.date,
  ].flatMap((tag) => ["-metadata", tag]);

export const encodeMp3 = (wav: string, mp3: string, song: Named, { bitrate = "320k", cover }: Options = {}): void => {
  execFileSync("ffmpeg", [
    "-v", "error", "-y", "-i", wav,
    ...(cover === undefined ? [] : ["-i", cover, "-map", "0:a", "-map", "1:v", "-c:v", "copy", "-disposition:v", "attached_pic"]),
    "-c:a", "libmp3lame", "-b:a", bitrate, "-id3v2_version", "3",
    ...tagsOf(song),
    mp3,
  ]);
};

const peaksOf = (audio: Stereo, length: number): Float32Array => {
  const peaks = new Float32Array(length);
  for (const channel of [audio.left, audio.right]) {
    oversampled(channel, 4, (block, firstIndex) => {
      for (let index = 0; index < block.length; index += 1) {
        const place = Math.floor((firstIndex + index) / 4);
        if (place >= 0 && place < length) peaks[place] = Math.max(peaks[place]!, Math.abs(block[index]!));
      }
    });
  }
  return peaks;
};

const dipsFor = (peaks: Float32Array): Float32Array => {
  const last = peaks.length - 1;
  const held = new Float32Array(peaks.length).fill(1);
  peaks.forEach((peak, index) => {
    if (peak <= LANDING) return;
    for (let place = Math.max(0, index - REACH); place <= Math.min(last, index + REACH); place += 1) held[place] = Math.min(held[place]!, LANDING / peak);
  });
  const near = (index: number): number => held[Math.min(last, Math.max(0, index))]!;
  let total = 0;
  for (let index = -REACH; index <= REACH; index += 1) total += near(index);
  return peaks.map((_, index) => {
    const value = total / (2 * REACH + 1);
    total += near(index + REACH + 1) - near(index - REACH);
    return value;
  });
};

export const faithful = ({ gapLu, truePeakDb }: Mp3): boolean => Math.abs(gapLu) <= 0.1 && truePeakDb <= CEILING_DB;

export const writeMp3 = (wav: string, mp3: string, song: Named, options: Options = {}): Mp3 => {
  const source = readAudio(wav);
  const gain = new Float32Array(source.left.length).fill(1);
  const eased = mp3 + ".wav";
  let made: Mp3 = { gapLu: 0, truePeakDb: 0, deepestDb: 0 };
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    writeWav(eased, scale(source, gain), 24);
    encodeMp3(eased, mp3, song, options);
    const decoded = readAudio(mp3);
    const peaks = peaksOf(decoded, gain.length);
    made = {
      gapLu: loudness(decoded).integrated - loudness(source).integrated,
      truePeakDb: toDb(peaks.reduce((high, value) => Math.max(high, value), 0)),
      deepestDb: toDb(gain.reduce((low, value) => Math.min(low, value), 1)),
    };
    if (made.truePeakDb <= CEILING_DB) break;
    dipsFor(peaks).forEach((value, index) => { gain[index]! *= value; });
  }
  rmSync(eased);
  return made;
};
