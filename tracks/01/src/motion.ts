import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { highpass, lowpass, readRaw, SR, writeRaw } from "../../../common/src/index.ts";
import { EKONA, KERMADEC_ARRIVAL, TAMANRASSET, tracePath } from "./earth.ts";
import { BANK } from "./reed.ts";
import { fetchTrace, type Request } from "./seismic.ts";
import { PERIOD } from "./theory.ts";

export type MotionName = "swell" | "arrival" | "today";

type Recipe = { request: Request; day: number; seconds: number; low: number; high: number };

const RECIPES: Record<MotionName, Recipe> = {
  swell: { request: { ...EKONA, cha: "LHZ" }, day: 8.5, seconds: 14000, low: 0.03, high: 0.046 },
  arrival: { request: { ...EKONA, cha: "LHZ" }, day: KERMADEC_ARRIVAL - 8 / 86400, seconds: 900, low: 0.012, high: 0.2 },
  today: { request: { ...TAMANRASSET, cha: "LHZ" }, day: 23.5, seconds: 14000, low: 0.03, high: 0.046 },
};

const pathOf = (name: MotionName): string => join(BANK, "motion", name + ".f32");

export const prepareMotions = async (): Promise<void> => {
  for (const [name, recipe] of Object.entries(RECIPES) as Array<[MotionName, Recipe]>) {
    const trace = await fetchTrace(recipe.request, tracePath(recipe.request));
    const first = Math.round(recipe.day * 86400 * trace.rate);
    const lead = 4000;
    const cut = trace.samples.slice(first - lead, first + Math.round(recipe.seconds * trace.rate));
    const mean = cut.reduce((total, value) => total + value, 0) / cut.length;
    const scaled = cut.map((value) => value - mean);
    const shift = SR / trace.rate;
    const banded = lowpass(highpass(scaled, recipe.low * shift, 24), Math.min(0.45 * SR, recipe.high * shift), 24);
    const path = banded.slice(lead);
    mkdirSync(dirname(pathOf(name)), { recursive: true });
    writeRaw(pathOf(name), { left: path, right: path });
  }
};

const loaded = new Map<MotionName, Float32Array>();

export const motion = (name: MotionName, offset: number, cycles: number): Float32Array => {
  let path = loaded.get(name);
  if (path === undefined) {
    path = readRaw(pathOf(name)).left;
    loaded.set(name, path);
  }
  const from = Math.round(offset * PERIOD * 2);
  const count = Math.max(4, Math.round(cycles * PERIOD));
  return path.slice(from % Math.max(1, path.length - count), (from % Math.max(1, path.length - count)) + count);
};
