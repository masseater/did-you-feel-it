import { hits, notes, type Hit, type Note } from "../../../common/src/index.ts";
import { CYCLE_BARS } from "./warp.ts";

const words = (order: string): string[] => order.split(/[\s|]+/u).filter((word) => word !== "");

const pick = (table: Record<string, string>, word: string): string => {
  const pattern = table[word];
  if (pattern === undefined) throw new Error("パターンがありません: " + word);
  return pattern;
};

export const layHits = (table: Record<string, string>, cycle: number, order: string, options: { bar?: number; vel?: number; tag?: string } = {}): Hit[] =>
  words(order).flatMap((word, index) =>
    word === "_"
      ? []
      : hits(pick(table, word), {
          bar: cycle * CYCLE_BARS + (options.bar ?? 0) + index,
          vel: options.vel ?? 1,
          ...(options.tag === undefined ? {} : { tag: options.tag }),
        }),
  );

export const layNotes = (table: Record<string, string>, cycle: number, order: string, options: { bar?: number; vel?: number; transpose?: number; tag?: string } = {}): Note[] => {
  const pattern = words(order)
    .map((word) => (word === "_" ? ". ".repeat(16) : pick(table, word)))
    .join(" ");
  return notes(pattern, {
    bar: cycle * CYCLE_BARS + (options.bar ?? 0),
    vel: options.vel ?? 1,
    transpose: options.transpose ?? 0,
    ...(options.tag === undefined ? {} : { tag: options.tag }),
  });
};
