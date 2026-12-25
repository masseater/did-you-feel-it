import {
  clip,
  compress,
  db,
  drive,
  eq,
  fade,
  gained,
  highpass,
  mixInto,
  normalize,
  pitched,
  seconds,
  slice,
  stereo,
  strike,
  sum,
  toMono,
  transient,
  trimStart,
  width,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { asset, memo } from "./assets.ts";

const clean = (name: string): Stereo => trimStart(asset(name), -26, 0.3);

const cut = (audio: Stereo, sec: number, tail = 0.02): Stereo => fade(slice(audio, 0, seconds(sec)), 0, tail);

const dry = memo(() => ({
  kick: normalize(sum(gained(clean("kick/front"), -2), gained(clean("kick/room"), -4)), -2),
  snare: normalize(sum(clean("snare/kit"), gained(clean("snare/kit-room"), -3), gained(clean("snare/bright-room"), -5)), -1),
  ghosts: ["ghost/a", "ghost/b", "ghost/c"].map((name) => normalize(cut(clean(name), 0.12, 0.06), -6)),
  hats: ["hat/a", "hat/b", "hat/c", "hat/d"].map((name) => normalize(cut(clean(name), 0.075, 0.05), -10)),
}));

export type Loop = { kick: Hit[]; snare: Hit[]; ghost: Hit[]; hat: Hit[] };

export const breakLoop = (grid: Grid, loop: Loop): Stereo => {
  const kit = dry();
  const raw = sum(
    strike(grid, loop.kick, cut(kit.kick, 0.16, 0.08), { velocityDb: 12 }),
    strike(grid, loop.snare, cut(pitched(kit.snare, 1.5), 0.2, 0.12), { velocityDb: 12 }),
    strike(grid, loop.ghost, kit.ghosts, { velocityDb: 14 }),
    strike(grid, loop.hat, kit.hats, { velocityDb: 14, pan: 0.25 }),
  );
  const tight = compress(eq(raw, [{ kind: "lowCut", hz: 170, slope: 24 }]), {
    thresholdDb: -24,
    ratio: 4,
    attackMs: 4,
    releaseMs: 45,
    makeupDb: 9,
  });
  const snappy = transient(tight, { attackDb: 6, sustainDb: -9 });
  const dirty = drive(snappy, { shape: "tanh", gainDb: 6, bias: 0.1, mix: 0.7 });
  return width(
    eq(dirty, [
      { kind: "lowCut", hz: 230, slope: 24 },
      { kind: "bell", hz: 900, db: -2, q: 0.9 },
      { kind: "bell", hz: 6500, db: 3, q: 0.6 },
    ]),
    0.7,
  );
};

const spark = memo((): Stereo[] => {
  const source = highpass(asset("radio/hooks"), 1400, 24);
  const mono = toMono(source);
  const found: number[] = [];
  const reach = seconds(0.35);
  const rank = Array.from(mono, (value, index) => ({ level: Math.abs(value), index }))
    .filter(({ level }) => level > 0.03)
    .toSorted((one, two) => two.level - one.level);
  for (const { index } of rank) {
    if (found.length >= 24) break;
    if (found.every((other) => Math.abs(other - index) > reach)) found.push(index);
  }
  return found.map((index) => {
    const piece = slice(source, Math.max(0, index - 24), index + seconds(0.09));
    const sharp = transient(piece, { attackDb: 8, sustainDb: -6 });
    return normalize(clip(normalize(fade(sharp, 0.0002, 0.05), 8), { ceilingDb: 0, softness: 0.5 }), -1);
  });
});

export const crackle = (grid: Grid, events: readonly Hit[]): Stereo =>
  strike(grid, events, spark(), {
    velocityDb: 20,
    pan: (_, index) => [-0.75, 0.6, -0.35, 0.8, 0.1, -0.6][index % 6]!,
  });

const SCRAPS = ["scrap/a", "scrap/b", "scrap/c", "scrap/d", "scrap/e"] as const;

export const crust = memo((): Record<string, Stereo> => {
  const made: Record<string, Stereo> = {};
  SCRAPS.forEach((name, index) => {
    const raw = cut(clean(name), 0.5, 0.3);
    made[name] = normalize(
      clip(normalize(eq(raw, [{ kind: "lowCut", hz: 260 + index * 40, slope: 24 }]), 6), { ceilingDb: 0, softness: 0.5 }),
      -1,
    );
  });
  made["zap/a"] = normalize(cut(highpass(clean("zap/a"), 500, 24), 0.7, 0.4), -1);
  made["zap/b"] = normalize(cut(highpass(clean("zap/b"), 500, 24), 0.7, 0.4), -1);
  made["brake"] = normalize(cut(highpass(pitched(clean("metal/brake"), -2.2), 300, 24), 0.4, 0.25), -1);
  made["brake-low"] = normalize(cut(highpass(pitched(clean("metal/brake-low"), -4), 200, 24), 0.4, 0.25), -1);
  made["anvil"] = normalize(cut(highpass(clean("metal/anvil"), 900, 24), 0.35, 0.3), -1);
  made["slap"] = normalize(cut(highpass(clean("metal/slap"), 400, 24), 0.2, 0.1), -1);
  made["stick"] = normalize(cut(highpass(pitched(clean("stick/a"), 3), 400, 24), 0.12, 0.06), -1);
  const bowed = clean("metal/bowed");
  const scrape = clean("gong/scrape");
  const groan = (audio: Stereo, semitones: number, from: number, sec: number): Stereo =>
    normalize(
      drive(fade(eq(pitched(slice(audio, seconds(from), seconds(from + sec * 2 ** (semitones / 12))), semitones), [{ kind: "lowCut", hz: 130, slope: 24 }]), 0.004, sec * 0.5), {
        shape: "tanh",
        gainDb: 8,
      }),
      -1,
    );
  made["groan/a"] = groan(bowed, -14, 0.05, 1.5);
  made["groan/b"] = groan(scrape, -9, 0, 1.6);
  made["groan/c"] = groan(bowed, -19, 0.4, 1.9);
  made["glass"] = normalize(cut(highpass(clean("glass/a"), 2500, 24), 0.35, 0.2), -1);
  return made;
});

export const scraped = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const kit = crust();
  events.forEach((hit, index) => {
    const name = hit.tag ?? "scrap/a";
    const audio = kit[name];
    if (audio === undefined) throw new Error("打楽器がありません: " + name);
    mixInto(out, audio, grid.sample(hit.step), {
      gain: db((Math.min(1, hit.vel) - 1) * 20),
      pan: [-0.5, 0.45, -0.2, 0.6, 0.25][index % 5]!,
    });
  });
  return out;
};
