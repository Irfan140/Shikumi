# MCP integration

The Model Context Protocol lets Shikumi call tools provided by external programs. Shikumi currently connects to local processes over **stdio**.

## Connection lifecycle

The CLI asks `McpManager` to connect the configured servers. For each stdio entry, it starts the specified process, establishes a client connection and requests a tool list. The manager logs connection failures and continues with other servers.

The schema accepts `streamable-http` entries. The manager skips them at connection time, so HTTP transport and its authentication headers are inactive.

## Registration and calls

`adaptMcpTool` converts each supported input schema to Zod. The registry uses a name derived from the server, tool and a stable hash. The adapter forwards calls to the server under their original names.

PLAN hides external tools. In the interactive AGENT mode they require approval. Headless runs deny them. Cancelling a run signals pending calls, but stopping server-side work depends on the server.

## Reconnection

`/mcp reconnect` closes current clients, unregisters their tools and reconnects using the settings loaded at startup. Restart Shikumi after editing the configuration file.

[Configure a stdio server](#/docs/using-mcp).
