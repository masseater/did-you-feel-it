type Reader = { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> };

const decode = (text: string): Uint8Array<ArrayBuffer> => {
  const quick = Uint8Array as Reader;
  if (quick.fromBase64) return quick.fromBase64(text);
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index);
  return bytes;
};

const parsed = () => new Promise<void>((done) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", () => done(), { once: true }) : done()));
const breathe = () => new Promise<void>((done) => setTimeout(done));

const held = (name: string) => [...document.querySelectorAll(`script[data-name="${name}"]`)];
const whole = held("song.bin").length > 0;

export const read = async (name: string, path: string, told: (share: number) => void = () => {}): Promise<Uint8Array<ArrayBuffer>[]> => {
  if (!whole) {
    const answer = await fetch(path);
    if (!answer.ok) throw new Error(path + " " + answer.status);
    return [new Uint8Array(await answer.arrayBuffer())];
  }
  if (held(name).length === 0) await parsed();
  const parts = held(name);
  const bytes: Uint8Array<ArrayBuffer>[] = [];
  for (const [index, part] of parts.entries()) {
    bytes.push(decode(part.textContent));
    part.remove();
    told((index + 1) / parts.length);
    if (index < parts.length - 1) await breathe();
  }
  return bytes;
};
