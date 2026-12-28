import { expect, test } from "@playwright/test";

const ROUTES = ["/", "/mapa", "/publicar", "/mis-retiros", "/perfil", "/offline"];

test("GET /api/healthz responde 200 ok sin cache ni secretos", async ({ request }) => {
  const response = await request.get("/api/healthz");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");

  const payload = (await response.json()) as Record<string, unknown>;
  expect(payload.status).toBe("ok");
  expect(payload.service).toBe("recircular");
  expect(typeof payload.requestId).toBe("string");
  expect(Object.keys(payload).sort()).toEqual([
    "requestId",
    "service",
    "status",
    "timestamp",
  ]);
});

test("todas las rutas principales cargan sin desborde horizontal", async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(route);
    await expect(page.locator("h1")).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, `Desborde horizontal detectado en ${route}`).toBeLessThanOrEqual(1);
  }
});

test("navegación con teclado y enlace de salto al contenido principal", async ({ page }) => {
  await page.goto("/");

  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Saltar al contenido principal" });
  await expect(skipLink).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
});

test("mapa ofrece alternativa accesible de lista, filtros sin GPS y alternancia por botón", async ({ page }) => {
  await page.goto("/mapa");

  const listBtn = page.getByRole("button", { name: "Lista" });
  const mapBtn = page.getByRole("button", { name: "Mapa" });

  await expect(listBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Barrio de referencia (CABA)")).toBeVisible();
  await expect(page.getByLabel("Radio máximo")).toBeVisible();

  await mapBtn.click();
  await expect(mapBtn).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Atribución: MapLibre GL JS|WebGL/i)).toBeVisible();
});

test("manifest web está disponible y es JSON válido", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.status()).toBe(200);
  const manifest = (await response.json()) as { short_name: string; icons: unknown[] };
  expect(manifest.short_name).toBe("ReCircular");
  expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
});
