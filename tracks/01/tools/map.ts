import { loudness, peakOf, readRaw, type Hit, type Note, type Stereo } from "../../../common/src/index.ts";
import { barSample } from "../src/theory.ts";

const song = (await import("../src/song.ts")).default;
const mode = process.argv[2] ?? "count";
const span = Number(process.argv[3] ?? 8);
const blocks = Array.from({ length: Math.ceil(256 / span) }, (_, index) => index * span);
console.log("".padEnd(12) + blocks.map((bar) => String(bar).padStart(5)).join(""));
for (const [name, part] of Object.entries(song.parts)) {
  const audio = mode === "lufs" ? readRaw(new URL("../.cache/part/" + name + ".f32", import.meta.url).pathname) : undefined;
  const cells = blocks.map((bar) => {
    if (audio === undefined) {
      const count = ((part.events ?? []) as Array<Hit | Note>).filter((event) => event.step >= bar * 16 && event.step < (bar + span) * 16).length;
      return (count === 0 ? "." : String(count)).padStart(5);
    }
    const piece: Stereo = { left: audio.left.subarray(barSample(bar), barSample(bar + span)), right: audio.right.subarray(barSample(bar), barSample(bar + span)) };
    if (peakOf(piece) < 1e-4) return "    .";
    return loudness(piece).integrated.toFixed(0).padStart(5);
  });
  console.log(name.padEnd(12) + cells.join(""));
}
