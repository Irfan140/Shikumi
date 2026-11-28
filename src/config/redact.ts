const REDACTED = "[REDACTED]";
const SECRET_KEY_PATTERN =
  /api[-_]?key|access[-_]?key|token|secret|password|authorization|credential|private[-_]?key|cookie/i;

export function redactConfigSecrets<T>(config: T): T {
  return redactValue(config) as T;
}

function redactValue(value: unknown, key?: string): unknown {
  if (key && SECRET_KEY_PATTERN.test(key)) {
    return hasValue(value) ? REDACTED : value;
  }

  if (key === "env" || key === "headers") {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return hasValue(value) ? REDACTED : value;
    }
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [
        name,
        hasValue(entry) ? REDACTED : entry,
      ]),
    );
  }

  if (Array.isArray(value)) return value.map((entry) => redactValue(entry));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [
        name,
        redactValue(entry, name),
      ]),
    );
  }
  return value;
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}
