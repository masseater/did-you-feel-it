import { launch } from "../../trailer/build/rig.ts";

type Told = { empty: Array<[number, number]>; fills: Array<[number, number, number]> };

const tracks = process.argv.length > 2 ? process.argv.slice(2).map(Number) : Array.from({ length: 12 }, (_, index) => index + 1);
const stamp = (sec: number) => Math.floor(sec / 60) + ":" + (sec % 60).toFixed(2).padStart(5, "0");
const browser = await launch();
let bare = 0;
for (const track of tracks) {
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.log("ERROR", error.message));
  await page.goto("http://127.0.0.1:5299/page/lab/song.html?song=" + track);
  await page.waitForFunction(() => (window as unknown as { done?: boolean }).done === true, null, { timeout: 180000 });
  const { empty, fills } = await page.evaluate(() => (window as unknown as { peopled: () => Told }).peopled());
  const whole = fills.filter(([, wide, tall]) => Math.min(wide, tall) === 6);
  bare += empty.length;
  console.log(track, "fills with all six in view", whole.length + "/" + fills.length, fills.filter((fill) => !whole.includes(fill)).map(([sec, wide, tall]) => stamp(sec) + " wide " + wide + " tall " + tall).join(", "));
  for (const [from, to] of empty) console.log(track, stamp(from) + "-" + stamp(to), "NOBODY while the beat plays");
  await page.close();
}
await browser.close();
console.log(bare ? bare + " phrases with a beat show nobody" : "every phrase with a beat shows someone");
if (bare) process.exitCode = 1;
