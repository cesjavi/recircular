import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/mapa",
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AppShell", () => {
  it("renderiza enlace para saltar al contenido y las cinco secciones de navegación", () => {
    render(
      <AppShell>
        <h1>Contenido de prueba</h1>
      </AppShell>
    );

    expect(
      screen.getByRole("link", { name: "Saltar al contenido principal" })
    ).toHaveAttribute("href", "#main-content");

    for (const label of ["Inicio", "Mapa", "Publicar", "Mis retiros", "Perfil"]) {
      expect(screen.getAllByRole("link", { name: label }).length).toBeGreaterThan(0);
    }

    const activeMapLinks = screen
      .getAllByRole("link", { name: "Mapa" })
      .filter((el) => el.getAttribute("aria-current") === "page");
    expect(activeMapLinks.length).toBeGreaterThan(0);
  });

  it("muestra aviso accesible cuando el navegador reporta estado sin conexión", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);

    render(
      <AppShell>
        <p>Vista</p>
      </AppShell>
    );

    expect(screen.getByRole("status")).toHaveTextContent(/sin conexión/i);
    expect(
      screen.getByRole("link", { name: /ver ayuda sin conexión/i })
    ).toHaveAttribute("href", "/offline");
  });
});
