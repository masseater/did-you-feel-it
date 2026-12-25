export type Source = {
  id: string;
  repo: string;
  commit: string;
  license: string;
  about: string;
};

export const SOURCES = {
  kit: {
    id: "kit",
    repo: "sfzinstruments/virtuosity_drums",
    commit: "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc",
    license: "CC0-1.0",
    about: "Virtuosity Drums。ボストンの店で録ったジャズドラム。マイク6本",
  },
  vsco: {
    id: "vsco",
    repo: "sgossner/VSCO-2-CE",
    commit: "440300901dfe9275fd84e0b7763af1f8443ae62e",
    license: "CC0-1.0",
    about: "VSCO 2 Community Edition。B♭クラリネットの長い音と短い音",
  },
  vcsl: {
    id: "vcsl",
    repo: "sgossner/VCSL",
    commit: "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e",
    license: "CC0-1.0",
    about: "Versilian Community Sample Library。大太鼓、銅鑼、シンバル、オーシャンドラム",
  },
  hands: {
    id: "hands",
    repo: "Fhrozen/FSD50k",
    commit: "ccf1acaff12f3f4a4c10052dddafbb6d22152c9b",
    license: "重音とスラップは CC BY-NC 3.0、息は CC0-1.0",
    about: "Freesound の録音。insinger のクラリネットの重音とキーの音、loofa のバスクラリネットのスラップ、otherthings と mariiao2 の息",
  },
  breaks: {
    id: "breaks",
    repo: "yaxu/clean-breaks",
    commit: "df569e8de311c8f042f6e53f89d08c6162d32c9b",
    license: "既存曲の録音",
    about: "古典的なドラムブレイク集",
  },
} as const satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;
export type FileRef = { source: SourceId; path: string };

const span = (from: number, to: number, by = 1): number[] => {
  const out: number[] = [];
  for (let value = from; value <= to; value += by) out.push(value);
  return out;
};

export const MICS = ["kickmic", "snaremic", "oh", "mid", "room"] as const;
export type Mic = (typeof MICS)[number];

export type KitHit = { voice: string; name: string; level: number };

const rounds = (voice: string, folder: string, levels: readonly number[], count: number): KitHit[] =>
  levels.flatMap((level) =>
    span(1, count).map((round) => ({ voice, name: folder + "_vl" + String(level) + "_rr" + String(round), level })),
  );

const single = (voice: string, folder: string, levels: readonly number[]): KitHit[] =>
  levels.map((level) => ({ voice, name: folder + "_vl" + String(level), level }));

export const KIT: readonly KitHit[] = [
  ...rounds("kick", "kick_snon", [4], 4),
  ...single("snare", "snare_center", [27, 30, 33, 36]),
  ...single("rimshot", "snare_rimshot", [8, 10, 12]),
  ...single("ghost", "snare_offcenter", span(2, 18, 2)),
  ...single("stick", "snare_crossstick", [12, 16]),
  ...rounds("hat", "hh_closed", [1, 2, 3, 4], 4),
  ...rounds("half", "hh_half", [2, 3], 4),
  ...rounds("ride", "ride_ride", [1, 2, 3], 4),
  ...rounds("crash", "crash_crash", [3], 4),
];

export const kitPath = (hit: KitHit, mic: Mic): string =>
  "Samples/" + mic + "/" + hit.name.split("_")[0]! + "/" + mic + "_" + hit.name + ".flac";

const CLARINET = "Woodwinds/Clarinet/";
const longNotes = ["D2", "F2", "A#2", "D3", "F3", "A#3", "D4", "F4", "A#4", "D5"];
const shortNotes = ["D2", "F2", "A#2", "D3", "F3", "A#3", "D4", "F4", "A#4"];

export const HANDS = {
  multiphonic: { source: "hands", path: "clips/dev/25448.wav" },
  inhale: { source: "hands", path: "clips/dev/65621.wav" },
  running: { source: "hands", path: "clips/dev/238492.wav" },
  slap: { source: "hands", path: "clips/dev/23801.wav" },
} as const satisfies Record<string, FileRef>;

export const FILES: readonly FileRef[] = [
  ...Object.values(HANDS),
  ...KIT.flatMap((hit) => MICS.map((mic): FileRef => ({ source: "kit", path: kitPath(hit, mic) }))),
  ...longNotes.flatMap((note) =>
    [1, 2, 3].map((level): FileRef => ({ source: "vsco", path: CLARINET + "susLong/DCClar_susLong_" + note + "_v" + String(level) + "_rr1_sum.wav" })),
  ),
  ...shortNotes.flatMap((note) =>
    [1, 2, 3].flatMap((level) =>
      [1, 2].map((round): FileRef => ({
        source: "vsco",
        path: CLARINET + "stac/DCClar_stac_" + note + "_v" + String(level) + "_rr" + String(round) + "_sum.wav",
      })),
    ),
  ),
  ...[
    "Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_hit_ff",
    "Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_cresc_med",
    "Membranophones/Struck Membranophones/Bass Drum 3 - Legacy/bdrum_muted_fff_rr1",
    "Idiophones/Struck Idiophones/Gong 1/gong_fff",
    "Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_cresc_7.5s",
    "Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_2_Mid",
  ].map((name): FileRef => ({ source: "vcsl", path: name + ".wav" })),
  ...[
    "The_Winstons_-_Amen_Brother [2019-03-04 124550]",
    "Lyn_Collins_-_Think_(4) [2019-03-04 124551]",
    "James_Brown_-_Funky_Drummer_(2) [2019-03-04 124553]",
    "The_Bamboos_-_Eel_Oil [2019-03-04 124549]",
  ].map((name): FileRef => ({ source: "breaks", path: "sounds/" + name + ".wav" })),
];

export const urlOf = (file: FileRef): string => {
  const source = SOURCES[file.source];
  const path = file.path.split("/").map(encodeURIComponent).join("/");
  return file.source === "hands"
    ? "https://huggingface.co/datasets/" + source.repo + "/resolve/" + source.commit + "/" + path
    : "https://raw.githubusercontent.com/" + source.repo + "/" + source.commit + "/" + path;
};
