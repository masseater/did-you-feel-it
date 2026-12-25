import { readdirSync } from "node:fs";
import { join } from "node:path";
import { buildBank, type Group } from "./build-bank.ts";
import { execFileSync } from "node:child_process";

const [, , raw, assets, only] = process.argv;
if (raw === undefined || assets === undefined) throw new Error("素材のフォルダと assets のフォルダを渡してください");
const gh = (path: string): string => join(raw, "gh", path);
const list = (path: string): string[] => readdirSync(path).filter((name) => /\.(wav|flac)$/iu.test(name)).toSorted();

const kit = (): Group[] => {
  const groups: Group[] = [];
  const unruly = gh("karoryfer.unruly-drums/Samples/k20");
  for (const vl of [5, 6, 7, 8]) {
    for (const rr of [1, 2, 3, 4]) {
      const file = (mic: string): string => join(unruly, mic, "rr" + rr, "kick_dirty_vl" + vl + "_rr" + rr + ".flac");
      groups.push({
        ref: file("in"),
        entries: [
          { key: "kick/a/in/" + vl + "/" + rr, file: file("in"), sec: 0.5 },
          { key: "kick/a/oh/" + vl + "/" + rr, file: file("oh"), sec: 0.5 },
        ],
      });
    }
  }
  const virtuosity = gh("virtuosity_drums/Samples");
  for (const vl of [2, 3, 4]) {
    for (const rr of [1, 2, 3, 4]) {
      const file = (mic: string): string => join(virtuosity, mic, "kick", mic + "_kick_snoff_vl" + vl + "_rr" + rr + ".flac");
      groups.push({
        ref: file("kickmic"),
        entries: ["kickmic", "room"].map((mic) => ({ key: "kick/b/" + mic + "/" + vl + "/" + rr, file: file(mic), sec: 0.7 })),
      });
    }
  }
  const naked = gh("WilkinsonAudio.NakedDrums/Wilkinson Audio/Naked Drums/Samples");
  const words = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const seconds = (file: string): number =>
    Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }));
  const files = list(naked).filter((name) => name.includes("_Black_D2_50_"));
  const timed = files.map((name) => ({ name, sec: seconds(join(naked, name)) }));
  for (const [kind, length] of [["fat", 2.4], ["rim", 1.41]] as const) {
    words.slice(0, 8).forEach((word, index) => {
      const find = (mic: string): string => {
        const found = timed.find(({ name, sec }) => name.replace(/^-/u, "").startsWith(mic + "_Black_D2_50_" + word + "-") && Math.abs(sec - length) < 0.05);
        if (found === undefined) throw new Error("見つかりません: " + mic + " " + word + " " + kind);
        return join(naked, found.name);
      };
      groups.push({
        ref: find("TopOne"),
        entries: ["TopOne", "Bottom", "OH", "FarRooms", "CloseRoom"].map((mic) => ({
          key: "snare/" + kind + "/" + mic + "/" + (index + 1),
          file: find(mic),
          sec: mic === "FarRooms" ? 1.1 : 0.7,
        })),
      });
    });
  }
  for (const [name, folder, count, sec] of [
    ["center", "snare_center", 36, 0.5],
    ["off", "snare_offcenter", 36, 0.5],
    ["stick", "snare_crossstick", 16, 0.4],
    ["flam", "snare_flam", 12, 0.6],
  ] as const) {
    for (let vl = 1; vl <= count; vl += 1) {
      const file = (mic: string): string => join(virtuosity, mic, "snare", mic + "_" + folder + "_vl" + vl + ".flac");
      groups.push({
        ref: file("snaremic"),
        entries: ["snaremic", "oh", "room"].map((mic) => ({ key: "snare/" + name + "/" + mic + "/" + vl, file: file(mic), sec: mic === "room" ? sec + 0.4 : sec })),
      });
    }
  }
  for (const [name, layers, rounds, sec] of [
    ["closed", 4, 4, 0.35],
    ["open", 4, 3, 1.2],
  ] as const) {
    for (let vl = 1; vl <= layers; vl += 1) {
      for (let rr = 1; rr <= rounds; rr += 1) {
        const file = (mic: string): string => join(virtuosity, mic, "hh", mic + "_hh_" + name + "_vl" + vl + "_rr" + rr + ".flac");
        groups.push({ ref: file("oh"), entries: ["oh", "snaremic"].map((mic) => ({ key: "hat/" + name + "/" + mic + "/" + vl + "/" + rr, file: file(mic), sec })) });
      }
    }
  }
  for (const [name, folder, layers, rounds, sec] of [
    ["ride", "ride_ride", 3, 4, 2.5],
    ["bell", "ride_bell", 3, 3, 2.5],
  ] as const) {
    for (let vl = 1; vl <= layers; vl += 1) {
      for (let rr = 1; rr <= rounds; rr += 1) {
        const file = join(virtuosity, "oh", "ride", "oh_" + folder + "_vl" + vl + "_rr" + rr + ".flac");
        groups.push({ ref: file, entries: [{ key: "ride/" + name + "/" + vl + "/" + rr, file, sec }] });
      }
    }
  }
  for (const name of ["crash", "sizzle"]) {
    for (const vl of [2, 3]) {
      for (let rr = 1; rr <= 4; rr += 1) {
        const file = join(virtuosity, "oh", "crash", "oh_crash_" + name + "_vl" + vl + "_rr" + rr + ".flac");
        groups.push({ ref: file, entries: [{ key: "crash/" + name + "/" + vl + "/" + rr, file, sec: 5 }] });
      }
    }
  }
  for (const tom of ["htom", "ltom"]) {
    for (let vl = 5; vl <= 16; vl += 1) {
      const file = (mic: string): string => join(virtuosity, mic, tom, mic + "_" + tom + "_center_vl" + vl + ".flac");
      groups.push({ ref: file("mid"), entries: ["mid", "oh", "room"].map((mic) => ({ key: tom + "/" + mic + "/" + vl, file: file(mic), sec: 0.9 })) });
    }
  }
  return groups;
};

const hats = (): Group[] => {
  const folder = gh("Karoryfer.TheHatWithThePhat/Samples/closed");
  return list(folder)
    .filter((name) => /_bow_vl[2-5]_/u.test(name))
    .map((name) => {
      const [, vl, rr, down] = /_bow_vl(\d)_rr(\d+)(_down)?/u.exec(name)!;
      const file = join(folder, name);
      return { ref: file, entries: [{ key: ["phat/closed/bow", down === undefined ? "up" : "down", vl, rr].join("/"), file, sec: 0.35 }] };
    });
};

const perc = (): Group[] => {
  const groups: Group[] = [];
  const add = (key: string, file: string, sec: number): void => {
    groups.push({ ref: file, entries: [{ key, file, sec }] });
  };
  const close = gh("virtuosity_drums/Samples/perc/close");
  const counted = new Map<string, number>();
  const next = (key: string): string => {
    const count = (counted.get(key) ?? 0) + 1;
    counted.set(key, count);
    return key + "/" + count;
  };
  for (const [folder, pattern, sec] of [
    ["claves", /^(Claves1_Hit)_v(\d)_rr/u, 0.35],
    ["cabasa", /^(Cabasa\d_Rub)_v(\d)_rr/u, 0.35],
  ] as const) {
    for (const name of list(join(close, folder))) {
      const found = pattern.exec(name);
      if (found === null) continue;
      add(next(folder + "/tone/" + found[2]!.padStart(3, "0")), join(close, folder, name), sec);
    }
  }
  for (const name of list(join(close, "shaker"))) add(next("shaker/large/" + (name.includes("1D") || name.includes("D_") ? "down" : "up")), join(close, "shaker", name), 0.4);
  const swirly = gh("karoryfer.swirly-drums/Samples");
  for (const drum of ["djembe", "darbouka"]) {
    for (let vl = 3; vl <= 12; vl += 1) {
      for (let rr = 1; rr <= 4; rr += 1) add([drum, vl, rr].join("/"), join(swirly, drum, drum + "_vl" + vl + "_rr" + rr + ".wav"), 0.8);
    }
  }
  const phu = gh("karoryfer.gogodze-phu-vol-i/Samples/bobobo");
  for (const drum of ["bass", "tenor_l", "tenor_l2", "tenor_s", "tenor_s2", "treble_s", "treble_s2"]) {
    for (let vl = 1; vl <= 4; vl += 1) {
      for (let rr = 1; rr <= 4; rr += 1) add(["bobobo", drum, vl, rr].join("/"), join(phu, "bobobo_" + drum + "_vl" + vl + "_rr" + rr + ".wav"), 0.7);
    }
  }
  const struck = gh("VCSL/Idiophones/Struck Idiophones");
  for (const folder of ["Claves", "Claves/Legacy", "Woodblock", "Slapstick"]) {
    for (const name of list(join(struck, folder))) add("wood/" + name.replace(/\.wav$/u, ""), join(struck, folder, name), 0.35);
  }
  const body = gh("body_percussion/Samples/body");
  for (const name of list(body)) {
    const found = /^(handclap|halfstomp_l|halfstomp_r|stomp_l|stomp_r|fingerclap)_vl(\d)_rr(\d)/u.exec(name);
    if (found !== null) add(["body", found[1], found[2], found[3]].join("/"), join(body, name), 0.5);
  }
  return groups;
};

for (const name of ["kick", "snare", "hat", "ride", "crash", "tom"]) {
  if (only !== undefined && only !== name) continue;
  await buildBank(name, assets, kit().filter((group) => group.entries[0]!.key.startsWith(name === "tom" ? "" : name + "/") && (name !== "tom" || /^[hl]tom\//u.test(group.entries[0]!.key))));
}
if (only === undefined || only === "hats") await buildBank("hats", assets, hats());
if (only === undefined || only === "perc") await buildBank("perc", assets, perc());
