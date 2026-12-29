// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/lib/env/server";
import {
  evaluateActorBillingPolicy,
  getCommercialFeatureFlags,
} from "@/lib/features/flags";
import {
  canAccessOrgScopedResource,
  isPointWithinCityScope,
  resolveCityScope,
} from "@/lib/geo/city-scopes";

describe("Feature flags comerciales, acceso gratuito y ámbitos multi-ciudad (P16)", () => {
  it("mantiene todos los flags comerciales apagados por defecto y sin cobros reales integrados", () => {
    const env = parseServerEnv({});
    const flags = getCommercialFeatureFlags(env);

    expect(flags.orgSubscriptionsEnabled).toBe(false);
    expect(flags.aggregatedReportsEnabled).toBe(false);
    expect(flags.serviceCoordinationEnabled).toBe(false);
    expect(flags.realPaymentsIntegrated).toBe(false);
    expect(flags.basicAccessFreeForNeighborsAndCollectors).toBe(true);
  });

  it("impide cobrar acceso básico a vecinos, recuperadores y organizaciones comunitarias", () => {
    for (const role of ["neighbor", "collector", "community"] as const) {
      const policy = evaluateActorBillingPolicy(role);
      expect(policy.basicAccessFree).toBe(true);
      expect(policy.eligibleForCommercialPlan).toBe(false);
    }

    const biz = evaluateActorBillingPolicy("business");
    expect(biz.basicAccessFree).toBe(true);
    expect(biz.eligibleForCommercialPlan).toBe(true);
  });

  it("valida ámbitos por ciudad y aislamiento estricto entre organizaciones", () => {
    expect(resolveCityScope("ar-caba")?.active).toBe(true);
    expect(resolveCityScope("ar-gba-norte")?.active).toBe(false);

    // Caballito está dentro de ar-caba; Córdoba capital está fuera
    expect(isPointWithinCityScope(-34.6186, -58.4426, "ar-caba")).toBe(true);
    expect(isPointWithinCityScope(-31.4201, -64.1888, "ar-caba")).toBe(false);

    // Mismo org en ciudad activa -> permitido
    expect(
      canAccessOrgScopedResource({
        actorOrgIds: ["org-1"],
        actorPlatformRoles: [],
        targetOrgId: "org-1",
        targetCityCode: "ar-caba",
      }).allowed
    ).toBe(true);

    // Otra org -> bloqueado
    expect(
      canAccessOrgScopedResource({
        actorOrgIds: ["org-1"],
        actorPlatformRoles: [],
        targetOrgId: "org-2",
        targetCityCode: "ar-caba",
      }).allowed
    ).toBe(false);

    // Ciudad inactiva -> bloqueado incluso para admin hasta habilitar expansión
    expect(
      canAccessOrgScopedResource({
        actorOrgIds: ["org-1"],
        actorPlatformRoles: ["admin"],
        targetOrgId: "org-1",
        targetCityCode: "ar-gba-norte",
      }).allowed
    ).toBe(false);
  });
});
