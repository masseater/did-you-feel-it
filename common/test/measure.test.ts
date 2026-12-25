import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../src/check.ts";
import { mixInto, SR, stereo, toDb, type Stereo } from "../src/core.ts";
import { limit } from "../src/dynamics.ts";
import { loudness, strongestHz, truePeak } from "../src/measure.ts";
import { master } from "../src/master.ts";
import { sine } from "../src/osc.ts";
import { barsOf, createGrid, hits, notes, repeat, sections, shift } from "../src/score.ts";
import { defineSong, type Song } from "../src/song.ts";

const tone = (frequency: number, seconds: number, peakDb: number, phase = 0): Stereo => {
  const out = stereo(Math.round(seconds * SR));
  for (let index = 0; index < out.left.length; index += 1) {
    const value = 10 ** (peakDb / 20) * Math.sin((2 * Math.PI * frequency * index) / SR + phase);
    out.left[index] = value;
    out.right[index] = value;
  }
  return out;
};

test("997 Hz の正弦波は尖頭値と同じ LUFS になる", () => {
  assert.ok(Math.abs(loudness(tone(997, 20, -23)).integrated - -23) < 0.1);
  assert.ok(Math.abs(loudness(tone(997, 20, -8)).integrated - -8) < 0.1);
});

test("標本の間にある頂点をトゥルーピークで捉える", () => {
  const audio = tone(SR / 4, 1, 0, Math.PI / 4);
  assert.ok(Math.abs(toDb(truePeak(audio))) < 0.2);
});

test("一番強い周波数を 0.05 Hz 以内で読む", () => {
  assert.ok(Math.abs(strongestHz(tone(43.65, 8, -6), 20, 200) - 43.65) < 0.05);
});

const plan = sections([["drop", 8]]);
const grid = createGrid(174, barsOf(plan), 2);
const kick = repeat(hits("X.........X....."), 1, 8);

const click = (events: ReadonlyArray<{ step: number }>, lateMs: number): Stereo => {
  const out = stereo(grid.length);
  const body = sine(Float32Array.from({ length: 6000 }, (_, index) => 50 + 130 * Math.exp(-index / 900)), 6000);
  for (let index = 0; index < body.length; index += 1) body[index]! *= Math.exp(-index / 1500);
  for (const event of events) mixInto(out, body, grid.sample(event.step) + (lateMs / 1000) * SR);
  return out;
};

const songWith = (parts: Song["parts"]): Song =>
  defineSong({ track: 0, title: "試し", bpm: 174, sections: plan, tailSec: 2, parts, stems: { all: {} }, master: { lufs: -9 } });

const run = (song: Song, audio: Stereo) =>
  check({
    song,
    grid,
    premaster: audio,
    master: audio,
    part: () => audio,
    stem: () => audio,
    masterGainDb: 0,
    mp3GainDb: 0,
  });

const itemOf = (report: ReturnType<typeof check>, word: string) => report.items.find((item) => item.name.includes(word));

test("打点の検査は 12 ms の遅れを落とし、ずれのない音を通す", () => {
  const song = songWith({ kick: { stem: "all", kind: "drum", events: kick, render: () => click(kick, 0) } });
  const good = run(song, click(kick, 0));
  const late = run(song, click(kick, 12));
  assert.equal(itemOf(good, "打点 kick")?.ok, true);
  assert.equal(itemOf(late, "打点 kick")?.ok, false);
  assert.ok(Math.abs((late.timing[0]?.medianMs ?? 0) - (good.timing[0]?.medianMs ?? 0) - 12) < 1);
});

test("半音と短 9 度のぶつかりを見つけ、長 7 度と許可済みは落とさない", () => {
  const low = notes("C2 - - - - - - - - - - - - - - -");
  const parts = (name: string): Song["parts"] => ({
    bass: { stem: "all", kind: "note", events: low, render: () => stereo(1) },
    lead: { stem: "all", kind: "note", events: notes(name + " - - -"), render: () => stereo(1) },
  });
  const quiet = tone(200, 2, -20);
  assert.equal(itemOf(run(songWith(parts("C#2")), quiet), "半音")?.ok, false);
  assert.equal(itemOf(run(songWith(parts("C#4")), quiet), "半音")?.ok, false);
  assert.equal(itemOf(run(songWith(parts("B2")), quiet), "半音")?.ok, true);
  const allowed = { ...songWith(parts("C#4")), allowedClashes: [{ parts: ["bass", "lead"] as [string, string], reason: "試し" }] };
  assert.equal(itemOf(run(allowed, quiet), "半音")?.ok, true);
});

test("格子から外れた音を数え、揺らしと印を付けた音は数えない", () => {
  const off = shift(kick, 0, 0.4);
  const song = (events: typeof kick) =>
    songWith({ kick: { stem: "all", kind: "drum", events, render: () => stereo(1) } });
  assert.equal(itemOf(run(song(off), click(off, 0)), "格子")?.ok, false);
  assert.equal(itemOf(run(song(off.map((hit) => ({ ...hit, free: true }))), click(off, 0)), "格子")?.ok, true);
});

test("音割れを見つける", () => {
  const song = songWith({ kick: { stem: "all", kind: "drum", events: kick, render: () => click(kick, 0) } });
  const loud = tone(100, 4, 3);
  for (const channel of [loud.left, loud.right]) {
    for (let index = 0; index < channel.length; index += 1) channel[index] = Math.max(-1, Math.min(1, channel[index]!));
  }
  assert.equal(itemOf(run(song, loud), "音割れ")?.ok, false);
});

test("リミッターは遅れを生まず、上限を守る", () => {
  const source = click(kick, 0);
  for (const channel of [source.left, source.right]) {
    for (let index = 0; index < channel.length; index += 1) channel[index]! *= 4;
  }
  const held = limit(source, { ceilingDb: -1, lookaheadMs: 1.5, releaseMs: 45 });
  assert.ok(toDb(truePeak(held)) <= -0.9);
  let best = 0;
  let score = Number.NEGATIVE_INFINITY;
  for (let lag = -200; lag <= 200; lag += 1) {
    let total = 0;
    for (let index = 1000; index < 200000; index += 1) total += source.left[index]! * (held.left[index + lag] ?? 0);
    if (total > score) {
      score = total;
      best = lag;
    }
  }
  assert.ok(Math.abs(best) <= 2, String(best));
});

test("マスターは目標のラウドネスと上限に収まる", () => {
  const source = click(kick, 0);
  const result = master(source, { lufs: -9 });
  assert.ok(Math.abs(loudness(result.audio).integrated - -9) < 0.4, String(loudness(result.audio).integrated));
  assert.ok(toDb(truePeak(result.audio)) <= -0.99);
});
