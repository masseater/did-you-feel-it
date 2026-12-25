import { BODY, J, type Joint } from "./figure.ts";

export type Clip = { name: string; count: number; rate: number; loop: boolean; stride: number };
export type Moves = { points: string[]; grain: number; clips: Clip[]; data: Int16Array; starts: number[] };

export const readMoves = (buffer: ArrayBuffer): Moves => {
  const size = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as { points: string[]; grain: number; clips: Clip[] };
  const data = new Int16Array(buffer, Math.ceil((4 + size) / 4) * 4);
  const starts: number[] = [];
  let place = 0;
  for (const clip of head.clips) {
    starts.push(place);
    place += clip.count * head.points.length * 3;
  }
  return { ...head, data, starts };
};

export type Pose = Float32Array;
export const POSE = BODY.length * 3;
type Spot = [number, number, number];

const slot = (joint: Joint) => J[joint] * 3;
export const read = (pose: Pose, joint: Joint): Spot => {
  const at = slot(joint);
  return [pose[at]!, pose[at + 1]!, pose[at + 2]!];
};
export const put = (pose: Pose, joint: Joint, [x, y, z]: Spot) => {
  const at = slot(joint);
  pose[at] = x;
  pose[at + 1] = y;
  pose[at + 2] = z;
};
const plus = (a: Spot, b: Spot, scale = 1): Spot => [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
const minus = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const long = (a: Spot) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Spot): Spot => {
  const size = long(a) || 1;
  return [a[0] / size, a[1] / size, a[2] / size];
};
const along = (a: Spot, b: Spot) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const clipOf = (moves: Moves, name: string) => {
  const clip = moves.clips.find((one) => one.name === name);
  if (!clip) throw new Error("clip " + name);
  return clip;
};

export const strike = (moves: Moves, name: string, place: number, out: Pose = new Float32Array(POSE)): Pose => {
  const clip = clipOf(moves, name);
  const index = moves.clips.indexOf(clip);
  const width = moves.points.length * 3;
  const frame = clip.loop ? (((place % 1) + 1) % 1) * clip.count : Math.max(0, Math.min(clip.count - 1.001, place * clip.rate));
  const low = Math.floor(frame);
  const mix = frame - low;
  const a = moves.starts[index]! + low * width;
  const b = moves.starts[index]! + ((low + 1) % clip.count) * width;
  for (let value = 0; value < width; value++) out[value] = (moves.data[a + value]! * (1 - mix) + moves.data[b + value]! * mix) / moves.grain;
  return settle(out);
};

const settle = (pose: Pose): Pose => {
  const left = read(pose, "LeftUpLeg");
  const right = read(pose, "RightUpLeg");
  put(pose, "Pelvis", [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2]);
  for (const side of ["Left", "Right"] as const) shoe(pose, side);
  return pose;
};

const shoe = (pose: Pose, side: "Left" | "Right") => {
  const ankle = read(pose, `${side}Foot`);
  const ball = read(pose, `${side}ToeBase`);
  const [dx, dy, dz] = minus(ball, ankle);
  const reach = Math.hypot(dx, dy, dz) || 1;
  put(pose, `${side}Heel`, [ankle[0] - dx * 0.36 + (dy / reach) * 0.062, ankle[1] - dy * 0.36 - (Math.hypot(dx, dz) / reach) * 0.062, ankle[2] - dz * 0.36]);
};

const sideways = (fore: Spot, up: Spot, chest: Spot): Spot => {
  const flat = Math.hypot(up[0], up[1]) || 1;
  let line: Spot = [up[1] / flat, -up[0] / flat, 0];
  const seen = fore[0] * line[0] + fore[1] * line[1];
  const lead = Math.abs(seen) > 0.2 ? seen : chest[0] * line[0] + chest[1] * line[1];
  if (lead < 0) line = [-line[0], -line[1], 0];
  const most = Math.abs(seen);
  if (most >= 0.72) return fore;
  return [line[0] * 0.72, line[1] * 0.72, Math.sign(fore[2] || 1) * 0.69];
};

export const nod = (pose: Pose, angle: number): Pose => {
  let head = read(pose, "Head");
  const up = unit(minus(read(pose, "HeadEnd"), head));
  const fore = sideways(unit(minus(read(pose, "Face"), head)), up, minus(read(pose, "Chest"), read(pose, "Spine1")));
  if (angle < 0) {
    const neck = read(pose, "Neck1");
    const stem = minus(head, neck);
    const [high, far] = [along(stem, up), along(stem, fore)];
    const side = plus(plus(stem, up, -high), fore, -far);
    const [bc, bs] = [Math.cos(angle * 0.9), Math.sin(angle * 0.9)];
    head = plus(plus(plus(neck, side), up, high * bc + far * bs), fore, far * bc - high * bs);
    put(pose, "Head", head);
  }
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rise = plus([up[0] * c, up[1] * c, up[2] * c], fore, -s);
  const front = plus([fore[0] * c, fore[1] * c, fore[2] * c], up, s);
  const skull = plus(plus(head, rise, 0.052), front, 0.012);
  put(pose, "Skull", skull);
  put(pose, "HeadEnd", plus(skull, rise, 0.1));
  put(pose, "Face", plus(skull, front, 0.1));
  return pose;
};

export const reach = (pose: Pose, root: Joint, mid: Joint, end: Joint, target: Spot, pole: Spot) => {
  const a = read(pose, root);
  const first = long(minus(read(pose, mid), a));
  const second = long(minus(read(pose, end), read(pose, mid)));
  const line = minus(target, a);
  const span = Math.max(0.02, Math.min((first + second) * 0.9995, long(line)));
  const to = unit(line);
  const side = unit(plus(pole, to, -along(pole, to)));
  const c = Math.max(-1, Math.min(1, (first * first + span * span - second * second) / (2 * first * span)));
  const s = Math.sqrt(1 - c * c);
  put(pose, mid, plus(plus(a, to, first * c), side, first * s));
  put(pose, end, plus(a, to, span));
};

export const plant = (pose: Pose, ground: (x: number) => number): Pose => {
  const feet = (["Left", "Right"] as const).map((side) => {
    const ankle = read(pose, `${side}Foot`);
    const toe = read(pose, `${side}ToeBase`);
    return { side, ankle, toe, floor: ground((ankle[0] + toe[0]) / 2), clear: Math.min(ankle[1], toe[1]) };
  });
  const weights = feet.map((foot) => 1 / (0.03 + Math.max(0, foot.clear)));
  const total = weights[0]! + weights[1]!;
  let lift = (feet[0]!.floor * weights[0]! + feet[1]!.floor * weights[1]!) / total;
  for (const { side, ankle, floor } of feet) {
    const hip = read(pose, `${side}UpLeg`);
    const knee = read(pose, `${side}Leg`);
    const most = (long(minus(knee, hip)) + long(minus(ankle, knee))) * 0.995;
    const flat = Math.hypot(ankle[0] - hip[0], ankle[2] - hip[2]);
    const tall = Math.sqrt(Math.max(0.01, most * most - flat * flat));
    lift = Math.min(lift, floor + ankle[1] + tall - hip[1]);
  }
  const kept = feet.map(({ side }) => (["Leg", "Foot", "ToeBase", "ToeBaseEnd"] as const).map((part) => read(pose, `${side}${part}`)));
  for (let joint = 0; joint < BODY.length; joint++) pose[joint * 3 + 1] = pose[joint * 3 + 1]! + lift;
  feet.forEach(({ side, floor }, index) => {
    const [knee, ankle, ball, tip] = kept[index]! as [Spot, Spot, Spot, Spot];
    const bend = plus(minus(knee, read(pose, `${side}UpLeg`)), [0, 0, 0]);
    put(pose, `${side}Leg`, [knee[0], knee[1] + lift, knee[2]]);
    reach(pose, `${side}UpLeg`, `${side}Leg`, `${side}Foot`, [ankle[0], ankle[1] + floor, ankle[2]], [bend[0] + 0.35, 0.05, bend[2] * 0.3]);
    const set = read(pose, `${side}Foot`);
    const shift = minus(set, ankle);
    put(pose, `${side}ToeBase`, plus(ball, shift));
    put(pose, `${side}ToeBaseEnd`, plus(tip, shift));
    shoe(pose, side);
  });
  return pose;
};

export const stand = (pose: Pose, options: { ahead?: number; behind?: number; lead?: "Left" | "Right" } = {}): Pose => {
  const { ahead = 0.05, behind = -0.14, lead = "Left" } = options;
  const middle = read(pose, "Pelvis")[0];
  const feet = (["Left", "Right"] as const).map((side) => {
    const [, y, z] = read(pose, `${side}Foot`);
    return { side, from: read(pose, `${side}Foot`), target: [middle + (side === lead ? ahead : behind), y, z] as Spot };
  });
  let lift = Infinity;
  for (const { side, from, target } of feet) {
    const hip = read(pose, `${side}UpLeg`);
    const knee = read(pose, `${side}Leg`);
    const most = (long(minus(knee, hip)) + long(minus(from, knee))) * 0.994;
    const flat = Math.hypot(target[0] - hip[0], target[2] - hip[2]);
    lift = Math.min(lift, target[1] + Math.sqrt(Math.max(0.01, most * most - flat * flat)) - hip[1]);
  }
  const toes = feet.map(({ side }) => (["ToeBase", "ToeBaseEnd"] as const).map((part) => read(pose, `${side}${part}`)));
  for (let joint = 0; joint < BODY.length; joint++) pose[joint * 3 + 1] = pose[joint * 3 + 1]! + lift;
  feet.forEach(({ side, from, target }, index) => {
    const knee = read(pose, `${side}Leg`);
    put(pose, `${side}Foot`, plus(from, [0, lift, 0]));
    put(pose, `${side}Leg`, knee);
    reach(pose, `${side}UpLeg`, `${side}Leg`, `${side}Foot`, target, [1, 0.05, 0]);
    const shift = minus(read(pose, `${side}Foot`), from);
    put(pose, `${side}ToeBase`, plus(toes[index]![0]!, shift));
    put(pose, `${side}ToeBaseEnd`, plus(toes[index]![1]!, shift));
    shoe(pose, side);
  });
  return pose;
};

export const holdCup = (pose: Pose, options: { ahead?: number; height?: number; ripple?: number; tilt?: number; side?: "Left" | "Right" } = {}): Pose => {
  const { ahead = 0.3, height = 1.06, ripple = 0, tilt = 0, side = "Right" } = options;
  const shoulder = read(pose, `${side}Arm`);
  const chest = read(pose, "Spine1");
  const palm: Spot = [chest[0] + ahead - 0.055, height - 0.008, shoulder[2] * 0.62 + chest[2] * 0.38];
  const length = long(minus(read(pose, `${side}HandIndex1End`), read(pose, `${side}Hand`)));
  const wrist: Spot = [palm[0] - length * 0.5, palm[1] - 0.012, palm[2]];
  reach(pose, `${side}Arm`, `${side}ForeArm`, `${side}Hand`, wrist, [-0.55, -1, (side === "Right" ? 1 : -1) * 0.25]);
  const real = read(pose, `${side}Hand`);
  put(pose, `${side}HandIndex1End`, plus(real, unit([1, 0.1, 0]), length));
  const base: Spot = [real[0] + length * 0.5 + 0.052, real[1] + 0.02 - 0.05, real[2]];
  cup(pose, base, ripple, tilt);
  return pose;
};

export const cup = (pose: Pose, base: Spot, ripple: number, tilt = 0) => {
  const up: Spot = [-Math.sin(tilt), Math.cos(tilt), 0];
  const fore: Spot = [Math.cos(tilt), Math.sin(tilt), 0];
  put(pose, "PropA", base);
  put(pose, "PropB", plus(base, up, 0.1));
  put(pose, "PropC", plus(base, fore, 0.1));
  const water = plus(base, up, 0.074);
  put(pose, "PropD", water);
  put(pose, "PropE", plus(water, [0, 1, 0], ripple * 0.1));
  put(pose, "PropF", plus(water, [1, 0, 0], 0.1));
};

export const sip = (pose: Pose, options: { near?: number; tilt?: number; ripple?: number; ahead?: number; height?: number } = {}): Pose => {
  const { near = 1, tilt = 0.34, ripple = 0, ahead = 0.3, height = 1.2 } = options;
  const skull = read(pose, "Skull");
  const rise = unit(minus(read(pose, "HeadEnd"), skull));
  const front = unit(minus(read(pose, "Face"), skull));
  const chest = read(pose, "Spine1");
  const angle = tilt * near;
  const up: Spot = [-Math.sin(angle), Math.cos(angle), 0];
  const fore: Spot = [Math.cos(angle), Math.sin(angle), 0];
  const lips = plus(plus(skull, front, 0.106), rise, -0.036);
  const close = plus(plus(lips, fore, 0.043), up, -0.098);
  const low: Spot = [chest[0] + ahead, height, chest[2]];
  const base: Spot = [low[0] + (close[0] - low[0]) * near, low[1] + (close[1] - low[1]) * near, close[2]];
  const wrist = plus(plus(base, fore, -0.06), up, -0.022);
  const length = long(minus(read(pose, "RightHandIndex1End"), read(pose, "RightHand")));
  reach(pose, "RightArm", "RightForeArm", "RightHand", wrist, [0.35, -1, 0.3]);
  put(pose, "RightHandIndex1End", plus(read(pose, "RightHand"), unit(plus(fore, up, 0.42)), length));
  cup(pose, base, ripple, angle);
  return pose;
};

const stick = (pose: Pose, end: Spot, far: Spot): Pose => {
  const line = unit(minus(far, end));
  put(pose, "PropA", end);
  put(pose, "PropB", plus(end, line, 0.1));
  put(pose, "PropC", plus(end, unit([line[1], -line[0], 0]), 0.1));
  put(pose, "PropD", far);
  return pose;
};

export const bothHands = (pose: Pose, below: number, above: number): Pose => {
  const left = read(pose, "LeftHand");
  const right = read(pose, "RightHand");
  const [low, high] = left[1] < right[1] ? [left, right] : [right, left];
  const line = unit(minus(high, low));
  return stick(pose, plus(low, line, -below), plus(high, line, above));
};

export const swingTool = (pose: Pose, length: number): Pose => {
  const left = read(pose, "LeftHand");
  const right = read(pose, "RightHand");
  const grip: Spot = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2];
  const elbow = [0, 1, 2].map((axis) => (read(pose, "LeftForeArm")[axis]! + read(pose, "RightForeArm")[axis]!) / 2) as Spot;
  const line = unit(minus(grip, elbow));
  return stick(pose, plus(grip, unit([line[0], line[1], 0]), length), plus(grip, unit([line[0], line[1], 0]), -0.12));
};

export const toFloor = (pose: Pose, options: { ahead?: number; sway?: number; above?: number } = {}): Pose => {
  const { ahead = 0.72, sway = 1.5, above = 0.32 } = options;
  const left = read(pose, "LeftHand");
  const right = read(pose, "RightHand");
  const hips = read(pose, "Pelvis");
  const chest = read(pose, "Spine1");
  const grip: Spot = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2];
  const end: Spot = [hips[0] + ahead + (grip[0] - chest[0] - 0.3) * sway, 0.03, grip[2]];
  const line = unit(minus(grip, end));
  const [low, high] = left[1] < right[1] ? (["Left", "Right"] as const) : (["Right", "Left"] as const);
  reach(pose, `${low}Arm`, `${low}ForeArm`, `${low}Hand`, plus(grip, line, -0.15), [-0.6, -0.8, 0]);
  reach(pose, `${high}Arm`, `${high}ForeArm`, `${high}Hand`, plus(grip, line, 0.16), [-0.6, -0.8, 0]);
  for (const side of [low, high]) put(pose, `${side}HandIndex1End`, plus(read(pose, `${side}Hand`), unit([0.8, -0.5, 0]), 0.09));
  return stick(pose, end, plus(grip, line, above));
};

export const oneHand = (pose: Pose, side: "Left" | "Right", back: number, front: number, turn = 0): Pose => {
  const wrist = read(pose, `${side}Hand`);
  const fore = unit(minus(wrist, read(pose, `${side}ForeArm`)));
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const line = unit([fore[0] * c - fore[1] * s, fore[0] * s + fore[1] * c, fore[2] * 0.4]);
  const grip = plus(wrist, fore, 0.07);
  return stick(pose, plus(grip, line, front), plus(grip, line, -back));
};

export const hang = (pose: Pose, side: "Left" | "Right"): Pose => {
  const grip = plus(read(pose, `${side}Hand`), unit(minus(read(pose, `${side}Hand`), read(pose, `${side}ForeArm`))), 0.08);
  put(pose, "PropA", grip);
  put(pose, "PropB", plus(grip, [0, 1, 0], 0.1));
  put(pose, "PropC", plus(grip, [1, 0, 0], 0.1));
  return pose;
};
