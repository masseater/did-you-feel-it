import { clamp } from "../../../mv/stage/src/track.ts";
import { layoutOf } from "../shots.ts";
import type { Box, Link, Spot } from "./front.ts";
import type { Player } from "./player.ts";
import { fullscreen, spell } from "./room.ts";

const REACH = 44;
const LINKS = ["album", "video"] as const;

export type Parts = { room: HTMLElement; go: HTMLButtonElement; seek: HTMLInputElement } & Record<Link, HTMLAnchorElement>;

const inside = (box: Box | undefined, x: number, y: number, more = 0) => !!box && Math.abs(x - box.x) < Math.max(REACH, box.wide) / 2 + more && Math.abs(y - box.y) < Math.max(REACH, box.high) / 2 + more;

const put = (element: HTMLElement, box: Box, grow = 1) => {
  const [w, h] = [Math.max(REACH, box.wide * grow), Math.max(REACH, box.high * grow)];
  Object.assign(element.style, { left: box.x - w / 2 + "px", top: box.y - h / 2 + "px", width: w + "px", height: h + "px" });
};

export class Hands {
  private arranged = "";

  constructor(
    private readonly player: Player,
    private readonly parts: Parts,
  ) {
    const { room, go, seek } = parts;
    const { transport } = player;
    player.focused = () => this.focus();
    room.addEventListener("pointermove", (event) => this.aim(event));
    room.addEventListener("pointerdown", (event) => this.press(event));
    room.addEventListener("pointerup", (event) => this.release(event));
    room.addEventListener("pointercancel", (event) => this.release(event));
    room.addEventListener("pointerleave", () => this.leave());
    room.addEventListener("contextmenu", (event) => event.preventDefault());
    go.addEventListener("click", () => player.toggle());
    seek.addEventListener("input", () => player.jump(Number(seek.value)));
    for (const element of [go, seek, parts.album, parts.video])
      for (const name of ["focus", "blur"]) element.addEventListener(name, () => (name === "focus" && element.matches(":focus-visible") && player.stand === "playing" ? transport.show() : player.ask()));
    addEventListener("keydown", (event) => this.key(event));
  }

  private focus(): Spot | undefined {
    const element = document.activeElement;
    if (!element?.matches(":focus-visible")) return undefined;
    return (["go", "seek", ...LINKS] as const).find((name) => this.parts[name] === element);
  }

  private bar() {
    const { area, bar } = this.player;
    const { mark, song } = bar;
    return {
      go: { x: mark.x + mark.wide / 2, y: area.high - mark.y, wide: mark.wide, high: mark.high },
      seek: { x: song.x + song.wide / 2, y: area.high - song.y, wide: song.wide, high: song.high * 2 },
    };
  }

  private page(spot: Spot) {
    const { player } = this;
    const layout = layoutOf(player.area.wide, player.area.high);
    return player.front!.box(layout, player.tip(layout), player.stand === "title" ? "title" : "close", spot);
  }

  arrange(anew = false) {
    const { player, parts } = this;
    const { stand, ready, film, transport, area } = player;
    if (!film) return;
    const { going, held, now } = transport;
    const { seconds } = film.score;
    const at = stand === "close" ? seconds : clamp(Math.floor(now + 1e-3), 0, seconds);
    const key = [stand, going, held, ready, Math.floor(at)].join();
    if (key === this.arranged && !anew) return;
    this.arranged = key;
    const { room, go, seek } = parts;
    const playing = stand === "playing";
    for (const link of LINKS) {
      const box = stand === "close" ? this.page(link) : undefined;
      parts[link].hidden = !box || !parts[link].getAttribute("href");
      if (box) put(parts[link], box);
    }
    seek.hidden = stand === "title";
    const bar = this.bar();
    if (playing) put(go, bar.go);
    else if (stand === "title") put(go, { x: area.wide / 2, y: area.high / 2, wide: area.wide, high: area.high });
    else put(go, this.page("go")!, 1.5);
    put(seek, playing ? bar.seek : this.page("seek")!);
    go.style.pointerEvents = playing && !held ? "none" : "";
    if (playing && going && !held) room.style.cursor = "none";
    go.ariaLabel = stand === "close" ? "もう一度再生" : playing && going ? "一時停止" : ready ? "再生" : "再生（準備中）";
    seek.max = String(Math.floor(seconds));
    seek.value = String(Math.floor(at));
    seek.setAttribute("aria-valuetext", spell(at) + "、全体は" + spell(seconds));
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? (going ? "playing" : "paused") : "none";
  }

  private along(x: number) {
    const { song } = this.player.bar;
    return clamp((x - song.x) / song.wide);
  }

  private onLine(x: number, y: number) {
    const { bar, area } = this.player;
    return area.high - y < bar.top + 6 && x > bar.song.x - 14;
  }

  private aim({ clientX: x, clientY: y, pointerType }: PointerEvent) {
    const { player } = this;
    if (!player.film) return;
    const { transport, over, stand } = player;
    const mouse = pointerType === "mouse";
    let live = stand === "title";
    if (stand === "playing") {
      transport.over = mouse && inside(this.bar().go, x, y);
      transport.pointer = mouse && !transport.over && this.onLine(x, y) ? this.along(x) : undefined;
      if (transport.scrubbing) transport.scrub(this.along(x));
      else if (mouse) transport.show();
      live = transport.over || transport.pointer !== undefined;
    } else {
      for (const link of LINKS) over[link] = mouse && stand === "close" && inside(this.page(link), x, y);
      transport.over = mouse && !over.album && !over.video && inside(this.page("go"), x, y, 12);
      live ||= transport.over || over.album || over.video || (stand === "close" && inside(this.page("seek"), x, y));
      player.ask();
    }
    this.parts.room.style.cursor = live ? "pointer" : "default";
  }

  private press(event: PointerEvent) {
    const { player, parts } = this;
    this.aim(event);
    if (!player.film || event.button > 0 || event.target !== parts.room) return;
    const { clientX: x, clientY: y } = event;
    if (player.stand === "close") {
      const line = this.page("seek");
      if (line && inside(line, x, y)) player.jump(clamp((x - line.x) / line.wide + 0.5) * player.film.score.seconds);
    } else if (player.stand === "playing" && player.transport.held && this.onLine(x, y)) {
      parts.room.setPointerCapture(event.pointerId);
      player.transport.scrub(this.along(x));
    }
  }

  private release(event: PointerEvent) {
    const { player, parts } = this;
    const { transport } = player;
    const mouse = event.pointerType === "mouse";
    if (transport.scrubbing) {
      if (!mouse) transport.pointer = undefined;
      return transport.settle();
    }
    if (player.stand !== "playing" || event.type !== "pointerup" || event.button > 0 || event.target !== parts.room) return;
    if (mouse) transport.toggle();
    else if (transport.held && transport.going) transport.hide();
    else transport.show();
  }

  private leave() {
    const { player } = this;
    const { transport, over } = player;
    transport.over = over.album = over.video = false;
    transport.pointer = undefined;
    player.ask();
  }

  private key(event: KeyboardEvent) {
    const { player, parts } = this;
    const { transport } = player;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "tab" && player.stand === "playing") return transport.show();
    if ((event.target === parts.go || event.target instanceof HTMLAnchorElement) && (key === " " || key === "enter")) return;
    const acts: Record<string, () => void> = {
      " ": () => player.toggle(),
      enter: () => player.toggle(),
      arrowleft: () => player.step(-1),
      arrowdown: () => player.step(-1),
      arrowright: () => player.step(1),
      arrowup: () => player.step(1),
      home: () => player.jump(0),
      end: () => player.jump(Infinity),
      f: fullscreen,
      m: () => transport.mute(),
    };
    const act = acts[key];
    if (!act || (event.repeat && !key.startsWith("arrow"))) return;
    event.preventDefault();
    act();
  }
}
