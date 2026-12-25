import { SR, STEPS_PER_BAR, toMono, type Hit, type Note, type Stereo } from "../../../../common/src/index.ts";
import { fft } from "../../../../common/src/fft.ts";
import { readRaw } from "../../../../common/src/wav.ts";
import { grid } from "../plan.ts";
import song from "../song.ts";

const cache = new URL("../../.cache/", import.meta.url).pathname;
const stems = new Map(Object.keys(song.stems).map((name) => [name, toMono(readRaw(cache + "stem/" + name + ".f32"))] as const));
const returns = Object.keys(song.returns ?? {}).map((name) => toMono(readRaw(cache + "return/" + name + ".f32")));
const EDGES = Array.from({ length: 25 }, (_, index) => 60 * 2 ** ((index * 8) / 24));

const spectrum = (audio: Float32Array, start: number, size: number): Float64Array => {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let index = 0; index < size; index += 1) re[index] = (audio[start + index] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size));
  fft(re, im);
  const bands = new Float64Array(EDGES.length - 1);
  for (let bin = 1; bin < size / 2; bin += 1) {
    const place = Math.floor((Math.log2(((bin * SR) / size) / 60) * 24) / 8);
    if (place >= 0 && place < bands.length) bands[place]! += re[bin]! ** 2 + im[bin]! ** 2;
  }
  return bands;
};

const report = (label: string, stem: string, events: ReadonlyArray<Hit | Note>, windowMs: number): void => {
  if (events.length === 0) return;
  const size = 2 ** Math.round(Math.log2((windowMs / 1000) * SR));
  const own = stems.get(stem)!;
  const ratios: number[][] = [];
  for (const event of events) {
    const start = grid.sample(event.step);
    const mine = spectrum(own, start, size);
    const rest = new Float64Array(mine.length);
    for (const [name, audio] of stems) if (name !== stem) spectrum(audio, start, size).forEach((value, index) => (rest[index]! += value));
    for (const audio of returns) spectrum(audio, start, size).forEach((value, index) => (rest[index]! += value));
    ratios.push(Array.from(mine, (value, index) => 10 * Math.log10((value + 1e-9) / (rest[index]! + 1e-9))));
  }
  const middle = EDGES.slice(0, -1).map((_, band) => {
    const values = ratios.map((row) => row[band]!).toSorted((one, two) => one - two);
    return values[Math.floor(values.length / 2)]!;
  });
  const clear = middle.filter((value) => value > 0).length;
  console.log(label.padEnd(24) + String(events.length).padStart(5) + " 音  勝つ帯域 " + String(clear).padStart(2) + "  最大 " + Math.max(...middle).toFixed(0).padStart(3) + " dB  " + middle.map((value) => String(Math.round(Math.max(-40, value))).padStart(4)).join(""));
};

console.log("".padEnd(24) + "                          Hz  " + EDGES.slice(0, -1).map((hz) => (hz < 1000 ? String(Math.round(hz)) : (hz / 1000).toFixed(1) + "k").padStart(4)).join(""));
const within = (name: string, from: number, to: number, keep: (event: Hit | Note) => boolean = () => true): ReadonlyArray<Hit | Note> =>
  (song.parts[name]!.events ?? []).filter((event) => event.step >= from * STEPS_PER_BAR && event.step < to * STEPS_PER_BAR && keep(event));
const place = (step: number) => (event: Hit | Note): boolean => Math.abs((event.step % STEPS_PER_BAR) - step) < 0.4;
for (const [from, to] of [[44, 64], [64, 88], [124, 152], [161, 184]] as const) {
  console.log("小節 " + from + "〜" + to);
  for (const step of [0, 2, 5, 10, 13]) report("  stabs " + step, "bass", within("stabs", from, to, place(step)), 85);
  report("  strains", "bass", within("strains", from, to), 340);
  report("  strains 後半", "bass", within("strains", from, to).map((event) => ({ ...event, step: event.step + 4 })), 170);
  report("  hook 1", "ice", within("ice", from, to, place(3)), 170);
  report("  hook 2", "ice", within("ice", from, to, place(6)), 340);
  report("  iron", "metal", within("iron", from, to), 85);
  report("  third", "atmos", within("third", from, to).map((event) => ({ ...event, step: event.step + 24 })), 680);
  report("  breaks", "breaks", within("breaks", from, to), 85);
  report("  sub 0", "sub", within("subs" in song.parts ? "subs" : "sub", from, to, place(0)), 170);
  report("  sub 10", "sub", within("sub", from, to, place(10)), 85);
  report("  sub 13", "sub", within("sub", from, to, place(13)), 85);
}
for (const bar of [40, 120]) report("slip " + bar, "slip", Array.from({ length: 13 }, (_, index) => ({ step: bar * STEPS_PER_BAR + index * 4 + 1.5, vel: 1 })), 85);
report("knock", "hand", within("knock", 0, 200), 170);
report("needle 穴", "hand", within("needle", 0, 198, (event) => event.step % STEPS_PER_BAR < 2), 170);
report("voice", "voice", within("voice", 0, 200), 680);
