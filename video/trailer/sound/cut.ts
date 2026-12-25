import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  db,
  limit,
  loudness,
  mixInto,
  needle,
  readAudio,
  readWav,
  scale,
  seated,
  settle,
  SR,
  stereo,
  strokes,
  toDb,
  toMono,
  truePeak,
  vault,
  waitOf,
  writeWav,
  type Stereo,
} from "../../../common/src/index.ts";
import { CLOSING, gapSec, LEVEL_LUFS, OPENING, ROWS, type Row } from "./plan.ts";

type Event = { sec: number; bar: number; step: number; tag?: string };
type Score = { title: string; bpm: number; parts: Record<string, { events: Event[] }> };
type Song = { score: Score; audio: Stereo; file: string };
type Cut = { at: number; from: number; to: number };

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const OUT = fileURLToPath(new URL("../", import.meta.url));
const SHARED = "/mnt/project-files/album";
const HIT_SEC = 0.17;
const FALL_SEC = 0.26;
const SEAM_SEC = 0.002;
const RISE_SEC = 0.03;

const samples = (sec: number): number => Math.round(sec * SR);
const round = (value: number, digits = 4): number => Number(value.toFixed(digits));

const songOf = (track: number): Song => {
  const folder = String(track).padStart(2, "0");
  const places = [process.env["SONGS"], join(ROOT, "tracks"), join(SHARED, "tracks")].filter((place) => place !== undefined);
  for (const place of places) {
    for (const file of ["master.wav", "draft.mp3"]) {
      const path = join(place, folder, "out", file);
      if (!existsSync(path)) continue;
      return { score: JSON.parse(readFileSync(join(place, folder, "out", "events.json"), "utf8")) as Score, audio: readAudio(path), file };
    }
  }
  throw new Error(folder + "曲目の音がありません");
};

const slice = (audio: Stereo, from: number, to: number, rise: number, fall: number): Stereo => {
  const start = samples(from);
  const length = samples(to - from);
  const up = Math.max(1, samples(rise));
  const down = Math.max(1, samples(fall));
  const out = stereo(length);
  for (let index = 0; index < length; index += 1) {
    const head = index < up ? 0.5 - 0.5 * Math.cos((Math.PI * index) / up) : 1;
    const tail = index > length - down ? 0.5 - 0.5 * Math.cos((Math.PI * (length - index)) / down) : 1;
    out.left[index] = (audio.left[start + index] ?? 0) * head * tail;
    out.right[index] = (audio.right[start + index] ?? 0) * head * tail;
  }
  return out;
};

const levelOf = (audio: Stereo, from: number, to: number): number =>
  loudness({ left: audio.left.subarray(samples(from), samples(to)), right: audio.right.subarray(samples(from), samples(to)) }).integrated;

const timesOf = (score: Score, test: (event: Event, part: string) => boolean): number[] =>
  [
    ...new Set(
      Object.entries(score.parts).flatMap(([part, { events }]) => events.filter((event) => test(event, part)).map((event) => event.sec)),
    ),
  ].toSorted((first, second) => first - second);

const pieces: { audio: Stereo; sec: number }[] = [];
const put = (audio: Stereo, sec: number): void => {
  pieces.push({ audio, sec });
};

const drawn = (motion: Float32Array, sec: number, peakDb: number, seed: string, floor = 0.05): Stereo => {
  const sound = seated(needle(motion, samples(sec), { seed, floor }));
  let peak = 1e-9;
  for (let index = 0; index < sound.left.length; index += 1) peak = Math.max(peak, Math.abs(sound.left[index]!), Math.abs(sound.right[index]!));
  return scale(sound, db(peakDb) / peak);
};

const layRow = (row: Row, song: Song, at: number) => {
  const { bpm } = song.score;
  const barSec = 240 / bpm;
  const wait = waitOf(row.track);
  const knock = timesOf(song.score, (event) => event.tag === "knock")[row.drop - 1];
  if (knock === undefined) throw new Error(String(row.track) + "曲目に " + String(row.drop) + " 回目の落ちがありません");
  const drop = knock + (wait / 16) * barSec;
  const knockBar = wait === 0 ? drop : drop - barSec;
  const from = knockBar - row.lead * barSec;
  const body = row.body === undefined ? drop : row.body * barSec;
  const stop = body + row.bars * barSec;
  const halt = row.halt === true ? timesOf(song.score, (_, part) => part === "halt").findLast((sec) => sec < stop) : undefined;
  const gain = LEVEL_LUFS - levelOf(song.audio, body, stop);
  const dropAt = at + drop - from;
  const stopAt = dropAt + stop - body;
  const cuts: Cut[] = [];

  const lay = (start: number, end: number, sec: number, rise: number, fall: number, early = 0): void => {
    put(scale(slice(song.audio, start - early, end, rise, fall), db(gain)), sec - early);
    cuts.push({ at: round(sec), from: round(start), to: round(end) });
  };

  const ring = row.hit === undefined && halt === undefined;
  const end = halt === undefined ? (ring ? stop + HIT_SEC + FALL_SEC : stop + SEAM_SEC) : stop - 0.01;
  const fall = halt === undefined ? (ring ? FALL_SEC : 2 * SEAM_SEC) : 0.12;
  if (row.body === undefined) lay(from, end, at, RISE_SEC, fall, RISE_SEC);
  else {
    lay(from, drop + SEAM_SEC, at, RISE_SEC, 2 * SEAM_SEC, RISE_SEC);
    lay(body - SEAM_SEC, end, dropAt - SEAM_SEC, 2 * SEAM_SEC, fall);
  }
  const hit = row.hit === undefined ? stop : row.hit * barSec;
  if (row.hit !== undefined) lay(hit - SEAM_SEC, hit + HIT_SEC + FALL_SEC, stopAt - SEAM_SEC, 2 * SEAM_SEC, FALL_SEC);
  const lastAt = halt === undefined ? stopAt : dropAt + halt - body;
  if (halt === undefined) put(vault(scale(slice(song.audio, hit, hit + HIT_SEC, 0.002, 0.08), db(gain - 13))), stopAt);
  put(drawn(settle(samples(0.95), { depth: 1 }), 0.95, -17, "trailer/" + String(row.track)), lastAt + 0.1);

  return {
    endAt: Math.max(lastAt + HIT_SEC + FALL_SEC, halt === undefined ? 0 : stopAt),
    gain,
    data: {
      track: row.track,
      title: song.score.title,
      bpm: round(bpm, 6),
      wait,
      bars: row.bars,
      start: round(at),
      knock: wait === 0 ? null : round(at + knock - from),
      drop: round(dropAt),
      end: round(lastAt),
      cuts,
      gainDb: round(gain, 2),
      file: song.file,
    },
  };
};

const VOICE = readWav(join(ROOT, "common/voice/did-you-feel-it.wav"));
const LINE = (
  JSON.parse(readFileSync(join(ROOT, "common/voice/lines.json"), "utf8")) as { id: string; words: { from: number; to: number }[] }[]
).find(({ id }) => id === "did-you-feel-it");
if (LINE === undefined) throw new Error("問いの声の記録がありません");

const touch = strokes({ from: 0.2, to: 0.5 })[0];
if (touch === undefined) throw new Error("針の音がありません");
put(scale(seated(touch), db(-9)), OPENING.touchSec);
put(scale(seated(VOICE, { roomDb: -15 }), db(-6)), OPENING.voiceSec);
{
  const spoken = toMono(VOICE);
  const path = new Float32Array(samples(OPENING.lengthSec - OPENING.touchSec));
  const start = samples(OPENING.voiceSec - OPENING.touchSec);
  let slow = 0;
  for (let index = 0; index < path.length; index += 1) {
    slow += 0.02 * ((spoken[index - start] ?? 0) - slow);
    path[index] = slow * 40 + index * 0.00002;
  }
  put(drawn(path, OPENING.lengthSec - OPENING.touchSec, -19, "trailer/open", 0.16), OPENING.touchSec);
}

let cursor: number = OPENING.lengthSec;
const laid = ROWS.map((row, index) => {
  if (index > 0) cursor += gapSec(waitOf(row.track));
  const song = songOf(row.track);
  const result = layRow(row, song, cursor);
  cursor = result.endAt;
  return { ...result, song };
});

const last = laid.at(-1)!;
const words = timesOf(last.song.score, (event, part) => event.tag === "ask" && part === "question").slice(-4);
const asked = words[0]!;
const sea = timesOf(last.song.score, (_, part) => part === "sea").find((sec) => sec > asked)!;
const askFrom = asked - CLOSING.leadSec;
const askTo = sea - 0.01;
const askAt = cursor + CLOSING.silenceSec;
put(scale(slice(last.song.audio, askFrom, askTo, 0.2, 0.2), db(last.gain + 1.5)), askAt);

const titleAt = askAt + askTo - askFrom + 0.25;
{
  const length = samples(CLOSING.writingSec);
  const path = new Float32Array(length);
  const starts = Object.values(CLOSING.words);
  const ends = [starts[1]! - 0.2, starts[2]! - 0.2, starts[3]! - 0.2, CLOSING.writtenSec];
  let turn = 0;
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    const word = starts.findIndex((from, place) => sec >= from && sec < ends[place]!);
    if (word >= 0) turn += (3.6 + 0.9 * Math.sin(sec * 7.3 + word)) / SR;
    path[index] = Math.sin(2 * Math.PI * turn) * (0.7 + 0.3 * Math.sin(sec * 11.7)) + sec * 0.4;
  }
  const shake = settle(length - samples(CLOSING.writtenSec), { depth: 1 });
  for (let index = 0; index < shake.length; index += 1) path[samples(CLOSING.writtenSec) + index]! += shake[index]!;
  put(drawn(path, CLOSING.writingSec, -8, "trailer/title", 0.03), titleAt);
}

const seaAt = titleAt + CLOSING.writingSec - 0.2;
const seaTo = sea + CLOSING.seaSec;
put(scale(slice(last.song.audio, sea, seaTo, 0.35, 0.012), db(last.gain - 1)), seaAt);

const first = laid[0]!;
const firstBar = 240 / first.song.score.bpm;
const lastKnock = timesOf(first.song.score, (event) => event.tag === "knock")[ROWS[0]!.drop - 1]!;
const knockAt = seaAt + CLOSING.seaSec;
put(scale(slice(first.song.audio, lastKnock - 0.012, lastKnock + firstBar * 0.8, 0.003, 0.2), db(first.gain + 4)), knockAt - 0.012);
const durationSec = knockAt + firstBar;

const mixed = stereo(samples(durationSec));
for (const { audio, sec } of pieces) mixInto(mixed, audio, samples(sec));
const finished = limit(mixed, { ceilingDb: -1.15, lookaheadMs: 1.5, releaseMs: 45 });

writeWav(join(OUT, "trailer.wav"), finished);
execFileSync("ffmpeg", [
  "-v", "error", "-y", "-i", join(OUT, "trailer.wav"), "-af", "volume=-0.6dB", "-c:a", "libmp3lame", "-b:a", "320k",
  "-metadata", "title=Did You Feel It? (Trailer)", "-metadata", "artist=Proof Mass", join(OUT, "trailer.mp3"),
]);
const span = (kind: string, at: number, until: number, rest: object = {}) => ({ kind, at: round(at), until: round(until), ...rest });
writeFileSync(
  join(OUT, "edit.json"),
  JSON.stringify(
    {
      durationSec: round(durationSec),
      rows: laid.map(({ data }) => data),
      extras: [
        span("voice", OPENING.voiceSec + LINE.words[0]!.from, OPENING.voiceSec + LINE.words[3]!.to, {
          words: LINE.words.map(({ from }) => round(OPENING.voiceSec + from)),
        }),
        span("voice", askAt, askAt + askTo - askFrom, {
          words: words.map((sec) => round(askAt + sec - askFrom)),
          track: 12,
          from: round(askFrom),
          to: round(askTo),
        }),
        span("title", titleAt, titleAt + CLOSING.writingSec, {
          words: Object.values(CLOSING.words).map((sec) => round(titleAt + sec)),
          written: round(titleAt + CLOSING.writtenSec),
        }),
        span("sea", seaAt, knockAt, { track: 12, from: round(sea), to: round(seaTo) }),
        span("knock", knockAt, durationSec, { track: 1, from: round(lastKnock) }),
      ],
    },
    null,
    2,
  ) + "\n",
);

for (const { data } of laid) {
  console.log(
    [
      String(data.track).padStart(2, "0") + " " + data.title.padEnd(26),
      "始まり " + data.start.toFixed(2).padStart(6),
      "ノック " + (data.knock === null ? "  -  " : data.knock.toFixed(2)).padStart(6),
      "落ち " + data.drop.toFixed(2).padStart(6),
      "止め " + data.end.toFixed(2).padStart(6),
      "音量 " + data.gainDb.toFixed(1).padStart(5) + " dB",
      data.file,
    ].join(" | "),
  );
}
console.log("問い " + askAt.toFixed(2) + " | 題名 " + titleAt.toFixed(2) + " | 海 " + seaAt.toFixed(2) + " | 最後のノック " + knockAt.toFixed(2));
console.log("長さ " + durationSec.toFixed(1) + " 秒 | " + loudness(finished).integrated.toFixed(1) + " LUFS | 頂点 " + toDb(truePeak(finished)).toFixed(2) + " dBTP");
