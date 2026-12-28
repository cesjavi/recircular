import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Publicar",
  description:
    "Publicación de orgánicos separados en origen en CABA con control de privacidad y reglas de higiene.",
};

const CIRCUITS = [
  {
    name: "Orgánicos separados en origen",
    badge: "Prioritario · Piloto CABA",
    description:
      "Restos vegetales limpios, borra de café, yerba y hojas secas con peso estimado y ventana de retiro.",
    primary: true,
  },
  {
    name: "Reciclables secos",
    badge: "Post-piloto orgánico",
    description:
      "Papel, cartón, plástico, vidrio y metales limpios y secos según aceptación de organizaciones receptoras.",
    primary: false,
  },
  {
    name: "Reutilización de objetos",
    badge: "Post-piloto · Sin garantía de retiro",
    description:
      "Reporte con vencimiento corto y advertencias de seguridad; prohibidos materiales peligrosos o datos personales visibles.",
    primary: false,
  },
];

export default function PublishPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Publicar material</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Publicá materiales recuperables separados en origen. La dirección exacta y las notas de
          retiro se guardan de forma privada y solo se comparten con quienes intervienen en un
          retiro autorizado.
        </p>
      </header>

      <section
        aria-labelledby="circuits-heading"
        className="grid gap-4 md:grid-cols-3"
      >
        <h2 id="circuits-heading" className="sr-only">
          Circuitos de publicación
        </h2>
        {CIRCUITS.map((circuit) => (
          <article
            key={circuit.name}
            className={`rounded-2xl border p-5 ${
              circuit.primary
                ? "border-[var(--color-compost)] bg-[var(--color-surface)]"
                : "border-[var(--color-border-subtle)] bg-[var(--color-surface)]/80"
            }`}
          >
            <span
              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                circuit.primary
                  ? "bg-[var(--color-sage-soft)] text-[var(--color-compost)]"
                  : "bg-[var(--color-surface-soft)] text-[var(--color-ink-muted)]"
              }`}
            >
              {circuit.badge}
            </span>
            <h3 className="mt-3 text-base font-bold text-[var(--color-ink)]">{circuit.name}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink-muted)]">
              {circuit.description}
            </p>
          </article>
        ))}
      </section>

      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6">
        <h2 className="text-lg font-bold">Formulario habilitado en P03–P04</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Para crear borradores, subir fotos privadas sin metadatos EXIF y derivar la ubicación
          pública en servidor primero se conectarán el esquema Supabase/PostGIS (P02), la sesión
          autenticada (P03) y el catálogo de materiales (P04).
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/perfil"
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
          >
            Revisar roles y acceso
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-border-subtle)] px-4 py-2 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
          >
            Ver reglas de orgánicos
          </Link>
        </div>
      </section>
    </div>
  );
}
