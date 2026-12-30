"use client";

import { useCallback, useEffect, useState } from "react";
import { ListIcon, NavIcon, ShieldIcon, StreamIcon } from "@/components/icons";
import type { MatchingResultDto } from "@/features/matching/engine";
import {
  CABA_NEIGHBORHOOD_PRESETS,
  DEFAULT_CABA_CENTER,
} from "@/lib/geo/geocoder";
import type { LatLon } from "@/lib/geo/public-grid";
import type { ListingPublicDto } from "@/lib/validation/listings";
import type { MaterialStream } from "@/types";
import { MapLibreCanvas } from "./maplibre-canvas";

type ViewMode = "list" | "map";

interface MapDirectoryShellProps {
  mapStyleUrl?: string;
}

const RADIUS_OPTIONS = [
  { value: 500, label: "500 m" },
  { value: 1000, label: "1 km" },
  { value: 3000, label: "3 km" },
  { value: 5000, label: "5 km" },
  { value: 10000, label: "10 km" },
] as const;

const STREAM_LABELS: Record<MaterialStream | "all", string> = {
  all: "Todas las corrientes",
  organic: "Orgánicos (prioritario)",
  dry: "Reciclables secos",
  reuse: "Objetos reutilizables",
};

function formatApproxDistance(meters?: number | null): string {
  if (!meters) return "Distancia aproximada";
  if (meters >= 1000) {
    return `~${(meters / 1000).toFixed(1)} km aprox.`;
  }
  return `~${meters} m aprox.`;
}

export function MapDirectoryShell({ mapStyleUrl }: MapDirectoryShellProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [presetId, setPresetId] = useState<string>("caballito");
  const [center, setCenter] = useState<LatLon>(DEFAULT_CABA_CENTER);
  const [radiusM, setRadiusM] = useState<number>(3000);
  const [stream, setStream] = useState<MaterialStream | "all">("organic");
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  const [items, setItems] = useState<ListingPublicDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [matchOpenId, setMatchOpenId] = useState<string | null>(null);
  const [matchLoadingId, setMatchLoadingId] = useState<string | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<MatchingResultDto | null>(null);

  const handleCheckMatches = async (listingId: string) => {
    if (matchOpenId === listingId && !matchLoadingId) {
      setMatchOpenId(null);
      return;
    }
    setSelectedId(listingId);
    setMatchOpenId(listingId);
    setMatchLoadingId(listingId);
    setMatchError(null);
    setMatchResult(null);

    try {
      const response = await fetch(
        `/api/v1/listings/${listingId}/matches?maxDistanceM=10000&limit=5`
      );
      const json = (await response.json()) as {
        data?: MatchingResultDto;
        error?: { code?: string; message?: string };
      };
      if (!response.ok || !json.data) {
        if (response.status === 401) {
          setMatchError(
            "Iniciá sesión como autor o miembro de una organización verificada para consultar sitios compatibles."
          );
        } else {
          setMatchError(
            json.error?.message ??
              "No pudimos evaluar sitios compatibles en este momento."
          );
        }
        return;
      }
      setMatchResult(json.data);
    } catch {
      setMatchError("Sin conexión con el servidor al consultar sitios compatibles.");
    } finally {
      setMatchLoadingId(null);
    }
  };

  const buildSearchParams = useCallback(
    (cursor?: string | null) => {
      const search = new URLSearchParams({
        lat: String(center.lat),
        lon: String(center.lon),
        radiusM: String(radiusM),
        limit: "20",
      });
      if (stream !== "all") {
        search.set("stream", stream);
      }
      if (cursor) {
        search.set("cursor", cursor);
      }
      return search;
    },
    [center.lat, center.lon, radiusM, stream]
  );

  useEffect(() => {
    const controller = new AbortController();

    async function loadInitial() {
      try {
        const response = await fetch(
          `/api/v1/listings?${buildSearchParams(null).toString()}`,
          { signal: controller.signal }
        );
        const json = (await response.json()) as {
          data?: ListingPublicDto[];
          nextCursor?: string | null;
          error?: { message: string };
        };

        if (controller.signal.aborted) return;

        if (!response.ok || !json.data) {
          setErrorMessage(
            json.error?.message ??
              "No pudimos consultar publicaciones en este momento."
          );
          setItems([]);
          setNextCursor(null);
          return;
        }

        setErrorMessage(null);
        setItems(json.data);
        setNextCursor(json.nextCursor ?? null);
      } catch {
        if (controller.signal.aborted) return;
        setErrorMessage(
          "Sin conexión con el servidor. Verificá tu red e intentá nuevamente."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadInitial();
    return () => controller.abort();
  }, [buildSearchParams, reloadTick]);

  const handleLoadMore = async () => {
    if (!nextCursor) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch(
        `/api/v1/listings?${buildSearchParams(nextCursor).toString()}`
      );
      const json = (await response.json()) as {
        data?: ListingPublicDto[];
        nextCursor?: string | null;
        error?: { message: string };
      };
      if (!response.ok || !json.data) {
        setErrorMessage(
          json.error?.message ?? "No pudimos cargar más resultados."
        );
        return;
      }
      setItems((prev) => [...prev, ...json.data!]);
      setNextCursor(json.nextCursor ?? null);
    } catch {
      setErrorMessage(
        "Sin conexión con el servidor. Verificá tu red e intentá nuevamente."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    setLoading(true);
    setErrorMessage(null);
    setReloadTick((n) => n + 1);
  };

  const handlePresetChange = (nextPresetId: string) => {
    setPresetId(nextPresetId);
    setGpsStatus(null);
    const found = CABA_NEIGHBORHOOD_PRESETS.find((p) => p.id === nextPresetId);
    if (found) {
      setCenter(found.location);
    }
  };

  const handleUseGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus(
        "Este dispositivo no ofrece geolocalización. Seleccioná un barrio de CABA."
      );
      return;
    }

    setGpsStatus("Consultando ubicación opcional...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPresetId("custom");
        setCenter({
          lat: Number(position.coords.latitude.toFixed(4)),
          lon: Number(position.coords.longitude.toFixed(4)),
        });
        setGpsStatus("Ubicación aplicada (solo para búsqueda aproximada).");
      },
      () => {
        setGpsStatus(
          "No se otorgó permiso de GPS. Podés seguir usando la selección manual de barrio sin restricciones."
        );
      },
      { timeout: 6000, maximumAge: 60_000 }
    );
  };

  return (
    <div className="space-y-5">
      <div className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[var(--color-ink)]">
              Exploración accesible y sin dependencia de GPS
            </p>
            <p className="text-xs text-[var(--color-ink-muted)]">
              Alterná entre lista navegable por teclado y mapa agrupado con ubicación aproximada.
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

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="space-y-1">
            <label htmlFor="map-barrio" className="block text-xs font-medium">
              Barrio de referencia (CABA)
            </label>
            <select
              id="map-barrio"
              value={presetId}
              onChange={(e) => handlePresetChange(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            >
              {presetId === "custom" ? (
                <option value="custom">Ubicación actual (GPS)</option>
              ) : null}
              {CABA_NEIGHBORHOOD_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} ({preset.commune})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="map-radius" className="block text-xs font-medium">
              Radio máximo
            </label>
            <select
              id="map-radius"
              value={radiusM}
              onChange={(e) => setRadiusM(Number(e.target.value))}
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            >
              {RADIUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="map-stream" className="block text-xs font-medium">
              Corriente
            </label>
            <select
              id="map-stream"
              value={stream}
              onChange={(e) =>
                setStream(e.target.value as MaterialStream | "all")
              }
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            >
              {(["organic", "all", "dry", "reuse"] as const).map((key) => (
                <option key={key} value={key}>
                  {STREAM_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={handleUseGps}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[var(--color-compost)] px-3 text-xs font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
            >
              Usar GPS (opcional)
            </button>
          </div>
        </div>

        {gpsStatus ? (
          <p role="status" className="text-xs text-[var(--color-ink-muted)]">
            {gpsStatus}
          </p>
        ) : null}
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-[var(--color-terracotta-soft)] p-4 text-sm text-[var(--color-terracotta)]"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-terracotta)] px-3.5 text-xs font-semibold text-white"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      <section
        aria-live="polite"
        className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5"
      >
        {viewMode === "map" ? (
          <MapLibreCanvas
            center={center}
            radiusM={radiusM}
            items={items}
            selectedId={selectedId}
            onSelect={setSelectedId}
            styleUrl={mapStyleUrl}
          />
        ) : null}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              {loading && items.length === 0
                ? "Buscando publicaciones vigentes..."
                : `Oportunidades vigentes en la zona (${items.length})`}
            </h2>
          </div>

          {!loading && items.length === 0 ? (
            <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
              No hay publicaciones vigentes en este radio y filtro. Probá ampliar el radio o cambiar
              de barrio en CABA; no mostramos puntos ficticios como reales.
            </p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {items.map((item) => {
                const isSelected = selectedId === item.id;
                return (
                  <li
                    key={item.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isSelected
                        ? "border-[var(--color-compost)] bg-[var(--color-sage-soft)]/60"
                        : "border-[var(--color-border-subtle)] bg-[var(--color-canvas)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-sage-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-compost)]">
                        <StreamIcon stream={item.stream} className="h-4 w-4 shrink-0" />
                        <span className="sr-only">{STREAM_LABELS[item.stream]}: </span>
                        {item.materialLabel}
                      </span>
                      <span className="text-xs font-medium text-[var(--color-ink-muted)]">
                        {formatApproxDistance(item.approxDistanceM)}
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-bold text-[var(--color-ink)]">
                      {item.title}
                    </h3>
                    {item.description ? (
                      <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                        {item.description}
                      </p>
                    ) : null}
                    <p className="mt-2 text-xs text-[var(--color-ink-muted)]">
                      {item.estimatedKg !== null
                        ? `Peso estimado: ${item.estimatedKg} kg`
                        : "Sin peso estimado"}{" "}
                      · Ubicación aproximada (grilla 500 m)
                    </p>

                    {item.stream === "organic" ? (
                      <div className="mt-3 space-y-2 border-t border-[var(--color-border-subtle)] pt-3">
                        <button
                          type="button"
                          onClick={() => void handleCheckMatches(item.id)}
                          aria-expanded={matchOpenId === item.id}
                          className="inline-flex min-h-10 items-center rounded-lg border border-[var(--color-compost)] px-3 text-xs font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
                        >
                          {matchLoadingId === item.id
                            ? "Evaluando compatibilidad..."
                            : matchOpenId === item.id
                              ? "Ocultar sitios compatibles"
                              : "Ver sitios compatibles"}
                        </button>

                        {matchOpenId === item.id && matchError ? (
                          <p
                            role="status"
                            className="rounded-lg bg-[var(--color-warning-soft)] p-2.5 text-xs text-[var(--color-warning-ink)]"
                          >
                            {matchError}
                          </p>
                        ) : null}

                        {matchOpenId === item.id &&
                        matchResult &&
                        matchResult.listingId === item.id ? (
                          <div className="space-y-2 rounded-lg bg-[var(--color-surface)] p-3 text-xs">
                            {matchResult.matches.length === 0 ? (
                              <p className="text-[var(--color-ink-muted)]">
                                {matchResult.noMatch?.message ??
                                  "Sin sitios receptores compatibles por el momento."}
                              </p>
                            ) : (
                              <>
                                <p className="font-semibold text-[var(--color-compost)]">
                                  Sitios compatibles sugeridos ({matchResult.matches.length}) · Sin reserva automática
                                </p>
                                <ul className="space-y-2">
                                  {matchResult.matches.map((m) => (
                                    <li
                                      key={`${m.siteId}-${m.slot.id}`}
                                      className="rounded-lg border border-[var(--color-border-subtle)] p-2.5"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1">
                                        <span className="font-semibold text-[var(--color-ink)]">
                                          {m.siteName}
                                        </span>
                                        <span className="text-[var(--color-ink-muted)]">
                                          {formatApproxDistance(m.approxDistanceM)} · Cupo {m.slot.availableKg} kg
                                        </span>
                                      </div>
                                      <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-[var(--color-ink-muted)]">
                                        {m.reasons.slice(0, 3).map((r) => (
                                          <li key={r.code}>{r.label}</li>
                                        ))}
                                      </ul>
                                    </li>
                                  ))}
                                </ul>
                              </>
                            )}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {nextCursor ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleLoadMore()}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] px-4 text-sm font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)] disabled:opacity-50"
            >
              {loading ? "Cargando..." : "Cargar más resultados"}
            </button>
          ) : null}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--color-canvas)] p-3.5 text-xs text-[var(--color-ink-muted)]">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-compost)]" />
          <p>
            Privacidad espacial: el filtrado (<code>ST_DWithin</code>) y el ordenamiento públicos
            operan exclusivamente sobre la grilla determinista de 500 m, con distancias redondeadas
            cada 100 m. Nunca se exponen domicilios particulares ni notas de retiro.
          </p>
        </div>
      </section>
    </div>
  );
}
