import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { bandLevels, correlation, loudness, readAudio, seconds, sideBelow, slice, toDb, truePeak } from "../../../../common/src/index.ts";

const WANTED: ReadonlyArray<readonly [artist: string, titles: readonly string[]]> = [
  ["Sub Focus", ["Ready To Fly", "Vibration", "Solar System", "Siren", "On & On"]],
  ["Dimension", ["DJ Turn It Up", "Satellite", "Offender", "Desire", "Devotion", "UK"]],
  ["Culture Shock", ["Discotheque", "Renaissance", "Bunker", "There For You"]],
  ["Wilkinson", ["Used To This", "Infinity", "Close Your Eyes", "Free"]],
  ["Chase & Status", ["Baddadan", "Disconnect", "Mixed Emotions", "Liquor & Cigarettes"]],
  ["Delta Heavy", ["Ascend", "Revenge", "Hold Me", "Kaleidoscope"]],
  ["Metrik", ["Dying Light", "Hackers", "Gravity", "Parallel"]],
  ["Andromedik", ["Invasion", "Let Me In", "Paradise"]],
  ["Camo & Krooked", ["Loa", "Set It Off", "Good Times Bad Times", "Kallisto"]],
  ["Pendulum", ["Halo", "Driver", "Nothing For Free", "Come Alive"]],
];

type Found = { trackName: string; artistName: string; previewUrl?: string; releaseDate?: string };

const [folder, output] = process.argv.slice(2);
if (folder === undefined || output === undefined) throw new Error("node tools/reference.ts 音の置き場 結果.json");
mkdirSync(folder, { recursive: true });
const wait = (ms: number): Promise<void> => new Promise((settle) => setTimeout(settle, ms));

const searched = async (artist: string): Promise<Found[]> => {
  const url = "https://itunes.apple.com/search?media=music&entity=song&attribute=artistTerm&limit=120&country=GB&term=" + encodeURIComponent(artist);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(url);
    if (response.ok) return ((await response.json()) as { results: Found[] }).results;
    console.log("検索 " + String(response.status) + " " + artist);
    await wait(45_000);
  }
  return [];
};

const songs: Array<Record<string, unknown>> = [];
for (const [artist, titles] of WANTED) {
  const results = await searched(artist);
  for (const title of titles) {
    const pick = results.find(
      (item) =>
        item.previewUrl !== undefined &&
        item.artistName.toLowerCase().includes(artist.toLowerCase()) &&
        item.trackName.toLowerCase().startsWith(title.toLowerCase()) &&
        !/remix|vip|live|acoustic|mixed/iu.test(item.trackName),
    );
    if (pick?.previewUrl === undefined) continue;
    const file = resolve(join(folder, (artist + " " + title).replaceAll(/[^A-Za-z0-9]+/gu, "_") + ".m4a"));
    if (!existsSync(file)) writeFileSync(file, Buffer.from(await (await fetch(pick.previewUrl)).arrayBuffer()));
    const audio = readAudio(file);
    const span = seconds(11.03);
    let best = { from: 0, lufs: -99 };
    for (let from = 0; from + span <= audio.left.length; from += seconds(1)) {
      const lufs = loudness(slice(audio, from, from + span)).integrated;
      if (lufs > best.lufs) best = { from, lufs };
    }
    const cut = slice(audio, best.from, best.from + span);
    const row = {
      artist: pick.artistName,
      title: pick.trackName,
      released: pick.releaseDate?.slice(0, 10),
      lufs: Number(best.lufs.toFixed(1)),
      peakToLoudnessDb: Number((toDb(truePeak(cut)) - best.lufs).toFixed(1)),
      bands: bandLevels(cut),
      sideBelow100Db: Number(sideBelow(cut, 100).toFixed(1)),
      correlation: Number(correlation(cut).toFixed(2)),
    };
    songs.push(row);
    console.log([row.artist, row.title, String(row.lufs), Object.values(row.bands).join(" "), String(row.correlation)].join(" | "));
  }
  await wait(15_000);
}
writeFileSync(
  output,
  JSON.stringify(
    {
      what: "ダンスフロア系ドラムンベースの30秒試聴から、最も大きい8小節ぶんを測った値。音源は置かない",
      how: "iTunes Search API の previewUrl。測り方は common/src/measure.ts と同じ",
      songs,
    },
    null,
    1,
  ),
);
