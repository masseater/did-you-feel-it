import { clip, compress, cored, curve, db, drive, eq, fade, highpass, lowpass, normalize, pitched, scale, SR, stereo, mixInto, sum, transient, width, type Stereo } from "../../../common/src/index.ts";
import { cut, levelGain, type BankName } from "./bank.ts";
import { attackSec, remember, struck } from "./players.ts";
import { quakeNote } from "./quake.ts";

type Layer = { audio: Stereo; gain: number; delaySec?: number };

export const stack = (seconds: number, layers: readonly Layer[]): Stereo => {
  const out = stereo(Math.round(seconds * SR));
  for (const layer of layers) mixInto(out, layer.audio, (layer.delaySec ?? 0) * SR, { gain: layer.gain });
  return out;
};

const take = (bank: BankName, key: string, levelDb: number, semitones = 0, windowSec = 0.012): Layer => ({
  audio: pitched(cut(bank, key), semitones),
  gain: levelGain(bank, key, levelDb, windowSec),
});

export const snapped = (layer: Layer, keepSec = 0.001): Layer => {
  const from = Math.max(0, Math.round((attackSec(layer.audio) - keepSec) * SR));
  return { ...layer, audio: fade({ left: layer.audio.left.slice(from), right: layer.audio.right.slice(from) }, 0.0006, 0) };
};

const shape = (layer: Layer, change: (audio: Stereo) => Stereo): Layer => ({ ...layer, audio: change(layer.audio) });

const rounds = <T>(count: number, make: (index: number) => T): ((index: number) => T) => {
  const made = remember((id) => make(Number(id)));
  return (index) => made(String(index % count));
};

export const kickSound = rounds(4, (index) => {
  const take4 = (index % 4) + 1;
  const body = shape(take("kick", "kick/b/kickmic/4/" + String(take4), -13, 5.6), (audio) => fade(lowpass(audio, 900, 12), 0, 0.12));
  const shell = shape(take("kick", "kick/a/in/8/" + String(take4), -8, 2), (audio) => highpass(audio, 60, 12));
  const air = shape(take("kick", "kick/a/oh/8/" + String(take4), -15, 2), (audio) => highpass(audio, 150, 12));
  const room = shape(take("kick", "kick/b/room/4/" + String(take4), -21, 5.6), (audio) => highpass(audio, 180, 12));
  const click = shape(take("snare", "snare/stick/snaremic/" + String(13 + (index % 3)), -21), (audio) => fade(highpass(audio, 2600, 24), 0, 0.3));
  const thump = { audio: quakeNote(34, 0.11, { attackSec: 0.002, releaseSec: 0.07 }), gain: db(-21) };
  const whole = stack(0.34, [snapped(body), snapped(shell), snapped(air, 0.003), snapped(room, 0.004), snapped(click, 0.0004), thump]);
  const toned = eq(whole, [
    { kind: "bell", hz: 118, db: 2, q: 1.1 },
    { kind: "bell", hz: 330, db: -4, q: 1 },
    { kind: "bell", hz: 3200, db: 5, q: 0.8 },
    { kind: "highShelf", hz: 7000, db: 7 },
  ]);
  const hit = clip(transient(toned, { attackDb: 3, sustainDb: -7 }), { ceilingDb: -4, softness: 0.5 });
  const punch = curve([[0, 1], [0.0045, 1], [0.011, 0.66], [0.05, 0.6], [0.2, 0.5]], hit.left.length);
  return normalize(fade(scale(hit, punch), 0, 0.08), -1);
});

const damped = (audio: Stereo, hz: number, holdSec: number, dbPerSec: number): Stereo => {
  const change = (channel: Float32Array): Float32Array => {
    const high = highpass(channel, hz, 12);
    return channel.map((value, index) => value + high[index]! * (db(-dbPerSec * Math.max(0, index / SR - holdSec)) - 1));
  };
  return { left: change(audio.left), right: change(audio.right) };
};

export const snareSound = rounds(8, (index) => {
  const take8 = String((index % 8) + 1);
  const lift = -0.6;
  const top = take("snare", "snare/fat/TopOne/" + take8, -12, lift);
  const bottom = shape(take("snare", "snare/fat/Bottom/" + take8, -15, lift), (audio) => highpass(audio, 300, 12));
  const over = take("snare", "snare/fat/OH/" + take8, -19, lift);
  const near = take("snare", "snare/fat/CloseRoom/" + take8, -22, lift);
  const far = take("snare", "snare/fat/FarRooms/" + take8, -23, lift);
  const crack = shape(take("snare", "snare/rim/TopOne/" + take8, -17, 1), (audio) => highpass(audio, 700, 24));
  const live = shape(take("snare", "snare/center/oh/" + String(28 + (index % 8)), -22, 1), (audio) => highpass(audio, 180, 12));
  const whole = stack(0.6, [top, bottom, over, near, far, crack, live]);
  const toned = eq(highpass(whole, 120, 24), [
    { kind: "bell", hz: 243, db: -5, q: 2.4 },
    { kind: "bell", hz: 160, db: 4, q: 1.2 },
    { kind: "bell", hz: 520, db: -3, q: 1.2 },
    { kind: "bell", hz: 2100, db: 6, q: 0.7 },
    { kind: "highShelf", hz: 7000, db: 6 },
  ]);
  const hit = clip(transient(toned, { attackDb: 3, sustainDb: 1 }), { ceilingDb: -5, softness: 0.5 });
  return normalize(fade(cored(damped(normalize(hit, -1), 4200, 0.07, 110), { hz: 174.6, mixDb: -9, take: index }), 0, 0.2), -1);
});

const LIVE_LEVELS = 36;

export const ghostSound = remember((id) => {
  const [place, number] = id.split("/");
  const key = (mic: string): string => "snare/" + (place ?? "center") + "/" + mic + "/" + (number ?? "8");
  const near = take("snare", key("snaremic"), -12, 1.6);
  const over = take("snare", key("oh"), -18, 1.6);
  const room = take("snare", key("room"), -22, 1.6);
  return normalize(eq(highpass(stack(0.4, [near, over, room]), 170, 12), [{ kind: "highShelf", hz: 5000, db: 4 }]), -1);
});

export const ghostFor = (velocity: number, step: number): Stereo => {
  const level = Math.min(LIVE_LEVELS, Math.max(4, Math.round(4 + velocity * 26) + (step % 3)));
  return ghostSound((step % 4 < 2 ? "center" : "off") + "/" + String(level));
};

export const stickSound = rounds(5, (index) => {
  const number = String(12 + (index % 5));
  const whole = stack(0.4, [
    take("snare", "snare/stick/snaremic/" + number, -12, 1),
    take("snare", "snare/stick/oh/" + number, -18, 1),
    take("snare", "snare/stick/room/" + number, -22, 1),
  ]);
  return normalize(highpass(whole, 200, 12), -1);
});

export const flamSound = rounds(6, (index) => {
  const number = String(7 + (index % 6));
  const whole = stack(0.6, [
    take("snare", "snare/flam/snaremic/" + number, -12, 2),
    take("snare", "snare/flam/oh/" + number, -18, 2),
    take("snare", "snare/flam/room/" + number, -20, 2),
  ]);
  return normalize(eq(highpass(whole, 150, 12), [{ kind: "highShelf", hz: 6000, db: 4 }]), -1);
});

const hatPiece = remember((id) => {
  const [level, way, round] = id.split("/");
  const crisp = take("hat", "hat/closed/oh/" + level! + "/" + round!, -12);
  const thick = shape(take("hats", "phat/closed/bow/" + way! + "/" + level! + "/" + round!, -21), (audio) => highpass(audio, 600, 24));
  return normalize(eq(highpass(stack(0.2, [snapped(crisp), snapped(thick)]), 600, 24), [{ kind: "highShelf", hz: 9000, db: 5 }]), -1);
});

export const hatSound = (accent: boolean, up: boolean, round: number): Stereo => hatPiece([accent ? "4" : "3", up ? "up" : "down", String((round % 4) + 1)].join("/"));

export const openHatSound = remember((id) => {
  const [level, round] = id.split("/");
  const whole = stack(1.2, [take("hat", "hat/open/oh/" + level! + "/" + round!, -12), take("hat", "hat/open/snaremic/" + level! + "/" + round!, -22)]);
  return normalize(eq(highpass(whole, 420, 24), [{ kind: "bell", hz: 3200, db: -2, q: 0.8 }]), -1);
});

export const rideSound = remember((id) => {
  const [kind, level, round] = id.split("/");
  const audio = highpass(cut("ride", "ride/" + (kind ?? "ride") + "/" + (level ?? "2") + "/" + (round ?? "1")), 320, 24);
  return normalize(audio, -1);
});

export const crashSound = remember((id) => {
  const audio = highpass(cut("crash", "crash/" + id), 260, 24);
  return normalize(eq(width(audio, 1.2), [{ kind: "highShelf", hz: 8000, db: 5 }]), -1);
});

export const tomSound = remember((id) => {
  const [drum, level, tune] = id.split("/");
  const semitones = Number(tune ?? 0);
  const whole = stack(0.8, [
    take("tom", (drum ?? "ltom") + "/mid/" + (level ?? "12"), -12, semitones),
    take("tom", (drum ?? "ltom") + "/oh/" + (level ?? "12"), -17, semitones),
    take("tom", (drum ?? "ltom") + "/room/" + (level ?? "12"), -19, semitones),
  ]);
  return struck(transient(highpass(whole, 75, 12), { attackDb: 3 }), 8, 0.006, 0.01);
});

export const drumBus = (audio: Stereo): Stereo => {
  const crushed = lowpass(
    drive(compress(highpass(audio, 160, 12), { thresholdDb: -30, ratio: 8, attackMs: 4, releaseMs: 75, makeupDb: 12, kneeDb: 4 }), { shape: "tanh", gainDb: 5, trimDb: -5 }),
    5200,
    12,
  );
  const joined = sum(audio, scale(crushed, db(-11)));
  return clip(joined, { ceilingDb: -1.5, softness: 0.45 });
};
