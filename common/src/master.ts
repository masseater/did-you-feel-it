import { db, scale, type Stereo } from "./core.ts";
import { clip, compress, limit, multiband } from "./dynamics.ts";
import { eq, highpass, type EqMove } from "./filter.ts";
import { loudness, truePeak } from "./measure.ts";

export type MasterOptions = {
  lufs: number;
  ceilingDb?: number;
  eq?: readonly EqMove[];
  glueDb?: number;
  monoBelowHz?: number;
  clipSoftness?: number;
  clipOverDb?: number;
  prepare?: (audio: Stereo) => Stereo;
};

const monoBelow = (audio: Stereo, frequency: number): Stereo => {
  const length = audio.left.length;
  const side = new Float32Array(length);
  for (let index = 0; index < length; index += 1) side[index] = 0.5 * (audio.left[index]! - audio.right[index]!);
  const high = highpass(side, frequency, 24);
  const out = { left: new Float32Array(length), right: new Float32Array(length) };
  for (let index = 0; index < length; index += 1) {
    const middle = 0.5 * (audio.left[index]! + audio.right[index]!);
    out.left[index] = middle + high[index]!;
    out.right[index] = middle - high[index]!;
  }
  return out;
};

const glue = (audio: Stereo, amountDb: number): Stereo =>
  multiband(audio, [140, 3200], (band, index) =>
    compress(band, {
      thresholdDb: [-14, -17, -22][index] ?? -17,
      ratio: 1.6,
      attackMs: [30, 20, 10][index] ?? 20,
      releaseMs: [180, 140, 100][index] ?? 140,
      kneeDb: 10,
      mix: Math.min(1, amountDb / 3),
    }),
  );

export const master = (premaster: Stereo, options: MasterOptions): { audio: Stereo; gainDb: number } => {
  const ceiling = options.ceilingDb ?? -1;
  let audio = highpass(premaster, 22, 12);
  audio = monoBelow(audio, options.monoBelowHz ?? 110);
  if (options.eq !== undefined) audio = eq(audio, options.eq);
  if (options.prepare !== undefined) audio = options.prepare(audio);
  if ((options.glueDb ?? 0) > 0) audio = glue(audio, options.glueDb ?? 0);

  const finish = (gainDb: number): Stereo => {
    const pushed = clip(scale(audio, db(gainDb)), {
      ceilingDb: ceiling + (options.clipOverDb ?? 1.2),
      softness: options.clipSoftness ?? 0.35,
    });
    return limit(pushed, { ceilingDb: ceiling - 0.1, lookaheadMs: 1.5, releaseMs: 45 });
  };

  let gain = options.lufs - loudness(audio).integrated;
  let result = finish(gain);
  let level = loudness(result).integrated;
  let slope = 1;
  for (let attempt = 0; attempt < 8 && Math.abs(options.lufs - level) >= 0.1; attempt += 1) {
    const move = Math.max(-6, Math.min(6, (options.lufs - level) / slope));
    result = finish(gain + move);
    const reached = loudness(result).integrated;
    slope = Math.max(0.2, Math.min(1, (reached - level) / move));
    gain += move;
    level = reached;
  }
  const over = 20 * Math.log10(truePeak(result)) - ceiling;
  return { audio: over > 0 ? scale(result, db(-over - 0.02)) : result, gainDb: gain };
};
