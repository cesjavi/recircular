"use client";

import { useState, type FormEvent } from "react";
import { ShieldIcon, StreamIcon } from "@/components/icons";
import { AddressSearch } from "@/features/listings/address-search";
import { AiTriagePanel } from "@/features/listings/ai-triage-panel";
import { LocationPickerMap } from "@/features/map/location-picker-map";
import type { ListingPublicDto, MaterialDto } from "@/lib/validation/listings";
import type { ListingSourceType, MaterialStream } from "@/types";

interface PublishListingFormProps {
  materials: MaterialDto[];
  isAuthenticated: boolean;
  aiAssistEnabled?: boolean;
}

const STREAM_LABELS: Record<MaterialStream, string> = {
  organic: "Orgánicos separados en origen (Prioritario)",
  dry: "Reciclables secos",
  reuse: "Objetos reutilizables",
};

function defaultDateTimeLocal(hoursFromNow: number): string {
  const date = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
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

  const selectedLocation =
    lat.trim() !== "" && lon.trim() !== ""
      ? { lat: Number(lat), lon: Number(lon) }
      : null;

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

    const fromIso = new Date(availableFrom).toISOString();
    const toIso = new Date(availableTo).toISOString();
    const expiresIso = new Date(
      Date.parse(toIso) + 2 * 60 * 60 * 1000
    ).toISOString();

    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialCode,
          title: title.trim(),
          description: description.trim() || undefined,
          estimatedKg:
            stream === "organic" || estimatedKg.trim() !== ""
              ? Number(estimatedKg)
              : undefined,
          sourceType,
          availableFrom: fromIso,
          availableTo: toIso,
          expiresAt: expiresIso,
          location: selectedLocation,
          address: address.trim(),
          pickupNotes: pickupNotes.trim() || undefined,
          ...(sourceType === "street_report" ? { safetyAcknowledged } : {}),
        }),
      });
      const json = (await response.json()) as {
        data?: ListingPublicDto;
        error?: { message: string };
      };
      if (!response.ok || !json.data) {
        setErrorMessage(
          json.error?.message ?? "No pudimos crear el borrador."
        );
        return;
      }
      setCreatedDraft(json.data);
      setStatusMessage(
        "Borrador creado con ubicación pública aproximada (grilla de 500 m). Revisalo y publicalo cuando esté listo."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublishDraft = async () => {
    if (!createdDraft) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/v1/listings/${createdDraft.id}/publish`, {
        method: "POST",
      });
      const json = (await response.json()) as {
        data?: { status: ListingPublicDto["status"] };
        error?: { message: string };
      };
      if (!response.ok || !json.data) {
        setErrorMessage(json.error?.message ?? "No se pudo publicar.");
        return;
      }
      setCreatedDraft({ ...createdDraft, status: json.data.status });
      setStatusMessage(
        "Publicación activa. Solo la ubicación aproximada (500 m) es visible al público."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Seleccionar corriente de material"
        className="grid gap-2 sm:grid-cols-3"
      >
        {(["organic", "dry", "reuse"] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={stream === item}
            onClick={() => handleStreamChange(item)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors sm:text-sm ${
              stream === item
                ? "border-[var(--color-compost)] bg-[var(--color-compost)] text-white"
                : "border-[var(--color-border-subtle)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
            }`}
          >
            <StreamIcon stream={item} className="h-5 w-5 shrink-0" />
            {STREAM_LABELS[item]}
          </button>
        ))}
      </div>

      {stream === "organic" ? (
        <p className="rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] p-3.5 text-xs text-[var(--color-compost)]">
          Solo orgánicos limpios separados en origen (restos vegetales, borra de café, yerba, hojas
          secas). Carne, pescado, lácteos, aceites, residuos sanitarios o mezclados quedan
          excluidos.
        </p>
      ) : null}

      {stream === "reuse" ? (
        <p className="rounded-xl border border-amber-300 bg-[var(--color-warning-soft)] p-3.5 text-xs text-[var(--color-warning-ink)]">
          Los reportes de objetos en vía pública vencen en un máximo de 72 horas y no garantizan
          retiro, propiedad ni higiene. Prohibidos materiales peligrosos o con datos personales
          visibles.
        </p>
      ) : null}

      <form
        onSubmit={handleCreateDraft}
        className="space-y-4 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6"
      >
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
            setStream(target.stream);
            setMaterialCode(target.code);
          }}
        />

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
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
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
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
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
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            />
          </div>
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
            <p className="text-sm font-medium">Punto de entrega en el mapa *</p>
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
            <p role="status" className="text-xs font-medium text-[var(--color-compost)]">
              {selectedLocation ? "Punto marcado." : "Todavía no marcaste un punto."}
            </p>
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
                  className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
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
                  className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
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
          <label className="flex min-h-11 items-start gap-2.5 text-xs text-[var(--color-ink)]">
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

        {errorMessage ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-[var(--color-terracotta-soft)] p-3 text-sm font-medium text-[var(--color-terracotta)]"
          >
            {errorMessage}
          </p>
        ) : null}

        {statusMessage ? (
          <p
            role="status"
            className="rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] p-3 text-sm font-medium text-[var(--color-compost)]"
          >
            {statusMessage}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={submitting || !isAuthenticated}
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-5 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Guardando..." : "Guardar borrador"}
          </button>

          {createdDraft && createdDraft.status === "draft" ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handlePublishDraft()}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] px-5 text-sm font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)] disabled:opacity-50"
            >
              Publicar ahora
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
