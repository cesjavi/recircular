import type { Metadata } from "next";
import { SectionSubNav } from "@/components/ui/primitives";
import { ImpactDashboard } from "@/features/impact/impact-dashboard";

export const metadata: Metadata = {
  title: "Trazabilidad e impacto",
  description:
    "Indicadores verificables de kg publicados estimados, retirados, aceptados y rechazados sin doble conteo ni estimaciones de CO₂ sin metodología.",
};

export default function ImpactPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Trazabilidad e indicadores
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Separación estricta entre peso estimado en origen, peso retirado en calle y peso
            aceptado/rechazado medido en compostera, con denominadores visibles y sin doble conteo.
          </p>
        </div>

        <SectionSubNav
          label="Secciones operativas de retiros"
          items={[
            { href: "/mis-retiros", label: "Mis retiros", active: false },
            { href: "/rutas", label: "Rutas y recurrencias", active: false },
            { href: "/impacto", label: "Trazabilidad e impacto", active: true },
          ]}
        />
      </header>

      <ImpactDashboard />
    </div>
  );
}
