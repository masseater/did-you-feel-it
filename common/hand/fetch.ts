import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { db, fade, highpass, normalize, peakOf, readAudio, scale, seconds, slice, SR, toMono, toStereo, writeWav } from "../src/index.ts";

const HERE = fileURLToPath(new URL("./", import.meta.url));
const RAW = HERE + "raw/";
const SOURCE = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/dev/";
const KNOCKS = [
  144942, 144943, 144946, 144947, 144948, 144949, 144950, 144951, 148944, 148945, 148946, 148947, 148950, 148951,
];
const STROKES = Array.from({ length: 24 }, (_, index) => 335496 + index);

const download = async (id: number): Promise<string> => {
  const path = RAW + String(id) + ".wav";
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    const answer = await fetch(SOURCE + String(id) + ".wav");
    if (answer.ok) {
      writeFileSync(path, Buffer.from(await answer.arrayBuffer()));
      return path;
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
  }
  throw new Error("取れませんでした: " + String(id));
};

const downloadAll = async (ids: readonly number[]): Promise<string[]> => {
  const out: string[] = [];
  for (const id of ids) out.push(await download(id));
  return out;
};

const levels = (audio: Float32Array, hop: number): number[] =>
  Array.from({ length: Math.floor(audio.length / hop) }, (_, index) => {
    let power = 0;
    for (let at = index * hop; at < (index + 1) * hop; at += 1) power += audio[at]! ** 2;
    return 10 * Math.log10(power / hop + 1e-12);
  });

const onsets = (audio: Float32Array, options: { risesDb: number; underTopDb: number; gapSec: number }): number[] => {
  const hop = 96;
  const level = levels(audio, hop);
  const top = level.reduce((best, value) => Math.max(best, value), -200);
  const found: number[] = [];
  let last = Number.NEGATIVE_INFINITY;
  for (let index = 3; index < level.length; index += 1) {
    const before = Math.min(level[index - 1]!, level[index - 2]!, level[index - 3]!);
    if (level[index]! < top - options.underTopDb || level[index]! - before < options.risesDb) continue;
    if ((index - last) * hop < options.gapSec * SR) continue;
    let start = index;
    while (start > 0 && level[start - 1]! > before + 3 && index - start < 6) start -= 1;
    found.push(start * hop);
    last = index;
  }
  return found;
};

mkdirSync(RAW, { recursive: true });
for (const kind of ["knock", "stroke"]) {
  rmSync(HERE + kind, { recursive: true, force: true });
  mkdirSync(HERE + kind, { recursive: true });
}

const knocks = (await downloadAll(KNOCKS)).flatMap((path) => {
  const audio = highpass(readAudio(path), 70, 12);
  const mono = toMono(audio);
  const starts = onsets(mono, { risesDb: 12, underTopDb: 22, gapSec: 0.11 });
  return starts.map((start, index) => {
    const end = Math.min(starts[index + 1] ?? mono.length, start + seconds(0.22), mono.length) - 48;
    const cut = slice(audio, Math.max(0, start - 24), end);
    return { cut: fade(cut, 0.0003, 0.02), peak: peakOf(cut), sec: (end - start) / SR };
  });
});
const strong = knocks.filter(({ sec }) => sec > 0.12).toSorted((first, second) => first.peak - second.peak);
const loudest = strong.at(-1)!.peak;
strong.forEach(({ cut }, index) => {
  writeWav(HERE + "knock/" + String(index + 1).padStart(2, "0") + ".wav", scale(cut, db(-1) / loudest));
});

const strokes = (await downloadAll(STROKES)).flatMap((path) => {
  const audio = highpass(readAudio(path), 500, 24);
  const mono = toMono(audio);
  const level = levels(mono, 240);
  const top = level.reduce((best, value) => Math.max(best, value), -200);
  const spans: Array<[number, number]> = [];
  let open = -1;
  level.forEach((value, index) => {
    const loud = value > top - 26;
    if (loud && open < 0) open = index;
    const quiet = level.slice(index, index + 5).every((next) => next <= top - 26);
    if (open >= 0 && quiet) {
      spans.push([open, index]);
      open = -1;
    }
  });
  return spans
    .filter(([from, to]) => to - from >= 14 && to - from <= 160)
    .map(([from, to]) => slice(audio, Math.max(0, from * 240 - 120), to * 240 + 240));
});
strokes
  .toSorted((first, second) => first.left.length - second.left.length)
  .forEach((stroke, index) => {
    const single = toStereo(toMono(stroke));
    writeWav(HERE + "stroke/" + String(index + 1).padStart(3, "0") + ".wav", normalize(fade(single, 0.002, 0.008), -3));
  });

rmSync(RAW, { recursive: true, force: true });
console.log(JSON.stringify({ knocks: strong.length, strokes: strokes.length }));
