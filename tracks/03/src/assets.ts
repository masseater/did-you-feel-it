import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { sample, type Stereo } from "../../../common/src/index.ts";

export const SOURCES = {
  virtuosity: {
    repository: "sfzinstruments/virtuosity_drums",
    commit: "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc",
  },
  franken: {
    repository: "sfzinstruments/karoryfer.frankensnare",
    commit: "9151c2d79fcbb73c65d63f78918d4ba7abc91a81",
  },
  unruly: {
    repository: "sfzinstruments/karoryfer.unruly-drums",
    commit: "9bf75c2a1392f190cd1c264645653629f0b3a097",
  },
  vcsl: {
    repository: "sgossner/VCSL",
    commit: "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e",
  },
  vsco: {
    repository: "sgossner/VSCO-2-CE",
    commit: "440300901dfe9275fd84e0b7763af1f8443ae62e",
  },
} as const;

type Source = keyof typeof SOURCES;
export type Asset =
  | { from: Source; path: string }
  | { url: string; inside?: string; path: string };

const kit = (path: string): Asset => ({ from: "virtuosity", path: "Samples/" + path });
const snare = (path: string): Asset => ({ from: "franken", path: "Samples/" + path });
const old = (path: string): Asset => ({ from: "unruly", path: "Samples/k20/" + path });
const struck = (path: string): Asset => ({ from: "vcsl", path: "Idiophones/Struck Idiophones/" + path });
const oddity = (path: string): Asset => ({ from: "vsco", path: "Miscellania Raw/Misc 1/" + path });
const radio = (file: string, inside?: string): Asset => ({
  url: "https://space.physics.uiowa.edu/plasma-wave/mcgreevy/" + file,
  path: inside ?? file,
  ...(inside === undefined ? {} : { inside }),
});

export const ASSETS: Record<string, Asset> = {
  "kick/ring": kit("kickmic/kick/kickmic_kick_snoff_vl4_rr1.flac"),
  "kick/room": kit("oh/kick/oh_kick_snoff_vl4_rr1.flac"),
  "kick/slap": old("in/rr1/kick_dirtiest_vl8_rr1.flac"),
  "kick/front": old("out/rr1/kick_dirtiest_vl8_rr1.flac"),
  "snare/fat": snare("13b_basic/top/sn_vl6_rr1.flac"),
  "snare/fat-low": snare("13b_basic/btm/sn_vl6_rr1.flac"),
  "snare/rim": snare("13b_rimshot/top/sn_vl6_rr1.flac"),
  "snare/bright-low": snare("14a_basic/btm/sn_vl9_rr1.flac"),
  "snare/bright-room": snare("14a_basic/oh/sn_vl9_rr1.flac"),
  "snare/kit": kit("mid/snare/mid_snare_rimshot_vl12.flac"),
  "snare/kit-room": kit("oh/snare/oh_snare_rimshot_vl12.flac"),
  "ghost/a": kit("mid/snare/mid_snare_center_vl9.flac"),
  "ghost/b": kit("mid/snare/mid_snare_center_vl12.flac"),
  "ghost/c": kit("mid/snare/mid_snare_center_vl16.flac"),
  "stick/a": kit("mid/snare/mid_snare_crossstick_vl16.flac"),
  "hat/a": kit("mid/hh/mid_hh_closed_vl4_rr1.flac"),
  "hat/b": kit("mid/hh/mid_hh_closed_vl4_rr2.flac"),
  "hat/c": kit("mid/hh/mid_hh_closed_vl4_rr3.flac"),
  "hat/d": kit("mid/hh/mid_hh_closed_vl4_rr4.flac"),
  "hat/soft-a": kit("mid/hh/mid_hh_closed_vl3_rr1.flac"),
  "hat/soft-b": kit("mid/hh/mid_hh_closed_vl3_rr2.flac"),
  "hat/open": kit("mid/hh/mid_hh_half_vl4_rr2.flac"),
  "hat/wide": kit("oh/hh/oh_hh_half_vl4_rr2.flac"),
  "ride/a": kit("mid/ride/mid_ride_ride_vl3_rr1.flac"),
  "ride/b": kit("mid/ride/mid_ride_ride_vl3_rr2.flac"),
  "ride/c": kit("mid/ride/mid_ride_ride_vl3_rr3.flac"),
  "crash/a": kit("oh/crash/oh_crash_crash_vl3_rr1.flac"),
  "crash/b": kit("oh/crash/oh_crash_crash_vl3_rr2.flac"),
  "clap/a": struck("Claps/Clap_rr1.wav"),
  "metal/anvil": struck("Anvil/Anvil_Hit1_v3_rr1_Mid.wav"),
  "metal/brake": struck("Brake Drum/BrakeDrum1_Hammer_v3_rr1_Mid.wav"),
  "metal/brake-low": struck("Brake Drum/BrakeDrum2_Hammer3_v3_rr1_Mid.wav"),
  "metal/bowed": struck("Brake Drum/BrakeDrum1_Bowed_rr2_Mid.wav"),
  "metal/slap": struck("Slapstick/slapstick_rr1.wav"),
  "gong/full": struck("Gong 1/gong_fff.wav"),
  "gong/scrape": struck("Gong 1/gong_scrape_mf.wav"),
  "scrap/a": oddity("metal_hit1.wav"),
  "scrap/b": oddity("metal_hit5.wav"),
  "scrap/c": oddity("metal_hit7.wav"),
  "scrap/d": oddity("metal_hit10.wav"),
  "scrap/e": oddity("metal_hit2.wav"),
  "zap/a": oddity("zap3.wav"),
  "zap/b": oddity("zap7.wav"),
  "glass/a": oddity("glass_break2.wav"),
  "radio/hooks": radio("hooks.zip", "hooks.wav"),
  "radio/whistler": radio("vlf2.zip", "nvwh_hq.wav"),
  "radio/chorus": radio("30a1652.wav"),
  "earth/bk": {
    url: "https://service.ncedc.org/fdsnws/dataselect/1/query?net=BK&sta=PKD,SAO&loc=--&cha=BT1,BT2&starttime=2004-12-27T20:50:00&endtime=2004-12-27T22:20:00",
    path: "bk.mseed",
  },
};

const FOLDER = fileURLToPath(new URL("../assets/", import.meta.url));

export const assetPath = (name: string): string => FOLDER + name + extname(ASSETS[name]?.path ?? ".wav");

export const asset = (name: string): Stereo => sample(assetPath(name));

export const memo = <T>(make: () => T): (() => T) => {
  let kept: { value: T } | undefined;
  return () => (kept ??= { value: make() }).value;
};
