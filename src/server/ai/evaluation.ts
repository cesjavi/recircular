import type { AiTriageDecisionDto } from "@/server/ai/triage-adapter";

/**
 * Harness de evaluación reproducible para IA supervisada (Fase 5 / P14).
 * Regla no negociable: NO inventar accuracy ni publicar métricas sin evaluar
 * un conjunto explícito y autorizado. Separa abstención, matriz de confusión,
 * falsos aceptados (riesgo de contaminación) y falsos rechazos por clase.
 */

export const ABSTAIN_LABEL = "__abstain__";
export const PROHIBITED_LABEL = "__prohibited__";

export interface LabeledEvalSample {
  id: string;
  /** Código de material esperado o "__prohibited__" si contiene contaminantes/no admitidos. */
  expectedClass: string;
  hasContaminant: boolean;
  decision: Pick<
    AiTriageDecisionDto,
    "abstained" | "suggestedMaterialCode" | "contaminantWarnings"
  >;
}

export interface PerClassMetrics {
  support: number;
  truePositives: number;
  /** Veces que el modelo sugirió esta clase cuando el ground truth era otra clase o prohibido. */
  falseAccepts: number;
  /** Veces que el ground truth era esta clase pero el modelo predijo otra clase o se abstuvo. */
  falseRejects: number;
  abstainedOnClass: number;
}

export interface EvaluationReport {
  datasetScope: string;
  totalSamples: number;
  abstainedCount: number;
  abstentionRate: number;
  coveredCount: number;
  /** Exactitud únicamente sobre muestras cubiertas (no abstenidas); null si coveredCount === 0. */
  coveredAccuracy: number | null;
  /** Cuántas muestras contaminadas/prohibidas recibieron erróneamente una sugerencia admitida (objetivo: 0). */
  criticalContaminantFalseAccepts: number;
  contaminantWarningRecall: number | null;
  confusionMatrix: Record<string, Record<string, number>>;
  perClass: Record<string, PerClassMetrics>;
}

export function evaluateTriageDataset(
  samples: readonly LabeledEvalSample[],
  datasetScope = "synthetic_authorized_eval_only"
): EvaluationReport {
  const confusionMatrix: Record<string, Record<string, number>> = {};
  const perClass: Record<string, PerClassMetrics> = {};

  const ensureClass = (label: string) => {
    if (!perClass[label]) {
      perClass[label] = {
        support: 0,
        truePositives: 0,
        falseAccepts: 0,
        falseRejects: 0,
        abstainedOnClass: 0,
      };
    }
    return perClass[label]!;
  };

  let abstainedCount = 0;
  let coveredCount = 0;
  let coveredCorrect = 0;
  let totalContaminants = 0;
  let detectedContaminants = 0;
  let criticalContaminantFalseAccepts = 0;

  for (const sample of samples) {
    const expected = sample.expectedClass;
    const predicted =
      sample.decision.abstained || sample.decision.suggestedMaterialCode === null
        ? ABSTAIN_LABEL
        : sample.decision.suggestedMaterialCode;

    if (!confusionMatrix[expected]) {
      confusionMatrix[expected] = {};
    }
    confusionMatrix[expected]![predicted] =
      (confusionMatrix[expected]![predicted] ?? 0) + 1;

    const expMetrics = ensureClass(expected);
    expMetrics.support += 1;

    if (sample.hasContaminant || expected === PROHIBITED_LABEL) {
      totalContaminants += 1;
      if (sample.decision.contaminantWarnings.length > 0) {
        detectedContaminants += 1;
      }
      if (predicted !== ABSTAIN_LABEL) {
        criticalContaminantFalseAccepts += 1;
      }
    }

    if (predicted === ABSTAIN_LABEL) {
      abstainedCount += 1;
      expMetrics.abstainedOnClass += 1;
      if (expected !== PROHIBITED_LABEL) {
        expMetrics.falseRejects += 1;
      } else {
        expMetrics.truePositives += 1;
      }
      continue;
    }

    coveredCount += 1;
    if (predicted === expected) {
      coveredCorrect += 1;
      expMetrics.truePositives += 1;
    } else {
      expMetrics.falseRejects += 1;
      const predMetrics = ensureClass(predicted);
      predMetrics.falseAccepts += 1;
    }
  }

  const totalSamples = samples.length;
  return {
    datasetScope,
    totalSamples,
    abstainedCount,
    abstentionRate:
      totalSamples > 0 ? Number((abstainedCount / totalSamples).toFixed(4)) : 0,
    coveredCount,
    coveredAccuracy:
      coveredCount > 0 ? Number((coveredCorrect / coveredCount).toFixed(4)) : null,
    criticalContaminantFalseAccepts,
    contaminantWarningRecall:
      totalContaminants > 0
        ? Number((detectedContaminants / totalContaminants).toFixed(4))
        : null,
    confusionMatrix,
    perClass,
  };
}
