import { readFileSync } from "node:fs";

export const POINTS = [
  "Hips", "Spine", "Spine1", "Neck", "Neck1", "Head", "HeadEnd",
  "LeftArm", "LeftForeArm", "LeftHand", "LeftHandIndex1End",
  "RightArm", "RightForeArm", "RightHand", "RightHandIndex1End",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "LeftToeBaseEnd",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "RightToeBaseEnd",
  "Face", "Chest",
] as const;

export type Motion = { rate: number; count: number; places: Float32Array };

const METRES = 0.0564;
const FRONTS: Record<string, string> = { Face: "Head", Chest: "Spine1" };
const FRONT_REACH = 0.1;

type Joint = { name: string; parent: number; offset: number[]; channels: string[]; at: number };

export const readMotion = (path: string): Motion => {
  const text = readFileSync(path, "latin1");
  const split = text.indexOf("MOTION");
  const joints: Joint[] = [];
  const stack: number[] = [];
  let width = 0;
  for (const raw of text.slice(0, split).split("\n")) {
    const words = raw.trim().split(/\s+/);
    if (words[0] === "ROOT" || words[0] === "JOINT" || words[0] === "End") {
      const parent = stack.at(-1) ?? -1;
      const name = words[0] === "End" ? joints[parent]!.name + "End" : words[1]!;
      joints.push({ name, parent, offset: [0, 0, 0], channels: [], at: 0 });
      stack.push(joints.length - 1);
    } else if (words[0] === "OFFSET") joints[stack.at(-1)!]!.offset = words.slice(1, 4).map(Number);
    else if (words[0] === "CHANNELS") {
      const joint = joints[stack.at(-1)!]!;
      joint.channels = words.slice(2);
      joint.at = width;
      width += joint.channels.length;
    } else if (words[0] === "}") stack.pop();
  }
  const lines = text.slice(split).split("\n");
  const total = Number(lines[1]!.trim().split(/\s+/)[1]);
  const frameSec = Number(lines[2]!.trim().split(/\s+/)[2]);
  const wanted = POINTS.map((point) => joints.findIndex((joint) => joint.name === (FRONTS[point] ?? point)));
  const places = new Float32Array(total * POINTS.length * 3);
  const turns = joints.map(() => new Float64Array(9));
  const spots = joints.map(() => new Float64Array(3));
  const local = new Float64Array(9);
  const next = new Float64Array(9);
  for (let frame = 0; frame < total; frame++) {
    const values = lines[3 + frame]!.trim().split(/\s+/);
    for (let index = 0; index < joints.length; index++) {
      const joint = joints[index]!;
      let [x, y, z] = joint.offset as [number, number, number];
      local.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      for (let order = 0; order < joint.channels.length; order++) {
        const channel = joint.channels[order]!;
        const value = Number(values[joint.at + order]);
        if (channel === "Xposition") x += value;
        else if (channel === "Yposition") y += value;
        else if (channel === "Zposition") z += value;
        else {
          const c = Math.cos((value * Math.PI) / 180);
          const s = Math.sin((value * Math.PI) / 180);
          const [p, q] = channel[0] === "X" ? [1, 2] : channel[0] === "Y" ? [2, 0] : [0, 1];
          next.set(local);
          for (let row = 0; row < 3; row++) {
            next[row * 3 + p!] = local[row * 3 + p!]! * c + local[row * 3 + q!]! * s;
            next[row * 3 + q!] = -local[row * 3 + p!]! * s + local[row * 3 + q!]! * c;
          }
          local.set(next);
        }
      }
      const turn = turns[index]!;
      const spot = spots[index]!;
      if (joint.parent < 0) {
        turn.set(local);
        spot.set([x, y, z]);
      } else {
        const base = turns[joint.parent]!;
        const from = spots[joint.parent]!;
        for (let row = 0; row < 3; row++) {
          spot[row] = from[row]! + base[row * 3]! * x + base[row * 3 + 1]! * y + base[row * 3 + 2]! * z;
          for (let column = 0; column < 3; column++)
            turn[row * 3 + column] = base[row * 3]! * local[column]! + base[row * 3 + 1]! * local[3 + column]! + base[row * 3 + 2]! * local[6 + column]!;
        }
      }
    }
    for (let point = 0; point < POINTS.length; point++) {
      const spot = spots[wanted[point]!]!;
      const turn = turns[wanted[point]!]!;
      const reach = POINTS[point]! in FRONTS ? FRONT_REACH : 0;
      for (let axis = 0; axis < 3; axis++) places[(frame * POINTS.length + point) * 3 + axis] = spot[axis]! * METRES + turn[axis * 3 + 2]! * reach;
    }
  }
  return { rate: 1 / frameSec, count: total, places };
};
