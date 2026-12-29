import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiTriagePanel } from "@/features/listings/ai-triage-panel";
import type { MaterialDto } from "@/lib/validation/listings";

const MATERIALS: MaterialDto[] = [
  {
    id: "m1",
    code: "coffee_grounds",
    stream: "organic",
    label: "Borra de café",
    description: null,
    riskLevel: "low",
    enabled: true,
  },
];

describe("AiTriagePanel (UI AC-22)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("no se renderiza cuando el feature flag está desactivado", () => {
    const { container } = render(
      <AiTriagePanel
        enabled={false}
        isAuthenticated={true}
        title="Borra de café"
        description=""
        declaredMaterialCode="coffee_grounds"
        materials={MATERIALS}
        onUserConfirmSuggestion={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("nunca cambia la categoría automáticamente hasta que el usuario confirme manualmente", async () => {
    const onConfirm = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            status: "advisory",
            provider: "mock-supervised-triage-v1",
            retentionPolicy: "zero_provider_retention",
            autoApplied: false,
            autoAuthorized: false,
            userBlocked: false,
            humanReviewRequired: true,
            manualFallbackAvailable: true,
            abstained: false,
            uncertaintyLevel: "low",
            confidence: 0.86,
            suggestedMaterialCode: "coffee_grounds",
            contaminantWarnings: [],
            duplicateRisk: "none",
            rationaleEs: "Sugerencia orientativa.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <AiTriagePanel
        enabled={true}
        isAuthenticated={true}
        title="Borra de café fresca"
        description=""
        declaredMaterialCode="vegetable_scraps"
        materials={MATERIALS}
        onUserConfirmSuggestion={onConfirm}
      />
    );

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(
      screen.getByRole("button", { name: /Pedir sugerencia asistida/i })
    );

    const applyBtn = await screen.findByRole("button", {
      name: /Aplicar sugerencia \(Borra de café\) manualmente/i,
    });

    // AC-22: al recibir la propuesta IA NO se debe haber invocado onConfirm todavía
    expect(onConfirm).not.toHaveBeenCalled();

    // Recién cuando el humano hace clic explícito se aplica al formulario
    fireEvent.click(applyBtn);
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith("coffee_grounds");
    });
  });
});
