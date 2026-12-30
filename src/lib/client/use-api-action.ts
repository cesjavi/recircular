"use client";

import { useState } from "react";
import { createIdempotencyKeyStore, requestJson } from "@/lib/client/api";

export interface ApiActionRequest {
  url: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  fallbackError: string;
  /** Prefijo de `Idempotency-Key` para mutaciones críticas. */
  idempotencyPrefix?: string;
}

interface ApiActionHandlers {
  /** Limpia avisos anteriores antes de cada acción. */
  onStart: () => void;
  onError: (message: string) => void;
}

/** Estado "ocupado", errores (incluida la red) e idempotencia de una pantalla. */
export function useApiAction({ onStart, onError }: ApiActionHandlers) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [keys] = useState(createIdempotencyKeyStore);

  async function run<T = unknown>(
    busyKey: string,
    { url, method = "POST", body, fallbackError, idempotencyPrefix }: ApiActionRequest
  ): Promise<T | null> {
    setBusyId(busyKey);
    onStart();

    const payload = body === undefined ? undefined : JSON.stringify(body);
    const signature = `${method} ${url} ${payload ?? ""}`;
    const headers: Record<string, string> = {};
    if (payload !== undefined) headers["Content-Type"] = "application/json";
    if (idempotencyPrefix) {
      headers["Idempotency-Key"] = keys.keyFor(idempotencyPrefix, signature);
    }

    const result = await requestJson<T>(
      url,
      { method, headers, body: payload },
      fallbackError
    );
    setBusyId(null);
    if (!result.ok) {
      onError(result.message);
      return null;
    }
    keys.complete(signature);
    return result.body;
  }

  return { busyId, run };
}
