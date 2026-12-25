import { fileURLToPath } from "node:url";
import { fade, peakOf, sample, seconds, slice, type Stereo } from "../../../common/src/index.ts";

const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));

export const raw = (name: string): Stereo => sample(ASSETS + name + ".flac");

export const struck = (
  name: string,
  options: { thresholdDb?: number; leadMs?: number; withinSec?: number; skipSec?: number } = {},
): Stereo => {
  const source = slice(raw(name), seconds(options.skipSec ?? 0));
  const search = Math.min(source.left.length, seconds(options.withinSec ?? 0.6));
  const threshold = peakOf(slice(source, 0, search)) * 10 ** ((options.thresholdDb ?? -9) / 20);
  let start = 0;
  while (start < search && Math.abs(source.left[start]!) < threshold && Math.abs(source.right[start]!) < threshold) start += 1;
  return fade(slice(source, Math.max(0, start - seconds((options.leadMs ?? 0.7) / 1000))), 0.0004, 0);
};
