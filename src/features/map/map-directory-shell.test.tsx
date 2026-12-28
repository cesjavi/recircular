import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MapDirectoryShell } from "./map-directory-shell";

vi.mock("./maplibre-canvas", () => ({
  MapLibreCanvas: () => (
    <div data-testid="mock-maplibre">Atribución: MapLibre GL JS</div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MapDirectoryShell", () => {
  it("inicia en lista accesible sin depender de GPS, muestra resultados aproximados y alterna a mapa", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "55555555-5555-4555-8555-555555555501",
              materialCode: "coffee_grounds",
              materialLabel: "Borra de café",
              stream: "organic",
              title: "Borra sintética en Caballito",
              description: null,
              estimatedKg: 5,
              units: null,
              sourceType: "source_separated",
              status: "published",
              publicLocation: { lat: -34.62, lon: -58.44, gridMeters: 500 },
              approxDistanceM: 400,
              availableFrom: "2027-02-01T12:00:00Z",
              availableTo: "2027-02-01T18:00:00Z",
              expiresAt: "2027-02-01T20:00:00Z",
              photos: [],
              isAuthor: false,
              createdAt: "2027-02-01T10:00:00Z",
            },
          ],
          nextCursor: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<MapDirectoryShell />);

    const listButton = screen.getByRole("button", { name: /lista/i });
    const mapButton = screen.getByRole("button", { name: /mapa/i });
    expect(listButton).toHaveAttribute("aria-pressed", "true");

    await waitFor(() => {
      expect(screen.getByText("Borra sintética en Caballito")).toBeInTheDocument();
    });
    expect(screen.getByText("~400 m aprox.")).toBeInTheDocument();

    fireEvent.click(mapButton);
    expect(mapButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("mock-maplibre")).toBeInTheDocument();
  });

  it("muestra estado de error con reintento si la consulta espacial falla", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "INTERNAL_ERROR",
            message: "Error temporal de consulta.",
            requestId: "req-1",
          },
        }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<MapDirectoryShell />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Error temporal/i);
    });
    expect(screen.getByRole("button", { name: /reintentar/i })).toBeInTheDocument();
  });
});
