# Using MCP

```json
// .shikumi/config.json
{
  "mcpServers": {
    "filesystem": {
      "transport": "stdio",
      "command": "npx",
      "args": ["@modelcontextprotocol/server-filesystem", "/allowed/path"]
    }
  }
}
```

```bash
shikumi
# → MCP servers connected: filesystem
```

Tools from the server are listed via `client.listTools()` and appear as normal tools. Use `Tab` to stay in PLAN if you want to review before allowing writes.

Only `stdio` servers connect today. `streamable-http` entries are accepted by configuration but skipped by `connectAll()`; HTTP transport and authenticated headers are not implemented.
