import {
  at,
  byTime,
  clip,
  compress,
  crush,
  db,
  drive,
  eq,
  fade,
  highpass,
  hits,
  knocks,
  layer,
  lowpass,
  mixInto,
  normalize,
  pitched,
  reverse,
  scale,
  stereo,
  strike,
  sum,
  toMono,
  toStereo,
  transient,
  type Grid,
  type Hit,
  type HitOptions,
  type Stereo,
} from "../../../common/src/index.ts";
import { amen, body, everything, marksOnly } from "./amen.ts";
import { ride, rideDb, type Move } from "./motion.ts";
import { LEAD_MS, led } from "./onset.ts";
import { APPROACH, asset, PASSES, passNamed } from "./plan.ts";
import { hitsOf, renderCuts, type Cut } from "./slicer.ts";
import { heard } from "./stops.ts";

const shot = (path: string, options: { pitch?: number; searchMs?: number; aboveHz?: number } = {}): Stereo =>
  led(pitched(asset(path), options.pitch ?? 0), options);
const cut = (audio: Stereo, sec: number, tail = 0.05): Stereo =>
  fade(
    { left: audio.left.slice(0, Math.round(sec * 48000)), right: audio.right.slice(0, Math.round(sec * 48000)) },
    0,
    tail,
  );
const centered = (audio: Stereo): Stereo => toStereo(toMono(audio));

const only = (cuts: readonly Cut[], from: number, to: number): Cut[] =>
  cuts.filter((item) => item.at >= at(from) && item.at < at(to));

export const kickLayers = (): Stereo[] =>
  [1, 2].flatMap((take) =>
    [8, 7].map((level) => {
      const number = String(level) + "_" + String(take) + ".flac";
      const beater = centered(shot("drums/kick_in_" + number, { aboveHz: 900 }));
      const shell = centered(shot("drums/kick_out_" + number, { aboveHz: 500 }));
      const weight = lowpass(centered(shot("drums/kick_heavy.flac", { aboveHz: 300 })), 115, 24);
      const mixed = layer(
        { audio: eq(shell, [{ kind: "lowCut", hz: 44, slope: 24 }, { kind: "bell", hz: 240, db: -4, q: 1.1 }]) },
        { audio: normalize(eq(beater, [{ kind: "lowCut", hz: 1100 }, { kind: "bell", hz: 3600, db: 3, q: 0.8 }])), gainDb: -4 },
        { audio: normalize(weight), gainDb: -5 },
      );
      const pushed = drive(normalize(mixed), { shape: "soft", gainDb: 3.5, trimDb: -1 });
      return cut(normalize(clip(scale(pushed, db(2)), { ceilingDb: 0, softness: 0.5 }), -1), 0.21, 0.09);
    }),
  );

export const snareLayers = (): Stereo[] => {
  const knuckles = knocks({ hz: 196, from: 0.85 }).map((knock) => led(centered(knock), { searchMs: 20 }));
  return [1, 2, 3, 4].map((take) => {
    const number = String(take) + ".flac";
    const top = centered(shot("drums/snare_top_" + number, { pitch: -4 }));
    const wires = centered(shot("drums/snare_btm_" + number));
    const room = shot("drums/snare_ohl_" + number, { pitch: -2 });
    const crack = centered(shot("drums/crack_top_" + number));
    const mixed = layer(
      { audio: highpass(top, 130, 12), gainDb: 0 },
      { audio: highpass(wires, 900, 12), gainDb: -4 },
      { audio: highpass(room, 200, 12), gainDb: -7 },
      { audio: highpass(crack, 1400, 12), gainDb: -2 },
      { audio: knuckles[take % knuckles.length]!, gainDb: -7 },
    );
    const firm = transient(mixed, { attackDb: 4, sustainDb: -2 });
    return cut(led(normalize(clip(scale(normalize(firm), db(5)), { ceilingDb: 0, softness: 0.5 })), { searchMs: 30 }), 0.24, 0.12);
  });
};

const drops = PASSES.map((pass): readonly [number, number] => [pass.bar, pass.bar + pass.bars]);
const inDrops = (hit: Hit): boolean => drops.some(([from, to]) => hit.step >= at(from) && hit.step < at(to));

const A1 = passNamed("A1").bar;
const B1 = passNamed("B1").bar;
const A2 = passNamed("A2").bar;
const B2 = passNamed("B2").bar;
const A3 = passNamed("A3").bar;
const B3 = passNamed("B3").bar;
const A4 = passNamed("A4").bar;

const loosened = [B1 - 1, A2 - 1, B2 - 2, B2 - 1, B3 - 1, A4 - 1];
const thinned = (bar: number): boolean => (bar >= A2 + 17 && bar < B2 + 10) || bar >= A3 - 2 && bar < A3 || bar >= A4 + 18;

const backbeats: Hit[] = PASSES.flatMap((pass) =>
  Array.from({ length: pass.bars }, (_, index) => pass.bar + index)
    .filter((bar) => !loosened.includes(bar) && !thinned(bar))
    .flatMap((bar) => [4, 12].map((step): Hit => ({ step: at(bar, step), vel: 0.9 }))),
);

const firstOf = (list: readonly Hit[]): Hit[] =>
  list.filter((hit, index) => index === 0 || hit.step - list[index - 1]!.step > 0.45);

const sixteenths = (list: readonly Hit[]): Hit[] =>
  list.filter((hit) => Math.abs(hit.step * 2 - Math.round(hit.step * 2)) < 0.01);

const halving = (hit: Hit): boolean => hit.step >= at(B3) && hit.step < at(A4);
const boned = (hit: Hit): boolean => !halving(hit) || Number.isInteger(hit.step);

const chopKicks: Hit[] = firstOf(sixteenths(hitsOf(marksOnly, body, "kick")))
  .filter(inDrops)
  .filter((hit) => hit.step < at(A4 + 21) && (hit.step < at(B2 + 8) || hit.step >= at(A3)));
export const kicks: Hit[] = chopKicks.filter(boned);

const chopSnares = sixteenths(hitsOf(marksOnly, body, "snare")).filter(inDrops);
const chopAndBeat: Hit[] = heard(firstOf(
  byTime(
    chopSnares
      .filter((hit) => hit.step < at(A4 + 18))
      .map((hit) => ({ ...hit, vel: [4, 12].includes(hit.step % 16) ? 1 : hit.vel * 0.72 })),
    backbeats.filter((beat) => !chopSnares.some((hit) => Math.abs(hit.step - beat.step) < 0.1)),
  ),
));
export const snares: Hit[] = chopAndBeat.filter((hit) => !halving(hit) || [4, 12].includes(hit.step % 16));

const chopGhosts: Hit[] = sixteenths(hitsOf(marksOnly, body, "ghost"))
  .filter(inDrops)
  .filter((hit) => hit.step < at(A4 + 16));
export const ghosts: Hit[] = chopGhosts.filter(boned);

const span = (from: number, bars: number, pattern: string, vel = 1): Hit[] =>
  heard(Array.from({ length: bars }, (_, bar) => hits(pattern, { bar: from + bar, vel })).flat());

export const shakers: Hit[] = byTime(
  span(A1 + 8, 15, "3254 3254 3254 3254", 1.2),
  span(B1 + 8, 7, "3254 3254 3254 3254", 1.2),
  span(A2, 16, "3254 3255 3254 3264", 1.3),
  span(A3, 23, "3264 3264 3264 3265", 1.3),
  span(B3 + 8, 7, "3264 3264 3264 3265", 1.3),
  span(A4, 16, "3264 3264 3264 3265", 1.3),
);

export const hats: Hit[] = byTime(
  span(B1, 15, "..5. ..6. ..5. ..6."),
  span(A2 + 8, 8, "..6. ..6. ..6. ..7."),
  span(A3 + 8, 8, "..6. ..7. ..6. ..7."),
  span(B3, 15, "..6. ..7. ..6. ..7."),
  span(A4 + 8, 8, "..6. ..7. ..6. ..7."),
);

export const rides: Hit[] = byTime(
  span(A1 + 16, 7, "7... 6... 7... 6..."),
  span(B1 + 8, 7, "7... 6... 7... 6..."),
  span(A3 + 16, 7, "8.5. 7.5. 8.5. 7.5."),
  span(B3 + 8, 7, "8.5. 7.5. 8.5. 7.5."),
  span(A4 + 8, 8, "8.5. 7.5. 8.5. 7.5."),
);

const slitPhrase = [
  ["7..5..6.5..6..5.", "...6..5...6.55.."],
  ["7..5..6.5...7.5.", "..6...5.6.5..66."],
] as const;

const slitBars = (from: number, bars: number, vel: number): { low: Hit[]; high: Hit[] } => ({
  low: Array.from({ length: bars }, (_, bar) => hits(slitPhrase[bar % 2]![0], { bar: from + bar, vel })).flat(),
  high: Array.from({ length: bars }, (_, bar) => hits(slitPhrase[bar % 2]![1], { bar: from + bar, vel })).flat(),
});

const slitSets = [slitBars(A1 + 8, 8, 1), slitBars(A2 + 8, 8, 1), slitBars(A3 + 8, 8, 1)];
export const slitLow: Hit[] = byTime(...slitSets.map((set) => set.low));
export const slitHigh: Hit[] = byTime(...slitSets.map((set) => set.high));

export const crashes: Hit[] = [
  { step: at(A1), vel: 1 },
  { step: at(A1 + 16), vel: 0.8 },
  { step: at(B1), vel: 0.9 },
  { step: at(B1 + 8), vel: 0.7 },
  { step: at(A2), vel: 0.9 },
  { step: at(A3), vel: 1 },
  { step: at(A3 + 8), vel: 0.8 },
  { step: at(A3 + 16), vel: 0.8 },
  { step: at(B3), vel: 0.95 },
  { step: at(B3 + 8), vel: 0.8 },
  { step: at(A4), vel: 1 },
  { step: at(A4 + 8), vel: 0.9 },
];

const SUCKED = [A1 + 8, A1 + 16, B1 + 8, A2 + 8, A3 + 8, A3 + 16, B3 + 8, A4 + 8];
export const sucks: Hit[] = SUCKED.map((bar) => ({ step: at(bar), vel: 1 }));

const DRUM_NAMES = ["kick", "snare", "ghost", "ride"] as const;
const tagged = (cuts: readonly Cut[], names: readonly (typeof DRUM_NAMES)[number][]): Hit[] =>
  byTime(...names.map((name) => hitsOf(marksOnly, cuts, name).map((hit) => ({ ...hit, tag: name }))));

export const amenHits: Hit[] = tagged(body, ["snare", "ghost", "ride"]);
export const farHits: Hit[] = tagged(only(everything, 0, A1), DRUM_NAMES);

const warm = (): ReturnType<typeof amen> => {
  const source = amen();
  return { ...source, audio: crush(source.audio, { bits: 12, rateHz: 33000, mix: 0.6 }) };
};

export const renderAmen = (grid: Grid): Stereo => {
  const near = eq(renderCuts(grid, warm(), body), [
    { kind: "lowCut", hz: 175, slope: 24 },
    { kind: "bell", hz: 330, db: -2.5, q: 1.1 },
    { kind: "bell", hz: 1700, db: 2, q: 0.8 },
    { kind: "bell", hz: 5200, db: -4, q: 0.7 },
    { kind: "highShelf", hz: 8000, db: -6.5 },
  ]);
  const punched = transient(near, { attackDb: 5, sustainDb: 0 });
  const pressed = compress(punched, { thresholdDb: -20, ratio: 8, attackMs: 4, releaseMs: 60, makeupDb: 9 });
  const burnt = drive(pressed, { shape: "tube", gainDb: 6, trimDb: -5 });
  const heat = rideDb(grid, PASSES.flatMap((pass): Move[] => {
    const level = [-13, -12, -13, -12, -7, -10, -7.5][pass.index]!;
    return [[at(pass.bar), level], [at(pass.bar + pass.bars) - 0.01, level]];
  }));
  return sum(scale(punched, db(-1.5)), scale(burnt, heat));
};

export const renderFar = (grid: Grid): Stereo => {
  const early = renderCuts(grid, warm(), only(everything, 0, A1));
  const open = ride(grid, [[at(8), 350], [at(APPROACH), 2600], [at(APPROACH) + 0.01, 900], [at(APPROACH + 1), 900], [at(A1), 15000]], "log");
  return scale(highpass(lowpass(early, open, 12), 170, 12), db(-5));
};

const lead = { offsetMs: LEAD_MS };

const MUTE = -20;
const struck = (grid: Grid, chopped: readonly Hit[], played: readonly Hit[], pool: readonly Stereo[], options: HitOptions): Stereo =>
  sum(
    strike(grid, chopped.map((hit) => (halving(hit) ? { ...hit, vel: MUTE } : hit)), pool, options),
    strike(grid, played.filter(halving), pool, options),
  );

export const renderKick = (grid: Grid): Stereo => struck(grid, chopKicks, kicks, kickLayers(), { ...lead, velocityDb: 16, choke: true });
export const renderSnare = (grid: Grid): Stereo => struck(grid, chopAndBeat, snares, snareLayers(), { ...lead, velocityDb: 20 });

export const renderGhosts = (grid: Grid): Stereo => {
  const pool = [8, 12, 16].map((level) =>
    cut(led(transient(highpass(centered(asset("drums/ghost_" + String(level) + ".flac")), 280, 12), { attackDb: 6, sustainDb: -3 })), 0.12, 0.06),
  );
  return struck(grid, chopGhosts, ghosts, pool, { ...lead, velocityDb: 24 });
};

export const renderShakers = (grid: Grid): Stereo => {
  const make = (path: string, pitch: number): Stereo =>
    cut(led(transient(highpass(centered(pitched(asset(path), pitch)), 2800, 24), { attackDb: 7, sustainDb: -4 }), { searchMs: 40, fadeMs: 6 }), 0.085, 0.04);
  const down = shakers.filter((hit) => hit.step % 2 === 0);
  const up = shakers.filter((hit) => hit.step % 2 !== 0);
  return sum(
    strike(grid, down, [make("perc/shaker_up_2.flac", 0), make("perc/shaker_up_2.flac", 0.6)], { ...lead, velocityDb: 26, pan: 0.25 }),
    strike(grid, up, [make("perc/shaker_up_1.flac", 1.5), make("perc/shaker_up_1.flac", 2.2)], { ...lead, velocityDb: 26, pan: 0.38 }),
  );
};

export const renderHats = (grid: Grid): Stereo =>
  strike(
    grid,
    hats,
    [1, 2, 3, 4].map((take) => cut(led(highpass(asset("drums/hat_half_" + String(take) + ".flac"), 900, 24)), 0.14, 0.08)),
    { ...lead, velocityDb: 24, pan: -0.3 },
  );

export const renderRides = (grid: Grid): Stereo =>
  strike(
    grid,
    rides,
    [1, 2, 3, 4].map((take) => cut(led(highpass(asset("drums/ride_" + String(take) + ".flac"), 500, 12)), 0.5, 0.35)),
    { ...lead, velocityDb: 24, pan: 0.15 },
  );

export const renderSlit = (grid: Grid, which: "low" | "high"): Stereo => {
  const raw = centered(shot("perc/slit_" + which + "_3.flac", { aboveHz: 700 }));
  const tap = normalize(highpass(raw, 900, 24));
  const sharp = transient(layer({ audio: raw, gainDb: -3 }, { audio: cut(tap, 0.03, 0.02), gainDb: 1 }), { attackDb: 5, sustainDb: 0 });
  const wood = cut(normalize(drive(normalize(sharp), { shape: "soft", gainDb: 4, trimDb: -2 })), 0.4, 0.25);
  return strike(grid, which === "low" ? slitLow : slitHigh, wood, { ...lead, velocityDb: 22, pan: which === "low" ? -0.45 : 0.45 });
};

export const renderCrashes = (grid: Grid): Stereo => {
  const stick = led(highpass(asset("drums/cymbal_stick.flac"), 700, 12));
  const pool = [1, 2, 3, 4].map((take) => {
    const wash = led(highpass(asset("drums/crash_" + String(take) + ".flac"), 420, 12), { searchMs: 20 });
    return cut(normalize(layer({ audio: wash, gainDb: -3 }, { audio: transient(stick, { attackDb: 8, sustainDb: 0 }), gainDb: 0 })), 3, 2.2);
  });
  return strike(grid, crashes, pool, { ...lead, velocityDb: 20 });
};

export const renderSucks = (grid: Grid): Stereo => {
  const swell = reverse(cut(led(highpass(asset("drums/crash_2.flac"), 500, 12)), 1.35, 1.1));
  const out = stereo(grid.length);
  for (const hit of sucks) mixInto(out, swell, grid.sample(hit.step) - swell.left.length, { gain: 0.8 });
  return out;
};
