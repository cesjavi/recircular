import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MapDirectoryShell } from "./map-directory-shell";

afterEach(() => {
  cleanup();
});

describe("MapDirectoryShell", () => {
  it("inicia en vista de lista accesible y permite alternar a mapa", () => {
    render(<MapDirectoryShell />);

    const listButton = screen.getByRole("button", { name: /lista/i });
    const mapButton = screen.getByRole("button", { name: /mapa/i });

    expect(listButton).toHaveAttribute("aria-pressed", "true");
    expect(mapButton).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText(/0 activas/i)).toBeInTheDocument();

    fireEvent.click(mapButton);

    expect(listButton).toHaveAttribute("aria-pressed", "false");
    expect(mapButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/lienzo maplibre preparado/i)).toBeInTheDocument();
  });
});
