import { clamp, db, highpass, mixInto, normalize, pitched, random, SR, stereo, type Grid, type Hit, type Stereo } from "../../../common/src/index.ts";
import { cut, entriesOf } from "./bank.ts";
import { createPlayer } from "./human.ts";
import { remember } from "./players.ts";

export type Group = "two" | "three" | "offbeat";
type Person = { soft: string[]; hard: string[]; tune: number; place: number; lateSec: number; loose: number; group: Group; loud: number };

const rounds = (stem: string, count: number): string[] => Array.from({ length: count }, (_, index) => stem + "/" + String(index + 1));
const CLAVES = { soft: rounds("claves/tone/002", 8), hard: rounds("claves/tone/003", 8) };
const OTHERS = [
  { soft: ["wood/Claves1_Hit_v2_rr1_Mid"], hard: ["wood/Claves1_Hit_v3_rr1_Mid"] },
  { soft: ["wood/Claves2_Hit_v2_rr1_Mid"], hard: ["wood/Claves2_Hit_v3_rr1_Mid"] },
  { soft: ["wood/wood_click_f_rr1", "wood/wood_click_f_rr2"], hard: ["wood/wood_click_ff"] },
  { soft: ["wood/slapstick_quiet_rr1", "wood/slapstick_quiet_rr2"], hard: ["wood/slapstick_quiet_rr1", "wood/slapstick_quiet_rr2"] },
] as const;

export const PLAYERS = 24;

const people: readonly Person[] = (() => {
  const source = random("09/people");
  const known = (keys: readonly string[]): string[] => keys.filter((key) => entriesOf("perc").has(key));
  return Array.from({ length: PLAYERS }, (_, index): Person => {
    const tools = index % 4 === 3 ? OTHERS[Math.floor(index / 4) % OTHERS.length]! : CLAVES;
    const place = index === 0 ? 0.12 : -0.85 + (1.7 * ((index * 7) % PLAYERS)) / (PLAYERS - 1);
    return {
      soft: known(tools.soft),
      hard: known(tools.hard),
      tune: index === 0 ? -2 : source.range(-7, 3),
      place,
      lateSec: index === 0 ? 0 : source.gauss() * 0.004,
      loose: index === 0 ? 0 : 0.0035,
      group: place < -0.3 ? "two" : place > 0.3 ? "three" : "offbeat",
      loud: index === 0 ? 0 : source.range(-5, 0),
    };
  });
})();

const wood = remember((id) => {
  const [key, tune] = id.split("@");
  return normalize(highpass(pitched(cut("perc", key!), Number(tune)), 320, 24), -1);
});

const player = createPlayer("sticks", { ms: 1.4, db: 1.3 });

const soundOf = (who: number, velocity: number, bend: number): Stereo => {
  const person = people[who]!;
  const keys = velocity > 0.72 ? person.hard : person.soft;
  const key = keys[player.take(String(who) + (velocity > 0.72 ? "hard" : "soft"), keys.length)]!;
  return wood(key + "@" + (person.tune + bend * 0.06).toFixed(2));
};

export const placeOf = (index: number): { place: number; group: Group } => ({ place: people[index]!.place, group: people[index]!.group });

export const leadSticks = (grid: Grid, events: readonly Hit[]): Stereo => {
  const out = stereo(grid.length);
  const source = random("09/lead");
  events.forEach((hit) => {
    const vel = clamp(hit.vel + source.gauss() * 0.04, 0.1, 1);
    mixInto(out, soundOf(0, vel, source.int(-2, 2)), (grid.sec(hit.step) + player.lateSec(hit.step)) * SR, { gain: db((vel - 1) * 24) * player.gain(), pan: people[0]!.place });
  });
  return out;
};

export const crowdSticks = (
  grid: Grid,
  events: readonly Hit[],
  countAt: (step: number) => number,
  options: { waveDb?: (step: number, place: number) => number } = {},
): Stereo => {
  const out = stereo(grid.length);
  const source = random("09/crowd");
  events.forEach((hit) => {
    const count = Math.min(PLAYERS, Math.round(countAt(hit.step)));
    const everyone = hit.tag === undefined || hit.tag === "all" || hit.tag === "loosen";
    for (let index = 1; index < count; index += 1) {
      const person = people[index]!;
      if (!everyone && hit.tag !== person.group) continue;
      const late = clamp(person.lateSec + source.gauss() * person.loose, -0.007, 0.014);
      const wave = options.waveDb?.(hit.step, person.place) ?? 0;
      const vel = clamp(hit.vel + source.gauss() * 0.06, 0.05, 1);
      mixInto(out, soundOf(index, vel, source.int(-2, 2)), (grid.sec(hit.step) + late) * SR, {
        gain: db((vel - 1) * 20 + person.loud + wave - 10 * Math.log10(Math.max(1, count / 10))),
        pan: person.place,
      });
    }
  });
  return out;
};
