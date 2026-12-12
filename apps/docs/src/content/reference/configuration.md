# Configuration reference

Run `shikumi config` to inspect the effective configuration with secrets redacted. In the terminal UI use `/config`.

## File lookup

Shikumi reads the first existing file in this order. It applies environment overrides before schema validation.

1. `.shikumi/config.json`
2. `shikumi.config.json`
3. `.shikumirc.json`
4. `.harness/config.json`
5. `harness.config.json`
6. `.harnessrc.json`

## Provider precedence

The first applicable value wins.

| Setting | Highest to lowest priority |
| --- | --- |
| Provider | `SHIKUMI_PROVIDER`, `HARNESS_PROVIDER`, `model.provider`, key detection, OpenAI |
| Model ID | `SHIKUMI_MODEL`, `HARNESS_MODEL`, provider model variable, `model.name`, default |
| Key | `OPENAI_API_KEY` or `GROQ_API_KEY`, then `model.apiKey` |
| Endpoint | `OPENAI_BASE_URL` or `GROQ_BASE_URL`, then `model.baseUrl` |
| Log level | `LOG_LEVEL`, `logging.level`, `info` |

The provider model variables are `OPENAI_MODEL` and `GROQ_MODEL`. Defaults are `gpt-4o-mini` for OpenAI and `openai/gpt-oss-120b` for Groq. An environment provider override skips a different provider’s saved key and URL. Check `model.name` separately if you change providers.

Changing an existing provider with `shikumi config set model.provider groq` clears the previous provider’s saved model name, key and base URL. For temporary switches, use `/model`.

## Workspace and storage

```json
{
  "model": { "provider": "openai" },
  "workspace": { "root": "." },
  "persistence": { "sqlitePath": ".shikumi/shikumi.db" },
  "logging": { "level": "info" }
}
```

Relative workspace and SQLite paths resolve from the project directory. The schema also accepts `ui.theme`, which currently has no effect on the terminal appearance.

## Integrations

Use `mcpServers` for [stdio servers](#/docs/using-mcp). The schema also accepts `streamable-http`, which the client skips.

Set `LANGSMITH_TRACING=true` to enable [tracing](#/docs/agent-runtime#tracing). Configure `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT` and optionally `LANGSMITH_ENDPOINT`.
