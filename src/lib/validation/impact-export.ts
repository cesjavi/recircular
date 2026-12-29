import {
  escapeCsvCell,
  type CompostMassBalanceDto,
} from "@/lib/validation/compost-batches";
import type { ImpactMetricsDto } from "@/lib/validation/receptions";

export interface InstitutionalImpactReport {
  generatedAt: string;
  scope: {
    orgId: string | null;
    from: string | null;
    to: string | null;
  };
  co2AvoidedKg: null;
  co2MethodologyStatus: "not_validated_omitted";
  co2Note: string;
  metrics: ImpactMetricsDto;
  compostMassBalance: CompostMassBalanceDto | null;
}

export function buildAggregatedImpactCsv(
  report: InstitutionalImpactReport
): string {
  const m = report.metrics;
  const b = report.compostMassBalance;

  const rows: Array<[string, string | number | null, string]> = [
    ["generated_at_utc", report.generatedAt, "Marca temporal de exportación"],
    ["listings_published_count", m.counts.publishedListings, "Publicaciones en el período"],
    ["published_estimated_kg", m.weightsKg.publishedEstimatedKg, "Peso estimado por generadores (no medido)"],
    ["pickups_collected_count", m.counts.pickupsCollected, "Retiros efectuados"],
    ["collected_measured_kg", m.weightsKg.collectedMeasuredKg, "Peso medido en balanza al retirar"],
    ["collected_estimated_kg", m.weightsKg.collectedEstimatedKg, "Peso estimado en calle al retirar"],
    ["receptions_recorded_count", m.counts.receptionsRecorded, "Recepciones registradas en compostera (conteo único)"],
    ["accepted_measured_kg", m.weightsKg.acceptedMeasuredKg, "Kg orgánicos aceptados medidos en compostera"],
    ["rejected_measured_kg", m.weightsKg.rejectedMeasuredKg, "Kg rechazados medidos (nunca ocultos)"],
    ["pickup_completion_rate", m.pickupRate.rate, `${m.pickupRate.numerator}/${m.pickupRate.denominator} (retirados/publicados)`],
    ["rejection_rate_by_weight", m.rejectionRate.rate, `${m.rejectionRate.numeratorKg}/${m.rejectionRate.denominatorKg} kg`],
    ["compost_produced_output_kg", b ? b.compostProducedKg : null, "Kg de compost terminado medido (separado de orgánicos aceptados)"],
    ["compost_distributed_kg", b ? b.compostDistributedKg : null, "Kg de compost distribuido"],
    ["co2_avoided_kg", null, report.co2Note],
  ];

  const header = "metric,value,methodology_note";
  const body = rows
    .map(([k, v, note]) => [k, v ?? "", note].map(escapeCsvCell).join(","))
    .join("\r\n");

  return `${header}\r\n${body}`;
}
