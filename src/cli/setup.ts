import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { readConfigFile } from "../config/config.ts";
import {
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENAI_MODEL,
  GROQ_BASE_URL,
} from "../config/schema.ts";
import { ConfigurationError } from "../errors/errors.ts";

function prompt(q: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) =>
    rl.question(q, (a) => {
      rl.close();
      res(a.trim());
    }),
  );
}

type ProviderName = "openai" | "groq";

const PROVIDER_DEFAULTS: Record<
  ProviderName,
  { model: string; baseUrl: string; keyLabel: string; keyPrefix: string }
> = {
  openai: {
    model: DEFAULT_OPENAI_MODEL,
    baseUrl: "https://api.openai.com/v1",
    keyLabel: "OPENAI_API_KEY",
    keyPrefix: "sk-",
  },
  groq: {
    model: DEFAULT_GROQ_MODEL,
    baseUrl: GROQ_BASE_URL,
    keyLabel: "GROQ_API_KEY",
    keyPrefix: "gsk_",
  },
};

export async function runSetup() {
  console.log("Shikumi BYOK setup — keys stay local, never published.\n");
  const providerRaw = (
    await prompt("Provider [openai/groq] (default: openai): ")
  ).toLowerCase();
  const provider: ProviderName = providerRaw === "groq" ? "groq" : "openai";
  const defaults = PROVIDER_DEFAULTS[provider];

  const apiKey = await prompt(
    `${defaults.keyLabel} (${defaults.keyPrefix}...), leave empty for no saved key: `,
  );
  const model = await prompt(`Model [${defaults.model}]: `);
  const baseUrl = await prompt(
    `Base URL [${defaults.baseUrl}] (Enter to use default): `,
  );
  const cfgPath = join(process.cwd(), ".shikumi", "config.json");
  const existing = existsSync(cfgPath) ? readConfigFile(cfgPath) : {};
  const modelCfg = buildSetupModelConfig(
    existing.model,
    provider,
    apiKey,
    model,
    baseUrl,
  );
  const next = { ...existing, model: modelCfg };
  mkdirSync(join(process.cwd(), ".shikumi"), { recursive: true });
  writeFileSync(cfgPath, JSON.stringify(next, null, 2), "utf-8");
  console.log(`\n✓ Wrote ${cfgPath} (gitignored, not published)`);
  console.log(`  provider: ${provider} · model: ${modelCfg.name}`);
  if (!modelCfg.apiKey && !process.env[defaults.keyLabel])
    console.log(
      `No key set — running with MockProvider. Add a key later via \`shikumi setup\` or \`shikumi config set model.apiKey <key>\` (or env ${defaults.keyLabel})`,
    );
}

export function buildSetupModelConfig(
  existingModel: unknown,
  provider: ProviderName,
  apiKey: string,
  model: string,
  baseUrl: string,
): Record<string, unknown> {
  const defaults = PROVIDER_DEFAULTS[provider];
  const previousModel =
    existingModel &&
    typeof existingModel === "object" &&
    !Array.isArray(existingModel)
      ? (existingModel as Record<string, unknown>)
      : {};

  return {
    ...previousModel,
    provider,
    apiKey: apiKey || undefined,
    name: model || defaults.model,
    baseUrl: baseUrl || defaults.baseUrl,
  };
}

export async function setConfigValue(key: string, value: string) {
  const cfgPath = join(process.cwd(), ".shikumi", "config.json");
  const cfg = existsSync(cfgPath) ? readConfigFile(cfgPath) : {};
  if (key === "model.provider" && !["openai", "groq", "mock"].includes(value))
    throw new ConfigurationError("Expected provider openai, groq or mock");
  const parts = key.split(".");
  if (parts.some((part) => !part || part === "__proto__"))
    throw new ConfigurationError("Invalid config key");
  if (key === "model.provider" && cfg.model && typeof cfg.model === "object") {
    const model = cfg.model as Record<string, unknown>;
    if (model.provider && model.provider !== value) {
      model.apiKey = undefined;
      model.baseUrl = undefined;
      model.name = undefined;
      console.log(
        "Provider changed. Previous model name, API key and base URL cleared.",
      );
    }
  }
  let cur: Record<string, unknown> = cfg;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (!Object.hasOwn(cur, p) || typeof cur[p] !== "object" || cur[p] === null)
      cur[p] = {};
    cur = cur[p] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
  mkdirSync(join(process.cwd(), ".shikumi"), { recursive: true });
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), "utf-8");
  console.log(`✓ Set ${key} in ${cfgPath}`);
}
