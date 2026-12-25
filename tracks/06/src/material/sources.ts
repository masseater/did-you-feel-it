export type Source = { file: string; url: string; by: string; licence: string };

const VCSL = "https://raw.githubusercontent.com/sgossner/VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/";
const DOUBLE_BASS = "https://raw.githubusercontent.com/sfzinstruments/dsmolken.double-bass/c2985eb647109d2a8f30a70071e3e163339d7396/";
const RUSTY = "https://raw.githubusercontent.com/sfzinstruments/karoryfer.big-rusty-drums/f07ce00df34a46b6b08375be56fe116cf15782bc/";
const FRANKEN = "https://raw.githubusercontent.com/sfzinstruments/karoryfer.frankensnare/9151c2d79fcbb73c65d63f78918d4ba7abc91a81/";
const TUBA = "https://raw.githubusercontent.com/sfzinstruments/karoryfer.war-tuba/5b62dd6ef6b00281bb734769e44a63f5e013018a/";
const PMEL = "https://www.pmel.noaa.gov/acoustics/sounds/";

const from = (base: string, by: string, licence: string, files: Record<string, string>): Source[] =>
  Object.entries(files).map(([file, path]) => ({
    file,
    url: base + path.split("/").map(encodeURIComponent).join("/"),
    by,
    licence,
  }));

const freesound = (files: Record<string, readonly [id: number, user: number, by: string, licence: string]>): Source[] =>
  Object.entries(files).map(([file, [id, user, by, licence]]) => ({
    file,
    url: "https://cdn.freesound.org/previews/" + Math.floor(id / 1000) + "/" + id + "_" + user + "-hq.mp3",
    by: by + " (https://freesound.org/s/" + id + "/)",
    licence,
  }));

const seismogram = (network: string, station: string, location: string, channel: string, from: string, to: string): string =>
  "https://service.iris.edu/fdsnws/dataselect/1/query?net=" + network + "&sta=" + station + "&loc=" + location +
  "&cha=" + channel + "&starttime=" + from + "&endtime=" + to;

const quake = (name: string, from: string, to: string): Source[] =>
  [
    ["ALE", "Alert, Canada"],
    ["BFO", "Black Forest Observatory, Germany"],
  ].map(([station, place]) => ({
    file: "seismograms/" + name + "." + station + ".mseed",
    url: seismogram("II", station!, "00", "LHZ", from, to),
    by: "Global Seismographic Network II." + station + ", " + place + " (EarthScope)",
    licence: "open data",
  }));

export const SOURCES: readonly Source[] = [
  ...quake("september", "2023-09-16T00:00:00", "2023-09-27T00:00:00"),
  ...quake("october", "2023-10-11T00:00:00", "2023-10-18T00:00:00"),
  ...from(PMEL, "NOAA PMEL Acoustics Program", "public domain", {
    "iceberg/tremor.wav": "HarmonicTremor2006_215_09_20UsedOnBloopWebsite.wav",
  }),
  ...from(VCSL, "Versilian Community Sample Library", "CC0", {
    "kick/bass-drum-1.wav": "Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v7_rr1_Sum.wav",
    "kick/bass-drum-2.wav": "Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_v7_rr2_Sum.wav",
    "boom/bass-drum-ff.wav": "Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_hit_ff.wav",
    "snare/timpani.wav": "Membranophones/Struck Membranophones/Timpani 1/Hit/Timpani2_Hit_v4_rr1_Sum.wav",
    "snare/clap-1.wav": "Idiophones/Struck Idiophones/Claps/Clap_rr1.wav",
    "snare/clap-2.wav": "Idiophones/Struck Idiophones/Claps/Clap_rr3.wav",
    "snare/slapstick-1.wav": "Idiophones/Struck Idiophones/Slapstick/slapstick_rr1.wav",
    "shaker/down-1.wav": "Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_Down_rr1.wav",
    "shaker/down-2.wav": "Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_Down_rr2.wav",
    "shaker/up-1.wav": "Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_Up_rr1.wav",
    "shaker/up-2.wav": "Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_Up_rr2.wav",
    "nine/piano-low.wav": "Chordophones/Zithers/Grand Piano, Steinway B/NoSus/JHPiano_NoSus_Close_F#2_vl4_rr1.wav",
    "nine/piano-high.wav": "Chordophones/Zithers/Grand Piano, Steinway B/NoSus/JHPiano_NoSus_Close_F#3_vl4_rr1.wav",
    "nine/bell-soft.wav": "Idiophones/Struck Idiophones/Brake Drum/BrakeDrum2_Susp_v1_rr1_Mid.wav",
    "nine/bell-hard.wav": "Idiophones/Struck Idiophones/Brake Drum/BrakeDrum2_Susp_v2_rr1_Mid.wav",
    "air/bowed-iron.wav": "Idiophones/Struck Idiophones/Brake Drum/BrakeDrum1_Bowed_rr2_Mid.wav",
    "air/glass.wav": "Idiophones/Friction Idiophones/Wine Glasses/Sustains/Fast/glass2_F#4_Fast_1_Main.wav",
    "air/gong.wav": "Idiophones/Struck Idiophones/Gong 1/gong_f.wav",
    "water/drum-1.wav": "Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_1_Mid.wav",
    "water/drum-2.wav": "Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_2_Mid.wav",
    "water/drum-3.wav": "Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_3_Mid.wav",
  }),
  ...from(DOUBLE_BASS, "D. Smolken double bass", "CC0", {
    "nine/pluck.wav": "pizz/pizz_f2_fa.wav",
  }),
  ...from(RUSTY, "Karoryfer Big Rusty Drums", "CC0", {
    "kick/24-inch-1.flac": "Samples/kick_24/kick/kick/k_vl12_rr1.flac",
    "kick/24-inch-2.flac": "Samples/kick_24/kick/kick/k_vl11_rr1.flac",
    "hat/closed-3-1.flac": "Samples/hihat_14/cl/cl/ht_cl_vl3_rr1.flac",
    "hat/closed-3-2.flac": "Samples/hihat_14/cl/cl/ht_cl_vl3_rr2.flac",
    "hat/closed-4-1.flac": "Samples/hihat_14/cl/cl/ht_cl_vl4_rr1.flac",
    "hat/closed-4-2.flac": "Samples/hihat_14/cl/cl/ht_cl_vl4_rr2.flac",
    "hat/closed-4-3.flac": "Samples/hihat_14/cl/cl/ht_cl_vl4_rr3.flac",
    "hat/closed-6-1.flac": "Samples/hihat_14/cl/cl/ht_cl_vl6_rr1.flac",
    "hat/closed-6-2.flac": "Samples/hihat_14/cl/cl/ht_cl_vl6_rr2.flac",
    "hat/stack-1.flac": "Samples/stack_3_layer/ed/cl/st_ed_vl4_rr1.flac",
    "hat/stack-2.flac": "Samples/stack_3_layer/ed/cl/st_ed_vl4_rr2.flac",
    "hat/stack-loud.flac": "Samples/stack_3_layer/ed/cl/st_ed_vl6_rr1.flac",
  }),
  ...from(FRANKEN, "Karoryfer Frankensnare", "CC0", {
    "snare/rim-14-1.flac": "Samples/14a_rimshot/top/sr_vl3_rr1.flac",
    "snare/rim-14-2.flac": "Samples/14a_rimshot/top/sr_vl3_rr2.flac",
    "snare/rim-14-under.flac": "Samples/14a_rimshot/btm/sr_vl3_rr1.flac",
    "snare/rim-13.flac": "Samples/13b_rimshot/top/sn_vl6_rr1.flac",
    "snare/wires-16.flac": "Samples/16_basic/top/ss_vl7_rr1.flac",
    "snare/wires-16-under.flac": "Samples/16_basic/btm/ss_vl7_rr1.flac",
    "snare/deep-18.flac": "Samples/18_prep/top/sn_vl7_rr1.flac",
    "snare/ghost-1.flac": "Samples/14p_muted/top/sm_vl3_rr1.flac",
    "snare/ghost-2.flac": "Samples/14p_muted/top/sm_vl3_rr2.flac",
    "snare/ghost-3.flac": "Samples/14s_basic/top/sn_vl3_rr1.flac",
    "snare/ghost-4.flac": "Samples/14s_basic/top/sn_vl5_rr1.flac",
  }),
  ...from(TUBA, "Karoryfer War Tuba, played by Jakub Lewicki", "royalty-free", {
    "nine/tuba-f2.wav": "Samples/f1_ss_vl3_rr1_cnd.wav",
    "nine/tuba-f2-close.wav": "Samples/f1_ss_vl3_rr1_dyn.wav",
    "horn/tuba-roar-f1.wav": "Samples/f0_sc.wav",
  }),
  ...freesound({
    "horn/deep.mp3": [328541, 4519159, "Vendarro", "CC0"],
    "horn/princess.mp3": [636075, 3320549, "coalcon", "CC0"],
    "horn/close.mp3": [420716, 7849117, "tierrafilm", "CC0"],
    "ice/cracks.mp3": [168712, 853134, "karlis.stigis", "CC0"],
    "ice/slow-crack.mp3": [268862, 4205952, "PhilllChabbb", "CC0"],
    "ice/breaking.mp3": [268023, 2035780, "dheming", "CC BY 4.0"],
    "ice/calving.mp3": [271008, 4119059, "CCCanary", "CC0"],
    "ice/svalbard.mp3": [103116, 287621, "jeo", "CC BY 4.0"],
    "rock/slide.mp3": [438683, 2524442, "craigsmith", "CC0"],
    "rock/stones.mp3": [179365, 544580, "lolamadeus", "CC0"],
  }),
];
