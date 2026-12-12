# Sessions

A session groups prompts, replies and tool results. Each prompt starts a new run within that session.

## Find a conversation

Press **Ctrl+O** or enter `/sessions`. Type part of the title or ID, use the arrow keys to select a result and press Enter. The picker shows up to 100 recent sessions.

| Command | Effect |
| --- | --- |
| `/rename Release checklist` | Give the current session a searchable title |
| `/resume 8ab2` | Resume the session if the ID prefix is unique |
| `/clear` | Clear the display and keep the model context |
| `/new` | Create a new session with an empty history |

## Resume from the shell

List the 20 most recent sessions and copy a full ID. The shell command requires the full ID.

```bash
shikumi sessions
```

```bash
shikumi resume <session-id>
```

Add a prompt after the ID for a headless continuation. [Headless permission rules](#/docs/tools#permissions) apply.

## Storage and recovery

Shikumi stores sessions and messages in `.shikumi/shikumi.db` by default. SQLite uses write-ahead logging. Messages load in insertion order, including messages that share a timestamp.

If SQLite cannot open, the app uses memory for the rest of the process. Sessions created in that state disappear on exit. If a session seems missing, check the project directory and [database path](#/docs/config-reference) first.
