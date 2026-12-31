"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRightIcon,
  ListIcon,
  MapPinIcon,
  NavIcon,
  ShieldIcon,
  StreamIcon,
} from "@/components/icons";
import { AlertBanner, SkeletonCard } from "@/components/ui/primitives";
import { STREAM_VISUALS } from "@/components/ui/stream-styles";
import type { MatchingResultDto } from "@/features/matching/engine";
import {
  CABA_NEIGHBORHOOD_PRESETS,
  DEFAULT_CABA_CENTER,
} from "@/lib/geo/geocoder";
import type { LatLon } from "@/lib/geo/public-grid";
import type { ListingPublicDto } from "@/lib/validation/listings";
import type { MaterialStream } from "@/types";
import { MapLibreCanvas } from "./maplibre-canvas";
import { formatApproxDistance, formatPickupWindow } from "@/lib/format";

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
  all: "Todas",
  organic: "Orgánicos",
  dry: "Secos",
  reuse: "Reutilizables",
};

export function MapDirectoryShell({ mapStyleUrl }: MapDirectoryShellProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [filtersOpen, setFiltersOpen] = useState(false);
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

  const selectedItem = items.find((i) => i.id === selectedId) ?? null;
  const currentPresetLabel =
    presetId === "custom"
      ? "GPS aproximado"
      : (CABA_NEIGHBORHOOD_PRESETS.find((p) => p.id === presetId)?.label ??
        "CABA");
  const currentRadiusLabel =
    RADIUS_OPTIONS.find((r) => r.value === radiusM)?.label ?? `${radiusM} m`;

  // Descartan respuestas que llegan después de cambiar filtros o de tarjeta.
  const searchVersion = useRef(0);
  const matchVersion = useRef(0);

  const handleCheckMatches = async (listingId: string) => {
    if (matchOpenId === listingId && !matchLoadingId) {
      matchVersion.current += 1;
      setMatchOpenId(null);
      return;
    }
    const version = ++matchVersion.current;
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
      if (version !== matchVersion.current) return;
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
      if (version !== matchVersion.current) return;
      setMatchError("Sin conexión con el servidor al consultar sitios compatibles.");
    } finally {
      if (version === matchVersion.current) setMatchLoadingId(null);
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

    searchVersion.current += 1;

    async function loadInitial() {
      setLoading(true);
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
    const version = searchVersion.current;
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
      if (version !== searchVersion.current) return;
      if (!response.ok || !json.data) {
        setErrorMessage(
          json.error?.message ?? "No pudimos cargar más resultados."
        );
        return;
      }
      setItems((prev) => [...prev, ...json.data!]);
      setNextCursor(json.nextCursor ?? null);
    } catch {
      if (version !== searchVersion.current) return;
      setErrorMessage(
        "Sin conexión con el servidor. Verificá tu red e intentá nuevamente."
      );
    } finally {
      // Si cambió la búsqueda, la carga inicial nueva controla `loading`.
      if (version === searchVersion.current) setLoading(false);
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
      <div className="card-surface space-y-4 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="hidden text-sm font-semibold text-[var(--color-ink)] sm:block">
            Buscá por barrio, sin necesidad de GPS
          </p>

          <div
            role="group"
            aria-label="Cambiar entre vista de lista y mapa"
            className="inline-grid grid-cols-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-1"
          >
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-pressed={viewMode === "list"}
              className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${
                viewMode === "list"
                  ? "bg-[var(--color-compost)] text-white shadow-2xs"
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
              className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${
                viewMode === "map"
                  ? "bg-[var(--color-compost)] text-white shadow-2xs"
                  : "text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
              }`}
            >
              <NavIcon name="map" className="h-4 w-4" />
              Mapa
            </button>
          </div>
        </div>

        {/* Chips táctiles de corriente con correspondencia visual del mapa */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--color-ink-muted)]">
            Filtrar por corriente de material
          </p>
          <div
            role="group"
            aria-label="Filtrar por corriente de material"
            className="flex flex-wrap gap-2"
          >
            {(["organic", "dry", "reuse", "all"] as const).map((key) => {
              const active = stream === key;
              const activeClass =
                key === "all"
                  ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-white shadow-xs"
                  : STREAM_VISUALS[key].activeChipClass;

              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStream(key)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? activeClass
                      : "border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-canvas)]"
                  }`}
                >
                  {key !== "all" ? (
                    <StreamIcon stream={key} className="h-3.5 w-3.5 shrink-0" />
                  ) : null}
                  <span>{STREAM_LABELS[key]}</span>
                  {key === "organic" ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-[var(--color-sage-soft)] text-[var(--color-compost)]"
                      }`}
                    >
                      Prioritario
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="map-filters"
          onClick={() => setFiltersOpen((open) => !open)}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-left text-xs font-semibold sm:hidden"
        >
          <span>
            {currentPresetLabel} · {currentRadiusLabel}
          </span>
          <span className="text-[var(--color-compost)]">
            {filtersOpen ? "Ocultar filtros" : "Cambiar zona"}
          </span>
        </button>

        <div
          id="map-filters"
          className={`gap-3 border-t border-[var(--color-border-subtle)] pt-3.5 sm:grid sm:grid-cols-3 ${
            filtersOpen ? "grid" : "hidden"
          }`}
        >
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

          <div className="flex items-end">
            <button
              type="button"
              onClick={handleUseGps}
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--color-compost)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-compost)] transition-colors hover:bg-[var(--color-sage-soft)]"
            >
              <MapPinIcon className="h-4 w-4 shrink-0" />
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
        <AlertBanner
          tone="danger"
          action={
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex min-h-10 items-center rounded-xl bg-[var(--color-terracotta)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--color-terracotta-hover)]"
            >
              Reintentar
            </button>
          }
        >
          {errorMessage}
        </AlertBanner>
      ) : null}

      <section
        aria-live="polite"
        className="card-surface space-y-5 rounded-2xl p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-3">
          <h2 className="text-base font-bold text-[var(--color-ink)] sm:text-lg">
            {loading && items.length === 0
              ? "Buscando publicaciones vigentes..."
              : `Oportunidades vigentes (${items.length})`}
          </h2>
          <p className="text-xs font-medium text-[var(--color-ink-muted)]">
            {currentPresetLabel} · Radio {currentRadiusLabel} · {STREAM_LABELS[stream]}
          </p>
        </div>

        <div
          className={
            viewMode === "map"
              ? "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_390px]"
              : "space-y-4"
          }
        >
          {viewMode === "map" ? (
            <div className="space-y-3 lg:sticky lg:top-20">
              <MapLibreCanvas
                center={center}
                radiusM={radiusM}
                items={items}
                selectedId={selectedId}
                onSelect={setSelectedId}
                styleUrl={mapStyleUrl}
                overlay={selectedItem ? (
                <div
                  className={`rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-surface)] p-3 text-xs shadow-[var(--shadow-elevated)] ${STREAM_VISUALS[selectedItem.stream].accentBorderClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-[var(--color-ink)]">
                      {selectedItem.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      className="min-h-8 px-1 text-[11px] font-semibold text-[var(--color-ink-muted)] underline"
                    >
                      Cerrar
                    </button>
                  </div>
                  <p className="mt-1 tabular-nums text-[var(--color-ink-muted)]">
                    {selectedItem.materialLabel} ·{" "}
                    {selectedItem.estimatedKg !== null
                      ? `${selectedItem.estimatedKg} kg est.`
                      : "Sin peso est."}{" "}
                    · {formatApproxDistance(selectedItem.approxDistanceM)}
                  </p>
                  <p className="tabular-nums text-[var(--color-ink-muted)]">
                    {formatPickupWindow(
                      selectedItem.availableFrom,
                      selectedItem.availableTo
                    )}
                  </p>
                </div>
                ) : null}
              />
            </div>
          ) : null}

          <div className="space-y-4">
            {loading && items.length === 0 ? (
              <div
                className={
                  viewMode === "map"
                    ? "grid gap-3"
                    : "grid gap-3 md:grid-cols-2"
                }
              >
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </div>
            ) : !loading && items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--color-border-strong)] bg-[var(--color-canvas)] p-6 text-center">
                <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--color-sage-soft)] text-[var(--color-compost)]">
                  <MapPinIcon className="h-5 w-5" />
                </div>
                <p className="mt-3 text-sm font-bold text-[var(--color-ink)]">
                  Sin publicaciones vigentes en este filtro
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[var(--color-ink-muted)]">
                  No hay oportunidades activas en {currentPresetLabel} dentro de{" "}
                  {currentRadiusLabel}. No mostramos puntos ficticios como reales.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {radiusM < 10000 ? (
                    <button
                      type="button"
                      onClick={() => setRadiusM(10000)}
                      className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-compost)] bg-[var(--color-surface)] px-3.5 text-xs font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
                    >
                      Ampliar radio a 10 km
                    </button>
                  ) : null}
                  {stream !== "all" ? (
                    <button
                      type="button"
                      onClick={() => setStream("all")}
                      className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
                    >
                      Ver todas las corrientes
                    </button>
                  ) : null}
                  <Link
                    href="/publicar"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--color-compost)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--color-compost-hover)]"
                  >
                    <span>Publicar en esta zona</span>
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ) : (
              <ul
                className={
                  viewMode === "map"
                    ? "grid gap-3"
                    : "grid gap-3 md:grid-cols-2"
                }
              >
                {items.map((item) => {
                  const isSelected = selectedId === item.id;
                  const visual = STREAM_VISUALS[item.stream];
                  return (
                    <li
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={`rounded-2xl border p-4 transition-all ${visual.accentBorderClass} ${
                        isSelected
                          ? "border-[var(--color-compost)] bg-[var(--color-sage-soft)]/55 shadow-xs"
                          : "border-[var(--color-border-subtle)] bg-[var(--color-canvas)] hover:border-[var(--color-border-strong)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${visual.badgeClass}`}
                        >
                          <StreamIcon
                            stream={item.stream}
                            className="h-3.5 w-3.5 shrink-0"
                          />
                          <span className="sr-only">
                            {visual.label}:{" "}
                          </span>
                          {item.materialLabel}
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-[var(--color-ink-muted)]">
                          {formatApproxDistance(item.approxDistanceM)}
                        </span>
                      </div>

                      <h3 className="mt-2.5 text-sm font-bold text-[var(--color-ink)]">
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          className="text-left"
                        >
                          {item.title}
                        </button>
                      </h3>
                      {item.description ? (
                        <p className="mt-1 text-xs leading-relaxed text-[var(--color-ink-muted)]">
                          {item.description}
                        </p>
                      ) : null}

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-[var(--color-ink-muted)]">
                        <span>
                          {item.estimatedKg !== null
                            ? `Peso est.: ${item.estimatedKg} kg`
                            : "Sin peso estimado"}
                        </span>
                        <span>·</span>
                        <span>
                          {formatPickupWindow(item.availableFrom, item.availableTo)}
                        </span>
                      </div>

                      {item.stream === "organic" ? (
                        <div className="mt-3 space-y-2 border-t border-[var(--color-border-subtle)] pt-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCheckMatches(item.id);
                            }}
                            aria-expanded={matchOpenId === item.id}
                            className="inline-flex min-h-10 items-center text-xs font-semibold text-[var(--color-compost)] underline underline-offset-4 hover:text-[var(--color-compost-hover)]"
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
                              className="rounded-xl border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] p-2.5 text-xs text-[var(--color-warning-ink)]"
                            >
                              {matchError}
                            </p>
                          ) : null}

                          {matchOpenId === item.id &&
                          matchResult &&
                          matchResult.listingId === item.id ? (
                            <div className="space-y-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-3 text-xs">
                              {matchResult.matches.length === 0 ? (
                                <p className="text-[var(--color-ink-muted)]">
                                  {matchResult.noMatch?.message ??
                                    "Sin sitios receptores compatibles por el momento."}
                                </p>
                              ) : (
                                <>
                                  <p className="font-semibold text-[var(--color-compost)]">
                                    Sitios compatibles sugeridos (
                                    {matchResult.matches.length}) · Sin reserva
                                    automática
                                  </p>
                                  <ul className="space-y-2">
                                    {matchResult.matches.map((m) => (
                                      <li
                                        key={`${m.siteId}-${m.slot.id}`}
                                        className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-2.5"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-1">
                                          <span className="font-semibold text-[var(--color-ink)]">
                                            {m.siteName}
                                          </span>
                                          <span className="tabular-nums text-[var(--color-ink-muted)]">
                                            {formatApproxDistance(
                                              m.approxDistanceM
                                            )}{" "}
                                            · Cupo {m.slot.availableKg} kg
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
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3.5 text-xs text-[var(--color-ink-muted)]">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-compost)]" />
          <p>
            Tu privacidad: la búsqueda usa solo ubicaciones aproximadas (500 m)
            y distancias redondeadas. Nunca se muestran domicilios particulares
            ni notas de retiro.
          </p>
        </div>
      </section>
    </div>
  );
}
