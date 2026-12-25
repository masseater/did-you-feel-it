import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { parseArgs } from "node:util";
import { fft, readAudio, readRaw, SR, toMono } from "../../../common/src/index.ts";
import { BAR } from "../src/theory.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    from: { type: "string", default: "0" },
    to: { type: "string" },
    out: { type: "string" },
    size: { type: "string", default: "8192" },
    low: { type: "string", default: "25" },
    high: { type: "string", default: "18000" },
    wide: { type: "string", default: "1700" },
    tall: { type: "string", default: "620" },
    floor: { type: "string", default: "-78" },
    bars: { type: "string", default: "4" },
  },
});

const PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 4], [27, 12, 65], [74, 12, 107], [120, 28, 109], [165, 44, 96], [207, 68, 70], [237, 105, 37], [251, 155, 6], [247, 209, 61], [252, 255, 164],
];

for (const path of positionals) {
  const audio = path.endsWith(".f32") ? readRaw(path) : readAudio(path);
  const mono = toMono(audio);
  const size = Number(values.size);
  const fromBar = Number(values.from);
  const toBar = values.to === undefined ? mono.length / SR / BAR : Number(values.to);
  const start = Math.round(fromBar * BAR * SR);
  const end = Math.min(mono.length, Math.round(toBar * BAR * SR));
  const wide = Number(values.wide);
  const tall = Number(values.tall);
  const low = Number(values.low);
  const high = Number(values.high);
  const window = Float64Array.from({ length: size }, (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size));
  const gridValues = new Float32Array(wide * tall);
  let top = -200;
  for (let x = 0; x < wide; x += 1) {
    const centre = start + Math.round(((x + 0.5) * (end - start)) / wide);
    const real = new Float64Array(size);
    const imaginary = new Float64Array(size);
    for (let index = 0; index < size; index += 1) real[index] = (mono[centre - size / 2 + index] ?? 0) * window[index]!;
    fft(real, imaginary);
    for (let y = 0; y < tall; y += 1) {
      const lowHz = low * (high / low) ** ((tall - 1 - y) / tall);
      const highHz = low * (high / low) ** ((tall - y) / tall);
      const first = Math.floor((lowHz * size) / SR);
      const last = Math.max(first + 1, Math.ceil((highHz * size) / SR));
      let power = 0;
      for (let bin = first; bin < last; bin += 1) power = Math.max(power, real[bin]! ** 2 + imaginary[bin]! ** 2);
      const value = 10 * Math.log10(power / (size * size * 0.0625) + 1e-20) + 3 * Math.log2(lowHz / 1000);
      gridValues[y * wide + x] = value;
      top = Math.max(top, value);
    }
  }
  const image = Buffer.alloc(wide * tall * 3);
  const floor = Number(values.floor);
  for (let index = 0; index < gridValues.length; index += 1) {
    const amount = Math.max(0, Math.min(1, (gridValues[index]! - top - floor) / -floor));
    const place = amount * (PALETTE.length - 1);
    const under = Math.min(PALETTE.length - 2, Math.floor(place));
    for (let channel = 0; channel < 3; channel += 1) {
      const a = PALETTE[under]![channel]!;
      const b = PALETTE[under + 1]![channel]!;
      image[index * 3 + channel] = Math.round(a + (b - a) * (place - under));
    }
  }
  const every = Number(values.bars);
  for (let bar = Math.ceil(fromBar / every) * every; bar < toBar; bar += every) {
    const x = Math.round(((bar - fromBar) / (toBar - fromBar)) * wide);
    if (x < 0 || x >= wide) continue;
    const strong = bar % (every * 4) === 0;
    for (let y = 0; y < tall; y += strong ? 1 : 3) {
      const place = (y * wide + x) * 3;
      image[place] = Math.min(255, image[place]! + 90);
      image[place + 1] = Math.min(255, image[place + 1]! + 90);
      image[place + 2] = Math.min(255, image[place + 2]! + 110);
    }
  }
  for (const mark of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
    if (mark < low || mark > high) continue;
    const y = tall - 1 - Math.round((Math.log(mark / low) / Math.log(high / low)) * tall);
    for (let x = 0; x < wide; x += 6) {
      const place = (y * wide + x) * 3;
      if (place < 0) continue;
      image[place] = 200;
      image[place + 1] = 200;
      image[place + 2] = 200;
    }
  }
  const out = values.out ?? new URL("../.cache/look/", import.meta.url).pathname + basename(dirname(path)) + "_" + basename(path).replace(/\.\w+$/u, "") + ".png";
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out + ".ppm", Buffer.concat([Buffer.from("P6\n" + String(wide) + " " + String(tall) + "\n255\n"), image]));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", out + ".ppm", out]);
  execFileSync("rm", [out + ".ppm"]);
  console.log(out + " 最大 " + top.toFixed(1) + " dB、" + (end - start) / SR + " 秒");
}
