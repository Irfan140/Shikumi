import { stripVTControlCharacters } from "node:util";
import chalk from "chalk";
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
    const badge =
      item.status === "running"
        ? chalk.yellow("…")
        : item.status === "done"
          ? chalk.green("✓")
          : item.status === "stopped"
            ? chalk.yellow("■")
            : chalk.red("✗");
    return [
      ...wrapRows(`${badge} ${clean(item.name)}`, width - 2),
      ...(item.detail
        ? wrapRows(chalk.gray(clean(item.detail)), width - 2)
        : []),
    ].map((line) => `  ${line}`);
  }
  const text = clean(item.text);
  if (!text.trim()) return [];
  if (item.kind === "user") {
    return [
      "",
      chalk.cyanBright.bold("You"),
      ...wrapRows(text, width - 2).map((line) => chalk.cyan("│ ") + line),
    ];
  }
  return ["", chalk.bold("Shikumi"), ...markdownRows(text, width)];
}

type ToolItem = Extract<Item, { kind: "tool" }>;
function summarize(tools: ToolItem[], width: number) {
  const failed = tools.filter((t) => t.status === "error").length;
  const stopped = tools.some((t) => t.status === "stopped");
  const names = new Set(tools.map((t) => t.name));
  const label =
    names.size === 1 && names.has("web_search")
      ? tools.length === 1
        ? "web search"
        : "web searches"
      : tools.length === 1
        ? clean(tools[0].name).replaceAll("_", " ")
        : "tool calls";
  const status = failed
    ? chalk.red(` · ${failed} failed`)
    : stopped
      ? chalk.yellow(" · stopped")
      : "";
  return wrapRows(
    `  ${chalk.gray("↳")} ${tools.length > 1 ? `${tools.length} ` : ""}${label}${status}  ${chalk.gray("Ctrl+T details")}`,
    width,
  );
}

// Updates replace items. Cache unchanged rows without retaining old sessions.
const cache = new WeakMap<Item, { width: number; rows: string[] }>();
export function conversationRows(
  items: Item[],
  termWidth: number,
  details = false,
): string[] {
  const width = Math.max(8, termWidth - 2);
  const output: string[] = [];
  let tools: ToolItem[] = [];
  for (const item of items) {
    if (item.kind === "agent" && !item.text.trim()) continue;
    if (!details && item.kind === "tool") {
      if (item.status !== "running") tools.push(item);
      continue;
    }
    if (tools.length) {
      output.push(...summarize(tools, width));
      tools = [];
    }
    let saved = cache.get(item);
    if (saved?.width !== width) {
      saved = { width, rows: itemRows(item, width) };
      cache.set(item, saved);
    }
    output.push(...saved.rows);
  }
  if (tools.length) output.push(...summarize(tools, width));
  return output;
}
