import { resolve } from "node:path";
import {
  ContextManager,
  defaultSystemPrompt,
} from "../../agent/context/context-manager.ts";
import { InMemoryMessageStore } from "../../agent/context/message-store.ts";
import { createModelProvider } from "../../agent/models/providers/openai-provider.ts";
import { AgentLoop } from "../../agent/runtime/agent-loop.ts";
import { RunManager } from "../../agent/runtime/run-manager.ts";
import { ToolRegistry } from "../../agent/tools/tool-registry.ts";
import { loadConfig } from "../../config/config.ts";
import { openDatabase } from "../../infrastructure/database/sqlite.ts";
import { createLogger } from "../../infrastructure/logging/logger.ts";
import { McpManager } from "../../mcp/manager/mcp-manager.ts";
import {
  InMemorySessionRepository,
  SqliteMessageRepository,
  SqliteSessionRepository,
} from "../../sessions/repository.ts";
import { SessionManager } from "../../sessions/session-manager.ts";
import { registerBuiltInTools } from "../../tools/index.ts";

export type App = Awaited<ReturnType<typeof createApp>>;

export async function createApp(overrides?: { workspaceRoot?: string }) {
  const projectRoot = resolve(overrides?.workspaceRoot ?? process.cwd());
  const config = loadConfig(projectRoot);
  const workspaceRoot = config.workspace.root;
  const logger = createLogger(config.logging.level);

  let sessionRepo: SqliteSessionRepository | InMemorySessionRepository;
  let messageRepo: SqliteMessageRepository | null = null;
  let db: ReturnType<typeof openDatabase> | null = null;
  try {
    db = openDatabase(resolve(projectRoot, config.persistence.sqlitePath));
    sessionRepo = new SqliteSessionRepository(db);
    messageRepo = new SqliteMessageRepository(db);
  } catch {
    sessionRepo = new InMemorySessionRepository();
  }

  const sessionManager = new SessionManager(sessionRepo, messageRepo as never);
  const toolRegistry = new ToolRegistry();
  registerBuiltInTools(toolRegistry);

  const mcpManager = new McpManager(config, toolRegistry);

  const modelProvider = createModelProvider({
    provider: config.model.provider,
    apiKey: config.model.apiKey,
    baseUrl: config.model.baseUrl,
    model: config.model.name,
  });

  const messageStore = new InMemoryMessageStore();

  const mcpNames = Object.keys(config.mcpServers);
  const contextManager = new ContextManager(messageStore, {
    systemPrompt: defaultSystemPrompt(workspaceRoot, { mcpServers: mcpNames }),
  });
  const runManager = new RunManager();

  const agentLoop = new AgentLoop({
    modelProvider,
    contextManager,
    toolRegistry,
    messageRepo: messageRepo ?? undefined,
    runManager,
    workspaceRoot: config.workspace.root,
    workingDirectory: workspaceRoot,
    modelName: config.model.name,
  });

  // Sessions whose history has already been loaded into the in-memory
  // store. Without this, every prompt would re-append the same DB rows and
  // duplicate context on each turn.
  const preloadedSessions = new Set<string>();
  async function preloadSession(sessionId: string) {
    if (preloadedSessions.has(sessionId)) return;
    preloadedSessions.add(sessionId);
    if (!messageRepo) return;
    const existing = await messageStore.getBySession(sessionId);
    if (existing.length > 0) return;
    const msgs = await messageRepo.getBySession(sessionId);
    for (const m of msgs) {
      await messageStore.append(sessionId, "preload", m);
    }
  }

  return {
    config,
    initialModel: config.model,
    logger,
    db,
    sessionRepo,
    messageRepo,
    messageStore,
    contextManager,
    sessionManager,
    toolRegistry,
    mcpManager,
    modelProvider,
    agentLoop,
    runManager,
    workspaceRoot,
    preloadSession,
    async shutdown() {
      await mcpManager.closeAll();
      try {
        db?.close();
      } catch {}
    },
  };
}
