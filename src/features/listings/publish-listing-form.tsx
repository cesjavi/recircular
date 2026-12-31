"use client";

import { useState, type FormEvent } from "react";
import { CheckCircleIcon, ShieldIcon, StreamIcon } from "@/components/icons";
import { AlertBanner, Badge } from "@/components/ui/primitives";
import { STREAM_VISUALS } from "@/components/ui/stream-styles";
import { AddressSearch } from "@/features/listings/address-search";
import { AiTriagePanel } from "@/features/listings/ai-triage-panel";
import { LocationPickerMap } from "@/features/map/location-picker-map";
import type { ListingPublicDto, MaterialDto } from "@/lib/validation/listings";
import type { ListingSourceType, MaterialStream } from "@/types";
import { PhotoUploader } from "@/features/listings/photo-uploader";
import { requestJson } from "@/lib/client/api";

interface PublishListingFormProps {
  materials: MaterialDto[];
  isAuthenticated: boolean;
  aiAssistEnabled?: boolean;
}

const STREAM_LABELS: Record<MaterialStream, string> = {
  organic: "Orgánicos separados (Prioritario)",
  dry: "Reciclables secos",
  reuse: "Objetos reutilizables",
};

function formatDateTimeLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultDateTimeLocal(hoursFromNow: number): string {
  return formatDateTimeLocal(new Date(Date.now() + hoursFromNow * 60 * 60 * 1000));
}

function tomorrowRange(startHour: number, endHour: number): [string, string] {
  const base = new Date();
  base.setDate(base.getDate() + 1);
  const from = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    startHour,
    0
  );
  const to = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    endHour,
    0
  );
  return [formatDateTimeLocal(from), formatDateTimeLocal(to)];
}

export function PublishListingForm({
  materials,
  isAuthenticated,
  aiAssistEnabled = false,
}: PublishListingFormProps) {
  const [stream, setStream] = useState<MaterialStream>("organic");
  const filteredMaterials = materials.filter((m) => m.stream === stream);
  const [materialCode, setMaterialCode] = useState(
    filteredMaterials[0]?.code ?? "coffee_grounds"
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [estimatedKg, setEstimatedKg] = useState("5");
  const [sourceType, setSourceType] =
    useState<ListingSourceType>("source_separated");
  const [availableFrom, setAvailableFrom] = useState(() =>
    defaultDateTimeLocal(1)
  );
  const [availableTo, setAvailableTo] = useState(() => defaultDateTimeLocal(5));
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [address, setAddress] = useState("");
  const [pickupNotes, setPickupNotes] = useState("");
  const [safetyAcknowledged, setSafetyAcknowledged] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdDraft, setCreatedDraft] = useState<ListingPublicDto | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // En pantallas chicas se muestra un bloque por vez.
  const [step, setStep] = useState(1);
  const onStep = (n: number) => (step === n ? "" : "max-sm:hidden");
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);

  const selectedLocation =
    lat.trim() !== "" && lon.trim() !== ""
      ? { lat: Number(lat), lon: Number(lon) }
      : null;

  const step1Complete = title.trim().length >= 4;
  const step2Complete =
    Boolean(availableFrom) &&
    Boolean(availableTo) &&
    (stream !== "organic" || Number(estimatedKg) > 0);
  const step3Complete = Boolean(selectedLocation) && address.trim().length >= 4;

  const handleStreamChange = (nextStream: MaterialStream) => {
    setStream(nextStream);
    const nextList = materials.filter((m) => m.stream === nextStream);
    setMaterialCode(nextList[0]?.code ?? "");
    if (nextStream === "organic" && sourceType === "street_report") {
      setSourceType("source_separated");
    }
    if (nextStream === "reuse") {
      setSourceType("street_report");
    }
  };

  const toIsoOrEmpty = (value: string) => {
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? "" : new Date(time).toISOString();
  };
  const toIso = toIsoOrEmpty(availableTo);
  const payload = {
    materialCode,
    title: title.trim(),
    description: description.trim() || undefined,
    estimatedKg:
      stream === "organic" || estimatedKg.trim() !== ""
        ? Number(estimatedKg)
        : undefined,
    sourceType,
    availableFrom: toIsoOrEmpty(availableFrom),
    availableTo: toIso,
    expiresAt: toIso
      ? new Date(Date.parse(toIso) + 2 * 60 * 60 * 1000).toISOString()
      : "",
    location: selectedLocation,
    address: address.trim(),
    pickupNotes: pickupNotes.trim() || undefined,
    ...(sourceType === "street_report" ? { safetyAcknowledged } : {}),
  };
  const snapshot = JSON.stringify(payload);
  const draftIsCurrent = createdDraft !== null && savedSnapshot === snapshot;
  const hasUnsavedDraft = createdDraft?.status === "draft" && !draftIsCurrent;

  const handleCreateDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (!isAuthenticated) {
      setErrorMessage("Necesitás iniciar sesión para crear una publicación.");
      return;
    }

    if (!selectedLocation) {
      setErrorMessage("Marcá el punto de entrega en el mapa.");
      return;
    }

    if (draftIsCurrent) return;
    // Un borrador anterior sin publicar se reemplaza para no duplicarlo.
    const replacedId =
      createdDraft?.status === "draft" ? createdDraft.id : null;

    setSubmitting(true);
    const result = await requestJson<{ data?: ListingPublicDto }>(
      "/api/v1/listings",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: snapshot,
      },
      "No pudimos crear el borrador."
    );
    if (!result.ok || !result.body.data) {
      setErrorMessage(
        result.ok ? "No pudimos crear el borrador." : result.message
      );
      setSubmitting(false);
      return;
    }
    setCreatedDraft(result.body.data);
    setSavedSnapshot(snapshot);
    setStatusMessage(
      "Borrador creado con ubicación pública aproximada (grilla de 500 m). Revisalo y publicalo cuando esté listo."
    );

    if (replacedId) {
      const cancelled = await requestJson(
        `/api/v1/listings/${replacedId}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "Borrador reemplazado tras editarlo." }),
        },
        "No pudimos descartar el borrador anterior."
      );
      if (!cancelled.ok) setErrorMessage(cancelled.message);
    }
    setSubmitting(false);
  };

  const handlePublishDraft = async () => {
    if (!createdDraft) return;
    setSubmitting(true);
    setErrorMessage(null);
    const result = await requestJson<{
      data?: { status: ListingPublicDto["status"] };
    }>(
      `/api/v1/listings/${createdDraft.id}/publish`,
      { method: "POST" },
      "No se pudo publicar."
    );
    setSubmitting(false);
    if (!result.ok || !result.body.data) {
      setErrorMessage(result.ok ? "No se pudo publicar." : result.message);
      return;
    }
    setCreatedDraft({ ...createdDraft, status: result.body.data.status });
    setStatusMessage(
      "Publicación activa. Solo la ubicación aproximada (500 m) es visible al público."
    );
  };

  const streamVisual = STREAM_VISUALS[stream];

  const goToStep = (next: number) => {
    setStep(next);
    window.scrollTo?.({ top: 0 });
  };

  // Un campo inválido en un bloque oculto no puede mostrar su aviso: se abre.
  const handleInvalid = (event: FormEvent<HTMLFormElement>) => {
    const field = event.target as HTMLInputElement;
    const first = event.currentTarget.querySelector(
      "input:invalid, select:invalid, textarea:invalid"
    );
    const block = field.closest<HTMLElement>("[data-step]");
    if (field !== first || !block || block.offsetParent !== null) return;
    setStep(Number(block.dataset.step));
    requestAnimationFrame(() => field.reportValidity());
  };

  const nextButton = (next: number) => (
    <button
      type="button"
      onClick={(event) => {
        const fields = event.currentTarget
          .closest("[data-step]")
          ?.querySelectorAll<HTMLInputElement>("input, select, textarea");
        if (Array.from(fields ?? []).every((f) => f.reportValidity())) {
          goToStep(next);
        }
      }}
      className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[var(--color-compost)] px-5 text-sm font-semibold text-white sm:hidden"
    >
      Siguiente
    </button>
  );
  const backButton = (previous: number) => (
    <button
      type="button"
      onClick={() => goToStep(previous)}
      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--color-border-subtle)] px-4 text-sm font-semibold sm:hidden"
    >
      Atrás
    </button>
  );

  return (
    <div className="space-y-6">
      {/* Indicador de avance visual en 3 bloques */}
      <ol
        aria-label="Pasos del formulario de publicación"
        className="grid grid-cols-3 gap-2"
      >
        {[
          { num: 1, label: "Material", done: step1Complete },
          { num: 2, label: "Peso y horario", done: step2Complete },
          { num: 3, label: "Ubicación", done: step3Complete },
        ].map((item) => (
          <li key={item.num}>
          <button
            type="button"
            aria-current={step === item.num ? "step" : undefined}
            onClick={() => goToStep(item.num)}
            className={`flex min-h-11 w-full flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center text-[11px] font-semibold sm:flex-row sm:gap-2.5 sm:px-3.5 sm:text-left sm:text-xs ${
              step === item.num ? "max-sm:ring-2 max-sm:ring-[var(--color-compost)]" : ""
            } ${
              item.done
                ? "border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] text-[var(--color-compost)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink-muted)]"
            }`}
          >
            <span
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                item.done
                  ? "bg-[var(--color-compost)] text-white"
                  : "bg-[var(--color-surface-soft)] text-[var(--color-ink)]"
              }`}
            >
              {item.done ? "✓" : item.num}
            </span>
            <span>{item.label}</span>
          </button>
          </li>
        ))}
      </ol>

      <div
        role="tablist"
        aria-label="Seleccionar corriente de material"
        className={`grid gap-2.5 sm:grid-cols-3 ${onStep(1)}`}
      >
        {(["organic", "dry", "reuse"] as const).map((item) => {
          const selected = stream === item;
          return (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleStreamChange(item)}
              className={`inline-flex min-h-12 items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-left text-xs font-semibold transition-all sm:text-sm ${
                selected
                  ? STREAM_VISUALS[item].activeChipClass
                  : "border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-canvas)]"
              }`}
            >
              <StreamIcon stream={item} className="h-5 w-5 shrink-0" />
              <span>{STREAM_LABELS[item]}</span>
            </button>
          );
        })}
      </div>

      <p
        className={`rounded-2xl border p-3.5 text-xs leading-relaxed ${streamVisual.calloutClass} ${onStep(1)}`}
      >
        {stream === "organic"
          ? "Solo orgánicos limpios separados en origen (restos vegetales crudos, borra de café, yerba, hojas secas). Carne, pescado, lácteos, aceites, residuos sanitarios o mezclados quedan excluidos."
          : stream === "dry"
            ? "Reciclables secos limpios y secos (cartón, papel, vidrio, plásticos o metales) separados en origen para cooperativas de recuperadores."
            : "Los reportes de objetos en vía pública vencen en un máximo de 72 horas y no garantizan retiro, propiedad ni higiene. Prohibidos materiales peligrosos o con datos personales visibles."}
      </p>

      <form
        onSubmit={handleCreateDraft}
        onInvalidCapture={handleInvalid}
        className="space-y-5"
      >
        {/* Bloque 1: Material */}
        <section
          data-step="1"
          className={`card-surface space-y-4 rounded-2xl p-5 sm:p-6 ${onStep(1)}`}
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--color-sage-soft)] text-xs font-bold text-[var(--color-compost)]">
              1
            </span>
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              Qué material entregás
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="pub-material" className="block text-sm font-medium">
                Material
              </label>
              <select
                id="pub-material"
                value={materialCode}
                onChange={(e) => setMaterialCode(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
              >
                {filteredMaterials.map((mat) => (
                  <option key={mat.code} value={mat.code}>
                    {mat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pub-source" className="block text-sm font-medium">
                Origen del material
              </label>
              <select
                id="pub-source"
                value={sourceType}
                onChange={(e) =>
                  setSourceType(e.target.value as ListingSourceType)
                }
                className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
              >
                <option value="source_separated">Separado en origen</option>
                <option value="commercial">Comercio / cafetería / verdulería</option>
                <option value="household">Hogar / consorcio</option>
                {stream !== "organic" ? (
                  <option value="street_report">Reporte en vía pública</option>
                ) : null}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pub-title" className="block text-sm font-medium">
              Título breve
            </label>
            <input
              id="pub-title"
              type="text"
              required
              minLength={4}
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Borra de café limpia en balde con tapa"
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pub-desc" className="block text-sm font-medium">
              Descripción y estado del recipiente (opcional)
            </label>
            <textarea
              id="pub-desc"
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="No incluyas tu dirección ni teléfono en este campo público."
              className="w-full rounded-xl border border-[var(--color-border-subtle)] bg-white p-3 text-sm"
            />
          </div>

          <AiTriagePanel
            enabled={aiAssistEnabled}
            isAuthenticated={isAuthenticated}
            title={title}
            description={description}
            declaredMaterialCode={materialCode}
            materials={materials}
            onUserConfirmSuggestion={(suggestedCode) => {
              const target = materials.find((m) => m.code === suggestedCode);
              if (!target) return;
              // Mismas reglas que al cambiar de pestaña (p. ej. orgánico nunca
              // puede quedar como reporte en vía pública).
              if (target.stream !== stream) handleStreamChange(target.stream);
              setMaterialCode(target.code);
            }}
          />

          <div className="flex gap-3 sm:hidden">{nextButton(2)}</div>
        </section>

        {/* Bloque 2: Peso y ventana */}
        <section
          data-step="2"
          className={`card-surface space-y-4 rounded-2xl p-5 sm:p-6 ${onStep(2)}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--color-sage-soft)] text-xs font-bold text-[var(--color-compost)]">
                2
              </span>
              <h2 className="text-base font-bold text-[var(--color-ink)]">
                Peso estimado y ventana de retiro
              </h2>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAvailableFrom(defaultDateTimeLocal(1));
                  setAvailableTo(defaultDateTimeLocal(5));
                }}
                className="min-h-9 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
              >
                Hoy (+1 a +5 h)
              </button>
              <button
                type="button"
                onClick={() => {
                  const [f, t] = tomorrowRange(9, 13);
                  setAvailableFrom(f);
                  setAvailableTo(t);
                }}
                className="min-h-9 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
              >
                Mañana 9–13 h
              </button>
              <button
                type="button"
                onClick={() => {
                  const [f, t] = tomorrowRange(14, 18);
                  setAvailableFrom(f);
                  setAvailableTo(t);
                }}
                className="min-h-9 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
              >
                Mañana 14–18 h
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="pub-kg" className="block text-sm font-medium">
                Peso estimado (kg){stream === "organic" ? " *" : ""}
              </label>
              <input
                id="pub-kg"
                type="number"
                step="0.1"
                min="0.1"
                max="10000"
                required={stream === "organic"}
                value={estimatedKg}
                onChange={(e) => setEstimatedKg(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pub-from" className="block text-sm font-medium">
                Disponible desde
              </label>
              <input
                id="pub-from"
                type="datetime-local"
                required
                value={availableFrom}
                onChange={(e) => setAvailableFrom(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pub-to" className="block text-sm font-medium">
                Disponible hasta
              </label>
              <input
                id="pub-to"
                type="datetime-local"
                required
                value={availableTo}
                onChange={(e) => setAvailableTo(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="flex gap-3 sm:hidden">
            {backButton(1)}
            {nextButton(3)}
          </div>
        </section>

        {/* Bloque 3: Ubicación privada */}
        <section
          data-step="3"
          className={`card-surface space-y-4 rounded-2xl p-5 sm:p-6 ${onStep(3)}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--color-sage-soft)] text-xs font-bold text-[var(--color-compost)]">
                3
              </span>
              <h2 className="text-base font-bold text-[var(--color-ink)]">
                Ubicación y resguardo de privacidad
              </h2>
            </div>
            <Badge tone="success">
              <ShieldIcon className="h-3.5 w-3.5" />
              Grilla pública 500 m
            </Badge>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
            <div className="rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)]/70 p-3">
              <p className="font-bold text-[var(--color-compost)]">
                Visible al público
              </p>
              <p className="mt-0.5 text-[var(--color-ink-muted)]">
                Solo título, corriente, peso estimado y zona aproximada (grilla de 500 m).
              </p>
            </div>
            <div className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3">
              <p className="font-bold text-[var(--color-ink)]">
                Privado
              </p>
              <p className="mt-0.5 text-[var(--color-ink-muted)]">
                Dirección exacta, punto en mapa y notas solo para el retiro asignado.
              </p>
            </div>
          </div>

          <fieldset className="space-y-3 rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-canvas)] p-4">
            <legend className="inline-flex items-center gap-1.5 px-1 text-xs font-bold text-[var(--color-compost)]">
              <ShieldIcon className="h-4 w-4" />
              Datos privados de encuentro (ocultos al público)
            </legend>

            <div className="space-y-1.5">
              <label htmlFor="pub-address" className="block text-sm font-medium">
                Dirección o punto de entrega privado
              </label>
              <input
                id="pub-address"
                type="text"
                required
                minLength={4}
                maxLength={240}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Solo visible para quien retire con autorización"
                className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
              />
            </div>

            <AddressSearch
              address={address}
              onSelect={(location) => {
                setLat(String(location.lat));
                setLon(String(location.lon));
              }}
            />

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Punto de entrega en el mapa *</p>
                <p
                  role="status"
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    selectedLocation
                      ? "text-[var(--color-compost)]"
                      : "text-[var(--color-ink-muted)]"
                  }`}
                >
                  {selectedLocation ? (
                    <>
                      <CheckCircleIcon className="h-4 w-4" />
                      Punto marcado.
                    </>
                  ) : (
                    "Todavía no marcaste un punto."
                  )}
                </p>
              </div>
              <p className="text-xs text-[var(--color-ink-muted)]">
                Tocá el mapa o arrastrá el marcador. El público solo ve una zona aproximada de 500 m.
              </p>
              <LocationPickerMap
                value={selectedLocation}
                onChange={(location) => {
                  setLat(String(location.lat));
                  setLon(String(location.lon));
                }}
              />
            </div>

            <details className="text-xs">
              <summary className="min-h-11 cursor-pointer py-3 font-medium">
                Cargar coordenadas a mano
              </summary>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="pub-lat" className="block text-xs font-medium">
                    Latitud (CABA)
                  </label>
                  <input
                    id="pub-lat"
                    type="number"
                    step="any"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="pub-lon" className="block text-xs font-medium">
                    Longitud (CABA)
                  </label>
                  <input
                    id="pub-lon"
                    type="number"
                    step="any"
                    value={lon}
                    onChange={(e) => setLon(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
            </details>

            <div className="space-y-1.5">
              <label htmlFor="pub-notes" className="block text-sm font-medium">
                Notas privadas de retiro (opcional)
              </label>
              <input
                id="pub-notes"
                type="text"
                maxLength={600}
                value={pickupNotes}
                onChange={(e) => setPickupNotes(e.target.value)}
                placeholder="Ej. Preguntar en mostrador por recipiente verde"
                className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
              />
            </div>
          </fieldset>

          {sourceType === "street_report" ? (
            <label className="flex min-h-11 items-start gap-2.5 rounded-xl border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] p-3 text-xs text-[var(--color-warning-ink)]">
              <input
                type="checkbox"
                checked={safetyAcknowledged}
                onChange={(e) => setSafetyAcknowledged(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[var(--color-compost)]"
              />
              <span>
                Confirmo que el objeto no contiene sustancias peligrosas, riesgo sanitario ni datos
                personales visibles y entiendo que no hay garantía de retiro.
              </span>
            </label>
          ) : null}

          {errorMessage ? <AlertBanner tone="danger">{errorMessage}</AlertBanner> : null}

          {statusMessage ? (
            <AlertBanner tone="success">{statusMessage}</AlertBanner>
          ) : null}

          {draftIsCurrent ? (
            <PhotoUploader key={createdDraft.id} listingId={createdDraft.id} />
          ) : hasUnsavedDraft ? (
            <p className="text-xs text-[var(--color-warning-ink)]">
              Hay cambios sin guardar. Guardalos antes de publicar; si ya subiste
              fotos, vas a tener que volver a subirlas.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {backButton(2)}
            <button
              type="submit"
              disabled={submitting || !isAuthenticated || draftIsCurrent}
              className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--color-compost-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? "Guardando..."
                : draftIsCurrent
                  ? "Borrador guardado"
                  : hasUnsavedDraft
                    ? "Guardar cambios"
                    : "Guardar borrador"}
            </button>

            {draftIsCurrent && createdDraft.status === "draft" ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handlePublishDraft()}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] bg-[var(--color-sage-soft)] px-5 text-sm font-semibold text-[var(--color-compost)] transition-colors hover:bg-[var(--color-compost)] hover:text-white disabled:opacity-50"
              >
                Publicar ahora
              </button>
            ) : null}
          </div>
        </section>
      </form>
    </div>
  );
}
