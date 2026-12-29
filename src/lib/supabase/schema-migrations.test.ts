// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guardas estáticas sobre las migraciones SQL de P02.
 * IMPORTANTE: esto NO sustituye la ejecución real de `supabase/tests/rls_and_constraints.sql`
 * contra una base PostgreSQL + PostGIS (AC-18 / AC-19).
 */
const migrationsDir = path.resolve(import.meta.dirname, "../../../supabase/migrations");

function readAllMigrations(): string {
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  return files
    .map((file) => readFileSync(path.join(migrationsDir, file), "utf8"))
    .join("\n\n");
}

describe("supabase/migrations (guardas estáticas P02)", () => {
  const sql = readAllMigrations();

  it("habilita RLS en el 100% de las tablas creadas en schema public", () => {
    const createdTables = [...sql.matchAll(/CREATE TABLE public\.([a-z0-9_]+)\s*\(/g)].map(
      (match) => match[1]
    );
    const rlsEnabledTables = new Set(
      [...sql.matchAll(/ALTER TABLE public\.([a-z0-9_]+)\s+ENABLE ROW LEVEL SECURITY;/g)].map(
        (match) => match[1]
      )
    );

    expect(createdTables.length).toBeGreaterThanOrEqual(20);
    for (const table of createdTables) {
      expect(
        rlsEnabledTables.has(table),
        `Falta ENABLE ROW LEVEL SECURITY en public.${table}`
      ).toBe(true);
    }
  });

  it("mantiene tablas de Fase 4 (lotes de compost) con restricciones de inmutabilidad append-only y balance", () => {
    const phase4Tables = [
      "compost_batches",
      "compost_batch_inputs",
      "compost_measurements",
      "compost_distributions",
    ];

    for (const table of phase4Tables) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE\\s+public\\.${table}\\b`, "i"));
    }
    expect(sql).toMatch(/compost_batches_dist_le_output_chk/i);
    expect(sql).toMatch(/trg_compost_batch_inputs_append_only/i);
    expect(sql).toMatch(/trg_compost_measurements_append_only/i);
    expect(sql).toMatch(/trg_compost_distributions_append_only/i);
  });

  it("fija search_path en todas las funciones SECURITY DEFINER y revoca PUBLIC", () => {
    const fnBlocks = sql.split(/CREATE OR REPLACE FUNCTION\s+/g).slice(1);
    const secDefBlocks = fnBlocks.filter((block) => /SECURITY DEFINER/i.test(block));

    expect(secDefBlocks.length).toBeGreaterThanOrEqual(6);
    for (const block of secDefBlocks) {
      expect(block).toMatch(/SET search_path\s*=/i);
    }

    expect(sql).toMatch(/REVOKE ALL ON FUNCTION private\.is_platform_role/i);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION private\.can_access_listing_private_location/i);
  });

  it("no otorga permisos directos a anon sobre tablas privadas ni internas", () => {
    const restrictedTables = [
      "listing_private_locations",
      "compost_site_private_locations",
      "recurring_pickup_private_locations",
      "compost_batches",
      "compost_batch_inputs",
      "compost_measurements",
      "compost_distributions",
      "platform_roles",
      "idempotency_records",
      "outbox",
      "rate_limit_buckets",
      "organization_invitations",
    ];

    for (const table of restrictedTables) {
      expect(sql).not.toMatch(
        new RegExp(`GRANT\\s+[^;]*ON\\s+public\\.${table}\\s+TO\\s+[^;]*\\banon\\b`, "i")
      );
    }
  });
});
