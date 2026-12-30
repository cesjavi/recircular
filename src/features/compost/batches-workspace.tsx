"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BatchTelemetrySparkline } from "@/components/ui/charts";
import {
  AlertBanner,
  Badge,
  StatusStepper,
  type BadgeTone,
} from "@/components/ui/primitives";
import type {
  CompostBatchDto,
  CompostMassBalanceDto,
} from "@/lib/validation/compost-batches";
import type { CompostSitePublicDto } from "@/lib/validation/compost-sites";

const STATUS_LABELS: Record<CompostBatchDto["status"], string> = {
  planned: "Planificado",
  active: "Activo (en carga/proceso)",
  curing: "Maduración / curado",
  ready: "Listo (validado por operador)",
  distributed: "Distribuido",
  closed: "Cerrado",
  exception: "Excepción auditada",
};

const BATCH_STATUS_TONE: Record<CompostBatchDto["status"], BadgeTone> = {
  planned: "neutral",
  active: "info",
  curing: "warning",
  ready: "success",
  distributed: "success",
  closed: "neutral",
  exception: "danger",
};

const BATCH_STEPS = [
  { id: "planned", label: "Planificado" },
  { id: "active", label: "Activo" },
  { id: "curing", label: "Curado" },
  { id: "ready", label: "Listo" },
  { id: "distributed", label: "Distribuido" },
] as const;

function batchStepIndex(status: CompostBatchDto["status"]): number {
  switch (status) {
    case "planned":
      return 0;
    case "active":
      return 1;
    case "curing":
      return 2;
    case "ready":
      return 3;
    case "distributed":
    case "closed":
      return 4;
    case "exception":
      return 2;
  }
}

const DESTINATION_LABELS: Record<string, string> = {
  community_garden: "Huerta comunitaria",
  neighbors: "Vecinos / generadores",
  school: "Escuela / espacio educativo",
  urban_park: "Espacio verde / parque",
  cooperative: "Cooperativa",
  other: "Otro destino autorizado",
};

function formatDateBa(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function makeClientIdemKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CompostBatchesWorkspace() {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [sites, setSites] = useState<CompostSitePublicDto[]>([]);
  const [batches, setBatches] = useState<CompostBatchDto[]>([]);
  const [balance, setBalance] = useState<CompostMassBalanceDto | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Form crear lote
  const [selectedSiteId, setSelectedSiteId] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  // Forms por lote
  const [measTemp, setMeasTemp] = useState<Record<string, string>>({});
  const [measMoist, setMeasMoist] = useState<Record<string, string>>({});
  const [measObs, setMeasObs] = useState<Record<string, string>>({});

  const [stateNext, setStateNext] = useState<Record<string, string>>({});
  const [stateOutput, setStateOutput] = useState<Record<string, string>>({});
  const [stateReason, setStateReason] = useState<Record<string, string>>({});

  const [distDest, setDistDest] = useState<Record<string, string>>({});
  const [distType, setDistType] = useState<Record<string, string>>({});
  const [distKg, setDistKg] = useState<Record<string, string>>({});

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [batchesRes, sitesRes] = await Promise.all([
          fetch("/api/v1/compost-batches", { signal: controller.signal }),
          fetch("/api/v1/compost-sites", { signal: controller.signal }),
        ]);

        if (batchesRes.status === 401) {
          if (active) {
            setUnauthenticated(true);
            setLoading(false);
          }
          return;
        }
        if (!batchesRes.ok) {
          throw new Error("No se pudieron cargar los lotes de compost.");
        }

        const batchesBody = (await batchesRes.json()) as {
          data: {
            batches: CompostBatchDto[];
            massBalance: CompostMassBalanceDto;
          };
        };
        const sitesBody = sitesRes.ok
          ? ((await sitesRes.json()) as { data: CompostSitePublicDto[] })
          : { data: [] };

        if (!active) return;
        setUnauthenticated(false);
        setBatches(batchesBody.data.batches ?? []);
        setBalance(batchesBody.data.massBalance ?? null);
        const verifiedSites = (sitesBody.data ?? []).filter(
          (s) => s.verificationStatus === "verified"
        );
        setSites(verifiedSites);
        if (verifiedSites.length > 0 && !selectedSiteId) {
          setSelectedSiteId(verifiedSites[0]!.id);
        }
      } catch (err) {
        if (active && !(err instanceof DOMException && err.name === "AbortError")) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Error cargando trazabilidad de compost."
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
  }, [reloadTick, selectedSiteId]);

  async function handleCreateBatch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedSiteId || reference.trim().length < 2) {
      setErrorMsg("Seleccioná una compostera verificada y una referencia de lote.");
      return;
    }
    setBusyId("create-batch");
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/v1/compost-batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: selectedSiteId,
          reference: reference.trim(),
          notes: notes.trim() || null,
        }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(body.error?.message ?? "No se pudo crear el lote.");
        return;
      }
      setReference("");
      setNotes("");
      setFeedback("Lote de compost creado en estado planificado.");
      setReloadTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRecordMeasurement(batchId: string) {
    const temp = measTemp[batchId] ? Number(measTemp[batchId]) : null;
    const moist = measMoist[batchId] ? Number(measMoist[batchId]) : null;
    const obs = measObs[batchId]?.trim() || null;

    setBusyId(`meas-${batchId}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/compost-batches/${batchId}/measurements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          temperatureC: temp,
          moisturePct: moist,
          observations: obs,
        }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(body.error?.message ?? "No se pudo registrar la medición.");
        return;
      }
      setMeasTemp((p) => ({ ...p, [batchId]: "" }));
      setMeasMoist((p) => ({ ...p, [batchId]: "" }));
      setMeasObs((p) => ({ ...p, [batchId]: "" }));
      setFeedback("Medición operativa registrada (sin decisiones sanitarias automáticas).");
      setReloadTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateBatch(batch: CompostBatchDto) {
    const status = stateNext[batch.id] || undefined;
    const outputKg =
      stateOutput[batch.id] !== undefined && stateOutput[batch.id] !== ""
        ? Number(stateOutput[batch.id])
        : undefined;
    const reason = stateReason[batch.id]?.trim() || undefined;

    setBusyId(`state-${batch.id}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/compost-batches/${batch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, outputKg, reason }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(body.error?.message ?? "No se pudo actualizar el lote.");
        return;
      }
      setStateNext((p) => ({ ...p, [batch.id]: "" }));
      setStateOutput((p) => ({ ...p, [batch.id]: "" }));
      setStateReason((p) => ({ ...p, [batch.id]: "" }));
      setFeedback(`Lote ${batch.reference} actualizado y auditado.`);
      setReloadTick((t) => t + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRecordDistribution(batch: CompostBatchDto) {
    const destination = distDest[batch.id]?.trim() ?? "";
    const destinationType = distType[batch.id] || "community_garden";
    const quantityKg = Number(distKg[batch.id]);

    if (destination.length < 2 || !Number.isFinite(quantityKg) || quantityKg <= 0) {
      setErrorMsg("Indicá destino y cantidad en kg mayor a 0.");
      return;
    }

    setBusyId(`dist-${batch.id}`);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/compost-batches/${batch.id}/distributions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": makeClientIdemKey(`dist-${batch.id.slice(0, 8)}`),
        },
        body: JSON.stringify({ destination, destinationType, quantityKg }),
      });
      const body = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(body.error?.message ?? "No se pudo registrar la distribución.");
        return;
      }
      setDistDest((p) => ({ ...p, [batch.id]: "" }));
      setDistKg((p) => ({ ...p, [batch.id]: "" }));
      setFeedback(`Distribución de ${quantityKg} kg registrada para ${destination}.`);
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
        Cargando lotes de compostaje y balance de masa…
      </div>
    );
  }

  if (unauthenticated) {
    return (
      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6">
        <h2 className="text-lg font-bold">Iniciá sesión para gestionar lotes</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          El seguimiento de lotes de compost, mediciones y balance de masa es
          exclusivo para operadores de sitios receptores verificados y auditores.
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

      {/* Bloque 1: Balance de masa (orgánicos aceptados vs. compost producido — estrictamente separados) */}
      <section aria-labelledby="mass-balance-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="mass-balance-heading" className="text-lg font-bold">
              Balance de masa del circuito
            </h2>
            <p className="text-xs text-[var(--color-ink-muted)]">
              Los kg de compost producido (salida medida) se reportan siempre por
              separado de los kg de residuos orgánicos aceptados en recepción.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              setErrorMsg(null);
              const res = await fetch("/api/v1/compost-batches/export");
              if (!res.ok) {
                setErrorMsg("No se pudo exportar el CSV autorizado.");
                return;
              }
              const blob = await res.blob();
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = "recircular-lotes-compost.csv";
              document.body.appendChild(link);
              link.click();
              link.remove();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] px-4 py-2 text-xs font-semibold text-[var(--color-compost)] hover:bg-emerald-50"
          >
            Exportar CSV autorizado
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card-surface rounded-2xl p-4">
            <p className="text-xs font-medium text-[var(--color-ink-muted)]">
              Orgánicos aceptados (recepción)
            </p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">
              {balance ? `${balance.organicAcceptedKg} kg` : "0 kg"}
            </p>
            <p className="mt-1 text-xs tabular-nums text-[var(--color-ink-muted)]">
              Asignados a lotes: {balance?.organicAllocatedToBatchesKg ?? 0} kg ·
              Sin asignar: {balance?.organicUnallocatedKg ?? 0} kg
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] p-4">
            <p className="text-xs font-medium text-[var(--color-compost)]">
              Compost producido (salida medida)
            </p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums text-[var(--color-compost)]">
              {balance ? `${balance.compostProducedKg} kg` : "0 kg"}
            </p>
            <p className="mt-1 text-xs text-[var(--color-compost)]">
              Nunca sumado a kg orgánicos recibidos
            </p>
          </div>

          <div className="card-surface rounded-2xl p-4">
            <p className="text-xs font-medium text-[var(--color-ink-muted)]">
              Compost distribuido
            </p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">
              {balance ? `${balance.compostDistributedKg} kg` : "0 kg"}
            </p>
            <p className="mt-1 text-xs tabular-nums text-[var(--color-ink-muted)]">
              Remanente disponible: {balance?.compostRemainingKg ?? 0} kg
            </p>
          </div>

          <div className="card-surface rounded-2xl p-4">
            <p className="text-xs font-medium text-[var(--color-ink-muted)]">
              Lotes registrados
            </p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">
              {balance?.batchCounts.total ?? 0}
            </p>
            <p className="mt-1 text-xs tabular-nums text-[var(--color-ink-muted)]">
              Listos/distribuidos: {balance?.batchCounts.readyOrDistributed ?? 0}{" "}
              · Excepciones: {balance?.batchCounts.exception ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Bloque 2: Crear nuevo lote */}
      <section
        aria-labelledby="create-batch-heading"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6"
      >
        <h2 id="create-batch-heading" className="text-lg font-bold">
          Crear lote de compostaje
        </h2>
        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
          Solo operadores o propietarios de una compostera verificada pueden
          abrir lotes. La plataforma registra mediciones factuales y nunca
          automatiza decisiones sanitarias.
        </p>

        <form
          onSubmit={handleCreateBatch}
          className="mt-4 grid gap-4 sm:grid-cols-3"
        >
          <label className="block text-sm">
            <span className="font-medium">Compostera verificada</span>
            <select
              value={selectedSiteId}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
              required
            >
              {sites.length === 0 ? (
                <option value="">Sin composteras verificadas</option>
              ) : (
                sites.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium">Referencia del lote</span>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Ej: PILA-CAB-2026-01"
              maxLength={80}
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
              required
            />
          </label>

          <label className="block text-sm">
            <span className="font-medium">Notas iniciales (opcional)</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej: Relación C/N con chips de poda"
              maxLength={1000}
              className="mt-1 min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-sm"
            />
          </label>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={busyId === "create-batch" || sites.length === 0}
              className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)] disabled:opacity-60"
            >
              {busyId === "create-batch" ? "Creando lote…" : "Crear lote"}
            </button>
          </div>
        </form>
      </section>

      {/* Bloque 3: Listado y trazabilidad origen → recepción → lote → destino */}
      <section aria-labelledby="batches-list-heading" className="space-y-4">
        <h2 id="batches-list-heading" className="text-lg font-bold">
          Lotes trazables ({batches.length})
        </h2>

        {batches.length === 0 ? (
          <p className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 text-sm text-[var(--color-ink-muted)]">
            Todavía no hay lotes de compost registrados para tus sitios.
          </p>
        ) : (
          <div className="space-y-5">
            {batches.map((batch) => {
              const distPct =
                batch.outputKg && batch.outputKg > 0
                  ? Math.min(
                      100,
                      Math.round((batch.totalDistributedKg / batch.outputKg) * 100)
                    )
                  : 0;

              return (
                <article
                  key={batch.id}
                  className="card-surface space-y-4 rounded-2xl p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold">
                          {batch.reference} · {batch.siteName ?? "Compostera"}
                        </h3>
                        <Badge tone={BATCH_STATUS_TONE[batch.status]}>
                          {STATUS_LABELS[batch.status]}
                        </Badge>
                      </div>
                      <p className="text-xs tabular-nums text-[var(--color-ink-muted)]">
                        Ingreso orgánico asignado: {batch.totalInputKg} kg ·
                        Salida medida de compost:{" "}
                        {batch.outputKg !== null
                          ? `${batch.outputKg} kg`
                          : "Sin medir aún"}{" "}
                        · Distribuido: {batch.totalDistributedKg} kg (disponible:{" "}
                        {batch.remainingOutputKg} kg)
                      </p>
                      {batch.exceptionReason ? (
                        <p className="text-xs font-semibold text-[var(--color-terracotta)]">
                          Motivo de excepción: {batch.exceptionReason}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <StatusStepper
                    steps={BATCH_STEPS}
                    currentIndex={batchStepIndex(batch.status)}
                    isException={batch.status === "exception"}
                  />

                  {batch.outputKg !== null && batch.outputKg > 0 ? (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] tabular-nums text-[var(--color-ink-muted)]">
                        <span>Distribución de compost producido</span>
                        <span className="font-semibold text-[var(--color-compost)]">
                          {batch.totalDistributedKg} / {batch.outputKg} kg ({distPct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]">
                        <div
                          className="h-full rounded-full bg-[var(--color-compost)]"
                          style={{ width: `${distPct}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  {/* Historial origen -> recepción -> lote -> destino */}
                  <div className="grid gap-3 md:grid-cols-3 text-xs">
                    <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3">
                      <h4 className="font-semibold">
                        1. Ingresos desde recepciones ({batch.inputs.length})
                      </h4>
                      {batch.inputs.length === 0 ? (
                        <p className="mt-1 text-[var(--color-ink-muted)]">
                          Sin recepciones asignadas aún.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1 tabular-nums">
                          {batch.inputs.map((inp) => (
                            <li key={inp.id}>
                              <strong>{inp.allocatedKg} kg</strong> ·{" "}
                              {inp.originTitle ?? inp.receptionId.slice(0, 8)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3">
                      <h4 className="font-semibold">
                        2. Mediciones operativas ({batch.measurements.length})
                      </h4>
                      {batch.measurements.length === 0 ? (
                        <p className="mt-1 text-[var(--color-ink-muted)]">
                          Sin mediciones registradas.
                        </p>
                      ) : (
                        <>
                          <BatchTelemetrySparkline
                            measurements={batch.measurements}
                          />
                          <ul className="mt-2 space-y-1 tabular-nums">
                            {batch.measurements.slice(0, 4).map((m) => (
                              <li key={m.id}>
                                {formatDateBa(m.measuredAt)}:{" "}
                                {m.temperatureC !== null
                                  ? `${m.temperatureC} °C `
                                  : ""}
                                {m.moisturePct !== null ? `${m.moisturePct}% ` : ""}
                                {m.observations ?? ""}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>

                    <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3">
                      <h4 className="font-semibold">
                        3. Destinos de compost ({batch.distributions.length})
                      </h4>
                      {batch.distributions.length === 0 ? (
                        <p className="mt-1 text-[var(--color-ink-muted)]">
                          Sin distribuciones todavía.
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1 tabular-nums">
                          {batch.distributions.map((d) => (
                            <li key={d.id}>
                              <strong>{d.quantityKg} kg</strong> → {d.destination}{" "}
                              ({DESTINATION_LABELS[d.destinationType] ?? d.destinationType})
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                {/* Controles operativos */}
                <div className="grid gap-3 border-t border-[var(--color-border-subtle)] pt-3 lg:grid-cols-3 text-xs">
                  {/* Registrar medición */}
                  <div className="space-y-2">
                    <p className="font-semibold">Registrar medición</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Temp °C"
                        value={measTemp[batch.id] ?? ""}
                        onChange={(e) =>
                          setMeasTemp((p) => ({ ...p, [batch.id]: e.target.value }))
                        }
                        className="min-h-10 rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                      />
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Humedad %"
                        value={measMoist[batch.id] ?? ""}
                        onChange={(e) =>
                          setMeasMoist((p) => ({
                            ...p,
                            [batch.id]: e.target.value,
                          }))
                        }
                        className="min-h-10 rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Observaciones del operador"
                      value={measObs[batch.id] ?? ""}
                      onChange={(e) =>
                        setMeasObs((p) => ({ ...p, [batch.id]: e.target.value }))
                      }
                      className="min-h-10 w-full rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                    />
                    <button
                      type="button"
                      disabled={busyId === `meas-${batch.id}`}
                      onClick={() => handleRecordMeasurement(batch.id)}
                      className="min-h-10 rounded-lg border border-[var(--color-border-subtle)] px-3 py-1.5 font-semibold hover:bg-[var(--color-surface-muted)]"
                    >
                      Guardar medición
                    </button>
                  </div>

                  {/* Estado / salida medida / corrección auditada */}
                  <div className="space-y-2">
                    <p className="font-semibold">
                      Estado / salida medida (corrección auditada)
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={stateNext[batch.id] ?? ""}
                        onChange={(e) =>
                          setStateNext((p) => ({
                            ...p,
                            [batch.id]: e.target.value,
                          }))
                        }
                        className="min-h-10 rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                      >
                        <option value="">Mantener estado</option>
                        <option value="active">Activo</option>
                        <option value="curing">Curado</option>
                        <option value="ready">Listo (operador)</option>
                        <option value="closed">Cerrado</option>
                        <option value="exception">Excepción</option>
                      </select>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        placeholder="Salida kg"
                        value={stateOutput[batch.id] ?? ""}
                        onChange={(e) =>
                          setStateOutput((p) => ({
                            ...p,
                            [batch.id]: e.target.value,
                          }))
                        }
                        className="min-h-10 rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Motivo (obligatorio en excepción o corrección)"
                      value={stateReason[batch.id] ?? ""}
                      onChange={(e) =>
                        setStateReason((p) => ({
                          ...p,
                          [batch.id]: e.target.value,
                        }))
                      }
                      className="min-h-10 w-full rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                    />
                    <button
                      type="button"
                      disabled={busyId === `state-${batch.id}`}
                      onClick={() => handleUpdateBatch(batch)}
                      className="min-h-10 rounded-lg border border-[var(--color-compost)] px-3 py-1.5 font-semibold text-[var(--color-compost)] hover:bg-emerald-50"
                    >
                      Actualizar lote
                    </button>
                  </div>

                  {/* Registrar distribución */}
                  <div className="space-y-2">
                    <p className="font-semibold">Distribuir compost terminado</p>
                    <input
                      type="text"
                      placeholder="Destino (ej: Huerta Caballito)"
                      value={distDest[batch.id] ?? ""}
                      onChange={(e) =>
                        setDistDest((p) => ({ ...p, [batch.id]: e.target.value }))
                      }
                      className="min-h-10 w-full rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={distType[batch.id] ?? "community_garden"}
                        onChange={(e) =>
                          setDistType((p) => ({
                            ...p,
                            [batch.id]: e.target.value,
                          }))
                        }
                        className="min-h-10 rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                      >
                        {Object.entries(DESTINATION_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        placeholder="Kg entregados"
                        value={distKg[batch.id] ?? ""}
                        onChange={(e) =>
                          setDistKg((p) => ({ ...p, [batch.id]: e.target.value }))
                        }
                        className="min-h-10 rounded-lg border border-[var(--color-border-subtle)] bg-white px-2"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyId === `dist-${batch.id}`}
                      onClick={() => handleRecordDistribution(batch)}
                      className="min-h-10 rounded-lg bg-[var(--color-compost)] px-3 py-1.5 font-semibold text-white"
                    >
                      Registrar entrega
                    </button>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
