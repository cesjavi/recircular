import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NETWORK_ERROR_MESSAGE, requestJson } from "./api";
import { useApiAction } from "./use-api-action";

afterEach(() => vi.unstubAllGlobals());

const ok = { ok: true, status: 201, json: async () => ({ data: {} }) };

function sentKey(fetchMock: ReturnType<typeof vi.fn>, call: number): string {
  return fetchMock.mock.calls[call]?.[1]?.headers["Idempotency-Key"];
}

describe("useApiAction", () => {
  it("reutiliza la Idempotency-Key tras un corte y la renueva tras el éxito", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValue(ok);
    vi.stubGlobal("fetch", fetchMock);
    const onError = vi.fn();
    const { result } = renderHook(() =>
      useApiAction({ onStart: () => {}, onError })
    );
    const request = {
      url: "/api/v1/x",
      body: { kg: 1 },
      idempotencyPrefix: "dist",
      fallbackError: "falló",
    };

    await act(() => result.current.run("a", request));
    expect(onError).toHaveBeenCalledWith(NETWORK_ERROR_MESSAGE);
    expect(result.current.busyId).toBeNull();

    await act(() => result.current.run("a", request));
    expect(sentKey(fetchMock, 1)).toBe(sentKey(fetchMock, 0));

    await act(() => result.current.run("a", request));
    expect(sentKey(fetchMock, 2)).not.toBe(sentKey(fetchMock, 1));
  });

  it("usa otra clave si cambia el payload", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useApiAction({ onStart: () => {}, onError: () => {} })
    );
    const base = { url: "/api/v1/x", idempotencyPrefix: "dist", fallbackError: "f" };

    await act(() => result.current.run("a", { ...base, body: { kg: 1 } }));
    await act(() => result.current.run("a", { ...base, body: { kg: 2 } }));

    expect(sentKey(fetchMock, 1)).not.toBe(sentKey(fetchMock, 0));
  });
});

describe("requestJson", () => {
  it("devuelve el mensaje de respaldo si la respuesta no es JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => {
          throw new SyntaxError("html");
        },
      })
    );
    await expect(requestJson("/x", {}, "respaldo")).resolves.toEqual({
      ok: false,
      status: 500,
      message: "respaldo",
    });
  });
});
