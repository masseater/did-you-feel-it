import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export type Trace = { start: number; rate: number; samples: Float32Array; gaps: number };

const HOST = "https://service.earthscope.org/fdsnws/dataselect/1/query";

export type Request = {
  net: string;
  sta: string;
  loc: string;
  cha: string;
  from: string;
  to: string;
};

const field = (line: string): readonly [string, string] | undefined => {
  if (!line.startsWith("# ")) return undefined;
  const colon = line.indexOf(":");
  return colon < 0 ? undefined : [line.slice(2, colon).trim(), line.slice(colon + 1).trim()];
};

export const parseGeoCsv = (text: string, from: string, to: string): Trace => {
  const start = Date.parse(from + "Z");
  let rate = 1;
  let cursor = 0;
  let out = new Float32Array(0);
  const seen: Array<[number, number]> = [];
  const total = (sampleRate: number): number => Math.round(((Date.parse(to + "Z") - start) / 1000) * sampleRate);
  for (const line of text.split("\n")) {
    const pair = field(line);
    if (pair !== undefined) {
      const [name, value] = pair;
      if (name === "sample_rate_hz") {
        rate = Number(value);
        if (out.length === 0) out = new Float32Array(total(rate)).fill(Number.NaN);
      }
      if (name === "start_time") {
        cursor = Math.round(((Date.parse(value) - start) / 1000) * rate);
        seen.push([cursor, cursor]);
      }
      continue;
    }
    if (line === "" || line === "Sample") continue;
    if (cursor >= 0 && cursor < out.length) out[cursor] = Number(line);
    cursor += 1;
    const last = seen.at(-1);
    if (last !== undefined) last[1] = cursor;
  }
  let gaps = 0;
  let before = -1;
  for (let index = 0; index < out.length; index += 1) {
    if (Number.isNaN(out[index]!)) continue;
    if (index - before > 1) {
      const left = before >= 0 ? out[before]! : out[index]!;
      const right = out[index]!;
      for (let hole = before + 1; hole < index; hole += 1) {
        out[hole] = left + ((right - left) * (hole - before)) / (index - before);
        gaps += 1;
      }
    }
    before = index;
  }
  if (before >= 0) for (let hole = before + 1; hole < out.length; hole += 1) out[hole] = out[before]!;
  return { start, rate, samples: out, gaps };
};

export const fetchTrace = async (request: Request, cachePath: string): Promise<Trace> => {
  if (!existsSync(cachePath)) {
    const url = new URL(HOST);
    url.search = new URLSearchParams({
      net: request.net,
      sta: request.sta,
      loc: request.loc,
      cha: request.cha,
      starttime: request.from,
      endtime: request.to,
      format: "geocsv.slist",
    }).toString();
    const response = await fetch(url);
    if (response.status !== 200) throw new Error(String(response.status) + " " + url.href);
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, await response.text());
  }
  return parseGeoCsv(readFileSync(cachePath, "utf8"), request.from, request.to);
};
