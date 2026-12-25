import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeMidi } from "../src/midi.ts";
import type { Note } from "../src/score.ts";

type Sounding = { channel: number; key: number; cents: number };

const written = (notes: Note[]): Buffer => {
  const folder = mkdtempSync(join(tmpdir(), "midi-"));
  try {
    const path = join(folder, "part.mid");
    writeMidi(path, { title: "part", bpm: 174, sections: [], parts: [{ name: "part", notes, drum: false }] });
    return readFileSync(path);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};

const soundingIn = (file: Buffer): Sounding[] => {
  const first = file.indexOf("MTrk");
  const start = file.indexOf("MTrk", first + 4) + 8;
  const bends = new Map<number, number>();
  const out: Sounding[] = [];
  let at = start;
  while (at < file.length) {
    while ((file[at]! & 0x80) !== 0) at += 1;
    at += 1;
    const status = file[at]!;
    if (status === 0xff) {
      if (file[at + 1] === 0x2f) break;
      at += 3 + file[at + 2]!;
      continue;
    }
    const channel = status & 0x0f;
    if (status >> 4 === 0xe) bends.set(channel, ((file[at + 1]! | (file[at + 2]! << 7)) - 8192) / 40.96);
    if (status >> 4 === 0x9) out.push({ channel, key: file[at + 1]!, cents: bends.get(channel) ?? 0 });
    at += 3;
  }
  return out;
};

test("半音のちょうどに乗る音はピッチベンドを使わない", () => {
  const file = written([
    { step: 0, len: 4, midi: 60, vel: 0.8 },
    { step: 4, len: 4, midi: 67, vel: 0.8 },
  ]);
  assert.deepEqual(soundingIn(file), [
    { channel: 0, key: 60, cents: 0 },
    { channel: 0, key: 67, cents: 0 },
  ]);
});

test("半音の間の音は、同時に鳴るほかの音を動かさずに正しい高さで書かれる", () => {
  const wanted = [60, 63.5, 67.02, 60];
  const sounding = soundingIn(
    written([
      { step: 0, len: 8, midi: 60, vel: 0.8 },
      { step: 0, len: 8, midi: 63.5, vel: 0.8 },
      { step: 0, len: 8, midi: 67.02, vel: 0.8 },
      { step: 8, len: 8, midi: 60, vel: 0.8 },
    ]),
  );
  assert.equal(sounding.length, wanted.length);
  sounding.forEach(({ key, cents }, index) => assert.ok(Math.abs(key + cents / 100 - wanted[index]!) < 0.005));
  assert.equal(new Set(sounding.slice(0, 3).map(({ channel }) => channel)).size, 3);
});
