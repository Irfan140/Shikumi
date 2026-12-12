import type { ModelMessage } from "../agent/models/model-types.ts";
import { createModelProvider } from "../agent/models/providers/openai-provider.ts";
import type { App } from "../application/bootstrap/create-app.ts";
import { redactConfigSecrets } from "../config/redact.ts";
import { DEFAULT_GROQ_MODEL, DEFAULT_OPENAI_MODEL } from "../config/schema.ts";
import { tracingStatus } from "../infrastructure/tracing/index.ts";

export type SlashSayKind = "system" | "agent" | "user";

export type HistoryItem =
  | { kind: "user"; text: string }
  | { kind: "agent"; text: string }
  | { kind: "tool"; name: string; detail: string };

export type SlashMode = "plan" | "agent";

export type SlashContext = {
  app: App;
  sessionId: string | undefined;
  setSessionId: (id: string | undefined) => void;
  setTitle?: (title: string | undefined) => void;
  say: (text: string, kind?: SlashSayKind) => void;
  renderHistory: (items: HistoryItem[]) => void;
  clear: () => void;
  getMode: () => SlashMode;
  setMode: (m: SlashMode) => void;
  toggleDetails?: () => void;
  openMenu?: (menu: "settings" | "model" | "sessions") => void | Promise<void>;
  exit: () => void;
};

export type SlashCommand = {
  name: string;
  description: string;
  usage: string;
  run: (args: string, ctx: SlashContext) => Promise<void>;
};

export function parseSlash(
  input: string,
): { name: string; args: string } | null {
  if (!input.startsWith("/")) return null;
  const rest = input.slice(1).trim();
  if (!rest) return { name: "", args: "" };
  const sp = rest.search(/\s/);
  if (sp === -1) return { name: rest.toLowerCase(), args: "" };
  return {
    name: rest.slice(0, sp).toLowerCase(),
    args: rest.slice(sp + 1).trim(),
  };
}

export function matchSlashCommands(token: string): SlashCommand[] {
  const t = token.toLowerCase();
  return SLASH_COMMANDS.filter((c) => c.name.startsWith(t));
}

const ALIASES: Record<string, string> = {
  models: "model",
  switch: "resume",
  exit: "quit",
};

export function findSlashCommand(name: string): SlashCommand | undefined {
  const n = name.toLowerCase();
  return (
    SLASH_COMMANDS.find((c) => c.name === n) ??
    (ALIASES[n] ? SLASH_COMMANDS.find((c) => c.name === ALIASES[n]) : undefined)
  );
}

export async function runSlashCommand(
  input: string,
  ctx: SlashContext,
): Promise<{ handled: boolean }> {
  const parsed = parseSlash(input);
  if (!parsed || !parsed.name) return { handled: false };
  let cmd = findSlashCommand(parsed.name);
  if (!cmd) {
    // Unique-prefix completion: "/ren" runs /rename.
    const matches = matchSlashCommands(parsed.name);
    if (matches.length === 1) cmd = matches[0];
  }
  if (!cmd) {
    ctx.say(
      `Unknown command /${parsed.name}. Type /help for all commands.`,
      "system",
    );
    return { handled: true };
  }
  await cmd.run(parsed.args, ctx);
  return { handled: true };
}

/** Flatten stored messages into renderable history items (for /resume). */
export function toHistoryItems(messages: ModelMessage[]): HistoryItem[] {
  const nameById = new Map<string, string>();
  const out: HistoryItem[] = [];
  for (const m of messages) {
    for (const tc of m.toolCalls ?? []) nameById.set(tc.id, tc.name);
    if (m.role === "user") {
      out.push({ kind: "user", text: m.content });
    } else if (m.role === "assistant") {
      if (m.content) out.push({ kind: "agent", text: m.content });
    } else if (m.role === "tool") {
      out.push({
        kind: "tool",
        name: nameById.get(m.toolCallId ?? "") ?? "tool",
        detail: m.content.slice(0, 600),
      });
    }
  }
  return out;
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

function fmtWhen(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}

async function getOrCreateSessionId(ctx: SlashContext): Promise<string | null> {
  if (ctx.sessionId) return ctx.sessionId;
  ctx.say("No active session yet — send a message first.", "system");
  return null;
}

const helpCommand: SlashCommand = {
  name: "help",
  description: "List all slash commands",
  usage: "",
  run: async (_args, ctx) => {
    const lines = SLASH_COMMANDS.map(
      (c) => `  /${c.name}${c.usage ? ` ${c.usage}` : ""} — ${c.description}`,
    );
    ctx.say(`Commands:\n${lines.join("\n")}`, "system");
  },
};

const statusCommand: SlashCommand = {
  name: "status",
  description: "Show session, model, mode, and usage info",
  usage: "",
  run: async (_args, ctx) => {
    const { app } = ctx;
    const m = app.config.model;
    const mcpConfigured = Object.keys(app.config.mcpServers);
    const connected = app.mcpManager.clientMap.size;
    let msgCounts = "no active session";
    let toolCalls = 0;
    if (ctx.sessionId) {
      const msgs = await app.messageStore.getBySession(ctx.sessionId);
      const users = msgs.filter((x) => x.role === "user").length;
      const assistants = msgs.filter((x) => x.role === "assistant").length;
      const tools = msgs.filter((x) => x.role === "tool").length;
      for (const x of msgs) toolCalls += x.toolCalls?.length ?? 0;
      msgCounts = `${msgs.length} messages (you ${users} · agent ${assistants} · tools ${tools})`;
    }
    ctx.say(
      [
        `session: ${ctx.sessionId ? `${shortId(ctx.sessionId)} — ${msgCounts}` : "(new)"}`,
        `model: ${m.provider}/${m.name}${m.apiKey ? "" : " (no key — Mock)"}`,
        `mode: ${ctx.getMode() === "plan" ? "PLAN (read-only)" : "AGENT (full)"}`,
        `tracing: ${tracingStatus()}`,
        `tool calls this session: ${toolCalls}`,
        `mcp: ${mcpConfigured.length} configured (${mcpConfigured.join(", ") || "none"}) · ${connected} connected`,
      ].join("\n"),
      "system",
    );
  },
};

const newCommand: SlashCommand = {
  name: "new",
  description: "Start a fresh session",
  usage: "",
  run: async (_args, ctx) => {
    const s = await ctx.app.sessionManager.create(
      ctx.app.workspaceRoot,
      ctx.app.workspaceRoot,
    );
    ctx.setSessionId(s.id);
    ctx.setTitle?.(undefined);
    ctx.renderHistory([]);
    ctx.say(
      `New session ${shortId(s.id)} • ${ctx.app.config.model.provider}/${ctx.app.config.model.name}`,
      "system",
    );
  },
};

const sessionsCommand: SlashCommand = {
  name: "sessions",
  description: "List previous sessions",
  usage: "",
  run: async (_args, ctx) => {
    if (ctx.openMenu) return ctx.openMenu("sessions");
    const list = await ctx.app.sessionManager.list(10);
    if (!list.length) {
      ctx.say("No previous sessions. Send a message to start one.", "system");
      return;
    }
    const current = ctx.sessionId;
    const lines = list.map(
      (s) =>
        `  ${shortId(s.id)}${s.id === current ? " *" : "  "} ${s.title ?? "(untitled)"} · ${fmtWhen(s.updatedAt)}`,
    );
    ctx.say(
      `Recent sessions (* = current):\n${lines.join("\n")}\n/resume <id> to switch · /rename <title> to title this one`,
      "system",
    );
  },
};

async function switchToSession(id: string, ctx: SlashContext): Promise<void> {
  const s = await ctx.app.sessionManager.get(id);
  if (!s) {
    ctx.say(`Session not found: ${id}`, "system");
    return;
  }
  await ctx.app.preloadSession(id);
  ctx.setSessionId(id);
  ctx.setTitle?.(s.title);
  const msgs = await ctx.app.messageStore.getBySession(id);
  ctx.renderHistory(toHistoryItems(msgs));
  ctx.say(
    `Switched to session ${shortId(id)}${s.title ? ` — ${s.title}` : ""} (${msgs.length} messages)`,
    "system",
  );
}

const resumeCommand: SlashCommand = {
  name: "resume",
  description: "Switch to a previous session",
  usage: "<id>",
  run: async (args, ctx) => {
    if (!args) {
      ctx.say("Usage: /resume <id> — see /sessions", "system");
      return;
    }
    const list = await ctx.app.sessionManager.list(50, args);
    const exact = list.find((s) => s.id === args);
    if (exact) {
      await switchToSession(exact.id, ctx);
      return;
    }

    if (list.length === 1) {
      await switchToSession(list[0].id, ctx);
    } else if (list.length > 1) {
      ctx.say(
        `Ambiguous id — matches:\n${list.map((s) => `  ${shortId(s.id)} ${s.title ?? "(untitled)"}`).join("\n")}`,
        "system",
      );
    } else {
      ctx.say(`No session starts with "${args}". See /sessions.`, "system");
    }
  },
};

const renameCommand: SlashCommand = {
  name: "rename",
  description: "Title the current session",
  usage: "<title>",
  run: async (args, ctx) => {
    const sid = await getOrCreateSessionId(ctx);
    if (!sid) return;
    if (!args) {
      const s = await ctx.app.sessionManager.get(sid);
      ctx.say(
        s?.title
          ? `Session ${shortId(sid)} is titled "${s.title}"`
          : `Session ${shortId(sid)} has no title yet. Usage: /rename <title>`,
        "system",
      );
      return;
    }
    await ctx.app.sessionManager.rename(sid, args);
    ctx.setTitle?.(args);
    ctx.say(`Session ${shortId(sid)} renamed to "${args}"`, "system");
  },
};

const settingsCommand: SlashCommand = {
  name: "settings",
  description: "Model, mode, sessions and connections",
  usage: "",
  run: async (_, ctx) => {
    if (ctx.openMenu) ctx.openMenu("settings");
    else await statusCommand.run("", ctx);
  },
};

export function providerSettings(app: App, provider: "openai" | "groq") {
  const saved =
    provider === app.initialModel.provider ? app.initialModel : undefined;
  const groq = provider === "groq";
  return {
    name:
      saved?.name ||
      (groq ? process.env.GROQ_MODEL : process.env.OPENAI_MODEL) ||
      (groq ? DEFAULT_GROQ_MODEL : DEFAULT_OPENAI_MODEL),
    apiKey:
      saved?.apiKey ||
      (groq ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY),
    baseUrl:
      saved?.baseUrl ||
      (groq ? process.env.GROQ_BASE_URL : process.env.OPENAI_BASE_URL),
  };
}

const modelCommand: SlashCommand = {
  name: "model",
  description: "Choose a model or type a provider and model ID",
  usage: "[provider] [name]",
  run: async (args, ctx) => {
    const { app } = ctx;
    const m = app.config.model;
    if (!args) {
      if (ctx.openMenu) return ctx.openMenu("model");
      ctx.say(
        `model: ${m.provider}/${m.name}${m.apiKey ? "" : " (no key — Mock)"}\nSwitch: /model groq · /model openai gpt-4o-mini · /model groq openai/gpt-oss-20b`,
        "system",
      );
      return;
    }
    const [providerRaw, ...nameParts] = args.split(/\s+/);
    const provider = providerRaw.toLowerCase();
    if (provider !== "openai" && provider !== "groq" && provider !== "mock") {
      ctx.say(
        `Unknown provider "${providerRaw}". Use openai, groq, or mock.`,
        "system",
      );
      return;
    }
    if (provider === "mock") {
      const mockName = nameParts.join(" ") || "demo";
      app.config.model = { provider: "mock", name: mockName };
      app.modelProvider = createModelProvider({ provider, model: mockName });
      app.agentLoop.setModelProvider(app.modelProvider, mockName);
      ctx.say(`Model → mock/${mockName} (demo responses)`, "system");
      return;
    }
    const {
      apiKey,
      baseUrl,
      name: defaultName,
    } = providerSettings(app, provider);
    const name = nameParts.join(" ") || defaultName;
    if (!apiKey) {
      const envVar = provider === "groq" ? "GROQ_API_KEY" : "OPENAI_API_KEY";
      ctx.say(
        `No key for ${provider}. Set ${envVar}, run \`shikumi setup\`, or \`shikumi config set model.apiKey <key>\` first.`,
        "system",
      );
      return;
    }
    app.config.model = { provider, name, apiKey, baseUrl };
    app.modelProvider = createModelProvider({
      provider,
      apiKey,
      baseUrl,
      model: name,
    });
    app.agentLoop.setModelProvider(app.modelProvider, name);
    ctx.say(`Model → ${provider}/${name}`, "system");
  },
};

const planCommand: SlashCommand = {
  name: "plan",
  description: "Switch to PLAN mode (read-only)",
  usage: "",
  run: async (_args, ctx) => {
    ctx.setMode("plan");
    ctx.say("→ PLAN (read-only)", "system");
  },
};

const agentCommand: SlashCommand = {
  name: "agent",
  description: "Switch to AGENT mode (full access)",
  usage: "",
  run: async (_args, ctx) => {
    ctx.setMode("agent");
    ctx.say("→ AGENT (full access)", "system");
  },
};

const detailsCommand: SlashCommand = {
  name: "details",
  description: "Expand or collapse tool output (Ctrl+T)",
  usage: "",
  run: async (_, ctx) => ctx.toggleDetails?.(),
};

const toolsCommand: SlashCommand = {
  name: "tools",
  description: "List available tools",
  usage: "",
  run: async (_args, ctx) => {
    const tools = ctx.app.toolRegistry.list();
    const lines = tools.map(
      (t) => `  ${t.name} — ${t.description.slice(0, 90)}`,
    );
    ctx.say(
      `${tools.length} tools${ctx.getMode() === "plan" ? " (PLAN hides write/run tools)" : ""}:\n${lines.join("\n")}`,
      "system",
    );
  },
};

const mcpCommand: SlashCommand = {
  name: "mcp",
  description: "Show MCP servers or reconnect",
  usage: "[reconnect]",
  run: async (args, ctx) => {
    const { app } = ctx;
    if (args.toLowerCase() === "reconnect") {
      await app.mcpManager.closeAll();
      await app.mcpManager.connectAll().catch(() => {});
      ctx.say(
        `MCP reconnected — ${app.mcpManager.clientMap.size} server(s) connected.`,
        "system",
      );
      return;
    }
    const entries = Object.entries(app.config.mcpServers);
    if (!entries.length) {
      ctx.say(
        "No MCP servers configured. Add them under mcpServers in .shikumi/config.json.",
        "system",
      );
      return;
    }
    const lines = entries.map(([name, entry]) => {
      const connected = app.mcpManager.clientMap.has(name);
      const via =
        entry.transport === "stdio"
          ? `${entry.command} ${(entry.args ?? []).join(" ")}`.trim()
          : entry.url;
      return `  ${connected ? "●" : "○"} ${name} (${entry.transport}: ${via})`;
    });
    ctx.say(
      `MCP servers:\n${lines.join("\n")}\n/mcp reconnect to retry`,
      "system",
    );
  },
};

const configCommand: SlashCommand = {
  name: "config",
  description: "Show config (keys redacted)",
  usage: "",
  run: async (_args, ctx) => {
    const cfg = ctx.app.config;
    ctx.say(JSON.stringify(redactConfigSecrets(cfg), null, 2), "system");
  },
};

const clearCommand: SlashCommand = {
  name: "clear",
  description: "Clear the screen",
  usage: "",
  run: async (_args, ctx) => {
    ctx.clear();
  },
};

const quitCommand: SlashCommand = {
  name: "quit",
  description: "Exit Shikumi",
  usage: "",
  run: async (_args, ctx) => {
    ctx.exit();
  },
};

export const SLASH_COMMANDS: SlashCommand[] = [
  helpCommand,
  statusCommand,
  settingsCommand,
  newCommand,
  sessionsCommand,
  resumeCommand,
  renameCommand,
  modelCommand,
  planCommand,
  agentCommand,
  detailsCommand,
  toolsCommand,
  mcpCommand,
  configCommand,
  clearCommand,
  quitCommand,
];
