// @vitest-environment node
import { NextRequest } from "next/server";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestAuthContext } from "@/lib/http/auth";

const mockGetRequestAuthContext = vi.fn<() => Promise<RequestAuthContext | null>>();
const mockCreateStorageAdmin = vi.fn();

vi.mock("@/lib/http/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/http/auth")>(
    "@/lib/http/auth"
  );
  return {
    ...actual,
    getRequestAuthContext: () => mockGetRequestAuthContext(),
  };
});

vi.mock("@/lib/supabase/storage-admin", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/supabase/storage-admin")
  >("@/lib/supabase/storage-admin");
  return {
    ...actual,
    createSupabaseStorageAdminClient: () => mockCreateStorageAdmin(),
  };
});

import { GET as getListings, POST as createListing } from "./listings/route";
import { GET as getListingById } from "./listings/[id]/route";
import { POST as initPhotoUpload } from "./listings/[id]/photos/route";
import { POST as completePhotoUpload } from "./listings/[id]/photos/[photoId]/complete/route";
import { POST as reportListing } from "./listings/[id]/report/route";

const AUTHOR_ID = "11111111-1111-4111-8111-111111111101";
const OTHER_USER_ID = "11111111-1111-4111-8111-111111111102";
const LISTING_ID = "55555555-5555-4555-8555-555555555501";
const PHOTO_ID = "66666666-6666-4666-8666-666666666601";

function futureIso(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

function makeOriginPost(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function makeFakeSupabase(overrides: Record<string, unknown> = {}) {
  return overrides as unknown as RequestAuthContext["supabase"];
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("API v1 Publicaciones, fotos y privacidad (P04)", () => {
  it("rechaza orgánico prohibido, orgánico sin peso, orgánico callejero y ventanas inválidas (AC-03)", async () => {
    const supabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          eq: (_col: string, code: string) => ({
            maybeSingle: async () => {
              if (code === "meat_fish_dairy") {
                return {
                  data: {
                    code,
                    stream: "organic",
                    risk_level: "prohibited",
                    enabled: false,
                  },
                  error: null,
                };
              }
              return {
                data: {
                  code,
                  stream: "organic",
                  risk_level: "low",
                  enabled: true,
                },
                error: null,
              };
            },
          }),
        }),
      }),
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: AUTHOR_ID, email: "autor@example.invalid" },
      platformRoles: [],
      memberships: [],
    });

    // 1. Material prohibido -> 422
    const prohibitedRes = await createListing(
      makeOriginPost("http://localhost:3000/api/v1/listings", {
        materialCode: "meat_fish_dairy",
        title: "Restos de carne",
        estimatedKg: 4,
        sourceType: "source_separated",
        availableFrom: futureIso(1),
        availableTo: futureIso(4),
        expiresAt: futureIso(5),
        location: { lat: -34.6221, lon: -58.4521 },
        address: "Domicilio Privado 123",
      })
    );
    expect(prohibitedRes.status).toBe(422);

    // 2. Orgánico sin peso -> 422
    const noWeightRes = await createListing(
      makeOriginPost("http://localhost:3000/api/v1/listings", {
        materialCode: "coffee_grounds",
        title: "Borra sin peso",
        sourceType: "source_separated",
        availableFrom: futureIso(1),
        availableTo: futureIso(4),
        expiresAt: futureIso(5),
        location: { lat: -34.6221, lon: -58.4521 },
        address: "Domicilio Privado 123",
      })
    );
    expect(noWeightRes.status).toBe(422);

    // 3. Orgánico street_report -> 422
    const streetOrgRes = await createListing(
      makeOriginPost("http://localhost:3000/api/v1/listings", {
        materialCode: "coffee_grounds",
        title: "Borra en la calle",
        estimatedKg: 3,
        sourceType: "street_report",
        safetyAcknowledged: true,
        availableFrom: futureIso(1),
        availableTo: futureIso(4),
        expiresAt: futureIso(5),
        location: { lat: -34.6221, lon: -58.4521 },
        address: "Esquina Ficticia 100",
      })
    );
    expect(streetOrgRes.status).toBe(422);

    // 4. Ventana inválida (availableTo <= availableFrom) -> 400
    const badWindowRes = await createListing(
      makeOriginPost("http://localhost:3000/api/v1/listings", {
        materialCode: "coffee_grounds",
        title: "Ventana invertida",
        estimatedKg: 3,
        sourceType: "source_separated",
        availableFrom: futureIso(5),
        availableTo: futureIso(2),
        expiresAt: futureIso(6),
        location: { lat: -34.6221, lon: -58.4521 },
        address: "Domicilio Privado 123",
      })
    );
    expect(badWindowRes.status).toBe(400);
  });

  it("creación y consulta pública devuelven respuesta sanitizada sin dirección ni notas privadas (AC-04)", async () => {
    const supabase = makeFakeSupabase({
      from: (table: string) => {
        if (table === "materials") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    code: "coffee_grounds",
                    stream: "organic",
                    risk_level: "low",
                    enabled: true,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            order: () => ({
              limit: () => ({
                eq: () => ({
                  gt: async () => ({
                    data: [
                      {
                        id: LISTING_ID,
                        author_id: AUTHOR_ID,
                        title: "Borra de café limpia",
                        description: "En balde cerrado",
                        estimated_kg: 8,
                        units: null,
                        source_type: "source_separated",
                        status: "published",
                        public_location: "SRID=4326;POINT(-58.4545 -34.6245)",
                        available_from: futureIso(1),
                        available_to: futureIso(4),
                        expires_at: futureIso(6),
                        created_at: new Date().toISOString(),
                        materials: {
                          code: "coffee_grounds",
                          label: "Borra de café",
                          stream: "organic",
                        },
                        listing_photos: [
                          {
                            id: PHOTO_ID,
                            moderation_status: "pending_sanitization",
                            mime: "image/jpeg",
                            width: null,
                            height: null,
                          },
                        ],
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      },
      rpc: async () => ({
        data: [
          {
            id: LISTING_ID,
            material_code: "coffee_grounds",
            material_label: "Borra de café",
            stream: "organic",
            title: "Borra de café limpia",
            description: "En balde cerrado",
            estimated_kg: 8,
            units: null,
            source_type: "source_separated",
            status: "draft",
            public_lat: -34.6245,
            public_lon: -58.4545,
            available_from: futureIso(1),
            available_to: futureIso(4),
            expires_at: futureIso(6),
            created_at: new Date().toISOString(),
          },
        ],
        error: null,
      }),
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: AUTHOR_ID, email: "autor@example.invalid" },
      platformRoles: [],
      memberships: [],
    });

    const createRes = await createListing(
      makeOriginPost("http://localhost:3000/api/v1/listings", {
        materialCode: "coffee_grounds",
        title: "Borra de café limpia",
        description: "En balde cerrado",
        estimatedKg: 8,
        sourceType: "source_separated",
        availableFrom: futureIso(1),
        availableTo: futureIso(4),
        expiresAt: futureIso(6),
        location: { lat: -34.622111, lon: -58.452111 },
        address: "Domicilio Secreto 9999",
        pickupNotes: "Timbre 7A secreto",
      })
    );
    expect(createRes.status).toBe(201);
    const createdText = await createRes.text();
    expect(createdText).not.toContain("Domicilio Secreto");
    expect(createdText).not.toContain("Timbre 7A");
    expect(createdText).not.toContain("-34.622111");

    // Consulta anónima: oculta fotos aún en `pending_sanitization` y nunca expone datos privados
    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: null,
      platformRoles: [],
      memberships: [],
    });

    const listRes = await getListings(
      new NextRequest("http://localhost:3000/api/v1/listings")
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      data: Array<{ photos: unknown[]; isAuthor: boolean }>;
    };
    expect(listBody.data[0]?.photos).toEqual([]);
    expect(listBody.data[0]?.isAuthor).toBe(false);
  });

  it("publicación expirada responde 404 a terceros y `expired` al autor", async () => {
    const expiredRow = {
      id: LISTING_ID,
      author_id: AUTHOR_ID,
      title: "Borra vencida",
      description: null,
      estimated_kg: 5,
      units: null,
      source_type: "source_separated",
      status: "published",
      public_location: "SRID=4326;POINT(-58.45 -34.62)",
      available_from: futureIso(-6),
      available_to: futureIso(-2),
      expires_at: futureIso(-1),
      created_at: futureIso(-8),
      materials: {
        code: "coffee_grounds",
        label: "Borra de café",
        stream: "organic",
      },
      listing_photos: [],
    };

    const supabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: expiredRow, error: null }),
          }),
        }),
      }),
    });

    // Tercero -> 404
    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: OTHER_USER_ID, email: "otro@example.invalid" },
      platformRoles: [],
      memberships: [],
    });
    const thirdPartyRes = await getListingById(
      new NextRequest(`http://localhost:3000/api/v1/listings/${LISTING_ID}`),
      { params: Promise.resolve({ id: LISTING_ID }) }
    );
    expect(thirdPartyRes.status).toBe(404);

    // Autor -> 200 con status `expired`
    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: AUTHOR_ID, email: "autor@example.invalid" },
      platformRoles: [],
      memberships: [],
    });
    const authorRes = await getListingById(
      new NextRequest(`http://localhost:3000/api/v1/listings/${LISTING_ID}`),
      { params: Promise.resolve({ id: LISTING_ID }) }
    );
    expect(authorRes.status).toBe(200);
    const authorBody = (await authorRes.json()) as { data: { status: string } };
    expect(authorBody.data.status).toBe("expired");
  });

  it("rechaza upload de foto en publicación ajena (AC-06)", async () => {
    const supabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: LISTING_ID, author_id: AUTHOR_ID, status: "draft" },
              error: null,
            }),
          }),
        }),
      }),
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: OTHER_USER_ID, email: "ajeno@example.invalid" },
      platformRoles: [],
      memberships: [],
    });

    const res = await initPhotoUpload(
      makeOriginPost(`http://localhost:3000/api/v1/listings/${LISTING_ID}/photos`, {
        mime: "image/jpeg",
        bytes: 12000,
      }),
      { params: Promise.resolve({ id: LISTING_ID }) }
    );
    expect(res.status).toBe(403);
  });

  it("rechaza foto manipulada, borra el crudo y marca `rejected`; sanea EXIF real y borra crudo antes de `ready` (AC-06)", async () => {
    const removedKeys: string[] = [];
    const uploadedSanitized: Array<{ key: string; buffer: Buffer }> = [];
    const statusUpdates: Array<Record<string, unknown>> = [];

    const pendingPhoto = {
      id: PHOTO_ID,
      listing_id: LISTING_ID,
      uploaded_by: AUTHOR_ID,
      object_key: `sanitized/${LISTING_ID}/${PHOTO_ID}.webp`,
      raw_object_key: `raw/${AUTHOR_ID}/${LISTING_ID}/${PHOTO_ID}`,
      moderation_status: "pending_sanitization",
    };

    const userSupabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: pendingPhoto, error: null }),
            }),
          }),
        }),
      }),
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase: userSupabase,
      user: { id: AUTHOR_ID, email: "autor@example.invalid" },
      platformRoles: [],
      memberships: [],
    });

    // Caso A: saneador no disponible -> 503 y la foto NO pasa a ready
    mockCreateStorageAdmin.mockReturnValue(null);
    const unavailableRes = await completePhotoUpload(
      makeOriginPost(
        `http://localhost:3000/api/v1/listings/${LISTING_ID}/photos/${PHOTO_ID}/complete`,
        {}
      ),
      { params: Promise.resolve({ id: LISTING_ID, photoId: PHOTO_ID }) }
    );
    expect(unavailableRes.status).toBe(503);

    // Caso B: archivo manipulado (HTML disfrazado de JPEG) -> 422, raw eliminado, status `rejected`
    mockCreateStorageAdmin.mockReturnValue({
      storage: {
        from: () => ({
          download: async () => ({
            data: new Blob([Buffer.from("<html>malicioso</html>")]),
            error: null,
          }),
          remove: async (keys: string[]) => {
            removedKeys.push(...keys);
            return { error: null };
          },
        }),
      },
      from: () => ({
        update: (payload: Record<string, unknown>) => {
          statusUpdates.push(payload);
          return { eq: async () => ({ error: null }) };
        },
      }),
    });

    const spoofRes = await completePhotoUpload(
      makeOriginPost(
        `http://localhost:3000/api/v1/listings/${LISTING_ID}/photos/${PHOTO_ID}/complete`,
        {}
      ),
      { params: Promise.resolve({ id: LISTING_ID, photoId: PHOTO_ID }) }
    );
    expect(spoofRes.status).toBe(422);
    expect(removedKeys).toContain(pendingPhoto.raw_object_key);
    expect(statusUpdates[0]?.moderation_status).toBe("rejected");

    // Caso C: JPEG real con EXIF -> re-codifica WebP sin EXIF, borra raw y marca `ready`
    const realExifJpeg = await sharp({
      create: {
        width: 64,
        height: 48,
        channels: 3,
        background: { r: 37, g: 92, b: 67 },
      },
    })
      .jpeg()
      .withExif({ IFD0: { Make: "PhoneGPS" } })
      .toBuffer();

    removedKeys.length = 0;
    statusUpdates.length = 0;

    mockCreateStorageAdmin.mockReturnValue({
      storage: {
        from: () => ({
          download: async () => ({
            data: new Blob([new Uint8Array(realExifJpeg)]),
            error: null,
          }),
          upload: async (key: string, buffer: Buffer) => {
            uploadedSanitized.push({ key, buffer });
            return { error: null };
          },
          remove: async (keys: string[]) => {
            removedKeys.push(...keys);
            return { error: null };
          },
        }),
      },
      from: () => ({
        update: (payload: Record<string, unknown>) => {
          statusUpdates.push(payload);
          return { eq: async () => ({ error: null }) };
        },
      }),
    });

    const okRes = await completePhotoUpload(
      makeOriginPost(
        `http://localhost:3000/api/v1/listings/${LISTING_ID}/photos/${PHOTO_ID}/complete`,
        {}
      ),
      { params: Promise.resolve({ id: LISTING_ID, photoId: PHOTO_ID }) }
    );
    expect(okRes.status).toBe(200);
    expect(removedKeys).toContain(pendingPhoto.raw_object_key);
    expect(statusUpdates[0]?.moderation_status).toBe("ready");
    expect(statusUpdates[0]?.raw_object_key).toBeNull();

    const sanitizedMeta = await sharp(uploadedSanitized[0]!.buffer).metadata();
    expect(sanitizedMeta.format).toBe("webp");
    expect(sanitizedMeta.exif).toBeUndefined();
  });

  it("reporte de abuso requiere sesión y registra reporte en estado open", async () => {
    mockGetRequestAuthContext.mockResolvedValue({
      supabase: makeFakeSupabase(),
      user: null,
      platformRoles: [],
      memberships: [],
    });

    const anonReport = await reportListing(
      makeOriginPost(
        `http://localhost:3000/api/v1/listings/${LISTING_ID}/report`,
        { category: "contaminated" }
      ),
      { params: Promise.resolve({ id: LISTING_ID }) }
    );
    expect(anonReport.status).toBe(401);

    mockGetRequestAuthContext.mockResolvedValue({
      supabase: makeFakeSupabase({
        from: () => ({
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: {
                  id: "77777777-7777-4777-8777-777777777777",
                  listing_id: LISTING_ID,
                  category: "contaminated",
                  status: "open",
                  created_at: new Date().toISOString(),
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
      user: { id: OTHER_USER_ID, email: "vecino@example.invalid" },
      platformRoles: [],
      memberships: [],
    });

    const okReport = await reportListing(
      makeOriginPost(
        `http://localhost:3000/api/v1/listings/${LISTING_ID}/report`,
        { category: "contaminated", details: "Material mezclado con plásticos." }
      ),
      { params: Promise.resolve({ id: LISTING_ID }) }
    );
    expect(okReport.status).toBe(201);
  });
});

describe("GET /api/v1/listings: cursor cronológico", () => {
  it("rechaza un cursor que no es una fecha antes de consultar", async () => {
    const from = vi.fn();
    mockGetRequestAuthContext.mockResolvedValue({
      supabase: makeFakeSupabase({ from }),
      user: null,
      platformRoles: [],
      memberships: [],
    });

    const response = await getListings(
      new NextRequest("http://localhost:3000/api/v1/listings?cursor=no-es-fecha")
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("INVALID_CURSOR");
    expect(from).not.toHaveBeenCalled();
  });
});
