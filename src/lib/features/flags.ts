import type { ServerEnv } from "@/lib/env/server";

/**
 * Feature flags de sostenibilidad comercial y reglas de acceso gratuito (Fase 6 / P16).
 *
 * Principios no negociables:
 *  - Vecinos y recuperadores urbanos JAMÁS pagan por acceso básico.
 *  - Ningún cobro real ni pasarela de pagos se integra sin decisión explícita.
 *  - Las capacidades institucionales/comerciales viven detrás de feature flags
 *    apagados por defecto y acotados a organizaciones (comercios, consorcios,
 *    empresas o instituciones).
 */

export type ActorBillingRole =
  | "neighbor"
  | "collector"
  | "cooperative"
  | "business"
  | "condo"
  | "compost_operator"
  | "community";

export interface CommercialFeatureFlags {
  orgSubscriptionsEnabled: boolean;
  aggregatedReportsEnabled: boolean;
  serviceCoordinationEnabled: boolean;
  /** Invariante duro hasta aprobación explícita de integración de cobros. */
  realPaymentsIntegrated: false;
  basicAccessFreeForNeighborsAndCollectors: true;
}

export function getCommercialFeatureFlags(
  env: Pick<
    ServerEnv,
    | "FEATURE_ORG_SUBSCRIPTIONS_ENABLED"
    | "FEATURE_AGGREGATED_REPORTS_ENABLED"
    | "FEATURE_SERVICE_COORDINATION_ENABLED"
  >
): CommercialFeatureFlags {
  return {
    orgSubscriptionsEnabled: env.FEATURE_ORG_SUBSCRIPTIONS_ENABLED,
    aggregatedReportsEnabled: env.FEATURE_AGGREGATED_REPORTS_ENABLED,
    serviceCoordinationEnabled: env.FEATURE_SERVICE_COORDINATION_ENABLED,
    realPaymentsIntegrated: false,
    basicAccessFreeForNeighborsAndCollectors: true,
  };
}

export interface AccessBillingDecision {
  actorRole: ActorBillingRole;
  basicAccessFree: true;
  eligibleForCommercialPlan: boolean;
  reason: string;
}

/**
 * Evalúa si un rol puede ser objeto de un plan comercial opcional de organización.
 * Vecinos y recuperadores siempre tienen acceso básico gratuito y no son facturables.
 */
export function evaluateActorBillingPolicy(
  actorRole: ActorBillingRole
): AccessBillingDecision {
  if (actorRole === "neighbor" || actorRole === "collector") {
    return {
      actorRole,
      basicAccessFree: true,
      eligibleForCommercialPlan: false,
      reason:
        "Acceso básico permanentemente gratuito para vecinos y recuperadores urbanos (regla P16).",
    };
  }

  if (actorRole === "community") {
    return {
      actorRole,
      basicAccessFree: true,
      eligibleForCommercialPlan: false,
      reason:
        "Organizaciones comunitarias sin fines de lucro operan sin cobro por acceso básico.",
    };
  }

  return {
    actorRole,
    basicAccessFree: true,
    eligibleForCommercialPlan: true,
    reason:
      "Elegible únicamente para servicios opcionales validados (reportes agregados o coordinación recurrente) bajo feature flag y acuerdo explícito.",
  };
}
