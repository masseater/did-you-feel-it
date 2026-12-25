import {
  curve,
  drive,
  eq,
  fade,
  gained,
  knocks,
  normalize,
  sample,
  scale,
  seconds,
  sine,
  slice,
  sum,
  toStereo,
  type Stereo,
} from "../../../common/src/index.ts";
import { E1 } from "./plan.ts";
import { ASSETS } from "./sources.ts";

const LENGTH_SEC = 3.2;

export const boom = (): Stereo => {
  const length = seconds(LENGTH_SEC);
  const pitch = curve([[0, E1 * 2.4], [0.05, E1 * 1.25, 3], [0.3, E1, 3]], length);
  const body = scale(sine(pitch, length, { phase: 0.25 }), curve([[0, 1], [0.25, 0.6, 2], [LENGTH_SEC, 0, 4]], length));
  const quake = slice(sample(ASSETS + "earth/strike.wav"), 0, length);
  const knock = knocks({ hz: 101, from: 0.9 })[0]!;
  const mixed = sum(
    gained(toStereo(drive(body, { shape: "soft", gainDb: 3, trimDb: -3 })), -5),
    gained(normalize(eq(quake, [{ kind: "highCut", hz: 3000, slope: 12 }]), 0), -4),
    gained(normalize(knock, 0), -8),
  );
  return normalize(fade(slice(mixed, 0, length), 0.0002, 1), -1);
};
