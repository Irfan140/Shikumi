import chalk from "chalk";
import { type Token, type Tokens, marked } from "marked";
import stringWidth from "string-width";
import wrapAnsi from "wrap-ansi";

export function wrapRows(text: string, width: number): string[] {
  return wrapAnsi(text, Math.max(2, width), {
    hard: true,
    trim: false,
  }).split("\n");
}

function inline(tokens: Token[]): string {
  return tokens
    .map((token) => {
      const body = () => inline("tokens" in token ? (token.tokens ?? []) : []);
      switch (token.type) {
        case "strong":
          return chalk.bold(body());
        case "em":
          return chalk.italic(body());
        case "del":
          return chalk.strikethrough(body());
        case "codespan":
          return chalk.cyanBright(token.text);
        case "br":
          return "\n";
        case "link":
        case "image": {
          const label = body() || token.text;
          return chalk.underline.cyan(
            label === token.href || !label
              ? token.href
              : `${label} (${token.href})`,
          );
        }
        case "escape":
          return token.text;
        default:
          return token.raw;
      }
    })
    .join("");
}

function tableRows(table: Tokens.Table, width: number): string[] {
  const rows = [table.header, ...table.rows].map((row) =>
    row.map((cell) => inline(cell.tokens)),
  );
  const count = table.header.length;
  const limit = Math.floor((width - (count - 1) * 3) / count);
  if (limit < 4) return rows.flatMap((row) => wrapRows(row.join(" | "), width));
  const widths = table.header.map((_, i) =>
    rows.reduce(
      (max, row) => Math.max(max, Math.min(limit, stringWidth(row[i]))),
      1,
    ),
  );
  return rows.flatMap((row, index) => {
    const cells = row.map((value, i) => wrapRows(value, widths[i]));
    const lines = Array.from(
      { length: Math.max(...cells.map((c) => c.length)) },
      (_, line) =>
        cells
          .map((cell, i) => {
            const value = cell[line] ?? "";
            return (
              value + " ".repeat(Math.max(0, widths[i] - stringWidth(value)))
            );
          })
          .join(" │ "),
    );
    if (index) return lines;
    return [
      ...lines.map((line) => chalk.bold(line)),
      widths.map((w) => "─".repeat(w)).join("─┼─"),
    ];
  });
}

function blocks(tokens: Token[], width: number): string[] {
  const rows: string[] = [];
  for (const token of tokens) {
    if (token.type === "space" || token.type === "def") continue;
    if (rows.length) rows.push("");
    switch (token.type) {
      case "heading":
        rows.push(
          ...wrapRows(chalk.bold.cyanBright(inline(token.tokens ?? [])), width),
        );
        break;
      case "paragraph":
      case "text":
        rows.push(
          ...wrapRows(token.tokens ? inline(token.tokens) : token.text, width),
        );
        break;
      case "code":
        if (token.lang) rows.push(...wrapRows(chalk.dim(token.lang), width));
        for (const line of wrapRows(token.text, width - 2))
          rows.push(chalk.cyan(`│ ${line}`));
        break;
      case "blockquote":
        for (const line of blocks(token.tokens ?? [], width - 2))
          rows.push(chalk.gray("│ ") + line);
        break;
      case "list":
        token.items.forEach((item: Tokens.ListItem, i: number) => {
          let prefix = token.ordered ? `${Number(token.start) + i}. ` : "• ";
          if (item.task) prefix = item.checked ? "[x] " : "[ ] ";
          const lines = blocks(item.tokens, width - prefix.length);
          lines.forEach((line, n) =>
            rows.push(
              (n ? " ".repeat(prefix.length) : chalk.cyan(prefix)) + line,
            ),
          );
        });
        break;
      case "table":
        rows.push(...tableRows(token as Tokens.Table, width));
        break;
      case "hr":
        rows.push(chalk.gray("─".repeat(Math.max(1, width))));
        break;
      default:
        rows.push(...wrapRows(token.raw.trimEnd(), width));
    }
  }
  return rows;
}

export function markdownRows(text: string, width: number): string[] {
  try {
    return blocks(marked.lexer(text), width);
  } catch {
    return wrapRows(text, width);
  }
}
