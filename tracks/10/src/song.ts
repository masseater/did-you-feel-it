import {
  at,
  automate,
  byTime,
  clip,
  compress,
  curve,
  db,
  defineSong,
  drive,
  duck,
  echo,
  eq,
  fade,
  highpass,
  layer,
  mixInto,
  normalize,
  pan,
  playAsk,
  produce,
  reverb,
  scale,
  seated,
  seconds,
  slice,
  stereo,
  strike,
  strokes,
  sum,
  vault,
  voiceLine,
  width,
  type Hit,
  type Note,
  type Stereo,
} from "../../../common/src/index.ts";
import { raw } from "./assets.ts";
import { groan, strain, stuck, sub } from "./bass.ts";
import { slices } from "./breaks.ts";
import { bowed, pressed, shelfKnock, straight, written } from "./hand.ts";
import { chirp, iceberg, steady, throughLake } from "./ice.ts";
import * as kit from "./kit.ts";
import { BPM, FIRST_SLIP, FIRST_STOP, grid, plan, SECOND_SLIP, SECOND_STOP, TAIL_SEC } from "./plan.ts";
import * as score from "./score.ts";
import { choir, creak, halt, impact, recording, reese, SLIP_SPEED, undertow } from "./slide.ts";
import { slipAt, SLIPS } from "./slip.ts";
import { cut, lifted, narrowed, staged, thinned, yielding } from "./stage.ts";

const slipping = (step: number): number =>
  step >= FIRST_SLIP && step < FIRST_SLIP + FIRST_STOP
    ? slipAt(SLIPS.first, step)
    : step >= SECOND_SLIP && step < SECOND_SLIP + SECOND_STOP
      ? slipAt(SLIPS.second, step)
      : 0;
const dragged = (share: number) => (hit: { step: number }): number => slipping(hit.step) * share;

const cached = <Key, Value>(make: (key: Key) => Value): ((key: Key) => Value) => {
  const known = new Map<string, Value>();
  return (key) => {
    const name = JSON.stringify(key);
    if (!known.has(name)) known.set(name, make(key));
    return known.get(name)!;
  };
};

const lay = (events: ReadonlyArray<{ step: number; vel: number }>, voice: (event: never, index: number) => Stereo): Stereo => {
  const out = stereo(grid.length);
  events.forEach((event, index) => mixInto(out, voice(event as never, index), grid.sample(event.step), { gain: event.vel }));
  return out;
};

const between = (value: number, from: number, to: number): number => Math.max(0, Math.min(1, (value - from) / (to - from)));

const heard = (note: Note): { open: number; close: number; teethDb: number; iron: number } => {
  const bar = note.step / 16;
  const second = bar >= 124;
  const progress = second ? 0.6 + 0.4 * between(Math.floor(bar / 8) * 8, 120, 176) : between(Math.floor(bar / 8) * 8, 44, 84);
  const accent = note.vel > 0.9 ? 1 : 0.86;
  return {
    open: Math.round((3000 + 5000 * progress) * accent),
    close: Math.round(900 + 1700 * progress),
    teethDb: Math.round((-13 + 8 * progress) * 10) / 10,
    iron: second ? 0.42 : 0.28,
  };
};

const TOPS: Record<string, number> = { D2: 38, "D#2": 39, E2: 40, "F#2": 42, "G#2": 44, A2: 45 };
const WOBBLE = 2.4;
const wobbleOf = (note: Note): number => (note.tag === "settle" ? WOBBLE : 0);

const strikes = byTime(score.kick, score.snare);

export default defineSong({
  track: 10,
  title: "Two Slips a Day",
  bpm: BPM,
  sections: plan,
  tailSec: TAIL_SEC,
  parts: {
    kick: { stem: "drums", kind: "drum", events: score.kick, render: ({ grid }) => strike(grid, score.kick, kit.kick(), { pitch: dragged(0.2) }) },
    snare: { stem: "drums", kind: "drum", events: score.snare, render: ({ grid }) => strike(grid, score.snare, kit.snare(), { pitch: dragged(0.22) }) },
    ghost: { stem: "drums", kind: "drum", events: score.ghost, render: ({ grid }) => strike(grid, score.ghost, kit.ghost(), { pan: 0.12, pitch: dragged(0.22) }) },
    hat: {
      stem: "tops",
      kind: "drum",
      events: score.hat,
      render: ({ grid }) => strike(grid, score.hat, kit.hat(), { choke: true, pan: 0.18, pitch: dragged(0.28), velocityDb: 20 }),
    },
    open: { stem: "tops", kind: "drum", events: score.open, render: ({ grid }) => strike(grid, score.open, kit.openHat(), { pan: -0.22 }) },
    ride: { stem: "tops", kind: "drum", events: score.ride, render: ({ grid }) => strike(grid, score.ride, kit.ride(), { pan: 0.3 }) },
    crash: { stem: "tops", kind: "drum", events: score.crash, render: ({ grid }) => strike(grid, score.crash, kit.crash()) },
    breaks: {
      stem: "breaks",
      kind: "drum",
      events: score.breaks,
      render: ({ grid }) => slices(grid, score.breaks, (step) => slipping(step) * 0.25),
    },
    fill: { stem: "drums", kind: "drum", events: score.fill, render: ({ grid }) => strike(grid, score.fill, kit.machineSnare(), { velocityDb: 20 }) },
    clank: { stem: "metal", kind: "drum", events: score.clank, render: ({ grid }) => strike(grid, score.clank, kit.clank()) },
    iron: {
      stem: "metal",
      kind: "drum",
      events: score.iron,
      render: ({ grid }) => {
        const pool = kit.irons();
        const places = { low: -0.25, mid: 0.35, high: 0.55, pipe: -0.6 } as const;
        const names = ["low", "mid", "high", "pipe"] as const;
        return sum(
          ...names.map((name) =>
            strike(grid, score.iron.filter((hit) => hit.tag === name), pool[name], { pan: places[name], velocityDb: 20 }),
          ),
        );
      },
    },
    stabs: {
      stem: "bass",
      kind: "note",
      events: score.stabs,
      render: ({ grid }) => {
        const voice = cached(stuck);
        return lay(score.stabs, (note: Note) => voice({ midi: note.midi, heldSec: grid.sec(note.len) * 0.94, wobble: wobbleOf(note), ...heard(note) }));
      },
    },
    strains: {
      stem: "bass",
      kind: "note",
      events: score.strains,
      render: ({ grid }) => {
        const voice = cached(strain);
        return lay(score.strains, (note: Note) => {
          const { open, teethDb } = heard(note);
          return voice({ fromMidi: note.midi, toMidi: TOPS[note.tag!]!, heldSec: grid.sec(note.len), drift: 14, open: open + 800, teethDb: teethDb + 1 });
        });
      },
    },
    groan: {
      stem: "groan",
      kind: "note",
      events: score.groans,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        score.groans.forEach((note, index) => {
          const heldSec = grid.sec(note.len);
          const place = (step: number): number => 380 * 2 ** (2.4 * between(step, at(161), at(184)));
          mixInto(out, groan({ midi: note.midi, heldSec, from: place(note.step), to: place(note.step + note.len), turn: index * 0.19 }), grid.sample(note.step), {
            gain: db(-6 + 6 * between(note.step, at(161), at(173))),
          });
        });
        return out;
      },
    },
    shadow: {
      stem: "bass",
      kind: "note",
      events: score.shadow,
      render: ({ grid }) => {
        const voice = cached(stuck);
        return lay(score.shadow, (note: Note) => {
          const progress = note.step < at(40) ? between(Math.floor(note.step / 64) * 64, at(16), at(36)) : 1 - between(note.step, at(184), at(192));
          return scale(
            voice({ midi: note.midi, heldSec: grid.sec(note.len) * 0.94, open: Math.round(420 + 1100 * progress), close: 260, teethDb: -30, iron: 0.35, resonance: 0.5 }),
            0.7,
          );
        });
      },
    },
    riser: {
      stem: "bass",
      kind: "fx",
      events: score.risers.map((riser): Hit => ({ step: at(riser.bar), vel: 1 })),
      render: ({ grid }) => {
        const out = stereo(grid.length);
        for (const riser of score.risers) {
          const heldSec = grid.sec(riser.steps);
          const tone = strain({ fromMidi: riser.fromMidi, toMidi: riser.toMidi, heldSec, drift: 10, open: 5200, from: 260, teethDb: -10 });
          const swell = curve([[0, 0.05], [heldSec * 0.6, 0.35], [heldSec, 1, -1.5]], tone.left.length);
          mixInto(out, scale(tone, swell), grid.sample(at(riser.bar)));
        }
        return out;
      },
    },
    sub: {
      stem: "sub",
      kind: "note",
      events: score.subs,
      render: ({ grid }) => {
        const voice = cached(([midi, heldSec, wobble]: readonly [number, number, number]) => sub(midi, heldSec, wobble));
        return lay(score.subs, (note: Note) => voice([note.midi, Math.round(grid.sec(note.len) * 0.94 * 1e4) / 1e4, wobbleOf(note)]));
      },
    },
    slip: {
      stem: "slip",
      kind: "fx",
      events: [FIRST_SLIP, SECOND_SLIP].map((step): Hit => ({ step, vel: 1 })),
      render: ({ grid }) => {
        const out = stereo(grid.length);
        (["first", "second"] as const).forEach((which, index) => {
          const start = grid.sample([FIRST_SLIP, SECOND_SLIP][index]!);
          mixInto(out, reese(which), start, { gain: 0.9 });
          mixInto(out, creak(which), start, { gain: db(-5) });
          mixInto(out, choir(which), start, { gain: db(-15) });
          mixInto(out, recording(which, SLIP_SPEED(which), SLIPS[which].stop * grid.stepSec - 0.004, [900, 14000]), start, { gain: db(-11) });
        });
        return out;
      },
    },
    undertow: {
      stem: "sub",
      kind: "fx",
      render: ({ grid }) => {
        const out = stereo(grid.length);
        mixInto(out, undertow("first"), grid.sample(FIRST_SLIP), { gain: 0.62 });
        mixInto(out, undertow("second"), grid.sample(SECOND_SLIP), { gain: 0.62 });
        return out;
      },
    },
    impact: {
      stem: "impact",
      kind: "drum",
      events: score.impacts,
      render: () => {
        const sizes = [0.55, 0.45];
        return lay(score.impacts, (hit: Hit, index) => impact(slipping(hit.step), sizes[index % 2]!));
      },
    },
    halt: { stem: "impact", kind: "drum", events: score.halts, render: ({ grid }) => strike(grid, score.halts, halt()) },
    ice: {
      stem: "ice",
      kind: "note",
      events: score.ice,
      render: () => {
        const voice = cached(([midi, depth]: readonly [number, number]) => chirp(steady(midi, 1.15, depth), 1.05));
        return lay(score.ice, (note: Note) => pan(voice([note.midi, note.tag === "settle" ? 0.7 : 0]), note.tag === "settle" ? 0.3 : -0.3));
      },
    },
    question: {
      stem: "ice",
      kind: "note",
      events: score.question,
      render: ({ grid }) => playAsk(grid, score.question, 0.7, ({ frequency }) => scale(chirp(frequency, 1.5, 0.028), 0.9), { depth: 0.6 }),
    },
    cracks: {
      stem: "atmos",
      kind: "fx",
      events: score.cracks,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const places = [-0.7, 0.55, -0.35, 0.75];
        score.cracks.forEach((hit, index) => {
          const ping = normalize(highpass(raw(hit.tag!), 210, 24));
          mixInto(out, fade(ping, 0.001, 0.35), grid.sample(hit.step), { gain: 0.8 * hit.vel, pan: hit.tag === "pingSwarm" ? 0 : places[index % places.length]! });
        });
        return out;
      },
    },
    third: {
      stem: "atmos",
      kind: "note",
      events: score.third,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        for (const note of score.third) mixInto(out, bowed(note.midi, grid.sec(note.len) + 0.5, note.tag === "settle" ? 0.9 : 0), grid.sample(note.step), { gain: note.vel });
        return out;
      },
    },
    knock: {
      stem: "hand",
      kind: "drum",
      events: score.knock,
      render: ({ grid }) => strike(grid, score.knock.map((hit) => ({ ...hit, vel: 1 })), shelfKnock()),
    },
    needle: {
      stem: "hand",
      kind: "fx",
      events: score.needle,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        score.writings.forEach((writing, index) => {
          const sec = grid.sec(writing.steps);
          const audio = writing.step === at(160) ? straight(sec) : written(writing.which, writing.minute, writing.minutes, sec, "needle/" + index);
          mixInto(out, pressed(audio, writing.levelDb), grid.sample(writing.step));
        });
        const lines = strokes({ from: 0.45, to: 0.7 });
        score.strokes.forEach((hit, index) => mixInto(out, seated(lines[(index * 7) % lines.length]!), grid.sample(hit.step), { gain: 0.6 * hit.vel }));
        return out;
      },
    },
    record: {
      stem: "atmos",
      kind: "fx",
      events: [{ step: at(88), vel: 1 }],
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const sec = grid.sec(at(16));
        const whistle = eq(recording("first", 62, sec, [240, 5600]), [{ kind: "highShelf", hz: 3400, db: -9 }]);
        mixInto(out, fade(whistle, 0.8, 2), grid.sample(at(88)));
        return out;
      },
    },
    drone: {
      stem: "atmos",
      kind: "note",
      events: score.drone,
      render: ({ grid }) => {
        const out = stereo(grid.length);
        score.drone.forEach((note, index) => {
          const heldSec = grid.sec(note.len);
          mixInto(out, fade(iceberg(note.midi, heldSec), 1.2, 0.01), grid.sample(note.step), { gain: note.vel * (note.midi > 44 ? 0.5 : 0.8), pan: index % 2 === 0 ? -0.15 : 0.2 });
        });
        return out;
      },
    },
    air: {
      stem: "atmos",
      kind: "fx",
      render: ({ grid }) => {
        const out = stereo(grid.length);
        const train = normalize(raw("train"));
        const wind = eq(train, [{ kind: "lowCut", hz: 240, slope: 24 }]);
        for (const bar of [2, 90, 106, 186]) mixInto(out, fade(slice(wind, 0, seconds(bar === 186 ? 15 : 19)), 3, 4), grid.sample(at(bar)), { gain: db(-10), pan: bar % 4 === 2 ? 0.4 : -0.4 });
        return out;
      },
    },
    dishes: {
      stem: "metal",
      kind: "fx",
      events: [{ step: at(156), vel: 1 }],
      render: ({ grid }) => {
        const length = seconds(grid.sec(at(4)));
        const rattle = highpass(slice(raw("dishes"), seconds(2), seconds(2) + length), 500, 12);
        const out = stereo(grid.length);
        const swell = curve([[0, 0], [grid.sec(at(3)), 0.6, -1], [grid.sec(at(4)) - 0.003, 1], [grid.sec(at(4)), 0]], length);
        mixInto(out, scale(normalize(rattle), swell), grid.sample(at(156)), { gain: 0.7 });
        return out;
      },
    },
    voice: {
      stem: "voice",
      kind: "voice",
      events: score.voices,
      render: ({ grid }) => {
        const name = "did-objects-rattle-topple-over-or-fall-off-shelves";
        const question = layer({ audio: voiceLine(name), gainDb: -1 }, { audio: highpass(voiceLine("dry/" + name), 2200, 24), gainDb: -4 });
        const out = stereo(grid.length);
        for (const hit of score.voices) mixInto(out, fade(slice(question, 0, seconds(hit.tag === "fall" ? 2.56 : 9)), 0.002, 0.008), grid.sample(hit.step));
        return out;
      },
    },
    answer: {
      stem: "answer",
      kind: "voice",
      events: score.answers,
      render: ({ grid }) => {
        const spoken = highpass(slice(voiceLine("dry/no"), seconds(0.15), seconds(0.96)), 95, 24);
        const close = compress(normalize(spoken), { thresholdDb: -20, ratio: 3, attackMs: 3, releaseMs: 80, makeupDb: 5 });
        const said = normalize(fade(eq(close, [{ kind: "bell", hz: 2600, db: 3, q: 0.8 }]), 0.002, 0.02), -1);
        return strike(grid, score.answers, said);
      },
    },
  },
  stems: {
    drums: {
      gain: 0,
      insert: (audio) => staged(clip(compress(thinned(audio), { thresholdDb: -10, ratio: 2, attackMs: 12, releaseMs: 80, mix: 0.5 }), { ceilingDb: -3, softness: 0.25 })),
      sends: { room: -16 },
    },
    tops: {
      gain: -1.5,
      insert: (audio) => lifted(staged(eq(audio, [{ kind: "highShelf", hz: 8000, db: -2 }]))),
      sends: { room: -19 },
    },
    breaks: {
      gain: -6,
      insert: (audio) => {
        const opened = highpass(audio, automate(grid, [[0, 1500], [at(112), 1500], [at(118), 260, 2], [grid.bars * 16, 260]]), 24);
        const pressed = compress(normalize(opened), { thresholdDb: -20, ratio: 4, attackMs: 6, releaseMs: 70, makeupDb: 6, mix: 0.6 });
        const rough = eq(drive(pressed, { shape: "tanh", gainDb: 4 }), [{ kind: "highShelf", hz: 4800, db: -6 }]);
        return staged(clip(rough, { ceilingDb: -2, softness: 0.3 }));
      },
      sends: { room: -18 },
    },
    metal: { gain: -5, insert: (audio) => lifted(staged(audio)), sends: { cave: -14, room: -15 } },
    bass: {
      gain: -3,
      insert: (audio) => staged(scale(width(audio, 0.75), duck(grid, strikes, { depthDb: 5, releaseMs: 90 }))),
      sends: { room: -23 },
    },
    groan: { gain: -8, insert: (audio) => yielding(cut(scale(audio, duck(grid, byTime(strikes, score.stabs), { depthDb: 9, releaseMs: 130 })))), sends: { room: -22 } },
    sub: { gain: -6, insert: (audio) => staged(scale(audio, duck(grid, score.kick, { depthDb: 8, releaseMs: 100 }))) },
    slip: { gain: -5.5, insert: (audio) => cut(scale(audio, duck(grid, strikes, { depthDb: 4, releaseMs: 70 }))), sends: { cave: -14 } },
    impact: { gain: -4, insert: cut, sends: { cave: -10 } },
    ice: { gain: -7.5, insert: staged, sends: { lake: -5, cave: -14, bounce: -12 } },
    atmos: { gain: -14, insert: (audio) => staged(scale(audio, duck(grid, strikes, { depthDb: 5, releaseMs: 160 }))), sends: { cave: -8 } },
    voice: { gain: -2.5, sends: { lake: -14, bounce: -16 } },
    answer: { gain: -2, sends: { lake: -30 } },
    hand: { gain: -6 },
  },
  returns: {
    room: { process: (audio) => cut(narrowed(vault(audio))) },
    cave: { process: (audio) => cut(narrowed(reverb(audio, { decaySec: 4.2, size: 1.7, preDelayMs: 24, dampHz: 5200, lowCutHz: 240 }))) },
    lake: { process: (audio) => cut(narrowed(throughLake(audio))) },
    bounce: { process: (audio) => cut(narrowed(echo(audio, { sec: grid.sec(3), feedback: 0.42, pingPong: true, lowHz: 500, highHz: 4200 }))) },
  },
  master: { lufs: -8 },
});

if (import.meta.main) void produce(import.meta.filename);
