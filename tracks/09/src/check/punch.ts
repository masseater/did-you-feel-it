import { highpass, lowpass, readAudio, type Stereo } from "../../../../common/src/index.ts";

const CYCLE = 816000;
const bands = [[45, 120], [120, 300], [300, 800], [800, 2500], [2500, 6000], [6000, 14000]] as const;
const sold = { "市販28曲の下位10%": [13.4, 13.5, 11, 11.9, 12.4, 18], "市販28曲の中央値": [24.9, 18.1, 15.5, 17.2, 20.4, 23.1], "市販28曲の上位10%": [36.1, 24.2, 23, 26.7, 29.9, 35.1] };
const names = ["呼びかけ", "応え1組", "24人へ", "落ち1", "箱型の琴", "長い和音", "掛け合い", "地震計", "嘆き", "半分の間隔", "落ち2", "2と3", "合唱", "リフ2種", "全員", "手だけ", "1組"];

const rangeOf = (audio: Stereo, from: number, low: number, high: number): number => {
  const mono = Float32Array.from({ length: CYCLE }, (_, index) => ((audio.left[from + index] ?? 0) + (audio.right[from + index] ?? 0)) / 2);
  const part = lowpass(highpass(mono, low, 24), high, 24);
  const levels = Array.from({ length: Math.floor(CYCLE / 240) }, (_, cell) => {
    let total = 1e-12;
    for (let index = 0; index < 240; index += 1) total += part[cell * 240 + index]! ** 2;
    return 10 * Math.log10(total);
  }).toSorted((first, second) => first - second);
  return levels[Math.round((levels.length - 1) * 0.95)]! - levels[Math.round((levels.length - 1) * 0.15)]!;
};

const show = (name: string, values: readonly number[]): void => console.log(values.map((value) => value.toFixed(1).padStart(7)).join(""), " " + name);
console.log("5 ms ごとの音量の幅（95% と 15% の差、dB）。帯域 " + bands.map(([low, high]) => String(low) + "-" + String(high)).join("、") + " Hz");
for (const [name, values] of Object.entries(sold)) show(name, values);
const audio = readAudio(process.argv[2] ?? new URL("../../out/master.wav", import.meta.url).pathname);
for (const [cycle, name] of names.entries()) show(name, bands.map(([low, high]) => rangeOf(audio, cycle * CYCLE, low, high)));
