"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/primitives";
import { VERIFICATION_STATUS_META } from "@/components/ui/stream-styles";
import { CABA_BARRIO_POLYGONS } from "@/lib/geo/caba-barrios";
import type { AuthenticatedMembership } from "@/lib/http/auth";
import type { CompostSitePublicDto } from "@/lib/validation/compost-sites";

interface CompostSitesWorkspaceProps {
  initialSites: CompostSitePublicDto[];
  memberships: AuthenticatedMembership[];
}

export function CompostSitesWorkspace({
  initialSites,
  memberships,
}: CompostSitesWorkspaceProps) {
  const [sites, setSites] = useState(initialSites);

  const operatorOrgs = memberships.filter(
    (m) => m.status === "active" && (m.role === "owner" || m.role === "operator")
  );
  const coverageOrgs = memberships.filter(
    (m) => m.status === "active" && (m.role === "owner" || m.role === "dispatcher")
  );

  // Alta de compostera pendiente
  const [siteOrgId, setSiteOrgId] = useState(operatorOrgs[0]?.organizationId ?? "");
  const [siteName, setSiteName] = useState("");
  const [siteAddress, setSiteAddress] = useState("");
  const [siteLat, setSiteLat] = useState("-34.6214");
  const [siteLon, setSiteLon] = useState("-58.4521");
  const [siteRestrictions, setSiteRestrictions] = useState("");
  const [siteFeedback, setSiteFeedback] = useState<string | null>(null);

  // Cobertura cooperativa por barrios de CABA
  const [covOrgId, setCovOrgId] = useState(coverageOrgs[0]?.organizationId ?? "");
  const [selectedBarrios, setSelectedBarrios] = useState<string[]>(["caballito"]);
  const [covFeedback, setCovFeedback] = useState<string | null>(null);

  const handleCreateSite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSiteFeedback(null);
    const response = await fetch("/api/v1/compost-sites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orgId: siteOrgId,
        name: siteName.trim(),
        address: siteAddress.trim(),
        location: { lat: Number(siteLat), lon: Number(siteLon) },
        restrictions: siteRestrictions.trim() || undefined,
      }),
    });
    const json = (await response.json()) as {
      data?: CompostSitePublicDto;
      error?: { message: string };
    };
    if (!response.ok || !json.data) {
      setSiteFeedback(json.error?.message ?? "No se pudo registrar la compostera.");
      return;
    }
    setSites((prev) => [json.data!, ...prev]);
    setSiteName("");
    setSiteAddress("");
    setSiteRestrictions("");
    setSiteFeedback(
      "Compostera registrada en estado pendiente con ubicación pública en grilla de 500 m."
    );
  };

  const toggleBarrio = (barrioId: string) => {
    setSelectedBarrios((prev) =>
      prev.includes(barrioId)
        ? prev.filter((id) => id !== barrioId)
        : [...prev, barrioId]
    );
  };

  const handleSaveCoverage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCovFeedback(null);
    if (!covOrgId || selectedBarrios.length === 0) {
      setCovFeedback("Seleccioná una organización y al menos un barrio de CABA.");
      return;
    }
    const response = await fetch(`/api/v1/organizations/${covOrgId}/coverage`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ barrioIds: selectedBarrios }),
    });
    const json = (await response.json()) as {
      data?: { label: string; area_km2: number };
      error?: { message: string };
    };
    if (!response.ok || !json.data) {
      setCovFeedback(json.error?.message ?? "No se pudo guardar la cobertura.");
      return;
    }
    setCovFeedback(
      `Cobertura actualizada: ${json.data.label} (${json.data.area_km2} km² aprox.).`
    );
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
        <h2 className="text-lg font-bold">
          Directorio de composteras verificadas ({sites.length})
        </h2>
        {sites.length === 0 ? (
          <p className="text-sm text-[var(--color-ink-muted)]">
            Todavía no hay composteras verificadas habilitadas en este entorno. No se publican
            organizaciones reales sin acuerdos previos.
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {sites.map((site) => {
              const statusMeta = VERIFICATION_STATUS_META[
                site.verificationStatus
              ] ?? { label: site.verificationStatus, tone: "neutral" as const };
              return (
                <li
                  key={site.id}
                  className="rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--color-ink)]">
                      {site.name}
                    </h3>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  </div>
                  {site.restrictions ? (
                    <p className="mt-1.5 text-xs text-[var(--color-ink-muted)]">
                      Condiciones: {site.restrictions}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs text-[var(--color-ink-muted)]">
                    Ubicación pública aproximada (500 m)
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {operatorOrgs.length > 0 ? (
        <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
          <h2 className="text-base font-bold">Registrar compostera / sitio receptor</h2>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            Nace en estado <strong>pendiente</strong>; la dirección exacta queda privada.
          </p>
          <form onSubmit={handleCreateSite} className="mt-4 grid gap-3 sm:grid-cols-2">
            <select
              value={siteOrgId}
              onChange={(e) => setSiteOrgId(e.target.value)}
              aria-label="Organización operadora"
              className="min-h-11 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            >
              {operatorOrgs.map((org) => (
                <option key={org.organizationId} value={org.organizationId}>
                  {org.organizationName} (
                  {VERIFICATION_STATUS_META[org.verificationStatus]?.label ??
                    org.verificationStatus}
                  )
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              minLength={2}
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="Nombre del sitio receptor"
              aria-label="Nombre del sitio receptor"
              className="min-h-11 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            />
            <input
              type="text"
              required
              minLength={4}
              value={siteAddress}
              onChange={(e) => setSiteAddress(e.target.value)}
              placeholder="Dirección privada de acceso"
              aria-label="Dirección privada"
              className="min-h-11 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm sm:col-span-2"
            />
            <input
              type="number"
              step="0.0001"
              required
              value={siteLat}
              onChange={(e) => setSiteLat(e.target.value)}
              aria-label="Latitud del sitio"
              className="min-h-11 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            />
            <input
              type="number"
              step="0.0001"
              required
              value={siteLon}
              onChange={(e) => setSiteLon(e.target.value)}
              aria-label="Longitud del sitio"
              className="min-h-11 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            />
            <input
              type="text"
              value={siteRestrictions}
              onChange={(e) => setSiteRestrictions(e.target.value)}
              placeholder="Condiciones de aceptación (opcional)"
              aria-label="Condiciones de aceptación"
              className="min-h-11 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm sm:col-span-2"
            />
            {siteFeedback ? (
              <p role="status" className="text-xs font-medium text-[var(--color-compost)] sm:col-span-2">
                {siteFeedback}
              </p>
            ) : null}
            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)] sm:col-span-2"
            >
              Registrar sitio pendiente
            </button>
          </form>
        </section>
      ) : null}

      {coverageOrgs.length > 0 ? (
        <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
          <h2 className="text-base font-bold">
            Cobertura de cooperativa por barrios de CABA
          </h2>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            Seleccioná los barrios de cobertura acordados (se guardan como{" "}
            <code>MultiPolygon</code> validado en PostGIS).
          </p>
          <form onSubmit={handleSaveCoverage} className="mt-4 space-y-4">
            <select
              value={covOrgId}
              onChange={(e) => setCovOrgId(e.target.value)}
              aria-label="Organización para cobertura"
              className="min-h-11 w-full max-w-md rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
            >
              {coverageOrgs.map((org) => (
                <option key={org.organizationId} value={org.organizationId}>
                  {org.organizationName} ({org.role})
                </option>
              ))}
            </select>

            <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <legend className="sr-only">Barrios de CABA</legend>
              {CABA_BARRIO_POLYGONS.map((barrio) => {
                const checked = selectedBarrios.includes(barrio.id);
                return (
                  <label
                    key={barrio.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs font-medium ${
                      checked
                        ? "border-[var(--color-compost)] bg-[var(--color-sage-soft)] text-[var(--color-compost)]"
                        : "border-[var(--color-border-subtle)] bg-white text-[var(--color-ink)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBarrio(barrio.id)}
                      className="h-4 w-4 accent-[var(--color-compost)]"
                    />
                    <span>{barrio.label}</span>
                  </label>
                );
              })}
            </fieldset>

            {covFeedback ? (
              <p role="status" className="text-xs font-medium text-[var(--color-compost)]">
                {covFeedback}
              </p>
            ) : null}

            <button
              type="submit"
              className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-5 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
            >
              Guardar cobertura PostGIS
            </button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
