import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublishListingForm } from "./publish-listing-form";

vi.mock("@/features/map/location-picker-map", () => ({
  LocationPickerMap: ({
    onChange,
  }: {
    onChange: (location: { lat: number; lon: number }) => void;
  }) => (
    <button type="button" onClick={() => onChange({ lat: -34.6, lon: -58.4 })}>
      Elegir punto sintético
    </button>
  ),
}));

function submit() {
  const button = screen.getByRole("button", { name: "Guardar borrador" });
  fireEvent.submit(button.closest("form") as HTMLFormElement);
}

describe("PublishListingForm: punto de entrega", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("no envía la publicación si no se marcó un punto", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PublishListingForm materials={[]} isAuthenticated />);

    submit();

    expect(screen.getByRole("alert")).toHaveTextContent("Marcá el punto");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("envía las coordenadas elegidas en el mapa", () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: { message: "error sintético" } }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<PublishListingForm materials={[]} isAuthenticated />);

    fireEvent.click(screen.getByText("Elegir punto sintético"));
    submit();

    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(body.location).toEqual({ lat: -34.6, lon: -58.4 });
  });
});
