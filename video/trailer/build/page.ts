const PIECE = 2 ** 20;

export const MODULE = '<script type="module" src="./src/player/main.ts"></script>';

export const held = (name: string, coded: string) => {
  const parts: string[] = [];
  for (let at = 0; at < coded.length; at += PIECE) parts.push('<script type="text/plain" data-name="' + name + '">' + coded.slice(at, at + PIECE) + "</script>");
  return parts.join("\n");
};

export const inline = (code: string) => "<script>" + code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--") + "</script>";

export const linksOf = (places: Record<string, string>) => Object.fromEntries(Object.entries(places).map(([name, place]) => ['href="#' + name + '"', place ? 'href="' + place + '"' : ""]));

export const filled = (html: string, parts: Record<string, string>) => {
  let page = html;
  for (const [from, to] of Object.entries(parts)) {
    if (page.split(from).length !== 2) throw new Error("the page must hold this once: " + from);
    page = page.replace(from, () => to);
  }
  return page;
};
