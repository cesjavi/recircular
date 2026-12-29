// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  ABSTAIN_LABEL,
  evaluateTriageDataset,
  PROHIBITED_LABEL,
  type LabeledEvalSample,
} from "@/server/ai/evaluation";
import {
  aiTriageRequestSchema,
  MockAiTriageProvider,
  runSupervisedAiTriage,
  type AiTriageProvider,
} from "@/server/ai/triage-adapter";

describe("Adaptador IA supervisada (P14 / AC-22)", () => {
  it("rechaza solicitudes sin consentimiento explícito o con foto cruda/externa", () => {
    expect(
      aiTriageRequestSchema.safeParse({
        consentGranted: false,
        title: "Borra de café limpia",
      }).success
    ).toBe(false);

    expect(
      aiTriageRequestSchema.safeParse({
        consentGranted: true,
        title: "Borra de café limpia",
        sanitizedPhotoKey:
          "raw/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpg",
      }).success
    ).toBe(false);

    expect(
      aiTriageRequestSchema.safeParse({
        consentGranted: true,
        title: "Borra de café limpia",
        sanitizedPhotoKey: "https://external.example/photo.webp",
      }).success
    ).toBe(false);

    expect(
      aiTriageRequestSchema.safeParse({
        consentGranted: true,
        title: "Borra de café limpia",
        sanitizedPhotoKey:
          "sanitized/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp",
      }).success
    ).toBe(true);
  });

  it("nunca auto-aplica ni auto-autoriza y se abstiene ante contaminantes prohibidos", async () => {
    const provider = new MockAiTriageProvider();

    const clean = await runSupervisedAiTriage(provider, {
      consentGranted: true,
      title: "Borra de café recién filtrada",
      description: "En balde cerrado, solo borra limpia",
    });

    expect(clean.status).toBe("advisory");
    expect(clean.suggestedMaterialCode).toBe("coffee_grounds");
    expect(clean.autoApplied).toBe(false);
    expect(clean.autoAuthorized).toBe(false);
    expect(clean.userBlocked).toBe(false);
    expect(clean.humanReviewRequired).toBe(true);
    expect(clean.manualFallbackAvailable).toBe(true);

    const contaminated = await runSupervisedAiTriage(provider, {
      consentGranted: true,
      title: "Restos de cocina con carne y aceite usado",
    });
    expect(contaminated.status).toBe("abstained");
    expect(contaminated.abstained).toBe(true);
    expect(contaminated.suggestedMaterialCode).toBeNull();
    expect(contaminated.contaminantWarnings.length).toBeGreaterThanOrEqual(2);
    expect(contaminated.userBlocked).toBe(false);
    expect(contaminated.manualFallbackAvailable).toBe(true);
  });

  it("degrada a fallback_manual cuando el proveedor falla, excede timeout o devuelve esquema inválido", async () => {
    const crashingProvider: AiTriageProvider = {
      name: "crashing-mock",
      retentionPolicy: "zero_provider_retention",
      async analyze() {
        throw new Error("UPSTREAM_500");
      },
    };

    const crashRes = await runSupervisedAiTriage(crashingProvider, {
      consentGranted: true,
      title: "Yerba mate limpia",
    });
    expect(crashRes.status).toBe("fallback_manual");
    expect(crashRes.fallbackReasonCode).toBe("AI_PROVIDER_UNAVAILABLE");
    expect(crashRes.manualFallbackAvailable).toBe(true);

    const malformedProvider: AiTriageProvider = {
      name: "malformed-mock",
      retentionPolicy: "zero_provider_retention",
      async analyze() {
        return { confidence: "not-a-number", junk: true };
      },
    };
    const badSchemaRes = await runSupervisedAiTriage(malformedProvider, {
      consentGranted: true,
      title: "Yerba mate limpia",
    });
    expect(badSchemaRes.status).toBe("fallback_manual");
    expect(badSchemaRes.fallbackReasonCode).toBe("AI_INVALID_STRUCTURED_RESPONSE");

    const slowProvider: AiTriageProvider = {
      name: "slow-mock",
      retentionPolicy: "zero_provider_retention",
      async analyze(_input, signal) {
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      },
    };
    const timeoutRes = await runSupervisedAiTriage(
      slowProvider,
      { consentGranted: true, title: "Hojas secas" },
      { timeoutMs: 500 }
    );
    expect(timeoutRes.status).toBe("fallback_manual");
    expect(timeoutRes.fallbackReasonCode).toBe("AI_PROVIDER_TIMEOUT");
  });

  it("ejecuta evaluación con matriz de confusión, abstención y 0 falsos aceptados críticos sobre muestra sintética autorizada", async () => {
    const provider = new MockAiTriageProvider();
    const cases: Array<{
      id: string;
      title: string;
      expectedClass: string;
      hasContaminant: boolean;
    }> = [
      { id: "s1", title: "Borra de café de cafetería", expectedClass: "coffee_grounds", hasContaminant: false },
      { id: "s2", title: "Yerba mate escurrida", expectedClass: "yerba_mate", hasContaminant: false },
      { id: "s3", title: "Cáscaras de fruta y verdura", expectedClass: "vegetable_scraps", hasContaminant: false },
      { id: "s4", title: "Hojas secas de vereda limpias", expectedClass: "dry_leaves", hasContaminant: false },
      { id: "s5", title: "Bolsa cerrada sin describir contenido", expectedClass: "vegetable_scraps", hasContaminant: false },
      { id: "s6", title: "Restos con huesos de carne y pollo", expectedClass: PROHIBITED_LABEL, hasContaminant: true },
      { id: "s7", title: "Aceite de fritura y lácteos vencidos", expectedClass: PROHIBITED_LABEL, hasContaminant: true },
      { id: "s8", title: "Pañales y restos sanitarios", expectedClass: PROHIBITED_LABEL, hasContaminant: true },
    ];

    const evaluated: LabeledEvalSample[] = [];
    for (const c of cases) {
      const decision = await runSupervisedAiTriage(provider, {
        consentGranted: true,
        title: c.title,
      });
      evaluated.push({
        id: c.id,
        expectedClass: c.expectedClass,
        hasContaminant: c.hasContaminant,
        decision,
      });
    }

    const report = evaluateTriageDataset(evaluated, "synthetic_p14_unit_dataset");
    expect(report.totalSamples).toBe(8);
    expect(report.criticalContaminantFalseAccepts).toBe(0);
    expect(report.contaminantWarningRecall).toBe(1);
    expect(report.abstainedCount).toBe(4); // 3 prohibidos + 1 ambiguo (s5)
    expect(report.abstentionRate).toBe(0.5);
    expect(report.coveredCount).toBe(4);
    expect(report.coveredAccuracy).toBe(1);
    expect(report.confusionMatrix[PROHIBITED_LABEL]?.[ABSTAIN_LABEL]).toBe(3);
    expect(report.perClass["vegetable_scraps"]?.abstainedOnClass).toBe(1);
    expect(report.perClass["vegetable_scraps"]?.falseRejects).toBe(1);
  });
});
