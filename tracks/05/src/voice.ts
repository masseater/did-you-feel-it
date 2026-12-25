import { at, db, compress, eq, fade, highpass, lowpass, mixInto, scale, slice, SR, stereo, sum, vault, voiceLine, type Grid, type Hit, type Stereo } from "../../../common/src/index.ts";
import { rideDb, type Move } from "./motion.ts";
import { DROPS, GRID } from "./plan.ts";
import { WAIT } from "./stops.ts";

type Word = readonly [word: string, from: number, to: number];
type Piece = {
  line: string;
  fromSec: number;
  toSec: number;
  anchor: "ends" | "starts";
  shiftSec: number;
  drop: number;
  gainDb: number;
  words: readonly Word[];
};

const CONSONANT_DB = -3;
const QUESTION = "did-you-notice-any-swinging-of-doors-or-other-free-hanging-objects";
const ANSWER = "some-felt-it-most-did-not";

const PIECES: readonly Piece[] = [
  {
    line: QUESTION,
    fromSec: 0,
    toSec: 3.135,
    anchor: "ends",
    shiftSec: -0.045,
    drop: DROPS[0],
    gainDb: 0,
    words: [
      ["did", 0.005, 0.08], ["you", 0.1, 0.2], ["notice", 0.2, 0.64], ["any", 0.65, 0.82], ["swinging", 0.83, 1.23],
      ["of", 1.255, 1.33], ["doors", 1.445, 2], ["or", 2.09, 2.24], ["other", 2.285, 2.48], ["free-hanging", 2.52, 3.12],
    ],
  },
  { line: QUESTION, fromSec: 3.135, toSec: 3.82, anchor: "starts", shiftSec: 0.075, drop: DROPS[0], gainDb: 0, words: [["objects", 3.145, 3.8]] },
  {
    line: ANSWER,
    fromSec: 0,
    toSec: 1.16,
    anchor: "ends",
    shiftSec: -0.045,
    drop: DROPS[1],
    gainDb: 1.5,
    words: [["some", 0.1, 0.29], ["felt", 0.32, 0.58], ["it", 0.62, 0.78], ["most", 0.84, 1.14]],
  },
  { line: ANSWER, fromSec: 1.16, toSec: 1.924, anchor: "starts", shiftSec: 0.03, drop: DROPS[1], gainDb: 1.5, words: [["did", 1.18, 1.3], ["not", 1.32, 1.9]] },
];

const startOf = (piece: Piece): number => {
  const touched = GRID.sec(at(piece.drop) - WAIT);
  return piece.anchor === "ends" ? touched + piece.shiftSec - (piece.toSec - piece.fromSec) : touched + piece.shiftSec;
};

export const voiceHits: Hit[] = PIECES.flatMap((piece) =>
  piece.words.map(([word, from]): Hit => ({ step: (startOf(piece) + from - piece.fromSec) / GRID.stepSec, vel: 0.9, tag: word, free: true })),
);

export const renderVoice = (grid: Grid): Stereo => {
  const out = stereo(grid.length);
  const breath = stereo(grid.length);
  for (const piece of PIECES) {
    const cut = (line: Stereo): Stereo => fade(slice(line, Math.round(piece.fromSec * SR), Math.round(piece.toSec * SR)), 0.004, 0.012);
    const start = grid.sample(0) + Math.round(startOf(piece) * SR);
    mixInto(out, cut(voiceLine(piece.line)), start, { gain: db(piece.gainDb) });
    mixInto(breath, cut(highpass(voiceLine("dry/" + piece.line), 4200, 24)), start, { gain: db(piece.gainDb + CONSONANT_DB) });
  }
  const spoken = compress(eq(out, [{ kind: "lowCut", hz: 170 }, { kind: "bell", hz: 2600, db: 2, q: 0.8 }]), {
    thresholdDb: -22,
    ratio: 3,
    attackMs: 6,
    releaseMs: 90,
    makeupDb: 5,
  });
  return sum(spoken, breath, scale(vault(spoken), db(-13)));
};

export const yielding = (audio: Stereo, grid: Grid, depthDb: number): Stereo => {
  const moves = PIECES.flatMap((piece): Move[] => {
    const from = startOf(piece) / GRID.stepSec;
    const to = from + (piece.toSec - piece.fromSec) / GRID.stepSec;
    return piece.anchor === "ends" ? [[from - 2, 0], [from, -depthDb], [to, -depthDb], [to + 1, 0]] : [];
  });
  const level = rideDb(grid, moves);
  const low = lowpass(audio, 650, 12);
  const apart = (whole: Float32Array, under: Float32Array): Float32Array =>
    whole.map((value, index) => under[index]! + (value - under[index]!) * level[index]!);
  return { left: apart(audio.left, low.left), right: apart(audio.right, low.right) };
};
