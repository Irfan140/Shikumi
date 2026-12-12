# Model context

The transcript you can scroll through may be longer than the history sent to the model. Shikumi builds a fresh context for each model request.

## Message selection

`ContextManager` reads from `InMemoryMessageStore`. By default it selects up to 100 recent messages. A user message, an assistant tool request and each tool result count separately. This limit counts messages, not tokens.

The selection keeps tool calls and their matching results together. If a window starts in the middle of a tool exchange, the context manager adjusts the window to avoid orphaned results.

## System prompt

The system prompt includes the workspace path, a UTC timestamp and tool guidance. The loop appends the current mode and passes the permitted tool definitions separately. For a fresh timestamp, the model can call `get_current_time`.

## Switching tasks

Use `/clear` to clear the visible conversation while keeping the session. Use `/new` to start with an empty history. When you [resume a session](#/docs/sessions), the app preloads its stored messages once per process.

Switching models keeps the session history. If you want to change providers without sharing earlier messages, start a new session before your next prompt.
