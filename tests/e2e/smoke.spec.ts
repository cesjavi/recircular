import { expect, test } from "@playwright/test";

const MVP_ROUTES = [
  "/",
  "/mapa",
  "/publicar",
  "/composteras",
  "/lotes",
  "/mis-retiros",
  "/rutas",
  "/impacto",
  "/perfil",
  "/ingresar",
  "/offline",
];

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

test("todas las rutas MVP cargan sin desborde horizontal a 360px y desktop", async ({
  page,
}) => {
  for (const route of MVP_ROUTES) {
    await page.goto(route);
    await expect(page.locator("h1")).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(
      overflow,
      `Desborde horizontal detectado en ${route}`
    ).toBeLessThanOrEqual(1);
  }
});

test("rutas de administración bloquean acceso anónimo", async ({ page }) => {
  for (const route of ["/admin/organizaciones", "/admin/moderacion"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { name: /Acceso restringido/i })).toBeVisible();
  }
});

test("endpoints privados y cron rechazan acceso anónimo sin filtrar PII", async ({
  request,
}) => {
  const pickupsRes = await request.get("/api/v1/pickups");
  expect([401, 503]).toContain(pickupsRes.status());

  const impactRes = await request.get("/api/v1/impact");
  expect([401, 503]).toContain(impactRes.status());

  const reportsRes = await request.get("/api/v1/admin/reports");
  expect([401, 503]).toContain(reportsRes.status());

  const cronRes = await request.post("/api/v1/jobs/dispatch");
  expect([401, 503]).toContain(cronRes.status());

  const routesRes = await request.get("/api/v1/routes");
  expect([401, 503]).toContain(routesRes.status());

  const recurringRes = await request.get("/api/v1/recurring-pickups");
  expect([401, 503]).toContain(recurringRes.status());

  const batchesRes = await request.get("/api/v1/compost-batches");
  expect([401, 503]).toContain(batchesRes.status());

  const exportRes = await request.get("/api/v1/compost-batches/export");
  expect([401, 503]).toContain(exportRes.status());

  const aiRes = await request.post("/api/v1/ai/triage", {
    data: { consentGranted: true, title: "Borra de café" },
  });
  expect([401, 403, 503]).toContain(aiRes.status());

  const impactExportRes = await request.get("/api/v1/impact/export");
  expect([401, 503]).toContain(impactExportRes.status());

  const meExportRes = await request.get("/api/v1/me/data-export");
  expect([401, 503]).toContain(meExportRes.status());
});

test("navegación con teclado y enlace de salto al contenido principal", async ({
  page,
}) => {
  await page.goto("/");

  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", {
    name: "Saltar al contenido principal",
  });
  await expect(skipLink).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
});

test("mapa ofrece alternativa accesible de lista, filtros sin GPS y alternancia por botón", async ({
  page,
}) => {
  await page.goto("/mapa");

  const listBtn = page.getByRole("button", { name: "Lista" });
  const mapBtn = page.getByRole("button", { name: "Mapa" });

  await expect(listBtn).toHaveAttribute("aria-pressed", "true");
  const openFilters = page.getByRole("button", { name: /Cambiar zona/ });
  if (await openFilters.isVisible()) await openFilters.click();
  await expect(page.getByLabel("Barrio de referencia (CABA)")).toBeVisible();
  await expect(page.getByLabel("Radio máximo")).toBeVisible();

  await mapBtn.click();
  await expect(mapBtn).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText(/Atribución: MapLibre GL JS|WebGL/i)
  ).toBeVisible();
});

test("manifest web está disponible y es JSON válido", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.status()).toBe(200);
  const manifest = (await response.json()) as {
    short_name: string;
    icons: unknown[];
  };
  expect(manifest.short_name).toBe("ReCircular");
  expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
});
