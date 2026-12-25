import type { Prop } from "./figure.ts";
import { clipOf, hang, holdCup, nod, oneHand, put, read, strike, swingTool, toFloor, type Moves, type Pose } from "./pose.ts";

export type Person = { clip: string; prop?: Prop; head: number; wear?: (pose: Pose, ripple: number) => Pose };

const umbrella = (pose: Pose): Pose => {
  const [x, y, z] = read(pose, "RightHand");
  put(pose, "PropA", [x + 0.04, y + 0.62, z]);
  put(pose, "PropB", [x + 0.05, y + 0.72, z]);
  put(pose, "PropC", [x + 0.14, y + 0.61, z]);
  return pose;
};

const bundle = (pose: Pose): Pose => {
  const a = read(pose, "RightHand");
  const b = read(pose, "LeftHand");
  const c = read(pose, "RightForeArm");
  const spot: [number, number, number] = [(a[0] + b[0] + c[0]) / 3 + 0.03, (a[1] + b[1] + c[1]) / 3 + 0.08, (a[2] + b[2]) / 2];
  put(pose, "PropA", spot);
  put(pose, "PropB", [spot[0] - 0.02, spot[1] + 0.098, spot[2]]);
  put(pose, "PropC", [spot[0] + 0.098, spot[1] + 0.02, spot[2]]);
  return pose;
};

export const PEOPLE = {
  walker: { clip: "walk", prop: "cup", head: 0.1, wear: (pose, ripple) => holdCup(pose, { ripple }) },
  stopper: { clip: "stop", prop: "cup", head: 0.1, wear: (pose, ripple) => holdCup(pose, { ripple }) },
  stroller: { clip: "amble", head: 0.12 },
  strider: { clip: "swing", head: 0.12 },
  commuter: { clip: "brisk", prop: "headphones", head: 0.05 },
  elder: { clip: "old", head: 0.1 },
  stooped: { clip: "stoop", head: 0.12 },
  limper: { clip: "limp", head: 0.12 },
  marcher: { clip: "march", head: 0.12 },
  child: { clip: "child", head: 0.14 },
  runner: { clip: "run", head: 0.12 },
  porter: { clip: "lug", prop: "suitcase", head: 0.12, wear: (pose) => hang(pose, "Right") },
  chopper: { clip: "axe", prop: "axe", head: 0.1, wear: (pose) => swingTool(pose, 0.5) },
  digger: { clip: "dig", prop: "rake", head: 0.1, wear: (pose) => toFloor(pose) },
  raker: { clip: "rake", prop: "rake", head: 0.1, wear: (pose) => toFloor(pose, { ahead: 0.95 }) },
  sweeper: { clip: "sweep", prop: "broom", head: 0.1, wear: (pose) => toFloor(pose) },
  cleaner: { clip: "vacuum", prop: "broom", head: 0.1, wear: (pose) => toFloor(pose) },
  parent: { clip: "baby", prop: "baby", head: 0.1, wear: bundle },
  painter: { clip: "paint", prop: "roller", head: 0.12, wear: (pose) => oneHand(pose, "Right", 0.04, 0.3, 0.4) },
  washer: { clip: "window", prop: "cloth", head: 0.12, wear: (pose) => oneHand(pose, "Right", 0, 0.03, 0) },
  dancer: { clip: "dance", head: 0.12 },
  partner: { clip: "dance2", head: 0.12 },
  sheltered: { clip: "umbrella", prop: "umbrella", head: 0.12, wear: umbrella },
  listener: { clip: "headphones", prop: "headphones", head: 0.1 },
  caller: { clip: "phone", head: 0.12 },
  sitter: { clip: "sit", head: 0.12 },
  rester: { clip: "floor", head: 0.12 },
  sleeper: { clip: "nap", head: 0.1 },
  waker: { clip: "wake", head: 0.1 },
  drinker: { clip: "drink", head: 0.1 },
  waiter: { clip: "bus", prop: "suitcase", head: 0.12, wear: (pose) => hang(pose, "Right") },
} satisfies Record<string, Person>;

export type Name = keyof typeof PEOPLE;

export const posed = (moves: Moves, name: Name, place: number, options: { ripple?: number; head?: number } = {}): Pose => {
  const person: Person = PEOPLE[name];
  const pose = strike(moves, person.clip, place);
  person.wear?.(pose, options.ripple ?? 0);
  return nod(pose, options.head ?? person.head);
};

export const strideOf = (moves: Moves, name: Name) => clipOf(moves, PEOPLE[name].clip).stride;
