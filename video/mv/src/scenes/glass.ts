import type { Stage } from "../../stage/src/stage.ts";
import { Trace } from "../../stage/src/trace.ts";
import { mix } from "../../stage/src/track.ts";
import { drumView, gainOf, LAMP, type Layout } from "../frame.ts";
import type { Needle } from "../needle.ts";
import type { Hit, Song } from "../song.ts";

type Dot = [number, number];
type Spot = [number, number, number];
type Limb = { at: (u: number, s: number) => Dot; lines: number; edge?: number };
type Stroke = { points: Array<[number, number, number]>; order: number };

const CM = 3.3;
const GLASS = -5.6;
const NEAR = GLASS - 5.15;
const FLAT = 0.34;
const RIM = { x: 4.15, y: 10.4 };
const FOOT = { x: 3.15, y: 1.07 };
const LEVEL = 7.3;
const INNER = 3.6;
const RATE = 60;
const LASTS = 1.36;
const WAVE = 5.8;
const PACE = 8.2;
const SOURCE = 0.95;

const spline = (list: number[], u: number) => {
  const place = Math.max(0, Math.min(list.length - 1.0001, u * (list.length - 1)));
  const low = Math.floor(place);
  const f = place - low;
  const [a, b, c, d] = [-1, 0, 1, 2].map((shift) => list[Math.max(0, Math.min(list.length - 1, low + shift))]!) as [number, number, number, number];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
};
const along = (points: Dot[], u: number): Dot => [spline(points.map((point) => point[0]), u), spline(points.map((point) => point[1]), u)];
const shown = ([x, y, z]: Spot): Dot => [x, 0.94 * y - FLAT * z];

const tube = (spots: Spot[], radii: number[], lines: number, cap = 0.075): Limb => {
  const centre = spots.map(shown);
  return {
    lines,
    at: (u, s) => {
      const [x, y] = along(centre, u);
      const [ax, ay] = along(centre, Math.max(0, u - 0.01));
      const [bx, by] = along(centre, Math.min(1, u + 0.01));
      const long = Math.hypot(bx - ax, by - ay);
      const end = Math.max(0, (u - 1 + cap) / cap);
      const wide = s * spline(radii, u) * Math.sqrt(Math.max(0, 1 - end * end));
      return [x - ((by - ay) / long) * wide, y + ((bx - ax) / long) * wide];
    },
  };
};

const YAW = 0.31;
const AHEAD: Spot = [Math.cos(YAW), 0, Math.sin(YAW)];
const ASIDE: Spot = [Math.sin(YAW), 0, -Math.cos(YAW)];
const KNUCKLE: Spot = [-9.2, 3.62, -2.4];
const from = (ahead: number, aside: number, up: number): Spot => [
  KNUCKLE[0] + AHEAD[0] * ahead + ASIDE[0] * aside,
  KNUCKLE[1] + up,
  KNUCKLE[2] + AHEAD[2] * ahead + ASIDE[2] * aside,
];

const finger = (ahead: number, aside: number, up: number, bones: [number, number, number], pitch: [number, number, number], size: number, lines: number) => {
  const spots: Spot[] = [from(ahead, aside, up)];
  let far = ahead;
  let high = up;
  bones.forEach((bone, index) => {
    for (const half of [0.5, 1]) spots.push(from(far + Math.cos(pitch[index]!) * bone * half, aside, high - Math.sin(pitch[index]!) * bone * half));
    far += Math.cos(pitch[index]!) * bone;
    high -= Math.sin(pitch[index]!) * bone;
  });
  return tube(spots, [1.18, 0.96, 0.99, 0.84, 0.85, 0.74, 0.62].map((radius) => radius * size), lines);
};

const pinky = finger(-0.7, 5.8, -0.42, [3.5, 2, 1.9], [0.1, 0.62, 0.96], 0.84, 3);
const ring = finger(0.05, 4, 0.12, [4.4, 2.7, 2.1], [0.06, 0.6, 0.94], 0.95, 3);
const middle = finger(0.35, 2, 0.28, [4.8, 2.9, 2.2], [0.05, 0.58, 0.92], 1, 4);
const index = finger(0, 0, 0, [4.3, 2.5, 2.1], [0.07, 0.56, 0.86], 0.98, 6);
const thumb = tube([[-16.6, 2.9, 0.6], [-14.4, 2.75, 1.5], [-12.3, 2.5, 2.2], [-10.7, 2.15, 2.4], [-9.1, 1.75, 2.4], [-7.8, 1.4, 2.2], [-6.7, 1.15, 2]], [1.9, 1.55, 1.25, 1.02, 1.08, 0.96, 0.74], 6);
const back: Limb = {
  lines: 8,
  at: (u, s) => {
    const top = along([[-24, 7.7], [-20.5, 7], [-17.4, 6.95], [-14.4, 7.3], [-11.6, 7.5], [-9.3, 7.2], [-7.3, 6.62]], u);
    const bottom = along([[-24.5, 2.7], [-21, 1.6], [-18, 1.2], [-15, 1.4], [-12.4, 2.2], [-10, 3], [-8.7, 3.4]], u);
    return [mix(bottom[0], top[0], 0.5 + s * 0.5), mix(bottom[1], top[1], 0.5 + s * 0.5)];
  },
};

const outline = (limb: Limb): Dot[] => {
  const steps = Array.from({ length: 49 }, (_, step) => step / 48);
  return [...steps.map((u) => limb.at(u, 1)), ...steps.toReversed().map((u) => limb.at(u, -1))];
};

const within = ([x, y]: Dot, shape: Dot[]) => {
  let inside = false;
  for (let index = 0, before = shape.length - 1; index < shape.length; before = index++) {
    const [ax, ay] = shape[index]!;
    const [bx, by] = shape[before]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};

const shaded = (s: number) => mix(0.6, 1.2, Math.max(0, Math.min(1, 0.42 * s + 0.5 * Math.sqrt(Math.max(0, 1 - s * s)) + 0.12)));

const engrave = (limb: Limb, fronts: Limb[], close = 1, soft = 4.5): Stroke[] => {
  const shapes = fronts.map(outline);
  const strokes: Stroke[] = [];
  const run = (path: (v: number) => Dot, width: (v: number) => number, order: number) => {
    let points: Stroke["points"] = [];
    const end = () => {
      if (points.length > 2) strokes.push({ points, order });
      points = [];
    };
    for (let step = 0; step <= 72; step++) {
      const v = step / 72;
      const dot = path(v);
      if (shapes.some((shape) => within(dot, shape))) end();
      else points.push([...dot, width(v)]);
    }
    end();
  };
  for (const s of [1, -1]) run((v) => limb.at(v * close, s), (v) => 0.78 * shaded(s) * (0.86 + 0.14 * Math.sin(v * 13 + s)) * Math.min(1, 0.2 + v * soft), 0);
  for (let line = 1; line <= limb.lines; line++) {
    const s = Math.sin(((-1 + (2 * line) / (limb.lines + 1)) * Math.PI) / 2);
    const start = 0.03 + 0.05 * (1 + Math.sin(line * 5.1));
    const stop = 0.9 - 0.05 * (1 + Math.sin(line * 3.7));
    run(
      (v) => limb.at(mix(start, stop, v), s),
      (v) => 0.36 * shaded(s) * Math.min(1, 0.25 + v * 7) * Math.min(1, 0.2 + (1 - v) * 6),
      1 + ((line * 2) % 4),
    );
  }
  return strokes;
};

const drawn = (dots: Dot[], width: number, order: number, taper = 0.35): Stroke => ({
  points: Array.from({ length: 19 }, (_, step) => {
    const u = step / 18;
    return [...along(dots, u), width * (taper + (1 - taper) * Math.sin(Math.PI * u) ** 0.6)] as [number, number, number];
  }),
  order,
});

const nailed = (limb: Limb, side = 1): Stroke[] => [
  drawn([0.865, 0.9, 0.935, 0.97].map((u) => limb.at(u, side * 0.3)), 0.42, 0),
  drawn([0.3, 0.52, 0.74, 0.93].map((s) => limb.at(0.862 - 0.012 * Math.sin(s * 3), side * s)), 0.42, 0),
  drawn([0.28, 0.5, 0.75, 0.95].map((s) => limb.at(0.975, side * s)), 0.36, 0),
];

const creased = (limb: Limb, u: number, count: number): Stroke[] =>
  Array.from({ length: count }, (_, line) => {
    const shift = (line - (count - 1) / 2) * 0.022;
    return drawn([0.28, 0.5, 0.72, 0.92].map((s) => limb.at(u + shift * (0.6 + s * 0.5), s)), 0.34, 1);
  });

const hand = (): Stroke[] =>
  [
    ...engrave(pinky, [ring, middle, index]),
    ...engrave(ring, [middle, index]),
    ...engrave(middle, [index, thumb]),
    ...engrave(index, [thumb]),
    ...engrave(back, [pinky, ring, middle, index, thumb], 1, 99),
    ...engrave(thumb, [], 1, 99),
    ...[index, middle].flatMap((limb) => [...nailed(limb), ...creased(limb, 0.355, 3), ...creased(limb, 0.68, 2)]),
    ...nailed(thumb),
    ...creased(thumb, 0.66, 3),
  ].map(({ points, order }) => ({ order, points: points.map(([x, y, width]) => [x + NEAR, y, width]) }));

const oval = (rx: number, y: number, start: number, stop: number, width: number, order: number): Stroke => ({
  points: Array.from({ length: 73 }, (_, step) => {
    const angle = mix(start, stop, step / 72);
    return [GLASS + Math.cos(angle) * rx, y + Math.sin(angle) * rx * FLAT, width * (0.8 - 0.3 * Math.sin(angle))] as [number, number, number];
  }),
  order,
});

const vessel = (): Stroke[] => {
  const turn = Math.PI * 2;
  const wall = (side: number, inset: number, low: number, high: number, width: number, order: number) =>
    drawn(
      [0, 0.33, 0.66, 1].map((u) => {
        const v = mix(low, high, u);
        return [GLASS + side * (mix(FOOT.x, RIM.x, v) - inset), mix(FOOT.y, RIM.y, v)] as Dot;
      }),
      width,
      order,
      0.7,
    );
  return [
    oval(RIM.x, RIM.y, 0, turn, 0.92, 0),
    oval(RIM.x - 0.2, RIM.y - 0.03, 0, turn, 0.4, 0),
    oval(FOOT.x, FOOT.y, Math.PI, turn, 1.05, 0),
    oval(FOOT.x - 0.28, FOOT.y + 0.72, 0, turn, 0.42, 0),
    oval(FOOT.x - 0.5, FOOT.y + 0.4, Math.PI * 1.08, Math.PI * 1.92, 0.34, 1),
    wall(-1, 0, 0, 1, 0.98, 0),
    wall(1, 0, 0, 1, 0.9, 0),
    wall(-1, 0.24, 0.1, 0.985, 0.36, 0),
    wall(1, 0.24, 0.1, 0.985, 0.36, 0),
    wall(-1, 0.8, 0.14, 0.58, 0.56, 1),
    wall(-1, 1.12, 0.17, 0.5, 0.4, 2),
    wall(-1, 1.4, 0.2, 0.4, 0.3, 3),
    wall(1, 0.7, 0.2, 0.58, 0.4, 2),
    wall(1, 0.95, 0.25, 0.47, 0.3, 3),
  ];
};

export const glass = ({ song, stage, beats, keys, from }: { song: Song; stage: Stage; beats: Hit[]; keys: Hit[]; from: number }) => {
  const { gl } = stage;
  const still = new Trace();
  const strokes = [...hand(), ...vessel()].sort((a, b) => a.order - b.order);
  const late = strokes.filter((stroke) => stroke.order > 2);
  strokes.forEach((stroke) => {
    const turn = late.indexOf(stroke);
    const born = turn < 0 ? -1e6 : (keys[1 + Math.floor((turn / late.length) * (keys.length - 1))]?.sec ?? from);
    stroke.points.forEach(([x, y, width], index) => still.add(x * CM, y * CM, width, born + index * 0.0012));
    still.lift();
  });

  const floor = new Trace();
  const lay = (left: number, right: number) => {
    for (let x = left; x <= right; x += 0.5) floor.add(x * CM, 0.12 * Math.sin(x * 0.9) + 0.07 * Math.sin(x * 2.3 + 1), 0, -1e6);
    floor.lift();
  };
  lay(NEAR - 3.2, GLASS - FOOT.x * 0.98);
  lay(GLASS + FOOT.x * 0.98, 0);
  const laid = floor.count;
  for (let index = 0; index < LASTS * beats.length * 960; index++) {
    const beat = Math.floor(index / (LASTS * 960));
    const sec = beats[beat]!.sec - 0.004 + (index % (LASTS * 960)) / 960;
    if (index % (LASTS * 960) === 0) floor.lift();
    floor.add(0.5 * Math.sin(beat * 2.4), 0, song.wave(sec), sec);
  }

  const waves = new Trace();
  const spans: Array<[number, number]> = [];
  const height = (radius: number) => 0.55 + 0.85 * Math.exp(-radius / 0.9);
  const shaken = (since: number) => (since < 0 ? 0 : Math.cos(since * Math.PI * 2 * WAVE) * 0.5 ** (since * WAVE));
  const surface = (radius: number, since: number) => height(radius) * (shaken(since - Math.max(0, radius - SOURCE) / PACE) + 0.5 * shaken(since - (INNER * 2 - radius - SOURCE) / PACE));
  const ringed = (radius: number, lift: number, width: number) => {
    for (let step = 0; step <= 52; step++) {
      const angle = (step / 52) * Math.PI * 2;
      waves.add((GLASS + Math.cos(angle) * radius) * CM, (LEVEL + Math.sin(angle) * radius * FLAT + lift * 0.62) * CM, width * (0.8 - 0.3 * Math.sin(angle)), -1e6);
    }
    waves.lift();
  };
  const RINGS = 9;
  for (let frame = 0; frame <= LASTS * RATE; frame++) {
    const start = waves.count;
    const since = frame / RATE;
    for (let ring = 1; ring <= RINGS; ring++) {
      const radius = (INNER * ring) / RINGS;
      const lift = surface(radius, since);
      ringed(radius, lift, ring === RINGS ? 0.72 + 0.5 * Math.max(0, lift) : (ring % 2 ? 0.1 : 0.05) + 0.22 * Math.max(0, lift));
    }
    for (let crest = 0; crest < 5; crest++) {
      const age = since - crest / WAVE;
      const path = SOURCE + PACE * age;
      const radius = path < INNER ? path : INNER * 2 - path;
      if (age < 0 || radius < 0.2) continue;
      const force = height(radius) * 0.5 ** crest * (path < INNER ? 1 : 0.5);
      ringed(radius, force, 1.15 * force ** 0.8);
    }
    spans.push([start, waves.count]);
  }

  const drawing = still.table(gl);
  const line = floor.table(gl);
  const water = waves.table(gl);

  return (now: number, layout: Layout, needle: (now: number, layout: Layout, zoom: number) => Needle) => {
    const zoom = layout.tall ? 11.4 : 14.5;
    const view = drumView(layout, [0, 0], { zoom, radius: 1300, turn: 0.14, lean: 0.02 });
    const shared = { view, size: stage.size, now, grain: stage.grain.texture };
    stage.begin();
    stage.trace.draw({ ...shared, points: line, first: 0, last: laid, line: { width: 0.72, press: 0.3, shade: 1 } });
    stage.trace.draw({ ...shared, points: line, first: laid, last: floor.upTo(now), line: { width: 0.9, swing: 11, press: 0.3, shade: 1, fade: 0.9, thin: 0.55 }, soft: 0.3, liveSince: now - 0.02 });
    stage.trace.draw({ ...shared, points: drawing, first: 0, last: still.count, line: { width: 1, press: 0.3, shade: 1 }, tapered: true, seed: 3.7 });
    const beat = beats.findLast((hit) => hit.sec <= now + 2e-3);
    const frame = beat ? Math.round((now - beat.sec) * RATE) : spans.length - 1;
    for (const [back, width] of [[4, 0.3], [2, 0.45], [0, 1]] as const) {
      const span = spans[Math.max(0, Math.min(spans.length - 1, frame - back))]!;
      if (back && frame - back < 0) continue;
      stage.trace.draw({ ...shared, points: water, first: span[0], last: span[1], line: { width, press: 0.26, shade: back ? 0.75 : 1 }, tapered: true, seed: 5.1 });
    }
    stage.finish(view, { bottom: -1e5, top: 1e5, soft: 34, ash: 0, gain: gainOf(zoom), needle: needle(now, layout, zoom), lamp: LAMP });
  };
};
