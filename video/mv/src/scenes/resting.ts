import { Sketch, type Joint, type Mesh } from "../../stage/src/figure.ts";
import { put, reach, read, strike, type Moves, type Pose } from "../../stage/src/pose.ts";
import { mix, smooth } from "../../stage/src/track.ts";

const FLOOR: Array<[Joint, number]> = [
  ["LeftHeel", 0.014], ["RightHeel", 0.014], ["LeftToeBase", 0.016], ["RightToeBase", 0.016], ["LeftToeBaseEnd", 0.014], ["RightToeBaseEnd", 0.014], ["LeftFoot", 0.066], ["RightFoot", 0.066],
  ["LeftHand", 0.034], ["RightHand", 0.034], ["LeftHandIndex1End", 0.016], ["RightHandIndex1End", 0.016], ["LeftForeArm", 0.044], ["RightForeArm", 0.044], ["LeftArm", 0.08], ["RightArm", 0.08],
  ["Pelvis", 0.12], ["Spine", 0.112], ["Spine1", 0.128], ["Neck1", 0.108],
];

export const floored = (pose: Pose): Pose => {
  for (const [joint, low] of FLOOR) {
    const [x, y, z] = read(pose, joint);
    if (y < low) put(pose, joint, [x, y > low - 0.12 ? low : y + 0.12, z]);
  }
  for (const side of ["Left", "Right"] as const) {
    const hip = read(pose, `${side}UpLeg`);
    const knee = read(pose, `${side}Leg`);
    const long = Math.hypot(knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]);
    const short = (0.1 * smooth(-0.85, -0.25, (knee[1] - hip[1]) / long)) / long;
    put(pose, `${side}UpLeg`, [mix(hip[0], knee[0], short), mix(hip[1], knee[1], short), mix(hip[2], knee[2], short)]);
  }
  return pose;
};

export const handOnBelly = (pose: Pose, rise: number): Pose => {
  for (const joint of ["LeftArm", "LeftForeArm", "LeftHand", "LeftHandIndex1End"] as const) put(pose, joint, [0, -60, 0]);
  const near = read(pose, "RightArm");
  reach(pose, "RightArm", "RightForeArm", "RightHand", [near[0] + 0.15 + rise * 0.3, 0.247 + rise * 0.72, near[2] - 0.06], [0.6, -1, 0.3]);
  const elbow = read(pose, "RightForeArm");
  put(pose, "RightForeArm", [elbow[0], Math.max(0.05, elbow[1]), elbow[2]]);
  const wrist = read(pose, "RightHand");
  put(pose, "RightHandIndex1End", [wrist[0] - 0.08, wrist[1] - 0.034 + rise * 0.25, wrist[2]]);
  return pose;
};

export const leaning = (pose: Pose) => {
  const head = read(pose, "Head");
  const crown = read(pose, "HeadEnd");
  return Math.atan2(head[0] - crown[0], crown[1] - head[1]);
};

export const facing = (pose: Pose, angle: number, rest = 0): Pose => {
  const [x, y, z] = read(pose, "Head");
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const skull: [number, number, number] = [x - s * 0.052 + c * 0.012, Math.max(rest, y + c * 0.052 + s * 0.012), z];
  put(pose, "Skull", skull);
  put(pose, "HeadEnd", [skull[0] - s * 0.1, skull[1] + c * 0.1, z]);
  put(pose, "Face", [skull[0] + c * 0.1, skull[1] + s * 0.1, z]);
  return pose;
};

export const blended = (a: Pose, b: Pose, t: number): Pose => a.map((value, index) => mix(value, b[index]!, t));

export const moved = (pose: Pose, dx: number, dy = 0): Pose => {
  for (let index = 0; index < pose.length; index += 3) {
    pose[index] = pose[index]! + dx;
    pose[index + 1] = pose[index + 1]! + dy;
  }
  return pose;
};

export const standing = (moves: Moves, sway = 0): Pose => moved(strike(moves, "stop", 2.6 + sway), -1.66);

export const breathed = (pose: Pose, most: number): Pose => {
  for (const [joint, share] of [["Spine", 0.6], ["Spine1", 1], ["Chest", 1], ["Neck", 0.4], ["LeftArm", 0.7], ["RightArm", 0.5], ["RightForeArm", 0.2]] as const) {
    const [x, y, z] = read(pose, joint);
    put(pose, joint, [x, y + share * most, z]);
  }
  return pose;
};

export const route = (points: Array<[number, number]>) => (sec: number) => {
  const index = Math.max(0, Math.min(points.length - 2, points.findLastIndex((point) => point[0] <= sec)));
  const [a, from] = points[index]!;
  const [b, to] = points[index + 1]!;
  return mix(from, to, Math.max(0, Math.min(1, (sec - a) / (b - a))));
};

export const eased = (points: Array<[number, number]>) => (sec: number) => {
  const index = Math.max(0, Math.min(points.length - 2, points.findLastIndex((point) => point[0] <= sec)));
  const [a, from] = points[index]!;
  const [b, to] = points[index + 1]!;
  return mix(from, to, smooth(a, b, sec));
};

export const cupMesh = (): Mesh => {
  const flat = { a: "PropA", b: "PropB", c: "PropC" } as const;
  return new Sketch()
    .strand({ joints: ["PropA", "PropB"] }, () => 0, { to: 1, steps: 2, width: 0.074, mask: true, lead: 1 })
    .curve([[-0.041, 0.1], [-0.039, 0.07], [-0.036, 0.03], [-0.033, 0.004], [-0.024, 0], [0, 0], [0.024, 0], [0.033, 0.004], [0.036, 0.03], [0.039, 0.07], [0.041, 0.1]], { ...flat, width: 0.95, bulge: 0.6, smooth: 6 })
    .curve([[-0.041, 0.1], [0, 0.1], [0.041, 0.1]], { ...flat, width: 0.55, bulge: 0.4 })
    .curve(
      Array.from({ length: 13 }, (_, index) => {
        const u = index / 12;
        return [-0.037 + 0.074 * u, 0.1 * Math.sin(u * Math.PI * 3) * Math.sin(u * Math.PI) ** 0.5] as [number, number];
      }),
      { a: "PropD", b: "PropE", c: "PropF", width: 0.85, bulge: 0.9, smooth: 4 },
    )
    .mesh();
};

export const lidMesh = (): Mesh => {
  const face = { a: "Skull", b: "HeadEnd", c: "Face", lead: 1, smooth: 8 } as const;
  const sketch = new Sketch()
    .curve([[0.055, 0.0275], [0.065, 0.0225], [0.078, 0.0212], [0.0895, 0.0255]], { ...face, width: (u) => 0.7 + 0.8 * Math.sin(Math.PI * (0.15 + u * 0.7)), bulge: 0.9 })
    .curve([[0.05, 0.06], [0.063, 0.0705], [0.079, 0.07], [0.09, 0.062]], { ...face, width: (u) => 0.6 + 1.1 * Math.sin(Math.PI * (0.1 + u * 0.8)), bulge: 0.9 })
    .curve([[0.092, 0.013], [0.0885, 0.004], [0.093, -0.0035], [0.1, -0.004]], { ...face, width: 0.9, bulge: 0.7 })
    .curve([[0.083, -0.033], [0.092, -0.029], [0.103, -0.0275]], { ...face, width: (u) => 0.5 + 0.8 * u, bulge: 0.8 })
    .curve([[-0.012, 0.02], [-0.021, 0.016], [-0.021, 0.001], [-0.013, -0.011]], { ...face, width: 0.8, bulge: 0.5 });
  for (const [x, y, dx, dy] of [[0.0705, 0.0214, 0.0005, -0.0078], [0.0762, 0.0212, 0.0026, -0.0086], [0.082, 0.0222, 0.0052, -0.0084], [0.0872, 0.0244, 0.0078, -0.0068]] as const)
    sketch.curve([[x, y], [x + dx * 0.36, y + dy * 0.6], [x + dx, y + dy]], { ...face, width: (u) => 0.75 - 0.5 * u, bulge: 0.7, smooth: 4 });
  return sketch.mesh();
};

export const spokeMesh = (): Mesh => {
  const spine = { joints: ["Pelvis", "Spine", "Spine1", "Neck1", "Head", "HeadEnd"] as Joint[], round: 0.42 };
  const sketch = new Sketch().strand(spine, () => 0, { steps: 16, width: 1 });
  for (const dot of [3, 5]) sketch.strand(spine, () => 0, { from: dot - 0.08, to: Math.min(5, dot + 0.08), steps: 1, width: 2.7 });
  return sketch.mesh();
};
