import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const TRACKS = [resolve(import.meta.dirname, "../../../tracks/02"), "/mnt/project-files/album/tracks/02"];

export const trackFile = (track: string, ...names: string[]) => {
  const found = names.flatMap((name) => [...(track ? [track] : []), ...TRACKS].map((place) => resolve(place, name))).find((file) => existsSync(file));
  if (!found) throw new Error("no " + names.join(" or ") + ", pass --track <folder of track 2>");
  return found;
};

export const editionOf = (track: string) => {
  const hash = createHash("sha256");
  for (const name of ["out/events.json", "out/curves.json", "out/master.mp3", "assets/scream.wav"]) hash.update(readFileSync(trackFile(track, name)));
  return hash.digest("hex").slice(0, 16);
};
