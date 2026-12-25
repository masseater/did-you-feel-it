import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type Gap = { s?: number; core?: number; bc?: number; ab?: number };

export type Station = {
  degree: number;
  file: string;
  station: string;
  channel: string;
  distance: number;
  rate: number;
  firstSec: number;
  snr: number;
  peakUmPerSec: number;
  scaleToUmPerSec: number;
};

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;

const GAPS = read<Gap[]>("./gaps.json");

export const RECORDS = fileURLToPath(new URL("../assets/records/", import.meta.url));
export const stations = read<Station[]>("../assets/records/records.json");

export const SPEED = 128;

export const gapAt = (degree: number): Gap => {
  const low = Math.max(0, Math.min(180, Math.floor(degree)));
  const high = Math.min(180, low + 1);
  const part = degree - low;
  const from = GAPS[low] ?? {};
  const to = GAPS[high] ?? {};
  const mix = (first?: number, second?: number): number | undefined =>
    first === undefined ? undefined : second === undefined ? first : first + (second - first) * part;
  const s = mix(from.s, to.s);
  const core = mix(from.core, to.core);
  const bc = mix(from.bc, to.bc);
  const ab = mix(from.ab, to.ab);
  return {
    ...(s === undefined ? {} : { s }),
    ...(core === undefined ? {} : { core }),
    ...(bc === undefined ? {} : { bc }),
    ...(ab === undefined ? {} : { ab }),
  };
};

export const stationAt = (degree: number): Station =>
  stations.reduce((best, station) =>
    Math.abs(station.distance - degree) < Math.abs(best.distance - degree) ? station : best,
  );

export const SHAKING: ReadonlyArray<readonly [degree: number, umPerSec: number]> = stations.map((station) => [
  station.degree,
  station.peakUmPerSec,
]);
