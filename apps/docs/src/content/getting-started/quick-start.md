# Quick Start

```bash
# Interactive TUI
shikumi
# → What would you like to work on?

# One-off prompt
shikumi run "list files and summarize this project"

# Resume a session
shikumi sessions
shikumi resume <id> "continue the refactor"

# Check config (keys redacted)
shikumi config
```

## First Run

1. On first launch Shikumi checks for `OPENAI_API_KEY` / `GROQ_API_KEY` or `.shikumi/config.json`. If missing, it runs with `MockProvider` and shows an offline demo label. Run `shikumi setup` and pick `openai` or `groq` to add your own key.
2. Type `/` for commands (`/sessions`, `/resume`, `/rename`, `/model`, `/tools`, `/mcp`, `/status`, `/help`).
3. Press `Tab` to toggle **PLAN** (read-only, cyan) vs **AGENT** (full, green).
4. Ask something. The agent streams, then may call tools. Critical tools (`write_file`, `run_command`) prompt `y/n/a`.

## Example Session

```
You
│ list files
  ↳ list directory  Ctrl+T details

Shikumi
Found 12 files...
```

Press `Esc` twice to stop a run or `Ctrl+C` to exit. Use `Ctrl+P` for commands and `Ctrl+O` for recent sessions.
