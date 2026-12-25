import { each, lowpass, type Stereo } from "../../../common/src/index.ts";

const EDGES = [3000, 7000] as const;

const split = (audio: Float32Array): Float32Array[] => {
  const out: Float32Array[] = [];
  let rest = audio;
  for (const edge of EDGES) {
    const low = lowpass(rest, edge, 12);
    out.push(low);
    rest = rest.map((value, index) => value - low[index]!);
  }
  return [...out, rest];
};

const leaning = (middle: Float32Array, side: Float32Array): number => {
  let cross = 0;
  let power = 1e-12;
  for (let index = 0; index < middle.length; index += 1) {
    cross += middle[index]! * side[index]!;
    power += middle[index]! ** 2;
  }
  return cross / power;
};

export const sides = ({ left, right }: Stereo): Stereo => {
  const middle = left.map((value, index) => 0.5 * (value + right[index]!));
  const side = left.map((value, index) => 0.5 * (value - right[index]!));
  const apart = split(side);
  const out = side.slice();
  split(middle).forEach((band, part) => {
    const lean = leaning(band, apart[part]!);
    for (let index = 0; index < out.length; index += 1) out[index]! -= lean * band[index]!;
  });
  return { left: out, right: out.map((value) => -value) };
};

export const above = (audio: Stereo, frequency: number, level: Float32Array): Stereo =>
  each(audio, (channel) => {
    const low = lowpass(channel, frequency, 12);
    return channel.map((value, index) => low[index]! + (value - low[index]!) * level[index]!);
  });
