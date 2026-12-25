import { existsSync, readdirSync } from "node:fs";
import { bandLevels, loudness, peakOf, readAudio, readRaw, SR, toDb, type Stereo } from "../../../common/src/index.ts";
import { plan } from "../src/form.ts";
import { barSample } from "../src/theory.ts";

const root = new URL("../.cache/", import.meta.url).pathname;
const wanted = process.argv.slice(2);
const kinds = wanted.length > 0 ? wanted : ["stem", "return"];
const cut = (audio: Stereo, from: number, to: number): Stereo => ({ left: audio.left.subarray(from, to), right: audio.right.subarray(from, to) });

console.log("LUFS".padEnd(16) + plan.map((section) => section.name.padStart(7)).join(""));
const show = (name: string, audio: Stereo): void => {
  const cells = plan.map((section) => {
    const piece = cut(audio, barSample(section.bar), barSample(section.bar + section.bars));
    if (peakOf(piece) < 1e-4) return "      .";
    const level = loudness(piece).integrated;
    return (level < -70 ? "<-70" : level.toFixed(1)).padStart(7);
  });
  console.log(name.padEnd(16) + cells.join("") + "  山 " + toDb(peakOf(audio)).toFixed(1));
};
const only = (process.env.ONLY ?? "").split(",").filter((name) => name !== "");
for (const kind of kinds) {
  const folder = root + kind + "/";
  if (!existsSync(folder)) continue;
  for (const file of readdirSync(folder).sort()) if (file.endsWith(".f32") && (only.length === 0 || only.includes(file.replace(".f32", "")))) show(file.replace(".f32", ""), readRaw(folder + file));
}
if (existsSync(root + "draft.wav") && kinds.includes("stem")) {
  const audio = readAudio(root + "draft.wav");
  show("マスター", audio);
  for (const section of plan) {
    const piece = cut(audio, barSample(section.bar), barSample(section.bar + section.bars));
    console.log(section.name.padEnd(8), Object.entries(bandLevels(piece)).map(([band, value]) => band + " " + value.toFixed(1)).join("  "));
  }
}
console.log((performance.now() / 1000).toFixed(1) + " s、" + String(SR));
