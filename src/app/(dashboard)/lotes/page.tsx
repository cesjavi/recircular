import type { Metadata } from "next";
import { SectionSubNav } from "@/components/ui/primitives";
import { CompostBatchesWorkspace } from "@/features/compost/batches-workspace";

export const metadata: Metadata = {
  title: "Lotes de compost y trazabilidad",
  description:
    "Panel de operador para trazabilidad origen-recepción-lote-destino, balance de masa y exportación autorizada sin automatizar decisiones sanitarias.",
};

export default function CompostBatchesPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Lotes de compost y balance de masa
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Trazabilidad completa desde recepciones aceptadas hasta compost
            terminado y distribuido, manteniendo siempre separados los kg
            orgánicos ingresados de los kg de compost producido.
          </p>
        </div>

        <SectionSubNav
          label="Secciones de compostaje"
          items={[
            { href: "/composteras", label: "Composteras y cobertura", active: false },
            { href: "/lotes", label: "Lotes y balance de masa", active: true },
          ]}
        />
      </header>

      <CompostBatchesWorkspace />
    </div>
  );
}
