"use client";

import Link from "next/link";
import { useState } from "react";

export interface AdminReportRowDto {
  id: string;
  listingId: string;
  listingTitle: string | null;
  listingStatus: string | null;
  category: string;
  details: string | null;
  status: string;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

interface AdminModerationPanelProps {
  initialReports: AdminReportRowDto[];
}

export function AdminModerationPanel({
  initialReports,
}: AdminModerationPanelProps) {
  const [reports, setReports] = useState(initialReports);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const openCount = reports.filter((r) => r.status === "open").length;
  const resolvedCount = reports.filter((r) => r.status === "resolved").length;
  const dismissedCount = reports.filter((r) => r.status === "dismissed").length;

  const handleModerate = async (
    reportId: string,
    status: "resolved" | "dismissed",
    hideListing: boolean
  ) => {
    const resolutionNotes = (notesById[reportId] ?? "").trim();
    if (resolutionNotes.length < 5) {
      setFeedback({
        type: "error",
        text: "Indicá un motivo de moderación de al menos 5 caracteres.",
      });
      return;
    }

    setBusyId(reportId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/admin/reports/${reportId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          resolutionNotes,
          hideListing,
        }),
      });
      const json = (await res.json()) as {
        data?: { listingStatus?: string };
        error?: { message?: string };
      };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error?.message ?? "No se pudo registrar la moderación.",
        });
        return;
      }

      setReports((prev) =>
        prev.map((r) =>
          r.id === reportId
            ? {
                ...r,
                status,
                resolutionNotes,
                listingStatus: json.data?.listingStatus ?? r.listingStatus,
              }
            : r
        )
      );
      setFeedback({
        type: "ok",
        text: hideListing
          ? "Reporte resuelto, publicación ocultada y auditoría registrada."
          : "Resolución auditada registrada correctamente.",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link
          href="/admin/organizaciones"
          className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
        >
          ← Volver a verificación de organizaciones
        </Link>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-amber-200 bg-[var(--color-warning-soft)] p-4">
          <p className="text-xs font-medium text-[var(--color-warning-ink)]">
            Reportes abiertos
          </p>
          <p className="mt-1 text-2xl font-bold text-[var(--color-warning-ink)]">
            {openCount}
          </p>
        </article>
        <article className="rounded-2xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] p-4">
          <p className="text-xs font-medium text-[var(--color-compost)]">
            Resueltos
          </p>
          <p className="mt-1 text-2xl font-bold text-[var(--color-compost)]">
            {resolvedCount}
          </p>
        </article>
        <article className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4">
          <p className="text-xs font-medium text-[var(--color-ink-muted)]">
            Desestimados
          </p>
          <p className="mt-1 text-2xl font-bold">{dismissedCount}</p>
        </article>
      </section>

      {feedback ? (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`rounded-2xl border p-4 text-sm ${
            feedback.type === "error"
              ? "border-rose-200 bg-[var(--color-terracotta-soft)] text-[var(--color-terracotta)]"
              : "border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] text-[var(--color-compost)]"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
        <h2 className="text-base font-bold">
          Cola de reportes de abuso ({reports.length})
        </h2>

        {reports.length === 0 ? (
          <p className="text-sm text-[var(--color-ink-muted)]">
            No hay reportes registrados por el momento.
          </p>
        ) : (
          <ul className="space-y-4">
            {reports.map((rep) => (
              <li
                key={rep.id}
                className="space-y-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold">
                    {rep.listingTitle ?? rep.listingId}
                  </p>
                  <span className="rounded-full bg-[var(--color-surface)] px-2.5 py-0.5 text-xs font-semibold">
                    Reporte: {rep.status} · Publicación: {rep.listingStatus ?? "—"}
                  </span>
                </div>
                <p className="text-xs text-[var(--color-ink-muted)]">
                  Categoría: <strong>{rep.category}</strong>
                  {rep.details ? ` — ${rep.details}` : ""}
                </p>

                {rep.resolutionNotes ? (
                  <p className="text-xs text-[var(--color-compost)]">
                    Resolución registrada: {rep.resolutionNotes}
                  </p>
                ) : null}

                {rep.status === "open" || rep.status === "reviewing" ? (
                  <div className="space-y-2 border-t border-[var(--color-border-subtle)] pt-3">
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Motivo auditado de resolución</span>
                      <input
                        type="text"
                        value={notesById[rep.id] ?? ""}
                        onChange={(e) =>
                          setNotesById((prev) => ({
                            ...prev,
                            [rep.id]: e.target.value,
                          }))
                        }
                        placeholder="Ej.: material contaminado confirmado; se oculta publicación"
                        className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === rep.id}
                        onClick={() =>
                          void handleModerate(rep.id, "resolved", true)
                        }
                        className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-terracotta)] px-4 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Resolver y ocultar publicación
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rep.id}
                        onClick={() =>
                          void handleModerate(rep.id, "resolved", false)
                        }
                        className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Resolver sin ocultar
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rep.id}
                        onClick={() =>
                          void handleModerate(rep.id, "dismissed", false)
                        }
                        className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] px-4 text-xs font-semibold disabled:opacity-50"
                      >
                        Desestimar
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
