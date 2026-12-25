import { fft, hann, readAudio, SR } from "../../../../common/src/index.ts";

const SIZE = 16384;
const window = hann(SIZE);

export const CENTERS = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const decode = (path: string): { l: Float32Array; r: Float32Array } => {
  const { left, right } = readAudio(path);
  return { l: left, r: right };
};

export const bands = (left: Float32Array, right: Float32Array): { level: number[]; width: number[] } => {
  const middle = new Float64Array(SIZE / 2);
  const side = new Float64Array(SIZE / 2);
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  let frames = 0;
  for (let from = 0; from + SIZE <= left.length; from += SIZE / 2) {
    for (let index = 0; index < SIZE; index += 1) {
      real[index] = ((left[from + index]! + right[from + index]!) / 2) * window[index]!;
      imaginary[index] = ((left[from + index]! - right[from + index]!) / 2) * window[index]!;
    }
    fft(real, imaginary);
    for (let bin = 1; bin < SIZE / 2; bin += 1) {
      const mirror = SIZE - bin;
      middle[bin]! += ((real[bin]! + real[mirror]!) / 2) ** 2 + ((imaginary[bin]! - imaginary[mirror]!) / 2) ** 2;
      side[bin]! += ((imaginary[bin]! + imaginary[mirror]!) / 2) ** 2 + ((real[mirror]! - real[bin]!) / 2) ** 2;
    }
    frames += 1;
  }
  const sums = CENTERS.map((center) => {
    const low = Math.max(1, Math.ceil((center / Math.SQRT2) * (SIZE / SR)));
    const high = Math.min(SIZE / 2 - 1, Math.floor(center * Math.SQRT2 * (SIZE / SR)));
    let inside = 0;
    let across = 0;
    for (let bin = low; bin <= high; bin += 1) {
      inside += middle[bin]!;
      across += side[bin]!;
    }
    return { inside: inside / frames, across: across / frames };
  });
  const total = sums.reduce((sum, { inside, across }) => sum + inside + across, 0);
  return {
    level: sums.map(({ inside, across }) => 10 * Math.log10((inside + across) / total)),
    width: sums.map(({ inside, across }) => 10 * Math.log10((across + 1e-20) / (inside + 1e-20))),
  };
};
