# Connect an MCP server

Use a trusted local stdio server to extend Shikumi. The example assumes you already have a Bun-compatible MCP server at `./tools/server.ts` in your project.

## Configure the process

Add an entry under `mcpServers` in `.shikumi/config.json`. Replace the path with the entry point for your server.

```json
{
  "mcpServers": {
    "project": {
      "transport": "stdio",
      "command": "bun",
      "args": ["./tools/server.ts"]
    }
  }
}
```

Shikumi starts this process when it connects. The server inherits the process environment, including any exported keys. Review the command and the server code before starting Shikumi.

## Check the connection

1. Restart Shikumi from your project directory.
2. Enter `/mcp` to check whether the server connected.
3. Enter `/tools` and look for names beginning with `mcp_project_`.
4. Press **Tab** to enter AGENT. Ask for one specific operation and review the approval prompt.

## Troubleshoot

- **Server disconnected.** Check the executable, working directory and arguments. The server must reserve standard output for protocol messages.
- **Tool missing.** Check the server’s input schema. Unsupported schemas can cause a tool to be skipped.
- **Connection dropped.** Try `/mcp reconnect`. Restart the app if you changed the config file.
- **HTTP endpoint skipped.** Only stdio connects today. See [MCP integration](#/docs/mcp).
