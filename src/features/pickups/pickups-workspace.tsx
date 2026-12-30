"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CopyIcon, MapPinIcon } from "@/components/icons";
import {
  AlertBanner,
  Badge,
  SkeletonCard,
  StatusStepper,
  type BadgeTone,
} from "@/components/ui/primitives";
import type { PickupDto, PickupRequestDto } from "@/lib/validation/pickups";
import { LoginRequired } from "@/components/login-required";
import { useApiAction } from "@/lib/client/use-api-action";
import { formatDateTimeBa } from "@/lib/format";

interface MeetingPointDto {
  pickupId: string;
  status: string;
  scheduledFrom: string;
  scheduledTo: string;
  origin: {
    address: string;
    pickupNotes: string | null;
    lat: number;
    lon: number;
  } | null;
  destinationSite: {
    siteId: string;
    address: string;
    accessInstructions: string | null;
    lat: number;
    lon: number;
  } | null;
}

const PICKUP_STATUS_LABELS: Record<string, string> = {
  scheduled: "Reservado (pendiente de asignar)",
  assigned: "Asignado a recuperador",
  collected: "Retirado (en tránsito a compostera)",
  delivered: "Entregado en compostera",
  cancelled: "Cancelado",
  exception: "Incidencia / Excepción",
};

const PICKUP_STATUS_TONE: Record<string, BadgeTone> = {
  scheduled: "info",
  assigned: "warning",
  collected: "info",
  delivered: "success",
  cancelled: "neutral",
  exception: "danger",
};

const PICKUP_STEPS = [
  { id: "scheduled", label: "Reservado" },
  { id: "assigned", label: "Asignado" },
  { id: "collected", label: "Retirado" },
  { id: "delivered", label: "Recibido" },
] as const;

function pickupStepIndex(status: string): number {
  if (status === "scheduled") return 0;
  if (status === "assigned") return 1;
  if (status === "collected") return 2;
  if (status === "delivered") return 3;
  if (status === "exception") return 2;
  return 0;
}

const METHOD_LABELS: Record<string, string> = {
  scale_measured: "Medido con balanza",
  container_volume: "Estimado por recipiente",
  estimated: "Estimado visualmente",
};

const SHORT_DATE: Intl.DateTimeFormatOptions = {
  dateStyle: "short",
  timeStyle: "short",
};

export function PickupsWorkspace() {
  const [pickups, setPickups] = useState<PickupDto[]>([]);
  const [requests, setRequests] = useState<PickupRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);
  const { busyId, run } = useApiAction({
    onStart: () => setFeedback(null),
    onError: (text) => setFeedback({ type: "error", text }),
  });

  const [meetingPoints, setMeetingPoints] = useState<
    Record<string, MeetingPointDto>
  >({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [collectOpenId, setCollectOpenId] = useState<string | null>(null);
  const [collectKg, setCollectKg] = useState("");
  const [collectMethod, setCollectMethod] = useState<
    "scale_measured" | "container_volume" | "estimated"
  >("scale_measured");

  const [exceptionOpenId, setExceptionOpenId] = useState<string | null>(null);
  const [exceptionReason, setExceptionReason] = useState("");

  const [receiveOpenId, setReceiveOpenId] = useState<string | null>(null);
  const [recReceivedKg, setRecReceivedKg] = useState("");
  const [recAcceptedKg, setRecAcceptedKg] = useState("");
  const [recRejectedKg, setRecRejectedKg] = useState("0");
  const [recReason, setRecReason] = useState("");

  const [reloadTick, setReloadTick] = useState(0);

  // Recarga en segundo plano: la lista sigue visible mientras se actualiza.
  const loadData = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchPickups() {
      try {
        const [pickRes, reqRes] = await Promise.all([
          fetch("/api/v1/pickups", { signal: controller.signal }),
          fetch("/api/v1/pickup-requests", { signal: controller.signal }),
        ]);

        if (controller.signal.aborted) return;

        if (pickRes.status === 401 || reqRes.status === 401) {
          setUnauthenticated(true);
          setPickups([]);
          setRequests([]);
          return;
        }

        if (!pickRes.ok || !reqRes.ok) throw new Error("load failed");

        setUnauthenticated(false);
        const pickJson = (await pickRes.json()) as { data?: PickupDto[] };
        const reqJson = (await reqRes.json()) as { data?: PickupRequestDto[] };

        if (controller.signal.aborted) return;
        setPickups(pickJson.data ?? []);
        setRequests(reqJson.data ?? []);
      } catch {
        if (controller.signal.aborted) return;
        setFeedback({
          type: "error",
          text: "No pudimos cargar tus retiros en este momento.",
        });
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchPickups();
    return () => controller.abort();
  }, [reloadTick]);

  const handleAcceptRequest = async (reqId: string) => {
    const ok = await run(reqId, {
      url: `/api/v1/pickup-requests/${reqId}/accept`,
      body: {},
      idempotencyPrefix: "accept-req",
      fallbackError: "No se pudo aceptar la solicitud.",
    });
    if (!ok) return;
    setFeedback({ type: "ok", text: "Reserva de cupo confirmada atómicamente." });
    loadData();
  };

  const handleFetchMeetingPoint = async (pickupId: string) => {
    const fallbackError = "No tenés acceso al punto de encuentro de este retiro.";
    const json = await run<{ data?: MeetingPointDto }>(pickupId, {
      url: `/api/v1/pickups/${pickupId}/meeting-point`,
      method: "GET",
      fallbackError,
    });
    if (!json) return;
    if (!json.data) {
      setFeedback({ type: "error", text: fallbackError });
      return;
    }
    const point = json.data;
    setMeetingPoints((prev) => ({ ...prev, [pickupId]: point }));
  };

  const handleConfirmCollect = async (pickup: PickupDto) => {
    const ok = await run(pickup.id, {
      url: `/api/v1/pickups/${pickup.id}/collect`,
      body: {
        collectedKg: Number(collectKg),
        measurementMethod: collectMethod,
      },
      idempotencyPrefix: "collect",
      fallbackError: "No se pudo confirmar el retiro.",
    });
    if (!ok) return;
    setCollectOpenId(null);
    setFeedback({ type: "ok", text: "Retiro en calle registrado correctamente." });
    loadData();
  };

  const handleCancelPickup = async (pickupId: string) => {
    const ok = await run(pickupId, {
      url: `/api/v1/pickups/${pickupId}/cancel`,
      body: {
        reason: "Cancelado desde el panel operativo antes de la recolección.",
      },
      idempotencyPrefix: "cancel-pickup",
      fallbackError: "No se pudo cancelar el retiro.",
    });
    if (!ok) return;
    setFeedback({
      type: "ok",
      text: "Retiro cancelado y cupo liberado una única vez.",
    });
    loadData();
  };

  const handleReportException = async (pickupId: string) => {
    const ok = await run(pickupId, {
      url: `/api/v1/pickups/${pickupId}/exception`,
      body: { reason: exceptionReason },
      idempotencyPrefix: "exception",
      fallbackError: "No se pudo registrar la incidencia.",
    });
    if (!ok) return;
    setExceptionOpenId(null);
    setExceptionReason("");
    setFeedback({
      type: "ok",
      text: "Excepción auditada registrada correctamente.",
    });
    loadData();
  };

  const handleConfirmReceive = async (pickupId: string) => {
    const ok = await run(pickupId, {
      url: `/api/v1/pickups/${pickupId}/receive`,
      body: {
        receivedKg: Number(recReceivedKg),
        acceptedKg: Number(recAcceptedKg),
        rejectedKg: Number(recRejectedKg),
        reason: recReason.trim() || null,
      },
      idempotencyPrefix: "receive",
      fallbackError: "No se pudo registrar la recepción.",
    });
    if (!ok) return;
    setReceiveOpenId(null);
    setRecReason("");
    setFeedback({
      type: "ok",
      text: "Recepción registrada y cupo reconciliado en compostera.",
    });
    loadData();
  };

  const handleCopyAddress = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    } catch {
      setFeedback({
        type: "error",
        text: "No se pudo copiar al portapapeles en este navegador.",
      });
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (unauthenticated) {
    return (
      <LoginRequired title="Iniciá sesión para gestionar retiros"
        linkLabel="Ingresar"
        secondary={{ href: "/mapa", label: "Explorar mapa" }}
      >
        Los vecinos, cooperativas verificadas y operadores de composteras siguen acá sus solicitudes, puntos de encuentro temporales y confirmación de retiro en calle (1–2 toques con una mano).
      </LoginRequired>
    );
  }

  const pendingRequests = requests.filter((r) => r.status === "pending");

  return (
    <div className="space-y-6">
      {feedback ? (
        <AlertBanner tone={feedback.type === "error" ? "danger" : "success"}>
          {feedback.text}
        </AlertBanner>
      ) : null}

      {pendingRequests.length > 0 ? (
        <section className="card-surface space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold">
            Solicitudes pendientes de aceptación ({pendingRequests.length})
          </h2>
          <ul className="space-y-3">
            {pendingRequests.map((req) => (
              <li
                key={req.id}
                className="space-y-2 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold">
                    {req.listingTitle ?? "Publicación orgánica"}
                  </p>
                  <Badge tone="warning" className="tabular-nums">
                    Pendiente · {req.requestedKg ?? "—"} kg
                  </Badge>
                </div>
                <p className="text-xs tabular-nums text-[var(--color-ink-muted)]">
                  Destino: {req.siteName ?? "Retiro seco"} · Vence{" "}
                  {formatDateTimeBa(req.expiresAt, SHORT_DATE)}
                </p>
                <button
                  type="button"
                  disabled={busyId === req.id}
                  onClick={() => void handleAcceptRequest(req.id)}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)] sm:w-auto disabled:opacity-50"
                >
                  {busyId === req.id
                    ? "Confirmando..."
                    : "Aceptar y reservar cupo"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card-surface space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">
            Retiros operativos ({pickups.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/impacto"
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-compost)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
            >
              Ver trazabilidad e impacto
            </Link>
            <button
              type="button"
              onClick={() => loadData()}
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-3 text-xs font-semibold hover:bg-[var(--color-surface-soft)]"
            >
              Actualizar
            </button>
          </div>
        </div>

        {pickups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--color-border-strong)] bg-[var(--color-canvas)] p-5 space-y-3 text-sm text-[var(--color-ink-muted)]">
            <p>Todavía no tenés retiros asignados ni reservas activas.</p>
            <Link
              href="/mapa"
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] bg-[var(--color-surface)] px-4 text-sm font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
            >
              Ir al mapa y listado
            </Link>
          </div>
        ) : (
          <ul className="space-y-4">
            {pickups.map((pickup) => {
              const mp = meetingPoints[pickup.id];
              const isActive = ["scheduled", "assigned", "collected"].includes(
                pickup.status
              );
              const canOrdinaryCancel = ["scheduled", "assigned"].includes(
                pickup.status
              );

              return (
                <li
                  key={pickup.id}
                  className="space-y-3.5 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--color-ink)] sm:text-base">
                      {pickup.listingTitle ?? "Retiro coordinado"}
                    </h3>
                    <Badge tone={PICKUP_STATUS_TONE[pickup.status] ?? "neutral"}>
                      {PICKUP_STATUS_LABELS[pickup.status] ?? pickup.status}
                    </Badge>
                  </div>

                  <StatusStepper
                    steps={PICKUP_STEPS}
                    currentIndex={pickupStepIndex(pickup.status)}
                    isException={pickup.status === "exception"}
                    isCancelled={pickup.status === "cancelled"}
                  />

                  <div className="grid gap-1.5 text-xs tabular-nums text-[var(--color-ink-muted)] sm:grid-cols-2">
                    <p>
                      <strong className="text-[var(--color-ink)]">Ventana:</strong>{" "}
                      {formatDateTimeBa(pickup.scheduledFrom, SHORT_DATE)} →{" "}
                      {formatDateTimeBa(pickup.scheduledTo, SHORT_DATE)}
                    </p>
                    <p>
                      <strong className="text-[var(--color-ink)]">Destino:</strong>{" "}
                      {pickup.siteName ?? "Retiro seco"} · Cupo reservado:{" "}
                      {pickup.reservedKg ?? "—"} kg
                    </p>
                    <p>
                      <strong className="text-[var(--color-ink)]">
                        Estimado publicación:
                      </strong>{" "}
                      {pickup.estimatedListingKg ?? "—"} kg
                    </p>
                    <p>
                      <strong className="text-[var(--color-ink)]">
                        Peso retirado:
                      </strong>{" "}
                      {pickup.collectedKg !== null
                        ? `${pickup.collectedKg} kg (${
                            METHOD_LABELS[pickup.measurementMethod ?? ""] ??
                            pickup.measurementMethod
                          })`
                        : "Pendiente de retiro"}
                    </p>
                  </div>

                  {mp ? (
                    <div className="space-y-2.5 rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-surface)] p-3.5 text-xs">
                      <p className="inline-flex items-center gap-1.5 font-bold text-[var(--color-compost)]">
                        <MapPinIcon className="h-4 w-4" />
                        Punto de encuentro (acceso temporal operativo)
                      </p>
                      {mp.origin ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--color-canvas)] p-2.5">
                          <p className="min-w-0 flex-1">
                            <strong>Origen:</strong> {mp.origin.address}
                            {mp.origin.pickupNotes
                              ? ` · ${mp.origin.pickupNotes}`
                              : ""}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyAddress(
                                  `${pickup.id}-origin`,
                                  mp.origin!.address
                                )
                              }
                              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2.5 text-[11px] font-semibold hover:bg-[var(--color-surface-soft)]"
                            >
                              <CopyIcon className="h-3.5 w-3.5" />
                              {copiedKey === `${pickup.id}-origin`
                                ? "Copiada"
                                : "Copiar"}
                            </button>
                            <a
                              href={`https://www.openstreetmap.org/?mlat=${mp.origin.lat}&mlon=${mp.origin.lon}#map=17/${mp.origin.lat}/${mp.origin.lon}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-9 items-center rounded-lg border border-[var(--color-compost)] px-2.5 text-[11px] font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
                            >
                              Abrir mapa
                            </a>
                          </div>
                        </div>
                      ) : null}
                      {mp.destinationSite ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--color-canvas)] p-2.5">
                          <p className="min-w-0 flex-1">
                            <strong>Compostera:</strong>{" "}
                            {mp.destinationSite.address}
                            {mp.destinationSite.accessInstructions
                              ? ` · ${mp.destinationSite.accessInstructions}`
                              : ""}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyAddress(
                                  `${pickup.id}-dest`,
                                  mp.destinationSite!.address
                                )
                              }
                              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface)] px-2.5 text-[11px] font-semibold hover:bg-[var(--color-surface-soft)]"
                            >
                              <CopyIcon className="h-3.5 w-3.5" />
                              {copiedKey === `${pickup.id}-dest`
                                ? "Copiada"
                                : "Copiar"}
                            </button>
                            <a
                              href={`https://www.openstreetmap.org/?mlat=${mp.destinationSite.lat}&mlon=${mp.destinationSite.lon}#map=17/${mp.destinationSite.lat}/${mp.destinationSite.lon}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-9 items-center rounded-lg border border-[var(--color-compost)] px-2.5 text-[11px] font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
                            >
                              Abrir mapa
                            </a>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    {isActive ? (
                      <button
                        type="button"
                        disabled={busyId === pickup.id}
                        onClick={() => void handleFetchMeetingPoint(pickup.id)}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--color-compost)] px-4 text-sm font-semibold text-[var(--color-compost)]"
                      >
                        Ver punto de encuentro
                      </button>
                    ) : null}

                    {pickup.status === "assigned" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCollectOpenId(
                            collectOpenId === pickup.id ? null : pickup.id
                          );
                          setCollectKg(
                            String(
                              pickup.reservedKg ??
                                pickup.estimatedListingKg ??
                                ""
                            )
                          );
                        }}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white"
                      >
                        Confirmar retiro en calle
                      </button>
                    ) : null}

                    {pickup.status === "collected" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReceiveOpenId(
                            receiveOpenId === pickup.id ? null : pickup.id
                          );
                          const baseKg = String(
                            pickup.collectedKg ?? pickup.reservedKg ?? ""
                          );
                          setRecReceivedKg(baseKg);
                          setRecAcceptedKg(baseKg);
                          setRecRejectedKg("0");
                          setRecReason("");
                        }}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white"
                      >
                        Registrar recepción en compostera
                      </button>
                    ) : null}

                    {canOrdinaryCancel ? (
                      <button
                        type="button"
                        disabled={busyId === pickup.id}
                        onClick={() => void handleCancelPickup(pickup.id)}
                        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-rose-300 px-4 text-sm font-semibold text-[var(--color-terracotta)]"
                      >
                        Cancelar y liberar cupo
                      </button>
                    ) : null}

                    {isActive ? (
                      <button
                        type="button"
                        onClick={() =>
                          setExceptionOpenId(
                            exceptionOpenId === pickup.id ? null : pickup.id
                          )
                        }
                        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300 px-4 text-sm font-semibold text-[var(--color-warning-ink)]"
                      >
                        Reportar excepción
                      </button>
                    ) : null}
                  </div>

                  {collectOpenId === pickup.id ? (
                    <div className="space-y-3 rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-surface)] p-4">
                      <p className="text-xs font-semibold text-[var(--color-compost)]">
                        Confirmación rápida en calle (se distingue peso medido de estimado)
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 text-xs font-medium">
                          <span>Peso retirado (kg)</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0.1"
                            value={collectKg}
                            onChange={(e) => setCollectKg(e.target.value)}
                            className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                          />
                        </label>
                        <label className="space-y-1 text-xs font-medium">
                          <span>Método de medición</span>
                          <select
                            value={collectMethod}
                            onChange={(e) =>
                              setCollectMethod(
                                e.target.value as
                                  | "scale_measured"
                                  | "container_volume"
                                  | "estimated"
                              )
                            }
                            className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                          >
                            <option value="scale_measured">
                              Medido con balanza
                            </option>
                            <option value="container_volume">
                              Por volumen de recipiente
                            </option>
                            <option value="estimated">
                              Estimado visualmente
                            </option>
                          </select>
                        </label>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === pickup.id || !collectKg}
                        onClick={() => void handleConfirmCollect(pickup)}
                        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        Guardar retiro
                      </button>
                    </div>
                  ) : null}

                  {receiveOpenId === pickup.id ? (
                    <div className="space-y-3 rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-surface)] p-4">
                      <p className="text-xs font-semibold text-[var(--color-compost)]">
                        Recepción en compostera (solo operador autorizado) · Estimado:{" "}
                        {pickup.estimatedListingKg ?? "—"} kg · Retirado:{" "}
                        {pickup.collectedKg ?? "—"} kg
                      </p>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="space-y-1 text-xs font-medium">
                          <span>Recibido total (kg)</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0.1"
                            value={recReceivedKg}
                            onChange={(e) => setRecReceivedKg(e.target.value)}
                            className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                          />
                        </label>
                        <label className="space-y-1 text-xs font-medium">
                          <span>Aceptado (kg)</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={recAcceptedKg}
                            onChange={(e) => setRecAcceptedKg(e.target.value)}
                            className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                          />
                        </label>
                        <label className="space-y-1 text-xs font-medium">
                          <span>Rechazado (kg)</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={recRejectedKg}
                            onChange={(e) => setRecRejectedKg(e.target.value)}
                            className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                          />
                        </label>
                      </div>
                      <label className="block space-y-1 text-xs font-medium">
                        <span>
                          Motivo (obligatorio si hay rechazo parcial o total; nunca se borra)
                        </span>
                        <input
                          type="text"
                          value={recReason}
                          onChange={(e) => setRecReason(e.target.value)}
                          placeholder="Ej.: restos mezclados con plásticos o exceso sobre cupo"
                          className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busyId === pickup.id || !recReceivedKg}
                        onClick={() => void handleConfirmReceive(pickup.id)}
                        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        Confirmar recepción inmutable
                      </button>
                    </div>
                  ) : null}

                  {exceptionOpenId === pickup.id ? (
                    <div className="space-y-3 rounded-xl border border-amber-300 bg-[var(--color-warning-soft)] p-4">
                      <label className="block space-y-1 text-xs font-medium text-[var(--color-warning-ink)]">
                        <span>Motivo de la excepción auditada</span>
                        <textarea
                          rows={2}
                          value={exceptionReason}
                          onChange={(e) => setExceptionReason(e.target.value)}
                          placeholder="Ej.: recipiente contaminado en destino o desperfecto de traslado"
                          className="w-full rounded-xl border border-amber-300 bg-white p-2.5 text-sm text-[var(--color-ink)]"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={
                          busyId === pickup.id ||
                          exceptionReason.trim().length < 5
                        }
                        onClick={() => void handleReportException(pickup.id)}
                        className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-terracotta)] px-4 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        Registrar excepción
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
