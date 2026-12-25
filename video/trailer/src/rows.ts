import type { Prop } from "../../mv/stage/src/figure.ts";
import { PEOPLE, posed, type Name, type Person } from "../../mv/stage/src/people.ts";
import { clipOf, nod, read, strike, type Moves, type Pose } from "../../mv/stage/src/pose.ts";
import { clamp, mix, smooth } from "../../mv/stage/src/track.ts";
import type { Row, Score } from "./score.ts";
import { PITCH, SIZE, type Path } from "./sheet.ts";

export type Cue = { sec: number; strong: boolean };
export type Shot = { sec: number; strike: number; line: number; pose: Pose; prop?: Prop; x: number; y: number; flip: number; size: number; bold: number; thin: number; body: number; shade: number; trail: boolean };
export type Desk = { score: Score; row: Row; line: number; path: Path; moves: Moves };

type Look = { bold?: number; thin?: number; body?: number; shade?: number; size?: number; flip?: number; subs?: number; ahead?: number; up?: number };
type Pick = (sec: number, index: number) => { pose: Pose; prop?: Prop; lean?: number };

const CARRIED = -0.42;
const SHUTTER = 0.0165;
const BEAT = new Set(["kick", "snare", "claps", "halt", "impact"]);

export const beatOf = (row: Row, sec: number) => (sec - row.drop) / (row.step * 4);
export const through = (row: Row, sec: number) => clamp((sec - row.drop) / (row.end - row.drop));

export const cues = ({ score, row }: Desk, parts: string[], options: { from?: number; to?: number; gap?: number; strong?: string[] } = {}): Cue[] => {
  const { from = row.drop - 0.02, to = row.end + 0.02, gap = 0.03 } = options;
  const strong = options.strong ? new Set(options.strong) : BEAT;
  const all = parts.flatMap((part) => score.hits(row, [part], { from, to }).map((hit) => ({ sec: hit.sec, strong: strong.has(part) }))).sort((a, b) => a.sec - b.sec);
  const kept: Cue[] = [];
  for (const cue of all) {
    const last = kept.at(-1);
    if (last && cue.sec - last.sec < gap) last.strong ||= cue.strong;
    else kept.push({ ...cue });
  }
  return kept;
};

const expose = ({ row, line, path }: Desk, list: Cue[], pick: Pick, look: Look = {}): Shot[] =>
  list.flatMap(({ sec, strong }, index) => {
    const landing = Math.abs(sec - row.drop) < 0.02;
    const { bold = landing ? 6.6 : strong ? 4.9 : 3, thin = landing ? 3.4 : strong ? 2.35 : 1.5, body = 0.9, shade = 1, size = 1, flip = 1, subs = 2, ahead = 0, up = 0 } = look;
    return Array.from({ length: subs + 1 }, (_, count): Shot => {
      const sub = subs - count;
      const at = sec + sub * SHUTTER;
      const { pose, prop, lean = 0 } = pick(at, index);
      const { x, y } = path.spot(at);
      const weight = 0.7 ** sub;
      return {
        sec: at,
        strike: sec,
        line,
        pose,
        ...(prop ? { prop } : {}),
        x: x + (CARRIED + ahead - lean) * SIZE * size,
        y: y + up,
        flip,
        size: SIZE * size,
        bold: sub ? bold * 0.42 * weight : bold,
        thin: sub ? thin * 0.5 * weight + 0.2 : thin,
        body: sub ? 0 : body,
        shade: sub ? shade * (0.4 + 0.5 * weight) : shade,
        trail: sub > 0,
      };
    });
  });

const propOf = (name: Name) => (PEOPLE[name] as Person).prop;

const looped = (moves: Moves, name: Name, turn: number) => {
  const prop = propOf(name);
  return { pose: posed(moves, name, turn), ...(prop ? { prop } : {}) };
};

const played = (moves: Moves, name: Name, sec: number) => {
  const clip = clipOf(moves, PEOPLE[name].clip);
  const pose = posed(moves, name, clamp(sec, 0.05, clip.count / clip.rate - 0.1));
  const prop = propOf(name);
  return { pose, ...(prop ? { prop } : {}), lean: read(pose, "Pelvis")[0] };
};

const stepped = (moves: Moves, name: Name, far: number, size = 1) => looped(moves, name, far / (clipOf(moves, PEOPLE[name].clip).stride * SIZE * size));

const fall = (pose: Pose): Pose => {
  for (let at = 0; at < pose.length; at += 3) {
    pose[at] = -pose[at]!;
    pose[at + 1] = -pose[at + 1]!;
  }
  return pose;
};

const film = ({ row }: Desk, rate: number, from: number, strong: Cue[]): Cue[] => {
  const count = Math.floor((row.end - from) * rate + 1e-6);
  const frames = Array.from({ length: count + 1 }, (_, index): Cue => ({ sec: from + index / rate, strong: false }));
  for (const cue of strong) {
    const near = frames.reduce((best, frame) => (Math.abs(frame.sec - cue.sec) < Math.abs(best.sec - cue.sec) ? frame : best), frames[0]!);
    if (Math.abs(near.sec - cue.sec) > 0.6 / rate) continue;
    near.sec = cue.sec;
    near.strong = true;
  }
  return frames;
};

const waiting = (desk: Desk) => {
  const { moves, row } = desk;
  return expose(desk, cues(desk, ["kick", "snare"]), (sec) => {
    const pose = nod(strike(moves, "bus", mix(0.5, 4.7, through(row, sec))), 0.12);
    return { pose, lean: read(pose, "Pelvis")[0] };
  });
};

const walking = (desk: Desk) => {
  const { moves, path, row } = desk;
  const beats = cues(desk, ["kick", "snare"]);
  const pick: Pick = (sec) => stepped(moves, "walker", path.far(sec));
  const frames = film(desk, 30, row.drop + row.step * 4, beats);
  return [
    ...expose(desk, beats.slice(0, 1), pick),
    ...frames.flatMap((cue) => expose(desk, [cue], pick, cue.strong ? { bold: 4, thin: 2.1, body: 0.9, subs: 0 } : { bold: 2, thin: 0.95, body: 0.3, shade: 0.72, subs: 0 })),
  ];
};

const saturated = (desk: Desk) => {
  const { moves, path } = desk;
  return expose(desk, cues(desk, ["kick", "snare", "gun"], { gap: 0.09 }), (sec) => stepped(moves, "strider", path.far(sec)), { bold: 13, thin: 9.5, body: 1, subs: 1 });
};

const waking = (desk: Desk) => {
  const { moves, path, row } = desk;
  const clock = (sec: number) => mix(0.4, 6.95, through(row, sec));
  let last = -Infinity;
  const kept = cues(desk, ["box", "snare", "kick"], { gap: 0.05 }).filter(({ sec }) => {
    const far = path.far(sec);
    if (far - last < (clock(sec) < 3 ? 400 : 190) && sec < row.end - 0.05) return false;
    last = far;
    return true;
  });
  return expose(desk, kept, (sec) => played(moves, "waker", clock(sec)), { subs: 1 });
};

const sheltering = (desk: Desk) => {
  const { moves, row } = desk;
  return expose(desk, cues(desk, ["lead", "horn"], { strong: ["kick", "snare", "lead"] }), (sec) => played(moves, "sheltered", mix(0.6, 5.3, through(row, sec))), { size: 0.93 });
};

const sweeping = (desk: Desk) => {
  const { moves, row } = desk;
  return expose(desk, cues(desk, ["sub", "snare"], { strong: ["sub"] }), (sec) => looped(moves, "sweeper", beatOf(row, sec) / 3 + 0.1));
};

const calling = (desk: Desk) => {
  const { moves, row } = desk;
  return expose(
    desk,
    cues(desk, ["riff3", "riff1"], { strong: ["riff3", "riff1"] }),
    (sec) => {
      const { pose, lean } = played(moves, "caller", mix(1.6, 7, through(row, sec)));
      return { pose: fall(pose), lean: -lean };
    },
    { flip: -1, size: 0.92 },
  );
};

const dancing = (desk: Desk) => {
  const { moves, row } = desk;
  const hits = cues(desk, ["trumpet", "growl", "claps", "clap"], { strong: ["trumpet", "growl"] });
  const pick = (name: Name, phase: number): Pick => (sec) => looped(moves, name, beatOf(row, sec) / 3 + phase);
  const pair = (index: number): [Name, Name] => (index % 2 ? ["partner", "dancer"] : ["dancer", "partner"]);
  return [
    ...hits.flatMap((cue, index) => expose(desk, [cue], pick(pair(index)[1], index * 0.37), { size: 0.7, ahead: -0.5, up: 34, bold: 1.9, thin: 1.1, shade: 0.5, subs: 0 })),
    ...hits.flatMap((cue, index) => expose(desk, [cue], pick(pair(index)[0], index * 0.61 + 0.2), { size: 0.8, ahead: 0.44, up: 20, bold: 2.2, thin: 1.25, shade: 0.62, subs: 0 })),
    ...hits.flatMap((cue, index) => expose(desk, [cue], pick(pair(index)[0], 0))),
  ];
};

const rocking = (desk: Desk) => {
  const { moves, row } = desk;
  return expose(desk, cues(desk, ["bass", "choir"], { strong: ["bass"] }), (sec) => looped(moves, "parent", beatOf(row, sec) / 4 + 0.1));
};

const carrying = (desk: Desk) => {
  const { moves, path } = desk;
  return expose(desk, cues(desk, ["kick", "snare", "impact", "halt"]), (sec) => stepped(moves, "porter", path.far(sec)));
};

const WEEK: Array<[Name, number]> = [
  ["washer", 0.15],
  ["chopper", 0.3],
  ["cleaner", 0.1],
  ["painter", 0.6],
  ["drinker", 2.1],
  ["sitter", 4.4],
  ["sleeper", 8],
  ["washer", 0.6],
];

const homely = (desk: Desk) => {
  const { moves, row } = desk;
  const days = cues(desk, ["lead", "harmony"], { gap: 0.1, strong: ["lead"] });
  if (!days.some((cue) => Math.abs(cue.sec - row.end) < 0.05)) days.push({ sec: row.end, strong: true });
  return days.flatMap((cue, index) => {
    const [name, start] = WEEK[index % WEEK.length]!;
    const loop = clipOf(moves, PEOPLE[name].clip).loop;
    return expose(desk, [cue], (sec) => (loop ? looped(moves, name, start + (sec - cue.sec) * 0.8) : played(moves, name, start + (sec - cue.sec))));
  });
};

export const CAST: Array<{ name: Name; turn: number; fallen?: true; bare?: true }> = [
  { name: "waiter", turn: 3.1, bare: true },
  { name: "walker", turn: 0.42 },
  { name: "strider", turn: 0.4 },
  { name: "waker", turn: 3.2 },
  { name: "sheltered", turn: 3.4 },
  { name: "sweeper", turn: 0.2 },
  { name: "caller", turn: 4 },
  { name: "dancer", turn: 0.35 },
  { name: "parent", turn: 0.2 },
  { name: "porter", turn: 0.3 },
  { name: "washer", turn: 0.15 },
  { name: "listener", turn: 1.2 },
];

const sheared = (pose: Pose, lean: number): Pose => {
  for (let at = 0; at < pose.length; at += 3) pose[at] = pose[at]! + pose[at + 1]! * lean;
  return pose;
};

const standing = (moves: Moves, who: (typeof CAST)[number], since: number) => {
  const loop = clipOf(moves, PEOPLE[who.name].clip).loop;
  const at = who.turn + since * (loop ? 0.8 : 1);
  if (who.bare) {
    const pose = nod(strike(moves, "bus", at), 0.12);
    return { pose, lean: read(pose, "Pelvis")[0] };
  }
  return loop ? looped(moves, who.name, at) : played(moves, who.name, at);
};

const RING = 5.8;
const FAN = 13;

const listening = (desk: Desk) => {
  const { moves, path, row, score } = desk;
  const piled = score.hits(row, ["pile"], { from: row.from - 0.02, to: row.drop }).filter((hit, _, all) => all.filter((other) => Math.abs(other.sec - hit.sec) < 0.02).length === 1);
  const still = (hit: { sec: number }, who: (typeof CAST)[number], sec: number, strike: number, lean: number, thin: number, shade: number): Shot => {
    const { pose, prop, lean: away = 0 } = { lean: 0, prop: undefined, ...standing(moves, who, 0) };
    const { x, y } = path.spot(hit.sec);
    return { sec, strike, line: desk.line, pose: sheared(pose, lean), ...(prop ? { prop } : {}), x: x + (CARRIED - away) * SIZE, y, flip: 1, size: SIZE, bold: thin * 1.3, thin, body: 0, shade, trail: false };
  };
  const arriving = piled.flatMap((hit, index) => {
    const who = CAST[CAST.length - piled.length + index];
    if (!who) return [];
    const own = [0.31, 0.77, 0.12, 0.58, 0.9, 0.44, 0.05, 0.66, 0.25, 0.83, 0.5, 0.17][index % 12]!;
    const pace = 0.21 + own * 0.34;
    const alone = piled.slice(index + 1).map((other) => still(hit, who, other.sec, hit.sec, 0.075 * Math.sin((own + (other.sec - hit.sec) * pace) * Math.PI * 2), 0.9, 0.42));
    const together = Array.from({ length: FAN }, (_, step) => {
      const since = (step / (FAN - 1)) * 0.52;
      return still(hit, who, row.drop + since, row.drop + since, 0.19 * Math.sin(since * Math.PI * 2 * RING) * 0.5 ** (since * RING), step ? 1.5 : 2.2, step ? 0.8 : 1);
    });
    return [...expose(desk, [{ sec: hit.sec, strong: true }], (sec) => standing(moves, who, sec - hit.sec), { bold: 5, thin: 2.6 }), ...alone, ...together];
  });
  return [...arriving, ...expose(desk, cues(desk, ["kick", "snare", "lead"], { gap: 0.08 }), (sec) => played(moves, "listener", mix(0.3, 6.2, through(row, sec))))];
};

export const PLAYS = [waiting, walking, saturated, waking, sheltering, sweeping, calling, dancing, rocking, carrying, homely, listening];

const SLIP = 104;
const SWELL = 84;
export const HANG = PITCH - 226;

const slips = new WeakMap<Row, number[]>();

export const riseOf = (score: Score) => (line: number, sec: number) => {
  const row = score.rows[line]!;
  if (line === 5) return sec < row.drop ? 0 : SWELL * Math.sin((beatOf(row, sec) / 6) * Math.PI * 2) * smooth(0, 1.5, beatOf(row, sec)) * smooth(row.end + 0.4, row.end, sec);
  if (line === 6) return HANG;
  if (line === 9) {
    if (sec < row.knock || sec > row.end + 0.03) return 0;
    if (!slips.has(row)) slips.set(row, [...score.hits(row, ["kick", "halt"], { from: row.drop - 0.01, to: row.end + 0.01 }).map((hit) => hit.sec), row.end + 1]);
    const times = slips.get(row)!;
    if (sec < row.drop) return SLIP * ((sec - row.knock) / (row.drop - row.knock)) ** 1.3;
    const index = times.findLastIndex((time) => time <= sec);
    if (index < 0 || index >= times.length - 2) return 0;
    const [a, b] = [times[index]!, times[index + 1]!];
    return SLIP * (Math.max(0, 1 - (sec - a) / 0.024) + smooth(0.024, 0.06, sec - a) * ((sec - a) / (b - a)) ** 1.5);
  }
  return 0;
};
