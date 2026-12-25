import { LEAD } from "../../../mv/src/player/lead.ts";
import { table } from "../../../mv/src/player/source.ts";
import { find, keepAwake, measure, media } from "../../../trailer/src/player/room.ts";
import type { Card } from "../card.ts";
import { Hands } from "./hands.ts";
import { Player } from "./player.ts";
import { scrawl } from "./scrawl.ts";

const room = find<HTMLElement>("main");
const canvas = find<HTMLCanvasElement>("canvas");
const sleeve = find<HTMLElement>("#sleeve");
const note = find<HTMLElement>("#note");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const cards = JSON.parse(find("#cards").textContent!) as Card[];
const all = <Kind extends Element>(name: string) => [...document.querySelectorAll<Kind>(name)];

const say = (text: string) => {
  note.textContent = text;
};

const player = new Player(
  canvas,
  cards,
  () => calm.matches,
  () => moved(),
  say,
);
const hands = new Hands(player, {
  room,
  sleeve,
  notch: find("#notch"),
  rows: all("#sleeve button"),
  notes: all("#notes article"),
  caption: find("#caption"),
  all: find("#all"),
  stage: find("#stage"),
  go: find("#go"),
  seek: find("#seek"),
  back: find("#back"),
});
const awake = keepAwake(() => player.view === "song" && player.transport.going);

const letter = () => {
  const wide = find<HTMLElement>("#notes").clientWidth - 6;
  for (const head of all<HTMLElement>("[data-hand]")) {
    const words = head.dataset.hand!;
    const large = head.matches("h1, h2");
    const scale = large ? Math.min(19, Math.max(14.5, wide / 24)) : 10.6;
    const drawn = scrawl(words, scale, { room: large ? wide : Infinity, bold: large ? 2.1 : 1.6, seed: words.length });
    if (head.lastElementChild) head.lastElementChild.replaceWith(drawn);
    else head.append(drawn);
  }
};

let named: number | undefined;
const moved = () => {
  hands.arrange();
  awake();
  const { line, card } = player;
  if (line === named) return;
  named = line;
  say("");
  try {
    history.replaceState(null, "", card ? "#" + card.slug : location.pathname + location.search);
  } catch {}
  if (!card) return;
  media(
    { title: card.title, artist: "Proof Mass", album: "Did You Feel It?" },
    {
      play: () => player.transport.going || player.toggle(),
      pause: () => player.transport.going && player.toggle(),
      previoustrack: () => (player.transport.now > 5 ? player.transport.jump(0) : player.step(-1)),
      nexttrack: () => player.step(1),
      seekto: ({ seekTime = 0 }) => player.transport.jump(seekTime - LEAD),
    },
  );
  if ("mediaSession" in navigator && navigator.mediaSession.metadata) navigator.mediaSession.metadata.artwork = [{ src: new URL("cover.jpg", location.href).href, sizes: "1200x1200", type: "image/jpeg" }];
};

const fit = () => {
  const area = measure(room);
  const box = sleeve.getBoundingClientRect();
  Object.assign(canvas.style, { width: area.wide + "px", height: area.high + "px" });
  letter();
  player.fit(area, { x: box.left, y: box.top, size: box.width });
  hands.arrange(true);
};

const picture = async () => {
  const [score, clips] = await Promise.all([table("trailer.bin", "trailer.bin"), table("clips.bin", "clips.bin")]);
  let timer = 0;
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    player.lose();
    room.classList.remove("drawn");
    timer = window.setTimeout(() => {
      player.leave();
      say("描画が止まりました。ページを読み込み直してください。");
    }, 6000);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    clearTimeout(timer);
    say("");
    player.raise(score, clips);
    fit();
    room.classList.add("drawn");
  });
  player.raise(score, clips);
  fit();
  room.classList.add("drawn");
};

fit();
new ResizeObserver(fit).observe(room);
document.fonts?.ready.then(fit).catch(() => {});
for (const text of all<HTMLElement>("#notes .text")) text.addEventListener("scroll", () => hands.reach(), { passive: true });
document.addEventListener("visibilitychange", () => {
  awake();
  player.ask();
});
const asked = () => {
  const line = cards.findIndex(({ slug }) => location.hash === "#" + slug);
  if (line >= 0 && player.view === "cover") player.aim(line);
};
asked();
addEventListener("hashchange", asked);
const first = cards.reduce((least, card) => (card.mark > 0 && card.mark < least.mark ? card : least));
player.deck.probe("songs/" + first.slug + ".mp3", first.mark);
picture().catch((error: Error) => {
  console.error(error);
  say(error.message === "webgl2" ? "このブラウザーでは WebGL2 を使えないため、記録紙を描けません。段を押すと音だけを流します。" : "記録紙を描けませんでした。段を押すと音だけを流します。");
});
