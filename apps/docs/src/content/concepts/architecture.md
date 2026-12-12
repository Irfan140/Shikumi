# Architecture

The interactive terminal and the headless CLI use the same agent loop. Both consume a stream of events. The documentation site runs separately as a static Vite app.

## Application startup

The CLI calls `createApp()` to load configuration, open the session database and construct the runtime. It registers built-in tools, creates the MCP manager and selects the model provider. The CLI connects configured stdio servers before the first prompt.

## Request flow

1. The UI or headless CLI calls `AgentLoop.run()`. The loop records the user message and asks `ContextManager` to assemble recent history.
2. The loop reads tool definitions from `ToolRegistry` and calls `ModelProvider.stream()`. Text deltas go to the active interface.
3. For each proposed tool call, `needsPermission()` determines whether approval is necessary. After approval, `ToolExecutor` looks up the tool, validates its arguments and executes it.
4. The loop records assistant messages and tool results in the in-memory store and, when available, SQLite. It requests another model response until it receives a final answer or reaches the iteration limit.

## Source map

| Area | Start here |
| --- | --- |
| Command routing | `src/cli/index.ts` |
| Composition | `src/application/bootstrap/create-app.ts` |
| Terminal rendering | `src/ui/app.tsx` and `src/ui/viewport.ts` |
| Streaming and cancellation | `src/agent/runtime/agent-loop.ts` |
| Model clients | `src/agent/models/providers/openai-provider.ts` |
| Permission rules | `src/agent/permissions/permissions.ts` |
| Tool validation | `src/agent/tools/tool-executor.ts` |
| External servers | `src/mcp/manager/mcp-manager.ts` |
| Storage | `src/sessions/repository.ts` |

For the order of events and stop conditions, see [Agent runtime](#/docs/agent-runtime).
