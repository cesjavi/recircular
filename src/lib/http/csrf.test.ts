// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { safeRedirectPath, verifyCsrfOrigin } from "./csrf";

describe("verifyCsrfOrigin", () => {
  it("permite GET sin encabezado Origin", () => {
    const req = new NextRequest("http://localhost:3000/api/v1/me", {
      method: "GET",
    });
    expect(verifyCsrfOrigin(req)).toEqual({ ok: true });
  });

  it("permite POST mismo origen", () => {
    const req = new NextRequest("http://localhost:3000/api/v1/organizations", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    });
    expect(verifyCsrfOrigin(req)).toEqual({ ok: true });
  });

  it("permite PATCH usando Referer del mismo origen cuando falta Origin", () => {
    const req = new NextRequest("https://recircular-nu.vercel.app/api/v1/me", {
      method: "PATCH",
      headers: { referer: "https://recircular-nu.vercel.app/perfil" },
    });
    expect(verifyCsrfOrigin(req)).toEqual({ ok: true });
  });

  it("rechaza mutación con Origin externo malicioso", () => {
    const req = new NextRequest("https://recircular-nu.vercel.app/api/v1/me", {
      method: "PATCH",
      headers: { origin: "https://attacker.invalid" },
    });
    const res = verifyCsrfOrigin(req);
    expect(res.ok).toBe(false);
  });

  it("rechaza mutación por cookie sin Origin ni Referer", () => {
    const req = new NextRequest("http://localhost:3000/api/v1/me", {
      method: "PATCH",
    });
    const res = verifyCsrfOrigin(req);
    expect(res.ok).toBe(false);
  });

  it("permite mutación autenticada explícitamente con Authorization: Bearer", () => {
    const req = new NextRequest("http://localhost:3000/api/v1/me", {
      method: "PATCH",
      headers: { authorization: "Bearer test.jwt.token" },
    });
    expect(verifyCsrfOrigin(req)).toEqual({ ok: true });
  });
});

describe("safeRedirectPath", () => {
  it("acepta rutas relativas internas válidas", () => {
    expect(safeRedirectPath("/perfil")).toBe("/perfil");
    expect(safeRedirectPath("/mapa?stream=organic")).toBe("/mapa?stream=organic");
  });

  it("bloquea intentos de Open Redirect externos o protocol-relative", () => {
    expect(safeRedirectPath("https://evil.invalid/phish")).toBe("/perfil");
    expect(safeRedirectPath("//evil.invalid/phish")).toBe("/perfil");
    expect(safeRedirectPath("/\\evil.invalid")).toBe("/perfil");
    expect(safeRedirectPath("/perfil\r\nSet-Cookie: a=1")).toBe("/perfil");
  });
});
