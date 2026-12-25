import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ask, at, createGrid, hush, knocks, loosen, needle, rmsDb, settle, SETTLE_HZ, spokenFall, SR, stereo, strokes, toStereo, vault, waitOf,
} from "../src/index.ts";

test("ほどけるフィルは間隔が 1 1 2 3 4 5 で、次の小節の頭に着く", () => {
  const steps = [...loosen(8).map((hit) => hit.step), at(8)];
  assert.deepEqual(steps.slice(1).map((step, index) => step - steps[index]!), [1, 1, 2, 3, 4, 5]);
  const half = [...loosen(8, { unit: 0.5 }).map((hit) => hit.step), at(8)];
  assert.equal(half[0], at(8) - 8);
});

test("待ちは1曲目から12曲目へ縮む", () => {
  const waits = Array.from({ length: 12 }, (_, index) => waitOf(index + 1));
  assert.ok(waits.every((wait, index) => index === 0 || wait < waits[index - 1]!));
  assert.equal(waits.at(-1), 0);
});

test("四音の問いは同じ高さが続いたあと完全4度落ちる", () => {
  const { notes, stroke } = ask(at(3), 66);
  assert.deepEqual(notes.map((note) => note.midi), [66, 66, 66, 61]);
  assert.equal(stroke.step, at(3, 10));
});

test("揺れは1往復ごとに半分になって止まる", () => {
  const move = settle(SR * 2, { depth: 1 });
  const cycle = Math.round(SR / SETTLE_HZ);
  const top = (turn: number): number => Math.max(...move.slice(turn * cycle, (turn + 1) * cycle));
  assert.ok(Math.abs(top(1) / top(0) - 0.5) < 0.02);
  assert.ok(Math.abs(move.at(-1)!) < 0.003);
});

test("声の落ち方は4度で止まる", () => {
  const fall = spokenFall(SR);
  assert.equal(fall[0], 0);
  assert.ok(Math.abs(fall.at(-1)! + 5) < 0.02);
});

test("一撃のあと2拍目まで黙る", () => {
  const grid = createGrid(174, 4, 0);
  const gain = hush(grid, [2]);
  assert.equal(gain[grid.sample(at(2, 1))], 1);
  assert.equal(gain[grid.sample(at(2, 3))], 0);
  assert.equal(gain[grid.sample(at(2, 4))], 1);
});

test("針は記録が速く動くところだけ鳴る", () => {
  const motion = Float32Array.from({ length: 4000 }, (_, index) => (index > 2000 ? Math.sin(index * 0.4) : 0));
  const line = toStereo(needle(motion, SR * 2));
  assert.ok(rmsDb(line, SR * 1.2, SR * 1.9) - rmsDb(line, SR * 0.2, SR * 0.9) > 15);
});

test("部屋はいつも同じ響きで、0.6秒ほどで60 dB下がる", () => {
  const click = stereo(SR);
  click.left[0] = 1;
  click.right[0] = 1;
  const first = vault(click);
  assert.deepEqual(first.left.slice(0, 2000), vault(click).left.slice(0, 2000));
  const drop = rmsDb(first, SR * 0.05, SR * 0.1) - rmsDb(first, SR * 0.45, SR * 0.5);
  assert.ok(drop > 30 && drop < 50, String(drop));
});

test("ノックと針の音がそろっている", () => {
  assert.ok(knocks().length >= 40);
  assert.ok(strokes().length >= 60);
});
