import { logStructured } from "@/lib/observability/logger";
import {
  buildSafeOutboxEmail,
  MockEmailProvider,
  type EmailProvider,
} from "@/server/notifications/email-adapter";

export interface OutboxRow {
  id: string;
  topic: string;
  payload: Record<string, unknown>;
  dedupe_key: string;
  status: string;
  attempts: number;
}

export interface DispatcherRpcClient {
  expireStaleRecords(): Promise<{
    expiredListings: number;
    expiredRequests: number;
    expiredPickups: number;
  }>;
  generateRecurringOccurrences?(
    horizonHours: number,
    batchSize: number
  ): Promise<{
    generated: number;
    skippedDuplicates: number;
  }>;
  claimOutboxBatch(batchSize: number, lockSeconds: number): Promise<OutboxRow[]>;
  completeOutboxItem(
    id: string,
    success: boolean,
    error?: string | null
  ): Promise<void>;
}

export interface DispatchSummary {
  expired: {
    expiredListings: number;
    expiredRequests: number;
    expiredPickups: number;
  };
  recurring: {
    generated: number;
    skippedDuplicates: number;
  };
  outbox: {
    claimed: number;
    sent: number;
    failed: number;
    skippedByTimeBudget: number;
  };
  durationMs: number;
}

/**
 * Ejecuta un ciclo acotado por lote y tiempo:
 * 1. Vencimientos pendientes (`expire_stale_records`).
 * 2. Despacho seguro de outbox con recuperación de locks vencidos y backoff.
 */
export async function runDispatchJob(
  client: DispatcherRpcClient,
  options?: {
    batchSize?: number;
    lockSeconds?: number;
    maxDurationMs?: number;
    emailProvider?: EmailProvider;
    requestId?: string;
  }
): Promise<DispatchSummary> {
  const startedAt = Date.now();
  const batchSize = Math.min(50, Math.max(1, options?.batchSize ?? 20));
  const lockSeconds = Math.min(300, Math.max(15, options?.lockSeconds ?? 60));
  const maxDurationMs = Math.min(25_000, Math.max(500, options?.maxDurationMs ?? 8_000));
  const provider = options?.emailProvider ?? new MockEmailProvider();

  const expired = await client.expireStaleRecords();
  const recurring = client.generateRecurringOccurrences
    ? await client.generateRecurringOccurrences(48, batchSize)
    : { generated: 0, skippedDuplicates: 0 };
  const claimedRows = await client.claimOutboxBatch(batchSize, lockSeconds);

  let sent = 0;
  let failed = 0;
  let skippedByTimeBudget = 0;

  for (const row of claimedRows) {
    if (Date.now() - startedAt >= maxDurationMs) {
      skippedByTimeBudget += 1;
      await client.completeOutboxItem(
        row.id,
        false,
        "Presupuesto de tiempo de lote alcanzado; reprogramado."
      );
      continue;
    }

    try {
      const safeEmail = buildSafeOutboxEmail({
        dedupe_key: row.dedupe_key,
        topic: row.topic,
        payload:
          row.payload && typeof row.payload === "object"
            ? (row.payload as Record<string, unknown>)
            : {},
      });

      const outcome = await provider.send(safeEmail);
      if (outcome.delivered) {
        await client.completeOutboxItem(row.id, true, null);
        sent += 1;
      } else {
        await client.completeOutboxItem(
          row.id,
          false,
          outcome.error ?? "Fallo del proveedor externo"
        );
        failed += 1;
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Error inesperado al despachar outbox";
      await client.completeOutboxItem(row.id, false, msg);
      failed += 1;
    }
  }

  const summary: DispatchSummary = {
    expired,
    recurring,
    outbox: {
      claimed: claimedRows.length,
      sent,
      failed,
      skippedByTimeBudget,
    },
    durationMs: Date.now() - startedAt,
  };

  logStructured("info", "jobs.dispatch.completed", {
    requestId: options?.requestId,
    provider: provider.name,
    ...summary,
  });

  return summary;
}
