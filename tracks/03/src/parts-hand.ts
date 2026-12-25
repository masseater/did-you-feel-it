import {
  at,
  clip,
  cored,
  curve,
  eq,
  fade,
  gained,
  highpass,
  knocks,
  layer,
  mixInto,
  needle,
  normalize,
  rmsDb,
  scale,
  seated,
  seconds,
  slice,
  SR,
  stereo,
  strike,
  strokes as pencil,
  toStereo,
  trimStart,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { memo } from "./assets.ts";
import { snare } from "./kit.ts";
import { crust } from "./parts-tops.ts";
import { flatBurst, moment } from "./parts-space.ts";
import { HOLES, sec } from "./plan.ts";

export const CORE_HZ = 185;
const HOLE_DB = -23;

export const coredSnare = memo((): Stereo => normalize(cored(snare(), { hz: CORE_HZ, mixDb: -9 }), -0.5));

const struck = (audio: Stereo): Stereo => {
  const cut = slice(trimStart(highpass(audio, 520, 24), -6, 0.3), 0, seconds(0.42));
  const length = cut.left.length;
  return normalize(scale(cut, curve([[0, 1], [0.004, 1], [0.03, 0.5], [length / SR, 0, 2]], length)), 0);
};

export const looseKit = memo((): Stereo[] => {
  const metal = crust();
  const plates = ["anvil", "brake", "scrap/e", "brake-low", "stick", "brake"];
  return plates.map((name, index) =>
    normalize(
      clip(
        layer(
          { audio: normalize(coredSnare(), -1), gainDb: 0 },
          { audio: struck(metal[name]!), gainDb: index % 2 === 0 ? -4 : -3 },
        ),
        { ceilingDb: -0.5, softness: 0.5 },
      ),
      -0.5,
    ),
  );
});

export const touch = memo((): Stereo => {
  const light = fade(slice(flatBurst(0.2, -3), 0, seconds(0.055)), 0.0005, 0.03);
  const hand = knocks({ hz: CORE_HZ, from: 0.75 })[3]!;
  return seated(layer({ audio: normalize(hand, -2) }, { audio: eq(light, [{ kind: "lowCut", hz: 200, slope: 24 }]), gainDb: -9 }));
});

export const loosened = (grid: Grid, events: readonly Hit[]): Stereo => strike(grid, events, looseKit(), { velocityDb: 16, choke: true, offsetMs: 6 });

const FAREWELL = at(199);

export const HOLE_STROKES: Hit[] = [
  ...HOLES.map(({ bar, from, until }) => ({ step: at(bar, from + 0.2), vel: until - from > 3 ? 1 : 0.9 })),
  { step: FAREWELL, vel: 0.8 },
].map((hit) => ({ ...hit, tag: "needle", free: true }));

const written = (audio: Float32Array | Stereo, targetDb: number): Stereo => {
  const near = toStereo(audio);
  const heard = rmsDb(highpass(near, 1200, 24), 0, Math.min(near.left.length, seconds(sec(2.3))));
  return gained(near, targetDb - heard);
};

export const writing = (grid: Grid, asks: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const pool = pencil({ from: 0.4, to: 0.7 });
  const lasting = pool.filter((piece) => piece.left.length >= seconds(sec(2.5)));
  HOLES.forEach(({ bar, from, until }, index) => {
    const start = grid.sample(at(bar, from + 0.2));
    if (start >= grid.length) return;
    const length = seconds(sec(until - from));
    const long = until - from > 3;
    const line = long
      ? fade(needle(moment(until - from > 8 ? 9 : 2.2), length), 0.004, 0.02)
      : fade(slice(lasting[(index * 5 + 1) % lasting.length]!, 0, length), 0.002, 0.02);
    mixInto(out, seated(written(line, HOLE_DB)), start);
  });
  asks.forEach((hit, index) => {
    const start = grid.sample(hit.step);
    if (start < grid.length) mixInto(out, seated(pool[(index * 7 + 3) % pool.length]!), start, { gain: 0.42 * hit.vel });
  });
  const last = grid.sample(FAREWELL);
  if (last < grid.length) mixInto(out, gained(seated(fade(needle(moment(40), seconds(7.2), { seed: "listening" }), 0.5, 1.6)), -1), last);
  return out;
};
