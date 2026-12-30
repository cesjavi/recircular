export const NETWORK_ERROR_MESSAGE =
  "Sin conexión con el servidor. Verificá tu red e intentá nuevamente.";

export type ApiResult<T> =
  | { ok: true; body: T }
  | { ok: false; status: number; message: string };

/** `fetch` contra la API propia que nunca lanza: devuelve el cuerpo o un mensaje. */
export async function requestJson<T>(
  url: string,
  init: RequestInit,
  fallbackMessage: string
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    return { ok: false, status: 0, message: NETWORK_ERROR_MESSAGE };
  }
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: { message?: string } })
    | null;
  if (!response.ok || body === null) {
    return {
      ok: false,
      status: response.status,
      message: body?.error?.message ?? fallbackMessage,
    };
  }
  return { ok: true, body };
}

/**
 * Claves `Idempotency-Key` del cliente: la misma operación con el mismo payload
 * reutiliza la clave hasta que el servidor confirma, así un reintento tras un
 * corte de red no duplica la mutación.
 */
export function createIdempotencyKeyStore() {
  const keys = new Map<string, string>();
  return {
    keyFor(prefix: string, signature: string): string {
      let key = keys.get(signature);
      if (!key) {
        key = `${prefix}-${crypto.randomUUID()}`;
        keys.set(signature, key);
      }
      return key;
    },
    complete(signature: string) {
      keys.delete(signature);
    },
  };
}
