import { tracingAvailable } from "../../infrastructure/tracing/index.ts";
import type { MessageRepository } from "../../sessions/repository.ts";
import type { ContextManager } from "../context/context-manager.ts";
import type { ModelProvider } from "../models/model-provider.ts";
import type { ModelMessage } from "../models/model-types.ts";
import { BUILT_IN_TOOLS, needsPermission } from "../permissions/permissions.ts";
import { ToolExecutor } from "../tools/tool-executor.ts";
import type { ToolRegistry } from "../tools/tool-registry.ts";
import type { ToolContext } from "../tools/tool.ts";
import { interruptible, interruptibleStream } from "./cancellation.ts";
import type { AgentEvent } from "./events.ts";
import type { RunManager } from "./run-manager.ts";

type RunOptions = { mode?: string; signal?: AbortSignal };

export type PermissionHandler = (
  toolName: string,
  toolCallId: string,
  input: unknown,
  mode: string,
) => Promise<"allow" | "deny" | "always">;

export type AgentLoopOpts = {
  modelProvider: ModelProvider;
  contextManager: ContextManager;
  toolRegistry: ToolRegistry;
  messageRepo?: MessageRepository;
  runManager: RunManager;
  workspaceRoot: string;
  workingDirectory: string;
  maxIterations?: number;
  modelName: string;
  getMode?: () => string;
  requestPermission?: PermissionHandler;
};

export class AgentLoop {
  private toolExecutor: ToolExecutor;
  constructor(private opts: AgentLoopOpts) {
    this.toolExecutor = new ToolExecutor(opts.toolRegistry);
  }

  setInteractionHandlers(
    getMode: () => string,
    requestPermission: PermissionHandler,
  ) {
    this.opts.getMode = getMode;
    this.opts.requestPermission = requestPermission;
  }

  /** Swap the model provider at runtime (used by `/model` in the TUI). */
  setModelProvider(provider: ModelProvider, modelName: string): void {
    this.opts.modelProvider = provider;
    this.opts.modelName = modelName;
  }

  async *run(
    sessionId: string,
    userInput: string,
    runOpts?: RunOptions,
  ): AsyncIterable<AgentEvent> {
    const trace = await interruptible(
      tracingAvailable(),
      runOpts?.signal,
    ).catch(() => false);
    if (trace) {
      let traced:
        | ((
            sessionId: string,
            userInput: string,
            runOpts?: RunOptions,
          ) => AsyncIterable<AgentEvent>)
        | undefined;
      try {
        const { traceable } = await import("langsmith/traceable");
        traced = (
          traceable as unknown as (
            fn: typeof this._run,
            cfg: unknown,
          ) => typeof this._run
        )(this._run.bind(this) as unknown as typeof this._run, {
          name: "shikumi.run",
          run_type: "chain",
          metadata: {
            sessionId,
            mode: runOpts?.mode ?? this.opts.getMode?.() ?? "agent",
          },
        }) as unknown as typeof traced;
      } catch {}
      if (traced) {
        yield* traced(sessionId, userInput, runOpts);
        return;
      }
    }
    yield* this._run(sessionId, userInput, runOpts);
  }

  private async *_run(
    sessionId: string,
    userInput: string,
    runOpts?: RunOptions,
  ): AsyncIterable<AgentEvent> {
    const run = this.opts.runManager.create(sessionId);
    const runId = run.id;
    const signal = runOpts?.signal;
    const baseCtx: ToolContext = {
      signal,
      workspaceRoot: this.opts.workspaceRoot,
      workingDirectory: this.opts.workingDirectory,
      sessionId,
      runId,
    };

    yield { type: "run.started", runId, sessionId };

    try {
      await this.persist(sessionId, runId, {
        role: "user",
        content: userInput,
      });
      await this.opts.contextManager.append(sessionId, runId, {
        role: "user",
        content: userInput,
      });
    } catch (e) {
      this.opts.runManager.fail(runId);
      yield {
        type: "run.failed",
        runId,
        sessionId,
        error: (e as Error).message,
      };
      return;
    }

    const pending = new Set<string>();
    let partial = "";
    let iterations = 0;
    const maxIter = this.opts.maxIterations ?? 10;
    let finalContent = "";
    let iterationLimitError =
      Number.isInteger(maxIter) && maxIter > 0
        ? undefined
        : "Maximum iterations must be a positive integer";

    try {
      while (!iterationLimitError && iterations < maxIter) {
        signal?.throwIfAborted();
        iterations++;
        yield { type: "model.started", runId };
        const messages = await this.opts.contextManager.buildContext(sessionId);
        const mode = runOpts?.mode ?? this.opts.getMode?.() ?? "agent";
        const tools = this.opts.toolRegistry.definitionsForMode(mode);
        const stream = this.opts.modelProvider.stream({
          signal,
          messages,
          tools,
          model: this.opts.modelName,
          systemPrompt:
            this.opts.contextManager.getSystemPrompt() +
            (mode === "plan"
              ? "\n[MODE: PLAN - read-only. Do not call write_file or run_command. Propose a plan instead.]"
              : "\n[MODE: AGENT]"),
        });

        partial = "";
        let toolCalls: { id: string; name: string; arguments: string }[] = [];
        const accTools = new Map<string, { name: string; args: string }>();

        for await (const ev of interruptibleStream(stream, signal)) {
          if (ev.type === "text.delta") {
            partial += ev.delta;
            yield { type: "model.text.delta", runId, delta: ev.delta };
          } else if (ev.type === "tool_call.delta") {
            const cur = accTools.get(ev.toolCallId) ?? { name: "", args: "" };
            if (ev.nameDelta) cur.name += ev.nameDelta;
            if (ev.argsDelta) cur.args += ev.argsDelta;
            accTools.set(ev.toolCallId, cur);
          } else if (ev.type === "done") {
            partial = ev.response.content || partial;
            toolCalls = ev.response.toolCalls;
            break;
          }
        }

        signal?.throwIfAborted();
        const content = partial;
        partial = "";
        if (toolCalls.length === 0 && accTools.size) {
          toolCalls = [...accTools.entries()]
            .filter(([, v]) => v.name)
            .map(([id, v]) => ({
              id,
              name: v.name,
              arguments: v.args,
            }));
        }

        if (toolCalls.length === 0) {
          finalContent = content;
          const assistantMsg: ModelMessage = { role: "assistant", content };
          await this.persist(sessionId, runId, assistantMsg);
          await this.opts.contextManager.append(sessionId, runId, assistantMsg);
          yield { type: "model.completed", runId, content, toolCalls: [] };
          break;
        }

        const assistantMsg: ModelMessage = {
          role: "assistant",
          content,
          toolCalls,
        };
        await this.persist(sessionId, runId, assistantMsg);
        await this.opts.contextManager.append(sessionId, runId, assistantMsg);
        for (const tc of toolCalls) pending.add(tc.id);
        yield {
          type: "model.completed",
          runId,
          content,
          toolCalls: toolCalls.map((t) => ({ name: t.name, id: t.id })),
        };

        for (const tc of toolCalls) {
          signal?.throwIfAborted();
          const modeForTool = runOpts?.mode ?? this.opts.getMode?.() ?? "agent";
          if (needsPermission(tc.name, modeForTool as never)) {
            yield {
              type: "permission.requested",
              runId,
              toolName: tc.name,
              toolCallId: tc.id,
              input: tc.arguments,
              mode: modeForTool,
            };
            signal?.throwIfAborted();
            const handler = this.opts.requestPermission;
            let decision: "allow" | "deny" | "always" = "deny";
            if (handler)
              decision = await interruptible(
                handler(tc.name, tc.id, tc.arguments, modeForTool),
                signal,
              );
            else
              decision =
                modeForTool === "plan" || !BUILT_IN_TOOLS.has(tc.name)
                  ? "deny"
                  : "allow";
            yield {
              type: "permission.decided",
              runId,
              toolName: tc.name,
              toolCallId: tc.id,
              decision,
            };
            signal?.throwIfAborted();
            if (decision === "deny") {
              const msg = `Permission denied for ${tc.name} in ${modeForTool} mode`;
              const toolMsg: ModelMessage = {
                role: "tool",
                content: msg,
                toolCallId: tc.id,
              };
              await this.persist(sessionId, runId, toolMsg);
              await this.opts.contextManager.append(sessionId, runId, toolMsg);
              pending.delete(tc.id);
              yield {
                type: "tool.failed",
                runId,
                toolName: tc.name,
                toolCallId: tc.id,
                error: msg,
              };
              continue;
            }
          }
          yield {
            type: "tool.started",
            runId,
            toolName: tc.name,
            toolCallId: tc.id,
            input: tc.arguments,
          };
          try {
            signal?.throwIfAborted();
            const result = await interruptible(
              this.toolExecutor.execute(tc.name, tc.arguments, baseCtx),
              signal,
            );
            const toolResultContent = result.content;
            const toolMsg: ModelMessage = {
              role: "tool",
              content: toolResultContent,
              toolCallId: tc.id,
            };
            await this.persist(sessionId, runId, toolMsg);
            await this.opts.contextManager.append(sessionId, runId, toolMsg);
            pending.delete(tc.id);
            if (result.success && !result.isError) {
              yield {
                type: "tool.completed",
                runId,
                toolName: tc.name,
                toolCallId: tc.id,
                result: toolResultContent,
              };
            } else {
              yield {
                type: "tool.failed",
                runId,
                toolName: tc.name,
                toolCallId: tc.id,
                error: toolResultContent || "Tool reported failure",
              };
            }
          } catch (e) {
            signal?.throwIfAborted();
            const msg = (e as Error).message;
            const toolMsg: ModelMessage = {
              role: "tool",
              content: `Error: ${msg}`,
              toolCallId: tc.id,
            };
            await this.persist(sessionId, runId, toolMsg);
            await this.opts.contextManager.append(sessionId, runId, toolMsg);
            pending.delete(tc.id);
            yield {
              type: "tool.failed",
              runId,
              toolName: tc.name,
              toolCallId: tc.id,
              error: msg,
            };
          }
        }

        signal?.throwIfAborted();
        if (iterations >= maxIter) {
          iterationLimitError = `Maximum iterations (${maxIter}) reached before the model returned a final response`;
          break;
        }
      }

      if (iterationLimitError) {
        this.opts.runManager.fail(runId);
        yield {
          type: "run.failed",
          runId,
          sessionId,
          error: iterationLimitError,
        };
        return;
      }

      this.opts.runManager.complete(runId);
      yield { type: "run.completed", runId, sessionId, result: finalContent };
    } catch (e) {
      if (signal?.aborted) {
        this.opts.runManager.cancel(runId);
        // Complete the exchange so the next turn can still use earlier context.
        const interrupted: ModelMessage[] = Array.from(
          pending,
          (toolCallId) => ({
            role: "tool",
            toolCallId,
            content: "Run stopped by user. Tool result unavailable.",
          }),
        );
        if (partial) interrupted.push({ role: "assistant", content: partial });
        for (const message of interrupted) {
          await this.persist(sessionId, runId, message);
          await this.opts.contextManager.append(sessionId, runId, message);
        }
        yield { type: "run.cancelled", runId, sessionId };
        return;
      }
      this.opts.runManager.fail(runId);
      yield {
        type: "run.failed",
        runId,
        sessionId,
        error: (e as Error).message,
      };
    }
  }

  private async persist(sessionId: string, runId: string, msg: ModelMessage) {
    if (this.opts.messageRepo)
      await this.opts.messageRepo.append(sessionId, runId, msg);
  }
}
