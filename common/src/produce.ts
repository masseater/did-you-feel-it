import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";
import { check, type Report } from "./check.ts";
import { mixInto, SR, STEPS_PER_BAR, stereo, type Stereo } from "./core.ts";
import { master } from "./master.ts";
import { drumNotes, writeMidi, type MidiPart } from "./midi.ts";
import { encodeMp3, writeMp3 } from "./mp3.ts";
import type { Done, Task } from "./render-worker.ts";
import { barsOf, createGrid, type Hit, type Note } from "./score.ts";
import type { Part, Song } from "./song.ts";
import { readRaw, writeWav } from "./wav.ts";

const DRUM_KEYS: ReadonlyArray<readonly [string, number]> = [
  ["kick", 36],
  ["snare", 38],
  ["rim", 37],
  ["clap", 39],
  ["ghost", 40],
  ["open", 46],
  ["hat", 42],
  ["ride", 51],
  ["crash", 49],
  ["shaker", 70],
  ["break", 35],
];

const drumKey = (name: string, part: Part): number =>
  part.midiKey ?? DRUM_KEYS.find(([word]) => name.toLowerCase().includes(word))?.[1] ?? 60;

const isNote = (event: Hit | Note): event is Note => "midi" in event;

const eventsJson = (song: Song, durationSec: number): unknown => {
  const grid = createGrid(song.bpm, barsOf(song.sections), song.tailSec ?? 4);
  const round = (value: number, digits: number): number => Number(value.toFixed(digits));
  return {
    track: song.track,
    title: song.title,
    bpm: song.bpm,
    sampleRate: SR,
    durationSec: round(durationSec, 3),
    sections: song.sections.map((section) => ({
      ...section,
      sec: round(grid.sec(section.bar * STEPS_PER_BAR), 4),
    })),
    parts: Object.fromEntries(
      Object.entries(song.parts)
        .filter(([, part]) => (part.events?.length ?? 0) > 0)
        .map(([name, part]) => [
          name,
          {
            kind: part.kind,
            stem: part.stem,
            events: (part.events ?? [])
              .toSorted((first, second) => first.step - second.step)
              .map((event) => ({
                sec: round(grid.sec(event.step), 4),
                bar: Math.floor(event.step / STEPS_PER_BAR),
                step: round(event.step % STEPS_PER_BAR, 3),
                vel: round(event.vel, 3),
                ...(isNote(event)
                  ? { dur: round(grid.sec(event.len), 4), midi: round(event.midi + (part.sounding ?? 0), 2) }
                  : {}),
                ...(event.tag === undefined ? {} : { tag: event.tag }),
              })),
          },
        ]),
    ),
  };
};

const midiParts = (song: Song): MidiPart[] =>
  Object.entries(song.parts)
    .filter(([, part]) => (part.events?.length ?? 0) > 0)
    .map(([name, part]) => {
      const events = part.events ?? [];
      const pitched = events.filter(isNote).map((note) => ({ ...note, midi: note.midi + (part.sounding ?? 0) }));
      const struck = events.filter((event): event is Hit => !isNote(event));
      return {
        name,
        drum: part.kind === "drum",
        notes: [...pitched, ...drumNotes(struck, drumKey(name, part))],
      };
    });

const STEM_CEILING_DB = -1;

const runTasks = async (
  tasks: readonly Task[],
  data: { songPath: string; cache: string; out: string },
): Promise<number> => {
  let highestDb = Number.NEGATIVE_INFINITY;
  const queue = [...tasks];
  const size = Math.min(tasks.length, availableParallelism());
  await Promise.all(
    Array.from(
      { length: size },
      () =>
        new Promise<void>((settle, fail) => {
          const worker = new Worker(new URL("./render-worker.ts", import.meta.url), {
            workerData: data,
            resourceLimits: { maxOldGenerationSizeMb: 8192 },
          });
          const next = (): void => {
            const task = queue.shift();
            if (task === undefined) {
              void worker.terminate().then(() => settle());
              return;
            }
            worker.postMessage(task);
          };
          worker.on("message", (done: Done) => {
            if (done.error !== undefined) {
              void worker.terminate();
              fail(new Error(done.task.kind + " " + done.task.name + "\n" + done.error));
              return;
            }
            highestDb = Math.max(highestDb, done.peakDb);
            if (done.task.kind !== "export") {
              console.log(
                [
                  done.task.kind.padEnd(6),
                  done.task.name.padEnd(18),
                  (done.ms / 1000).toFixed(1).padStart(6) + " s",
                  done.peakDb.toFixed(1).padStart(7) + " dBFS",
                ].join(" "),
              );
            }
            next();
          });
          worker.on("error", fail);
          next();
        }),
    ),
  );
  return highestDb;
};

export const produce = async (songPath: string): Promise<Report> => {
  const { values } = parseArgs({
    options: {
      draft: { type: "boolean", default: false },
      only: { type: "string" },
    },
  });
  const path = resolve(songPath);
  const root = dirname(dirname(path));
  const cache = join(root, ".cache");
  const out = join(root, "out");
  const song = ((await import(pathToFileURL(path).href)) as { default: Song }).default;
  const grid = createGrid(song.bpm, barsOf(song.sections), song.tailSec ?? 4);
  const data = { songPath: path, cache, out };
  mkdirSync(out, { recursive: true });

  const only = values.only?.split(",").filter((name) => name !== "");
  const partNames = Object.keys(song.parts);
  for (const name of only ?? []) {
    if (!partNames.includes(name)) throw new Error("--only に無いパートがあります: " + name);
  }
  const stale = partNames.filter(
    (name) => only === undefined || only.includes(name) || !existsSync(join(cache, "part", name + ".f32")),
  );
  await runTasks(stale.map((name) => ({ kind: "part", name })), data);
  const stemNames = Object.keys(song.stems);
  const returnNames = Object.keys(song.returns ?? {});
  const stemPeakDb = await runTasks(stemNames.map((name) => ({ kind: "stem", name })), data);
  const returnPeakDb = await runTasks(returnNames.map((name) => ({ kind: "return", name })), data);
  const stemTrimDb = Math.min(0, STEM_CEILING_DB - Math.max(stemPeakDb, returnPeakDb));

  const premaster: Stereo = stereo(grid.length);
  for (const name of stemNames) mixInto(premaster, readRaw(join(cache, "stem", name + ".f32")), 0);
  for (const name of returnNames) mixInto(premaster, readRaw(join(cache, "return", name + ".f32")), 0);

  const started = performance.now();
  const mastered = master(premaster, song.master);
  console.log("master                   " + ((performance.now() - started) / 1000).toFixed(1).padStart(6) + " s");

  const masterPath = values.draft ? join(cache, "draft.wav") : join(out, "master.wav");
  writeWav(masterPath, mastered.audio, 24);
  if (values.draft) encodeMp3(masterPath, join(out, "draft.mp3"), song, { bitrate: "192k" });
  const mp3 = values.draft ? undefined : writeMp3(masterPath, join(out, "master.mp3"), song);

  writeFileSync(join(out, "events.json"), JSON.stringify(eventsJson(song, grid.length / SR)));
  if (!values.draft) {
    rmSync(join(out, "stems"), { recursive: true, force: true });
    rmSync(join(out, "midi"), { recursive: true, force: true });
    await runTasks(
      [
        ...stemNames.map((name): Task => ({ kind: "export", name: "stem/" + name, gainDb: stemTrimDb })),
        ...returnNames.map((name): Task => ({ kind: "export", name: "return/" + name, gainDb: stemTrimDb })),
      ],
      data,
    );
    const parts = midiParts(song);
    const shared = { title: song.title, bpm: song.bpm, sections: song.sections };
    writeMidi(join(out, "midi", "all.mid"), { ...shared, parts });
    for (const part of parts) writeMidi(join(out, "midi", part.name + ".mid"), { ...shared, parts: [part] });
  }

  const report = check({
    song,
    grid,
    premaster,
    master: mastered.audio,
    part: (name) => readRaw(join(cache, "part", name + ".f32")),
    stem: (name) => readRaw(join(cache, "stem", name + ".f32")),
    masterGainDb: mastered.gainDb,
    ...(mp3 === undefined ? {} : { mp3 }),
    stemTrimDb,
  });
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
  for (const line of report.lines) console.log(line);
  return report;
};

