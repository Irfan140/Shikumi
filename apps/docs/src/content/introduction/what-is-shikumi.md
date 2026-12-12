# What is Shikumi?

Shikumi is a terminal AI agent that works in your project directory. Ask it to trace a function, review a Git diff or make a change while you watch the tool calls.

## Try a first task

After [installing Shikumi](#/docs/installation), open a repository and launch the interactive terminal.

```bash
shikumi
```

Start with a question that you can check against the files in your project.

```text
Find the CLI entry point. Which function handles a new prompt?
Include the file paths in your answer.
```

The terminal starts in **PLAN**. Press **Ctrl+T** to inspect tool output. If you see **Mock**, use [provider setup](#/docs/configuration) to connect a model that can answer questions about your code.

## Choose how to work

- **Explore a project.** Stay in PLAN for file searches, Git history and web lookups.
- **Make a change.** Press **Tab** for AGENT, describe the change and review write or command requests.
- **Continue later.** Give the session a name with `/rename`. Press **Ctrl+O** to find it again.

## What runs locally?

The CLI, built-in tools and session database run on your machine. When you connect OpenAI or Groq, Shikumi sends prompts and relevant conversation history, including tool results, to that provider. Choose a workspace whose contents you can share.

[Follow the quick start](#/docs/quick-start) or [explore the architecture](#/docs/architecture).
