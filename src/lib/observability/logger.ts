const SENSITIVE_KEY_PATTERN =
  /pass|secret|token|cookie|auth|key|signedurl|address|pickupnotes|exactlocation|accessinstructions|email|phone|dni|cuit/i;

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SIGNED_URL_PATTERN = /https?:\/\/[^\s"']*token=[^\s"']*/gi;

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[REDACTED_DEPTH]";
  if (value === null || value === undefined) return value;

  if (typeof value === "string") {
    return value
      .replace(SIGNED_URL_PATTERN, "[REDACTED_URL]")
      .replace(EMAIL_PATTERN, "[REDACTED_EMAIL]");
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }

  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }

  return value;
}

export type LogLevel = "info" | "warn" | "error";

export function logStructured(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(redactValue(meta) as Record<string, unknown>),
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}
