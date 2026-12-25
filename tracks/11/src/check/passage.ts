import { closeSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  clip,
  compress,
  db,
  eq,
  highpass,
  limit,
  mixInto,
  multiband,
  random,
  scale,
  seconds,
  slice,
  SR,
  stereo,
  toStereo,
  writeWav,
  type Grid,
  type RenderContext,
  type Song,
  type Stereo,
} from "../../../../common/src/index.ts";
import { grid as whole, plan, TRACK } from "../form.ts";
import { mixOf } from "../mix.ts";
import song from "../song.ts";

const LEAD_BARS = 4;
const ROOT = new URL("../../", import.meta.url).pathname;

const windowed = (from: number, to: number): Grid => {
  const start = whole.sample(from * 16);
  return {
    ...whole,
    length: Math.min(whole.length, whole.sample(to * 16)) - start,
    sec: (step) => whole.sec(step) - start / SR,
    sample: (step) => whole.sample(step) - start,
    stepOf: (sec) => whole.stepOf(sec + start / SR),
  };
};

const readSpan = (path: string, start: number, length: number): Stereo => {
  const handle = openSync(path, "r");
  const frames = fstatSync(handle).size / 8;
  const count = Math.max(0, Math.min(length, frames - start));
  const read = (offset: number): Float32Array => {
    const out = new Float32Array(length);
    readSync(handle, new Uint8Array(out.buffer), 0, count * 4, (offset + start) * 4);
    return out;
  };
  const audio = { left: read(0), right: read(frames) };
  closeSync(handle);
  return audio;
};

const contextOf = (name: string, grid: Grid): RenderContext => ({ name, grid, sections: plan, length: grid.length, random: (seed) => random(String(TRACK) + "/" + name + "/" + seed) });

export const partOf = (name: string, grid: Grid, fresh: readonly string[] = []): Stereo =>
  fresh.includes(name) ? toStereo(song.parts[name]!.render(contextOf(name, grid))) : readSpan(join(ROOT, ".cache/part", name + ".f32"), -grid.sample(0), grid.length);

export type Mixed = { grid: Grid; stems: Map<string, Stereo>; returns: Map<string, Stereo>; master: Song["master"] };

export const mixed = (from: number, to: number, fresh: readonly string[] = []): Mixed => {
  const grid = windowed(from, to);
  const mix = mixOf(grid);
  const stems = new Map<string, Stereo>();
  for (const [name, stem] of Object.entries(mix.stems)) {
    const sum = stereo(grid.length);
    for (const [part, { stem: own }] of Object.entries(song.parts)) if (own === name) mixInto(sum, partOf(part, grid, fresh), 0);
    stems.set(name, scale(stem.insert?.(sum, contextOf(name, grid)) ?? sum, db(stem.gain ?? 0)));
  }
  const returns = new Map<string, Stereo>();
  for (const [name, back] of Object.entries(mix.returns ?? {})) {
    const sum = stereo(grid.length);
    for (const [from, { sends }] of Object.entries(mix.stems)) if (sends?.[name] !== undefined) mixInto(sum, stems.get(from)!, 0, { gain: db(sends[name]) });
    returns.set(name, scale(back.process(sum, contextOf(name, grid)), db(back.gain ?? 0)));
  }
  return { grid, stems, returns, master: mix.master };
};

const monoBelow = (audio: Stereo, hz: number): Stereo => {
  const middle = audio.left.map((value, index) => 0.5 * (value + audio.right[index]!));
  const side = highpass(audio.left.map((value, index) => 0.5 * (value - audio.right[index]!)), hz, 24);
  return { left: middle.map((value, index) => value + side[index]!), right: middle.map((value, index) => value - side[index]!) };
};

const glue = (audio: Stereo, amountDb: number): Stereo =>
  multiband(audio, [140, 3200], (band, index) =>
    compress(band, {
      thresholdDb: [-14, -17, -22][index] ?? -17,
      ratio: 1.6,
      attackMs: [30, 20, 10][index] ?? 20,
      releaseMs: [180, 140, 100][index] ?? 140,
      kneeDb: 10,
      mix: Math.min(1, amountDb / 3),
    }),
  );

const mastered = (premaster: Stereo, master: Song["master"]): Stereo => {
  const { loudness } = JSON.parse(readFileSync(join(ROOT, "out/report.json"), "utf8")) as { loudness: { masterGainDb: number } };
  const flat = monoBelow(highpass(premaster, 22, 12), master.monoBelowHz ?? 110);
  const level = master.eq === undefined ? flat : eq(flat, master.eq);
  const glued = glue(master.prepare?.(level) ?? level, master.glueDb ?? 0);
  const ceiling = master.ceilingDb ?? -1;
  const pushed = clip(scale(glued, db(loudness.masterGainDb)), { ceilingDb: ceiling + (master.clipOverDb ?? 1.2), softness: master.clipSoftness ?? 0.35 });
  return limit(pushed, { ceilingDb: ceiling - 0.1, lookaheadMs: 1.5, releaseMs: 45 });
};

if (import.meta.main) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { fresh: { type: "string", default: "" }, only: { type: "string" }, without: { type: "string", default: "" } } });
  const [out, ...spans] = positionals;
  if (out === undefined || spans.length === 0) throw new Error("node src/check/passage.ts 出力先 名前:開始小節:終わり小節 … --fresh=鳴らし直すパート --only=ステム --without=ステム");
  const only = values.only?.split(",");
  const without = values.without.split(",");
  for (const span of spans) {
    const [name = "", from = "0", to = "0"] = span.split(":");
    const { grid, stems, returns, master } = mixed(Math.max(0, Number(from) - LEAD_BARS), Number(to) + 1, values.fresh.split(","));
    const sum = stereo(grid.length);
    for (const [stem, audio] of [...stems, ...returns]) if ((only === undefined || only.includes(stem)) && !without.includes(stem)) mixInto(sum, audio, 0);
    writeWav(join(out, name + ".wav"), slice(mastered(sum, master), grid.sample(Number(from) * 16) - seconds(0.2), grid.sample(Number(to) * 16) + seconds(0.2)), 24);
  }
}
