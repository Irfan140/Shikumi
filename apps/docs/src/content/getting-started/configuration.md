# Connect a model

Choose OpenAI or Groq for real model calls. Use Mock to test the interface and a directory listing without a model key.

## Use the setup wizard

Run this from the project directory where you plan to use Shikumi.

```bash
shikumi setup
```

Choose a provider and enter a key. Press Enter at the model and base URL prompts to accept the defaults. Leaving the key blank clears any key saved in this file.

| Provider | Default model | Key variable |
| --- | --- | --- |
| OpenAI | `gpt-4o-mini` | `OPENAI_API_KEY` |
| Groq | `openai/gpt-oss-120b` | `GROQ_API_KEY` |

The wizard stores settings in `.shikumi/config.json`. Saved keys are plain text. Keep `.shikumi/` and local environment files out of version control.

## Use environment variables

If your shell already supplies the provider key, select the provider for one launch.

```bash
SHIKUMI_PROVIDER=groq shikumi
```

With only a Groq key set and no explicit provider, Shikumi selects Groq. With both keys present it defaults to OpenAI. [Configuration reference](#/docs/config-reference) lists the full precedence rules.

## Switch during a session

Open `/model`, filter the choices and press Enter. To enter a model ID directly, use the provider followed by the ID.

```text
/model groq openai/gpt-oss-20b
```

The switch lasts until exit. The next provider can receive conversation history. To keep histories separate, use `/new` before sending another prompt.

## Check the connection

- **Mock appears unexpectedly.** Run `shikumi config` in the shell and check the redacted settings. Confirm the key belongs to the selected provider.
- **Model unavailable.** Check your account’s model access and try another ID with `/model`. The picker includes presets and custom IDs.
- **Connection failed.** Check DNS, proxy settings and the provider base URL. Optional [tracing](#/docs/agent-runtime#tracing) uses a separate connection.
