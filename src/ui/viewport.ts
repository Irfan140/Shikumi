import { stripVTControlCharacters } from "node:util";
import chalk from "chalk";
import stringWidth from "string-width";
import type { Item } from "./items.ts";
import { markdownRows, wrapRows } from "./markdown.ts";

function clean(value: string) {
  return stripVTControlCharacters(value)
    .replace(/\r\n?/g, "\n")
    .replaceAll("\t", "    ");
}

function itemRows(item: Item, width: number): string[] {
  if (item.kind === "system") {
    const color = item.text.startsWith("✗") ? chalk.redBright : chalk.white;
    return wrapRows(clean(item.text), width - 2).map((line, i) =>
      color((i ? "  " : "─ ") + line),
    );
  }
  if (item.kind === "tool") {
    const color =
      item.status === "running"
        ? chalk.yellow
        : item.status === "done"
          ? chalk.green
          : chalk.red;
    const icon =
      item.status === "running" ? "◐" : item.status === "done" ? "✓" : "✗";
    const title =
      color(`${icon} ${clean(item.name)}`) + chalk.gray(`  ${item.status}`);
    return [
      ...wrapRows(title, width - 2),
      ...(item.detail
        ? wrapRows(chalk.gray(clean(item.detail)), width - 2)
        : []),
    ].map((line) => `  ${line}`);
  }
  const agent = item.kind === "agent";
  const streaming = agent && item.streaming;
  const text = clean(item.text);
  if (agent && !streaming && !text.trim()) return [];
  const color = agent
    ? streaming
      ? chalk.yellow
      : chalk.green
    : chalk.cyanBright;
  const inner = width - 4;
  const title = agent ? (streaming ? "● Shikumi …" : "● Shikumi") : "▶ You";
  const lines = agent ? markdownRows(text, inner) : wrapRows(text, inner);
  const edge = "─".repeat(width - 2);
  return [
    color(`╭${edge}╮`),
    ...[color.bold(title), ...lines].map(
      (line) =>
        color("│ ") +
        line +
        " ".repeat(Math.max(0, inner - stringWidth(line))) +
        color(" │"),
    ),
    color(`╰${edge}╯`),
  ];
}

// Updates replace items. Cache unchanged rows without retaining old sessions.
const cache = new WeakMap<Item, { width: number; rows: string[] }>();
export function conversationRows(items: Item[], termWidth: number): string[] {
  const width = Math.max(8, termWidth - 2);
  return items.flatMap((item) => {
    const saved = cache.get(item);
    if (saved?.width === width) return saved.rows;
    const rows = itemRows(item, width);
    cache.set(item, { width, rows });
    return rows;
  });
}
