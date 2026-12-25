import type { Prop } from "../../mv/stage/src/figure.ts";
import { PEOPLE, posed, type Name, type Person } from "../../mv/stage/src/people.ts";
import { clipOf, nod, read, strike, type Moves, type Pose } from "../../mv/stage/src/pose.ts";
import { clamp, mix, smooth } from "../../mv/stage/src/track.ts";
import { tonics, type Row, type Score } from "./score.ts";
import { baseOf, DROP, SIZE, type Path } from "./sheet.ts";

export type Cue = { sec: number; strong: boolean };
export type Shot = { sec: number; strike: number; line: number; pose: Pose; prop?: Prop; x: number; y: number; flip: number; size: number; bold: number; thin: number; body: number; shade: number; trail: boolean };
export type Desk = { score: Score; row: Row; line: number; path: Pick<Path, "far" | "spot">; moves: Moves; more?: string[]; flowing?: boolean; struck?: Cue[] };

type Look = { bold?: number; thin?: number; body?: number; shade?: number; size?: number; flip?: number; subs?: number; ahead?: number; up?: number; still?: { x: number; y: number } };
export type Choice = (sec: number, index: number) => { pose: Pose; prop?: Prop; lean?: number };

const CARRIED = -0.42;
const SHUTTER = 0.0165;
const BEAT = new Set(["kick", "snare", "claps", "halt", "impact"]);

export const beatOf = (row: Row, sec: number) => (sec - row.drop) / (row.step * 4);
export const through = (row: Row, sec: number) => clamp((sec - row.drop) / (row.end - row.drop));

export const cues = ({ score, row, more = [], struck }: Desk, parts: string[], options: { from?: number; to?: number; gap?: number; strong?: string[] } = {}): Cue[] => {
  if (struck) return struck;
  const { from = row.drop - 0.02, to = row.end + 0.02, gap = 0.03 } = options;
  const strong = options.strong ? new Set(options.strong) : BEAT;
  const all = [...new Set([...parts, ...more])].flatMap((part) => score.hits(row, [part], { from, to }).map((hit) => ({ sec: hit.sec, strong: strong.has(part) }))).sort((a, b) => a.sec - b.sec);
  const kept: Cue[] = [];
  for (const cue of all) {
    const last = kept.at(-1);
    if (last && cue.sec - last.sec < gap) last.strong ||= cue.strong;
    else kept.push({ ...cue });
  }
  return kept;
};

export const expose = ({ row, line, path, flowing }: Desk, list: Cue[], pick: Choice, look: Look = {}): Shot[] =>
  list.flatMap(({ sec, strong }, index) => {
    const landing = !flowing && Math.abs(sec - row.drop) < 0.02;
    const { bold = landing ? 6.6 : strong ? 4.9 : 3, thin = landing ? 3.4 : strong ? 2.35 : 1.5, body = 0.9, shade = 1, size = 1, flip = 1, subs = 2, ahead = 0, up = 0, still } = look;
    return Array.from({ length: subs + 1 }, (_, count): Shot => {
      const sub = subs - count;
      const at = sec + sub * SHUTTER;
      const { pose, prop, lean = 0 } = pick(at, index);
      const { x, y } = still ?? path.spot(at);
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

export const played = (moves: Moves, name: Name, sec: number) => {
  const clip = clipOf(moves, PEOPLE[name].clip);
  const pose = posed(moves, name, clamp(sec, 0.05, clip.count / clip.rate - 0.1));
  const prop = propOf(name);
  return { pose, ...(prop ? { prop } : {}), lean: read(pose, "Pelvis")[0] };
};

export const stepped = (moves: Moves, name: Name, far: number, size = 1) => looped(moves, name, far / (clipOf(moves, PEOPLE[name].clip).stride * SIZE * size));

export const fall = (pose: Pose): Pose => {
  for (let at = 0; at < pose.length; at += 3) {
    pose[at] = -pose[at]!;
    pose[at + 1] = -pose[at + 1]!;
  }
  return pose;
};

export const film = ({ row }: Desk, rate: number, from: number, strong: Cue[]): Cue[] => {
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
  const pick: Choice = (sec) => stepped(moves, "walker", path.far(sec));
  if (desk.struck) return expose(desk, beats, pick);
  const frames = film(desk, 30, row.drop + (desk.flowing ? 0 : row.step * 4), beats);
  return [
    ...(desk.flowing ? [] : expose(desk, beats.slice(0, 1), pick)),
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
    if (!desk.struck && far - last < (clock(sec) < 3 ? 400 : 190) && sec < row.end - 0.05) return false;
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

type Stand = { name: Name; at: number; up: number; size: number; own: number };
const AUDIENCE: Stand[] = [
  { name: "partner", at: -214, up: 58, size: 0.66, own: 0.03 },
  { name: "dancer", at: -72, up: 62, size: 0.64, own: -0.02 },
  { name: "partner", at: 74, up: 54, size: 0.67, own: 0 },
  { name: "dancer", at: -278, up: 22, size: 0.82, own: 0.02 },
  { name: "partner", at: 4, up: 16, size: 0.84, own: -0.03 },
  { name: "dancer", at: -142, up: 0, size: 1, own: 0 },
];
const LANDED = { dancer: 0.66, partner: 0.4 } as Record<Name, number>;
const LEAPT = { dancer: 0.2, partner: 0.2 } as Record<Name, number>;
const LEAP = 46;

export const singing = (desk: Desk, until: number): Shot[] => {
  const { score, row, moves } = desk;
  const stomps = score.hits(row, ["feet"], { from: row.drop - 0.02, to: until - 0.01 }).map((hit) => hit.sec);
  const all = (sec: number, pick: (name: Name) => number, look: (size: number) => Look) =>
    AUDIENCE.flatMap(({ name, at, up, size, own }) => {
      const { up: high = 0, ...rest } = look(size);
      const still = { x: DROP, y: baseOf(desk.line) };
      return expose(desk, [{ sec, strong: true }], (now) => looped(moves, name, pick(name) + own + (now - sec) * 0.6), { subs: 0, ...rest, still, size, up: up + high, ahead: at / (SIZE * size) - CARRIED });
    });
  return [...stomps, until].flatMap((sec, index) => {
    const next = stomps[index + 1] ?? until;
    const kept = index === stomps.length;
    const landed = all(sec, (name) => LANDED[name], (size) => ({ bold: (index ? 5 : 6.6) * size, thin: (kept ? 2.3 : 1) * size, body: kept ? 1 : 0.9, subs: 1 }));
    if (kept) return landed;
    return [...landed, ...all((sec + next) / 2, (name) => LEAPT[name], (size) => ({ up: LEAP * size * (next === until ? 1.6 : 1), bold: 3.2 * size, thin: 0.8 * size, shade: 0.7 }))];
  });
};

export const dancing = (desk: Desk) => {
  const { moves, row } = desk;
  const hits = cues(desk, ["trumpet", "growl", "claps", "clap"], { strong: ["trumpet", "growl"] });
  const pick = (name: Name, phase: number): Choice => (sec) => looped(moves, name, beatOf(row, sec) / 3 + phase);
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
  if (!desk.struck && !days.some((cue) => Math.abs(cue.sec - row.end) < 0.05)) days.push({ sec: row.end, strong: true });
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

export const sheared = (pose: Pose, lean: number): Pose => {
  for (let at = 0; at < pose.length; at += 3) pose[at] = pose[at]! + pose[at + 1]! * lean;
  return pose;
};

export const standing = (moves: Moves, who: (typeof CAST)[number], since: number) => {
  const loop = clipOf(moves, PEOPLE[who.name].clip).loop;
  const at = who.turn + since * (loop ? 0.8 : 1);
  if (who.bare) {
    const pose = nod(strike(moves, "bus", at), 0.12);
    return { pose, lean: read(pose, "Pelvis")[0] };
  }
  return loop ? looped(moves, who.name, at) : played(moves, who.name, at);
};

export const ANSWERS = [4, 6, 10, 12];
const LATER = 0.55;

export const pileOf = (score: Score) => {
  const row = score.rows.at(-1)!;
  return tonics(score).filter((sec) => sec < row.drop - 1);
};

export const arriving = (desk: Desk) => {
  const { moves, path, row, score } = desk;
  const piled = pileOf(score);
  const each = CAST.length / ANSWERS.length;
  return piled.flatMap((sec, index) => {
    const who = CAST[index]!;
    const still = path.spot(sec);
    const own = [0.31, 0.77, 0.12, 0.58, 0.9, 0.44, 0.05, 0.66, 0.25, 0.83, 0.5, 0.17][index % 12]!;
    const pace = 0.21 + own * 0.34;
    const waiting = piled.slice(index + 1).flatMap((other) =>
      expose(desk, [{ sec: other, strong: false }], () => {
        const { pose, ...rest } = standing(moves, who, 0);
        return { ...rest, pose: sheared(pose, 0.075 * Math.sin((own + (other - sec) * pace) * Math.PI * 2)) };
      }, { still, bold: 1.2, thin: 0.9, body: 0, shade: 0.42, subs: 0 }),
    );
    const answer = row.drop + ANSWERS[Math.floor(index / each)]! * row.step;
    return [
      ...expose(desk, [{ sec, strong: true }], (at) => standing(moves, who, at - sec), { bold: 5, thin: 2.6 }),
      ...waiting,
      ...expose(desk, [{ sec: answer, strong: true }], (at) => standing(moves, who, LATER + at - answer), { still, bold: 5.6, thin: 3 }),
    ];
  });
};

export const hearing = (desk: Desk) => expose(desk, cues(desk, ["kick", "snare", "lead"], { gap: 0.08 }), (sec) => played(desk.moves, "listener", mix(0.3, 6.2, through(desk.row, sec))));

const listening = (desk: Desk) => [...arriving(desk), ...hearing(desk)];

export const PLAYS = [waiting, walking, saturated, waking, sheltering, sweeping, calling, dancing, rocking, carrying, homely, listening];
