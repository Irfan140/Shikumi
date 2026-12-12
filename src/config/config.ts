import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ConfigurationError } from "../errors/errors.ts";
import {
  type AppConfig,
  ConfigSchema,
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENAI_MODEL,
  type ModelProviderName,
} from "./schema.ts";

export function readConfigFile(path: string): Record<string, unknown> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf-8"));
  } catch {
    throw new ConfigurationError(`Failed to parse config at ${path}`);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new ConfigurationError(`Expected a config object at ${path}`);
  return raw as Record<string, unknown>;
}

export function loadConfig(workspaceRoot: string = process.cwd()): AppConfig {
  const candidates = [
    join(workspaceRoot, ".shikumi", "config.json"),
    join(workspaceRoot, "shikumi.config.json"),
    join(workspaceRoot, ".shikumirc.json"),
    join(workspaceRoot, ".harness", "config.json"),
    join(workspaceRoot, "harness.config.json"),
    join(workspaceRoot, ".harnessrc.json"),
  ];
  const path = candidates.find((candidate) => existsSync(candidate));
  const raw = path ? readConfigFile(path) : {};
  const fileModel = (raw as { model?: Record<string, unknown> }).model ?? {};
  const fileProvider =
    fileModel.provider === "openai" ||
    fileModel.provider === "groq" ||
    fileModel.provider === "mock"
      ? (fileModel.provider as ModelProviderName)
      : undefined;
  const fileModelName =
    typeof fileModel.name === "string" && fileModel.name.length > 0
      ? fileModel.name
      : undefined;

  const openaiKey = process.env.OPENAI_API_KEY || undefined;
  const groqKey = process.env.GROQ_API_KEY || undefined;

  const envProviderRaw = (
    process.env.SHIKUMI_PROVIDER ??
    process.env.HARNESS_PROVIDER ??
    ""
  ).toLowerCase();
  const envProvider: ModelProviderName | undefined =
    envProviderRaw === "openai" ||
    envProviderRaw === "groq" ||
    envProviderRaw === "mock"
      ? envProviderRaw
      : undefined;

  // Explicit provider wins; otherwise auto-detect from available keys so a
  // GROQ-only user doesn't silently land on the OpenAI path.
  const provider: ModelProviderName =
    envProvider ?? fileProvider ?? (groqKey && !openaiKey ? "groq" : "openai");

  const envModelName =
    process.env.SHIKUMI_MODEL ||
    process.env.HARNESS_MODEL ||
    (provider === "groq" ? process.env.GROQ_MODEL : undefined) ||
    (provider === "openai" ? process.env.OPENAI_MODEL : undefined) ||
    undefined;

  const modelName =
    envModelName ??
    fileModelName ??
    (provider === "groq" ? DEFAULT_GROQ_MODEL : DEFAULT_OPENAI_MODEL);

  const envApiKey =
    provider === "groq"
      ? groqKey
      : provider === "openai"
        ? openaiKey
        : undefined;
  const envBaseUrl =
    provider === "groq"
      ? process.env.GROQ_BASE_URL
      : provider === "openai"
        ? process.env.OPENAI_BASE_URL
        : undefined;
  const switching = fileProvider && provider !== fileProvider;
  const merged = {
    ...raw,
    logging: process.env.LOG_LEVEL
      ? { level: process.env.LOG_LEVEL }
      : raw.logging,
    model: {
      provider,
      name: modelName,
      apiKey: envApiKey || (switching ? undefined : fileModel.apiKey),
      baseUrl: envBaseUrl || (switching ? undefined : fileModel.baseUrl),
    },
  };
  const parsed = ConfigSchema.safeParse(merged);
  if (!parsed.success)
    throw new ConfigurationError(parsed.error.message, parsed.error);
  const cfg = parsed.data;
  cfg.workspace.root = resolve(workspaceRoot, cfg.workspace.root);
  return cfg;
}
