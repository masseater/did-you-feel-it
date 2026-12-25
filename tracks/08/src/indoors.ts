import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  automate,
  db,
  drive,
  eq,
  fade,
  highpass,
  hz,
  lowpass,
  mixInto,
  pitched,
  random,
  sample,
  scale,
  SR,
  stereo,
  sum,
  toMono,
  toStereo,
  type Grid,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { ASSETS } from "./band.ts";
import { punctual } from "./drums.ts";

const MARK = 1650;
const SPACE = 1850;
const BAUD = 300;
const TITLE = "CAUSED BY DANCING";

const CALLING = 1100;
const ANSWERING = 2100;

const letters = (): number[] =>
  [...TITLE].flatMap((letter) => {
    const code = letter.charCodeAt(0);
    return [0, ...Array.from({ length: 8 }, (_, bit) => (code >> bit) & 1), 1];
  });

const message = (): Float32Array => {
  const bits = letters();
  const out = new Float32Array(Math.round((bits.length / BAUD) * SR));
  let phase = 0;
  for (let index = 0; index < out.length; index += 1) {
    const bit = bits[Math.min(bits.length - 1, Math.floor((index / SR) * BAUD))]!;
    phase += (bit === 1 ? MARK : SPACE) / SR;
    out[index] = Math.sin(2 * Math.PI * phase);
  }
  return fade(out, 0.001, 0.004);
};

export const faxLine = (grid: Grid, tones: readonly Note[], bursts: readonly Hit[]): Stereo => {
  const out = new Float32Array(grid.length);
  for (const note of tones) {
    const frequency = note.midi === 85 ? CALLING : ANSWERING;
    const start = grid.sample(note.step);
    const length = Math.round(grid.sec(note.len) * SR);
    for (let index = 0; index < length && start + index < out.length; index += 1) {
      const edge = Math.min(1, index / (0.004 * SR), (length - index) / (0.012 * SR));
      out[start + index]! += Math.sin((2 * Math.PI * frequency * index) / SR) * edge * note.vel * (frequency === CALLING ? 0.62 : 0.4);
    }
  }
  const data = message();
  for (const burst of bursts) {
    const start = grid.sample(burst.step);
    for (let index = 0; index < data.length && start + index < out.length; index += 1) out[start + index]! += data[index]! * 0.2 * burst.vel;
  }
  const line = lowpass(highpass(drive(out, { shape: "soft", gainDb: 4 }), 320, 24), 3300, 24);
  return toStereo(line);
};

const TUNED = [
  ["125069", 949],
  ["60470", 1590],
  ["60467", 1762],
] as const;

export const teacups = (grid: Grid, notes: readonly Note[]): Stereo => {
  const out = stereo(grid.length);
  const dice = random("teacups");
  notes.forEach((note) => {
    const wanted = hz(note.midi);
    const [name, frequency] = TUNED.reduce((best, item) => (Math.abs(Math.log2(item[1] / wanted)) < Math.abs(Math.log2(best[1] / wanted)) ? item : best));
    const cup = pitched(sample(join(ASSETS, "cup", name + ".wav")), 12 * Math.log2(wanted / frequency));
    const saucer = pitched(sample(join(ASSETS, "cup", "214188.wav")), dice.range(-2, 2));
    const start = grid.sample(note.step);
    mixInto(out, cup, start, { gain: db((note.vel - 1) * 16), pan: dice.range(-0.35, 0.35) });
    mixInto(out, highpass(saucer, 1500, 12), start + dice.range(0, 0.006) * SR, { gain: db((note.vel - 1) * 16 - 15), pan: dice.range(-0.7, 0.7) });
  });
  return out;
};

export const footsteps = (grid: Grid, hits: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const dice = random("footsteps");
  const feet = readdirSync(join(ASSETS, "foot"))
    .filter((name) => name.endsWith(".wav"))
    .sort()
    .map((name) => sample(join(ASSETS, "foot", name)));
  hits.forEach((hit, index) => {
    const foot = pitched(feet[(index * 5) % feet.length]!, dice.range(-1, 1) - (index % 16) * 0.18);
    mixInto(out, highpass(foot, 90, 12), grid.sample(hit.step), {
      gain: db((hit.vel - 1) * 18),
      pan: -0.6 + ((index % 16) / 15) * 1.2,
    });
  });
  return out;
};

export const lastSteps = (grid: Grid, hits: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const boots = ["405112-0", "405112-2_4"].map((name) => punctual(sample(join(ASSETS, "foot", name + ".wav"))));
  hits.forEach((hit, index) => {
    mixInto(out, boots[index % boots.length]!, grid.sample(hit.step), { gain: db((hit.vel - 1) * 13), pan: index % 2 === 0 ? -0.22 : 0.22 });
  });
  return out;
};

export type Wall = { band: Stereo; thump: Stereo };

export const throughWall = (grid: Grid, wall: Wall, points: { band: ReadonlyArray<readonly [number, number]>; thump: ReadonlyArray<readonly [number, number]> }): Stereo => {
  const close = (audio: Stereo): Float32Array => toMono(audio);
  const band = lowpass(close(wall.band), automate(grid, points.band), 24);
  const thump = lowpass(close(wall.thump), automate(grid, points.thump), 24);
  const room = eq(sum(band, thump), [
    { kind: "bell", hz: 92, db: 4, q: 2.2 },
    { kind: "bell", hz: 185, db: 3, q: 2.4 },
    { kind: "bell", hz: 310, db: 2, q: 2 },
  ]);
  return scale(room, 1);
};
