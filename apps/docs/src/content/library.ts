import { marked } from "marked";
import { nav } from "./nav";

const files = import.meta.glob<string>("./**/*.md", {
  query: "?raw", import: "default", eager: true,
});

export const pages = nav.flatMap(group => group.items.map(item => {
  const source = files["./" + item.file];
  const sections = source.replaceAll("\r\n", "\n").split(/^## /m).map((part, i) => {
    const title = i ? part.split("\n")[0] : item.title;
    const id = i ? title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "") : "";
    const body = i ? part.slice(title.length) : part;
    const href = "#/docs/" + item.path + (id && "#" + id);
    return { title, id, href, body, tokens: marked.lexer(body) };
  });
  return { ...item, group: group.title, source, sections };
}));

export type Page = typeof pages[number];
export const repo = "https://github.com/Irfan140/Shikumi";
