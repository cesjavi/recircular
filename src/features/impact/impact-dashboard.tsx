"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 text-sm text-[var(--color-ink-muted)]">
        Calculando métricas trazables sin doble conteo...
      </section>
    );
  }

  if (unauthenticated) {
    return (
      <section className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
        <h2 className="text-lg font-bold">Iniciá sesión para ver trazabilidad</h2>
        <p className="text-sm text-[var(--color-ink-muted)]">
          Los indicadores agregados muestran tus lotes publicados (estimados), retiros registrados y
          recepciones medidas en compostera sin doble conteo.
        </p>
        <Link
          href="/ingresar"
          className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white"
        >
          Ingresar
        </Link>
      </section>
    );
  }

  if (error || !metrics) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-rose-200 bg-[var(--color-terracotta-soft)] p-4 text-sm text-[var(--color-terracotta)]"
      >
        {error ?? "Sin métricas disponibles."}
      </div>
    );
  }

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
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => void handleDownloadExport("csv")}
          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] bg-white px-4 py-2 text-xs font-semibold text-[var(--color-compost)] hover:bg-emerald-50"
        >
          Exportar CSV agregado
        </button>
        <button
          type="button"
          onClick={() => void handleDownloadExport("json")}
          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] bg-white px-4 py-2 text-xs font-semibold hover:bg-[var(--color-surface-muted)]"
        >
          Reporte institucional (JSON)
        </button>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4">
          <p className="text-xs font-medium text-[var(--color-ink-muted)]">
            Publicados (peso estimado)
          </p>
          <p className="mt-1 text-2xl font-bold text-[var(--color-ink)]">
            {metrics.weightsKg.publishedEstimatedKg} kg
          </p>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            {metrics.counts.publishedListings} publicaciones orgánicas
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4">
          <p className="text-xs font-medium text-[var(--color-ink-muted)]">
            Retirados en calle
          </p>
          <p className="mt-1 text-2xl font-bold text-[var(--color-ink)]">
            {metrics.weightsKg.collectedTotalKg} kg
          </p>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            Medido balanza: {metrics.weightsKg.collectedMeasuredKg} kg ·
            Estimado: {metrics.weightsKg.collectedEstimatedKg} kg
          </p>
        </article>

        <article className="rounded-2xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] p-4">
          <p className="text-xs font-medium text-[var(--color-compost)]">
            Aceptados en compostera (medido)
          </p>
          <p className="mt-1 text-2xl font-bold text-[var(--color-compost)]">
            {metrics.weightsKg.acceptedMeasuredKg} kg
          </p>
          <p className="mt-1 text-xs text-[var(--color-compost)]">
            {metrics.counts.receptionsRecorded} recepciones inmutables
          </p>
        </article>

        <article className="rounded-2xl border border-amber-200 bg-[var(--color-warning-soft)] p-4">
          <p className="text-xs font-medium text-[var(--color-warning-ink)]">
            Rechazados (trazabilidad transparente)
          </p>
          <p className="mt-1 text-2xl font-bold text-[var(--color-warning-ink)]">
            {metrics.weightsKg.rejectedMeasuredKg} kg
          </p>
          <p className="mt-1 text-xs text-[var(--color-warning-ink)]">
            Nunca se eliminan ni alteran para mejorar métricas
          </p>
        </article>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="space-y-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
          <h2 className="text-base font-bold">Tasa de retiro</h2>
          <p className="text-2xl font-bold text-[var(--color-compost)]">
            {formatPct(metrics.pickupRate.rate)}
          </p>
          <p className="text-xs text-[var(--color-ink-muted)]">
            Denominador explícito: {metrics.pickupRate.numerator} completados /{" "}
            {metrics.pickupRate.denominator} publicaciones elegibles cerradas o
            vencidas en el período.
          </p>
        </article>

        <article className="space-y-2 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
          <h2 className="text-base font-bold">Tasa de rechazo / contaminación</h2>
          <p className="text-2xl font-bold text-[var(--color-warning-ink)]">
            {formatPct(metrics.rejectionRate.rate)}
          </p>
          <p className="text-xs text-[var(--color-ink-muted)]">
            Denominador explícito: {metrics.rejectionRate.numeratorKg} kg
            rechazados / {metrics.rejectionRate.denominatorKg} kg recibidos en
            compostera.
          </p>
          {metrics.rejectionRate.byReason.length > 0 ? (
            <ul className="mt-2 space-y-1 border-t border-[var(--color-border-subtle)] pt-2 text-xs">
              {metrics.rejectionRate.byReason.map((item) => (
                <li key={item.reason} className="flex justify-between gap-2">
                  <span>{item.reason}</span>
                  <span className="font-semibold">
                    {item.rejectedKg} kg ({item.count})
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </article>
      </section>

      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-4 text-xs text-[var(--color-ink-muted)]">
        <strong>Integridad metodológica:</strong> {metrics.co2Disclaimer} Ámbito
        consultado: <code>{metrics.scope}</code>. Cada peso aceptado se cuenta
        exactamente una vez por recepción inmutable.
      </section>
    </div>
  );
}
