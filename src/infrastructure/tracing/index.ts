export function isTracingEnabled(): boolean {
  const v =
    process.env.LANGSMITH_TRACING ??
    process.env.LANGCHAIN_TRACING_V2 ??
    process.env.LANGSMITH_TRACING_V2;
  return v === "true" || v === "True" || v === "1";
}

export function getTracingProject(): string {
  const raw =
    process.env.LANGSMITH_PROJECT ?? process.env.LANGCHAIN_PROJECT ?? "Shikumi";
  return raw.replace(/^["']|["']$/g, "");
}

export function getTracingEndpoint(): string | undefined {
  const raw = process.env.LANGSMITH_ENDPOINT ?? process.env.LANGCHAIN_ENDPOINT;
  return raw?.replace(/^["']|["']$/g, "");
}

// Share one bounded reachability check across loop, model and tool tracing.
// The SDK otherwise retries /info and prints warnings for each failed upload.
let probe:
  | {
      endpoint: string;
      ready: Promise<boolean>;
      available?: boolean;
      expires: number;
    }
  | undefined;

function endpoint() {
  return (getTracingEndpoint() || "https://api.smith.langchain.com").replace(
    /\/+$/,
    "",
  );
}

async function checkEndpoint(url: string) {
  try {
    const response = await fetch(`${url}/info`, {
      signal: AbortSignal.timeout(1200),
      redirect: "error",
    });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

export async function tracingAvailable(): Promise<boolean> {
  if (!isTracingEnabled()) return false;
  const url = endpoint();
  if (probe?.endpoint === url && Date.now() < probe.expires) return probe.ready;
  const ready = checkEndpoint(url);
  probe = { endpoint: url, ready, expires: Number.POSITIVE_INFINITY };
  const available = await ready;
  if (probe.ready === ready) {
    probe.available = available;
    probe.expires = Date.now() + (available ? 15000 : 60000);
  }
  return available;
}

export function tracingStatus(): string {
  if (!isTracingEnabled()) return "off";
  if (probe?.endpoint === endpoint() && probe.available === false)
    return "paused (LangSmith unreachable, retries after 60s)";
  return "enabled";
}

export async function wrapOpenAIClient<T>(client: T): Promise<T> {
  if (!isTracingEnabled()) return client;
  try {
    const mod = await import("langsmith/wrappers/openai");
    const wrap = (mod as unknown as { wrapOpenAI: (c: T) => T }).wrapOpenAI;
    if (typeof wrap === "function") return wrap(client);
  } catch {}
  return client;
}
