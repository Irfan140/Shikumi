# Quick start

Open a project directory in your terminal. You’ll start a session, inspect a tool call and save the conversation for later. [Install the CLI](#/docs/installation) first if needed.

## 1. Start a session

For a demo without a model key, launch the mock provider. This example uses a POSIX shell.

```bash
SHIKUMI_PROVIDER=mock shikumi
```

Type the following prompt. The demo calls `list_directory` and echoes part of the result.

```text
List files in this directory
```

Press **Ctrl+T** to inspect the tool output. Mock responses are scripted. For a real code review, exit with **Ctrl+C** and connect a provider.

## 2. Connect a model

```bash
shikumi setup
shikumi
```

Choose OpenAI or Groq in the wizard. The [configuration guide](#/docs/configuration) covers environment variables and model selection. Run `/status` to confirm the provider, model and mode.

## 3. Review a change

Start in **PLAN** and ask a concrete question.

```text
Read the README and compare the documented commands with package.json.
Which instructions are out of date?
```

Press **Tab** to switch to **AGENT**. Ask Shikumi to correct one instruction. At an approval prompt, press **y** to allow once or **n** to deny. Press **Esc twice** within 1.5 seconds to stop the run. Completed changes remain on disk.

## 4. Return later

Name your conversation with a slash command.

```text
/rename README review
```

Press **Ctrl+O** and type part of the title to find it. See [session storage](#/docs/sessions) for the database location and [CLI reference](#/docs/cli) for shortcuts.
