import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { pipeline } from "@huggingface/transformers";
import { lowpass, mixInto, seconds, stereo, toMono, varispeed } from "../../../../../common/src/index.ts";
import { master } from "../../../../../common/src/master.ts";
import { grid } from "../../plan.ts";
import song from "../../song.ts";
import { readRange } from "../stems.ts";

const CACHE = fileURLToPath(new URL("../../../.cache/", import.meta.url));
const dtype = (process.env.DTYPE ?? "q8") as "q8" | "fp32";
const hear = await pipeline("automatic-speech-recognition", "onnx-community/whisper-small.en", { dtype, device: "cpu" });
const windows = process.argv[2]!.split(",").map((item) => item.split(":").map(Number) as [number, number]);
const low = Math.min(...windows.map(([from]) => from)) - 0.5;
const high = Math.max(...windows.map(([from, span]) => from + span)) + 0.1;
const start = Math.max(0, seconds(low));
const end = Math.min(grid.length, seconds(high));
const mix = stereo(end - start);
const only = process.env.ONLY?.split(",");
const gains = new Map((process.env.GAINS ?? "").split(",").filter((item) => item !== "").map((item): [string, number] => [item.split("=")[0]!, Number(item.split("=")[1])]));
for (const folder of ["stem", "return"]) for (const file of readdirSync(CACHE + folder)) {
  const name = file.replace(".f32", "");
  if (only !== undefined && !only.includes(name)) continue;
  mixInto(mix, readRange(CACHE + folder + "/" + file, start, end), 0, { gain: 10 ** ((gains.get(name) ?? 0) / 20) });
}
const { audio } = master(mix, { ...song.master!, lufs: Number(process.env.LUFS ?? "-6.2") });
const small = varispeed(lowpass(toMono(audio), 7600, 48), 3);
let good = 0;
for (const [from, span] of windows) {
  const cut = small.slice(Math.round((from - start / 48000) * 16000), Math.round((from + span - start / 48000) * 16000));
  const { text } = (await hear(cut)) as { text: string };
  const plain = text.toLowerCase().replaceAll(/[^a-z ]/gu, "");
  const found = (plain.match(/feel it/gu) ?? []).length;
  if (found > 0) good += 1;
  console.log(from.toFixed(1) + "+" + span, found > 0 ? "○" : "×", text.trim().slice(0, 150));
}
console.log("読めた窓", good + "/" + windows.length);
