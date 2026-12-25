import { clamp, db, random, type Random } from "../../../common/src/index.ts";

export type Human = { ms?: number; db?: number; lateMs?: number };

const drifting = (source: Random): (() => number) => {
  const rows = Array.from({ length: 6 }, () => source.gauss());
  let count = 0;
  return () => {
    count += 1;
    rows.forEach((_, row) => {
      if (count % 2 ** row === 0) rows[row] = source.gauss();
    });
    return clamp(rows.reduce((total, value) => total + value, 0) / Math.sqrt(rows.length), -2.2, 2.2);
  };
};

export type Player = { lateSec: (step: number) => number; gain: () => number; take: (kind: string, count: number) => number };

export const createPlayer = (seed: string, human: Human = {}): Player => {
  const timing = drifting(random("09/" + seed + "/time"));
  const force = drifting(random("09/" + seed + "/force"));
  const choice = random("09/" + seed + "/take");
  const last = new Map<string, number>();
  return {
    lateSec: (step) => {
      const firm = Math.abs(step % 16) < 0.01 ? 0.35 : 1;
      return ((human.lateMs ?? 0) + timing() * (human.ms ?? 0) * firm) / 1000;
    },
    gain: () => db(force() * (human.db ?? 0)),
    take: (kind, count) => {
      if (count <= 1) return 0;
      const before = last.get(kind);
      const drawn = choice.int(0, count - 1);
      const next = drawn === before ? (drawn + choice.int(1, count - 1)) % count : drawn;
      last.set(kind, next);
      return next;
    },
  };
};
