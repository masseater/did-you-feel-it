import assert from "node:assert/strict";
import { test } from "node:test";
import { stereo } from "../src/core.ts";
import { defineSong, type Song } from "../src/song.ts";

const songWith = (returnName: string): Song => ({
  track: 0,
  title: "Two Names",
  bpm: 174,
  sections: [{ name: "all", bar: 0, bars: 1 }],
  parts: { pad: { stem: "air", kind: "note", render: ({ length }) => stereo(length) } },
  stems: { air: { sends: { [returnName]: -6 } } },
  returns: { [returnName]: { process: (audio) => audio } },
  master: { lufs: -9 },
});

test("ステムとリターンが同じ名前の曲は書き出さない", () => {
  assert.throws(() => defineSong(songWith("air")), /同じ名前.*air/);
});

test("名前が違えば書き出せる", () => {
  assert.equal(defineSong(songWith("hall")).title, "Two Names");
});
