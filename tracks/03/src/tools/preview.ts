import { mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  bandLevels,
  correlation,
  db,
  loudness,
  mixInto,
  peakOf,
  random,
  scale,
  slice,
  SR,
  stereo,
  toDb,
  toStereo,
  truePeak,
  writeWav,
  type Grid,
  type RenderContext,
  type Stereo,
} from "../../../../common/src/index.ts";
import { master } from "../../../../common/src/master.ts";
import { GRID } from "../plan.ts";
import song from "../song.ts";
import { canvas, save, spectrogram } from "./picture.ts";

const { values } = parseArgs({
  options: {
    from: { type: "string", default: "32" },
    to: { type: "string", default: "40" },
    name: { type: "string", default: "preview" },
    solo: { type: "string" },
    mute: { type: "string" },
    dry: { type: "boolean", default: false },
    rows: { type: "string", default: "2" },
    stems: { type: "boolean", default: false },
  },
});

const LEAD = 2;
const from = Number(values.from);
const to = Number(values.to);
const first = Math.max(0, from - LEAD);
const shift = GRID.sample(first * 16);
const grid: Grid = {
  ...GRID,
  length: GRID.sample((to - first) * 16),
  sample: (step) => GRID.sample(step) - shift,
};
const context = (name: string): RenderContext => ({
  name,
  grid,
  sections: song.sections,
  length: grid.length,
  random: (seed) => random(String(song.track) + "/" + name + "/" + seed),
});
const started = performance.now();
const solo = values.solo?.split(",");
const mute = values.mute?.split(",") ?? [];
const fit = (audio: Stereo | Float32Array): Stereo => {
  const out = stereo(grid.length);
  mixInto(out, toStereo(audio), 0);
  return out;
};
const buses = new Map<string, Stereo>();
for (const [name, part] of Object.entries(song.parts)) {
  if ((solo !== undefined && !solo.includes(name)) || mute.includes(name)) continue;
  const bus = buses.get(part.stem) ?? stereo(grid.length);
  mixInto(bus, fit(part.render(context(name))), 0);
  buses.set(part.stem, bus);
}
const head = GRID.sample((from - first) * 16);
const out = new URL("../../.cache/look/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const mix = stereo(grid.length);
const sent = new Map<string, Stereo>();
for (const [name, bus] of buses) {
  const stem = song.stems[name]!;
  const done = scale(stem.insert === undefined ? bus : fit(stem.insert(bus, context(name))), db(stem.gain ?? 0));
  mixInto(mix, done, 0);
  const cut = slice(done, head);
  console.log(
    name.padEnd(10),
    ("peak " + toDb(peakOf(cut)).toFixed(1)).padEnd(12),
    ("lufs " + loudness(cut).integrated.toFixed(1)).padEnd(12),
    JSON.stringify(bandLevels(cut)),
  );
  if (values.stems) writeWav(out + values.name + "-" + name + ".wav", cut, 16);
  for (const [target, level] of Object.entries(stem.sends ?? {})) {
    const input = sent.get(target) ?? stereo(grid.length);
    mixInto(input, done, 0, { gain: db(level) });
    sent.set(target, input);
  }
}
for (const [name, input] of sent) {
  const target = song.returns![name]!;
  const wet = scale(fit(target.process(input, context(name))), db(target.gain ?? 0));
  mixInto(mix, wet, 0);
  console.log((name + "*").padEnd(10), "lufs " + loudness(slice(wet, head)).integrated.toFixed(1));
}
const cut = slice(mix, head);
const mastered = values.dry ? { audio: cut, gainDb: 0 } : master(cut, song.master);
const level = loudness(mastered.audio);
console.log(
  "MIX",
  "pre " + loudness(cut).integrated.toFixed(1),
  "push " + mastered.gainDb.toFixed(1),
  "lufs " + level.integrated.toFixed(1),
  "tp " + toDb(truePeak(mastered.audio)).toFixed(2),
  "corr " + correlation(mastered.audio).toFixed(2),
  JSON.stringify(bandLevels(mastered.audio)),
);
writeWav(out + values.name + ".wav", mastered.audio, 16);
const rows = Number(values.rows);
const picture = canvas(1600, rows * 300);
const spanSec = mastered.audio.left.length / SR / rows;
for (let row = 0; row < rows; row += 1) {
  spectrogram(picture, mastered.audio, {
    top: row * 300,
    height: 296,
    from: row * spanSec,
    to: (row + 1) * spanSec,
    size: spanSec > 12 ? 4096 : 2048,
    stepSec: GRID.stepSec,
  });
}
save(picture, out + values.name + ".png");
console.log("ms " + (performance.now() - started).toFixed(0));
