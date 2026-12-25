import { readFileSync } from "node:fs";
import { REPO } from "../../trailer/build/score.ts";
import { MOTION } from "../../mv/src/player/words.ts";
import type { Card } from "../src/card.ts";

const CREDITS = MOTION + " Every line on these sheets is drawn by code from this data and the songs.";

const safe = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const linked = (text: string) => {
  let out = "";
  let rest = text;
  for (;;) {
    const middle = rest.indexOf("](");
    const open = rest.lastIndexOf("[", middle);
    const close = rest.indexOf(")", middle);
    if (middle < 0 || open < 0 || close < 0) return out + safe(rest);
    out += safe(rest.slice(0, open)) + '<a href="' + safe(rest.slice(middle + 2, close)) + '">' + safe(rest.slice(open + 1, middle)) + "</a>";
    rest = rest.slice(close + 1);
  }
};

const article = (tag: string, title: string, inner: string) => ["<article>", "<" + tag + ' data-hand="' + safe(title) + '">' + safe(title) + "</" + tag + ">", '<div class="text" tabindex="-1">' + inner + "</div>", "</article>"].join("");

export const notesOf = (cards: Card[]) => {
  const [head, ...songs] = readFileSync(REPO + "/liner-notes.md", "utf8").split("\n## ");
  const paragraphs = (text: string) =>
    text
      .split("\n\n")
      .slice(1)
      .map((one) => "<p>" + linked(one.trim()) + "</p>")
      .join("");
  if (songs.length !== cards.length) throw new Error("the liner notes hold " + songs.length + " songs");
  const pages = songs.map((text, index) => {
    const title = text.slice(text.indexOf(" ") + 1, text.indexOf("\n"));
    if (title !== cards[index]!.title) throw new Error("the liner notes call song " + (index + 1) + " " + title);
    return article("h2", title, paragraphs(text));
  });
  return [...pages, article("h1", "Did You Feel It?", '<p class="how">段を押すと、その曲が鳴る。<br>光と線が速く動く場面がある。</p>' + paragraphs(head!) + '<p class="thanks" lang="en">' + safe(CREDITS) + "</p>")].join("\n");
};

export const rowsOf = (cards: Card[]) => [...cards.map(({ title }, index) => '<button type="button" aria-label="' + (index + 1) + "曲目 " + safe(title) + ' を再生"></button>'), '<button type="button" aria-label="1曲目から順に再生"></button>'].join("\n");
