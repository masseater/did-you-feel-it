import { defineSong, produce } from "../../../common/src/index.ts";
import { BPM, grid, plan, TAIL_SEC, TRACK } from "./form.ts";
import { gathered, mixOf } from "./mix.ts";
import { bass } from "./parts/bass.ts";
import { city } from "./parts/city.ts";
import { club } from "./parts/club.ts";
import { hand } from "./parts/hand.ts";
import { home } from "./parts/home.ts";
import { keys } from "./parts/keys.ts";
import { street } from "./parts/street.ts";
import { voice } from "./parts/voice.ts";

const { stems, returns, master } = mixOf(grid);

export default defineSong({
  track: TRACK,
  title: "Every Day Sunday",
  bpm: BPM,
  sections: plan,
  tailSec: TAIL_SEC,
  parts: gathered({ ...street, ...club, ...home, ...hand, ...bass, ...keys, ...voice, ...city }),
  stems,
  returns,
  master,
});

if (import.meta.main) void produce(import.meta.filename);
