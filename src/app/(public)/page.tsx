import Link from "next/link";
import { CabaCircuitIllustration } from "@/components/caba-circuit-illustration";
import {
  ArrowRightIcon,
  BanIcon,
  CheckCircleIcon,
  MapPinIcon,
  ScaleIcon,
  ShieldIcon,
  StreamIcon,
} from "@/components/icons";

const ACCEPTED_CHIPS = [
  "Frutas y verduras crudas",
  "Borra de café limpia",
  "Yerba mate escurrida",
  "Saquitos sin grampas",
  "Hojas secas y poda fina",
];

const ACCEPTED_ORGANICS = [
  "Restos vegetales crudos (frutas, verduras, cáscaras limpias)",
  "Borra de café sin filtros sintéticos ni cápsulas",
  "Yerba mate usada y saquitos compostables sin grampas",
  "Hojas secas y restos de poda fina según reglas de cada sitio",
];

const EXCLUDED_CHIPS = [
  "Basura mezclada",
  "Carnes y huesos",
  "Lácteos y aceites",
  "Residuos sanitarios",
  "Químicos o pilas",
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
      "Vecinos, verdulerías y cafeterías publican orgánicos aptos con peso estimado y ventana horaria.",
    icon: "organic" as const,
  },
  {
    step: "02",
    title: "Cooperativa y cupo verificados",
    detail:
      "El sistema cruza material aceptado, cobertura por barrio en CABA y cupo real de compostera.",
    icon: "shield" as const,
  },
  {
    step: "03",
    title: "Retiro seguro y privado",
    detail:
      "Solo las partes autorizadas ven el punto exacto de encuentro durante la ventana asignada.",
    icon: "pin" as const,
  },
  {
    step: "04",
    title: "Recepción y balance real",
    detail:
      "La compostera registra peso medido, aceptado y rechazado por separado, sin doble conteo.",
    icon: "scale" as const,
  },
];

const QUICK_ROLES = [
  {
    eyebrow: "Generadores",
    title: "Vecinos, cafeterías y verdulerías",
    description:
      "Publicá orgánicos separados en origen en menos de 2 minutos con dirección resguardada.",
    href: "/publicar",
    cta: "Publicar material",
  },
  {
    eyebrow: "Cooperativas",
    title: "Recuperadores y recorridos",
    description:
      "Consultá oportunidades por zona, reservá cupo y organizá rutas respetando capacidad.",
    href: "/mapa",
    cta: "Explorar mapa",
  },
  {
    eyebrow: "Sitios receptores",
    title: "Composteras y huertas urbanas",
    description:
      "Definí reglas de material, administrá cupos en kg y registrá lotes con balance de masa trazable.",
    href: "/composteras",
    cta: "Ver composteras y lotes",
  },
];

function StepIcon({ kind }: { kind: (typeof WORKFLOW_STEPS)[number]["icon"] }) {
  switch (kind) {
    case "organic":
      return <StreamIcon stream="organic" className="h-5 w-5" />;
    case "shield":
      return <ShieldIcon className="h-5 w-5" />;
    case "pin":
      return <MapPinIcon className="h-5 w-5" />;
    case "scale":
      return <ScaleIcon className="h-5 w-5" />;
  }
}

export default function HomePage() {
  return (
    <div className="space-y-10 sm:space-y-12">
      <section
        aria-labelledby="hero-heading"
        className="hero-surface rounded-3xl border border-[var(--color-sage-border)] p-5 sm:p-8 lg:p-10"
      >
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] px-3 py-1 text-xs font-semibold text-[var(--color-compost)]">
                <StreamIcon stream="organic" className="h-3.5 w-3.5" />
                Prioridad: orgánicos separados en origen
              </span>
              <span className="inline-flex items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] px-3 py-1 text-xs font-medium text-[var(--color-ink-muted)]">
                Piloto CABA · Trazabilidad verificable
              </span>
            </div>

            <h1
              id="hero-heading"
              className="text-3xl font-bold leading-[1.15] tracking-tight text-[var(--color-ink)] sm:text-4xl lg:text-[2.75rem]"
            >
              Evitá que los orgánicos limpios lleguen a la basura mezclada.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[var(--color-ink-muted)]">
              ReCircular coordina comercios, hogares, cooperativas de recuperadores y composteras
              verificadas en la Ciudad Autónoma de Buenos Aires, con privacidad de domicilios y
              capacidad real controlada en cada etapa.
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row">
              <Link
                href="/mapa"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--color-compost)] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--color-compost-hover)]"
              >
                <span>Explorar mapa y lista</span>
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <Link
                href="/publicar"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--color-compost)] bg-[var(--color-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--color-compost)] transition-colors hover:bg-[var(--color-sage-soft)]"
              >
                Publicar orgánicos
              </Link>
            </div>

            <aside
              aria-label="Compromiso de datos verificables"
              className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)]/90 p-3.5 text-xs leading-relaxed text-[var(--color-ink-muted)]"
            >
              <span className="font-semibold text-[var(--color-ink)]">
                Sin datos simulados presentados como reales:
              </span>{" "}
              las publicaciones, cooperativas, composteras y métricas solo aparecen cuando provienen
              de organizaciones verificadas y recepciones registradas en el piloto operativo de CABA.
            </aside>
          </div>

          <div className="lg:col-span-5">
            <CabaCircuitIllustration />
          </div>
        </div>
      </section>

      <section aria-labelledby="roles-quick-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="roles-quick-heading" className="text-xl font-bold tracking-tight sm:text-2xl">
              Elegí tu punto de entrada
            </h2>
            <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
              Cada actor opera con permisos verificados y herramientas adaptadas a su rol.
            </p>
          </div>
          <Link
            href="/impacto"
            className="text-xs font-semibold text-[var(--color-compost)] underline underline-offset-4 hover:text-[var(--color-compost-hover)]"
          >
            Ver indicadores de trazabilidad →
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {QUICK_ROLES.map((item) => (
            <article
              key={item.eyebrow}
              className="card-interactive flex flex-col justify-between rounded-2xl p-5"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-compost)]">
                  {item.eyebrow}
                </p>
                <h3 className="mt-1.5 text-base font-bold text-[var(--color-ink)]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                  {item.description}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-[var(--color-border-subtle)]">
                <Link
                  href={item.href}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-compost)] hover:text-[var(--color-compost-hover)]"
                >
                  <span>{item.cta}</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="how-heading" className="space-y-5">
        <div>
          <h2 id="how-heading" className="text-xl font-bold tracking-tight sm:text-2xl">
            Cómo funciona el circuito de orgánicos
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            Coordinación transaccional entre generador, cooperativa verificada y sitio receptor.
          </p>
        </div>

        <ol className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item, idx) => (
            <li
              key={item.step}
              className="card-surface relative flex flex-col rounded-2xl p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-sage-soft)] text-[var(--color-compost)]">
                  <StepIcon kind={item.icon} />
                </span>
                <span className="font-display text-sm font-bold tabular-nums text-[var(--color-ink-muted)]">
                  {item.step}
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-[var(--color-ink)]">
                {item.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                {item.detail}
              </p>
              {idx < WORKFLOW_STEPS.length - 1 ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none hidden lg:block absolute -right-2.5 top-9 z-10 h-2 w-2 rotate-45 border-t-2 border-r-2 border-[var(--color-sage-border)]"
                />
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="rules-heading" className="space-y-4">
        <div>
          <h2 id="rules-heading" className="text-xl font-bold tracking-tight sm:text-2xl">
            Guía rápida de separación en origen (Piloto CABA)
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            La calidad del compost comienza antes del retiro. Cada sitio receptor define además sus
            reglas y cupos vigentes.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <article className="card-surface rounded-2xl border-[var(--color-sage-border)] p-5 sm:p-6">
            <h3 className="flex items-center gap-2 text-base font-bold text-[var(--color-compost)]">
              <CheckCircleIcon className="h-5 w-5 shrink-0" />
              Orgánicos admitidos inicialmente
            </h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {ACCEPTED_CHIPS.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-compost)]"
                >
                  {chip}
                </span>
              ))}
            </div>
            <ul className="mt-4 space-y-2.5 border-t border-[var(--color-border-subtle)] pt-4 text-sm text-[var(--color-ink)]">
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

          <article className="card-surface rounded-2xl border-[var(--color-terracotta-border)] p-5 sm:p-6">
            <h3 className="flex items-center gap-2 text-base font-bold text-[var(--color-terracotta)]">
              <BanIcon className="h-5 w-5 shrink-0" />
              Excluidos del circuito piloto
            </h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {EXCLUDED_CHIPS.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-[var(--color-terracotta-border)] bg-[var(--color-terracotta-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-terracotta)]"
                >
                  {chip}
                </span>
              ))}
            </div>
            <ul className="mt-4 space-y-2.5 border-t border-[var(--color-border-subtle)] pt-4 text-sm text-[var(--color-ink)]">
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
        className="card-surface rounded-2xl border-[var(--color-sage-border)] bg-[var(--color-sage-soft)]/50 p-5 sm:p-6"
      >
        <div className="flex items-start gap-3.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-surface)] text-[var(--color-compost)] shadow-2xs">
            <ShieldIcon className="h-5 w-5" />
          </span>
          <div className="space-y-1.5">
            <h2 id="principles-heading" className="text-lg font-bold text-[var(--color-ink)]">
              Privacidad, seguridad y trabajo respetuoso
            </h2>
            <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
              Las vistas públicas solo muestran ubicaciones aproximadas mediante grilla de 500 m,
              a las fotografías se les quitan los datos ocultos (como la ubicación) y ninguna organización no
              verificada puede aceptar retiros de orgánicos. ReCircular no reemplaza circuitos
              existentes ni estima reducciones de CO₂ sin metodología verificada.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
