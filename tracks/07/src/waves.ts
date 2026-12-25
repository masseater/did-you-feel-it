import {
  eq,
  fft,
  highpass,
  lowpass,
  normalize,
  readAudio,
  seconds,
  SR,
  tableFromHarmonics,
  toMono,
  type Wavetable,
} from "../../../common/src/index.ts";
import { RECORDS, SPEED, stationAt, type Station } from "./earth.ts";
import { once } from "./kit.ts";

export type Record = { station: Station; audio: Float32Array; first: number };

const HUMMING = new Map<string, number>([["116-II.MSEY_BHZ.wav", 1492]]);

const withoutHum = (audio: Float32Array, hz: number | undefined): Float32Array =>
  hz === undefined
    ? audio
    : eq(audio, [
        { kind: "bell", hz, db: -20, q: 30 },
        { kind: "bell", hz, db: -20, q: 30 },
      ]);

export const record = (degree: number): Record => {
  const station = stationAt(degree);
  return once("record/" + station.file, () => {
    const audio = withoutHum(toMono(readAudio(RECORDS + station.file)), HUMMING.get(station.file));
    return { station, audio, first: seconds(station.firstSec / SPEED) };
  });
};

const SIZE = 2048;

const spectrumOf = (degree: number, windowSec: number, whiten: number, tilt: number): ((harmonic: number) => readonly [number, number]) => {
  const { audio, first } = record(degree);
  const clean = highpass(lowpass(audio, 6000, 24), 24, 12);
  const span = seconds(windowSec);
  const start = first - seconds(0.002);
  const lap = Math.round(span * 0.3);
  const real = new Float64Array(SIZE);
  const imaginary = new Float64Array(SIZE);
  for (let index = 0; index < SIZE; index += 1) {
    const at = (index / SIZE) * span;
    const whole = Math.floor(at);
    const part = at - whole;
    const read = (offset: number): number => {
      const low = clean[start + whole + offset] ?? 0;
      const high = clean[start + whole + offset + 1] ?? 0;
      return low + (high - low) * part;
    };
    const mix = Math.min(1, at / lap);
    const blend = Math.sin((mix * Math.PI) / 2);
    real[index] = read(0) * blend + read(span) * Math.cos((mix * Math.PI) / 2);
  }
  fft(real, imaginary);
  const strongest = Array.from({ length: 200 }, (_, index) => Math.hypot(real[index + 1]!, imaginary[index + 1]!)).reduce(
    (high, value) => Math.max(high, value),
    1e-12,
  );
  return (harmonic) => {
    if (harmonic > 220) return [0, 0];
    const amplitude = Math.hypot(real[harmonic]!, imaginary[harmonic]!) / strongest;
    const phase = Math.atan2(imaginary[harmonic]!, real[harmonic]!) / (2 * Math.PI);
    return [amplitude ** (1 - whiten) * harmonic ** -tilt, phase + 0.25];
  };
};

export const quakeTable = (degrees: readonly number[], options: { windowSec?: number; whiten?: number; tilt?: number } = {}): Wavetable =>
  once(["table", degrees.join(","), JSON.stringify(options)].join("/"), () =>
    tableFromHarmonics(...degrees.map((degree) => spectrumOf(degree, options.windowSec ?? 0.05, options.whiten ?? 0.45, options.tilt ?? 0.35))),
  );

export const arrival = (degree: number, lengthSec: number, beforeSec = 0.002): Float32Array => {
  const { audio, first } = record(degree);
  const start = first - Math.round(beforeSec * SR);
  return audio.slice(Math.max(0, start), start + seconds(lengthSec));
};

export const noiseBefore = (degree: number): Float32Array => {
  const { audio, first } = record(degree);
  return normalize(audio.slice(0, Math.max(1, first - seconds(0.06))), 0);
};
