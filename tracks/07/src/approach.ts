import {
  convolveStereo,
  curve,
  db,
  eq,
  fade,
  highpass,
  impulse,
  layer,
  lowpass,
  mixInto,
  normalize,
  pitched,
  scale,
  seconds,
  slice,
  SR,
  stereo,
  sum,
  toStereo,
  type Grid,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { gapAt, stationAt } from "./earth.ts";
import { boxTap, decay, once, tok } from "./kit.ts";
import { handKnock } from "./maker.ts";
import { secondary } from "./quake.ts";
import { CLOSING, RESUME } from "./score.ts";
import { record } from "./waves.ts";

const STEP_SEC = 15 / 174;

const degreeOf = (hit: Hit): number => Math.floor(hit.step / 16);

const slowed = (degree: number, afterSec: number): Stereo =>
  once(["slowed", stationAt(degree).file, afterSec.toFixed(4)].join("/"), () => {
    const { audio, first } = record(degree);
    const start = first + seconds(afterSec - 0.002);
    const wave = pitched(audio.slice(start, start + seconds(0.3)), -12);
    return toStereo(normalize(fade(highpass(wave, 400, 24), 0.0005, 0.42), 0));
  });

const bright = (audio: Stereo): Stereo =>
  eq(audio, [
    { kind: "lowCut", hz: 360, slope: 24 },
    { kind: "bell", hz: 1500, db: 8, q: 0.7 },
    { kind: "highShelf", hz: 2600, db: 9 },
  ]);

const struck = (degree: number, afterSec: number): Stereo =>
  once(["struck", degree, afterSec.toFixed(4)].join("/"), () =>
    normalize(
      layer(
        { audio: normalize(bright(tok(0, false)), 0), gainDb: 0 },
        { audio: normalize(bright(handKnock(degree)), 0), gainDb: -5 },
        { audio: decay(boxTap(5, -1), [[0, 0], [25, -3], [70, -18], [110, -60]]), gainDb: -3 },
        { audio: slowed(degree, afterSec), gainDb: -10 },
      ),
      0,
    ),
  );

const travelling = (degree: number): Stereo =>
  once("travelling/" + String(degree), () => {
    const { audio, first } = record(degree);
    const length = seconds((gapAt(degree).core ?? 0) * STEP_SEC);
    const wave = highpass(pitched(audio.slice(first, first + length), -12), 420, 24);
    const lengthSec = wave.length / SR;
    const swelling = curve([[0, 0], [lengthSec * 0.35, 0.06], [lengthSec - 0.03, 1], [lengthSec - 0.012, 0], [lengthSec, 0]], wave.length);
    return toStereo(normalize(scale(wave, swelling), 0));
  });

export const sent = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  for (const hit of events) {
    const degree = degreeOf(hit);
    mixInto(out, struck(degree, 0), grid.sample(hit.step), { gain: db(1.5), pan: -0.12 });
    if (degree > CLOSING) mixInto(out, travelling(degree), grid.sample(hit.step), { gain: db(-10), pan: 0.15 });
  }
  return out;
};

export const boxed = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  for (const hit of events) {
    const side = hit.tag === "3" ? 1 : -1;
    const tap = layer({ audio: boxTap(side > 0 ? 3 : 2, -1), gainDb: 0 }, { audio: normalize(bright(boxTap(side > 0 ? 3 : 2, -1)), 0), gainDb: 0 });
    mixInto(out, normalize(tap, 0), grid.sample(hit.step), { gain: db((hit.vel - 1) * 16 + 3), pan: 0.28 * side });
  }
  return out;
};

const reflection = (degree: number): Stereo => {
  const near = (degree - CLOSING) / (RESUME - 1 - CLOSING);
  const knock = layer(
    { audio: struck(degree, (gapAt(degree).core ?? 0) * STEP_SEC), gainDb: 0 },
    { audio: highpass(secondary(), 80, 24), gainDb: -14 },
  );
  const dry = lowpass(normalize(knock, 0), 3400 * 2 ** (1.6 * near), 12);
  const lasting = sum(dry, stereo(seconds(1.6)));
  const deep = convolveStereo(lasting, impulse("core", { decaySec: 1.3, dampHz: 2600, attackMs: 8, early: 9, lowCutHz: 500 }));
  return sum(lasting, scale(normalize(slice(deep, 0, lasting.left.length), 0), db(-15 - 8 * near)));
};

export const returned = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  for (const hit of events) {
    const near = (degreeOf(hit) - CLOSING) / (RESUME - 1 - CLOSING);
    mixInto(out, reflection(degreeOf(hit)), grid.sample(hit.step), { gain: db(1.5 + 1.5 * near), pan: 0.45 - 0.4 * near });
  }
  return out;
};
