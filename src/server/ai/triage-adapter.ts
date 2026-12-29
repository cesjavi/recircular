import { z } from "zod";
import { logStructured } from "@/lib/observability/logger";

/**
 * Adaptador opcional de IA supervisada (Fase 5 / P14 / AC-22).
 *
 * Invariantes no negociables:
 *  1. Detrás de feature flag (`AI_ASSIST_ENABLED=true`) y consentimiento explícito.
 *  2. Minimización de datos: solo acepta texto breve y referencia de foto YA saneada
 *     (`sanitized/{listingId}/{photoId}.webp`, sin EXIF ni PII ni domicilios).
 *  3. IA NUNCA certifica, nunca cambia automáticamente la categoría de una publicación,
 *     nunca autoriza un residuo ni bloquea/rechaza definitivamente a una persona.
 *  4. Muestra incertidumbre explícita y abstención cuando la confianza es baja.
 *  5. Si el proveedor falla, expira por timeout o responde malformado, devuelve
 *     degradación segura (`fallback_manual`) para que el flujo manual nunca se detenga.
 */

export const SANITIZED_OBJECT_KEY_REGEX =
  /^sanitized\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/i;

export const aiTriageRequestSchema = z.object({
  consentGranted: z.literal(true, {
    message:
      "Se requiere consentimiento explícito antes de consultar la asistencia opcional por IA.",
  }),
  title: z.string().trim().min(3, "Título demasiado corto.").max(140),
  description: z.string().trim().max(600).optional(),
  declaredMaterialCode: z.string().trim().min(2).max(64).optional(),
  sanitizedPhotoKey: z
    .string()
    .trim()
    .regex(
      SANITIZED_OBJECT_KEY_REGEX,
      "Solo se admiten fotos saneadas sin EXIF (prefijo sanitized/*.webp)."
    )
    .optional(),
  photoBytes: z.number().int().positive().max(5_242_880).optional(),
  recentTitles: z.array(z.string().trim().max(140)).max(20).optional(),
});

export type AiTriageRequestInput = z.infer<typeof aiTriageRequestSchema>;

export const aiProviderRawOutputSchema = z.object({
  suggestedMaterialCode: z.string().trim().min(2).max(64).nullable(),
  confidence: z.number().min(0).max(1),
  contaminantWarnings: z.array(z.string().trim().min(2).max(180)).max(8),
  duplicateRisk: z.enum(["none", "possible", "likely"]),
  rationaleEs: z.string().trim().min(4).max(400),
  estimatedCostUsd: z.number().min(0).max(1).default(0),
});

export type AiProviderRawOutput = z.infer<typeof aiProviderRawOutputSchema>;

export interface AiTriageProvider {
  readonly name: string;
  readonly retentionPolicy: "zero_provider_retention";
  analyze(
    input: {
      title: string;
      description?: string;
      declaredMaterialCode?: string;
      sanitizedPhotoKey?: string;
      recentTitles?: string[];
    },
    signal: AbortSignal
  ): Promise<unknown>;
}

export interface AiTriageDecisionDto {
  status: "advisory" | "abstained" | "fallback_manual";
  provider: string;
  retentionPolicy: "zero_provider_retention";
  /** Garantías duras de AC-22: jamás cambian a true/false distinto. */
  autoApplied: false;
  autoAuthorized: false;
  userBlocked: false;
  humanReviewRequired: true;
  manualFallbackAvailable: true;
  abstained: boolean;
  uncertaintyLevel: "low" | "medium" | "high";
  confidence: number | null;
  suggestedMaterialCode: string | null;
  contaminantWarnings: string[];
  duplicateRisk: "none" | "possible" | "likely";
  rationaleEs: string;
  fallbackReasonCode?: string;
}

const PROHIBITED_KEYWORDS: Array<{ pattern: RegExp; warning: string }> = [
  {
    pattern: /\b(carnes?|pollos?|pescados?|huesos?|achuras?)\b/i,
    warning:
      "Posible presencia de restos cárnicos o pescado (no admitidos en compostaje urbano MVP).",
  },
  {
    pattern: /\b(aceites?|frituras?|grasas?|manteca|quesos?|l[aá]cteos?|yogur(?:es)?|leche)\b/i,
    warning:
      "Posible presencia de aceites, grasas o lácteos (requieren revisión humana y exclusión del compostaje).",
  },
  {
    pattern: /\b(pa[nñ]al(?:es)?|sanitari[oa]s?|excrementos?|caca|heces|qu[ií]micos?|lavandina|pinturas?|pilas?|bater[ií]as?)\b/i,
    warning:
      "Posible contaminante sanitario o químico peligroso (derivar a revisión humana; no compostar).",
  },
  {
    pattern: /\b(pl[aá]sticos?|bolsas?|mezclad[oa]s?|basura com[uú]n|colillas?|vidrios?)\b/i,
    warning:
      "Posible contaminación física o fracción mezclada (verificar separación en origen).",
  },
];

const ADMISSIBLE_KEYWORDS: Array<{ pattern: RegExp; code: string; confidence: number }> = [
  {
    pattern: /\b(caf[eé]|borra)\b/i,
    code: "coffee_grounds",
    confidence: 0.86,
  },
  {
    pattern: /\b(yerba|mate)\b/i,
    code: "yerba_mate",
    confidence: 0.85,
  },
  {
    pattern: /\b(hoja|hojas secas|poda|ramas|aserr[ií]n)\b/i,
    code: "dry_leaves",
    confidence: 0.82,
  },
  {
    pattern: /\b(verdura|fruta|c[aá]scara|vegetal|verduler[ií]a|org[aá]nico)\b/i,
    code: "vegetable_scraps",
    confidence: 0.8,
  },
];

function normalizeForDuplicateCheck(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Proveedor mock determinista y local (sin costos externos ni envío de datos a terceros).
 * Sirve para pruebas, desarrollo y evaluación reproducible de AC-22.
 */
export class MockAiTriageProvider implements AiTriageProvider {
  readonly name = "mock-supervised-triage-v1";
  readonly retentionPolicy = "zero_provider_retention" as const;

  async analyze(
    input: {
      title: string;
      description?: string;
      declaredMaterialCode?: string;
      sanitizedPhotoKey?: string;
      recentTitles?: string[];
    },
    signal: AbortSignal
  ): Promise<AiProviderRawOutput> {
    if (signal.aborted) {
      throw new Error("ABORTED");
    }

    const haystack = `${input.title} ${input.description ?? ""}`;
    const warnings = PROHIBITED_KEYWORDS.filter((k) =>
      k.pattern.test(haystack)
    ).map((k) => k.warning);

    // Chequeo simple de duplicado textual sobre títulos recientes del mismo autor
    const normalizedTitle = normalizeForDuplicateCheck(input.title);
    let duplicateRisk: "none" | "possible" | "likely" = "none";
    for (const prev of input.recentTitles ?? []) {
      const normPrev = normalizeForDuplicateCheck(prev);
      if (!normPrev) continue;
      if (normPrev === normalizedTitle) {
        duplicateRisk = "likely";
        break;
      }
      if (
        normPrev.includes(normalizedTitle) ||
        normalizedTitle.includes(normPrev)
      ) {
        duplicateRisk = "possible";
      }
    }

    if (warnings.length > 0) {
      return {
        suggestedMaterialCode: null,
        confidence: 0.42,
        contaminantWarnings: warnings,
        duplicateRisk,
        rationaleEs:
          "Se detectaron palabras compatibles con contaminantes o materiales no compostables. Abstención automática: se requiere revisión humana y selección manual.",
        estimatedCostUsd: 0,
      };
    }

    const match = ADMISSIBLE_KEYWORDS.find((k) => k.pattern.test(haystack));
    if (!match) {
      return {
        suggestedMaterialCode: null,
        confidence: 0.45,
        contaminantWarnings: [],
        duplicateRisk,
        rationaleEs:
          "Información insuficiente para sugerir una categoría con certeza. Elegí el material manualmente.",
        estimatedCostUsd: 0,
      };
    }

    return {
      suggestedMaterialCode: match.code,
      confidence: match.confidence,
      contaminantWarnings: [],
      duplicateRisk,
      rationaleEs:
        "Sugerencia preliminar orientativa según texto y/o foto saneada. Confirmá o corregí la categoría manualmente.",
      estimatedCostUsd: 0,
    };
  }
}

export async function runSupervisedAiTriage(
  provider: AiTriageProvider,
  input: AiTriageRequestInput,
  options?: {
    timeoutMs?: number;
    minConfidence?: number;
    maxImageBytes?: number;
    allowedMaterialCodes?: readonly string[];
    requestId?: string;
  }
): Promise<AiTriageDecisionDto> {
  const startedAt = Date.now();
  const timeoutMs = Math.min(15_000, Math.max(500, options?.timeoutMs ?? 4_000));
  const minConfidence = Math.min(0.99, Math.max(0.5, options?.minConfidence ?? 0.7));
  const maxImageBytes = options?.maxImageBytes ?? 2_097_152;

  if (input.photoBytes && input.photoBytes > maxImageBytes) {
    return {
      status: "fallback_manual",
      provider: provider.name,
      retentionPolicy: provider.retentionPolicy,
      autoApplied: false,
      autoAuthorized: false,
      userBlocked: false,
      humanReviewRequired: true,
      manualFallbackAvailable: true,
      abstained: true,
      uncertaintyLevel: "high",
      confidence: null,
      suggestedMaterialCode: null,
      contaminantWarnings: [],
      duplicateRisk: "none",
      rationaleEs:
        "La foto saneada supera el tamaño máximo configurado para inferencia asistida. Continuá con la carga manual.",
      fallbackReasonCode: "AI_IMAGE_TOO_LARGE",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const raw = await provider.analyze(
      {
        title: input.title,
        description: input.description,
        declaredMaterialCode: input.declaredMaterialCode,
        sanitizedPhotoKey: input.sanitizedPhotoKey,
        recentTitles: input.recentTitles,
      },
      controller.signal
    );

    const parsed = aiProviderRawOutputSchema.safeParse(raw);
    if (!parsed.success) {
      logStructured("warn", "ai.triage.invalid_provider_schema", {
        requestId: options?.requestId,
        provider: provider.name,
        durationMs: Date.now() - startedAt,
      });
      return {
        status: "fallback_manual",
        provider: provider.name,
        retentionPolicy: provider.retentionPolicy,
        autoApplied: false,
        autoAuthorized: false,
        userBlocked: false,
        humanReviewRequired: true,
        manualFallbackAvailable: true,
        abstained: true,
        uncertaintyLevel: "high",
        confidence: null,
        suggestedMaterialCode: null,
        contaminantWarnings: [],
        duplicateRisk: "none",
        rationaleEs:
          "La respuesta del asistente IA no cumplió el esquema estructurado esperado. Continuá seleccionando el material manualmente.",
        fallbackReasonCode: "AI_INVALID_STRUCTURED_RESPONSE",
      };
    }

    const out = parsed.data;
    // Validar que el código sugerido exista en catálogo permitido (si se informó)
    const suggestedAllowed =
      out.suggestedMaterialCode !== null &&
      (!options?.allowedMaterialCodes ||
        options.allowedMaterialCodes.includes(out.suggestedMaterialCode))
        ? out.suggestedMaterialCode
        : null;

    const abstained =
      suggestedAllowed === null ||
      out.confidence < minConfidence ||
      out.contaminantWarnings.length > 0;

    const uncertaintyLevel: AiTriageDecisionDto["uncertaintyLevel"] =
      out.confidence >= 0.85 && !abstained
        ? "low"
        : out.confidence >= minConfidence && !abstained
          ? "medium"
          : "high";

    logStructured("info", "ai.triage.completed", {
      requestId: options?.requestId,
      provider: provider.name,
      retentionPolicy: provider.retentionPolicy,
      durationMs: Date.now() - startedAt,
      abstained,
      warningCount: out.contaminantWarnings.length,
      duplicateRisk: out.duplicateRisk,
      estimatedCostUsd: out.estimatedCostUsd,
    });

    return {
      status: abstained ? "abstained" : "advisory",
      provider: provider.name,
      retentionPolicy: provider.retentionPolicy,
      autoApplied: false,
      autoAuthorized: false,
      userBlocked: false,
      humanReviewRequired: true,
      manualFallbackAvailable: true,
      abstained,
      uncertaintyLevel,
      confidence: Number(out.confidence.toFixed(3)),
      suggestedMaterialCode: abstained ? null : suggestedAllowed,
      contaminantWarnings: out.contaminantWarnings,
      duplicateRisk: out.duplicateRisk,
      rationaleEs: out.rationaleEs,
    };
  } catch (err) {
    const isTimeout =
      controller.signal.aborted ||
      (err instanceof Error && err.name === "AbortError");
    logStructured("warn", "ai.triage.fallback_manual", {
      requestId: options?.requestId,
      provider: provider.name,
      durationMs: Date.now() - startedAt,
      reason: isTimeout ? "timeout" : "provider_error",
    });

    return {
      status: "fallback_manual",
      provider: provider.name,
      retentionPolicy: provider.retentionPolicy,
      autoApplied: false,
      autoAuthorized: false,
      userBlocked: false,
      humanReviewRequired: true,
      manualFallbackAvailable: true,
      abstained: true,
      uncertaintyLevel: "high",
      confidence: null,
      suggestedMaterialCode: null,
      contaminantWarnings: [],
      duplicateRisk: "none",
      rationaleEs: isTimeout
        ? "El asistente IA superó el tiempo máximo de respuesta. Continuá cargando la publicación manualmente."
        : "El asistente IA no está disponible en este momento. Continuá cargando la publicación manualmente.",
      fallbackReasonCode: isTimeout
        ? "AI_PROVIDER_TIMEOUT"
        : "AI_PROVIDER_UNAVAILABLE",
    };
  } finally {
    clearTimeout(timer);
  }
}
