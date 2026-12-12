import { z } from "zod";
import { type Tool, createTool } from "../../agent/tools/tool.ts";
import { MCPError } from "../../errors/errors.ts";

export function adaptMcpTool(
  def: {
    name: string;
    description?: string;
    inputSchema: Record<string, unknown>;
  },
  call: (
    name: string,
    args: unknown,
    signal?: AbortSignal,
  ) => Promise<{
    content: { type: string; text?: string }[];
    isError?: boolean;
  }>,
  exposedName = def.name,
): Tool {
  const schema = jsonSchemaToZod(def.inputSchema, def.name);
  return createTool({
    name: exposedName,
    description: def.description ?? `MCP tool ${def.name}`,
    inputSchema: schema,
    execute: async (input, ctx) => {
      const res = await call(def.name, input, ctx.signal);
      const text = res.content
        .map((c) => c.text ?? JSON.stringify(c))
        .join("\n");
      return { success: !res.isError, content: text, isError: res.isError };
    },
  });
}

function jsonSchemaToZod(
  schema: Record<string, unknown>,
  toolName: string,
): z.ZodTypeAny {
  if (
    !schema ||
    typeof schema !== "object" ||
    Array.isArray(schema) ||
    schema.type !== "object"
  ) {
    throw new MCPError(
      `Invalid input schema for MCP tool ${toolName}: expected an object schema`,
    );
  }

  try {
    return z.fromJSONSchema(schema as Parameters<typeof z.fromJSONSchema>[0]);
  } catch (error) {
    throw new MCPError(
      `Invalid input schema for MCP tool ${toolName}: ${(error as Error).message}`,
      error,
    );
  }
}
