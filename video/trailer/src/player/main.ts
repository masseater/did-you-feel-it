import { LEAD } from "../../../mv/src/player/lead.ts";
import { Sound } from "../../../mv/src/player/sound.ts";
import { table } from "../../../mv/src/player/source.ts";
import { CAUTION } from "../../../mv/src/player/words.ts";
import { CREDITS } from "./front.ts";
import { Hands } from "./hands.ts";
import { Player } from "./player.ts";
import { find, keepAwake, measure, media } from "./room.ts";

const room = find<HTMLElement>("main");
const canvas = find<HTMLCanvasElement>("canvas");
const note = find<HTMLElement>("#note");
const go = find<HTMLButtonElement>("#go");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const say = (text: string) => {
  note.textContent = text;
};

const player = new Player(
  canvas,
  () => calm.matches,
  () => hands.arrange(),
);
const hands = new Hands(player, { room, go, seek: find("#seek"), album: find("#album"), video: find("#video") });

const fit = () => {
  const area = measure(room);
  Object.assign(canvas.style, { width: area.wide + "px", height: area.high + "px" });
  player.fit(area);
  hands.arrange(true);
};

const failed = (error: Error) => {
  console.error(error);
  go.hidden = true;
  say(error.message === "webgl2" ? "このブラウザーでは WebGL2 を使えないため、映像を描けません。新しいブラウザーで開いてください。" : "読み込めませんでした。ページを読み込み直してください。");
};

const load = async () => {
  const [score, clips] = await Promise.all([table("trailer.bin", "data/trailer.bin"), table("clips.bin", "../mv/stage/clips.bin")]);
  const done = { film: 0, song: 0 };
  const told = (part: keyof typeof done, share: number) => {
    done[part] = Math.max(done[part], share);
    player.progress = Math.min(1, done.film * 0.5 + done.song * 0.5 + 1e-9);
    player.ask();
  };
  let timer = 0;
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    player.lose();
    timer = window.setTimeout(() => say("描画が止まりました。ページを読み込み直してください。"), 6000);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    clearTimeout(timer);
    say("");
    player.raise(score, clips, measure(room));
  });
  const { transport } = player;
  const awake = keepAwake(() => player.stand === "playing" && transport.going);
  const voice = Sound.open(
    room.dataset.song ?? "",
    Number(room.dataset.mark ?? 0),
    (share) => told("song", share * 0.9),
    () => {
      if (transport.going) say("");
      player.ask();
      awake();
    },
  );
  player.raise(score, clips, measure(room));
  told("film", 1);
  new ResizeObserver(fit).observe(room);
  document.addEventListener("visibilitychange", () => {
    awake();
    player.ask();
  });
  const sound = (transport.sound = await voice);
  if (sound.silent) say("この環境では音を鳴らせないため、映像だけを流します。");
  told("song", 1);
  media(
    { title: "Did You Feel It? (trailer)", artist: "Proof Mass", album: "Did You Feel It?" },
    {
      play: () => transport.going || player.toggle(),
      pause: () => transport.going && player.toggle(),
      previoustrack: () => player.step(-1),
      nexttrack: () => player.step(1),
      seekto: ({ seekTime = 0 }) => player.jump(seekTime - LEAD),
    },
  );
};

find("#said").append(...["Did You Feel It? by Proof Mass. Twelve songs in two minutes. " + CAUTION, CREDITS].map((text) => Object.assign(document.createElement("p"), { textContent: text })));
load().catch(failed);
