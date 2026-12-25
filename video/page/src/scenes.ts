import { posed, type Name } from "../../mv/stage/src/people.ts";
import { holdCup, nod, put, reach, read, strike, type Pose } from "../../mv/stage/src/pose.ts";
import type { Trace } from "../../mv/stage/src/trace.ts";
import { clamp, mix, smooth } from "../../mv/stage/src/track.ts";
import { lettering } from "../../trailer/src/marks.ts";
import { damped, dice } from "../../trailer/src/records.ts";
import { cues, expose, fall, played, PLAYS, stepped, type Choice, type Cue, type Desk, type Shot } from "../../trailer/src/rows.ts";
import type { Hit } from "../../trailer/src/score.ts";
import { SEAM } from "../../trailer/src/sheet.ts";
import type { Phrase, SongPath, Tune } from "./sheet.ts";

export type Frame = readonly [zoom: number, x: number, y: number];
export type Pair = { wide: Frame; tall: Frame; over?: true };
export type Act = { from: number; to: number; calm: number | ((sec: number) => number); above?: (sec: number) => number; whole?: true; frames?: Array<{ bar: number } & Pair>; play: (desk: Desk, phrase: Phrase) => Shot[]; struck?: (desk: Desk) => Shot[] };
export type Ground = { tune: Tune; path: SongPath; things: Trace };

type Dot = readonly [far: number, high: number, sec: number];

const KEPT = 14;
const EDGE = 40;

const placeOf = ({ path }: Ground, far: number, high: number) => {
  const line = Math.floor((far + SEAM / 2) / path.round);
  const x = far - line * path.round;
  return { x, y: path.base(far) + path.rise(path.sec(far)) + high, line, on: x > KEPT && x < path.wide - KEPT };
};

const scratch = (ground: Ground, dots: Dot[]) => {
  const { things } = ground;
  let last = -1;
  const add = (far: number, high: number, sec: number) => {
    const { x, y, line, on } = placeOf(ground, far, high);
    if (!on || (last >= 0 && line !== last)) things.lift();
    last = on ? line : -1;
    if (on) things.add(x, y, 0, sec);
  };
  dots.forEach(([far, high, sec], index) => {
    const before = dots[index - 1];
    if (!before) return add(far, high, sec);
    const count = Math.max(1, Math.ceil(Math.hypot(far - before[0], high - before[1]) / EDGE));
    for (let step = 1; step <= count; step++) add(mix(before[0], far, step / count), mix(before[1], high, step / count), mix(before[2], sec, step / count));
  });
  things.lift();
};

const hitsOf = ({ score, row }: Desk, part: string, tag?: string) => score.hits(row, [part], { from: row.drop - 0.02, to: row.end, ...(tag === undefined ? {} : { tag }) });
const cueOf = ({ sec }: Hit): Cue => ({ sec, strong: true });

const walked = (desk: Desk, name: Name, size = 1): Choice => (sec) => stepped(desk.moves, name, desk.path.far(sec), size);

export const strolling = (desk: Desk) => expose(desk, cues(desk, ["kick", "snare"]), walked(desk, "walker"));

const stepping = (desk: Desk, struck: Cue[], name: Name, size = 1) => expose(desk, struck, (sec, index) => ({ pose: posed(desk.moves, name, index * 0.5 + (sec - struck[index]!.sec) * 0.9) }), { size });

const chair = ({ things }: Ground, shots: Shot[]) => {
  for (const { trail, pose, x, y, size, strike } of shots) {
    if (trail) continue;
    const [hip, high] = read(pose, "Pelvis");
    const strokes = [
      [[hip + 0.24, high - 0.1], [hip - 0.2, high - 0.1], [hip - 0.27, high + 0.36]],
      [[hip - 0.2, high - 0.1], [hip - 0.23, 0]],
      [[hip + 0.2, high - 0.1], [hip + 0.22, 0]],
    ];
    for (const stroke of strokes) {
      for (const [dx, dy] of stroke) things.add(x + dx! * size, y + dy! * size, 0, strike);
      things.lift();
    }
  }
  return shots;
};

const PIPE = { half: 92, beak: 460, ring: 34, lip: 15, flare: 150, bell: 620, rim: 30, size: 0.5, slide: 16, swing: 150, settled: 0.9, after: 3 };

const piping = (ground: Ground) => {
  const { tune, path, things } = ground;
  const { score, row, bar, phrases, waits } = tune;
  const runs: Array<{ from: number; to: number }> = [];
  phrases.forEach(({ beat, from, to }, index) => {
    if (beat) return;
    if (index && !phrases[index - 1]!.beat) runs.at(-1)!.to = to;
    else runs.push({ from, to });
  });
  const pulses = score.hits(row, ["pulse"]).map(({ sec }) => sec);
  const [first, last] = [pulses[0]!, pulses.at(-1)!];
  const reed = score.hits(row, ["drone"])[0]!.sec;
  for (const run of runs) run.from += PIPE.settled;
  runs[0]!.from = reed;
  const mouth = (runs.at(-1)!.to = path.sec(path.far(last) + PIPE.bell));
  for (const run of runs) run.to = waits.find(([knock]) => knock > run.from && knock < run.to)?.[0] ?? run.to;
  const slide = PIPE.slide * bar;
  const turns = (sec: number) => {
    if (sec < first) return Math.max(0, sec - first + slide) ** 2 / (2 * slide * row.step);
    const late = clamp(sec - last + slide, 0, slide);
    return (slide / 2 + Math.min(sec, last - slide) - first + late - late ** 2 / (2 * slide)) / row.step;
  };
  const beating = (sec: number) => 0.06 + 0.4 * Math.abs(Math.cos(Math.PI * turns(sec)));
  const sway = (sec: number) => pulses.reduce((sum, one) => (sec > one && sec - one < 1.2 ? sum + PIPE.swing * damped(sec - one) : sum), tune.sway(sec));
  const half = (sec: number) => {
    const far = path.far(sec);
    const beak = clamp((far - path.far(reed)) / PIPE.beak);
    return PIPE.half * Math.sqrt(1 - (1 - beak) ** 2) + PIPE.flare * clamp((far - path.far(last)) / PIPE.bell) ** 2.4;
  };
  const ring = (sec: number) => {
    const [left, high, middle] = [path.far(sec), PIPE.half + PIPE.lip, sway(sec)];
    const at = (far: number, side: number): Dot => [far, middle + side * high, path.sec(far)];
    scratch(ground, [at(left, 1), at(left, -1), at(left + PIPE.ring, -1), at(left + PIPE.ring, 1), at(left, 1)]);
  };
  const drawn = new Set<number>();
  return {
    calm: (sec: number) => (sec < mouth ? beating(sec) : mix(0.46, 1, smooth(mouth, mouth + PIPE.after, sec))),
    above: (sec: number) => (runs.some(({ from, to }) => sec > from && sec < to) ? half(sec) : 0),
    play: (desk: Desk, phrase: Phrase) => {
      const run = runs.find(({ from, to }) => phrase.to > from + 0.01 && phrase.from < to - 0.01);
      if (!run) return [];
      const [from, to] = [Math.max(run.from, phrase.from), Math.min(run.to, phrase.to)];
      const count = Math.ceil((path.far(to) - path.far(from)) / 9);
      const wall = (side: number) => Array.from({ length: count + 1 }, (_, index): Dot => {
        const sec = mix(from, to, index / count);
        return [path.far(sec), sway(sec) + side * half(sec), sec];
      });
      for (const side of [1, -1]) scratch(ground, wall(side));
      const tenons = run === runs[0] ? [path.sec(path.far(reed) + PIPE.beak * 1.1), path.sec(path.far(reed) + PIPE.beak * 2.3)] : [run.from + 0.02];
      if (run !== runs.at(-1)) tenons.push(path.sec(path.far(run.to) - PIPE.ring - 6));
      for (const sec of tenons) {
        if (sec < from || sec >= to || drawn.has(sec)) continue;
        drawn.add(sec);
        ring(sec);
      }
      if (run === runs.at(-1) && to === run.to) {
        const [end, high, middle] = [path.far(to), half(to), sway(to)];
        scratch(ground, Array.from({ length: 33 }, (_, index): Dot => [end + PIPE.rim * Math.sin((index / 16) * Math.PI), middle + high * Math.cos((index / 16) * Math.PI), to + index * 0.006]));
      }
      for (const { sec, midi } of hitsOf(desk, "arp")) {
        if (sec < run.from || sec > run.to) continue;
        const [far, low, wide] = [path.far(sec) + 30, sway(sec) - half(sec), mix(30, 16, clamp((midi - 72) / 14))];
        scratch(ground, Array.from({ length: 13 }, (_, index): Dot => [far - wide * Math.cos((index / 12) * Math.PI), low - 5 - 17 * Math.sin((index / 12) * Math.PI) ** 0.6, sec + index * 0.004]));
      }
      things.lift();
      const sung = cues(desk, ["calls", "solo", "pads"], { gap: 0.3, strong: ["calls", "solo"] });
      const apart = (list: Cue[], { sec }: { sec: number }) => list.every((one) => Math.abs(one.sec - sec) > bar * 0.8);
      const stood = hitsOf(desk, "arp").reduce((list, hit) => (apart(list, hit) ? [...list, { sec: hit.sec, strong: false }] : list), sung);
      return stood.flatMap((cue) =>
        path.far(cue.sec) < path.far(run.from) + 200 || cue.sec > Math.min(run.to, last) ? [] : expose(desk, [cue], (sec) => {
          const pose = nod(strike(desk.moves, "bus", 0.5 + ((sec * 0.31) % 4)), 0.12);
          return { pose, lean: read(pose, "Pelvis")[0] };
        }, { size: PIPE.size, up: PIPE.half, bold: 3.4, thin: 1.8 }),
      );
    },
  };
};

const fusing = (desk: Desk) => {
  const hits = cues(desk, ["screams"], { gap: 1 / 34 });
  return hits.flatMap((cue, index) => {
    const apart = smooth(0.034, 0.17, (hits[index + 1]?.sec ?? desk.row.end) - cue.sec);
    return expose(desk, [cue], walked(desk, "walker"), { bold: mix(2, 4.9, apart), thin: mix(0.95, 2.35, apart), body: mix(0.3, 0.9, apart), shade: mix(0.72, 1, apart), subs: apart > 0.5 ? 2 : 0 });
  });
};

const RESTS: Array<[Name, number]> = [
  ["rester", 2],
  ["sitter", 2.2],
  ["drinker", 0.4],
  ["sleeper", 3.5],
  ["sleeper", 6],
  ["waker", 0.5],
];
const RESTING = 0.65;

const resting = (ground: Ground, first: number) => (desk: Desk, phrase: Phrase) => {
  const [name, start] = RESTS[Math.floor((phrase.bar - first) / 4) % RESTS.length]!;
  const shots = expose(desk, cues(desk, ["quakes", "sung"], { gap: 0.1, strong: ["quakes"] }), (sec) => played(desk.moves, name, start + (sec - phrase.from) * RESTING));
  return name === "sitter" ? chair(ground, shots) : shots;
};

const starlit = (desk: Desk) => {
  const flashes = hitsOf(desk, "light", "flash").map(cueOf);
  const pulses = cues(desk, ["heart", "bell"], { gap: 0.09, strong: ["bell"] }).filter(({ sec }) => flashes.every((flash) => Math.abs(flash.sec - sec) > 0.09));
  return [...expose(desk, pulses, walked(desk, "strider")), ...expose(desk, flashes, walked(desk, "strider"), { bold: 13, thin: 9.5, body: 1, subs: 1 })];
};

const COMING = [0.3, 0.9] as const;

const nearing = (from: number, to: number) => (desk: Desk) => {
  const { row, moves } = desk;
  const list = [...hitsOf(desk, "glass"), ...hitsOf(desk, "far", "kick"), ...hitsOf(desk, "far", "snare")].sort((a, b) => a.sec - b.sec);
  const kept = desk.struck ?? list.filter((hit, index) => !index || hit.sec - list[index - 1]!.sec > 0.09).map(cueOf);
  return kept.flatMap((cue) => {
    const near = clamp((cue.sec / (row.step * 16) - from) / (to - from));
    const size = mix(...COMING, near ** 1.3);
    return expose(desk, [cue], (sec) => played(moves, "sheltered", 0.6 + 4.6 * ((sec / (row.step * 64)) % 1)), { size, bold: mix(3.4, 4.9, near), thin: mix(1.7, 2.35, near) });
  });
};

const NINE = ["piano", "tuba", "bell", "pluck", "drum", "boom"];
const AWAY = { size: 0.42, up: 54, bold: 2.6, thin: 1.4, shade: 0.62, subs: 0 };

const sweeping = (desk: Desk) => (sec: number) => ({ pose: posed(desk.moves, "sweeper", (sec - desk.row.drop) / (desk.row.step * 12) + 0.1), prop: "broom" as const });

const nine = (desk: Desk) => [
  ...expose(desk, hitsOf(desk, "under").map(cueOf), sweeping(desk), AWAY),
  ...expose(desk, cues(desk, NINE, { strong: NINE }), sweeping(desk)),
];

const FEW = 0.4;
const CLEAR = 60;
const TALLY = { high: 268, long: 150, apart: 47, gap: 82, quick: 0.045, slow: 0.24 };

const counting = (ground: Ground) => (desk: Desk) => {
  const { tune, path } = ground;
  const every = hitsOf({ ...desk, row: { ...desk.row, drop: 0, end: Infinity } }, "tally");
  for (const { sec } of hitsOf(desk, "tally")) {
    const day = every.findIndex((one) => one.sec === sec);
    const wide = Math.floor(day / 5) * (TALLY.apart * 4 + TALLY.gap) + (day % 5) * TALLY.apart;
    const near = path.far(sec) + 70;
    const lap = Math.floor((near + SEAM / 2) / path.round) * path.round;
    const from = near < lap + CLEAR ? lap - SEAM - CLEAR - wide : Math.min(near, lap + path.wide - CLEAR - wide);
    for (let index = 0; index <= day; index++) {
      const { high, long, apart, gap, quick, slow } = TALLY;
      const [start, pace] = index < day ? [sec - (day - index) * quick, quick * 0.7] : [sec, slow];
      const group = from + Math.floor(index / 5) * (apart * 4 + gap);
      const at = group + (index % 5) * apart;
      const lean = 5 * Math.sin(index * 2.4 + day);
      scratch(ground, index % 5 < 4 ? [[at + lean, high + long, start], [at - 3, high + long * 0.4, start + pace * 0.6], [at - 6, high + lean, start + pace]] : [[group - 26, high + 14, start], [group + apart * 3.6, high + long - 8, start + pace]]);
    }
  }
  const sailed = desk.score.hits(desk.row, ["ship"])[0]?.sec ?? Infinity;
  const aboard = (sec: number) => sec > sailed - 0.05 && sec < sailed + 4 * tune.bar;
  return [
    ...hitsOf(desk, "under").flatMap((hit) => (aboard(hit.sec) ? expose(desk, [cueOf(hit)], walked(desk, "marcher", 0.62), { size: 0.62, bold: 3.4, thin: 1.7 }) : expose(desk, [cueOf(hit)], sweeping(desk), { ...AWAY, size: FEW, up: 0, shade: 0.8 }))),
    ...expose(desk, cues(desk, NINE, { strong: NINE }), sweeping(desk)),
  ];
};

const HUNG = { flip: -1, size: 0.92 };

const hanging = (desk: Desk, start: number, rate: number): Choice => (sec) => {
  const { pose, lean } = played(desk.moves, "caller", start + (sec - desk.row.drop) * rate);
  return { pose: fall(pose), lean: -lean };
};

const parting = (desk: Desk) => [
  ...expose(desk, hitsOf(desk, "primary").map(cueOf), hanging(desk, 2, 0.5), { ...HUNG, bold: 3.4, thin: 1.7 }),
  ...expose(desk, hitsOf(desk, "secondary").map(cueOf), hanging(desk, 4.6, 0.5), HUNG),
];

const arrived = (desk: Desk) => expose(desk, hitsOf(desk, "ping", "settle").map(cueOf), hanging(desk, 3, 0.4), { ...HUNG, bold: 1.9, thin: 1.15, shade: 0.72 });

const DOOR = { wide: 188, high: 374, open: 0.62, back: 0.2 };

const creaking = (ground: Ground) => (desk: Desk) => {
  const { path } = ground;
  for (const { sec } of hitsOf(desk, "door")) {
    const from = path.far(sec) - DOOR.wide - 30;
    const [wide, high] = [DOOR.wide, -DOOR.high];
    const leaf = wide * DOOR.open;
    scratch(ground, [[from, 0, sec], [from, high, sec + 0.05], [from + wide, high, sec + 0.09], [from + wide, 0, sec + 0.13]]);
    scratch(ground, [[from, 0, sec + 0.05], [from + leaf, wide * -DOOR.back, sec + 0.1], [from + leaf, high - wide * DOOR.back, sec + 0.16], [from, high, sec + 0.2]]);
    scratch(ground, [[from + leaf - 26, high * 0.5 - 22, sec + 0.2], [from + leaf - 26, high * 0.5 - 50, sec + 0.21]]);
  }
  return arrived(desk);
};

const CARD = { wide: 116, low: 74, tall: 96, tilt: 0.3, tab: 26, front: 58, lines: [0.84, 0.68, 0.52] };
const TABLE = -216;
const LABEL = 19;

type Leaf = { far: number; high: number; tilt: number; tab: boolean; sec: number };

const within = ({ far, high, tilt, tab }: Leaf, x: number, y: number) => {
  const [dx, dy] = [x - far, y];
  const [across, up] = [dx * Math.cos(tilt) + dy * Math.sin(tilt), dy * Math.cos(tilt) - dx * Math.sin(tilt)];
  const side = CARD.wide / 2;
  return Math.abs(across) < side && up > 0 && up < high + (tab && across > -side * 0.8 && across < -side * 0.1 ? CARD.tab : 0);
};

const filed = (ground: Ground, leaves: Leaf[], index: number) => {
  const leaf = leaves[index]!;
  const { far, high, tilt, tab, sec } = leaf;
  const front = leaves.slice(Math.max(0, index - 6), index).filter((one) => one.far > far - CARD.wide * 2);
  const side = CARD.wide / 2;
  const top: Array<[number, number]> = tab ? [[-side, high], [-side * 0.8, high], [-side * 0.74, high + CARD.tab], [-side * 0.16, high + CARD.tab], [-side * 0.1, high], [side, high]] : [[-side, high], [side, high]];
  const written = CARD.lines.map((share, line): Array<[number, number]> => Array.from({ length: 13 }, (_, step) => [mix(-side + 14, side * (line === 2 ? 0.3 : 0.72), step / 12), high * share + (step % 2 ? 3.4 : -3.4) * dice(index * 13 + line * 5 + step)]));
  let drawn = 0;
  for (const edge of [[[-side, 0], ...top, [side, 0]] as Array<[number, number]>, ...written]) {
    let run: Dot[] = [];
    const close = () => {
      if (run.length > 1) scratch(ground, run);
      run = [];
    };
    edge.slice(1).forEach(([x, y], at) => {
      const [px, py] = edge[at]!;
      const count = Math.ceil(Math.hypot(x - px, y - py) / 7);
      for (let step = at ? 1 : 0; step <= count; step++) {
        const [across, up] = [mix(px, x, step / count), mix(py, y, step / count)];
        const [ox, oy] = [across * Math.cos(tilt) - up * Math.sin(tilt), across * Math.sin(tilt) + up * Math.cos(tilt)];
        drawn += 7;
        if (oy < CARD.front || front.some((one) => within(one, far + ox, oy))) close();
        else run.push([far + ox, oy, sec + drawn * 0.00004]);
      }
    });
    close();
  }
};

const reading = (desk: Desk): Choice => (sec) => {
  const pose = posed(desk.moves, "sitter", 3.1 + ((sec / (desk.row.step * 16)) % 4) * 0.35, { head: 0.3 });
  const hip = read(pose, "Pelvis")[0];
  const high = -TABLE / 300 + 0.25;
  reach(pose, "RightArm", "RightForeArm", "RightHand", [hip + 0.37, high, read(pose, "RightArm")[2]], [-0.4, -1, 0]);
  const [x, y, z] = read(pose, "RightHand");
  put(pose, "RightHandIndex1End", [x + 0.1, y - 0.02, z]);
  return { pose, lean: hip };
};

const filing = (ground: Ground, core: number) => {
  const { tune, path } = ground;
  const { row, score, bar } = tune;
  const all = score.hits(row, ["card"], { from: tune.section("cards").from * bar - 0.02, to: tune.section("inner core").to * bar });
  const snares = score.hits(row, ["boxSnare"]).filter(({ vel }) => vel > 0.5);
  const leaves = all.map(({ sec, vel }, index): Leaf => ({ far: path.far(sec) + 6, high: CARD.low + CARD.tall * vel, tilt: CARD.tilt * (dice(index * 3 + 1) - 0.5), tab: snares.some((snare) => Math.abs(snare.sec - sec) < 0.012), sec }));
  const [first, last] = [all[0]!.sec, all.at(-1)!.sec];
  return (desk: Desk, phrase: Phrase) => {
    leaves.forEach((leaf, index) => {
      if (leaf.sec > phrase.from - 0.02 && leaf.sec < phrase.to - 0.02) filed(ground, leaves, index);
    });
    for (let at = phrase.bar; at < phrase.bar + phrase.bars; at++) {
      const [from, to] = [Math.max(first, at * bar), Math.min(last, (at + 1) * bar)];
      if (to - from < bar / 2) continue;
      scratch(ground, [[path.far(from) + 2, 0, from], [path.far(from) + 2, CARD.front, from + 0.02], [path.far(to), CARD.front, to]]);
      const middle = path.far(mix(from, to, 0.5));
      const spot = placeOf(ground, middle, 10);
      if (spot.on) lettering(ground.things, at < core ? "P" : "P′", spot.x - LABEL * 0.5, spot.y, LABEL, at, (u) => path.sec(middle) + u * 0.12);
    }
    if (phrase.bar < core) {
      const calls = hitsOf(desk, "ping", "settle");
      const kicks = hitsOf(desk, "boxKick").filter(({ sec }) => Math.abs(sec / bar - Math.round(sec / bar)) < 0.02 && calls.every((call) => Math.abs(call.sec - sec) > 0.2)).map(cueOf);
      return [...chair(ground, expose(desk, kicks, reading(desk), { up: TABLE, bold: 4.2, thin: 2.1 })), ...arrived(desk)];
    }
    return hitsOf(desk, "focus").flatMap((hit) => {
      const much = clamp((hit.vel - 0.5) / 0.46);
      return expose(desk, [cueOf(hit)], hanging(desk, 2 + (hit.midi % 5) * 0.9, 0.5), { ...HUNG, bold: mix(2.8, 5.4, much), thin: mix(1.4, 2.7, much) });
    });
  };
};

const filingFrames = [
  { bar: 120, wide: [1.56, 0.8, 0.61], tall: [1.1, 0.86, 0.46] },
  { bar: 124, wide: [0.86, 0.76, 0.44], tall: [0.66, 0.84, 0.44] },
  { bar: 128, wide: [2, 0.8, 0.46], tall: [1.5, 0.86, 0.46] },
  { bar: 132, wide: [1.15, 0.78, 0.58], tall: [0.86, 0.84, 0.46] },
  { bar: 136, wide: [1.08, 0.8, 0.7], tall: [0.9, 0.86, 0.6] },
  { bar: 140, wide: [0.72, 0.78, 0.6], tall: [0.62, 0.86, 0.56] },
] satisfies Array<{ bar: number } & Pair>;

const cupped = (pose: Pose, ripple: number): Pose => holdCup(pose, { ahead: 0.36, height: read(pose, "Spine1")[1] - 0.04, ripple });

const rattling = (ground: Ground) => (desk: Desk, phrase: Phrase) => {
  const list = cues(desk, ["teacups"], { strong: ["teacups"] });
  const hits = hitsOf(desk, "teacups");
  return chair(
    ground,
    expose(desk, list, (sec, index) => {
      const pose = posed(desk.moves, "sitter", 2.6 + ((sec - phrase.from) / (phrase.to - phrase.from)) * 2);
      return { pose: cupped(pose, (index % 2 ? -1 : 1) * 0.42 * (hits[index]?.vel ?? 0.6)), prop: "cup" as const, lean: read(pose, "Pelvis")[0] };
    }),
  );
};

const STOREY = 40;
const FLEEING = 0.4;
const LEAVERS: Name[] = ["stroller", "child", "elder", "commuter", "stooped", "strider"];

const fleeing = (desk: Desk) => (desk.struck ?? []).flatMap((cue, index) => expose(desk, [cue], walked(desk, LEAVERS[index % LEAVERS.length]!, 0.62), { size: 0.62 }));

const evacuating = (ground: Ground) => (desk: Desk) => {
  const { tune, path } = ground;
  const notes = hitsOf(desk, "floors").filter(({ long }) => long > tune.bar / 8);
  const chords = [...new Set(notes.map(({ sec }) => sec))];
  for (const sec of chords) {
    const from = path.far(sec) + 4;
    const asked = tune.said.find(({ words }) => words[0]![1] > sec && words[0]![1] < sec + tune.bar)?.words[0]![1] ?? Infinity;
    const storeys = notes.filter((note) => note.sec === sec).sort((a, b) => b.long - a.long);
    const ends = storeys.map(({ long }) => path.far(Math.min(sec + long, asked - 0.06)));
    scratch(ground, [[from, 0, sec], [from, STOREY * storeys.length, sec + 0.05]]);
    ends.forEach((end, index) => {
      const high = STOREY * (index + 1);
      scratch(ground, [[from, high, sec], [end, high, path.sec(end)], [end, high - STOREY, path.sec(end) + 0.03]]);
    });
  }
  const down = hitsOf(desk, "leaving").filter(({ tag }) => tag !== "loosen");
  return down.flatMap(({ sec, vel }, index) => {
    const under = notes.filter((note) => note.sec <= sec + 0.01 && note.sec + note.long > sec + 0.02).length;
    const name = LEAVERS[index % LEAVERS.length]!;
    return expose(desk, [{ sec, strong: vel > 0.6 }], walked(desk, name, FLEEING), { size: FLEEING, up: under * STOREY, ahead: 0.5 });
  });
};

const DANCED = 85;

const doubting = (desk: Desk) => {
  const { moves } = desk;
  return hitsOf(desk, "fax").flatMap((hit, index) =>
    expose(desk, [cueOf(hit)], hit.midi === DANCED ? (sec) => ({ pose: posed(moves, "dancer", index * 0.17 + (sec - hit.sec) * 0.5) }) : (sec) => played(moves, "sleeper", 1.35 + (index % 4) * 0.12 + sec - hit.sec)),
  );
};

const flatFrames = [
  { bar: 64, wide: [0.62, 0.78, 0.3], tall: [0.5, 0.86, 0.34] },
  { bar: 65, wide: [1.5, 0.78, 0.2], tall: [1.2, 0.86, 0.3] },
  { bar: 68, wide: [0.5, 0.76, 0.28], tall: [0.4, 0.84, 0.32] },
  { bar: 69, wide: [1.16, 0.78, 0.22], tall: [0.9, 0.86, 0.32] },
  { bar: 72, wide: [0.74, 0.84, 0.26], tall: [0.6, 0.9, 0.34] },
  { bar: 74, wide: [1.24, 0.82, 0.2], tall: [0.94, 0.88, 0.32] },
  { bar: 76, wide: [0.86, 0.8, 0.24], tall: [0.7, 0.88, 0.32] },
  { bar: 80, wide: [1.1, 0.78, 0.22], tall: [0.9, 0.86, 0.32] },
  { bar: 83, wide: [0.7, 0.78, 0.26], tall: [0.56, 0.86, 0.32] },
  { bar: 85, wide: [1.3, 0.8, 0.18], tall: [1.04, 0.88, 0.3] },
] satisfies Array<{ bar: number } & Pair>;

const lugging = (desk: Desk) => expose(desk, cues(desk, ["clank", "ice"], { strong: ["clank"] }), walked(desk, "porter"));

const TURNING = [4.6, 10.2] as const;

const dreaming = (from: number, to: number) => (desk: Desk) => {
  const stirred = hitsOf(desk, "stir").map(cueOf);
  if (!stirred.length) return PLAYS[3]!(desk);
  return expose(desk, stirred, (sec) => played(desk.moves, "sleeper", mix(...TURNING, clamp((sec / (desk.row.step * 16) - from) / (to - from)))));
};

const STREET: Array<[Name, number]> = [
  ["commuter", 1],
  ["child", 0.7],
  ["stroller", 0.97],
  ["walker", 1],
  ["elder", 0.94],
  ["porter", 1],
  ["strider", 0.98],
];
const NEARER = [0.5, 1] as const;
const KNOCKING = 0.15;

const passing = (desk: Desk) => {
  const first = Math.round(desk.row.drop / (desk.row.step * 16));
  return cues(desk, ["walkers", "march", "lead", "harmony"], { gap: 0.1, strong: ["walkers", "march"] }).flatMap((cue, index) => {
    const [name, size] = STREET[(first + index) % STREET.length]!;
    return expose(desk, [cue], walked(desk, name, size), { size });
  });
};

const coming = (desk: Desk, from: number, to: number) =>
  cues(desk, ["running"], { strong: ["running"] }).flatMap((cue) => {
    const size = mix(...NEARER, clamp((cue.sec - from) / (to - from)));
    return expose(desk, [cue], walked(desk, "runner", size), { size });
  });

const knocking = (desk: Desk, sec: number) => expose(desk, [{ sec, strong: true }], () => ({ pose: posed(desk.moves, "washer", KNOCKING) }), { bold: 6.6, thin: 3.4 });

export const homeOf = (tune: Tune) => ({ from: tune.section("pre1").from, to: tune.section("chorus3").from });

const sundayOf = (tune: Tune) => {
  const { row, bar, doors } = tune;
  const [home, steps, last] = [homeOf(tune), tune.section("steps"), tune.section("lastweek")];
  const arrival = row.parts["arrival"]?.[0]?.sec ?? Infinity;
  const struck = (desk: Desk) => (row.parts["children"]?.some((hit) => hit.sec === desk.struck?.[0]?.sec) ? stepping(desk, desk.struck ?? [], "child", 0.72) : stepping(desk, desk.struck ?? [], "stroller"));
  const play = (desk: Desk, phrase: Phrase): Shot[] => {
    if (phrase.bar >= last.from) return [...coming(desk, last.from * bar, arrival), ...doors.filter((sec) => sec >= phrase.from).flatMap((sec) => knocking(desk, sec))];
    if (phrase.bar >= steps.from && phrase.bar < steps.to) return expose(desk, cues(desk, ["march"], { strong: ["march"] }), walked(desk, "stroller"));
    if (phrase.bar >= home.from && phrase.bar < home.to) return PLAYS[10]!({ ...desk, more: ["chops"] }).filter((shot) => shot.strike !== desk.row.end);
    const door = doors.find((sec) => sec > phrase.from - 0.02 && sec < phrase.to);
    return door === undefined ? passing(desk) : [...passing(desk).filter((shot) => shot.strike < door - 0.02 || shot.strike > door + bar), ...knocking(desk, door)];
  };
  return { play, struck };
};

const LOW = 0.4;

const ACTS: Record<number, (ground: Ground) => Act[]> = {
  1: (ground) => {
    const { tune } = ground;
    const pause = tune.section("break");
    return [
      { ...tune.section("cold"), calm: LOW, play: fusing },
      { ...pause, calm: LOW, play: resting(ground, pause.from) },
      { ...tune.section("build2"), calm: LOW, play: fusing },
    ];
  },
  2: ({ tune }) => ["静かな星", "磁場のねじれ", "回復"].map((name) => ({ ...tune.section(name), calm: LOW, play: starlit })),
  0: (ground) => [{ from: 0, to: Infinity, ...piping(ground) }],
  3: ({ tune }) => [{ ...tune.section("tremor"), calm: LOW, play: PLAYS[3]! }, ...[tune.section("drop2"), tune.section("waking")].map((span) => ({ ...span, calm: LOW, play: dreaming(span.from, span.to) }))],
  4: ({ tune }) => {
    const [night, approach] = [tune.section("night"), tune.section("approach")];
    const play = nearing(night.from + 4, approach.to);
    return [{ from: night.from, to: approach.to, calm: LOW, play, struck: play }];
  },
  5: (ground) => {
    const { tune } = ground;
    return [
      { from: tune.section("fall").from, to: tune.section("gather").to, calm: LOW, play: nine },
      { ...tune.section("nine-days"), calm: LOW, play: counting(ground) },
    ];
  },
  6: (ground) => {
    const { tune } = ground;
    const [cards, core] = [tune.section("cards"), tune.section("inner core")];
    return [
      { ...tune.section("epicentre"), calm: 1, play: parting },
      { ...tune.section("shadow"), calm: 1, play: creaking(ground) },
      { from: cards.from, to: core.to, calm: 0.1, frames: filingFrames, play: filing(ground, core.from) },
    ];
  },
  7: (ground) => {
    const { tune } = ground;
    return [
      { ...tune.section("flat"), calm: 0.02, frames: flatFrames, play: rattling(ground) },
      { ...tune.section("towers"), calm: 0.02, frames: flatFrames, play: evacuating(ground), struck: fleeing },
      { ...tune.section("fax"), calm: 0.02, frames: flatFrames, play: doubting },
    ];
  },
  8: ({ tune }) => [{ ...tune.section("halving"), calm: 1, play: (desk) => PLAYS[8]!({ ...desk, struck: cues(desk, ["msindrio", "sticksWeave"], { gap: 0.33 }) }) }],
  9: ({ tune }) => ["intro", "break"].map((name) => ({ ...tune.section(name), calm: LOW, play: lugging })),
  10: ({ tune }) => [{ from: 0, to: Infinity, calm: 1, whole: true, ...sundayOf(tune) }],
};

export const actsOf = (ground: Ground) => ACTS[ground.tune.line]?.(ground) ?? [];

export const actOf = (acts: Act[], phrase: Phrase) => acts.find(({ from, to, whole }) => (whole || !phrase.beat) && phrase.bar >= from && phrase.bar < to);
