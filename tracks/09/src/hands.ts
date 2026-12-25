import { clamp, db, eq, fade, highpass, mixInto, normalize, pitched, random, SR, stereo, transient, type Grid, type Hit, type Stereo } from "../../../common/src/index.ts";
import { cut } from "./bank.ts";
import { createPlayer } from "./human.ts";
import { attackSec, placeShots, remember, struck } from "./players.ts";

const skin = remember((id) => {
  const [key, tune, low] = id.split("@");
  return normalize(highpass(pitched(cut("perc", key!), Number(tune ?? 0)), Number(low ?? 90), 24), -1);
});

const slammed = remember((id) => struck(skin(id), 6, 0.003, 0.01));
const palmed = remember((id) => struck(skin(id), 6, 0.006, 0.02));

const between = (velocity: number, low: number, high: number): string => String(Math.round(low + (high - low) * clamp(velocity, 0, 1)));
const quarter = (velocity: number): string => String(clamp(Math.ceil(velocity * 4), 1, 4));

const FUMBA_TUNE = "-3.7";
const DORI_TUNE = "1.5";

export const msindrio = (grid: Grid, events: readonly Hit[]): Stereo =>
  placeShots(
    grid,
    events,
    (hit, { nextSec, take }) => {
      const wood = slammed("bobobo/bass/" + quarter(hit.vel) + "/" + String(take("wood", 4) + 1) + "@-4.8@70");
      const belly = slammed("djembe/" + between(hit.vel, 7, 12) + "/" + String(take("belly", 4) + 1) + "@0@300");
      return [
        { audio: wood, gain: 0.86, pan: -0.16, align: "hit", maxSec: Math.min(0.55, nextSec + 0.06), fadeSec: 0.12 },
        { audio: belly, gain: 0.4, pan: -0.22, align: "hit", maxSec: Math.min(0.45, nextSec + 0.05), fadeSec: 0.1 },
      ];
    },
    { rangeDb: 14, seed: "msindrio", human: { ms: 2.1, db: 1.4 } },
  );

export const fumba = (grid: Grid, events: readonly Hit[]): Stereo =>
  placeShots(
    grid,
    events,
    (hit, { take }) => {
      const level = quarter(hit.vel);
      if (hit.tag === "slap") {
        const which = take("palm", 2) === 0 ? "tenor_l2" : "tenor_s2";
        return [
          { audio: palmed("bobobo/" + which + "/" + level + "/" + String(take("slap", 4) + 1) + "@" + (which === "tenor_l2" ? FUMBA_TUNE : "-2.2") + "@170"), gain: 0.62, pan: 0.3, align: "hit" },
          { audio: skin("darbouka/" + between(hit.vel, 5, 11) + "/" + String(take("edge", 4) + 1) + "@-2@700"), gain: 0.3, pan: 0.36, align: "hit", maxSec: 0.12, fadeSec: 0.08 },
        ];
      }
      return [
        { audio: palmed("bobobo/tenor_l/" + level + "/" + String(take("open", 4) + 1) + "@" + FUMBA_TUNE + "@130"), gain: 0.8, pan: 0.26, align: "hit", maxSec: 0.4, fadeSec: 0.15 },
        { audio: skin("djembe/" + between(hit.vel, 3, 6) + "/" + String(take("skin", 4) + 1) + "@-1@320"), gain: 0.34, pan: 0.3, align: "hit", maxSec: 0.16, fadeSec: 0.1 },
      ];
    },
    { rangeDb: 15, seed: "fumba", human: { ms: 2.3, db: 1.6 } },
  );

export const dori = (grid: Grid, events: readonly Hit[]): Stereo =>
  placeShots(
    grid,
    events,
    (hit, { take }) => {
      const level = quarter(hit.vel);
      const open = hit.vel > 0.48;
      return [
        open
          ? { audio: skin("bobobo/tenor_s/" + level + "/" + String(take("open", 4) + 1) + "@" + DORI_TUNE + "@230"), gain: 0.62, pan: -0.56, align: "hit", maxSec: 0.26, fadeSec: 0.12 }
          : { audio: skin("bobobo/treble_s2/" + level + "/" + String(take("tap", 4) + 1) + "@3@260"), gain: 0.55, pan: -0.6, align: "hit", maxSec: 0.18, fadeSec: 0.1 },
        { audio: skin("darbouka/" + between(hit.vel, 3, 9) + "/" + String(take("tek", 4) + 1) + "@1@900"), gain: open ? 0.26 : 0.36, pan: -0.64, align: "hit", maxSec: 0.1, fadeSec: 0.07 },
      ];
    },
    { rangeDb: 16, seed: "dori", human: { ms: 2.2, db: 1.8 } },
  );

const seed = remember((id) => normalize(transient(eq(highpass(cut("perc", id), 1400, 24), [{ kind: "highShelf", hz: 8000, db: 3 }]), { attackDb: 5, sustainDb: -4 }), -1));

const stroke = (audio: Stereo, center: number, beforeSec: number, afterSec: number): Stereo => {
  const from = Math.max(0, Math.round((center - beforeSec) * SR));
  const to = Math.min(audio.left.length, Math.round((center + afterSec * 1.6) * SR));
  const shapeOf = (channel: Float32Array): Float32Array =>
    channel.slice(from, to).map((value, index) => {
      const sec = (from + index) / SR - center;
      return value * (sec < 0 ? Math.max(0, 1 + sec / beforeSec) ** 1.6 : db((-24 * Math.max(0, sec - 0.006)) / afterSec));
    });
  return fade({ left: shapeOf(audio.left), right: shapeOf(audio.right) }, 0.001, 0.01);
};
const GRIPS = {
  loose: { beforeSec: 0.055, afterSec: 0.075, smallSec: 0.06, gain: 1 },
  tight: { beforeSec: 0.028, afterSec: 0.042, smallSec: 0.036, gain: db(2) },
} as const;
type Grip = keyof typeof GRIPS;
const swish = remember((id) => {
  const [round, grip] = id.split("@") as [string, Grip];
  const whole = seed("shaker/large/" + round);
  return stroke(whole, attackSec(whole, "swell"), GRIPS[grip].beforeSec, GRIPS[grip].afterSec);
});
const rattle = remember((id) => {
  const [round, grip] = id.split("@") as [string, Grip];
  const whole = seed("cabasa/tone/002/" + round);
  return stroke(whole, attackSec(whole), 0.012, GRIPS[grip].smallSec);
});

export const mkayamba = (grid: Grid, events: readonly Hit[], gripOf: (hit: Hit) => Grip): Stereo =>
  placeShots(
    grid,
    events,
    (hit, { index, take }) => {
      const way = index % 2 === 0 ? "down" : "up";
      const grip = gripOf(hit);
      const { gain } = GRIPS[grip];
      return [
        { audio: swish(way + "/" + String(take(way, 7) + 1) + "@" + grip), gain: 0.8 * gain, pan: 0.4, align: "swell" },
        { audio: rattle(String(take("small", 8) + 1) + "@" + grip), gain: (hit.vel > 0.6 ? 0.5 : 0.3) * gain, pan: 0.52, align: "hit" },
      ];
    },
    { rangeDb: 23, seed: "mkayamba", human: { ms: 2.4, db: 2 } },
  );

type Clapper = { tune: number; stompTune: number; place: number; lateSec: number; loud: number; fingers: boolean };

const clappers: readonly Clapper[] = (() => {
  const source = random("09/clappers");
  return Array.from({ length: 16 }, (_, index) => ({
    tune: source.range(-3, 3),
    stompTune: source.range(-2, 4),
    place: -0.8 + (1.6 * ((index * 7) % 16)) / 15,
    lateSec: source.gauss() * 0.004,
    loud: source.range(-4, 0),
    fingers: index % 6 === 5,
  }));
})();

export const crowdClaps = (grid: Grid, events: readonly Hit[], countAt: (step: number) => number): Stereo => {
  const out = stereo(grid.length);
  const source = random("09/claps");
  const player = createPlayer("claps");
  for (const hit of events) {
    const count = Math.min(clappers.length, Math.round(countAt(hit.step)));
    for (let person = 0; person < count; person += 1) {
      const who = clappers[person]!;
      const stomp = hit.tag === "stomp";
      const kind = stomp ? (person % 2 === 0 ? "stomp_l" : "stomp_r") : who.fingers ? "fingerclap" : "handclap";
      const loud = source.next() < hit.vel - 0.35 ? "2" : "1";
      const round = String(player.take(String(person) + kind + loud, loud === "2" ? 6 : 4) + 1);
      const audio = skin("body/" + kind + "/" + loud + "/" + round + "@" + (stomp ? who.stompTune : who.tune).toFixed(1) + (stomp ? "@55" : "@350"));
      const late = clamp(who.lateSec + source.gauss() * 0.005, -0.009, 0.018);
      mixInto(out, audio, (grid.sec(hit.step) + late) * SR, {
        gain: db((clamp(hit.vel, 0, 1) - 1) * 18 - 6 + who.loud + source.gauss() * 1.3),
        pan: who.place,
      });
    }
  }
  return out;
};

export const foot = (grid: Grid, events: readonly Hit[]): Stereo =>
  placeShots(grid, events, (_, { index, take }) => [{ audio: skin("body/" + (index % 2 === 0 ? "halfstomp_l" : "halfstomp_r") + "/2/" + String(take(String(index % 2), 6) + 1) + "@2@60"), gain: 0.9, pan: -0.05, align: "hit", maxSec: 0.3, fadeSec: 0.15 }], {
    rangeDb: 16,
    seed: "foot",
    human: { ms: 1.8, db: 1.5 },
  });
