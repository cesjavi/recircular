"use client";

import { useState } from "react";
import type { MaterialDto } from "@/lib/validation/listings";
import type { AiTriageDecisionDto } from "@/server/ai/triage-adapter";

interface AiTriagePanelProps {
  enabled: boolean;
  isAuthenticated: boolean;
  title: string;
  description: string;
  declaredMaterialCode: string;
  materials: MaterialDto[];
  /** Solo se invoca cuando el usuario presiona explícitamente el botón de confirmación manual. */
  onUserConfirmSuggestion: (materialCode: string) => void;
}

const UNCERTAINTY_LABELS: Record<AiTriageDecisionDto["uncertaintyLevel"], string> = {
  low: "Incertidumbre baja (sugerencia orientativa)",
  medium: "Incertidumbre media (revisar cuidadosamente)",
  high: "Incertidumbre alta / abstención (decisión manual requerida)",
};

export function AiTriagePanel({
  enabled,
  isAuthenticated,
  title,
  description,
  declaredMaterialCode,
  materials,
  onUserConfirmSuggestion,
}: AiTriagePanelProps) {
  const [consentGranted, setConsentGranted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AiTriageDecisionDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!enabled) {
    return null;
  }

  const handleRequestAssist = async () => {
    setNotice(null);
    if (!isAuthenticated) {
      setNotice("Iniciá sesión para usar la sugerencia opcional, o continuá manualmente.");
      return;
    }
    if (!consentGranted) {
      setNotice(
        "Marcá la casilla de consentimiento explícito antes de consultar la asistencia IA."
      );
      return;
    }
    if (title.trim().length < 3) {
      setNotice("Escribí primero un título breve (mínimo 3 caracteres).");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/v1/ai/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consentGranted: true,
          title: title.trim(),
          description: description.trim() || undefined,
          declaredMaterialCode: declaredMaterialCode || undefined,
        }),
      });
      const json = (await res.json()) as {
        data?: AiTriageDecisionDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setResult(null);
        setNotice(
          json.error?.message ??
            "Asistente no disponible. Continuá seleccionando la categoría manualmente."
        );
        return;
      }
      // Invariante AC-22: jamás auto-aplicamos el resultado al formulario!
      setResult(json.data);
    } catch {
      setResult(null);
      setNotice(
        "Error de red con el asistente opcional. Podés continuar cargando el material manualmente."
      );
    } finally {
      setBusy(false);
    }
  };

  const suggestedMaterial = result?.suggestedMaterialCode
    ? materials.find((m) => m.code === result.suggestedMaterialCode)
    : null;

  return (
    <section
      aria-labelledby="ai-triage-heading"
      className="space-y-3 rounded-xl border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-soft)] p-4"
    >
      <div>
        <h3 id="ai-triage-heading" className="text-sm font-bold">
          Asistencia opcional supervisada por IA (beta)
        </h3>
        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
          Solo sugiere categoría y advierte posibles contaminantes usando texto
          mínimo o foto sin datos ocultos. Nunca cambia tu selección ni certifica
          materiales automáticamente.
        </p>
      </div>

      <label className="flex items-start gap-2 text-xs">
        <input
          type="checkbox"
          checked={consentGranted}
          onChange={(e) => setConsentGranted(e.target.checked)}
          className="mt-0.5 h-4 w-4"
        />
        <span>
          Autorizo enviar únicamente título y descripción (sin domicilio ni datos
          personales) para recibir una sugerencia revisable manualmente.
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleRequestAssist}
          className="min-h-10 rounded-lg border border-[var(--color-compost)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)] disabled:opacity-60"
        >
          {busy ? "Consultando sugerencia…" : "Pedir sugerencia asistida (opcional)"}
        </button>
      </div>

      {notice ? (
        <p role="status" className="text-xs text-amber-900">
          {notice}
        </p>
      ) : null}

      {result ? (
        <div
          role="region"
          aria-label="Resultado orientativo de asistencia IA"
          className="rounded-lg border border-[var(--color-border-subtle)] bg-white p-3 text-xs space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {UNCERTAINTY_LABELS[result.uncertaintyLevel]}
            </span>
            {result.confidence !== null ? (
              <span className="rounded-full bg-[var(--color-surface-soft)] px-2 py-0.5 tabular-nums">
                Confianza estimada: {Math.round(result.confidence * 100)}%
              </span>
            ) : null}
          </div>

          <p className="text-[var(--color-ink-muted)]">{result.rationaleEs}</p>

          {result.contaminantWarnings.length > 0 ? (
            <ul className="list-disc pl-5 text-amber-900 space-y-1">
              {result.contaminantWarnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}

          {result.duplicateRisk !== "none" ? (
            <p className="text-amber-900">
              Aviso de posible duplicado ({result.duplicateRisk}): verificá si ya
              tenés una publicación vigente similar.
            </p>
          ) : null}

          {suggestedMaterial && !result.abstained ? (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onUserConfirmSuggestion(suggestedMaterial.code)}
                className="min-h-10 rounded-lg bg-[var(--color-compost)] px-3 py-1.5 font-semibold text-white"
              >
                Aplicar sugerencia ({suggestedMaterial.label}) manualmente
              </button>
              <span className="text-[var(--color-ink-muted)]">
                Podés ignorar esta sugerencia y mantener tu elección manual.
              </span>
            </div>
          ) : (
            <p className="font-medium text-[var(--color-ink-muted)]">
              Sin cambio automático: seleccioná y confirmá el material manualmente.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
