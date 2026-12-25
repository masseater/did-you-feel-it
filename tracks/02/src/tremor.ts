import {
  clamp,
  clip,
  curve,
  db,
  drive,
  eq,
  fade,
  highpass,
  knocks,
  layer,
  lowpass,
  mixInto,
  normalize,
  pitched,
  random,
  reverb,
  scale,
  seconds,
  SR,
  stereo,
  strike,
  sum,
  svf,
  toStereo,
  width,
  type Hit,
  type Stereo,
} from "../../../common/src/index.ts";
import { at } from "../../../common/src/score.ts";
import { BAR, grid, LOOSENED, MELTS, pitch, type Melt } from "./plan.ts";
import { buildCrack, quakeAt, scatter, screamAt, train, type Pulse } from "./quake.ts";
import { curveOf, meltPulses, REAL, REWIND, SCREAMS, SINKING, strengthAt, type Scream } from "./screams.ts";
import { grain, growl, hit } from "./voices.ts";

const smooth = (amount: number): number => {
  const held = clamp(amount, 0, 1);
  return held * held * (3 - 2 * held);
};

const along = (length: number, value: (amount: number) => number): Float32Array =>
  Float32Array.from({ length }, (_, index) => value(index / length));

export const bigHit = (): Stereo => {
  const near = toStereo(hit());
  const ground = toStereo(lowpass(quakeAt(9.3), 420, 12));
  return normalize(layer({ audio: near }, { audio: fade(ground, 0, 0.3), gainDb: -13 }), 0);
};

const OCTAVES = [
  { times: 2, start: 0.28, level: 0.5, speed: 1.7 },
  { times: 4, start: 0.42, level: 0.45, speed: 2.8 },
  { times: 8, start: 0.6, level: 0.32, speed: 4.6 },
] as const;

export const renderScream = (scream: Scream, options: { falling?: boolean } = {}): Stereo => {
  const rate = curveOf(scream);
  const { length } = rate;
  const source = random(scream.tag);
  const toward = options.falling === true ? (amount: number): number => 1 - amount : (amount: number): number => amount;
  const level = Float32Array.from(rate, (hertz) => strengthAt(hertz) * 1.05);
  const base = train(rate, grain(), {
    speed: Float32Array.from(rate, (hertz) => 1 + 1.3 * smooth((hertz - 8) / 90)),
    periods: 2.3,
    longest: 0.3,
    alternate: 0.2,
    jitter: 0.02,
    level,
    random: source,
  });
  const layers = OCTAVES.filter(({ times }) => rate.reduce((high, value) => Math.max(high, value), 0) * times < 1400).map(
    ({ times, start, level: amount, speed }) =>
      train(
        rate.map((hertz) => hertz * times),
        grain(),
        {
          speed,
          periods: 1.8,
          longest: 0.08,
          level: along(length, (place) => amount * smooth((toward(place) - start) / 0.4)),
          voices: [
            { detuneCents: -8, pan: -0.8, phase: 0.2 },
            { detuneCents: 8, pan: 0.8, phase: 0.6 },
          ],
          random: source,
        },
      ),
  );
  const mixed = sum(base, ...layers);
  const push = along(length, (place) => 2 + 8 * smooth((toward(place) - 0.35) / 0.6));
  const driven = drive(mixed, { shape: "tanh", gainDb: push, trimDb: -1.5 });
  const ring = svf(driven, "band", along(length, (place) => 260 * 14 ** smooth((toward(place) - 0.3) / 0.7)), 1.6);
  const out = sum(scale(driven, 0.8), scale(ring, along(length, (place) => 1.1 * smooth((toward(place) - 0.3) / 0.6))));
  return fade(eq(out, [{ kind: "lowCut", hz: 32 }]), 0, 0.004);
};

const follower = (audio: Float32Array, reachSec: number): Float32Array => {
  const reach = seconds(reachSec);
  const out = new Float32Array(audio.length);
  let total = 0;
  for (let index = -reach; index < audio.length; index += 1) {
    total += (audio[index + reach] ?? 0) ** 2;
    total -= (audio[index - reach - 1] ?? 0) ** 2;
    if (index >= 0) out[index] = Math.sqrt(Math.max(0, total) / (reach * 2 + 1));
  }
  return out;
};

export const renderRecorded = (scream: Scream): Stereo => {
  const length = grid.sample(scream.to) - grid.sample(scream.from);
  const fromSec = Math.max(0, REAL.endSec - (length / SR) * REAL.speed);
  const opened = length - Math.round(((REAL.endSec - fromSec) / REAL.speed) * SR);
  const one = (file: "scream.wav" | "scream-rdn.wav"): Float32Array => {
    const raw = fade(highpass(screamAt(file, REAL.speed, fromSec, REAL.endSec), 55, 24), 0.6, 0);
    const loud = follower(raw, 0.35);
    const even = new Float32Array(length);
    for (let index = 0; index < length - opened; index += 1) even[index + opened] = (raw[index] ?? 0) / ((loud[index] ?? 1) + 1e-5) / 3;
    return even;
  };
  const near = one("scream.wav");
  const far = one("scream-rdn.wav");
  const wide = stereo(length);
  for (let index = 0; index < length; index += 1) {
    wide.left[index] = near[index]! + far[index]! * 0.6;
    wide.right[index] = far[index]! + near[index]! * 0.6;
  }
  const followTone = Float32Array.from(curveOf(scream), (hertz) => hertz * REAL.below);
  const tone = svf(svf(wide, "band", followTone, 1.4), "band", followTone, 1.1);
  const sung = drive(sum(scale(wide, 0.35), scale(tone, 1.3)), { shape: "tanh", gainDb: 10 });
  const edge = highpass(drive(tone, { shape: "fold", gainDb: 12 }), 700, 12);
  const mixed = sum(eq(sung, [{ kind: "lowShelf", hz: 400, db: -6 }]), scale(edge, along(length, (place) => 0.5 * smooth((place - 0.2) / 0.7))));
  return fade(scale(mixed, along(length, (place) => 0.07 + 0.93 * place ** 1.7)), 0.4, 0.004);
};

export const renderScreams = (): Stereo => {
  const out = stereo(grid.length);
  for (const scream of [...SCREAMS, REWIND]) {
    const made = renderScream(scream);
    if (scream.tag === "scream-5") mixInto(out, highpass(made, 130, 24), grid.sample(scream.from), { gain: 0.34 });
    else mixInto(out, made, grid.sample(scream.from), { gain: scream.tag === "scream-1" ? 0.82 : 0.9 });
  }
  for (const scream of SINKING) mixInto(out, renderScream(scream, { falling: true }), grid.sample(scream.from), { gain: 0.5 });
  return out;
};

const AFTER_BARS = 5;

const renderAftermath = (): Stereo => {
  const from = at(BAR.drop2a - 1);
  const length = grid.sample(from + at(AFTER_BARS)) - grid.sample(from);
  const until = REAL.endSec + (length / SR) * REAL.speed;
  const one = (file: "scream.wav" | "scream-rdn.wav", gainDb: number): Float32Array =>
    scale(highpass(screamAt(file, REAL.speed, REAL.endSec, until), 48, 24), db(gainDb));
  const near = one("scream.wav", 5);
  const far = one("scream-rdn.wav", 9);
  const wide = stereo(length);
  for (let index = 0; index < length; index += 1) {
    wide.left[index] = (near[index] ?? 0) + (far[index] ?? 0) * 0.35;
    wide.right[index] = (far[index] ?? 0) + (near[index] ?? 0) * 0.35;
  }
  const roar = drive(wide, { shape: "tanh", gainDb: 9 });
  const crackle = highpass(drive(wide, { shape: "fold", gainDb: 16 }), 900, 12);
  const mixed = sum(roar, scale(crackle, 0.3));
  const bars = (count: number, step = 0): number => grid.sec(at(count, step));
  const level = curve(
    [
      [0, 0.14],
      [bars(0, 15.9), 0.14],
      [bars(1), 1],
      [bars(1, 1.5), 1],
      [bars(1, 1.6), 0.16],
      [bars(1, 3.95), 0.16],
      [bars(1, 4), 0.6],
      [bars(2), 0.45],
      [bars(3), 0.25],
      [bars(AFTER_BARS), 0],
    ],
    length,
  );
  return fade(scale(mixed, level), 0.01, 0.2);
};

export const renderSeismogram = (): Stereo => {
  const out = stereo(grid.length);
  const scream = SCREAMS.find(({ tag }) => tag === "scream-5")!;
  mixInto(out, renderRecorded(scream), grid.sample(scream.from), { gain: 0.82 });
  mixInto(out, renderAftermath(), grid.sample(at(BAR.drop2a - 1)));
  return out;
};

export const recordEvents: Hit[] = [
  { step: at(BAR.build2), vel: 1, tag: "record-start" },
  { step: at(BAR.drop2a - 1), vel: 0.2, tag: "record-quiet" },
  { step: at(BAR.drop2a), vel: 1, tag: "record-explosion" },
];

const ringing = (length: number, strikes: readonly Pulse[], midi: number, fallSec: number): Stereo => {
  const force = new Float32Array(length);
  const hertz = pitch(midi);
  const fade0 = Math.exp(-1 / (fallSec * SR));
  const rise = 1 - Math.exp(-1 / (0.0022 * SR));
  const hits = strikes.map(({ sec, amp }) => ({ at: Math.max(0, Math.round(sec * SR)), amp }));
  let next = 0;
  let wanted = 0;
  let level = 0;
  for (let index = 0; index < length; index += 1) {
    while (next < hits.length && hits[next]!.at <= index) {
      wanted = Math.max(wanted, hits[next]!.amp);
      next += 1;
    }
    wanted *= fade0;
    level += (wanted - level) * rise;
    force[index] = level;
  }
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const turn = 2 * Math.PI * hertz * (index / SR);
    out[index] = force[index]! * (Math.sin(turn) + 0.42 * Math.sin(2 * turn) + 0.16 * Math.sin(3 * turn));
  }
  return toStereo(drive(out, { shape: "tanh", gainDb: 3 }));
};

const renderMelt = (melt: Melt): Stereo => {
  const start = grid.sec(melt.from);
  const length = grid.sample(melt.to) - grid.sample(melt.from) + seconds(0.3);
  const held = grid.sec(melt.hold);
  const asBass: Pulse[] = [];
  const asDrum: Pulse[] = [];
  meltPulses(melt).forEach(({ sec, rate }, index) => {
    const tone = smooth((rate - 13) / 26);
    const uneven = index % 2 === 0 ? 1 : 0.78;
    const place = sec - start;
    if (tone > 0) asBass.push({ sec: place, amp: uneven * tone, speed: 2.2, span: Math.min(0.06, 1.5 / rate) });
    if (tone < 1) asDrum.push({ sec: place, amp: (1 - tone) * 0.9 * uneven, speed: 1, span: Math.min(0.34, 1.8 / rate) });
  });
  const morph = curve([[0, 0.1], [held * 0.5, 1], [held, 0.75], [grid.sec(melt.to - melt.from), 0]], length);
  const voiced = growl(scatter(length, asBass, grain()), { from: "u", to: "a", morph }, 0.6);
  const struck = drive(highpass(scatter(length, asDrum, grain()), 150, 24), { shape: "tanh", gainDb: 4 });
  const tuned = fade(ringing(length, asDrum, melt.midi, 0.075), 0, 0.03);
  const whole = melt.to - melt.from > 8;
  return sum(scale(voiced, whole ? 0.62 : 0.85), scale(struck, whole ? 0.55 : 0.75), scale(tuned, 0.5));
};

export const renderMelts = (): Stereo => {
  const out = stereo(grid.length);
  for (const melt of MELTS) mixInto(out, renderMelt(melt), grid.sample(melt.from));
  return out;
};

const tunedHit = (midi: number): Stereo => {
  const length = seconds(0.42);
  const body = new Float32Array(length);
  let phase = 0;
  for (let index = 0; index < length; index += 1) {
    const sec = index / SR;
    phase += (pitch(midi + 12) * 2 ** ((9 * Math.exp(-sec / 0.011) + 0.6 * Math.exp(-sec / 0.07)) / 12)) / SR;
    const wave = Math.sin(2 * Math.PI * phase) + 0.3 * Math.sin(Math.PI * phase) + 0.18 * Math.sin(4 * Math.PI * phase);
    body[index] = wave * Math.min(1, sec / 0.0012) * Math.exp(-sec / 0.12);
  }
  const crack = toStereo(drive(buildCrack(), { shape: "tanh", gainDb: 9 }));
  const cave = fade(width(highpass(reverb(crack, { decaySec: 0.5, size: 0.6, preDelayMs: 3, dampHz: 9000, tailSec: 0.2 }), 300, 12), 1.3), 0, 0.12);
  const drum = layer(
    { audio: normalize(toStereo(body), 0), gainDb: -4 },
    { audio: normalize(crack, 0), gainDb: 0 },
    { audio: normalize(cave, 0), gainDb: -11 },
  );
  return normalize(clip(drive(normalize(drum, 0), { shape: "tanh", gainDb: 4 }), { ceilingDb: -2, softness: 0.3 }), 0);
};

export const renderLoosened = (events: readonly Hit[]): Stereo =>
  sum(
    ...LOOSENED.map(({ toBar, unit, midi }) =>
      strike(
        grid,
        events.filter(({ step }) => step < at(toBar) && step >= at(toBar) - 16 * unit - 0.01),
        tunedHit(midi),
        { velocityDb: 11, choke: true, maxSec: 0.4, fadeSec: 0.006 },
      ),
    ),
  );

export const renderRavel = (events: readonly Hit[]): Stereo =>
  strike(grid, events, drive(highpass(bigHit(), 70, 12), { shape: "tanh", gainDb: 4 }), { velocityDb: 20, choke: true, maxSec: 0.12, fadeSec: 0.006 });

export const renderKnock = (events: readonly Hit[]): Stereo => {
  const [knuckle] = knocks({ hz: 185, from: 0.86 });
  const seed = highpass(bigHit(), 90, 12);
  return strike(grid, events, normalize(layer({ audio: seed, gainDb: -4 }, { audio: normalize(knuckle!, 0), gainDb: -1 }), 0), { velocityDb: 12 });
};

const TOM_PITCH: Record<number, number> = { 0: -2, 3: -2, 6: -7, 9: -2, 12: -4, 14: -7 };

export const renderQuakes = (events: readonly Hit[]): Stereo => {
  const big = bigHit();
  const near = strike(grid, events.filter(({ tag }) => tag === "tom"), drive(big, { shape: "tanh", gainDb: 3 }), {
    pitch: ({ step }) => TOM_PITCH[Math.round(step) % 16] ?? 0,
    maxSec: 0.22,
    fadeSec: 0.06,
    velocityDb: 16,
  });
  return sum(near, strike(grid, events.filter(({ tag }) => tag !== "tom"), big, { velocityDb: 18 }));
};

export const renderLandings = (): Stereo => {
  const slow = toStereo(lowpass(quakeAt(6.2), 300, 12));
  const deep = drive(normalize(fade(slow, 0.001, 0.5), 0), { shape: "tanh", gainDb: 6 });
  const drum = pitched(bigHit(), -12);
  const cave = reverb(highpass(sum(deep, drum), 90, 12), { decaySec: 2.6, size: 1.6, dampHz: 3200, tailSec: 2.6 });
  return normalize(sum(layer({ audio: deep, gainDb: -2 }, { audio: drum, gainDb: -3 }), scale(width(cave, 1.3), db(-10))), 0);
};
