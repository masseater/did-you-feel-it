import { Film } from "../../trailer/src/film.ts";
import { FOOT, MARGIN, TOP, WIDE } from "../../trailer/src/sheet.ts";
import { layoutOf, type Shot } from "../../trailer/src/shots.ts";

const held = window as unknown as Record<string, unknown> & { score: string; clips: string };
const bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)).buffer;
const canvas = document.createElement("canvas");
const film = new Film(canvas, bytes(held.score), bytes(held.clips));

export const cover = (size: number): Shot => ({ tip: [size / 2, size / 2], at: [WIDE / 2, (TOP + FOOT) / 2], zoom: size / (WIDE + 2 * MARGIN), drum: 0, turn: 0, lean: 0, flat: true, over: false, pen: { lift: 1, show: 0 } });

Object.assign(held, {
  cover: async (size: number, kind: string, quality?: number) => {
    film.render(film.closing.dark - 0.05, layoutOf(size, size), cover(size));
    const { gl } = film.stage;
    if (gl.getError() || gl.isContextLost()) throw new Error("WebGL");
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, kind, quality));
    const data = new Uint8Array(await blob!.arrayBuffer());
    let text = "";
    for (let at = 0; at < data.length; at += 0x8000) text += String.fromCharCode(...data.subarray(at, at + 0x8000));
    return btoa(text);
  },
});
