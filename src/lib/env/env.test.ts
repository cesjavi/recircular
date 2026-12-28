// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isSupabasePublicConfigured, parsePublicEnv } from "./public";
import { parseServerEnv } from "./server";

describe("parsePublicEnv", () => {
  it("acepta variables vacías en etapa de fundaciones sin lanzar error", () => {
    const env = parsePublicEnv({});
    expect(env.NEXT_PUBLIC_APP_URL).toBeUndefined();
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(isSupabasePublicConfigured(env)).toBe(false);
  });

  it("acepta URLs y claves públicas válidas", () => {
    const env = parsePublicEnv({
      NEXT_PUBLIC_APP_URL: "https://recircular.example.com",
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_demo_key",
      NEXT_PUBLIC_MAP_STYLE_URL: "https://tiles.example.com/style.json",
    });

    expect(env.NEXT_PUBLIC_APP_URL).toBe("https://recircular.example.com");
    expect(isSupabasePublicConfigured(env)).toBe(true);
  });

  it("rechaza URLs públicas malformadas", () => {
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "no-es-una-url",
      })
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });
});

describe("parseServerEnv", () => {
  it("valida email de remitente y no expone secretos en errores", () => {
    const secretValue = "super-secret-service-role-token-do-not-leak";

    expect(() =>
      parseServerEnv({
        SUPABASE_SERVICE_ROLE_KEY: secretValue,
        EMAIL_FROM: "correo-invalido",
      })
    ).toThrow(/EMAIL_FROM/);

    try {
      parseServerEnv({
        SUPABASE_SERVICE_ROLE_KEY: secretValue,
        EMAIL_FROM: "correo-invalido",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toContain(secretValue);
    }
  });

  it("acepta configuración de servidor válida", () => {
    const env = parseServerEnv({
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      CRON_SECRET: "cron-secret-example",
      EMAIL_FROM: "no-responder@recircular.example.com",
    });

    expect(env.CRON_SECRET).toBe("cron-secret-example");
    expect(env.EMAIL_FROM).toBe("no-responder@recircular.example.com");
  });
});
