import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { hz, midi, normalize, SR, toStereo } from "../src/core.ts";
import { highpass, lowpass } from "../src/filter.ts";
import { varispeed } from "../src/sampler.ts";
import { writeWav } from "../src/wav.ts";

Object.assign(globalThis, { HTMLElement: class {}, customElements: { define() {}, get() {} } });
const { miniseed } = await import("seisplotjs");

const CENTERS: Record<string, string> = {
  earthscope: "https://service.earthscope.org",
  geofon: "https://geofon.gfz.de",
  resif: "https://ws.resif.fr",
  geonet: "https://service.geonet.org.nz",
  scedc: "https://service.scedc.caltech.edu",
  ncedc: "https://service.ncedc.org",
  ingv: "https://webservices.ingv.it",
};

const withSamples = async (buffer: ArrayBuffer): Promise<ArrayBuffer> => {
  const view = new DataView(buffer);
  const kept: Uint8Array<ArrayBuffer>[] = [];
  let start = 0;
  while (start + 48 <= buffer.byteLength) {
    const little = view.getUint16(start + 20) > 2100;
    const read = (offset: number): number => view.getUint16(start + offset, little);
    let size = 512;
    for (let blockette = read(46); blockette !== 0; blockette = read(blockette + 2)) {
      if (read(blockette) === 1000) size = 2 ** view.getUint8(start + blockette + 6);
    }
    if (read(30) > 0) kept.push(new Uint8Array(buffer, start, size));
    start += size;
  }
  return new Blob(kept).arrayBuffer();
};

const { values } = parseArgs({
  options: {
    center: { type: "string", default: "earthscope" },
    net: { type: "string" },
    sta: { type: "string" },
    loc: { type: "string", default: "" },
    cha: { type: "string", default: "BHZ" },
    start: { type: "string" },
    end: { type: "string" },
    speed: { type: "string" },
    note: { type: "string" },
    period: { type: "string" },
    low: { type: "string" },
    high: { type: "string" },
    out: { type: "string" },
  },
});

const need = (name: "net" | "sta" | "start" | "end" | "out"): string => {
  const value = values[name];
  if (value === undefined) throw new Error("--" + name + " を指定してください");
  return value;
};

const speed =
  values.speed !== undefined
    ? Number(values.speed)
    : values.note !== undefined && values.period !== undefined
      ? hz(midi(values.note)) * Number(values.period)
      : Number.NaN;
if (!Number.isFinite(speed)) throw new Error("--speed か、--note と --period を指定してください");

const base = CENTERS[values.center];
if (base === undefined) throw new Error("--center は " + Object.keys(CENTERS).join("、") + " から選びます");
const query = new URLSearchParams({
  net: need("net"),
  sta: need("sta"),
  ...(values.loc === "" ? {} : { loc: values.loc }),
  cha: values.cha,
  starttime: need("start"),
  endtime: need("end"),
});
const url = base + "/fdsnws/dataselect/1/query?" + query.toString();
const response = await fetch(url);
if (response.status === 204) throw new Error("この期間の記録がありません: " + url);
if (!response.ok) throw new Error(String(response.status) + " " + url + "\n" + (await response.text()).slice(0, 300));

const trace = miniseed.merge(miniseed.parseDataRecords(await withSamples(await response.arrayBuffer())));
if (!trace.isContiguous()) console.warn("記録に切れ目があります。前後をまっすぐつないで音にします");
const rate = trace.sampleRate;
const placeOf = (time: { toMillis(): number }): number => Math.round(((time.toMillis() - trace.startTime.toMillis()) / 1000) * rate);
const recorded = new Float32Array(placeOf(trace.endTime) + 1);
let filled = 0;
for (const segment of trace.segments) {
  const start = placeOf(segment.startTime);
  const before = recorded[filled - 1] ?? 0;
  for (let index = filled; index < start; index += 1) {
    recorded[index] = before + ((segment.y[0]! - before) * (index - filled + 1)) / (start - filled + 1);
  }
  recorded.set(segment.y, start);
  filled = start + segment.y.length;
}
const mean = recorded.reduce((total, value) => total + value, 0) / recorded.length;
const centered = recorded.map((value) => value - mean);

const played = rate * speed;
let audio = varispeed(centered, played / SR);
if (values.low !== undefined) audio = highpass(audio, Number(values.low) * speed, 24);
if (values.high !== undefined) audio = lowpass(audio, Number(values.high) * speed, 24);

const out = resolve(need("out"));
writeWav(out, toStereo(normalize(audio, -1)), 32);
writeFileSync(
  out.replace(/\.wav$/u, ".json"),
  JSON.stringify(
    {
      source: url,
      network: need("net"),
      station: need("sta"),
      channel: values.cha,
      start: String(trace.startTime),
      end: String(trace.endTime),
      recordedRate: rate,
      speed,
      octaves: Math.log2(speed),
    },
    null,
    2,
  ),
);
console.log(
  [
    out,
    (recorded.length / rate / 60).toFixed(1) + " 分の記録",
    speed.toFixed(1) + " 倍速（" + Math.log2(speed).toFixed(2) + " オクターブ上）",
    (audio.length / SR).toFixed(2) + " 秒",
    "上限 " + (Math.min(played, SR) / 2).toFixed(0) + " Hz",
  ].join("、"),
);
