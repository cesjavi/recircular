import type { Metadata } from "next";
import { MapDirectoryShell } from "@/features/map/map-directory-shell";
import { parsePublicEnv } from "@/lib/env/public";

export const metadata: Metadata = {
  title: "Mapa y lista",
  description:
    "Exploración accesible de oportunidades de orgánicos separados en origen y sitios receptores en CABA con ubicación aproximada.",
};

export default function MapPage() {
  const publicEnv = parsePublicEnv();

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Mapa y listado en CABA
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Consultá publicaciones vigentes con búsqueda espacial aproximada (grilla de 500 m),
          filtros por corriente y alternativa completa en lista navegable por teclado.
        </p>
      </header>

      <MapDirectoryShell mapStyleUrl={publicEnv.NEXT_PUBLIC_MAP_STYLE_URL} />
    </div>
  );
}
