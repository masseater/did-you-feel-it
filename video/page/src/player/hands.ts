import { clamp } from "../../../mv/stage/src/track.ts";
import { fullscreen, spell } from "../../../trailer/src/player/room.ts";
import { MARGIN, PITCH, TOP } from "../../../trailer/src/sheet.ts";
import { SHEET } from "./cover.ts";
import { ALBUM, type Player } from "./player.ts";
import type { Spot } from "./rail.ts";
import { goSign, holdSign } from "./scrawl.ts";

const TARGET = 44;
const OVER = 482;
const FIRST = TOP + MARGIN - OVER;
const GUARD = 700;

export type Parts = {
  room: HTMLElement;
  sleeve: HTMLElement;
  notch: HTMLElement;
  rows: HTMLButtonElement[];
  notes: HTMLElement[];
  caption: HTMLElement;
  all: HTMLButtonElement;
  stage: HTMLElement;
  go: HTMLButtonElement;
  seek: HTMLInputElement;
  back: HTMLButtonElement;
};

const inside = (box: { x: number; y: number; wide: number; high: number }, x: number, y: number) => Math.abs(x - box.x) < Math.max(TARGET, box.wide) / 2 && Math.abs(y - box.y) < Math.max(TARGET, box.high) / 2;

export class Hands {
  private arranged = "";
  private pressed = -GUARD;
  private finger = false;

  constructor(
    private readonly player: Player,
    private readonly parts: Parts,
  ) {
    const { room, sleeve, rows, all, stage, go, seek, back } = parts;
    player.focused = () => this.focus();
    rows.forEach((row, line) => {
      const [from, to] = line < ALBUM ? [FIRST + line * PITCH, FIRST + (line + 1) * PITCH] : [FIRST + ALBUM * PITCH, SHEET];
      Object.assign(row.style, { top: (from / SHEET) * 100 + "%", height: ((to - from) / SHEET) * 100 + "%" });
      row.addEventListener("focus", () => row.matches(":focus-visible") && player.aim(line));
      row.addEventListener("click", () => performance.now() - this.pressed > GUARD && player.press(line));
    });
    sleeve.addEventListener("pointermove", (event) => (event.pointerType === "mouse" || this.finger) && player.aim(this.rowAt(event)));
    sleeve.addEventListener("pointerdown", (event) => this.touch(event));
    sleeve.addEventListener("pointerup", (event) => this.lift(event));
    sleeve.addEventListener("pointercancel", () => this.drop());
    all.addEventListener("click", () => player.toggle());
    back.addEventListener("click", () => this.home());
    go.addEventListener("click", () => player.toggle());
    seek.addEventListener("input", () => player.transport.jump(Number(seek.value)));
    for (const element of [go, seek, back]) for (const name of ["focus", "blur"]) element.addEventListener(name, () => (name === "focus" && element.matches(":focus-visible") ? player.transport.show() : player.ask()));
    stage.addEventListener("pointermove", (event) => this.glide(event));
    stage.addEventListener("pointerdown", (event) => this.grab(event));
    stage.addEventListener("pointerup", (event) => this.release(event));
    stage.addEventListener("pointercancel", (event) => this.release(event));
    stage.addEventListener("pointerleave", () => this.away());
    room.addEventListener("click", () => player.overdue && player.leave());
    room.addEventListener("contextmenu", (event) => event.target instanceof HTMLAnchorElement || event.preventDefault());
    addEventListener("keydown", (event) => this.key(event));
  }

  private rowAt({ clientX: x, clientY: y }: PointerEvent) {
    const box = this.parts.sleeve.getBoundingClientRect();
    if (x < box.left - 6 || x > box.right + 6 || y < box.top || y > box.bottom) return undefined;
    return clamp(Math.floor((((y - box.top) / box.height) * SHEET - FIRST) / PITCH), 0, ALBUM);
  }

  private touch(event: PointerEvent) {
    if (event.pointerType === "mouse") return;
    this.finger = true;
    this.parts.sleeve.setPointerCapture(event.pointerId);
    this.player.aim(this.rowAt(event));
  }

  private lift(event: PointerEvent) {
    if (!this.finger) return;
    const line = this.rowAt(event);
    this.finger = false;
    this.pressed = performance.now();
    if (line === undefined) this.player.aim(undefined);
    else this.player.press(line);
  }

  private drop() {
    this.finger = false;
    this.player.aim(undefined);
  }

  private home() {
    const { player, parts } = this;
    const { line } = player;
    player.leave();
    if (line !== undefined && parts.back.matches(":focus-visible")) requestAnimationFrame(() => parts.rows[line]!.focus());
  }

  private focus(): Spot | undefined {
    const element = document.activeElement;
    if (!element?.matches(":focus-visible")) return undefined;
    return (["go", "seek", "back"] as const).find((name) => this.parts[name] === element);
  }

  private boxes() {
    const { area, rail } = this.player;
    const { mark, song, back } = rail!.bar!;
    const at = (x: number, y: number, wide: number, high: number) => ({ x, y: area.high - y, wide, high });
    return { go: at(mark.x + mark.wide / 2, mark.y, mark.wide, mark.high), seek: at(song.x + song.wide / 2, song.y, song.wide, song.high * 2), back: at(back.x, back.y, back.wide, back.high) };
  }

  arrange(anew = false) {
    const { player, parts } = this;
    const { view, line, aimed, transport, card, diving, rail } = player;
    const { going, held } = transport;
    const open = view === "song" && !!rail?.bar;
    const at = clamp(Math.floor(transport.now + 1e-3), 0, card?.seconds ?? 0);
    const note = aimed ?? line ?? ALBUM;
    const key = [view, open, line, aimed, going, held, diving, at].join();
    if (key === this.arranged && !anew) return;
    this.arranged = key;
    const { room, notch, rows, notes, caption, sleeve, all, stage, go, seek, back } = parts;
    room.dataset.view = open ? "song" : diving ? "dive" : "cover";
    stage.hidden = !open;
    sleeve.inert = caption.inert = open || diving;
    notes.forEach((one, index) => {
      one.hidden = index !== note;
    });
    this.reach();
    notch.hidden = (aimed ?? line) === undefined || open || diving;
    if (!notch.hidden) Object.assign(notch.style, { top: rows[note]!.style.top, height: rows[note]!.style.height });
    rows.forEach((row, index) => (index === line ? row.setAttribute("aria-current", "true") : row.removeAttribute("aria-current")));
    const now = line === undefined ? "play all" : going ? "hold" : "play";
    if (all.dataset.now !== now) {
      all.dataset.now = now;
      all.firstElementChild!.replaceWith(now === "hold" ? holdSign(26, 2.2) : goSign(26, 1.9));
    }
    all.ariaLabel = line === undefined ? "1曲目から順に再生" : going ? "一時停止" : "再生";
    if (open) {
      const box = this.boxes();
      for (const [element, { x, y, wide, high }] of [[go, box.go], [seek, box.seek], [back, box.back]] as const) {
        const [w, h] = [Math.max(TARGET, wide), Math.max(TARGET, high)];
        Object.assign(element.style, { left: x - w / 2 + "px", top: y - h / 2 + "px", width: w + "px", height: h + "px", pointerEvents: held && element !== seek ? "" : "none" });
      }
      if (going && !held) stage.style.cursor = "none";
      go.ariaLabel = going ? "一時停止" : "再生";
      seek.max = String(Math.floor(card!.seconds));
      seek.value = String(at);
      seek.setAttribute("aria-valuetext", spell(at) + "、全体は" + spell(card!.seconds));
    }
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = line === undefined ? "none" : going ? "playing" : "paused";
  }

  reach() {
    const text = this.parts.notes.find((one) => !one.hidden)?.querySelector<HTMLElement>(".text");
    if (text) text.classList.toggle("more", text.scrollHeight - text.clientHeight - text.scrollTop > 6);
  }

  private along(x: number) {
    const { song } = this.player.rail!.bar!;
    return clamp((x - song.x) / song.wide);
  }

  private onLine(x: number, y: number) {
    const { area, rail } = this.player;
    const { song } = rail!.bar!;
    return Math.abs(area.high - y - song.y) < TARGET / 2 && x > song.x - 14;
  }

  private glide({ clientX: x, clientY: y, pointerType }: PointerEvent) {
    const { player, parts } = this;
    const { transport, over, rail } = player;
    if (!rail?.bar) return;
    const mouse = pointerType === "mouse";
    const { go, back } = this.boxes();
    transport.over = mouse && inside(go, x, y);
    over.back = mouse && !transport.over && inside(back, x, y);
    transport.pointer = mouse && !transport.over && !over.back && this.onLine(x, y) ? this.along(x) : undefined;
    if (transport.scrubbing) transport.scrub(this.along(x));
    else if (mouse) transport.show();
    parts.stage.style.cursor = transport.over || over.back || transport.pointer !== undefined ? "pointer" : "default";
  }

  private grab(event: PointerEvent) {
    const { player, parts } = this;
    this.glide(event);
    if (event.button > 0 || event.target !== parts.stage || !player.rail?.bar) return;
    if (!player.transport.held || !this.onLine(event.clientX, event.clientY)) return;
    parts.stage.setPointerCapture(event.pointerId);
    player.transport.scrub(this.along(event.clientX));
  }

  private release(event: PointerEvent) {
    const { transport } = this.player;
    const mouse = event.pointerType === "mouse";
    if (transport.scrubbing) {
      if (!mouse) transport.pointer = undefined;
      return transport.settle();
    }
    if (event.type !== "pointerup" || event.button > 0 || event.target !== this.parts.stage) return;
    if (mouse) transport.toggle();
    else if (transport.held && transport.going) transport.hide();
    else transport.show();
  }

  private away() {
    const { transport, over } = this.player;
    transport.over = over.back = false;
    transport.pointer = undefined;
    this.player.ask();
  }

  private browse(by: number) {
    const { rows } = this.parts;
    const here = rows.indexOf(document.activeElement as HTMLButtonElement);
    const from = here >= 0 ? here : (this.player.aimed ?? this.player.line ?? (by > 0 ? -1 : ALBUM + 1));
    rows[clamp(from + by, 0, ALBUM)]!.focus();
  }

  private key(event: KeyboardEvent) {
    const { player, parts } = this;
    const { transport, view, diving } = player;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    const open = view === "song";
    if (key === "tab" && open) return transport.show();
    const { target } = event;
    if ((key === " " || key === "enter") && (target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement)) return;
    const common = { " ": () => player.toggle(), f: fullscreen, m: () => player.line !== undefined && transport.mute() };
    const acts: Record<string, () => void> = open
      ? { ...common, enter: () => player.toggle(), escape: () => this.home(), backspace: () => this.home(), arrowleft: () => transport.step(-1), arrowright: () => transport.step(1), arrowup: () => player.step(-1), arrowdown: () => player.step(1), home: () => transport.jump(0), end: () => transport.jump(Infinity) }
      : diving
        ? { ...common, escape: () => player.leave() }
        : { ...common, arrowup: () => this.browse(-1), arrowdown: () => this.browse(1), escape: () => (document.activeElement as HTMLElement | null)?.blur() };
    const act = acts[key];
    if (!act || (event.repeat && !key.startsWith("arrow"))) return;
    if (target === parts.seek && key.startsWith("arrow") && !open) return;
    event.preventDefault();
    act();
  }
}
