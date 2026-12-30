"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertBanner, Badge } from "@/components/ui/primitives";
import {
  suggestRouteStopOrder,
  type HeuristicOrderResult,
} from "@/features/routes/heuristic";
import type {
  CooperativeRouteDto,
  RecurringPickupDto,
} from "@/lib/validation/routes";
import type { PickupDto } from "@/lib/validation/pickups";

const DAY_LABELS: Record<number, string> = {
  0: "Dom",
  1: "Lun",
  2: "Mar",
  3: "Mié",
  4: "Jue",
  5: "Vie",
  6: "Sáb",
};

const ROUTE_STATUS_LABELS: Record<CooperativeRouteDto["status"], string> = {
  draft: "Borrador",
  confirmed: "Confirmado",
  in_progress: "En curso",
  completed: "Completado",
  cancelled: "Cancelado",
};

const RECURRING_STATUS_LABELS: Record<RecurringPickupDto["status"], string> = {
  active: "Activa",
  paused: "Pausada",
  cancelled: "Cancelada",
};

function formatDateTimeBa(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function todayIsoBa(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

interface OrgOption {
  id: string;
  name: string;
  role: string;
  verificationStatus: string;
}

export function RoutesWorkspace() {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [verifiedOrgs, setVerifiedOrgs] = useState<OrgOption[]>([]);
  const [recurrings, setRecurrings] = useState<RecurringPickupDto[]>([]);
  const [routes, setRoutes] = useState<CooperativeRouteDto[]>([]);
  const [eligiblePickups, setEligiblePickups] = useState<PickupDto[]>([]);
  const [reloadTick, setReloadTick] = useState(0);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Formulario nuevo recorrido cooperativo
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [serviceDate, setServiceDate] = useState(todayIsoBa);
  const [maxLoadKg, setMaxLoadKg] = useState("150");
  const [routeNotes, setRouteNotes] = useState("");

  // Estado para agregar parada y previsualizar heurística opcional por recorrido
  const [stopPickupChoice, setStopPickupChoice] = useState<Record<string, string>>(
    {}
  );
  const [heuristicPreview, setHeuristicPreview] = useState<
    Record<string, HeuristicOrderResult>
  >({});

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const meRes = await fetch("/api/v1/me", { signal: controller.signal });
        if (meRes.status === 401) {
          if (active) {
            setUnauthenticated(true);
            setLoading(false);
          }
          return;
        }
        if (!meRes.ok) {
          throw new Error("No se pudo cargar tu sesión.");
        }
        const meBody = (await meRes.json()) as {
          data: {
            id: string;
            memberships: Array<{
              organizationId: string;
              organizationName: string;
              role: string;
              verificationStatus: string;
            }>;
          };
        };

        const [recRes, routesRes, pickupsRes] = await Promise.all([
          fetch("/api/v1/recurring-pickups", { signal: controller.signal }),
          fetch("/api/v1/routes", { signal: controller.signal }),
          fetch("/api/v1/pickups", { signal: controller.signal }),
        ]);

        if (!active) return;

        setUnauthenticated(false);
        setCurrentUserId(meBody.data.id);

        const verified = meBody.data.memberships
          .filter(
            (m) =>
              m.verificationStatus === "verified" &&
              (m.role === "owner" || m.role === "dispatcher")
          )
          .map((m) => ({
            id: m.organizationId,
            name: m.organizationName,
            role: m.role,
            verificationStatus: m.verificationStatus,
          }));
        setVerifiedOrgs(verified);
        if (verified.length > 0 && !selectedOrgId) {
          setSelectedOrgId(verified[0]!.id);
        }

        if (recRes.ok) {
          const recBody = (await recRes.json()) as {
            data: RecurringPickupDto[];
          };
          setRecurrings(recBody.data ?? []);
        }
        if (routesRes.ok) {
          const routesBody = (await routesRes.json()) as {
            data: CooperativeRouteDto[];
          };
          setRoutes(routesBody.data ?? []);
        }
        if (pickupsRes.ok) {
          const pickupsBody = (await pickupsRes.json()) as { data: PickupDto[] };
          setEligiblePickups(
            (pickupsBody.data ?? []).filter(
              (p) => p.status === "scheduled" || p.status === "assigned"
            )
          );
        }
      } catch (err) {
        if (active && !(err instanceof DOMException && err.name === "AbortError")) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "No se pudieron cargar los datos de logística."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadTick, selectedOrgId]);

  async function handleToggleRecurringStatus(
    item: RecurringPickupDto,
    nextStatus: "active" | "paused" | "cancelled"
  ) {
    setBusyId(item.id);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/recurring-pickups/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(
          body.error?.message ?? "No se pudo actualizar la recurrencia."
        );
        return;
      }
      setFeedback(
        `Recurrencia "${item.title}" actualizada a ${RECURRING_STATUS_LABELS[nextStatus]}.`
      );
      setReloadTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateRoute(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId) {
      setErrorMsg(
        "Necesitás rol de coordinador o propietario en una cooperativa verificada."
      );
      return;
    }
    const maxKg = Number(maxLoadKg);
    if (!Number.isFinite(maxKg) || maxKg <= 0) {
      setErrorMsg("Ingresá una capacidad máxima válida en kg.");
      return;
    }

    setBusyId("create-route");
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/v1/routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cooperativeOrgId: selectedOrgId,
          serviceDate,
          maxLoadKg: maxKg,
          orderingMode: "manual",
          notes: routeNotes.trim() || null,
          timezone: "America/Argentina/Buenos_Aires",
        }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(body.error?.message ?? "No se pudo crear el recorrido.");
        return;
      }
      setRouteNotes("");
      setFeedback(
        `Recorrido cooperativo creado para el ${serviceDate} (orden manual por defecto).`
      );
      setReloadTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddStop(routeId: string) {
    const pickupId = stopPickupChoice[routeId];
    if (!pickupId) {
      setErrorMsg("Seleccioná un retiro programado para sumar al recorrido.");
      return;
    }
    setBusyId(`add-stop-${routeId}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/routes/${routeId}/stops`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pickupId }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(body.error?.message ?? "No se pudo agregar la parada.");
        return;
      }
      setFeedback("Parada agregada al recorrido respetando capacidad máxima.");
      setReloadTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function handleReorderStops(
    routeId: string,
    stopIds: string[],
    orderingMode: "manual" | "heuristic_optional"
  ) {
    setBusyId(`reorder-${routeId}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/routes/${routeId}/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stopIds, orderingMode }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(body.error?.message ?? "No se pudo reordenar el recorrido.");
        return;
      }
      setHeuristicPreview((prev) => {
        const next = { ...prev };
        delete next[routeId];
        return next;
      });
      setFeedback(
        orderingMode === "heuristic_optional"
          ? "Orden sugerido aplicado tras confirmación del coordinador."
          : "Orden manual actualizado."
      );
      setReloadTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  function handleMoveStop(
    route: CooperativeRouteDto,
    index: number,
    direction: -1 | 1
  ) {
    const target = index + direction;
    if (target < 0 || target >= route.stops.length) return;
    const ids = route.stops.map((s) => s.id);
    const current = ids[index]!;
    ids[index] = ids[target]!;
    ids[target] = current;
    void handleReorderStops(route.id, ids, "manual");
  }

  function handlePreviewHeuristic(route: CooperativeRouteDto) {
    const suggestion = suggestRouteStopOrder(
      route.stops.map((s) => ({
        id: s.id,
        windowFrom: s.windowFrom,
        windowTo: s.windowTo,
        plannedKg: s.plannedKg,
      }))
    );
    setHeuristicPreview((prev) => ({ ...prev, [route.id]: suggestion }));
  }

  async function handleConfirmAvailability(
    route: CooperativeRouteDto,
    confirmed: boolean
  ) {
    setBusyId(`confirm-${route.id}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/routes/${route.id}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(
          body.error?.message ?? "No se pudo registrar tu confirmación."
        );
        return;
      }
      setFeedback(
        confirmed
          ? "Disponibilidad confirmada en el recorrido."
          : "Disponibilidad marcada como pendiente."
      );
      setReloadTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6 text-sm text-[var(--color-ink-muted)]"
      >
        Cargando recurrencias y recorridos cooperativos…
      </div>
    );
  }

  if (unauthenticated) {
    return (
      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6">
        <h2 className="text-lg font-bold">Iniciá sesión para gestionar rutas</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          La coordinación de retiros recurrentes y recorridos cooperativos
          requiere una cuenta autenticada y permisos verificados por RLS.
        </p>
        <div className="mt-4">
          <Link
            href="/ingresar"
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
          >
            Ingresar a ReCircular
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      {feedback ? <AlertBanner tone="success">{feedback}</AlertBanner> : null}

      {errorMsg ? <AlertBanner tone="danger">{errorMsg}</AlertBanner> : null}

      {/* Bloque 1: Crear recorrido cooperativo */}
      <section
        aria-labelledby="create-route-heading"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6"
      >
        <h2 id="create-route-heading" className="text-lg font-bold">
          Nuevo recorrido cooperativo
        </h2>
        <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
          Orden manual por defecto con control de capacidad máxima (kg). Ninguna
          carga ni recorrido se impone sin confirmación explícita de
          disponibilidad del recuperador.
        </p>

        {verifiedOrgs.length === 0 ? (
          <p className="mt-4 rounded-xl bg-[var(--color-surface-soft)] p-3 text-sm text-[var(--color-ink-muted)]">
            Tu cuenta no figura como coordinador o propietario de una
            cooperativa verificada. Si te asignaron un recorrido como
            recuperador, podés confirmar tu disponibilidad en la lista inferior.
          </p>
        ) : (
          <form
            onSubmit={handleCreateRoute}
            className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <label className="block text-sm">
              <span className="font-medium">Cooperativa verificada</span>
              <select
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
                required
              >
                {verifiedOrgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm">
              <span className="font-medium">Fecha operativa (CABA)</span>
              <input
                type="date"
                value={serviceDate}
                onChange={(e) => setServiceDate(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
                required
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium">Capacidad máxima (kg)</span>
              <input
                type="number"
                min="1"
                max="20000"
                step="0.5"
                value={maxLoadKg}
                onChange={(e) => setMaxLoadKg(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
                required
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium">Notas operativas (opcional)</span>
              <input
                type="text"
                maxLength={800}
                value={routeNotes}
                onChange={(e) => setRouteNotes(e.target.value)}
                placeholder="Ej: Carro eléctrico zona Caballito"
                className="mt-1 min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
              />
            </label>

            <div className="sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                disabled={busyId === "create-route"}
                className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)] disabled:opacity-60"
              >
                {busyId === "create-route"
                  ? "Creando recorrido…"
                  : "Crear recorrido en borrador"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Bloque 2: Recorridos cooperativos */}
      <section aria-labelledby="routes-list-heading" className="space-y-4">
        <h2 id="routes-list-heading" className="text-lg font-bold">
          Recorridos activos y borradores ({routes.length})
        </h2>

        {routes.length === 0 ? (
          <p className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 text-sm text-[var(--color-ink-muted)]">
            Todavía no hay recorridos registrados para tus organizaciones.
          </p>
        ) : (
          <div className="space-y-4">
            {routes.map((route) => {
              const loadPct = Math.min(
                100,
                Math.round((route.plannedLoadKg / route.maxLoadKg) * 100)
              );
              const preview = heuristicPreview[route.id];
              const isAssignedCollector =
                currentUserId !== null &&
                route.assignedCollectorId === currentUserId;

              return (
                <article
                  key={route.id}
                  className="card-surface rounded-2xl p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold">
                          {route.cooperativeName ?? "Cooperativa"} ·{" "}
                          {route.serviceDate}
                        </h3>
                        <Badge tone={route.status === "completed" ? "success" : route.status === "cancelled" ? "danger" : "info"}>
                          {ROUTE_STATUS_LABELS[route.status]}
                        </Badge>
                        <Badge tone="neutral">
                          Modo:{" "}
                          {route.orderingMode === "manual"
                            ? "Manual"
                            : "Heurística opcional confirmada"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs tabular-nums text-[var(--color-ink-muted)]">
                        Carga planificada: {route.plannedLoadKg} /{" "}
                        {route.maxLoadKg} kg ({loadPct}%) · Disponible:{" "}
                        {route.remainingLoadKg} kg
                      </p>
                      {route.notes ? (
                        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                          Nota: {route.notes}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          route.collectorAvailabilityConfirmed
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {route.collectorAvailabilityConfirmed
                          ? "Disponibilidad confirmada"
                          : "Pendiente de confirmación del recuperador"}
                      </span>

                      {isAssignedCollector ? (
                        <button
                          type="button"
                          disabled={busyId === `confirm-${route.id}`}
                          onClick={() =>
                            handleConfirmAvailability(
                              route,
                              !route.collectorAvailabilityConfirmed
                            )
                          }
                          className="min-h-11 rounded-xl border border-[var(--color-compost)] px-3 py-2 text-xs font-semibold text-[var(--color-compost)] hover:bg-emerald-50"
                        >
                          {route.collectorAvailabilityConfirmed
                            ? "Marcar pendiente"
                            : "Confirmar mi disponibilidad"}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Barra de capacidad */}
                  <div
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={loadPct}
                    className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]"
                    aria-label={`Capacidad ocupada ${loadPct}%`}
                  >
                    <div
                      className={`h-full rounded-full transition-all ${
                        loadPct >= 90
                          ? "bg-[var(--color-terracotta)]"
                          : "bg-[var(--color-compost)]"
                      }`}
                      style={{ width: `${loadPct}%` }}
                    />
                  </div>

                  {/* Lista de paradas */}
                  <div className="mt-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold">
                        Paradas ({route.stops.length})
                      </h4>
                      {route.stops.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => handlePreviewHeuristic(route)}
                          className="min-h-10 rounded-xl border border-[var(--color-border-subtle)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--color-surface-muted)]"
                        >
                          Sugerir orden por ventanas (opcional)
                        </button>
                      ) : null}
                    </div>

                    {route.stops.length === 0 ? (
                      <p className="text-xs text-[var(--color-ink-muted)]">
                        Sin paradas asignadas todavía.
                      </p>
                    ) : (
                      <ol className="space-y-2">
                        {route.stops.map((stop, idx) => (
                          <li
                            key={stop.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border-subtle)] bg-white p-3 text-sm"
                          >
                            <div>
                              <p className="font-medium">
                                #{stop.stopOrder} ·{" "}
                                {stop.listingTitle ?? "Retiro programado"} (
                                {stop.plannedKg} kg)
                              </p>
                              <p className="text-xs text-[var(--color-ink-muted)]">
                                Ventana: {formatDateTimeBa(stop.windowFrom)} –{" "}
                                {formatDateTimeBa(stop.windowTo)}
                                {stop.compostSiteName
                                  ? ` · Destino: ${stop.compostSiteName}`
                                  : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Subir parada ${stop.stopOrder}`}
                                disabled={
                                  idx === 0 || busyId === `reorder-${route.id}`
                                }
                                onClick={() => handleMoveStop(route, idx, -1)}
                                className="min-h-10 min-w-10 rounded-lg border border-[var(--color-border-subtle)] px-2 text-xs font-semibold disabled:opacity-40"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                aria-label={`Bajar parada ${stop.stopOrder}`}
                                disabled={
                                  idx === route.stops.length - 1 ||
                                  busyId === `reorder-${route.id}`
                                }
                                onClick={() => handleMoveStop(route, idx, 1)}
                                className="min-h-10 min-w-10 rounded-lg border border-[var(--color-border-subtle)] px-2 text-xs font-semibold disabled:opacity-40"
                              >
                                ↓
                              </button>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}

                    {/* Vista previa heurística opcional (nunca auto-aplicada) */}
                    {preview ? (
                      <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                        <p className="font-semibold">
                          Sugerencia heurística opcional (requiere tu
                          confirmación)
                        </p>
                        <p className="mt-1">{preview.rationale}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busyId === `reorder-${route.id}`}
                            onClick={() =>
                              handleReorderStops(
                                route.id,
                                preview.suggestedStopIds,
                                "heuristic_optional"
                              )
                            }
                            className="min-h-10 rounded-lg bg-[var(--color-compost)] px-3 py-1.5 font-semibold text-white"
                          >
                            Aplicar orden sugerido
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setHeuristicPreview((prev) => {
                                const next = { ...prev };
                                delete next[route.id];
                                return next;
                              })
                            }
                            className="min-h-10 rounded-lg border border-amber-400 px-3 py-1.5 font-semibold"
                          >
                            Mantener orden manual
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {/* Agregar parada desde retiros programados */}
                    {eligiblePickups.length > 0 &&
                    (route.status === "draft" ||
                      route.status === "confirmed") ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2 pt-2">
                        <select
                          aria-label={`Seleccionar retiro para recorrido ${route.serviceDate}`}
                          value={stopPickupChoice[route.id] ?? ""}
                          onChange={(e) =>
                            setStopPickupChoice((prev) => ({
                              ...prev,
                              [route.id]: e.target.value,
                            }))
                          }
                          className="min-h-11 flex-1 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-xs"
                        >
                          <option value="">
                            Sumar retiro programado/asignado…
                          </option>
                          {eligiblePickups.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.listingTitle ?? p.id.slice(0, 8)} ·{" "}
                              {p.reservedKg} kg ({formatDateTimeBa(p.scheduledFrom)})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busyId === `add-stop-${route.id}`}
                          onClick={() => handleAddStop(route.id)}
                          className="min-h-11 rounded-xl border border-[var(--color-compost)] px-3 py-2 text-xs font-semibold text-[var(--color-compost)] hover:bg-emerald-50"
                        >
                          Agregar parada
                        </button>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Bloque 3: Retiros recurrentes */}
      <section aria-labelledby="recurring-heading" className="space-y-4">
        <h2 id="recurring-heading" className="text-lg font-bold">
          Plantillas de retiros recurrentes ({recurrings.length})
        </h2>
        <p className="text-sm text-[var(--color-ink-muted)]">
          Persistencia en UTC y programación en zona horaria local. El generador
          por lotes crea próximas ocurrencias de forma idempotente (sin
          duplicados aunque corran dos tareas simultáneas).
        </p>

        {recurrings.length === 0 ? (
          <p className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 text-sm text-[var(--color-ink-muted)]">
            No tenés retiros recurrentes configurados todavía.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {recurrings.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold">{item.title}</h3>
                    <p className="text-xs text-[var(--color-ink-muted)]">
                      {item.cooperativeName ?? "Cooperativa"} ·{" "}
                      {item.materialName ?? "Orgánicos"} · {item.estimatedKg} kg
                    </p>
                  </div>
                  <span className="rounded-full bg-[var(--color-surface-muted)] px-2.5 py-0.5 text-xs font-semibold">
                    {RECURRING_STATUS_LABELS[item.status]}
                  </span>
                </div>

                <dl className="mt-3 space-y-1 text-xs text-[var(--color-ink-muted)]">
                  <div>
                    <dt className="inline font-semibold">Días: </dt>
                    <dd className="inline">
                      {item.daysOfWeek
                        .map((d) => DAY_LABELS[d] ?? String(d))
                        .join(", ")}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Ventana local: </dt>
                    <dd className="inline">
                      {item.windowStartLocal.slice(0, 5)} –{" "}
                      {item.windowEndLocal.slice(0, 5)} ({item.timezone})
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">
                      Próxima ocurrencia (ART):{" "}
                    </dt>
                    <dd className="inline">{formatDateTimeBa(item.nextRunAt)}</dd>
                  </div>
                </dl>

                <div className="mt-4 flex flex-wrap gap-2">
                  {item.status === "active" ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        handleToggleRecurringStatus(item, "paused")
                      }
                      className="min-h-10 rounded-xl border border-[var(--color-border-subtle)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--color-surface-muted)]"
                    >
                      Pausar
                    </button>
                  ) : null}
                  {item.status === "paused" ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        handleToggleRecurringStatus(item, "active")
                      }
                      className="min-h-10 rounded-xl bg-[var(--color-compost)] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Reanudar
                    </button>
                  ) : null}
                  {item.status !== "cancelled" ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        handleToggleRecurringStatus(item, "cancelled")
                      }
                      className="min-h-10 rounded-xl border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      Cancelar
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
