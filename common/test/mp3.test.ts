import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { faithful, limit, lowpass, random, SR, stereo, truePeak, readAudio, toDb, writeMp3, writeWav } from "../src/index.ts";

test("上限すれすれの大きな音でも、MP3 の音量は WAV と変わらず、山は 0 dB を超えない", () => {
  const folder = mkdtempSync(join(tmpdir(), "mp3-"));
  const loud = stereo(SR * 6);
  const dice = random("mp3");
  for (const channel of [loud.left, loud.right]) {
    for (let index = 0; index < channel.length; index += 1) {
      const beat = index % (SR / 4);
      channel[index] = dice.range(-3, 3) * Math.exp(-beat / 2400) + Math.sin((index / SR) * 2 * Math.PI * 55) * 0.9;
    }
  }
  const wav = join(folder, "loud.wav");
  const mp3 = join(folder, "loud.mp3");
  writeWav(wav, limit(lowpass(loud, 9000, 24), { ceilingDb: -1, lookaheadMs: 1.5, releaseMs: 45 }), 24);
  const made = writeMp3(wav, mp3, { title: "試し", track: 1 });
  const peak = toDb(truePeak(readAudio(mp3)));
  rmSync(folder, { recursive: true });
  assert.ok(faithful(made), JSON.stringify(made));
  assert.ok(peak <= -0.3, String(peak));
});
