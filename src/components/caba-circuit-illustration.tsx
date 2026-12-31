import { CABA_BARRIO_POLYGONS } from "@/lib/geo/caba-barrios";

const MIN_LON = -58.535;
const MAX_LON = -58.358;
const MIN_LAT = -34.664;
const MAX_LAT = -34.542;

const VIEW_W = 340;
const VIEW_H = 220;
const PAD = 16;

function projectPoint([lon, lat]: [number, number]): [number, number] {
  const x = PAD + ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * (VIEW_W - PAD * 2);
  const y =
    VIEW_H - PAD - ((lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * (VIEW_H - PAD * 2);
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

const PROJECTED_BARRIOS = CABA_BARRIO_POLYGONS.map((barrio) => {
  const pts = barrio.ring
    .map((pt) => projectPoint(pt).join(","))
    .join(" ");
  return {
    id: barrio.id,
    label: barrio.label,
    points: pts,
  };
});

/**
 * Ilustración editorial conceptual del circuito de orgánicos sobre barrios de CABA.
 * No representa publicaciones ni métricas reales; ilustra la grilla pública de 500 m.
 */
export function CabaCircuitIllustration() {
  const [n1x, n1y] = projectPoint([-58.47, -34.625]);
  const [n2x, n2y] = projectPoint([-58.405, -34.605]);
  const [n3x, n3y] = projectPoint([-58.45, -34.575]);

  return (
    <figure className="rounded-2xl border border-[var(--color-sage-border)] bg-[var(--color-canvas)] p-4">
      <div className="flex items-center justify-between gap-2 pb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-compost)]">
          El circuito en CABA
        </span>
        <span className="rounded-full border border-[var(--color-sage-border)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ink-muted)]">
          Grilla pública 500 m
        </span>
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label="Esquema conceptual de barrios de CABA mostrando grilla aproximada de 500 metros y el flujo entre generador, cooperativa y compostera"
        className="h-auto w-full rounded-xl border border-[var(--color-border-subtle)] bg-[#f4f0e7]"
      >
        <defs>
          <pattern
            id="recircular-grid-500"
            width="20"
            height="20"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 20 0 L 0 0 0 20"
              fill="none"
              stroke="#255C43"
              strokeOpacity="0.11"
              strokeWidth="0.75"
            />
          </pattern>
        </defs>

        <rect width={VIEW_W} height={VIEW_H} fill="url(#recircular-grid-500)" />

        {PROJECTED_BARRIOS.map((b) => (
          <polygon
            key={b.id}
            points={b.points}
            // Sin bordes: las cajas solapadas se leen como una sola silueta.
            fill={
              b.id === "caballito" || b.id === "almagro" || b.id === "chacarita"
                ? "#CFE3D6"
                : "#E0E8DF"
            }
          />
        ))}

        {/* Radio aproximado conceptual (500 m) */}
        <circle
          cx={n1x}
          cy={n1y}
          r="24"
          fill="#255C43"
          fillOpacity="0.1"
          stroke="#255C43"
          strokeOpacity="0.55"
          strokeDasharray="4 3"
          strokeWidth="1.3"
        />

        {/* Flujo conceptual: Origen -> Cooperativa -> Compostera */}
        <path
          d={`M ${n1x} ${n1y} Q ${(n1x + n2x) / 2} ${n1y - 26} ${n2x} ${n2y}`}
          fill="none"
          stroke="#255C43"
          strokeWidth="2"
          strokeDasharray="5 4"
          strokeLinecap="round"
        />
        <path
          d={`M ${n2x} ${n2y} Q ${(n2x + n3x) / 2} ${n3y - 24} ${n3x} ${n3y}`}
          fill="none"
          stroke="#A94E30"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Nodos del circuito */}
        <g>
          <circle cx={n1x} cy={n1y} r="6.5" fill="#255C43" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx={n2x} cy={n2y} r="6.5" fill="#2C5E7A" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx={n3x} cy={n3y} r="6.5" fill="#A94E30" stroke="#FFFFFF" strokeWidth="2" />
        </g>
      </svg>

      <figcaption className="mt-3 grid grid-cols-3 gap-1.5 text-[10px] sm:gap-2 sm:text-[11px]">
        <div className="rounded-lg bg-[var(--color-surface)] px-1.5 py-1.5 sm:px-2.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-compost)]">
            <span className="h-2 w-2 rounded-full bg-[var(--color-compost)]" />
            Origen
          </span>
          <p className="mt-0.5 text-[var(--color-ink-muted)]">Zona 500 m</p>
        </div>
        <div className="rounded-lg bg-[var(--color-surface)] px-1.5 py-1.5 sm:px-2.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-dry)]">
            <span className="h-2 w-2 rounded-full bg-[var(--color-dry)]" />
            Cooperativa
          </span>
          <p className="mt-0.5 text-[var(--color-ink-muted)]">Cobertura real</p>
        </div>
        <div className="rounded-lg bg-[var(--color-surface)] px-1.5 py-1.5 sm:px-2.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-terracotta)]">
            <span className="h-2 w-2 rounded-full bg-[var(--color-terracotta)]" />
            Compostera
          </span>
          <p className="mt-0.5 text-[var(--color-ink-muted)]">Cupo y balanza</p>
        </div>
      </figcaption>
    </figure>
  );
}
