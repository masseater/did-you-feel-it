import { readFileSync, writeFileSync } from "node:fs";

type Joint = { name: string; parent: number; offset: [number, number, number]; channels: string[]; at: number };
type Clip = { joints: Joint[]; frames: Float64Array[]; frameSec: number };

const UNIT = 0.0564;

export const parseBvh = (text: string): Clip => {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const joints: Joint[] = [];
  const stack: number[] = [];
  let channelCount = 0;
  let row = 0;
  for (; row < lines.length; row++) {
    const line = lines[row]!;
    if (line === "MOTION") break;
    const words = line.split(/\s+/);
    if (words[0] === "ROOT" || words[0] === "JOINT" || words[0] === "End") {
      const parent = stack.at(-1) ?? -1;
      joints.push({
        name: words[0] === "End" ? joints[parent]!.name + "End" : words[1]!,
        parent,
        offset: [0, 0, 0],
        channels: [],
        at: 0,
      });
      stack.push(joints.length - 1);
    } else if (words[0] === "OFFSET") {
      joints[stack.at(-1)!]!.offset = [Number(words[1]), Number(words[2]), Number(words[3])];
    } else if (words[0] === "CHANNELS") {
      const joint = joints[stack.at(-1)!]!;
      joint.channels = words.slice(2);
      joint.at = channelCount;
      channelCount += joint.channels.length;
    } else if (words[0] === "}") stack.pop();
  }
  const total = Number(lines[row + 1]!.split(/\s+/)[1]);
  const frameSec = Number(lines[row + 2]!.split(/\s+/)[2]);
  const frames: Float64Array[] = [];
  for (let index = 0; index < total; index++) {
    const line = lines[row + 3 + index];
    if (line === undefined || line === "") break;
    frames.push(Float64Array.from(line.split(/\s+/), Number));
  }
  return { joints, frames, frameSec };
};

type Matrix = [number, number, number, number, number, number, number, number, number];

const multiply = (a: Matrix, b: Matrix): Matrix => {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0] as Matrix;
  for (let row = 0; row < 3; row++)
    for (let column = 0; column < 3; column++)
      for (let index = 0; index < 3; index++) out[row * 3 + column]! += a[row * 3 + index]! * b[index * 3 + column]!;
  return out;
};

const turn = (axis: string, degrees: number): Matrix => {
  const angle = (degrees * Math.PI) / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === "X") return [1, 0, 0, 0, c, -s, 0, s, c];
  if (axis === "Y") return [c, 0, s, 0, 1, 0, -s, 0, c];
  return [c, -s, 0, s, c, 0, 0, 0, 1];
};

export const pose = (clip: Clip, frame: number): Map<string, [number, number, number]> => {
  const values = clip.frames[frame]!;
  const rotations: Matrix[] = [];
  const places: Array<[number, number, number]> = [];
  const out = new Map<string, [number, number, number]>();
  clip.joints.forEach((joint, index) => {
    let local: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const move: [number, number, number] = [...joint.offset];
    joint.channels.forEach((channel, order) => {
      const value = values[joint.at + order]!;
      if (channel.endsWith("position")) move["XYZ".indexOf(channel[0]!)]! += value;
      else local = multiply(local, turn(channel[0]!, value));
    });
    if (joint.parent < 0) {
      rotations[index] = local;
      places[index] = move;
    } else {
      const parent = rotations[joint.parent]!;
      const base = places[joint.parent]!;
      rotations[index] = multiply(parent, local);
      places[index] = [
        base[0] + parent[0] * move[0] + parent[1] * move[1] + parent[2] * move[2],
        base[1] + parent[3] * move[0] + parent[4] * move[1] + parent[5] * move[2],
        base[2] + parent[6] * move[0] + parent[7] * move[1] + parent[8] * move[2],
      ];
    }
    out.set(joint.name, places[index]!);
  });
  return out;
};

export const POINTS = [
  "Hips", "Spine1", "Neck1", "Head", "HeadEnd",
  "LeftArm", "LeftForeArm", "LeftHand", "LeftHandIndex1End",
  "RightArm", "RightForeArm", "RightHand", "RightHandIndex1End",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "LeftToeBaseEnd",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "RightToeBaseEnd",
] as const;

if (import.meta.main) {
  const [folder, out, ...wanted] = process.argv.slice(2);
  const clips: Record<string, unknown> = {};
  for (const want of wanted) {
    const [name, id, from, to, yaw] = want.split(":");
    const clip = parseBvh(readFileSync(folder + "/" + id + ".bvh", "utf8"));
    const start = Math.max(1, Math.round(Number(from) / clip.frameSec));
    const end = Math.min(clip.frames.length - 1, Math.round(Number(to) / clip.frameSec));
    const every = 2;
    const first = pose(clip, start).get("Hips")!;
    const last = pose(clip, end).get("Hips")!;
    const heading = yaw === undefined || yaw === "" ? Math.atan2(last[2] - first[2], last[0] - first[0]) : (Number(yaw) * Math.PI) / 180;
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    const frames: number[][] = [];
    let floor = Number.POSITIVE_INFINITY;
    for (let frame = start; frame <= end; frame += every) {
      const points = pose(clip, frame);
      const row: number[] = [];
      for (const point of POINTS) {
        const place = points.get(point);
        if (place === undefined) throw new Error(id + " に " + point + " がない: " + [...points.keys()].join(" "));
        const x = place[0] - first[0];
        const z = place[2] - first[2];
        row.push((x * c + z * s) * UNIT, place[1] * UNIT, (-x * s + z * c) * UNIT);
        floor = Math.min(floor, place[1] * UNIT);
      }
      frames.push(row);
    }
    clips[name!] = {
      fps: 1 / (clip.frameSec * every),
      frames: frames.map((row) => row.map((value, index) => Number((index % 3 === 1 ? value - floor : value).toFixed(3)))),
    };
    console.log(name, id, frames.length, "コマ");
  }
  writeFileSync(out!, JSON.stringify({ points: POINTS, clips }));
}
