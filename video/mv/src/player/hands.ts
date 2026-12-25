import { clamp } from "../../stage/src/track.ts";
import { layoutOf } from "../frame.ts";
import type { Player } from "./player.ts";
import type { Box } from "./sheet.ts";

const REACH = 44;
const ECHO = 500;

export type Parts = { room: HTMLElement; go: HTMLButtonElement; seek: HTMLInputElement; words: HTMLButtonElement };

const spell = (sec: number) => Math.floor(sec / 60) + "分" + Math.floor(sec % 60) + "秒";
const inside = (box: Box, x: number, y: number, more = 0) => Math.abs(x - box.x) < Math.max(REACH, box.wide) / 2 + more && Math.abs(y - box.y) < Math.max(REACH, box.high) / 2 + more;
const put = (element: HTMLElement, box: Box) => {
  const [w, h] = [Math.max(REACH, box.wide), Math.max(REACH, box.high)];
  Object.assign(element.style, { left: box.x - w / 2 + "px", top: box.y - h / 2 + "px", width: w + "px", height: h + "px" });
};

const full = () => {
  if (!document.fullscreenEnabled) return;
  try {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: "hide" });
    done?.catch(() => {});
  } catch {}
};

export class Hands {
  private arranged = "";
  private begun: EventTarget | null = null;
  private ended = -ECHO;

  constructor(
    private readonly player: Player,
    private readonly parts: Parts,
  ) {
    const { room, go, seek, words } = parts;
    player.focused = () => this.focus();
    room.addEventListener("pointermove", (event) => this.aim(event));
    room.addEventListener("pointerdown", (event) => this.press(event));
    room.addEventListener("pointerup", (event) => this.release(event));
    room.addEventListener("pointercancel", (event) => this.release(event));
    room.addEventListener("pointerleave", () => this.leave());
    room.addEventListener("contextmenu", (event) => event.preventDefault());
    go.addEventListener("click", (event) => {
      if (this.begun === go || event.timeStamp - this.ended > ECHO) player.toggle();
    });
    words.addEventListener("click", () => player.turn());
    seek.addEventListener("input", () => player.jump(Number(seek.value) * (player.picture?.film.song.bar ?? 0)));
    for (const element of [go, seek, words])
      for (const name of ["focus", "blur"]) element.addEventListener(name, () => (name === "focus" && element.matches(":focus-visible") && player.stand === "film" ? player.show() : player.ask()));
    addEventListener("keydown", (event) => this.key(event));
  }

  private focus() {
    const { go, seek, words } = this.parts;
    const element = document.activeElement;
    if (!element?.matches(":focus-visible")) return undefined;
    return element === go ? "go" : element === words ? "turn" : element === seek ? "seek" : undefined;
  }

  private spots() {
    const { picture, page } = this.player;
    const { area, bar, sheet } = picture!;
    const layout = layoutOf(area.wide, area.high);
    const { mark, song } = bar;
    return {
      film: {
        go: { x: mark.x + mark.wide / 2, y: area.high - mark.y, wide: mark.wide, high: mark.high },
        song: { x: song.x + song.wide / 2, y: area.high - song.y, wide: song.wide, high: song.high * 2 },
      },
      sheet: { go: sheet.box(layout, page, "go"), turn: sheet.box(layout, page, "turn"), song: sheet.box(layout, page, "song") },
      whole: { x: area.wide / 2, y: area.high / 2, wide: area.wide, high: area.high },
    };
  }

  arrange(anew = false) {
    const { player, parts } = this;
    const { stand, page, going, held, ready, now, picture } = player;
    if (!picture) return;
    const { song } = picture.film;
    const bar = stand === "close" ? song.bars : clamp(Math.floor(now / song.bar + 1e-3), 0, song.bars);
    const key = [stand, page, going, held, ready, bar].join();
    if (key === this.arranged && !anew) return;
    this.arranged = key;
    const { room, go, seek, words } = parts;
    const spots = this.spots();
    const film = stand === "film";
    words.hidden = stand !== "title" || !ready;
    seek.hidden = stand === "title";
    put(go, film ? spots.film.go : stand === "title" && page === "title" ? spots.whole : { ...spots.sheet.go, wide: spots.sheet.go.wide * 1.5, high: spots.sheet.go.high * 1.5 });
    put(seek, film ? spots.film.song : spots.sheet.song);
    put(words, spots.sheet.turn);
    go.style.pointerEvents = film && !held ? "none" : "";
    if (film && going && !held) room.style.cursor = "none";
    go.ariaLabel = stand === "close" ? "もう一度再生" : film && going ? "一時停止" : ready ? "再生" : "再生（準備中）";
    words.ariaLabel = page === "title" ? "クレジットを見る" : "タイトルに戻る";
    seek.max = String(song.bars);
    seek.value = String(bar);
    seek.setAttribute("aria-valuetext", spell(stand === "close" ? song.seconds : Math.max(0, now)) + "、全体は" + spell(song.seconds));
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = film ? (going ? "playing" : "paused") : "none";
  }

  private along(x: number) {
    const { song } = this.player.picture!.bar;
    return clamp((x - song.x) / song.wide);
  }

  private onLine(x: number, y: number) {
    const { bar, area } = this.player.picture!;
    return area.high - y < bar.top + 6 && x > bar.song.x - 14;
  }

  private aim({ clientX: x, clientY: y, pointerType }: PointerEvent) {
    const { player } = this;
    if (!player.picture) return;
    const mouse = pointerType === "mouse";
    const { film, sheet } = this.spots();
    if (player.stand === "film") {
      player.over.go = mouse && inside(film.go, x, y);
      player.over.turn = false;
      player.pointer = mouse && !player.over.go && this.onLine(x, y) ? this.along(x) : undefined;
      if (player.scrubbing) player.scrub(this.along(x));
      else if (mouse) player.show();
    } else {
      player.over.turn = mouse && player.stand === "title" && inside(sheet.turn, x, y);
      player.over.go = mouse && !player.over.turn && inside(sheet.go, x, y, 12);
      player.ask();
    }
    const live = player.over.go || player.over.turn || player.pointer !== undefined || (player.stand === "title" && player.page === "title") || (player.stand === "close" && inside(sheet.song, x, y));
    this.parts.room.style.cursor = live ? "pointer" : "default";
  }

  private press(event: PointerEvent) {
    const { player, parts } = this;
    this.begun = event.target;
    this.aim(event);
    if (!player.picture || event.button > 0 || event.target === parts.go || event.target === parts.words) return;
    const { clientX: x, clientY: y } = event;
    if (player.stand === "close") {
      const { song } = this.spots().sheet;
      if (!player.pulling) player.skip();
      else if (inside(song, x, y)) player.jump(clamp((x - song.x) / song.wide + 0.5) * player.picture.film.song.seconds);
    } else if (player.held && this.onLine(x, y)) {
      parts.room.setPointerCapture(event.pointerId);
      player.scrub(this.along(x));
    }
  }

  private release(event: PointerEvent) {
    const { player, parts } = this;
    const mouse = event.pointerType === "mouse";
    this.ended = event.timeStamp;
    if (player.scrubbing) {
      if (!mouse) player.pointer = undefined;
      return player.settle();
    }
    if (player.stand !== "film" || event.type !== "pointerup" || event.button > 0 || this.begun === parts.go) return;
    if (mouse) player.toggle();
    else if (player.held && player.going) player.hide();
    else player.show();
  }

  private leave() {
    const { player } = this;
    player.over.go = player.over.turn = false;
    player.pointer = undefined;
    player.ask();
  }

  private key(event: KeyboardEvent) {
    const { player } = this;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "tab" && player.stand === "film") return player.show();
    if (event.target instanceof HTMLButtonElement && (key === " " || key === "enter")) return;
    const acts: Record<string, () => void> = {
      " ": () => player.toggle(),
      enter: () => player.toggle(),
      arrowleft: () => player.step(-1),
      arrowdown: () => player.step(-1),
      arrowright: () => player.step(1),
      arrowup: () => player.step(1),
      home: () => player.jump(0),
      end: () => player.jump(Infinity),
      escape: () => player.page === "credits" && player.turn(),
      f: full,
      m: () => player.mute(),
    };
    const act = acts[key];
    if (!act || (event.repeat && !key.startsWith("arrow"))) return;
    event.preventDefault();
    act();
  }
}
