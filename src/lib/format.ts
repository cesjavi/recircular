const BUENOS_AIRES = "America/Argentina/Buenos_Aires";

/** Fecha y hora en horario de Buenos Aires; "—" si no hay valor. */
export function formatDateTimeBa(
  iso: string | null,
  options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }
): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-AR", {
    ...options,
    timeZone: BUENOS_AIRES,
  }).format(date);
}

/** Distancia redondeada de la búsqueda pública. 0 es un valor válido. */
export function formatApproxDistance(meters?: number | null): string {
  if (meters === null || meters === undefined) return "Distancia aproximada";
  if (meters < 100) return "a menos de 100 m";
  if (meters >= 1000) return `~${(meters / 1000).toFixed(1)} km aprox.`;
  return `~${meters} m aprox.`;
}
