import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BatchTelemetrySparkline, MassFlowChart, RateMeterBar } from "./charts";
import { Badge, StatusStepper } from "./primitives";

afterEach(() => {
  cleanup();
});

describe("UI Primitives & Charts", () => {
  it("renderiza MassFlowChart separando explícitamente estimados, medidos y rechazados", () => {
    render(
      <MassFlowChart
        publishedEstimatedKg={40}
        collectedMeasuredKg={25}
        collectedEstimatedKg={10}
        acceptedMeasuredKg={30}
        rejectedMeasuredKg={5}
      />
    );

    expect(screen.getByText("40 kg")).toBeInTheDocument();
    expect(screen.getByText(/35 kg \(25 med\. · 10 est\.\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/30 kg aceptados · 5 kg rechazados/)
    ).toBeInTheDocument();
  });

  it("renderiza RateMeterBar con atributos ARIA de progreso y BatchTelemetrySparkline con >= 2 mediciones", () => {
    render(
      <>
        <RateMeterBar rate={0.75} label="Tasa de retiro" />
        <BatchTelemetrySparkline
          measurements={[
            {
              id: "m2",
              measuredAt: "2026-12-28T12:00:00Z",
              temperatureC: 54,
              moisturePct: 55,
            },
            {
              id: "m1",
              measuredAt: "2026-12-27T12:00:00Z",
              temperatureC: 42,
              moisturePct: 58,
            },
          ]}
        />
      </>
    );

    const bar = screen.getByRole("progressbar", { name: "Tasa de retiro" });
    expect(bar).toHaveAttribute("aria-valuenow", "75");
    expect(screen.getByText("Última: 54 °C")).toBeInTheDocument();
  });

  it("renderiza StatusStepper y Badge correctamente", () => {
    render(
      <>
        <Badge tone="success">Verificada</Badge>
        <StatusStepper
          steps={[
            { id: "a", label: "Reservado" },
            { id: "b", label: "Retirado" },
          ]}
          currentIndex={1}
        />
      </>
    );

    expect(screen.getByText("Verificada")).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Progreso de estado" })
    ).toBeInTheDocument();
  });
});
