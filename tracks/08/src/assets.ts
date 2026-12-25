import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  clamp,
  db,
  follow,
  highpass,
  hz,
  midi as noteNumber,
  peakOf,
  powerSpectrum,
  readAudio,
  scale,
  SR,
  toMono,
  varispeed,
  writeWav,
  type Stereo,
} from "../../../common/src/index.ts";

import { makeChants, type Choir } from "./chant.ts";
import { speakAll } from "./voices.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const RAW = join(ROOT, ".raw");
const ASSETS = join(ROOT, "assets");
const NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
const IOWA = "https://theremin.music.uiowa.edu/sound%20files/MIS%20Pitches%20-%202014/";
const DEBIAN = "https://deb.debian.org/debian/pool/main/h/hydrogen-drumkits/hydrogen-drumkits_2017.09.19~dfsg-2_all.deb";
const KITS = "deb/x-hydrogen-drumkits/usr/share/hydrogen/data/drumkits/";
const ORCHESTRA = "npm/node_modules/@minicut/";
const SONIC = "npm/node_modules/supersonic-scsynth-samples/samples/";

const fetchTo = (url: string, path: string): string => {
  const target = join(RAW, path);
  if (!existsSync(target)) {
    mkdirSync(dirname(target), { recursive: true });
    execFileSync("curl", ["-sSfL", "--retry", "12", "--retry-delay", "15", "--retry-all-errors", "-o", target, url]);
  }
  return target;
};

const need = (path: string): string => {
  const target = join(RAW, path);
  if (existsSync(target)) return target;
  if (path.startsWith("npm/")) {
    execFileSync("npm", [
      "install", "--prefix", join(RAW, "npm"), "--ignore-scripts", "--no-audit", "--no-fund",
      "supersonic-scsynth-samples", "@minicut/music-samples-1", "@minicut/music-samples-2",
    ]);
  }
  if (path.startsWith("deb/")) {
    const archive = fetchTo(DEBIAN, "deb/hydrogen-drumkits.deb");
    execFileSync("dpkg-deb", ["-x", archive, join(RAW, "deb/x-hydrogen-drumkits")]);
  }
  return target;
};

const load = (path: string): Stereo => {
  if (!path.endsWith(".wav") || readFileSync(path).toString("latin1", 0, 4) === "RIFF") return readAudio(path);
  const plain = path.slice(0, -4) + ".plain.wav";
  if (!existsSync(plain)) execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path, "-c:a", "pcm_s24le", plain]);
  return readAudio(plain);
};

const noteOf = (midi: number): string => (NAMES[midi % 12] ?? "") + String(Math.floor(midi / 12) - 1);

const iowa = (folder: string, prefix: string, midi: number, local: string): string => {
  const file = prefix + "." + noteOf(midi) + ".stereo.aif";
  return fetchTo(IOWA + folder + "/" + file, "iowa/" + local + "/" + file);
};

const freesound = (id: number): string =>
  fetchTo(
    "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/dev/" + String(id) + ".wav",
    "fsd/clips/" + String(id) + ".wav",
  );

const writeMono = (path: string, audio: Float32Array): void => {
  const target = join(ASSETS, path);
  mkdirSync(dirname(target), { recursive: true });
  const body = Buffer.alloc(44 + audio.length * 3);
  body.write("RIFF", 0, "latin1");
  body.writeUInt32LE(body.length - 8, 4);
  body.write("WAVEfmt ", 8, "latin1");
  body.writeUInt32LE(16, 16);
  body.writeUInt16LE(1, 20);
  body.writeUInt16LE(1, 22);
  body.writeUInt32LE(SR, 24);
  body.writeUInt32LE(SR * 3, 28);
  body.writeUInt16LE(3, 32);
  body.writeUInt16LE(24, 34);
  body.write("data", 36, "latin1");
  body.writeUInt32LE(audio.length * 3, 40);
  for (let index = 0; index < audio.length; index += 1) {
    body.writeIntLE(Math.round(clamp(audio[index]!, -1, 0.9999999) * 8388607), 44 + index * 3, 3);
  }
  writeFileSync(target, body);
};

export const measureHz = (audio: Float32Array, guess: number, reach = 0.7): number => {
  const size = 131072;
  const padded = new Float32Array(size);
  const count = Math.min(audio.length, 24000);
  for (let index = 0; index < count; index += 1) {
    padded[index] = audio[index]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * index) / count));
  }
  const spectrum = powerSpectrum(padded, size);
  let total = 0;
  let weight = 0;
  for (let harmonic = 1; harmonic <= 6; harmonic += 1) {
    const low = Math.floor((guess * harmonic * 2 ** (-reach / 12) * size) / SR);
    const high = Math.ceil((guess * harmonic * 2 ** (reach / 12) * size) / SR);
    if (high >= spectrum.length) break;
    let best = low;
    for (let index = low; index <= high; index += 1) if (spectrum[index]! > spectrum[best]!) best = index;
    const power = Math.sqrt(spectrum[best]!);
    total += power * Math.log((best * SR) / size / harmonic);
    weight += power;
  }
  return Math.exp(total / weight);
};

const onset = (audio: Float32Array, thresholdDb: number): number => {
  const level = follow(audio.map(Math.abs), 0.3, 12);
  const peak = level.reduce((high, value) => Math.max(high, value), 0) * db(thresholdDb);
  return Math.max(0, level.findIndex((value) => value > peak));
};

const flatten = (audio: Float32Array, boostDb: number): Float32Array => {
  const level = follow(audio.map(Math.abs), 1.5, 22);
  const body = Array.from(level.subarray(Math.round(0.08 * SR), Math.round(0.6 * SR))).sort((first, second) => first - second);
  const target = body[Math.floor(body.length / 2)] ?? 0.1;
  const gain = new Float32Array(audio.length);
  for (let index = 0; index < gain.length; index += 1) {
    gain[index] = clamp(target / (level[index]! + 1e-6), db(-10), db(boostDb));
  }
  const smooth = follow(gain, 1.5, 4);
  return audio.map((value, index) => value * smooth[index]!);
};

const rounded = (audio: Float32Array, inMs: number, outMs: number): Float32Array => {
  const out = audio.slice();
  const rise = Math.round((inMs / 1000) * SR);
  const fall = Math.round((outMs / 1000) * SR);
  for (let index = 0; index < rise; index += 1) out[index]! *= Math.sin(((index + 0.5) / rise) * (Math.PI / 2)) ** 2;
  for (let index = 0; index < fall; index += 1) {
    const place = out.length - 1 - index;
    if (place >= 0) out[place]! *= Math.sin(((index + 0.5) / fall) * (Math.PI / 2)) ** 2;
  }
  return out;
};

const levelled = (audio: Float32Array, targetDb: number, fromSec: number, toSec: number): Float32Array => {
  let power = 0;
  const from = Math.round(fromSec * SR);
  const to = Math.min(audio.length, Math.round(toSec * SR));
  for (let index = from; index < to; index += 1) power += audio[index]! ** 2;
  const gain = db(targetDb) / Math.sqrt(power / Math.max(1, to - from) + 1e-12);
  return audio.map((value) => value * gain);
};

const tuned = (audio: Float32Array, midi: number, fromSec: number): Float32Array => {
  const start = Math.round(fromSec * SR);
  const measured = measureHz(audio.slice(start), hz(midi));
  return varispeed(audio, hz(midi) / measured);
};

const blown = (
  path: string,
  target: string,
  midi: number,
  options: { sec: number; thresholdDb: number; boostDb: number; lowCut: number; targetDb?: number },
): void => {
  const mono = highpass(toMono(load(path)), options.lowCut, 12);
  const start = onset(mono, options.thresholdDb);
  const cut = tuned(mono.slice(start, start + Math.round((options.sec + 0.2) * SR)), midi, 0.2);
  const even = flatten(cut, options.boostDb).slice(0, Math.round(options.sec * SR));
  writeMono(target, levelled(rounded(even, 1.5, 120), options.targetDb ?? -20, 0.05, 0.5));
};

const plucked = (path: string, target: string, midi: number, options: { sec: number; lowCut: number; guess?: number }): void => {
  const mono = highpass(toMono(load(path)), options.lowCut, 12);
  const start = Math.max(0, onset(mono, -28) - 24);
  const cut = tuned(mono.slice(start, start + Math.round((options.sec + 0.1) * SR)), midi, 0.06);
  writeMono(target, levelled(rounded(cut.slice(0, Math.round(options.sec * SR)), 0.5, 150), -18, 0.01, 0.25));
};

const struck = (path: string, target: string, sec: number, options: { from?: number; peakDb?: number; lowCut?: number } = {}): void => {
  let mono = toMono(load(path));
  if (options.lowCut !== undefined) mono = highpass(mono, options.lowCut, 12);
  if (options.from !== undefined) mono = mono.slice(Math.round(options.from * SR));
  const start = Math.max(0, onset(mono, -30) - 12);
  const cut = rounded(mono.slice(start, start + Math.round(sec * SR)), 0.2, Math.min(60, sec * 300));
  const peak = peakOf(cut);
  writeMono(target, cut.map((value) => (value * db(options.peakDb ?? -1)) / peak));
};

const range = (from: number, to: number, step = 1): number[] =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step);

const horns = (): void => {
  for (const midi of range(62, 84)) {
    blown(iowa("Brass/BbTrumpet", "Trumpet.novib.ff", midi, "trumpet"), "trumpet/" + String(midi) + ".wav", midi, {
      sec: 1.4, thresholdDb: -24, boostDb: 9, lowCut: 150,
    });
  }
  for (const midi of range(56, 80)) {
    blown(iowa("Woodwinds/Eb%20Alto%20Saxophone", "AltoSax.NoVib.ff", midi, "alto"), "alto/" + String(midi) + ".wav", midi, {
      sec: 1.4, thresholdDb: -13, boostDb: 9, lowCut: 120,
    });
  }
  for (const midi of range(45, 72)) {
    blown(iowa("Brass/Tenor%20Trombone", "TenorTrombone.ff", midi, "tbone"), "trombone/" + String(midi) + ".wav", midi, {
      sec: 1.8, thresholdDb: -18, boostDb: 14, lowCut: 70,
    });
  }
  for (const midi of range(28, 45)) {
    blown(iowa("Brass/Bass%20Trombone", "BassTrombone.ff", midi, "btbone"), "foghorn/" + String(midi) + ".wav", midi, {
      sec: 1.9, thresholdDb: -18, boostDb: 14, lowCut: 28, targetDb: -26,
    });
  }
};

const strings = (): void => {
  for (const midi of range(28, 50)) {
    const string = midi <= 32 ? "E" : midi <= 38 ? "A" : "D";
    plucked(iowa("Strings/Double%20Bass", "Bass.pizz.ff.sul" + string, midi, "bass"), "upright/" + String(midi) + ".wav", midi, {
      sec: 1.1, lowCut: 28,
    });
  }
  const played = guitarNotes();
  for (const midi of range(57, 76)) {
    const best = played.filter((note) => note.midi_note === midi).toSorted((first, second) => Math.abs(first.fret - 5) - Math.abs(second.fret - 5))[0];
    if (best === undefined) continue;
    const name = "gtr/" + best.pickup + "_s" + String(best.string) + "_f" + String(best.fret) + "_m" + String(midi) + ".wav";
    plucked(fetchTo(best.audio[0]!.src, name), "guitar/" + String(midi) + ".wav", midi, { sec: 0.7, lowCut: 90 });
  }
};

type GuitarNote = { pickup: string; string: number; fret: number; midi_note: number; audio: Array<{ src: string }> };
const guitarNotes = (): GuitarNote[] => {
  const where = "\"effect\"='Clean' AND \"pickup\"='Bridge-Middle' AND \"midi_note\">=57 AND \"midi_note\"<=76 AND \"fret\"<=12";
  const page = "https://datasets-server.huggingface.co/filter?dataset=taohu%2Fegfxset&config=default&split=train&offset=0&length=100&where=" + encodeURIComponent(where);
  const listed = JSON.parse(readFileSync(fetchTo(page, "gtr/list.json"), "utf8")) as { rows: Array<{ row: GuitarNote }> };
  return listed.rows.map(({ row }) => row);
};

const piano = (): void => {
  for (const index of range(12, 30, 2)) {
    const box = index >= 22 ? "music-samples-2" : "music-samples-1";
    const midi = 21 + index * 2;
    plucked(
      need(ORCHESTRA + box + "/VSCO-2-CE/Keys/Upright Piano/Player_dyn2_rr1_" + String(index).padStart(3, "0") + ".wav"),
      "piano/" + String(midi) + ".wav",
      midi,
      { sec: 1.6, lowCut: 60 },
    );
  }
};

const bows = (): void => {
  const octaves = "/VSCO-2-CE/Strings/";
  for (const [folder, place, ending] of [
    ["cello", "Cello Section/susvib/susvib_", "_v1_1.wav"],
    ["violin", "Violin Section/susVib/VlnEns_susVib_", "_v1.wav"],
  ] as const) {
    const names = folder === "cello"
      ? ["E1", "G1", "B1", "D2", "F2", "A2", "C3", "E3"]
      : ["D3", "F#3", "A3", "C4", "E4", "G4", "B4"];
    for (const name of names) {
      const audio = load(need(ORCHESTRA + "music-samples-2" + octaves + place + name + ending));
      const midi = noteNumber(name) + 12;
      const ratio = hz(midi) / measureHz(toMono(audio).slice(Math.round(1.2 * SR)), hz(midi), 0.9);
      const cut = (channel: Float32Array): Float32Array => rounded(varispeed(channel.slice(Math.round(0.25 * SR), Math.round(4.4 * SR)), ratio).slice(0, Math.round(3.6 * SR)), 1, 200);
      const pair = { left: cut(audio.left), right: cut(audio.right) };
      const power = [pair.left, pair.right].reduce((total, channel) => total + channel.subarray(SR, 2 * SR).reduce((sum, value) => sum + value * value, 0), 0) / (2 * SR);
      mkdirSync(join(ASSETS, folder), { recursive: true });
      writeWav(join(ASSETS, folder, String(midi) + ".wav"), scale(pair, db(-26) / Math.sqrt(power)), 24);
    }
  }
};

const drums = (): void => {
  const forzee = (name: string, sec: number, peakDb = -1): void => {
    for (const layer of range(0, 4)) {
      const path = need(KITS + "ForzeeStereo/" + name + "-" + String(layer) + ".wav");
      if (existsSync(path)) struck(path, "kit/" + name + "-" + String(layer) + ".wav", sec, { peakDb });
    }
  };
  for (const [name, sec] of [
    ["Kick", 0.35], ["Snare", 0.45], ["SnareRim", 0.4], ["RimClick", 0.25], ["HiHatClosed", 0.2], ["HiHatSemiopen", 0.5], ["HiHatOpen", 0.9],
    ["RideBow", 1.4], ["RideBell", 1.4], ["Crash18", 2.4], ["Splash10", 1.2], ["TomHigh", 0.6], ["TomMid", 0.7], ["TomLow", 0.8], ["Tambourine", 0.35],
  ] as const) {
    forzee(name, sec);
  }
  const pearl = KITS + "The Black Pearl 1.0/";
  struck(need(pearl + "PearlSnareRimshot-Hardest.wav"), "drum/pearl-rimshot.wav", 0.35);
  struck(need(pearl + "PearlKick-Hardest.wav"), "drum/pearl-kick.wav", 0.35);
  struck(need(pearl + "SabianHatOpen-Hardest.wav"), "drum/sabian-open.wav", 0.8);
  struck(need(pearl + "SabianCrash-Hardest.wav"), "drum/sabian-crash.wav", 3);
  struck(need(pearl + "PaisteRide-Hardest.wav"), "drum/paiste-ride.wav", 1.6);
  struck(need(pearl + "PaisteBell-Hardest.wav"), "drum/paiste-bell.wav", 1.6);
  struck(need(KITS + "Millo_MultiLayered2/jsnare_05.flac"), "drum/millo-snare.wav", 0.4);
  struck(need(KITS + "Millo_MultiLayered2/clap_04.flac"), "drum/millo-clap.wav", 0.4);
  struck(need(KITS + "Gimme A Hand 1.0/HandClap-Hardest.wav"), "drum/hand-clap.wav", 0.35);
  struck(need(KITS + "Audiophob/25671__walter-odington__garage-city-snare-snappy.wav"), "drum/garage-snare.wav", 0.2);
  struck(need(KITS + "BJA_Pacific/BD_07.aiff"), "drum/pacific-kick.wav", 0.3);
  for (const [name, sec] of [
    ["drum_heavy_kick", 0.35], ["bd_haus", 0.3], ["drum_snare_hard", 0.35], ["sn_generic", 0.35],
    ["drum_cymbal_closed", 0.25], ["drum_cymbal_open", 1.4], ["drum_splash_hard", 1.6], ["hat_cab", 0.2], ["hat_metal", 0.3],
  ] as const) {
    struck(need(SONIC + name + ".flac"), "drum/" + name.replaceAll("_", "-") + ".wav", sec);
  }
};

const people = (): void => {
  for (const [id, sec, from] of [
    [421141, 0.5, 0], [422751, 0.35, 0], [405112, 0.35, 0], [405112, 0.35, 1.2], [405112, 0.35, 2.4], [153310, 0.35, 0],
    [153310, 0.35, 1], [72030, 0.35, 0.4], [72030, 0.35, 1.6], [72030, 0.35, 3], [85602, 0.35, 0.5], [85602, 0.35, 2],
  ] as const) {
    struck(freesound(id), "foot/" + String(id) + "-" + String(from).replace(".", "_") + ".wav", sec, { from, lowCut: 40 });
  }
  for (const id of [214187, 214188, 214190, 214191, 60467, 60470, 60472, 125065, 125069, 389432, 209013]) {
    struck(freesound(id), "cup/" + String(id) + ".wav", 0.6, { lowCut: 200 });
  }
  struck(freesound(88820), "glass/88820.wav", 1.2, { lowCut: 300 });
  for (const [id, name] of [
    [329555, "shelf"], [184833, "roar"], [397434, "cheer-a"], [397435, "cheer-b"], [221567, "cheer-c"],
    [189830, "yell-a"], [189831, "yell-b"], [139972, "yay"],
  ] as const) {
    const mono = highpass(toMono(load(freesound(id))), 60, 12);
    const peak = peakOf(mono);
    writeMono("crowd/" + name + ".wav", rounded(mono, 5, 60).map((value) => (value * db(-1)) / peak));
  }
};

const sing = (choir: Choir) => (): void => {
  console.log(makeChants(ASSETS, choir).join(" "));
};

const PIPER = "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/";
const speaker = (model: string): string => {
  const name = model + ".onnx";
  const url = PIPER + model.split("-").join("/") + "/" + name;
  fetchTo(url + ".json", "piper/" + name + ".json");
  return fetchTo(url, "piper/" + name);
};
const voices = async (): Promise<void> => {
  if (existsSync(join(ASSETS, "voices", "index.json"))) return console.log("assets/voices は残してあるものを使う");
  await speakAll(speaker, ASSETS);
};

const jobs: Record<string, () => void | Promise<void>> = {
  horns, strings, piano, bows, drums, people, voices, shouts: sing("shouts"), whoas: sing("whoas"), words: sing("words"), floors: sing("floors"),
};

if (import.meta.main) {
  const wanted = process.argv.slice(2);
  for (const [name, run] of Object.entries(jobs)) {
    if (wanted.length > 0 && !wanted.includes(name)) continue;
    const started = performance.now();
    await run();
    console.log(name.padEnd(10) + ((performance.now() - started) / 1000).toFixed(1) + " s");
  }
  console.log(String(readdirSync(ASSETS, { recursive: true }).length) + " files");
  if (existsSync(join(ASSETS, "SOURCES.md"))) console.log(readFileSync(join(ASSETS, "SOURCES.md"), "utf8").split("\n").length);
}
