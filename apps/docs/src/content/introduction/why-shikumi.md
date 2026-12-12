# Why Shikumi?

Shikumi gives you a short path from a question about your code to a change you can review. It also gives you a small TypeScript runtime to inspect and extend.

## Review before editing

Ask for an explanation in PLAN. Switch to AGENT when you want the model to edit files or run checks. The terminal shows the requested tool and an argument preview before you approve it. See [tool permissions](#/docs/tools#permissions).

## Keep your session

Switch between OpenAI and Groq with `/model` while keeping the conversation. Previous messages and tool results can become context for the new provider. [Sessions](#/docs/sessions) explains what persists locally.

## Extend the runtime

For a project-specific capability, [write a built-in tool](#/docs/creating-tools) with a Zod schema. To reuse an existing server, [connect it over MCP](#/docs/using-mcp). Both paths use the same registry and permission checks.

## Run from a script

`shikumi run` streams a single task to standard output. Headless AGENT runs can write files and execute commands without prompting. Use the interactive terminal when you want to approve individual actions.
