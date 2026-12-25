import { byTime } from "../../../common/src/index.ts";
import * as first from "./first.ts";
import { cleared, hollow, skank } from "./score.ts";
import * as second from "./second.ts";

export const AIR_BARS: readonly number[] = [...first.AIR_BARS, ...second.AIR];

const STRUCK = byTime(...[55, 119, 135, 167].map((bar) => skank(bar, ["D"], { places: [0], len: 1.2 })));

export const lead = hollow(byTime(first.lead, second.lead));
export const alto = hollow(byTime(first.second, second.second));
export const trombone = hollow(byTime(first.third, second.third));
export const answer = { lead: hollow(second.answer("lead")), alto: hollow(second.answer("second")), trombone: hollow(second.answer("third")) };
export const guitar = cleared(hollow(byTime(first.guitar, second.guitar, STRUCK)));
export const piano = cleared(hollow(byTime(first.piano, second.piano, STRUCK)));
export const organ = cleared(hollow(byTime(first.organ, second.organ, STRUCK)));
export const upright = hollow(first.upright);
export const growl = hollow(byTime(first.growl, second.growl));
export const sub = hollow(byTime(first.sub, second.sub));
export const foghorn = hollow(second.foghorn);
export const stamps = byTime(cleared(hollow(byTime(first.stamps, second.stamps))), second.marching);
export const kick = cleared(hollow(byTime(first.kick, second.kick)));
export const snare = cleared(hollow(byTime(first.snare, second.snare)));
export const hat = cleared(hollow(byTime(first.hat, second.hat)));
export const open = cleared(hollow(byTime(first.open, second.open)));
export const ride = cleared(hollow(byTime(first.ride, second.ride)));
export const crash = byTime(first.crash, second.crash);
export const clap = cleared(hollow(byTime(first.clap, second.clap)));
export const band = cleared(hollow(byTime(first.band, second.band)));
export const cups = byTime(first.cups, second.cups);
export const chants = hollow(byTime(first.chants, second.chants));
export const wallBass = hollow(second.wallBass);
export const wallKit = hollow(second.wallKit);
export const towers = hollow(second.towers);
export const stairs = hollow(second.stairs);

export { flats } from "./first.ts";
export { bursts, doubt, dubBass, dubSkank, fax, leaving, phrases, returnCrash, returned, solo, talk, teacups, wallChords, wallHorns } from "./second.ts";
