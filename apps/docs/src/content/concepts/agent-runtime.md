# Agent runtime

A run starts with one prompt. The model can request several tools before it returns a final answer. The terminal and headless CLI consume the same events from `AgentLoop`.

## Streaming events

| Event | Meaning |
| --- | --- |
| `run.started` | The run has a session ID and a run ID |
| `model.text.delta` | Another fragment of assistant text arrived |
| `model.completed` | The model returned text or tool calls |
| `permission.requested` | The loop needs a decision before proceeding |
| `tool.completed` or `tool.failed` | The tool returned a result or an error |
| `run.completed` | The model returned its final response |
| `run.failed` | The request failed or reached the iteration limit |
| `run.cancelled` | The user stopped the run |

The loop allows ten model iterations by default. A failed tool call can still lead to a successful answer because the model receives the error as context.

## Stop a run

Press **Esc twice** within 1.5 seconds in the terminal. Shikumi signals active requests, keeps partial assistant text and records a result for each unanswered tool call. The next prompt can use the earlier conversation.

Cancellation does not reverse a completed write. External tools may continue if they ignore the signal.

## Tracing

Set `LANGSMITH_TRACING=true` and provide `LANGSMITH_API_KEY` to trace runs, tools and model calls. Trace data can include prompts and tool output. Use `/status` to check tracing.

If the LangSmith reachability check fails, Shikumi skips tracing and checks again on the next request after 60 seconds. Disable tracing for one launch in a POSIX shell with the following command.

```bash
LANGSMITH_TRACING=false shikumi
```
