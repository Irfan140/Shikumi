import type { App } from "../application/bootstrap/create-app.ts";
import { DEFAULT_GROQ_MODEL, DEFAULT_OPENAI_MODEL } from "../config/schema.ts";
import type { Session } from "../sessions/models.ts";
import {
  type SlashMode,
  findSlashCommand,
  matchSlashCommands,
  parseSlash,
  providerSettings,
} from "./slash.ts";

type Choice = {
  label: string;
  detail: string;
  command: string;
};

function modelChoices(app: App): Choice[] {
  const current = app.config.model;
  const choices: Choice[] = [];
  for (const provider of ["groq", "openai"] as const) {
    const { name, apiKey } = providerSettings(app, provider);
    const presets =
      provider === "groq"
        ? [DEFAULT_GROQ_MODEL, "openai/gpt-oss-20b"]
        : [DEFAULT_OPENAI_MODEL, "gpt-4.1-mini"];
    if (current.provider === provider) presets.push(current.name);
    for (const id of new Set([...presets, name])) {
      const active = current.provider === provider && current.name === id;
      choices.push({
        label: `${provider}  ${id}`,
        command: `/model ${provider} ${id}`,
        detail: !apiKey
          ? "key required"
          : active
            ? "current"
            : id === name
              ? "configured"
              : "",
      });
    }
  }
  choices.push({
    label: "mock  demo",
    command: "/model mock",
    detail: app.modelProvider.name === "mock" ? "current" : "offline",
  });
  return choices;
}

export function palette(
  input: string,
  app: App,
  mode: SlashMode,
  sessions: Session[] = [],
): Choice[] {
  const parsed = parseSlash(input);
  if (!parsed) return [];
  const { name, args } = parsed;
  const submenu = /\s/.test(input);
  if (submenu && name === "sessions") {
    return sessions
      .filter((s) =>
        `${s.title ?? ""} ${s.id}`.toLowerCase().includes(args.toLowerCase()),
      )
      .map((s) => ({
        label: s.title || "Untitled",
        detail: `${s.id.slice(0, 8)} · ${s.updatedAt.slice(0, 16).replace("T", " ")} UTC`,
        command: `/resume ${s.id}`,
      }));
  }
  if (submenu && (name === "model" || name === "models")) {
    const query = args.toLowerCase().replace(/\s+/g, " ");
    const [token, ...rest] = query.split(" ");
    const byProvider = ["openai", "groq", "mock"].some((provider) =>
      provider.startsWith(token),
    );
    const matches = modelChoices(app).filter((item) => {
      const [, provider, id = "demo"] = item.command.split(" ");
      if (byProvider)
        return (
          provider.startsWith(token) &&
          id.toLowerCase().includes(rest.join(" "))
        );
      return id.toLowerCase().includes(query);
    });
    if (
      /^(groq|openai|mock)\s+\S+$/i.test(args) &&
      !matches.some((item) => item.command === input.trim())
    ) {
      matches.push({
        label: args,
        detail: "custom ID",
        command: input.trim(),
      });
    }
    const exact = matches.findIndex(
      (item) => item.command.toLowerCase() === input.trim().toLowerCase(),
    );
    if (exact > 0 && matches[exact].detail !== "custom ID")
      matches.unshift(...matches.splice(exact, 1));
    return matches;
  }
  if (submenu && name === "settings") {
    const m = app.config.model;
    return [
      { label: "Model", detail: `${m.provider}/${m.name}`, command: "/model" },
      { label: "PLAN", detail: "Read-only", command: "/plan" },
      { label: "AGENT", detail: "Full access", command: "/agent" },
      {
        label: "Sessions",
        detail: "Recent conversations",
        command: "/sessions",
      },
      {
        label: "Tool output",
        detail: "Toggle details · Ctrl+T",
        command: "/details",
      },
      { label: "Status", detail: "Session and usage", command: "/status" },
      {
        label: "MCP",
        detail: `${app.mcpManager.clientMap.size} connected`,
        command: "/mcp",
      },
      {
        label: "Reconnect MCP",
        detail: "Restart configured connections",
        command: "/mcp reconnect",
      },
      {
        label: "Configuration",
        detail: "View redacted settings",
        command: "/config",
      },
    ]
      .filter((item) => item.label.toLowerCase().includes(args.toLowerCase()))
      .map((item) =>
        item.command === `/${mode}`
          ? { ...item, detail: `current · ${item.detail}` }
          : item,
      );
  }
  const exact = findSlashCommand(name);
  return (exact ? [exact] : matchSlashCommands(name)).map((cmd) => ({
    label: `/${cmd.name}${cmd.usage ? ` ${cmd.usage}` : ""}`,
    detail: cmd.description,
    command: `/${cmd.name}${args ? ` ${args}` : ""}`,
  }));
}
