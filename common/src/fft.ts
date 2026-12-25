type Plan = { cos: Float64Array; sin: Float64Array; order: Uint32Array };

const plans = new Map<number, Plan>();

const planFor = (size: number): Plan => {
  const known = plans.get(size);
  if (known !== undefined) return known;
  if (size < 2 || (size & (size - 1)) !== 0) throw new Error("FFT の長さは2の累乗にします: " + String(size));
  const cos = new Float64Array(size / 2);
  const sin = new Float64Array(size / 2);
  for (let index = 0; index < size / 2; index += 1) {
    cos[index] = Math.cos((2 * Math.PI * index) / size);
    sin[index] = Math.sin((2 * Math.PI * index) / size);
  }
  const bits = Math.log2(size);
  const order = new Uint32Array(size);
  for (let index = 0; index < size; index += 1) {
    order[index] = (order[index >> 1]! >> 1) | ((index & 1) << (bits - 1));
  }
  const plan = { cos, sin, order };
  plans.set(size, plan);
  return plan;
};

export const fft = (real: Float64Array, imaginary: Float64Array, inverse = false): void => {
  const size = real.length;
  const { cos, sin, order } = planFor(size);
  for (let index = 0; index < size; index += 1) {
    const other = order[index]!;
    if (other > index) {
      const swapReal = real[index]!;
      real[index] = real[other]!;
      real[other] = swapReal;
      const swapImaginary = imaginary[index]!;
      imaginary[index] = imaginary[other]!;
      imaginary[other] = swapImaginary;
    }
  }
  const direction = inverse ? 1 : -1;
  for (let span = 1; span < size; span <<= 1) {
    const stride = size / (span * 2);
    for (let start = 0; start < size; start += span * 2) {
      for (let offset = 0; offset < span; offset += 1) {
        const twiddleReal = cos[offset * stride]!;
        const twiddleImaginary = direction * sin[offset * stride]!;
        const upper = start + offset;
        const lower = upper + span;
        const lowerReal = real[lower]!;
        const lowerImaginary = imaginary[lower]!;
        const turnedReal = lowerReal * twiddleReal - lowerImaginary * twiddleImaginary;
        const turnedImaginary = lowerReal * twiddleImaginary + lowerImaginary * twiddleReal;
        real[lower] = real[upper]! - turnedReal;
        imaginary[lower] = imaginary[upper]! - turnedImaginary;
        real[upper]! += turnedReal;
        imaginary[upper]! += turnedImaginary;
      }
    }
  }
  if (inverse) {
    for (let index = 0; index < size; index += 1) {
      real[index]! /= size;
      imaginary[index]! /= size;
    }
  }
};

export const hann = (size: number): Float64Array => {
  const window = new Float64Array(size);
  for (let index = 0; index < size; index += 1) window[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size);
  return window;
};

export const powerSpectrum = (signal: Float32Array, size = 16384, from = 0, to = signal.length): Float64Array => {
  const window = hann(size);
  const total = new Float64Array(size / 2 + 1);
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  let frames = 0;
  for (let start = from; start + size <= to || frames === 0; start += size / 2) {
    for (let index = 0; index < size; index += 1) {
      real[index] = (signal[start + index] ?? 0) * window[index]!;
      imaginary[index] = 0;
    }
    fft(real, imaginary);
    for (let index = 0; index <= size / 2; index += 1) {
      total[index]! += real[index]! ** 2 + imaginary[index]! ** 2;
    }
    frames += 1;
  }
  const scaleBy = 1 / (frames * size * size * 0.375 * 0.5);
  for (let index = 0; index < total.length; index += 1) total[index]! *= scaleBy;
  return total;
};

export const convolve = (signal: Float32Array, response: Float32Array): Float32Array => {
  const size = 2 ** Math.ceil(Math.log2(Math.max(response.length * 2, 8192)));
  const block = size - response.length + 1;
  const responseReal = new Float64Array(size);
  const responseImaginary = new Float64Array(size);
  responseReal.set(response);
  fft(responseReal, responseImaginary);
  const out = new Float32Array(signal.length + response.length - 1);
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  for (let start = 0; start < signal.length; start += block * 2) {
    real.fill(0);
    imaginary.fill(0);
    for (let index = 0; index < block; index += 1) {
      real[index] = signal[start + index] ?? 0;
      imaginary[index] = signal[start + block + index] ?? 0;
    }
    fft(real, imaginary);
    for (let index = 0; index < size; index += 1) {
      const signalReal = real[index]!;
      const signalImaginary = imaginary[index]!;
      real[index] = signalReal * responseReal[index]! - signalImaginary * responseImaginary[index]!;
      imaginary[index] = signalReal * responseImaginary[index]! + signalImaginary * responseReal[index]!;
    }
    fft(real, imaginary, true);
    for (let index = 0; index < size; index += 1) {
      const first = start + index;
      const second = start + block + index;
      if (first < out.length) out[first]! += real[index]!;
      if (second < out.length) out[second]! += imaginary[index]!;
    }
  }
  return out;
};
