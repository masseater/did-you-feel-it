export const BODY = [
  "Hips", "Spine", "Spine1", "Neck", "Neck1", "Head", "HeadEnd",
  "LeftArm", "LeftForeArm", "LeftHand", "LeftHandIndex1End",
  "RightArm", "RightForeArm", "RightHand", "RightHandIndex1End",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "LeftToeBaseEnd",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "RightToeBaseEnd",
  "Face", "Chest",
  "Pelvis", "Skull", "LeftHeel", "RightHeel",
  "PropA", "PropB", "PropC", "PropD", "PropE", "PropF",
] as const;
export type Joint = (typeof BODY)[number];
export const J = Object.fromEntries(BODY.map((name, index) => [name, index])) as Record<Joint, number>;

export const HEADER = 4;
export const SLOTS = HEADER + BODY.length;

export type Mesh = { vertices: Float32Array; indices: Uint16Array; stride: number };

type Profile = { front: number[]; back: number[] };
type Path = { joints: Joint[]; round?: number };

const lerpList = (list: number[], u: number) => {
  const place = Math.max(0, Math.min(list.length - 1.0001, u * (list.length - 1)));
  const low = Math.floor(place);
  const f = place - low;
  const a = list[Math.max(0, low - 1)]!;
  const b = list[low]!;
  const c = list[low + 1]!;
  const d = list[Math.min(list.length - 1, low + 2)]!;
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
};

export class Sketch {
  private vertices: number[] = [];
  private indices: number[] = [];
  private count = 0;
  private dice = 7;

  private roll() {
    this.dice = (this.dice * 16807) % 2147483647;
    return this.dice / 2147483647;
  }

  private weigh(path: Path, v: number) {
    const { joints, round = 0.26 } = path;
    const last = joints.length - 1;
    const near = Math.round(v);
    if (near > 0 && near < last && Math.abs(v - near) < round) {
      const t = (v - near + round) / (2 * round);
      return { a: J[joints[near - 1]!], b: J[joints[near]!], c: J[joints[near + 1]!], wa: (1 - t) ** 2 * round, wc: t * t * round, da: -(1 - t), dc: t };
    }
    const low = Math.max(0, Math.min(last - 1, Math.floor(v)));
    const f = v - low;
    return { a: J[joints[low]!], b: J[joints[low]!], c: J[joints[low + 1]!], wa: 0, wc: f, da: 0, dc: 1 };
  }

  strand(path: Path, offset: (v: number) => number, options: { from?: number; to?: number; steps?: number; width?: number | ((u: number) => number); lead?: number; bulge?: number; far?: number; mask?: boolean; along?: (u: number) => number }) {
    const { from = 0, to = path.joints.length - 1, width = 1, lead = 0, bulge = 0, far = 0, mask = false, along = () => 0 } = options;
    const steps = Math.max(1, Math.round(options.steps ?? 10));
    const seed = this.roll();
    const base = this.count;
    let run = 0;
    for (let index = 0; index <= steps; index++) {
      const u = index / steps;
      const v = from + (to - from) * u;
      const { a, b, c, wa, wc, da, dc } = this.weigh(path, v);
      const e = 0.01;
      const slope = (offset(Math.min(to, v + e)) - offset(Math.max(from, v - e))) / (Math.min(to, v + e) - Math.max(from, v - e));
      const wide = typeof width === "number" ? width : width(u);
      for (const side of [-1, 1])
        this.vertices.push(a, b, c, (mask ? 2 : 0) + lead, wa, wc, da, dc, offset(v), slope, along(u), run, side, wide, seed, bulge + (far ? 10 : 0));
      run += 0.4 / steps;
      this.count += 2;
      if (index > 0) {
        const at = base + index * 2;
        this.indices.push(at - 2, at - 1, at, at, at - 1, at + 1);
      }
    }
    return this;
  }

  curve(points: Array<[number, number]>, options: { a: Joint; b: Joint; c: Joint; width?: number | ((u: number) => number); lead?: number; bulge?: number; far?: number; smooth?: number; mask?: boolean }) {
    const { a, b, c, width = 1, lead = 0, bulge = 0, far = 0, smooth = 3, mask = false } = options;
    const seed = this.roll();
    const base = this.count;
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    const steps = Math.max(2, Math.round((points.length - 1) * smooth));
    let run = 0;
    for (let index = 0; index <= steps; index++) {
      const u = index / steps;
      const x = lerpList(xs, u);
      const y = lerpList(ys, u);
      const e = 0.004;
      const dx = lerpList(xs, Math.min(1, u + e)) - lerpList(xs, Math.max(0, u - e));
      const dy = lerpList(ys, Math.min(1, u + e)) - lerpList(ys, Math.max(0, u - e));
      const wide = typeof width === "number" ? width : width(u);
      for (const side of [-1, 1]) this.vertices.push(J[a], J[b], J[c], (mask ? 2 : 0) + lead + 4, x, y, dx, dy, 0, 0, 0, run, side, wide, seed, bulge + (far ? 10 : 0));
      run += 0.5 / steps;
      this.count += 2;
      if (index > 0) {
        const at = base + index * 2;
        this.indices.push(at - 2, at - 1, at, at, at - 1, at + 1);
      }
    }
    return this;
  }

  mesh(): Mesh {
    return { vertices: new Float32Array(this.vertices), indices: new Uint16Array(this.indices), stride: 16 };
  }
}

const between = (profile: Profile, count: number, s: number) => (v: number) => {
  const u = Math.min(1, v / count);
  return lerpList(profile.back, u) * (0.5 - s * 0.5) + lerpList(profile.front, u) * (0.5 + s * 0.5);
};

const LEG: Profile = {
  front: [0.066, 0.088, 0.09, 0.08, 0.067, 0.06, 0.052, 0.045, 0.04, 0.036, 0.036],
  back: [-0.112, -0.118, -0.092, -0.07, -0.056, -0.05, -0.064, -0.072, -0.058, -0.04, -0.034],
};
const ARM: Profile = {
  front: [0.03, 0.056, 0.054, 0.048, 0.043, 0.04, 0.044, 0.038, 0.029, 0.022, 0.024, 0.024, 0.008],
  back: [-0.044, -0.06, -0.056, -0.047, -0.04, -0.037, -0.037, -0.033, -0.027, -0.022, -0.026, -0.022, -0.006],
};
const TRUNK: Profile = {
  front: [0.06, 0.112, 0.118, 0.122, 0.136, 0.136, 0.11, 0.07, 0.048],
  back: [-0.105, -0.112, -0.084, -0.09, -0.112, -0.122, -0.104, -0.074, -0.058],
};

const PROFILE: Array<[number, number]> = [
  [0.016, 0.142], [0.052, 0.134], [0.08, 0.108], [0.092, 0.074], [0.092, 0.05], [0.097, 0.036], [0.113, 0.012], [0.118, 0.003], [0.106, -0.006],
  [0.102, -0.016], [0.108, -0.026], [0.102, -0.034], [0.104, -0.044], [0.095, -0.056], [0.099, -0.07], [0.09, -0.09], [0.068, -0.094], [0.04, -0.084], [0.02, -0.092],
];
const SKULL: Array<[number, number]> = [
  [0.016, 0.142], [-0.03, 0.141], [-0.072, 0.12], [-0.098, 0.082], [-0.104, 0.038], [-0.095, -0.004], [-0.076, -0.036], [-0.066, -0.066],
];

type Side = "Left" | "Right";
const leg = (side: Side): Path => ({ joints: [`${side}UpLeg`, `${side}Leg`, `${side}Foot`] });
const sole = (side: Side): Path => ({ joints: [`${side}Heel`, `${side}ToeBase`, `${side}ToeBaseEnd`], round: 0.2 });
const arm = (side: Side): Path => ({ joints: [`${side}Arm`, `${side}ForeArm`, `${side}Hand`, `${side}HandIndex1End`] });
const trunk: Path = { joints: ["Pelvis", "Spine", "Spine1", "Neck1", "Head"], round: 0.45 };

const INSTEP: Array<[number, number]> = [[0.56, 0.108], [0.7, 0.093], [0.86, 0.076], [1, 0.064], [1.3, 0.056], [1.7, 0.05], [1.98, 0.041], [2.12, 0.026], [2.2, 0.006], [2.22, -0.011]];
const instep = (v: number) => {
  const index = Math.max(1, INSTEP.findIndex(([at]) => at >= v - 1e-6));
  const [a, b] = [INSTEP[index - 1]!, INSTEP[index]!];
  return a[1] + ((b[1] - a[1]) * (v - a[0])) / (b[0] - a[0]);
};

const COLLAR = [3.46, 3.29, 3.11, 3.05, 3.18, 3.29, 3.35, 3.36];

const swell = (start: number, end: number) => (u: number) => Math.min(1, start + u * 7) * Math.min(1, end + (1 - u) * 7) * (0.78 + 0.34 * Math.sin(Math.PI * u));

export type Prop = "cup" | "broom" | "rake" | "umbrella" | "suitcase" | "baby" | "axe" | "headphones" | "hammer" | "saw" | "roller" | "cloth";

type Bend = Array<[number, number]>;

const carried = (sketch: Sketch, prop: Prop, width: number) => {
  const flat = { a: "PropA", b: "PropB", c: "PropC" } as const;
  const stick: Path = { joints: ["PropD", "PropA"] };
  if (prop === "cup") {
    sketch.strand({ joints: ["PropA", "PropB"] }, () => 0, { to: 1, steps: 2, width: 0.074, mask: true, lead: 1 });
    sketch.curve([[-0.041, 0.1], [-0.039, 0.07], [-0.036, 0.03], [-0.033, 0.004], [-0.024, 0], [0, 0], [0.024, 0], [0.033, 0.004], [0.036, 0.03], [0.039, 0.07], [0.041, 0.1]], { ...flat, width: width * 0.95, bulge: 0.6 });
    sketch.curve([[-0.041, 0.1], [0, 0.1], [0.041, 0.1]], { ...flat, width: width * 0.55, bulge: 0.4 });
    const wave: Bend = Array.from({ length: 13 }, (_, index) => {
      const x = -0.037 + (0.074 * index) / 12;
      return [x, 0.1 * Math.sin(((x + 0.037) / 0.074) * Math.PI * 3) * Math.sin(((x + 0.037) / 0.074) * Math.PI) ** 0.5];
    });
    sketch.curve(wave, { a: "PropD", b: "PropE", c: "PropF", width: width * 0.85, bulge: 0.9 });
  }
  if (prop === "broom" || prop === "rake") {
    sketch.strand(stick, () => 0, { steps: 4, width: width * 1.1, bulge: 0.8 });
    const teeth = prop === "broom" ? 6 : 4;
    for (let index = 0; index <= teeth; index++) {
      const s = (index / teeth) * 2 - 1;
      sketch.curve(prop === "broom" ? [[s * 0.02, 0.2], [s * 0.05, 0.12], [s * 0.1, 0]] : [[0, 0.12], [s * 0.09, 0.07], [s * 0.15, 0]], { ...flat, width: width * 0.75, bulge: s });
    }
  }
  if (prop === "axe" || prop === "hammer") {
    sketch.strand(stick, () => 0, { steps: 4, width: width * 1.2, bulge: 0.8 });
    const size = prop === "axe" ? 1 : 0.62;
    sketch.curve(([[-0.03, 0.05], [0.1, 0.09], [0.13, 0], [0.12, -0.1], [-0.03, -0.04], [-0.05, 0.02], [-0.03, 0.05]] as Bend).map(([x, y]) => [x * size, y * size]), { ...flat, width, bulge: 0.9 });
  }
  if (prop === "saw") {
    sketch.curve([[0, 0.02], [0, -0.42], [-0.03, -0.42], [-0.1, 0.02], [0, 0.02]], { ...flat, width, bulge: 0.8, smooth: 2 });
  }
  if (prop === "umbrella") {
    const canopy: Bend = [[-0.52, -0.2], [-0.42, -0.02], [-0.22, 0.09], [0, 0.13], [0.22, 0.09], [0.42, -0.02], [0.52, -0.2]];
    sketch.curve(canopy, { ...flat, width: width * 1.2, bulge: 1 });
    sketch.curve([[-0.52, -0.2], [-0.39, -0.15], [-0.26, -0.19], [-0.13, -0.14], [0, -0.18], [0.13, -0.14], [0.26, -0.19], [0.39, -0.15], [0.52, -0.2]], { ...flat, width: width * 0.8, bulge: 0.5 });
    for (const s of [-0.26, 0.26]) sketch.curve([[0, 0.13], [s * 0.7, 0.04], [s, -0.19]], { ...flat, width: width * 0.6, bulge: s });
    sketch.curve([[0, 0.17], [0, -0.3], [0, -0.78]], { ...flat, width, bulge: 0.7 });
  }
  if (prop === "suitcase") {
    sketch.curve([[-0.3, -0.12], [0.3, -0.12], [0.3, -0.5], [-0.3, -0.5], [-0.3, -0.12]], { ...flat, width: width * 1.1, bulge: 0.9, smooth: 1 });
    sketch.curve([[-0.08, -0.12], [-0.06, -0.03], [0, 0], [0.06, -0.03], [0.08, -0.12]], { ...flat, width, bulge: 0.7 });
    for (const y of [-0.2, -0.42]) sketch.curve([[-0.3, y], [0, y], [0.3, y]], { ...flat, width: width * 0.7, bulge: 0.4 });
  }
  if (prop === "baby") {
    sketch.curve([[-0.22, -0.02], [-0.12, 0.09], [0.06, 0.1], [0.2, 0.04], [0.22, -0.05], [0.08, -0.12], [-0.12, -0.11], [-0.22, -0.02]], { ...flat, width: width * 1.1, bulge: 0.9 });
    for (const s of [0.35, 0.65]) sketch.curve([[-0.16 + s * 0.3, 0.09], [-0.1 + s * 0.3, -0.01], [-0.18 + s * 0.3, -0.11]], { ...flat, width: width * 0.7, bulge: s });
    sketch.curve(Array.from({ length: 9 }, (_, index) => [0.2 + 0.07 * Math.cos((index / 8) * Math.PI * 2), 0.06 + 0.075 * Math.sin((index / 8) * Math.PI * 2)] as [number, number]), { ...flat, width, bulge: 1 });
  }
  if (prop === "roller") {
    sketch.strand(stick, () => 0, { steps: 4, width: width * 1.1, bulge: 0.8 });
    sketch.curve([[-0.05, 0.02], [0.05, 0.02], [0.05, -0.05], [-0.05, -0.05], [-0.05, 0.02]], { ...flat, width, bulge: 0.8, smooth: 1 });
  }
  if (prop === "cloth") sketch.curve([[-0.02, 0.1], [0.05, 0.04], [0.04, -0.06], [0.07, -0.14], [-0.01, -0.12], [-0.03, 0], [-0.02, 0.1]], { ...flat, width, bulge: 0.8 });
  if (prop === "headphones") {
    sketch.curve([[-0.02, 0.0], [-0.045, 0.08], [-0.02, 0.155], [0.0, 0.157]], { a: "Skull", b: "HeadEnd", c: "Face", width: width * 2.2, bulge: 1 });
    sketch.curve(Array.from({ length: 10 }, (_, index) => [-0.018 + 0.035 * Math.cos((index / 9) * Math.PI * 2), 0.0 + 0.045 * Math.sin((index / 9) * Math.PI * 2)] as [number, number]), { a: "Skull", b: "HeadEnd", c: "Face", width: width * 1.6, bulge: 1 });
  }
};

export const engraved = (inner: number, options: { prop?: Prop; fine?: number; head?: number; arms?: boolean; neck?: [number, number]; crown?: number } = {}): Mesh => {
  const { prop, fine = 1, head = Math.round(inner * 0.6), arms = true, neck, crown = 0 } = options;
  const sketch = new Sketch();
  const bundle = (path: Path, profile: Profile, bundled: { count: number; far?: number; steps: number; width: number; along?: (u: number) => number; start?: number; end?: number; edges?: boolean; to?: number; ends?: number[] }) => {
    const span = path.joints.length - 1;
    const { count, far = 0, width, along, start = 1, end = 1, edges = true, to = span, ends = [] } = bundled;
    const steps = bundled.steps * fine;
    const front = between(profile, span, 1);
    const back = between(profile, span, -1);
    const shape = swell(start, end);
    sketch.strand(path, (v) => (front(v) + back(v)) / 2, { to, steps: bundled.steps, width: (u) => (front(u * to) - back(u * to)) * Math.min(1, start + u * 5), mask: true, far, lead: 1, along });
    for (let index = 1; index <= count; index++) {
      const s = -1 + (2 * index) / (count + 1);
      const squeeze = Math.sin((s * Math.PI) / 2);
      sketch.strand(path, between(profile, span, squeeze * 0.98), { from: (1 - Math.abs(s)) * 0.05, to: ends.length ? lerpList(ends, (s + 7 / 9) * (9 / 14)) : to, steps, width: (u) => width * 0.85 * shape(u), far, lead: 1, bulge: squeeze, along });
    }
    if (edges) for (const s of [-1, 1]) sketch.strand(path, between(profile, span, s), { to, steps, width: (u) => width * shape(u), far, bulge: s, along });
  };
  const wholeLeg = (side: Side, count: number, width: number, far: number) => {
    const rise = (u: number) => -0.1 * Math.max(0, 1 - u * 4);
    const shoe = { far, lead: 1 };
    sketch.strand(sole(side), () => 0.03, { ...shoe, from: -0.02, to: 2.14, steps: 5, width: 0.076, mask: true });
    sketch.strand(sole(side), () => -0.011, { ...shoe, from: -0.07, to: 2.2, steps: 8 * fine, width: width * 1.5, bulge: -0.5 });
    if (inner > 2) sketch.strand(sole(side), (v) => 0.012 + 0.006 * Math.max(0, v - 1), { ...shoe, from: -0.08, to: 2.18, steps: 6 * fine, width: width * 0.6, bulge: 0 });
    sketch.strand(sole(side), instep, { ...shoe, from: 0.56, to: 2.22, steps: 13 * fine, width: width * 1.1, bulge: 0.9 });
    sketch.strand(sole(side), (v) => -0.011 + v * 9.6, { ...shoe, from: 0, to: 0.01, steps: 4 * fine, width: width * 1.1, bulge: -0.9, along: (u) => -0.014 - 0.012 * Math.sin(Math.PI * Math.min(1, u * 1.3)) });
    const cuff = 1.9;
    bundle(leg(side), LEG, { count, far, steps: 16, width, along: rise, start: 0, edges: false, to: cuff });
    const shape = swell(0, 1);
    const flare = (v: number) => 0.016 * Math.max(0, v - 1.5) ** 1.5;
    sketch.strand(leg(side), (v) => between(LEG, 2, -1)(v) - flare(v), { ...shoe, to: cuff, steps: 18 * fine, width: (u) => width * shape(u), bulge: -1, along: rise });
    sketch.strand(leg(side), (v) => between(LEG, 2, 1)(v) + flare(v), { ...shoe, to: cuff, steps: 18 * fine, width: (u) => width * shape(u), bulge: 1, along: rise });
    if (inner > 0) sketch.strand(leg(side), (v) => -0.041 + (v - cuff + 0.01) * 8.2, { ...shoe, from: cuff - 0.01, to: cuff, steps: 3, width: width * 0.9, bulge: 0.2 });
  };
  const wholeArm = (side: Side, count: number, width: number, far: number) => {
    bundle(arm(side), ARM, { count, far, steps: 18, width, along: (u) => -0.07 * Math.max(0, 1 - u * 5), start: 0 });
    if (inner > 1) sketch.strand(arm(side), (v) => -0.03 + (v - 1.86) * 5.9, { far, lead: 1, from: 1.86, to: 1.87, steps: 3, width: width * 0.9, bulge: 0.2 });
  };
  if (arms) wholeArm("Left", Math.round(inner * 0.35), 0.8, 1);
  wholeLeg("Left", Math.round(inner * 0.5), 0.85, 1);
  bundle(trunk, TRUNK, { count: inner, steps: 18, width: 1.05, start: 0.1, edges: !neck, ends: neck ? COLLAR : [] });
  if (inner > 1) sketch.strand(trunk, (v) => -0.064 + (v - 3.44) * 12.2, { lead: 1, from: 3.44, to: 3.45, steps: 6, width: (u) => 0.55 + 0.5 * Math.sin(Math.PI * u), bulge: 0.3, along: (u) => -0.03 * Math.sin(Math.PI * u ** 0.8) - 0.012 * u });
  const face = { a: "Skull", b: "HeadEnd", c: "Face" } as const;
  sketch.curve([...SKULL.toReversed(), ...PROFILE.slice(1)].map(([x, y]) => [x * 0.5, 0.012 + (y - 0.012) * 0.55]), { ...face, width: 0.108, lead: 1, smooth: 1, mask: true });
  neck?.forEach((to, index) => sketch.strand(trunk, between(TRUNK, 4, index * 2 - 1), { to, steps: 18 * fine, width: (u) => 1.05 * swell(0.1, 1)(u), bulge: index * 2 - 1 }));
  const tip = (u: number) => (neck ? Math.min(1, 0.3 + Math.min(u, 1 - u) * 9) : 1);
  for (let index = 1; index <= head; index++) {
    const keep = 1 - index / (head + 1.4);
    sketch.curve(SKULL.slice(0, 7).map(([x, y]) => [-0.012 + (x + 0.012) * keep, 0.012 + (y - 0.012) * keep]), { ...face, width: (u) => 0.8 * tip(u), lead: 1, bulge: -keep, smooth: 2 * fine });
  }
  if (head > 0) {
    sketch.curve([[-0.008, 0.032], [-0.026, 0.03], [-0.03, 0.008], [-0.02, -0.018], [-0.008, -0.03], [-0.002, -0.014]], { ...face, width: 0.9, lead: 1, bulge: 0.6, smooth: 2 * fine });
    sketch.curve([[0.06, 0.031], [0.073, 0.036], [0.086, 0.03]], { ...face, width: 0.7, lead: 1, bulge: 0.7, smooth: 2 * fine });
    sketch.curve([[-0.016, -0.034], [0.004, -0.058], [0.036, -0.074], [0.066, -0.082]], { ...face, width: 0.75, lead: 1, bulge: 0.5, smooth: 2 * fine });
    sketch.curve([[0.02, 0.126], [0.05, 0.104], [0.062, 0.07], [0.058, 0.05]], { ...face, width: 0.7, lead: 1, bulge: 0.6, smooth: 2 * fine });
  }
  sketch.curve(SKULL, { ...face, width: (u) => 1 + crown * Math.max(0, 1 - u * 4), bulge: -1, smooth: 3 * fine });
  sketch.curve(PROFILE, { ...face, width: (u) => 1.1 - crown * 1.15 * Math.max(0, 1 - u * 5), bulge: 1, smooth: 3 * fine });
  wholeLeg("Right", Math.round(inner * 0.75), 1, 0);
  if (prop) carried(sketch, prop, 1);
  if (arms) wholeArm("Right", Math.round(inner * 0.5), 1, 0);
  return sketch.mesh();
};
