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
  let available = width - (count - 1) * 3;
  if (available < count * 6 || (width < 44 && count > 1)) {
    if (rows.length === 1) return wrapRows(rows[0].join(" | "), width);
    // Stack wide tables on small screens so each value keeps its label.
    return rows
      .slice(1)
      .flatMap((row, index) => [
        ...(index ? [""] : []),
        ...row.flatMap((value, i) =>
          wrapRows(`${chalk.bold(rows[0][i])}  ${value}`, width),
        ),
      ]);
  }

  // Fit short columns first. Share their spare space among the longer ones.
  const widths = table.header.map((_, i) =>
    rows.reduce((max, row) => Math.max(max, stringWidth(row[i])), 2),
  );
  const order = widths.map((_, i) => i).sort((a, b) => widths[a] - widths[b]);
  for (const [position, i] of order.entries()) {
    const share = Math.floor(available / (count - position));
    widths[i] = Math.min(widths[i], share);
    available -= widths[i];
  }
  return rows.flatMap((row, index) => {
    const cells = row.map((value, i) =>
      wrapAnsi(value, widths[i], { hard: true, trim: true }).split("\n"),
    );
    const lines = Array.from(
      { length: Math.max(...cells.map((c) => c.length)) },
      (_, line) =>
        cells
          .map((cell, i) => {
            const value = cell[line] ?? "";
            const padding = Math.max(0, widths[i] - stringWidth(value));
            const left =
              table.align[i] === "right"
                ? padding
                : table.align[i] === "center"
                  ? Math.floor(padding / 2)
                  : 0;
            return " ".repeat(left) + value + " ".repeat(padding - left);
          })
          .join(chalk.gray(" │ ")),
    );
    if (index) return lines;
    return [
      ...lines.map((line) => chalk.bold(line)),
      chalk.gray(widths.map((w) => "─".repeat(w)).join("─┼─")),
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
