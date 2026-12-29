import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { parsePublicEnv } from "@/lib/env/public";
import { parseServerEnv } from "@/lib/env/server";
import { jsonError, jsonOk } from "@/lib/http/responses";
import { createRequestId } from "@/lib/observability/request-id";
import {
  runDispatchJob,
  type DispatcherRpcClient,
  type OutboxRow,
} from "@/server/jobs/dispatcher";
import type { Database } from "@/types/database";

export const dynamic = "force-dynamic";

function verifyCronSecret(request: NextRequest, expectedSecret: string): boolean {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return false;
  const provided = auth.slice(7).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * POST /api/v1/jobs/dispatch
 * Endpoint interno protegido por CRON_SECRET para barrido de vencimientos
 * y despacho acotado del outbox con backoff y recuperación de locks.
 */
export async function POST(request: NextRequest) {
  const requestId = createRequestId(request.headers.get("x-request-id"));
  const serverEnv = parseServerEnv();
  const publicEnv = parsePublicEnv();

  if (!serverEnv.CRON_SECRET) {
    return jsonError(
      503,
      "SCHEDULER_NOT_CONFIGURED",
      "La credencial CRON_SECRET del scheduler no está configurada en este entorno.",
      requestId
    );
  }

  if (!verifyCronSecret(request, serverEnv.CRON_SECRET)) {
    return jsonError(
      401,
      "UNAUTHORIZED_SCHEDULER",
      "Credencial de scheduler inválida o ausente.",
      requestId
    );
  }

  if (
    !publicEnv.NEXT_PUBLIC_SUPABASE_URL ||
    !serverEnv.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return jsonError(
      503,
      "SERVICE_ROLE_NOT_CONFIGURED",
      "El cliente de servicio para trabajos programados no está configurado.",
      requestId
    );
  }

  const admin = createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    serverEnv.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );

  const client: DispatcherRpcClient = {
    async expireStaleRecords() {
      const { data, error } = await admin.rpc("expire_stale_records");
      if (error) throw new Error("Error ejecutando expire_stale_records");
      const parsed = (data ?? {}) as {
        expiredListings?: number;
        expiredRequests?: number;
        expiredPickups?: number;
      };
      return {
        expiredListings: parsed.expiredListings ?? 0,
        expiredRequests: parsed.expiredRequests ?? 0,
        expiredPickups: parsed.expiredPickups ?? 0,
      };
    },
    async generateRecurringOccurrences(horizonHours, batchSize) {
      const { data, error } = await admin.rpc(
        "generate_recurring_occurrences_batch",
        {
          p_horizon_hours: horizonHours,
          p_batch_size: batchSize,
        }
      );
      if (error) {
        throw new Error("Error ejecutando generate_recurring_occurrences_batch");
      }
      const parsed = (data ?? {}) as {
        generated?: number;
        skippedDuplicates?: number;
      };
      return {
        generated: parsed.generated ?? 0,
        skippedDuplicates: parsed.skippedDuplicates ?? 0,
      };
    },
    async claimOutboxBatch(batchSize, lockSeconds) {
      const { data, error } = await admin.rpc("claim_outbox_batch", {
        p_batch_size: batchSize,
        p_lock_seconds: lockSeconds,
      });
      if (error) throw new Error("Error reclamando lote de outbox");
      return ((data ?? []) as unknown as OutboxRow[]);
    },
    async completeOutboxItem(id, success, errMsg) {
      const { error } = await admin.rpc("complete_outbox_item", {
        p_outbox_id: id,
        p_success: success,
        p_error: errMsg ?? undefined,
      });
      if (error) throw new Error("Error completando registro de outbox");
    },
  };

  try {
    const summary = await runDispatchJob(client, {
      batchSize: 20,
      lockSeconds: 60,
      maxDurationMs: 8_000,
      requestId,
    });
    return jsonOk({ data: summary }, requestId, 200);
  } catch {
    return jsonError(
      500,
      "DISPATCH_ERROR",
      "No se pudo completar el ciclo de despacho.",
      requestId
    );
  }
}
