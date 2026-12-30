"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertBanner, Badge } from "@/components/ui/primitives";
import {
  ORG_TYPE_ES,
  VERIFICATION_STATUS_META,
} from "@/components/ui/stream-styles";
import type { OrganizationPublicDto } from "@/lib/validation/auth-orgs";

interface AdminOrgPanelProps {
  initialOrganizations: OrganizationPublicDto[];
  canVerify: boolean;
}

export function AdminOrgPanel({
  initialOrganizations,
  canVerify,
}: AdminOrgPanelProps) {
  const router = useRouter();
  const [organizations, setOrganizations] = useState(initialOrganizations);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDecision = async (
    orgId: string,
    status: "verified" | "rejected" | "suspended"
  ) => {
    const reason = (reasons[orgId] ?? "").trim();
    if (reason.length < 3) {
      setFeedback("Ingresá un motivo auditable de al menos 3 caracteres.");
      return;
    }

    setBusyId(orgId);
    setFeedback(null);
    try {
      const response = await fetch(`/api/v1/admin/organizations/${orgId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, reason }),
      });
      const json = (await response.json()) as {
        data?: OrganizationPublicDto;
        error?: { message: string };
      };
      if (!response.ok || !json.data) {
        setFeedback(json.error?.message ?? "No se pudo registrar la decisión.");
        return;
      }

      setOrganizations((prev) =>
        prev.map((org) => (org.id === orgId ? json.data! : org))
      );
      setFeedback(`Estado actualizado a "${status}" con registro en auditoría.`);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  if (organizations.length === 0) {
    return (
      <p className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 text-sm text-[var(--color-ink-muted)]">
        No hay organizaciones registradas en este entorno todavía.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Link
          href="/admin/moderacion"
          className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
        >
          Ir a moderación de reportes →
        </Link>
      </div>

      {feedback ? <AlertBanner tone="success">{feedback}</AlertBanner> : null}

      <ul className="space-y-3">
        {organizations.map((org) => {
          const statusMeta = VERIFICATION_STATUS_META[org.verificationStatus] ?? {
            label: org.verificationStatus,
            tone: "neutral" as const,
          };
          return (
            <li
              key={org.id}
              className="card-surface space-y-3 rounded-2xl p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[var(--color-ink)]">
                    {org.name}
                  </h2>
                  <p className="text-xs text-[var(--color-ink-muted)]">
                    {ORG_TYPE_ES[org.type] ?? org.type}
                  </p>
                </div>
                <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
              </div>

            {canVerify ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={reasons[org.id] ?? ""}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [org.id]: e.target.value }))
                  }
                  placeholder="Motivo auditable (ej. documentación y capacidad confirmadas)"
                  aria-label={`Motivo para ${org.name}`}
                  className="min-h-11 flex-1 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === org.id}
                    onClick={() => void handleDecision(org.id, "verified")}
                    className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--color-compost-hover)] disabled:opacity-50"
                  >
                    Verificar
                  </button>
                  <button
                    type="button"
                    disabled={busyId === org.id}
                    onClick={() => void handleDecision(org.id, "rejected")}
                    className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-terracotta)] px-3.5 text-xs font-semibold text-[var(--color-terracotta)] hover:bg-[var(--color-terracotta-soft)] disabled:opacity-50"
                  >
                    Rechazar
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--color-ink-muted)]">
                Vista de solo lectura para moderación. La verificación definitiva requiere rol
                administrador.
              </p>
            )}
          </li>
          );
        })}
      </ul>
    </div>
  );
}
