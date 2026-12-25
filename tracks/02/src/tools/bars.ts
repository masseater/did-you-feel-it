import { fileURLToPath } from "node:url";
import { at, bandLevels, loudness, peakOf, readWav, toDb } from "../../../../common/src/index.ts";
import { grid } from "../plan.ts";

const [from = "0", to = "172", span = "4", file = fileURLToPath(new URL("../../.cache/draft.wav", import.meta.url))] = process.argv.slice(2);
const audio = readWav(file);
for (let bar = Number(from); bar < Number(to); bar += Number(span)) {
  const start = grid.sample(at(bar));
  const end = grid.sample(at(bar + Number(span)));
  const cut = { left: audio.left.subarray(start, end), right: audio.right.subarray(start, end) };
  console.log(
    [
      String(bar).padStart(4) + " 小節",
      loudness(cut).integrated.toFixed(1).padStart(6) + " LUFS",
      toDb(peakOf(cut)).toFixed(1).padStart(6) + " dBFS",
      ...Object.entries(bandLevels(cut)).map(([name, value]) => name + value.toFixed(1).padStart(6)),
    ].join("  "),
  );
}
