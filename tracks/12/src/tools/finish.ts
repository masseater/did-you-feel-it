import { compress, eq, highpass, multiband, type Stereo } from "../../../../common/src/index.ts";
import type { MasterOptions } from "../../../../common/src/master.ts";

const monoBelow = (audio: Stereo, frequency: number): Stereo => {
  const side = audio.left.map((value, index) => 0.5 * (value - audio.right[index]!));
  const high = highpass(side, frequency, 24);
  const middle = audio.left.map((value, index) => 0.5 * (value + audio.right[index]!));
  return { left: middle.map((value, index) => value + high[index]!), right: middle.map((value, index) => value - high[index]!) };
};

export const glueOf = (premaster: Stereo, options: MasterOptions): Stereo => {
  let audio = monoBelow(highpass(premaster, 22, 12), options.monoBelowHz ?? 110);
  if (options.eq !== undefined) audio = eq(audio, options.eq);
  if (options.prepare !== undefined) audio = options.prepare(audio);
  const glue = options.glueDb ?? 0;
  if (glue <= 0) return audio;
  return multiband(audio, [140, 3200], (band, index) =>
    compress(band, {
      thresholdDb: [-14, -17, -22][index] ?? -17,
      ratio: 1.6,
      attackMs: [30, 20, 10][index] ?? 20,
      releaseMs: [180, 140, 100][index] ?? 140,
      kneeDb: 10,
      mix: Math.min(1, glue / 3),
    }),
  );
};
