"use client";

export function MassFlowChart({
  publishedEstimatedKg,
  collectedMeasuredKg,
  collectedEstimatedKg,
  acceptedMeasuredKg,
  rejectedMeasuredKg,
}: {
  publishedEstimatedKg: number;
  collectedMeasuredKg: number;
  collectedEstimatedKg: number;
  acceptedMeasuredKg: number;
  rejectedMeasuredKg: number;
}) {
  const collectedTotal = collectedMeasuredKg + collectedEstimatedKg;
  const maxVal = Math.max(
    publishedEstimatedKg,
    collectedTotal,
    acceptedMeasuredKg + rejectedMeasuredKg,
    1
  );

  const pct = (v: number) => Math.max(0, Math.min(100, (v / maxVal) * 100));
  const hasAnyData =
    publishedEstimatedKg > 0 ||
    collectedTotal > 0 ||
    acceptedMeasuredKg > 0 ||
    rejectedMeasuredKg > 0;

  return (
    <section
      aria-label="Flujo visual de trazabilidad de masa"
      className="card-surface space-y-4 rounded-2xl p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--color-ink)]">
            Trazabilidad de masa: origen → retiro → compostera
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
            Comparación proporcional entre kg estimados y kg medidos en balanza, sin mezclar
            escalas ni borrar rechazos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--color-ink-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs border border-dashed border-[var(--color-ink-muted)] bg-[var(--color-surface-soft)]" />
            Estimado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[var(--color-compost)]" />
            Medido / aceptado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[var(--color-terracotta)]" />
            Rechazado
          </span>
        </div>
      </div>

      {!hasAnyData ? (
        <p className="rounded-xl bg-[var(--color-canvas)] p-3.5 text-xs text-[var(--color-ink-muted)]">
          Aún no hay movimientos registrados en este ámbito para graficar el flujo de masa.
        </p>
      ) : (
        <div className="space-y-3.5">
          {/* Paso 1: Publicado estimado */}
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-ink)]">
                1. Publicado en origen (estimado)
              </span>
              <span className="font-semibold tabular-nums text-[var(--color-ink-muted)]">
                {publishedEstimatedKg} kg
              </span>
            </div>
            <div className="h-3.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]">
              <div
                className="h-full rounded-full border border-dashed border-[var(--color-compost)]/60 bg-[var(--color-sage-border)] transition-all"
                style={{ width: `${pct(publishedEstimatedKg)}%` }}
              />
            </div>
          </div>

          {/* Paso 2: Retirado en calle */}
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-ink)]">
                2. Retirado en calle (medido + estimado)
              </span>
              <span className="font-semibold tabular-nums text-[var(--color-ink-muted)]">
                {collectedTotal} kg ({collectedMeasuredKg} med. ·{" "}
                {collectedEstimatedKg} est.)
              </span>
            </div>
            <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]">
              {collectedMeasuredKg > 0 ? (
                <div
                  className="h-full bg-[var(--color-dry)] transition-all"
                  style={{ width: `${pct(collectedMeasuredKg)}%` }}
                  title={`Medido en calle: ${collectedMeasuredKg} kg`}
                />
              ) : null}
              {collectedEstimatedKg > 0 ? (
                <div
                  className="h-full bg-[var(--color-dry-border)] transition-all"
                  style={{ width: `${pct(collectedEstimatedKg)}%` }}
                  title={`Estimado en calle: ${collectedEstimatedKg} kg`}
                />
              ) : null}
            </div>
          </div>

          {/* Paso 3: Recepción compostera */}
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-ink)]">
                3. Recepción inmutable en compostera (medido)
              </span>
              <span className="font-semibold tabular-nums text-[var(--color-compost)]">
                {acceptedMeasuredKg} kg aceptados · {rejectedMeasuredKg} kg
                rechazados
              </span>
            </div>
            <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]">
              {acceptedMeasuredKg > 0 ? (
                <div
                  className="h-full bg-[var(--color-compost)] transition-all"
                  style={{ width: `${pct(acceptedMeasuredKg)}%` }}
                  title={`Aceptados: ${acceptedMeasuredKg} kg`}
                />
              ) : null}
              {rejectedMeasuredKg > 0 ? (
                <div
                  className="h-full bg-[var(--color-terracotta)] transition-all"
                  style={{ width: `${pct(rejectedMeasuredKg)}%` }}
                  title={`Rechazados: ${rejectedMeasuredKg} kg`}
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function RateMeterBar({
  rate,
  tone = "compost",
  label,
}: {
  rate: number | null;
  tone?: "compost" | "warning";
  label: string;
}) {
  const clamped = rate === null ? 0 : Math.max(0, Math.min(100, rate * 100));
  const fillClass =
    tone === "warning"
      ? "bg-[var(--color-terracotta)]"
      : "bg-[var(--color-compost)]";

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-surface-soft)]"
    >
      <div
        className={`h-full rounded-full transition-all ${fillClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function BatchTelemetrySparkline({
  measurements,
}: {
  measurements: ReadonlyArray<{
    id: string;
    measuredAt: string;
    temperatureC: number | null;
    moisturePct: number | null;
  }>;
}) {
  const ordered = [...measurements].reverse();
  const temps = ordered
    .map((m, idx) =>
      m.temperatureC !== null ? { idx, val: m.temperatureC } : null
    )
    .filter((p): p is { idx: number; val: number } => p !== null);

  if (temps.length < 2) {
    return null;
  }

  const width = 220;
  const height = 56;
  const padX = 8;
  const padY = 8;
  const minVal = Math.min(...temps.map((t) => t.val), 15);
  const maxVal = Math.max(...temps.map((t) => t.val), 65);
  const span = Math.max(maxVal - minVal, 1);

  const coords = temps.map((p, i) => {
    const x =
      padX + (i / Math.max(temps.length - 1, 1)) * (width - padX * 2);
    const y =
      height - padY - ((p.val - minVal) / span) * (height - padY * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), val: p.val };
  });

  const pointsAttr = coords.map((c) => `${c.x},${c.y}`).join(" ");
  const last = coords[coords.length - 1]!;

  return (
    <div className="mt-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-2">
      <div className="flex items-center justify-between text-[11px] text-[var(--color-ink-muted)]">
        <span>Evolución de temperatura</span>
        <span className="font-semibold tabular-nums text-[var(--color-compost)]">
          Última: {last.val} °C
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Serie de ${temps.length} mediciones de temperatura, última ${last.val} grados`}
        className="mt-1 h-12 w-full"
      >
        <polyline
          fill="none"
          stroke="#255C43"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pointsAttr}
        />
        {coords.map((c, idx) => (
          <circle
            key={idx}
            cx={c.x}
            cy={c.y}
            r={idx === coords.length - 1 ? 3.5 : 2.3}
            fill={idx === coords.length - 1 ? "#A94E30" : "#255C43"}
          />
        ))}
      </svg>
    </div>
  );
}
