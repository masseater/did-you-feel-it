export type Row = {
  track: number;
  drop: number;
  lead: number;
  bars: number;
  body?: number;
  hit?: number;
  halt?: true;
};

export const ROWS: readonly Row[] = [
  { track: 1, drop: 2, lead: 2, bars: 4 },
  { track: 2, drop: 2, lead: 2, bars: 4 },
  { track: 3, drop: 1, lead: 2, bars: 4, body: 168 },
  { track: 4, drop: 1, lead: 1, bars: 3 },
  { track: 5, drop: 2, lead: 1, bars: 3 },
  { track: 6, drop: 2, lead: 1, bars: 3 },
  { track: 7, drop: 1, lead: 1.3, bars: 2, body: 144 },
  { track: 8, drop: 3, lead: 0, bars: 3, body: 128, hit: 160 },
  { track: 9, drop: 1, lead: 3, bars: 2 },
  { track: 10, drop: 2, lead: 1.16, bars: 4, halt: true },
  { track: 11, drop: 3, lead: 2, bars: 2, hit: 67 },
  { track: 12, drop: 2, lead: 4, bars: 4 },
];

export const LEVEL_LUFS = -8.4;

export const gapSec = (wait: number): number => 0.3 + (wait / 16) * 0.3;

export const OPENING = { touchSec: 0.12, voiceSec: 0.4, lengthSec: 2.05 } as const;

export const CLOSING = {
  silenceSec: 0.9,
  leadSec: 0.35,
  words: { Did: 0, You: 0.95, Feel: 1.95, It: 3.15 },
  writtenSec: 3.6,
  writingSec: 4.7,
  seaSec: 6.2,
} as const;
