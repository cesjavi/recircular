/** Redondeo a 3 decimales, la precisión de los pesos `numeric(12,3)`. */
export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
