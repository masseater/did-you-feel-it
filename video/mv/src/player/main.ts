import { Hands } from "./hands.ts";
import { LEAD } from "./lead.ts";
import type { Area } from "./picture.ts";
import { Player } from "./player.ts";
import { Sound } from "./sound.ts";
import { table } from "./source.ts";
import { ALBUM, DRAWN, MAKER, MOTION, QUAKES, TITLE } from "./words.ts";

const find = <Kind extends Element>(name: string) => document.querySelector<Kind>(name)!;
const room = find<HTMLElement>("main");
const canvas = find<HTMLCanvasElement>("canvas");
const note = find<HTMLElement>("#note");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const say = (text: string) => {
  note.textContent = text;
};

const go = find<HTMLButtonElement>("#go");
const player = new Player(
  canvas,
  () => calm.matches,
  () => hands.arrange(),
);
const hands = new Hands(player, { room, go, seek: find("#seek"), words: find("#words") });

const measure = (): Area => {
  const edge = getComputedStyle(room);
  const inset = (side: "Left" | "Right" | "Top" | "Bottom") => parseFloat(edge[("padding" + side) as "paddingLeft"]) || 0;
  return { wide: Math.max(2, room.clientWidth), high: Math.max(2, room.clientHeight), safe: { left: inset("Left"), right: inset("Right"), top: inset("Top"), bottom: inset("Bottom") } };
};

const fit = () => {
  const area = measure();
  Object.assign(canvas.style, { width: area.wide + "px", height: area.high + "px" });
  player.fit(area);
  hands.arrange(true);
};

const keepAwake = () => {
  const { featurePolicy } = document as Document & { featurePolicy?: { allowsFeature: (name: string) => boolean } };
  const may = featurePolicy?.allowsFeature("screen-wake-lock") ?? true;
  let lock: WakeLockSentinel | undefined;
  let wanted = false;
  return async () => {
    const on = player.going && !document.hidden;
    if (!may || on === wanted) return;
    wanted = on;
    try {
      if (on) lock = await navigator.wakeLock.request("screen");
      else await lock?.release();
    } catch {}
  };
};

const media = () => {
  if (!("mediaSession" in navigator)) return;
  const session = navigator.mediaSession;
  session.metadata = new MediaMetadata({ title: TITLE, artist: MAKER, album: ALBUM });
  const acts: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
    ["play", () => player.going || player.toggle()],
    ["pause", () => player.going && player.toggle()],
    ["seekbackward", () => player.step(-4)],
    ["seekforward", () => player.step(4)],
    ["seekto", ({ seekTime = 0 }) => player.jump(seekTime - LEAD)],
  ];
  for (const [name, act] of acts) {
    try {
      session.setActionHandler(name, act);
    } catch {}
  }
};

const load = async () => {
  const [song, clips] = await Promise.all([table("song.bin", "data/song.bin"), table("clips.bin", "stage/clips.bin")]);
  const done = { film: 0, song: 0, deck: 0 };
  const told = (part: keyof typeof done, share: number) => {
    done[part] = Math.max(done[part], share);
    player.progress = Math.min(1, done.film * 0.6 + done.song * 0.3 + done.deck * 0.1 + 1e-9);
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
    player.raise(song, clips, measure(), (share) => told("film", share)).catch(failed);
  });
  const awake = keepAwake();
  const voice = Sound.open(
    room.dataset.song ?? "",
    Number(room.dataset.mark ?? 0),
    (share) => told("song", share),
    () => {
      if (player.going) say("");
      player.ask();
      awake();
    },
  );
  const raised = player.raise(song, clips, measure(), (share) => told("film", share));
  new ResizeObserver(fit).observe(room);
  document.addEventListener("visibilitychange", () => {
    awake();
    player.ask();
  });
  await raised;
  player.sound = await voice;
  if (player.sound.silent) say("この環境では音を鳴らせないため、映像だけを流します。");
  told("song", 1);
  told("deck", 1);
  media();
};

const failed = (error: Error) => {
  console.error(error);
  go.hidden = true;
  say(error.message === "webgl2" ? "このブラウザーでは WebGL2 を使えないため、映像を描けません。新しいブラウザーで開いてください。" : "読み込めませんでした。ページを読み込み直してください。");
};

find("#said").append(...[TITLE + " by " + MAKER + ", from the album " + ALBUM, MOTION, QUAKES, DRAWN].map((text) => Object.assign(document.createElement("p"), { textContent: text })));
load().catch(failed);
