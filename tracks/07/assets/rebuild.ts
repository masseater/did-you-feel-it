import { execFile } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import { readWav, SR } from "../../../common/src/index.ts";
import { SPEED } from "../src/earth.ts";

type Sample = { name: string; url: string };

type Recording = {
  file: string;
  center: string;
  station: string;
  location: string;
  channel: string;
  start: string;
  end: string;
  rate: number;
};

const HERE = import.meta.dirname;
const FETCH = join(HERE, "../../../common/seismic/fetch.ts");
const VCSL = "https://github.com/sgossner/VCSL";
const VCSL_COMMIT = "c1ea7bcc";

const run = promisify(execFile);
const listed = <T>(path: string): T[] => JSON.parse(readFileSync(join(HERE, path), "utf8")) as T[];

const patiently = async <T>(work: () => Promise<T>, pausesSec: readonly number[] = [2, 5, 15, 60]): Promise<T> => {
  try {
    return await work();
  } catch (cause) {
    const [pause, ...later] = pausesSec;
    if (pause === undefined) throw cause;
    await wait(pause * 1000);
    return patiently(work, later);
  }
};

const inLanes = async <T>(items: readonly T[], lanes: number, work: (item: T) => Promise<void>): Promise<void> => {
  const waiting = [...items];
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) await work(item);
    }),
  );
};

const leveled = (wave: Float32Array): Float64Array => {
  const middle = (wave.length - 1) / 2;
  const mean = wave.reduce((total, value) => total + value, 0) / wave.length;
  const lean = wave.reduce((total, value, index) => total + (index - middle) * (value - mean), 0);
  const slope = lean / ((wave.length * (wave.length ** 2 - 1)) / 12);
  const flat = Float64Array.from(wave, (value, index) => value - mean - slope * (index - middle));
  const peak = flat.reduce((high, value) => Math.max(high, Math.abs(value)), 0);
  return flat.map((value) => (value / peak) * 0.98);
};

const writeMono = (path: string, wave: Float64Array, sampleRate: number): void => {
  const file = Buffer.alloc(44 + wave.length * 3);
  file.write("RIFF", 0, "latin1");
  file.writeUInt32LE(file.length - 8, 4);
  file.write("WAVEfmt ", 8, "latin1");
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(sampleRate, 24);
  file.writeUInt32LE(sampleRate * 3, 28);
  file.writeUInt16LE(3, 32);
  file.writeUInt16LE(24, 34);
  file.write("data", 36, "latin1");
  file.writeUInt32LE(wave.length * 3, 40);
  wave.forEach((value, index) => file.writeIntLE(Math.round(value * 8388607), 44 + index * 3, 3));
  writeFileSync(path, file);
};

const samples = async (place: string, work: string): Promise<number> => {
  const wanted = listed<Sample>("samples/sources.json").filter(({ name }) => !existsSync(join(place, name + ".wav")));
  const packed = wanted.filter(({ url }) => url.startsWith(VCSL));
  const loose = wanted.filter(({ url }) => !url.startsWith(VCSL));
  await inLanes(loose, 6, ({ name, url }) =>
    patiently(async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status) + " " + url);
      writeFileSync(join(place, name + ".wav"), Buffer.from(await response.arrayBuffer()));
    }),
  );
  if (packed.length === 0) return wanted.length;
  const pack = join(work, "vcsl");
  const inPack = ({ url }: Sample): string => decodeURIComponent(url.split("/raw/" + VCSL_COMMIT + "/")[1] ?? "");
  await run("git", ["clone", "--filter=blob:none", "--no-checkout", VCSL, pack]);
  await run("git", ["-C", pack, "checkout", VCSL_COMMIT, "--", ...packed.map(inPack)]);
  for (const one of packed) copyFileSync(join(pack, inPack(one)), join(place, one.name + ".wav"));
  return wanted.length;
};

const records = async (place: string, work: string): Promise<number> => {
  const wanted = listed<Recording>("records/records.json").filter(({ file }) => !existsSync(join(place, file)));
  await inLanes(wanted, 6, async ({ file, center, station, location, channel, start, end, rate }) => {
    const [network, name] = station.split(".");
    const raw = join(work, file);
    await patiently(() =>
      run("node", [
        FETCH,
        "--center=" + center,
        "--net=" + network,
        "--sta=" + name,
        "--loc=" + (location === "" ? "--" : location),
        "--cha=" + channel,
        "--start=" + start,
        "--end=" + end,
        "--speed=" + String(SR / rate),
        "--out=" + raw,
      ]),
    );
    writeMono(join(place, file), leveled(readWav(raw).left), Math.round(rate * SPEED));
  });
  return wanted.length;
};

const out = resolve(process.argv[2] ?? HERE);
const work = mkdtempSync(join(tmpdir(), "p-prime-"));
try {
  for (const [folder, name, rebuild] of [["samples", "サンプル", samples], ["records", "地震の記録", records]] as const) {
    const place = join(out, folder);
    mkdirSync(place, { recursive: true });
    console.log(name + " " + String(await rebuild(place, work)) + " 本");
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
