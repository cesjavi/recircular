import Link from "next/link";
import { BanIcon, CheckCircleIcon, ShieldIcon } from "@/components/icons";

const ACCEPTED_ORGANICS = [
  "Restos vegetales crudos (frutas, verduras, cáscaras limpias)",
  "Borra de café sin filtros sintéticos ni cápsulas",
  "Yerba mate usada y saquitos compostables sin grampas",
  "Hojas secas y restos de poda fina según reglas de cada sitio",
];

const EXCLUDED_MATERIALS = [
  "Orgánicos mezclados con basura común o recuperados de contenedores",
  "Carne, pescado, huesos, lácteos y aceites",
  "Residuos sanitarios, pañales, excrementos de mascotas",
  "Químicos, pintura, pilas o materiales peligrosos",
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Separación limpia en origen",
    detail:
      "Vecinos, verdulerías y cafeterías publican orgánicos aptos con peso estimado y ventana de retiro.",
  },
  {
    step: "02",
    title: "Cooperativa y sitio verificados",
    detail:
      "El matching cruza material aceptado, cobertura por barrio en CABA y cupo real de compostera.",
  },
  {
    step: "03",
    title: "Retiro seguro y privado",
    detail:
      "Solo las partes autorizadas reciben el punto exacto de encuentro durante el retiro asignado.",
  },
  {
    step: "04",
    title: "Recepción y trazabilidad real",
    detail:
      "La compostera registra peso medido, aceptado y rechazado por separado, sin doble conteo.",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-8 sm:space-y-10">
      <section
        aria-labelledby="hero-heading"
        className="rounded-2xl border border-[var(--color-sage-border)] bg-[var(--color-surface)] p-5 shadow-xs sm:p-8"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-[var(--color-sage-soft)] px-3 py-1 text-xs font-semibold text-[var(--color-compost)]">
            Prioridad: orgánicos separados en origen
          </span>
          <span className="inline-flex items-center rounded-full bg-[var(--color-surface-soft)] px-3 py-1 text-xs font-medium text-[var(--color-ink-muted)]">
            Piloto CABA · Etapa de fundaciones
          </span>
        </div>

        <h1
          id="hero-heading"
          className="mt-4 max-w-2xl text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-4xl"
        >
          Evitá que los orgánicos limpios lleguen a la basura mezclada.
        </h1>

        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[var(--color-ink-muted)]">
          ReCircular coordina comercios, hogares, cooperativas de recuperadores y composteras
          verificadas en la Ciudad Autónoma de Buenos Aires, con privacidad de domicilios y
          capacidad real controlada.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link
            href="/mapa"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-compost)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-compost-hover)]"
          >
            Explorar mapa y lista
          </Link>
          <Link
            href="/publicar"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--color-compost)] bg-transparent px-5 py-2.5 text-sm font-semibold text-[var(--color-compost)] transition-colors hover:bg-[var(--color-sage-soft)]"
          >
            Ver cómo publicar orgánicos
          </Link>
        </div>

        <aside
          aria-label="Estado actual del piloto"
          className="mt-6 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-4 text-sm text-[var(--color-ink-muted)]"
        >
          <p className="font-semibold text-[var(--color-ink)]">
            Sin datos simulados presentados como reales
          </p>
          <p className="mt-1">
            Esta versión corresponde a la base de interfaz y arquitectura (Fase 1 · P01). Las
            publicaciones, cooperativas, composteras y métricas aparecerán únicamente cuando se
            conecte la base verificada y se acuerde el piloto operativo en CABA.
          </p>
        </aside>
      </section>

      <section aria-labelledby="how-heading" className="space-y-4">
        <div>
          <h2 id="how-heading" className="text-xl font-bold tracking-tight">
            Cómo funciona el circuito de orgánicos
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Coordinación transaccional entre generador, cooperativa verificada y sitio receptor.
          </p>
        </div>

        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => (
            <li
              key={item.step}
              className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--color-sage-soft)] text-xs font-bold text-[var(--color-compost)]">
                {item.step}
              </span>
              <h3 className="mt-3 text-base font-semibold text-[var(--color-ink)]">
                {item.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                {item.detail}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="rules-heading" className="space-y-4">
        <div>
          <h2 id="rules-heading" className="text-xl font-bold tracking-tight">
            Reglas de separación en origen (Piloto CABA)
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            La calidad del compost comienza antes del retiro. Cada sitio receptor define además sus
            reglas y cupos vigentes.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-2xl border border-[var(--color-sage-border)] bg-[var(--color-surface)] p-5">
            <h3 className="flex items-center gap-2 text-base font-bold text-[var(--color-compost)]">
              <CheckCircleIcon className="h-5 w-5 shrink-0" />
              Orgánicos admitidos inicialmente
            </h3>
            <ul className="mt-3 space-y-2.5 text-sm text-[var(--color-ink)]">
              {ACCEPTED_ORGANICS.map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--color-compost)]"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </article>

          <article className="rounded-2xl border border-rose-200 bg-[var(--color-surface)] p-5">
            <h3 className="flex items-center gap-2 text-base font-bold text-[var(--color-terracotta)]">
              <BanIcon className="h-5 w-5 shrink-0" />
              Excluidos del circuito piloto
            </h3>
            <ul className="mt-3 space-y-2.5 text-sm text-[var(--color-ink)]">
              {EXCLUDED_MATERIALS.map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--color-terracotta)]"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </section>

      <section
        aria-labelledby="principles-heading"
        className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <ShieldIcon className="mt-0.5 h-6 w-6 shrink-0 text-[var(--color-compost)]" />
          <div className="space-y-2">
            <h2 id="principles-heading" className="text-lg font-bold">
              Privacidad, seguridad y trabajo respetuoso
            </h2>
            <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
              Las vistas públicas solo muestran ubicaciones aproximadas mediante grilla de 500 m,
              las fotografías se sanean eliminando metadatos EXIF y ninguna organización no
              verificada puede aceptar retiros de orgánicos. ReCircular no reemplaza circuitos
              existentes ni estima reducciones de CO₂ sin metodología verificada.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
