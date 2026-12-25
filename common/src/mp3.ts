import { execFileSync } from "node:child_process";
import { toDb } from "./core.ts";
import { truePeak } from "./measure.ts";
import { readAudio } from "./wav.ts";

export const ALBUM = { title: "Did You Feel It?", artist: "Proof Mass", genre: "Drum & Bass", date: "2026", tracks: 12 } as const;

export const tagsOf = ({ title, track }: { title: string; track: number }): string[] =>
  [
    "title=" + title,
    "album=" + ALBUM.title,
    "artist=" + ALBUM.artist,
    "album_artist=" + ALBUM.artist,
    "genre=" + ALBUM.genre,
    "track=" + String(track) + "/" + String(ALBUM.tracks),
    "date=" + ALBUM.date,
  ].flatMap((tag) => ["-metadata", tag]);

export const writeMp3 = (
  wav: string,
  mp3: string,
  song: { title: string; track: number },
  { bitrate = "320k", cover }: { bitrate?: string; cover?: string } = {},
): number => {
  let gain = 0;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    execFileSync("ffmpeg", [
      "-v", "error", "-y", "-i", wav,
      ...(cover === undefined ? [] : ["-i", cover, "-map", "0:a", "-map", "1:v", "-c:v", "copy", "-disposition:v", "attached_pic"]),
      "-af", "volume=" + gain.toFixed(2) + "dB",
      "-c:a", "libmp3lame", "-b:a", bitrate, "-id3v2_version", "3",
      ...tagsOf(song),
      mp3,
    ]);
    const peak = toDb(truePeak(readAudio(mp3)));
    if (peak <= -0.3) return gain;
    gain -= peak + 0.35;
  }
  return gain;
};
