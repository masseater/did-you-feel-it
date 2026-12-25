import { STEPS_PER_BAR, toDb, type Stereo } from "./core.ts";
import { fillHeard, needleHeard, pitchHeard } from "./hand-heard.ts";
import { LOOSEN, waitOf } from "./hand.ts";
import { loudness, rmsDb } from "./measure.ts";
import type { Grid, Hit, Note } from "./score.ts";
import type { Song } from "./song.ts";

export type HandItem = { name: string; ok: boolean; value: string };

const isNote = (event: Hit | Note): event is Note => "midi" in event;

const GAPS = LOOSEN.slice(1).map((place, index) => place - LOOSEN[index]!);

const fillsOf = (events: ReadonlyArray<Hit | Note>): { step: number; unit: number }[] => {
  const steps = [...new Set(events.filter((event) => event.tag === "loosen").map((event) => event.step))].toSorted(
    (first, second) => first - second,
  );
  return steps.flatMap((step, index) => {
    const unit = (steps[index + 1] ?? step) - step;
    const even = GAPS.every((gap, place) => {
      const from = steps[index + place];
      const to = steps[index + place + 1];
      return from !== undefined && to !== undefined && Math.abs((to - from) / unit - gap) < 0.12;
    });
    return unit > 0 && even ? [{ step, unit }] : [];
  });
};

const level = (master: Stereo, grid: Grid, from: number, to: number): number =>
  rmsDb(master, Math.max(0, grid.sample(from)), Math.min(master.left.length, grid.sample(to)));

const lufs = (master: Stereo, grid: Grid, from: number, to: number): number => {
  const start = Math.max(0, grid.sample(from));
  const end = Math.min(master.left.length, grid.sample(to));
  return loudness({ left: master.left.subarray(start, end), right: master.right.subarray(start, end) }).integrated;
};

export const checkHand = (
  song: Song,
  grid: Grid,
  master: Stereo,
  part: (name: string) => Stereo,
): HandItem[] => {
  const parts = Object.entries(song.parts);
  const all = parts.flatMap(([, { events }]) => events ?? []);
  const wait = waitOf(song.track);
  const items: HandItem[] = [];

  const fills = parts.flatMap(([, { events }]) => fillsOf(events ?? []));
  const places = [...new Map(fills.map((fill) => [Math.floor(fill.step / STEPS_PER_BAR), fill])).entries()].map(([bar, fill]) => {
    const { hits, clear } = fillHeard(master, grid, fill.step, fill.unit);
    return { bar, hits, clear, heard: hits >= 5 && clear >= 1.2 };
  });
  const hidden = places.filter((place) => !place.heard);
  items.push({
    name: "癖 ほどけるフィル",
    ok: places.length - hidden.length >= Math.max(3, Math.ceil(places.length * 0.8)),
    value:
      String(places.length) +
      " か所のうち、聞こえるのは " +
      String(places.length - hidden.length) +
      " か所（3か所以上で、8割以上）" +
      (hidden.length === 0 ? "" : "。埋もれている小節: " + hidden.map(({ bar, hits }) => String(bar) + "（" + String(hits) + "/6）").join("、")),
  });

  const knocks = [...new Set(all.filter((event) => event.tag === "knock").map((event) => event.step))].toSorted(
    (first, second) => first - second,
  );
  const drops = knocks.map((step) => {
    const bar = wait === 0 ? Math.round(step / STEPS_PER_BAR) : Math.floor(step / STEPS_PER_BAR) + 1;
    const drop = bar * STEPS_PER_BAR;
    const hit = level(master, grid, drop, drop + 1.4);
    return {
      bar,
      waited: drop - step,
      before: wait < 2 ? undefined : hit - level(master, grid, step + Math.min(1.5, wait / 2), drop - 0.2),
      after: hit - level(master, grid, drop + 2.3, drop + 3.8),
      needle: needleHeard(master, grid, drop),
      rise: lufs(master, grid, drop, drop + 8 * STEPS_PER_BAR) - lufs(master, grid, drop - 8 * STEPS_PER_BAR, step),
    };
  });
  const held = drops.every((drop) => Math.abs(drop.waited - wait) < 0.35);
  const quiet = drops.every((drop) => drop.before === undefined || drop.before >= 6);
  const hushed = drops.every((drop) => drop.after >= 8);
  items.push({
    name: "癖 ノックと待ち",
    ok: drops.length >= 2 && held && quiet,
    value:
      drops.length === 0
        ? "まだない"
        : drops
            .map(({ bar, waited, before }) =>
              [String(bar) + " 小節目の " + String(Number(waited.toFixed(2))) + " 個前", before === undefined ? "" : "差 " + before.toFixed(0) + " dB"]
                .filter((text) => text !== "")
                .join(" "),
            )
            .join("、") + "（この曲の待ちは " + String(wait) + "、差は 6 dB 以上）",
  });
  items.push({
    name: "癖 一撃のあとの静止",
    ok: drops.length >= 2 && hushed,
    value:
      drops.length === 0
        ? "まだない"
        : drops.map(({ bar, after }) => String(bar) + " 小節目 " + after.toFixed(0) + " dB").join("、") + "（8 dB 以上下がる）",
  });

  items.push({
    name: "落ちで大きくなる",
    ok: drops.length >= 2 && drops.every((drop) => drop.rise >= 2),
    value:
      drops.length === 0
        ? "まだない"
        : drops.map(({ bar, rise }) => String(bar) + " 小節目 " + (rise >= 0 ? "+" : "") + rise.toFixed(1) + " LU").join("、") +
          "（直前の8小節より 2 LU 以上大きい）",
  });

  const asks = all.filter((event): event is Note => isNote(event) && event.tag === "ask");
  const heads = asks.filter((note) => note.glide === true).map((note) => note.step);
  const last = Math.max(Number.NEGATIVE_INFINITY, ...heads);
  const closing = asks.filter((note) => note.glide !== true && note.step < last).toSorted((first, second) => second.step - first.step).slice(1, 3);
  const pitched = closing.length === 0 ? 0 : Math.max(...closing.map((note) => pitchHeard(master, grid, note)));
  const end = grid.bars * STEPS_PER_BAR;
  items.push({
    name: "癖 四音の問い",
    ok: heads.length >= 2 && last >= end * 0.88 && pitched >= 6,
    value:
      heads.length === 0
        ? "まだない"
        : String(heads.length) +
          " 回、最後は " +
          grid.sec(last).toFixed(1) +
          " 秒、譜面の高さが周りより " +
          pitched.toFixed(0) +
          " dB 強い（2回以上、最後は曲の終わり、6 dB 以上）",
  });

  const settles = all.filter((event) => event.tag === "settle").length;
  items.push({ name: "癖 揺れてから止まる音", ok: settles >= 8, value: String(settles) + " 個（8個以上）" });

  const needle = parts.find(([name]) => name.toLowerCase().includes("needle"));
  const audio = needle === undefined ? undefined : part(needle[0]);
  const peak = audio === undefined ? -200 : toDb(audio.left.reduce((top, value) => Math.max(top, Math.abs(value)), 0));
  const scratches = drops.map((drop) => drop.needle);
  items.push({
    name: "癖 針の音",
    ok: peak > -45 && scratches.every((scratch) => scratch >= -18),
    value:
      needle === undefined
        ? "まだない（パート名は needle）"
        : "落ちの穴で " + drops.map(({ bar, needle: scratch }) => String(bar) + " 小節目 " + scratch.toFixed(0) + " dB").join("、") + "（落ちの高域と比べて -18 dB 以上）",
  });
  return items;
};
