export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
}

export function createRequestId(incomingHeader?: string | null): string {
  if (incomingHeader) {
    const trimmed = incomingHeader.trim();
    if (/^[a-zA-Z0-9._-]{8,64}$/.test(trimmed)) {
      return trimmed;
    }
  }
  return crypto.randomUUID();
}

export function createApiError(
  code: string,
  message: string,
  requestId: string
): ApiErrorPayload {
  return {
    error: {
      code,
      message,
      requestId,
    },
  };
}
