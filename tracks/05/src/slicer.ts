import { at, db, mixInto, slice, SR, stereo, varispeed, type Grid, type Hit, type Stereo } from "../../../common/src/index.ts";

export type Drum = "kick" | "snare" | "ghost" | "ride" | "crash";
export type Mark = { slot: number; drum: Drum; vel: number };

export type Break = {
  audio: Stereo;
  step: number;
  marks: readonly Mark[];
};

export type Cut = {
  at: number;
  len: number;
  slot: number;
  pitch: number;
  repeat: number;
  rise: number;
  fall: number;
  stretch: number;
  gate: number;
  db: number;
  backward: boolean;
};

const PRE = Math.round(0.008 * SR);
const FADE = Math.round(0.003 * SR);
const HEAD = Math.round(0.004 * SR);
const APART = Math.round(0.001 * SR);

const plain = (atStep: number, len: number, slot: number): Cut => ({
  at: atStep,
  len,
  slot,
  pitch: 0,
  repeat: 1,
  rise: 0,
  fall: 0,
  stretch: 1,
  gate: 1,
  db: 0,
  backward: false,
});

const slotOf = (name: string): number => {
  const bar = "ABCD".indexOf(name.charAt(0));
  const step = Number.parseInt(name.charAt(1), 16);
  if (bar < 0 || !Number.isInteger(step)) throw new Error("切り口として読めません: " + name);
  return bar * 16 + step;
};

const readToken = (token: string, atStep: number, len: number): Cut | { rest: number } => {
  const rest = token.startsWith(".");
  const cut = plain(atStep, len, rest ? 0 : slotOf(token));
  let cursor = rest ? 1 : 2;
  while (cursor < token.length) {
    const operator = token.charAt(cursor);
    cursor += 1;
    let digits = "";
    while (cursor < token.length && "0123456789.-".includes(token.charAt(cursor))) {
      digits += token.charAt(cursor);
      cursor += 1;
    }
    const value = Number(digits);
    if (operator === "*") cut.len = value;
    else if (operator === "^") cut.pitch = value;
    else if (operator === "/") cut.repeat = value;
    else if (operator === "+") cut.rise = value;
    else if (operator === "<") cut.fall = value;
    else if (operator === "~") cut.stretch = value;
    else if (operator === "'") cut.gate = value;
    else if (operator === "@") cut.db = value;
    else if (operator === "!") cut.backward = true;
    else throw new Error("切り方として読めません: " + token);
  }
  return rest ? { rest: cut.len } : cut;
};

export const bar = (index: number, tokens: string, len: number, options: { from?: number } = {}): Cut[] => {
  const cuts: Cut[] = [];
  let step = options.from ?? 0;
  for (const token of tokens.split(" ").filter((item) => item !== "" && item !== "|")) {
    const cut = readToken(token, at(index, step), len);
    if ("rest" in cut) {
      step += cut.rest;
    } else {
      cuts.push(cut);
      step += cut.len;
    }
  }
  if (Math.abs(step - 16) > 1e-6) throw new Error(String(index) + " 小節目が " + String(step) + " 歩です: " + tokens);
  return cuts;
};

const shaped = (audio: Stereo, gateLength: number): Stereo => {
  const length = audio.left.length;
  const end = Math.min(length, gateLength);
  const apply = (channel: Float32Array): Float32Array => {
    const out = new Float32Array(end);
    for (let index = 0; index < end; index += 1) {
      const rise = Math.min(1, index / FADE);
      const drop = Math.min(1, (end - index) / FADE);
      out[index] = channel[index]! * rise * drop;
    }
    return out;
  };
  return { left: apply(audio.left), right: apply(audio.right) };
};

const offsetOf = (source: Break, mark: Mark, cut: Cut, rate: number): number => {
  const slots = source.audio.left.length / source.step;
  return ((((mark.slot - cut.slot) % slots) + slots) % slots) / rate;
};

const rateOf = (cut: Cut, turn: number): number => 2 ** ((cut.pitch + cut.rise * turn) / 12) / cut.stretch;

const beforeNextHead = (source: Break, cut: Cut, turn: number, size: number): number => {
  const next = source.marks.map((mark) => offsetOf(source, mark, cut, rateOf(cut, turn))).filter((offset) => offset >= size * cut.gate - 1e-6);
  return PRE + Math.round(Math.min(...next) * source.step) - HEAD - APART;
};

const readPiece = (source: Break, slot: number, length: number, cut: Cut, pitch: number): Stereo => {
  const rate = 2 ** (pitch / 12);
  const total = source.audio.left.length;
  const start = slot * source.step - PRE * rate;
  const wanted = Math.ceil((length * rate) / cut.stretch) + 64;
  const take = (channel: Float32Array): Float32Array => {
    const out = new Float32Array(wanted);
    const from = Math.round(start);
    for (let index = 0; index < wanted; index += 1) out[index] = channel[(((from + index) % total) + total) % total]!;
    return out;
  };
  let piece: Stereo = { left: take(source.audio.left), right: take(source.audio.right) };
  if (cut.stretch !== 1) piece = cycle(piece, cut.stretch, Math.ceil(length * rate) + 32);
  if (rate !== 1) piece = varispeed(piece, rate);
  piece = slice(piece, 0, length);
  if (cut.backward) {
    piece = { left: piece.left.reverse(), right: piece.right.reverse() };
  }
  return piece;
};

const cycle = (source: Stereo, factor: number, frames: number): Stereo => {
  const window = Math.round(0.034 * SR);
  const overlap = Math.round(0.006 * SR);
  const out = stereo(frames);
  for (let start = 0; start < frames; start += window) {
    const from = Math.round(start / factor);
    for (let index = 0; index < window + overlap; index += 1) {
      const target = start + index;
      const read = from + index;
      if (target >= frames || read >= source.left.length) break;
      const gain = index < overlap && start > 0 ? index / overlap : index >= window ? 1 - (index - window) / overlap : 1;
      out.left[target]! += source.left[read]! * gain;
      out.right[target]! += source.right[read]! * gain;
    }
  }
  return out;
};

export const renderCuts = (grid: Grid, source: Break, cuts: readonly Cut[]): Stereo => {
  const out = stereo(grid.length);
  for (const cut of cuts) {
    const size = cut.len / cut.repeat;
    for (let turn = 0; turn < cut.repeat; turn += 1) {
      const start = grid.sample(cut.at + turn * size);
      const frames = grid.sample(cut.at + (turn + 1) * size) - start;
      const whole = frames + FADE;
      const length = Math.min(whole, beforeNextHead(source, cut, turn, size));
      const piece = readPiece(source, cut.slot, length, cut, cut.pitch + cut.rise * turn);
      const audible = Math.min(length, Math.max(FADE * 2, Math.round(frames * cut.gate) + FADE));
      mixInto(out, shaped(piece, audible), start - PRE + (cut.backward ? whole - length : 0), { gain: db(cut.db + cut.fall * turn) });
    }
  }
  return out;
};

export const hitsOf = (source: Break, cuts: readonly Cut[], drum: Drum): Hit[] => {
  const found: Hit[] = [];
  for (const cut of cuts) {
    if (cut.backward) continue;
    const size = cut.len / cut.repeat;
    for (let turn = 0; turn < cut.repeat; turn += 1) {
      const rate = rateOf(cut, turn);
      for (const mark of source.marks) {
        if (mark.drum !== drum) continue;
        const offset = offsetOf(source, mark, cut, rate);
        if (offset >= size * cut.gate - 1e-6) continue;
        const step = cut.at + turn * size + offset;
        const loose = offset > 0 && rate !== 1;
        found.push({
          step,
          vel: Math.min(1, mark.vel * 10 ** ((cut.db + cut.fall * turn) / 40)),
          ...(loose ? { free: true } : {}),
        });
      }
    }
  }
  return found.toSorted((first, second) => first.step - second.step);
};
