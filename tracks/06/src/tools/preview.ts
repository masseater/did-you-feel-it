import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fillHeard } from "../../../../common/src/hand-heard.ts";
import {
  at,
  db,
  mixInto,
  powerSpectrum,
  random,
  rmsDb,
  scale,
  slice,
  SR,
  stereo,
  toStereo,
  writeWav,
  type Grid,
  type RenderContext,
  type Stereo,
} from "../../../../common/src/index.ts";
import { master } from "../../../../common/src/master.ts";
import { ASKED, BEATS, FILLS, GRID } from "../plan.ts";
import song from "../song.ts";

const [from = 160, to = 173] = process.argv.slice(2).map(Number);
const first = Math.max(0, from - 1);
const shift = GRID.sample(at(first));
const grid: Grid = {
  ...GRID,
  length: (to >= GRID.bars ? GRID.length : GRID.sample(at(to))) - shift,
  sample: (step) => GRID.sample(step) - shift,
  stepOf: (sec) => GRID.stepOf(sec + shift / SR),
};
const inside = (step: number): boolean => step >= at(from) && step < at(to);

const context = (name: string): RenderContext => ({
  name,
  grid,
  sections: song.sections,
  length: grid.length,
  random: (seed) => random(String(song.track) + "/" + name + "/" + seed),
});
const fit = (audio: Stereo | Float32Array): Stereo => {
  const out = stereo(grid.length);
  mixInto(out, toStereo(audio), 0);
  return out;
};
const together = (audios: Iterable<Stereo>): Stereo => {
  const out = stereo(grid.length);
  for (const audio of audios) mixInto(out, audio, 0);
  return out;
};
const through = (name: string, audio: Stereo): Stereo => {
  const { insert, gain } = song.stems[name]!;
  return scale(insert === undefined ? audio : fit(insert(audio, context(name))), db(gain ?? 0));
};

const parts = new Map(Object.entries(song.parts).map(([name, { stem, render }]) => [name, { stem, audio: fit(render(context(name))) }]));
const tracks = new Map(
  Object.keys(song.stems).map((name) => [name, through(name, together([...parts.values()].filter(({ stem }) => stem === name).map(({ audio }) => audio)))]),
);
for (const [name, { process, gain }] of Object.entries(song.returns ?? {})) {
  const sent = stereo(grid.length);
  for (const [stem, { sends }] of Object.entries(song.stems)) {
    if (sends?.[name] !== undefined) mixInto(sent, tracks.get(stem)!, 0, { gain: db(sends[name]) });
  }
  tracks.set(name, scale(fit(process(sent, context(name))), db(gain ?? 0)));
}
const mix = together(tracks.values());
const finished = master(mix, song.master).audio;

const levels = (step: number): string =>
  [...tracks]
    .map(([name, audio]) => [name, rmsDb(audio, Math.max(0, grid.sample(step)))] as const)
    .filter(([, level]) => level > -100)
    .map(([name, level]) => name + " " + level.toFixed(1))
    .join("  ");
console.log(String(from) + "小節目から  " + levels(at(from)));
if (from <= ASKED && to > ASKED) console.log(String(ASKED) + "小節目から  " + levels(at(ASKED)));

const SIZE = 4096;
const EDGES = Array.from({ length: 16 }, (_, index) => 250 * 2 ** (index / 3));
const powers = (audio: Stereo, start: number): number[] => {
  const [left, right] = [audio.left, audio.right].map((channel) => powerSpectrum(channel, SIZE, start, start + SIZE));
  return EDGES.slice(1).map((high, band) => {
    let total = 1e-13;
    for (let bin = Math.round((EDGES[band]! * SIZE) / SR); bin < Math.round((high * SIZE) / SR); bin += 1) total += left![bin]! + right![bin]!;
    return total;
  });
};
const ratios = (own: Stereo, start: number): number[] => {
  const mine = powers(own, start);
  const others = { left: mix.left.slice(start, start + SIZE), right: mix.right.slice(start, start + SIZE) };
  mixInto(others, { left: own.left.slice(start, start + SIZE), right: own.right.slice(start, start + SIZE) }, 0, { gain: -1 });
  const rest = powers(others, 0);
  return mine.map((power, band) => 10 * Math.log10(power / rest[band]!));
};

const alone = new Map(["piano", "tuba", "bell", "pluck", "drum", "hull"].map((name) => [name, through(parts.get(name)!.stem, parts.get(name)!.audio)]));
const sourceOf = (timbre: string): Stereo => alone.get(timbre) ?? tracks.get(["deep", "wide", "short", "bray"].includes(timbre) ? "horn" : "growl")!;
const beats = BEATS.filter(({ step, timbre }) => inside(step) && timbre !== "boom");
for (const step of new Set(beats.map((beat) => beat.step))) {
  const timbres = beats.filter((beat) => beat.step === step).map(({ timbre }) => timbre);
  const own = together(new Set(timbres.map(sourceOf)));
  const start = grid.sample(step);
  const best = (sec: number): string => Math.max(...ratios(own, start + Math.round(sec * SR))).toFixed(0).padStart(4);
  console.log((String(Math.floor(step / 16)) + "小節目 " + (step % 16).toFixed(1)).padEnd(16) + timbres.join("+").padEnd(12) + "ほかの音より大きい帯域の差 " + best(0.01) + " dB、0.1秒後 " + best(0.1) + " dB");
}

const local: Grid = { ...grid, sec: (step) => grid.sample(step) / SR };
for (const { to: end, unit } of FILLS) {
  const step = at(end) - 16 * unit;
  if (!inside(step)) continue;
  const { hits, clear } = fillHeard(finished, local, step, unit);
  console.log((String(Math.floor(step / 16)) + "小節目のフィル").padEnd(12) + String(hits) + "/6打、グルーヴとの比 " + clear.toFixed(1));
}

const folder = fileURLToPath(new URL("../../.cache/look/", import.meta.url));
mkdirSync(folder, { recursive: true });
writeWav(folder + "preview.wav", slice(finished, Math.max(0, grid.sample(at(from)))), 24);
console.log(folder + "preview.wav");
