import type { Metadata } from "next";
import { SectionSubNav } from "@/components/ui/primitives";
import { RoutesWorkspace } from "@/features/routes/routes-workspace";

export const metadata: Metadata = {
  title: "Rutas y recurrencias",
  description:
    "Coordinación cooperativa de retiros recurrentes y recorridos con orden manual, heurística opcional y confirmación explícita de disponibilidad.",
};

export default function RoutesPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Rutas y recurrencias cooperativas
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Armá recorridos respetando capacidad de carga (kg), ventanas
            horarias locales y confirmación explícita de disponibilidad del
            recuperador asignado.
          </p>
        </div>

        <SectionSubNav
          label="Secciones operativas de retiros"
          items={[
            { href: "/mis-retiros", label: "Mis retiros", active: false },
            { href: "/rutas", label: "Rutas y recurrencias", active: true },
            { href: "/impacto", label: "Trazabilidad e impacto", active: false },
          ]}
        />
      </header>

      <RoutesWorkspace />
    </div>
  );
}
