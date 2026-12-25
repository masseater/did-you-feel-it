import { db, fade, highpass, mixInto, normalize, random, SR, stereo, varispeed, type Grid, type Note, type Stereo } from "../../../common/src/index.ts";
import { cut, entriesOf } from "./bank.ts";
import { phrasesOf } from "./bass.ts";
import { createPlayer } from "./human.ts";
import { remember } from "./players.ts";

const keysOf = (start: string): string[] => [...entriesOf("thumps").keys()].filter((key) => key.startsWith(start));

const dry = remember((id) => {
  const [key, low] = id.split("@");
  return normalize(highpass(cut("thumps", key!), Number(low), 12), -1);
});

const rubbed = (from: number, to: number, seconds: number, key: string): Stereo => {
  const length = Math.round(seconds * SR);
  const speeds = Float32Array.from({ length }, (_, index) => from + (to - from) * (index / length));
  const audio = varispeed(dry(key + "@700"), speeds);
  for (let index = 0; index < length; index += 1) {
    const swell = Math.sin((Math.PI * index) / length) ** 1.5;
    audio.left[index]! *= swell;
    audio.right[index]! *= swell;
  }
  return audio;
};

export const fingers = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  const source = random("09/fingers");
  const player = createPlayer("fingers", { ms: 2.5, db: 2 });
  const mutes = keysOf("noise/mute");
  const taps = keysOf("noise/slap_").filter((key) => !key.includes("knuckle"));
  const snaps = keysOf("noise/click");
  const rubs = keysOf("rub/");
  const phrases = phrasesOf(notes.filter((note) => note.tag !== "loosen"));
  phrases.forEach((phrase, order) => {
    const first = phrase[0]!;
    const last = phrase.at(-1)!;
    const next = phrases[order + 1]?.[0];
    if (first.vel > 0.85) {
      const key = snaps[player.take("snap", snaps.length)]!;
      mixInto(out, fade(dry(key + "@900"), 0, 0.3), grid.sec(first.step) * SR, { gain: db(-15 + (first.vel - 1) * 20) * player.gain(), pan: 0.06 });
    }
    phrase.slice(1).forEach((note, index) => {
      const before = phrase[index]!;
      const seconds = 0.11 + source.range(0, 0.04);
      const up = note.midi > before.midi;
      const key = rubs[player.take("rub", rubs.length)]!;
      const start = Math.min(0.08, 0.02 + source.range(0, 0.05)) + 1;
      mixInto(out, rubbed(up ? start * 0.85 : start * 1.35, up ? start * 1.4 : start * 0.8, seconds, key), (grid.sec(note.step) + 0.012 - seconds) * SR, {
        gain: db(-17 + Math.min(6, Math.abs(note.midi - before.midi))) * player.gain(),
        pan: 0.1,
      });
    });
    if (next === undefined) return;
    const ended = last.step + last.len;
    const gap = next.step - ended;
    if (gap < 0.6 || gap > 9) return;
    const jump = Math.abs(next.midi - last.midi);
    if (gap < 2.2 && source.next() < 0.62) {
      const strong = source.next() < 0.3;
      const key = strong ? taps[player.take("tap", taps.length)]! : mutes[player.take("mute", mutes.length)]!;
      mixInto(out, fade(dry(key + "@90"), 0, 0.35), (grid.sec(ended) + player.lateSec(ended)) * SR, { gain: db((strong ? -15 : -13) - source.range(0, 7)), pan: 0.04 });
    } else if (jump >= 5 && source.next() < 0.7) {
      const seconds = 0.09;
      const key = rubs[player.take("rub", rubs.length)]!;
      mixInto(out, rubbed(1.3, next.midi > last.midi ? 1.7 : 0.9, seconds, key), (grid.sec(next.step) - seconds - 0.03) * SR, { gain: db(-20) * player.gain(), pan: 0.1 });
    }
  });
  return out;
};
