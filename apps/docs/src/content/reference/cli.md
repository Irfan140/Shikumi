# CLI Reference

```bash
shikumi                         # TUI (Mock if no key)
shikumi setup                   # BYOK wizard → .shikumi/config.json
shikumi config                  # show redacted config
shikumi config set model.apiKey sk-... 
shikumi run "prompt"            # one-off, non-interactive
shikumi resume <id> ["prompt"]  # resume TUI or continue with prompt
shikumi sessions                # list
shikumi --help
```

## TUI Keys

- `Enter` send, `Ctrl+C` exit, `Ctrl+U` clear line, `Ctrl+W` delete word
- `Ctrl+J` inserts a newline. The input shows the latest four lines.
- `Ctrl+P` opens commands. `Ctrl+O` opens recent sessions. Esc returns to your draft.
- `Ctrl+T` expands or collapses tool output, including during a run.
- Press `Esc` twice within 1.5 seconds to stop the active run, including while waiting for permission. Partial replies remain in history. Stopping cannot undo completed changes. External tools may continue if they ignore cancellation.
- `Tab` toggles PLAN (cyan) and AGENT (green). At a permission prompt, Tab switches modes and allows the pending action.
- `↑/↓` scroll one line. `PgUp/PgDn` scroll a page. The mouse wheel scrolls three lines in supported terminals. Hold Shift while dragging to select text in terminals that support it.
- `Ctrl+G` jumps to the latest reply. While you read earlier lines, incoming replies wait until you return to the bottom.
- `y/n/a` on permission prompt (write/run)

## TUI Slash Commands

Type `/` to open the palette (`↑/↓` select, `Tab` complete, `Enter` run, `Esc` dismiss):

- `/help` — list all commands
- `/status` — session, model, mode, message/tool-call counts, MCP
- `/new` — start a fresh session
- `/sessions` opens the 100 most recent sessions. Filter by title or ID and press Enter to resume.
- `/resume <id>` (alias `/switch`) — switch to a previous session, history restored
- `/rename <title>` — title the current session
- `/settings` opens a searchable menu for model, mode, sessions, status, MCP and configuration.
- `/model` (alias `/models`) opens model choices. Type to filter, then use the arrow keys and Enter. Changes last until exit.
- `/model [provider] [name]` — show or switch model (`openai`/`groq`/`mock`)
- `/plan`, `/agent` — switch mode
- `/details` toggles tool output previews.
- `/tools` — list available tools
- `/mcp [reconnect]` — show MCP servers or reconnect
- `/config` — show config (keys redacted)
- `/clear` — clear the screen
- `/quit` (alias `/exit`) — exit
