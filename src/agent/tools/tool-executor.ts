import { ToolError, ToolValidationError } from "../../errors/errors.ts";
import { tracingAvailable } from "../../infrastructure/tracing/index.ts";
import type { ToolRegistry } from "./tool-registry.ts";
import type { Tool, ToolContext, ToolResult } from "./tool.ts";

export class ToolExecutor {
  constructor(private registry: ToolRegistry) {}

  async execute(
    toolName: string,
    rawInput: unknown,
    context: ToolContext,
  ): Promise<ToolResult> {
    if (await tracingAvailable()) {
      let traced:
        | ((
            name: string,
            input: unknown,
            ctx: ToolContext,
          ) => Promise<ToolResult>)
        | undefined;
      try {
        const { traceable } = await import("langsmith/traceable");
        traced = (
          traceable as unknown as (
            fn: typeof this._execute,
            cfg: unknown,
          ) => typeof this._execute
        )(this._execute.bind(this), {
          name: `tool:${toolName}`,
          run_type: "tool",
          metadata: {
            toolName,
            sessionId: context.sessionId,
            runId: context.runId,
          },
        }) as unknown as typeof traced;
      } catch {}
      if (traced) return traced(toolName, rawInput, context);
    }
    return this._execute(toolName, rawInput, context);
  }

  private async _execute(
    toolName: string,
    rawInput: unknown,
    context: ToolContext,
  ): Promise<ToolResult> {
    const tool = this.registry.get(toolName) as Tool | undefined;
    if (!tool) throw new ToolError(`Unknown tool: ${toolName}`);
    let parsed: unknown = rawInput;
    if (typeof rawInput === "string") {
      try {
        parsed = rawInput ? JSON.parse(rawInput) : {};
      } catch {
        throw new ToolValidationError(
          `Invalid JSON for tool ${toolName}: ${rawInput}`,
        );
      }
    }
    const result = tool.inputSchema.safeParse(parsed);
    if (!result.success)
      throw new ToolValidationError(
        `Validation failed for ${toolName}: ${result.error.message}`,
        result.error,
      );
    try {
      context.signal?.throwIfAborted();
      return await tool.execute(result.data, context);
    } catch (e) {
      if (e instanceof ToolError) throw e;
      throw new ToolError((e as Error).message, e);
    }
  }
}
