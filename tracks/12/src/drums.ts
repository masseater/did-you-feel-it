import {
  clip,
  cored,
  curve,
  compress,
  drive,
  eq,
  fade,
  gained,
  highpass,
  layer,
  lowpass,
  mixInto,
  normalize,
  pitched,
  sample,
  scale,
  SR,
  stereo,
  transient,
  trimStart,
  width,
  db,
  type Stereo,
} from "../../../common/src/index.ts";
import { ASSETS } from "./sources.ts";

const load = (path: string): Stereo => sample(ASSETS + path);

const pair = (left: Stereo, right: Stereo): Stereo => ({ left: left.left, right: right.left });

const cut = (audio: Stereo, sec: number, fadeSec = 0.02): Stereo => {
  const frames = Math.min(audio.left.length, Math.round(sec * SR));
  return fade({ left: audio.left.slice(0, frames), right: audio.right.slice(0, frames) }, 0, fadeSec);
};

const forward = (audio: Stereo, restDb: number): Stereo =>
  scale(audio, curve([[0, 1], [0.0025, 1], [0.007, db(restDb)]], audio.left.length));

const early = (audio: Stereo, thresholdDb = -26): Stereo => trimStart(audio, thresholdDb, 0.3);

export const kick = (take: 1 | 2 | 3 = 1): Stereo => {
  const low = pitched(early(load("kick/low_" + String(take) + ".flac")), 0.5);
  const knock = early(load("kick/knock.flac"));
  const click = early(load("kick/click.flac"));
  const body = drive(lowpass(cut(low, 0.24, 0.08), 900, 12), { shape: "tanh", gainDb: 7, trimDb: -3 });
  const mixed = layer(
    { audio: normalize(body, 0), gainDb: 0 },
    { audio: normalize(cut(eq(knock, [{ kind: "lowCut", hz: 95, slope: 12 }, { kind: "highCut", hz: 2600 }]), 0.1, 0.05), 0), gainDb: -6 },
    { audio: normalize(cut(highpass(click, 1800, 12), 0.03, 0.02), 0), gainDb: -3 },
  );
  const shaped = eq(mixed, [
    { kind: "lowShelf", hz: 45, db: -3 },
    { kind: "bell", hz: 62, db: 2.5, q: 1.2 },
    { kind: "bell", hz: 260, db: -4, q: 0.9 },
    { kind: "bell", hz: 3400, db: 4, q: 0.7 },
  ]);
  const pressed = clip(scale(normalize(transient(shaped, { attackDb: 3, sustainDb: -2 }), 0), db(3)), { ceilingDb: 0, softness: 0.5 });
  return normalize(forward(fade(trimStart(pressed, -7, 0.1), 0.0002, 0.01), -3), -0.5);
};

const G_HALF = 12 * Math.log2(202.22 / 193.3);

export const snare = (take: 47 | 48 | 49, rim: 1 | 2 | 3 | 4, bright = 0): Stereo => {
  const mic = (name: string): Stereo => pitched(load("snare/main" + String(take) + "_" + name + ".flac"), G_HALF);
  const top = early(mic("Snare_top"));
  const bottom = early(mic("Snare_bottom"));
  const over = early(pair(mic("OHL"), mic("OHR")), -20);
  const room = early(pair(mic("AmbL"), mic("AmbR")), -20);
  const crack = pitched(early(load("snare/rim" + String(rim) + "_btm.flac")), 1.2);
  const stick = pitched(early(load("snare/rim" + String(rim) + "_top.flac")), -1.3);
  const wire = early(load("snare/wire" + String(rim) + ".flac"));
  const mixed = layer(
    { audio: normalize(cut(fade(trimStart(lowpass(top, 1800, 12), -5, 1.2), 0.0008, 0), 0.2, 0.12), 0), gainDb: -1 },
    { audio: normalize(cut(eq(bottom, [{ kind: "lowCut", hz: 700, slope: 24 }, { kind: "highShelf", hz: 6000, db: 5 }]), 0.22, 0.14), 0), gainDb: -7 },
    { audio: normalize(cut(eq(crack, [{ kind: "lowCut", hz: 900, slope: 24 }, { kind: "highShelf", hz: 5000, db: 3 }]), 0.16, 0.1), 0), gainDb: -6 },
    { audio: normalize(cut(eq(stick, [{ kind: "lowCut", hz: 160, slope: 12 }]), 0.12, 0.08), 0), gainDb: -10 },
    { audio: normalize(cut(eq(wire, [{ kind: "lowCut", hz: 2500, slope: 24 }, { kind: "highShelf", hz: 8000, db: 8 }]), 0.2, 0.14), 0), gainDb: -9 },
    { audio: normalize(cut(width(eq(over, [{ kind: "lowCut", hz: 450, slope: 24 }, { kind: "highShelf", hz: 5000, db: 6 }]), 1.5), 0.3, 0.18), 0), gainDb: -10 },
    { audio: normalize(cut(width(eq(room, [{ kind: "lowCut", hz: 220, slope: 12 }]), 1.6), 0.28, 0.2), 0), gainDb: -15 },
  );
  const shaped = eq(mixed, [
    { kind: "lowCut", hz: 120, slope: 12 },
    { kind: "bell", hz: 202, db: 4, q: 1.3 },
    { kind: "bell", hz: 620, db: -4, q: 0.8 },
    { kind: "highShelf", hz: 3500, db: 2 + bright },
  ]);
  const hit = cored(transient(shaped, { attackDb: 4, sustainDb: 0 }), { hz: 202, mixDb: -9, take: rim });
  const struck = scale(normalize(hit, 0), curve([[0, db(11)], [0.0015, db(11)], [0.005, db(5)]], hit.left.length));
  return normalize(forward(clip(struck, { ceilingDb: 0, softness: 0.45 }), -1.5), -0.5);
};

export const ghosts = (): Stereo[] =>
  [10, 12, 14, 16, 18, 20, 22, 24, 26, 28].map((take, index) => {
    const mic = (name: string): Stereo => pitched(load("snare/soft" + String(take) + "_" + name + ".flac"), G_HALF);
    const mixed = layer(
      { audio: early(mic("Snare_top")), gainDb: 0 },
      { audio: eq(early(mic("Snare_bottom")), [{ kind: "lowCut", hz: 900, slope: 12 }, { kind: "highShelf", hz: 5000, db: 6 }]), gainDb: 3 },
      { audio: width(eq(early(pair(mic("OHL"), mic("OHR")), -20), [{ kind: "lowCut", hz: 500, slope: 12 }, { kind: "highShelf", hz: 5000, db: 5 }]), 1.4), gainDb: 2 },
    );
    void index;
    return normalize(eq(forward(transient(cut(mixed, 0.16, 0.1), { attackDb: 5, sustainDb: -2 }), -5), [{ kind: "lowCut", hz: 150, slope: 12 }, { kind: "bell", hz: 500, db: -3, q: 0.8 }, { kind: "highShelf", hz: 3500, db: 5 }]), 0);
  });

const metal = (path: string, lowCut: number, sec: number, tilt = 0): Stereo =>
  normalize(
    cut(eq(early(load("cymbal/" + path + ".flac")), [{ kind: "lowCut", hz: lowCut, slope: 24 }, { kind: "highShelf", hz: 9000, db: tilt }]), sec, sec * 0.6),
    0,
  );

export const hats = (level: 3 | 4 | 5 | 6): Stereo[] => [1, 2, 3].map((take) => metal("hat" + String(level) + "_" + String(take), 500, 0.12, 2));
export const looseHats = (level: 4 | 5 | 6): Stereo[] => [1, 2, 3].map((take) => metal("loose" + String(level) + "_" + String(take), 500, 0.2, 2));
export const openHats = (): Stereo[] => [1, 2, 3].map((take) => metal("half_" + String(take), 600, 0.34, 3));
export const rides = (level: 5 | 7 | 9): Stereo[] => [1, 2, 3].map((take) => metal("ride" + String(level) + "_" + String(take), 500, 0.9, 2));
export const bells = (): Stereo[] => [1, 2, 3].map((take) => metal("bell_" + String(take), 700, 1.1, 1));
export const crashes = (): Stereo[] => [1, 2].map((take) => metal("crash_" + String(take), 300, 3.6, 3));

export const bus = (audio: Stereo): Stereo => {
  const squeezed = compress(audio, { thresholdDb: -20, ratio: 6, attackMs: 4, releaseMs: 70, makeupDb: 8 });
  const out = stereo(audio.left.length);
  mixInto(out, audio, 0);
  mixInto(out, eq(squeezed, [{ kind: "lowCut", hz: 180, slope: 12 }]), 0, { gain: db(-13) });
  return out;
};

export { gained };
