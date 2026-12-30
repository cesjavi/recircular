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

  it("no duplica un borrador guardado y reemplaza el anterior si se edita", async () => {
    let created = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => ({
      ok: true,
      json: async () => ({
        data:
          url === "/api/v1/listings"
            ? { id: `draft-${++created}`, status: "draft" }
            : {},
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PublishListingForm materials={[]} isAuthenticated />);

    fireEvent.click(screen.getByText("Elegir punto sintético"));
    submit();
    const saved = await screen.findByRole("button", {
      name: "Borrador guardado",
    });
    expect(saved).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Título breve"), {
      target: { value: "Título sintético editado" },
    });
    expect(screen.queryByRole("button", { name: "Publicar ahora" })).toBeNull();

    const resave = screen.getByRole("button", { name: "Guardar cambios" });
    fireEvent.submit(resave.closest("form") as HTMLFormElement);
    await screen.findByRole("button", { name: "Borrador guardado" });
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/listings/draft-1/cancel",
        expect.objectContaining({ method: "POST" })
      )
    );
  });
});
