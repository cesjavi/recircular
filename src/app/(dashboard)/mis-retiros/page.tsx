import type { Metadata } from "next";
import { SectionSubNav } from "@/components/ui/primitives";
import { PickupsWorkspace } from "@/features/pickups/pickups-workspace";

export const metadata: Metadata = {
  title: "Mis retiros",
  description:
    "Seguimiento de reservas, retiros en calle en 1–2 toques y recepciones en compostera con trazabilidad transaccional.",
};

export default function PickupsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Mis retiros
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Seguimiento operativo de reservas confirmadas, puntos de encuentro temporales y registro
            de retiro en calle separando peso estimado de peso medido.
          </p>
        </div>

        <SectionSubNav
          label="Secciones operativas de retiros"
          items={[
            { href: "/mis-retiros", label: "Mis retiros", active: true },
            { href: "/rutas", label: "Rutas y recurrencias", active: false },
            { href: "/impacto", label: "Trazabilidad e impacto", active: false },
          ]}
        />
      </header>

      <PickupsWorkspace />
    </div>
  );
}
