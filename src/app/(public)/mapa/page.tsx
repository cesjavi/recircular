import type { Metadata } from "next";
import { MapDirectoryShell } from "@/features/map/map-directory-shell";

export const metadata: Metadata = {
  title: "Mapa y lista",
  description:
    "Exploración accesible de oportunidades de orgánicos separados en origen y sitios receptores en CABA con ubicación aproximada.",
};

export default function MapPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Mapa y listado en CABA</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Consultá publicaciones vigentes y puntos de recepción verificados con ubicación aproximada
          y alternativa completa en lista navegable por teclado.
        </p>
      </header>

      <MapDirectoryShell />
    </div>
  );
}
