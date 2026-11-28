import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { ToolRegistry } from "../../agent/tools/tool-registry.js";
import type { Tool } from "../../agent/tools/tool.js";
import type { AppConfig } from "../../config/schema.js";
import { adaptMcpTool } from "../adapter/mcp-tool-adapter.js";

export class McpManager {
  private clients = new Map<string, Client>();
  private tools: Tool[] = [];

  constructor(
    private config: AppConfig,
    private registry: ToolRegistry,
  ) {}

  async connectAll(): Promise<void> {
    for (const [name, entry] of Object.entries(this.config.mcpServers)) {
      if (this.clients.has(name)) continue;
      if (entry.transport !== "stdio") {
        console.error(
          `[mcp] transport streamable-http not yet implemented for ${name} — skipping`,
        );
        continue;
      }

      let client: Client | undefined;
      const registeredTools: Tool[] = [];
      try {
        client = new Client({
          name: `shikumi-${name}`,
          version: "0.1.0",
        });
        const activeClient = client;
        const transport = new StdioClientTransport({
          command: entry.command,
          args: entry.args,
          env: { ...process.env, ...(entry.env ?? {}) } as Record<
            string,
            string
          >,
        });
        await activeClient.connect(transport);
        const listed = await activeClient.listTools();
        for (const t of listed.tools) {
          let adapted: Tool;
          try {
            adapted = adaptMcpTool(
              {
                name: t.name,
                description: t.description,
                inputSchema: t.inputSchema as Record<string, unknown>,
              },
              async (toolName, args) => {
                const res = await activeClient.callTool({
                  name: toolName,
                  arguments: args as Record<string, unknown>,
                });
                return res as {
                  content: { type: string; text?: string }[];
                  isError?: boolean;
                };
              },
            );
          } catch (error) {
            console.error(
              `[mcp] skipped tool ${name}/${t.name} with invalid input schema:`,
              (error as Error).message,
            );
            continue;
          }
          try {
            this.registry.register(adapted);
            registeredTools.push(adapted);
          } catch {}
        }
        this.clients.set(name, activeClient);
        this.tools.push(...registeredTools);
      } catch (e) {
        for (const tool of registeredTools) {
          try {
            this.registry.unregister(tool.name);
          } catch {}
        }
        if (client) {
          try {
            await client.close();
          } catch {}
        }
        console.error(`[mcp] failed to connect ${name}:`, (e as Error).message);
      }
    }
  }

  async closeAll(): Promise<void> {
    for (const [, client] of this.clients) {
      try {
        await client.close();
      } catch {}
    }
    for (const t of this.tools) {
      try {
        this.registry.unregister(t.name);
      } catch {}
    }
    this.clients.clear();
    this.tools = [];
  }
  get clientMap() {
    return this.clients;
  }
}
