# CLI reference

Run `shikumi` in a project directory to open the interactive terminal. Use `shikumi --help` for shell commands and `/help` for commands inside a session.

## Shell commands

| Command | Action |
| --- | --- |
| `shikumi` | Open the interactive terminal in PLAN mode |
| `shikumi setup` | Configure OpenAI or Groq |
| `shikumi config` | Print redacted settings |
| `shikumi config set <key> <value>` | Write a setting to `.shikumi/config.json` |
| `shikumi run "<prompt>"` | Run one prompt in headless AGENT mode |
| `shikumi sessions` | List the 20 most recent sessions |
| `shikumi resume <id>` | Reopen a session by its full ID |
| `shikumi resume <id> "<prompt>"` | Continue a session headlessly |

**Headless runs** can execute built-in commands and write files without prompting. They deny MCP tools that require approval. [Review permissions](#/docs/tools#permissions) before scripting a run.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Enter | Send the prompt or choose the highlighted menu entry |
| Ctrl+J | Insert a newline |
| Ctrl+P | Open the command palette |
| Ctrl+O | Search recent sessions |
| Ctrl+T | Expand or collapse tool output previews |
| Tab | Switch PLAN and AGENT, or complete a command in the palette |
| Esc twice | Stop the current run within a 1.5 second window |
| Ctrl+C | Exit Shikumi |
| Ctrl+U / Ctrl+W | Clear input or delete the previous word |
| ↑ / ↓ | Scroll a line or select a menu entry |
| PgUp / PgDn | Scroll a page |
| Ctrl+G | Jump to the latest reply |

The mouse wheel scrolls three lines in supported terminals. Hold Shift while dragging for native selection where supported. Incoming text waits while you read earlier messages.

## Approval prompts

Press **y** to allow once, **n** to deny or **a** to allow the tool in this mode until exit. At a prompt **Tab** switches mode and approves the pending call. Double Esc stops the run. It cannot undo completed operations.

## Slash commands

Type `/` to filter commands. Press Enter to run the highlighted command or Esc to dismiss the menu.

| Command | Action |
| --- | --- |
| `/help` | List commands |
| `/settings` | Open the settings menu |
| `/status` | Inspect model, mode, usage, tracing and MCP connections |
| `/new` | Start an empty session |
| `/sessions` | Search the 100 most recent sessions |
| `/resume <id>` | Resume by ID or unique prefix. Alias `/switch` |
| `/rename <title>` | Rename the current session |
| `/model` | Choose a model until exit. Alias `/models` |
| `/model <provider> <id>` | Select a model ID directly |
| `/plan` or `/agent` | Change mode |
| `/details` | Toggle tool output previews |
| `/tools` | List registered tools |
| `/mcp` | Inspect MCP connections |
| `/mcp reconnect` | Restart configured connections |
| `/config` | Show redacted settings |
| `/clear` | Clear the display and keep history |
| `/quit` | Exit. Alias `/exit` |
