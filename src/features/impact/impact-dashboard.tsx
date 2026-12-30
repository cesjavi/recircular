"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ShieldIcon } from "@/components/icons";
import { MassFlowChart, RateMeterBar } from "@/components/ui/charts";
import { AlertBanner, SkeletonCard } from "@/components/ui/primitives";
import type { ImpactMetricsDto } from "@/lib/validation/receptions";

function formatPct(rate: number | null): string {
  if (rate === null) return "Sin datos suficientes";
  return `${(rate * 100).toFixed(1)}%`;
}

export function ImpactDashboard() {
  const [metrics, setMetrics] = useState<ImpactMetricsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch("/api/v1/impact", {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (res.status === 401) {
          setUnauthenticated(true);
          return;
        }
        const json = (await res.json()) as {
          data?: ImpactMetricsDto;
          error?: { message?: string };
        };
        if (!res.ok || !json.data) {
          setError(
            json.error?.message ?? "No pudimos cargar las métricas de trazabilidad."
          );
          return;
        }
        setMetrics(json.data);
      } catch {
        if (!controller.signal.aborted) {
          setError("Sin conexión con el servidor.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
        <SkeletonCard lines={4} />
      </div>
    );
  }

  if (unauthenticated) {
    return (
      <section className="card-surface space-y-4 rounded-2xl p-6">
        <h2 className="text-lg font-bold">Iniciá sesión para ver trazabilidad</h2>
        <p className="max-w-xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Los indicadores agregados muestran tus lotes publicados (estimados), retiros registrados y
          recepciones medidas en compostera sin doble conteo.
        </p>
        <Link
          href="/ingresar"
          className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
        >
          Ingresar
        </Link>
      </section>
    );
  }

  if (error || !metrics) {
    return (
      <AlertBanner tone="danger">
        {error ?? "Sin métricas disponibles."}
      </AlertBanner>
    );
  }

  const maxReasonKg = Math.max(
    ...metrics.rejectionRate.byReason.map((r) => r.rejectedKg),
    1
  );

  async function handleDownloadExport(format: "csv" | "json") {
    const res = await fetch(`/api/v1/impact/export?format=${format}`);
    if (!res.ok) {
      setError("No se pudo generar la exportación agregada.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      format === "csv"
        ? "recircular-impacto-agregado.csv"
        : "recircular-reporte-institucional.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-medium text-[var(--color-ink-muted)]">
          Ámbito consultado:{" "}
          <span className="rounded-md bg-[var(--color-surface-soft)] px-2 py-0.5 font-semibold text-[var(--color-ink)]">
            {metrics.scope}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadExport("csv")}
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] bg-[var(--color-surface)] px-4 py-2 text-xs font-semibold text-[var(--color-compost)] transition-colors hover:bg-[var(--color-sage-soft)]"
          >
            Exportar CSV agregado
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadExport("json")}
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-4 py-2 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-soft)]"
          >
            Reporte institucional (JSON)
          </button>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="card-surface rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-semibold text-[var(--color-ink-muted)]">
            Publicados (peso estimado)
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-[var(--color-ink)]">
            {metrics.weightsKg.publishedEstimatedKg} kg
          </p>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            {metrics.counts.publishedListings} publicaciones orgánicas
          </p>
        </article>

        <article className="card-surface rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-semibold text-[var(--color-dry)]">
            Retirados en calle
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-[var(--color-ink)]">
            {metrics.weightsKg.collectedTotalKg} kg
          </p>
          <p className="mt-1 text-xs tabular-nums text-[var(--color-ink-muted)]">
            Balanza: {metrics.weightsKg.collectedMeasuredKg} kg · Est.:{" "}
            {metrics.weightsKg.collectedEstimatedKg} kg
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] p-4 shadow-2xs sm:p-5">
          <p className="text-xs font-semibold text-[var(--color-compost)]">
            Aceptados en compostera (medido)
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-[var(--color-compost)]">
            {metrics.weightsKg.acceptedMeasuredKg} kg
          </p>
          <p className="mt-1 text-xs text-[var(--color-compost)]">
            {metrics.counts.receptionsRecorded} recepciones inmutables
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] p-4 shadow-2xs sm:p-5">
          <p className="text-xs font-semibold text-[var(--color-warning-ink)]">
            Rechazados (trazabilidad transparente)
          </p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-[var(--color-warning-ink)]">
            {metrics.weightsKg.rejectedMeasuredKg} kg
          </p>
          <p className="mt-1 text-xs text-[var(--color-warning-ink)]">
            Nunca se eliminan ni alteran para mejorar métricas
          </p>
        </article>
      </section>

      <MassFlowChart
        publishedEstimatedKg={metrics.weightsKg.publishedEstimatedKg}
        collectedMeasuredKg={metrics.weightsKg.collectedMeasuredKg}
        collectedEstimatedKg={metrics.weightsKg.collectedEstimatedKg}
        acceptedMeasuredKg={metrics.weightsKg.acceptedMeasuredKg}
        rejectedMeasuredKg={metrics.weightsKg.rejectedMeasuredKg}
      />

      <section className="grid gap-4 md:grid-cols-2">
        <article className="card-surface space-y-3 rounded-2xl p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-bold">Tasa de retiro</h2>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--color-compost)]">
              {formatPct(metrics.pickupRate.rate)}
            </p>
          </div>
          <RateMeterBar
            rate={metrics.pickupRate.rate}
            tone="compost"
            label="Tasa de retiro completado"
          />
          <p className="text-xs tabular-nums text-[var(--color-ink-muted)]">
            Denominador explícito: {metrics.pickupRate.numerator} completados /{" "}
            {metrics.pickupRate.denominator} publicaciones elegibles cerradas o
            vencidas en el período.
          </p>
        </article>

        <article className="card-surface space-y-3 rounded-2xl p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-bold">
              Tasa de rechazo / contaminación
            </h2>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--color-warning-ink)]">
              {formatPct(metrics.rejectionRate.rate)}
            </p>
          </div>
          <RateMeterBar
            rate={metrics.rejectionRate.rate}
            tone="warning"
            label="Tasa de rechazo por contaminación"
          />
          <p className="text-xs tabular-nums text-[var(--color-ink-muted)]">
            Denominador explícito: {metrics.rejectionRate.numeratorKg} kg
            rechazados / {metrics.rejectionRate.denominatorKg} kg recibidos en
            compostera.
          </p>
          {metrics.rejectionRate.byReason.length > 0 ? (
            <ul className="space-y-2 border-t border-[var(--color-border-subtle)] pt-3 text-xs">
              {metrics.rejectionRate.byReason.map((item) => {
                const widthPct = Math.max(
                  6,
                  Math.round((item.rejectedKg / maxReasonKg) * 100)
                );
                return (
                  <li key={item.reason} className="space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="truncate font-medium text-[var(--color-ink)]">
                        {item.reason}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-[var(--color-warning-ink)]">
                        {item.rejectedKg} kg ({item.count})
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]">
                      <div
                        className="h-full rounded-full bg-[var(--color-terracotta)]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </article>
      </section>

      <section className="flex items-start gap-2.5 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-4 text-xs text-[var(--color-ink-muted)]">
        <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-compost)]" />
        <p>
          <strong className="text-[var(--color-ink)]">
            Integridad metodológica:
          </strong>{" "}
          {metrics.co2Disclaimer} Cada peso aceptado se cuenta exactamente una
          vez por recepción inmutable.
        </p>
      </section>
    </div>
  );
}
