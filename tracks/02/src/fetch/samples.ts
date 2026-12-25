import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SAMPLES = fileURLToPath(new URL("../../samples/", import.meta.url));

const SOURCES = {
  virtuosity: { repo: "sfzinstruments/virtuosity_drums", commit: "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc", licence: "CC0 1.0" },
  vcsl: { repo: "sgossner/VCSL", commit: "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e", licence: "CC0 1.0" },
  vsco: { repo: "sgossner/VSCO-2-CE", commit: "440300901dfe9275fd84e0b7763af1f8443ae62e", licence: "CC0 1.0" },
  dirt: { repo: "tidalcycles/Dirt-Samples", commit: "c74fc80f8db8038f6a33648ffef5ac00a07ad402", licence: "記載なし（出どころ混在）" },
  sonicpi: { repo: "sonic-pi-net/sonic-pi", commit: "68a38d07b8bd7e261e05649228f365635641b55c", licence: "CC0 1.0" },
} as const;

type Source = keyof typeof SOURCES;

const FILES: ReadonlyArray<readonly [name: string, source: Source, path: string]> = [
  ["hit/frame-drum.wav", "vcsl", "Membranophones/Struck Membranophones/Frame Drum/HDrumL_HitMuted_v3_rr1_Sum.wav"],
  ["hit/frame-drum-open.wav", "vcsl", "Membranophones/Struck Membranophones/Frame Drum/HDrumL_Hit_v3_rr2_Sum.wav"],
  ["hit/stone.flac", "sonicpi", "etc/samples/perc_impact2.flac"],
  ["hit/impact.flac", "sonicpi", "etc/samples/perc_impact1.flac"],
  ["hit/boom.flac", "sonicpi", "etc/samples/misc_cineboom.flac"],
  ["kick/acoustic.flac", "virtuosity", "Samples/kickmic/kick/kickmic_kick_snoff_vl4_rr1.flac"],
  ["kick/808.wav", "dirt", "808bd/BD0010.WAV"],
  ["kick/909.wav", "dirt", "bd/BTAAAD0.wav"],
  ["snare/center-1.flac", "virtuosity", "Samples/oh/snare/oh_snare_center_vl34.flac"],
  ["snare/center-2.flac", "virtuosity", "Samples/oh/snare/oh_snare_center_vl35.flac"],
  ["snare/center-3.flac", "virtuosity", "Samples/oh/snare/oh_snare_center_vl36.flac"],
  ["snare/close-1.flac", "virtuosity", "Samples/snaremic/snare/snaremic_snare_center_vl34.flac"],
  ["snare/close-2.flac", "virtuosity", "Samples/snaremic/snare/snaremic_snare_center_vl35.flac"],
  ["snare/close-3.flac", "virtuosity", "Samples/snaremic/snare/snaremic_snare_center_vl36.flac"],
  ["snare/909.wav", "dirt", "sn/ST7T3S7.wav"],
  ["snare/dolf.flac", "sonicpi", "etc/samples/sn_dolf.flac"],
  ["snare/clap-1.wav", "dirt", "realclaps/1.wav"],
  ["snare/clap-3.wav", "dirt", "realclaps/3.wav"],
  ["ghost/1.flac", "virtuosity", "Samples/snaremic/snare/snaremic_snare_center_vl14.flac"],
  ["ghost/2.flac", "virtuosity", "Samples/snaremic/snare/snaremic_snare_center_vl15.flac"],
  ["ghost/3.flac", "virtuosity", "Samples/snaremic/snare/snaremic_snare_center_vl16.flac"],
  ["ghost/4.flac", "virtuosity", "Samples/snaremic/snare/snaremic_snare_center_vl17.flac"],
  ["hat/closed-1.flac", "virtuosity", "Samples/oh/hh/oh_hh_closed_vl4_rr1.flac"],
  ["hat/closed-2.flac", "virtuosity", "Samples/oh/hh/oh_hh_closed_vl4_rr2.flac"],
  ["hat/closed-3.flac", "virtuosity", "Samples/oh/hh/oh_hh_closed_vl4_rr4.flac"],
  ["hat/909.wav", "dirt", "hc/HHCD0.wav"],
  ["hat/open-909.wav", "dirt", "ho/HHOD4.wav"],
  ["hat/open.flac", "virtuosity", "Samples/oh/hh/oh_hh_open_vl4_rr1.flac"],
  ["ride/909.wav", "dirt", "cr/RIDED0.wav"],
  ["ride/bell.flac", "virtuosity", "Samples/oh/ride/oh_ride_bell_vl3_rr1.flac"],
  ["ride/bow-1.flac", "virtuosity", "Samples/oh/ride/oh_ride_ride_vl3_rr1.flac"],
  ["ride/bow-2.flac", "virtuosity", "Samples/oh/ride/oh_ride_ride_vl3_rr2.flac"],
  ["crash/909.wav", "dirt", "cc/CSHD0.wav"],
  ["crash/1.flac", "virtuosity", "Samples/oh/crash/oh_crash_crash_vl3_rr1.flac"],
  ["crash/2.flac", "virtuosity", "Samples/oh/crash/oh_crash_crash_vl3_rr3.flac"],
  ["break/amen.flac", "sonicpi", "etc/samples/loop_amen_full.flac"],
  ["strings/cello-B1.wav", "vsco", "Strings/Cello Section/susvib/susvib_B1_v1_1.wav"],
  ["strings/cello-D2.wav", "vsco", "Strings/Cello Section/susvib/susvib_D2_v1_1.wav"],
  ["strings/cello-F2.wav", "vsco", "Strings/Cello Section/susvib/susvib_F2_v1_1.wav"],
  ["strings/cello-A2.wav", "vsco", "Strings/Cello Section/susvib/susvib_A2_v1_1.wav"],
  ["strings/cello-C3.wav", "vsco", "Strings/Cello Section/susvib/susvib_C3_v1_1.wav"],
  ["strings/cello-E3.wav", "vsco", "Strings/Cello Section/susvib/susvib_E3_v1_1.wav"],
  ["strings/viola-E2.wav", "vsco", "Strings/Viola Section/susvib/ViolaEns_susvib_E2_v1_1.wav"],
  ["strings/viola-G2.wav", "vsco", "Strings/Viola Section/susvib/ViolaEns_susvib_G2_v1_1.wav"],
  ["strings/viola-B2.wav", "vsco", "Strings/Viola Section/susvib/ViolaEns_susvib_B2_v1_1.wav"],
  ["strings/viola-D3.wav", "vsco", "Strings/Viola Section/susvib/ViolaEns_susvib_D3_v1_1.wav"],
  ["strings/viola-F3.wav", "vsco", "Strings/Viola Section/susvib/ViolaEns_susvib_F3_v1_1.wav"],
  ["strings/viola-A3.wav", "vsco", "Strings/Viola Section/susvib/ViolaEns_susvib_A3_v1_1.wav"],
  ["strings/violin-B2.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_B2_v1.wav"],
  ["strings/violin-D3.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_D3_v1.wav"],
  ["strings/violin-Fs3.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_F#3_v1.wav"],
  ["strings/violin-A3.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_A3_v1.wav"],
  ["strings/violin-C4.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_C4_v1.wav"],
  ["strings/violin-E4.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_E4_v1.wav"],
  ["strings/violin-G4.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_G4_v1.wav"],
  ["strings/violin-B4.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_B4_v1.wav"],
  ["strings/violin-D5.wav", "vsco", "Strings/Violin Section/susVib/VlnEns_susVib_D5_v1.wav"],
  ["keys/C3-pp.wav", "vsco", "Keys/Upright Nr1/UR1_C3_pp_RR1.wav"],
  ["keys/C3-mf.wav", "vsco", "Keys/Upright Nr1/UR1_C3_mf_RR1.wav"],
  ["keys/G3-pp.wav", "vsco", "Keys/Upright Nr1/UR1_G3_pp_RR1.wav"],
  ["keys/G3-mf.wav", "vsco", "Keys/Upright Nr1/UR1_G3_mf_RR1.wav"],
  ["keys/C4-pp.wav", "vsco", "Keys/Upright Nr1/UR1_C4_pp_RR1.wav"],
  ["keys/C4-mf.wav", "vsco", "Keys/Upright Nr1/UR1_C4_mf_RR1.wav"],
  ["keys/G4-pp.wav", "vsco", "Keys/Upright Nr1/UR1_G4_pp_RR1.wav"],
  ["keys/G4-mf.wav", "vsco", "Keys/Upright Nr1/UR1_G4_mf_RR1.wav"],
  ["keys/C5-pp.wav", "vsco", "Keys/Upright Nr1/UR1_C5_pp_RR1.wav"],
  ["keys/C5-mf.wav", "vsco", "Keys/Upright Nr1/UR1_C5_mf_RR1.wav"],
  ["keys/G5-pp.wav", "vsco", "Keys/Upright Nr1/UR1_G5_pp_RR1.wav"],
  ["keys/G5-mf.wav", "vsco", "Keys/Upright Nr1/UR1_G5_mf_RR1.wav"],
];

for (const [name, source, path] of FILES) {
  const target = SAMPLES + name;
  if (existsSync(target)) continue;
  const { repo, commit } = SOURCES[source];
  const url = "https://raw.githubusercontent.com/" + repo + "/" + commit + "/" + path.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(url);
  if (!response.ok) throw new Error("取れません: " + String(response.status) + " " + url);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  console.log(name);
}
const list = FILES.map(([name, source, path]) => {
  const { repo, commit, licence } = SOURCES[source];
  return { name, from: "https://github.com/" + repo + "/blob/" + commit + "/" + path, licence };
});
writeFileSync(SAMPLES + "sources.json", JSON.stringify(list, null, 2));
