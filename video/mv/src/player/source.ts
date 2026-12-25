type Bytes = Uint8Array<ArrayBuffer>;
type Told = (share: number) => void;

const decode = (text: string): Bytes => {
  const quick = Uint8Array as { fromBase64?: (text: string) => Bytes };
  if (quick.fromBase64) return quick.fromBase64(text);
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index);
  return bytes;
};

const parsed = () => new Promise<void>((done) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", () => done(), { once: true }) : done()));
const breathe = () => new Promise<void>((done) => setTimeout(done));
const pieces = (name: string) => [...document.querySelectorAll('script[data-name="' + name + '"]')];

const read = async (parts: Element[], told: Told = () => {}): Promise<Bytes[]> => {
  const bytes: Bytes[] = [];
  for (const part of parts) {
    bytes.push(decode(part.textContent));
    part.remove();
    told(bytes.length / parts.length);
    if (bytes.length < parts.length) await breathe();
  }
  return bytes;
};

export const held = async (name: string, told: Told): Promise<Bytes[]> => {
  await parsed();
  return read(pieces(name), told);
};

export const fetched = async (path: string, told: Told = () => {}): Promise<Bytes[]> => {
  const answer = await fetch(path);
  if (!answer.ok || !answer.body) throw new Error(path + " " + answer.status);
  const whole = Number(answer.headers.get("content-length")) || 8e6;
  const reader = answer.body.getReader();
  const bytes: Bytes[] = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    bytes.push(part.value);
    size += part.value.length;
    told(Math.min(1, size / whole));
  }
  return bytes;
};

export const table = async (name: string, path: string) => {
  const parts = pieces(name);
  return new Blob(parts.length > 0 ? await read(parts) : await fetched(path)).arrayBuffer();
};
