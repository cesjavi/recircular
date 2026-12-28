"use client";

import { useState } from "react";
import { ListIcon, NavIcon, ShieldIcon } from "@/components/icons";

type ViewMode = "list" | "map";

export function MapDirectoryShell() {
  const [viewMode, setViewMode] = useState<ViewMode>("list");

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[var(--color-ink)]">
            Modo de visualización accesible
          </p>
          <p className="text-xs text-[var(--color-ink-muted)]">
            Siempre podés alternar entre lista y mapa sin depender de GPS.
          </p>
        </div>

        <div
          role="group"
          aria-label="Cambiar entre vista de lista y mapa"
          className="inline-grid grid-cols-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-1"
        >
          <button
            type="button"
            onClick={() => setViewMode("list")}
            aria-pressed={viewMode === "list"}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              viewMode === "list"
                ? "bg-[var(--color-compost)] text-white"
                : "text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
            }`}
          >
            <ListIcon className="h-4 w-4" />
            Lista
          </button>
          <button
            type="button"
            onClick={() => setViewMode("map")}
            aria-pressed={viewMode === "map"}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
              viewMode === "map"
                ? "bg-[var(--color-compost)] text-white"
                : "text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
            }`}
          >
            <NavIcon name="map" className="h-4 w-4" />
            Mapa
          </button>
        </div>
      </div>

      <section
        aria-live="polite"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6"
      >
        {viewMode === "list" ? (
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--color-ink)]">
              Listado accesible de oportunidades (0 activas)
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
              Todavía no hay publicaciones ni composteras conectadas. A partir de P04–P05 este
              listado mostrará publicaciones vigentes en CABA ordenadas por distancia aproximada,
              con filtros por corriente, material y ventana de retiro.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--color-sage-border)] bg-[var(--color-sage-soft)]/60 p-6 text-center">
              <NavIcon name="map" className="h-8 w-8 text-[var(--color-compost)]" />
              <h2 className="mt-3 text-base font-bold text-[var(--color-ink)]">
                Lienzo MapLibre preparado para Fase 2A (P05)
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-[var(--color-ink-muted)]">
                El mapa interactivo con proveedor de tiles configurable, atribución visible y
                búsqueda espacial PostGIS se habilitará en P05. No se cargan ubicaciones falsas.
              </p>
            </div>
          </div>
        )}

        <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-[var(--color-canvas)] p-3.5 text-xs text-[var(--color-ink-muted)]">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-compost)]" />
          <p>
            Privacidad espacial: las búsquedas públicas se ejecutan únicamente sobre ubicaciones
            derivadas de una grilla de 500 m. Nunca se exponen domicilios particulares ni notas de
            retiro.
          </p>
        </div>
      </section>
    </div>
  );
}
