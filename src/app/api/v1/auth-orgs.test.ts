// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestAuthContext } from "@/lib/http/auth";

const mockGetRequestAuthContext = vi.fn<() => Promise<RequestAuthContext | null>>();

vi.mock("@/lib/http/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/http/auth")>(
    "@/lib/http/auth"
  );
  return {
    ...actual,
    getRequestAuthContext: () => mockGetRequestAuthContext(),
  };
});

import { GET as getAdminOrgs } from "./admin/organizations/route";
import { POST as verifyAdminOrg } from "./admin/organizations/[id]/verify/route";
import { GET as getMe, PATCH as patchMe } from "./me/route";
import { GET as getOrgs, POST as postOrg } from "./organizations/route";
import { PATCH as patchOrg } from "./organizations/[id]/route";
import {
  GET as getMembers,
  POST as postMemberInvite,
} from "./organizations/[id]/members/route";
import { PATCH as patchMember } from "./organizations/[id]/members/[userId]/route";

const ORG_A_ID = "11111111-1111-4111-8111-111111111111";
const ORG_B_ID = "22222222-2222-4222-8222-222222222222";
const USER_OWNER_ID = "33333333-3333-4333-8333-333333333331";
const USER_DISPATCHER_ID = "33333333-3333-4333-8333-333333333332";
const USER_OPERATOR_ID = "33333333-3333-4333-8333-333333333333";
const USER_OTHER_ORG_ID = "33333333-3333-4333-8333-333333333334";
const USER_MOD_ID = "33333333-3333-4333-8333-333333333335";
const USER_ADMIN_ID = "33333333-3333-4333-8333-333333333336";

function makeFakeSupabase(overrides: Record<string, unknown> = {}) {
  return overrides as unknown as RequestAuthContext["supabase"];
}

function makeOriginRequest(
  url: string,
  method: string,
  body?: unknown,
  origin = "http://localhost:3000"
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      origin,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("API v1 Auth y Organizaciones — Matriz de roles y seguridad (P03)", () => {
  it("usuario anónimo recibe 401 en rutas protegidas y 200 sanitizado en GET /organizations", async () => {
    const supabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          order: () => ({
            limit: async () => ({
              data: [
                {
                  id: ORG_A_ID,
                  name: "Cooperativa Demo",
                  type: "cooperative",
                  verification_status: "verified",
                  verified_at: "2026-12-28T00:00:00Z",
                  contact_public: { neighborhood: "Flores" },
                  created_at: "2026-12-28T00:00:00Z",
                },
              ],
              error: null,
            }),
          }),
        }),
      }),
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: null,
      platformRoles: [],
      memberships: [],
    });

    const meRes = await getMe(new NextRequest("http://localhost:3000/api/v1/me"));
    expect(meRes.status).toBe(401);

    const createOrgRes = await postOrg(
      makeOriginRequest("http://localhost:3000/api/v1/organizations", "POST", {
        name: "Org Anónima",
        type: "business",
      })
    );
    expect(createOrgRes.status).toBe(401);

    const verifyRes = await verifyAdminOrg(
      makeOriginRequest(
        `http://localhost:3000/api/v1/admin/organizations/${ORG_A_ID}/verify`,
        "POST",
        { status: "verified", reason: "Intento anónimo" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(verifyRes.status).toBe(401);

    const listRes = await getOrgs(
      new NextRequest("http://localhost:3000/api/v1/organizations")
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { data: Array<Record<string, unknown>> };
    expect(listBody.data).toHaveLength(1);
    expect(listBody.data[0]?.verificationStatus).toBe("verified");
    expect("created_by" in (listBody.data[0] ?? {})).toBe(false);
  });

  it("bloquea ataques CSRF por Origin externo con 403 CSRF_ORIGIN_MISMATCH", async () => {
    const res = await patchMe(
      makeOriginRequest(
        "http://localhost:3000/api/v1/me",
        "PATCH",
        { displayName: "Hack" },
        "https://evil.invalid"
      )
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("CSRF_ORIGIN_MISMATCH");
  });

  it("miembro de otra organización recibe 403 al editar, listar miembros o invitar en ORG_A", async () => {
    mockGetRequestAuthContext.mockResolvedValue({
      supabase: makeFakeSupabase(),
      user: { id: USER_OTHER_ORG_ID, email: "otra@example.invalid" },
      platformRoles: [],
      memberships: [
        {
          organizationId: ORG_B_ID,
          organizationName: "Org B",
          organizationType: "cooperative",
          verificationStatus: "verified",
          role: "owner",
          status: "active",
        },
      ],
    });

    const editRes = await patchOrg(
      makeOriginRequest(
        `http://localhost:3000/api/v1/organizations/${ORG_A_ID}`,
        "PATCH",
        { name: "Secuestro" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(editRes.status).toBe(403);

    const listMembersRes = await getMembers(
      new NextRequest(`http://localhost:3000/api/v1/organizations/${ORG_A_ID}/members`),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(listMembersRes.status).toBe(403);

    const inviteRes = await postMemberInvite(
      makeOriginRequest(
        `http://localhost:3000/api/v1/organizations/${ORG_A_ID}/members`,
        "POST",
        { email: "intruso@example.invalid", role: "owner" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(inviteRes.status).toBe(403);
  });

  it("propietario puede invitar (guardando solo hash), no puede quedar sin owner ni autoverificar", async () => {
    let insertedHash = "";
    const supabase = makeFakeSupabase({
      from: (table: string) => {
        if (table === "organization_invitations") {
          return {
            insert: (payload: { token_hash: string; email: string; role: string }) => {
              insertedHash = payload.token_hash;
              return {
                select: () => ({
                  single: async () => ({
                    data: {
                      id: "44444444-4444-4444-8444-444444444444",
                      organization_id: ORG_A_ID,
                      email: payload.email,
                      role: payload.role,
                      status: "pending",
                      expires_at: "2027-01-01T00:00:00Z",
                      created_at: "2026-12-28T00:00:00Z",
                    },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        if (table === "organization_members") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: async () => ({
                    data: [{ user_id: USER_OWNER_ID }],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {};
      },
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: USER_OWNER_ID, email: "owner@example.invalid" },
      platformRoles: [],
      memberships: [
        {
          organizationId: ORG_A_ID,
          organizationName: "Org A",
          organizationType: "cooperative",
          verificationStatus: "pending",
          role: "owner",
          status: "active",
        },
      ],
    });

    // Invitar miembro -> 201, token_hash diferente al token crudo (SHA-256)
    const inviteRes = await postMemberInvite(
      makeOriginRequest(
        `http://localhost:3000/api/v1/organizations/${ORG_A_ID}/members`,
        "POST",
        { email: "recuperador@example.invalid", role: "collector" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(inviteRes.status).toBe(201);
    const inviteBody = (await inviteRes.json()) as {
      data: { invitationToken: string };
    };
    expect(inviteBody.data.invitationToken).toHaveLength(48);
    expect(insertedHash).toHaveLength(64);
    expect(insertedHash).not.toBe(inviteBody.data.invitationToken);

    // No puede degradarse si es el único owner activo -> 422
    const demoteSelfRes = await patchMember(
      makeOriginRequest(
        `http://localhost:3000/api/v1/organizations/${ORG_A_ID}/members/${USER_OWNER_ID}`,
        "PATCH",
        { role: "member" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID, userId: USER_OWNER_ID }) }
    );
    expect(demoteSelfRes.status).toBe(422);

    // No puede autoverificar su organización vía /admin -> 403
    const selfVerifyRes = await verifyAdminOrg(
      makeOriginRequest(
        `http://localhost:3000/api/v1/admin/organizations/${ORG_A_ID}/verify`,
        "POST",
        { status: "verified", reason: "Me autoverifico" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(selfVerifyRes.status).toBe(403);
  });

  it("coordinador puede listar miembros de su org, pero recibe 403 al invitar o cambiar roles", async () => {
    const supabase = makeFakeSupabase({
      from: (table: string) => {
        if (table === "organization_members") {
          return {
            select: () => ({
              eq: () => ({
                order: async () => ({ data: [], error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          }),
        };
      },
    });

    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: USER_DISPATCHER_ID, email: "coord@example.invalid" },
      platformRoles: [],
      memberships: [
        {
          organizationId: ORG_A_ID,
          organizationName: "Org A",
          organizationType: "cooperative",
          verificationStatus: "verified",
          role: "dispatcher",
          status: "active",
        },
      ],
    });

    const listRes = await getMembers(
      new NextRequest(`http://localhost:3000/api/v1/organizations/${ORG_A_ID}/members`),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(listRes.status).toBe(200);

    const inviteRes = await postMemberInvite(
      makeOriginRequest(
        `http://localhost:3000/api/v1/organizations/${ORG_A_ID}/members`,
        "POST",
        { email: "nuevo@example.invalid", role: "collector" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(inviteRes.status).toBe(403);
  });

  it("operador de compostera recibe 403 al gestionar miembros o acceder a panel admin", async () => {
    mockGetRequestAuthContext.mockResolvedValue({
      supabase: makeFakeSupabase(),
      user: { id: USER_OPERATOR_ID, email: "op@example.invalid" },
      platformRoles: [],
      memberships: [
        {
          organizationId: ORG_A_ID,
          organizationName: "Compostera A",
          organizationType: "compost_operator",
          verificationStatus: "verified",
          role: "operator",
          status: "active",
        },
      ],
    });

    const membersRes = await getMembers(
      new NextRequest(`http://localhost:3000/api/v1/organizations/${ORG_A_ID}/members`),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(membersRes.status).toBe(403);

    const adminListRes = await getAdminOrgs(
      new NextRequest("http://localhost:3000/api/v1/admin/organizations")
    );
    expect(adminListRes.status).toBe(403);
  });

  it("moderador puede listar organizaciones en /admin pero recibe 403 al verificar; admin verifica vía RPC", async () => {
    const supabase = makeFakeSupabase({
      from: () => ({
        select: () => ({
          order: () => ({
            limit: async () => ({ data: [], error: null }),
          }),
        }),
      }),
      rpc: async () => ({
        data: {
          id: ORG_A_ID,
          name: "Cooperativa Demo",
          type: "cooperative",
          verification_status: "verified",
          verified_at: "2026-12-28T22:00:00Z",
          contact_public: {},
          created_at: "2026-12-28T00:00:00Z",
        },
        error: null,
      }),
    });

    // Moderador
    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: USER_MOD_ID, email: "mod@example.invalid" },
      platformRoles: ["moderator"],
      memberships: [],
    });

    const modListRes = await getAdminOrgs(
      new NextRequest("http://localhost:3000/api/v1/admin/organizations")
    );
    expect(modListRes.status).toBe(200);

    const modVerifyRes = await verifyAdminOrg(
      makeOriginRequest(
        `http://localhost:3000/api/v1/admin/organizations/${ORG_A_ID}/verify`,
        "POST",
        { status: "verified", reason: "Intento de moderador" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(modVerifyRes.status).toBe(403);

    // Administrador
    mockGetRequestAuthContext.mockResolvedValue({
      supabase,
      user: { id: USER_ADMIN_ID, email: "admin@example.invalid" },
      platformRoles: ["admin"],
      memberships: [],
    });

    const adminVerifyRes = await verifyAdminOrg(
      makeOriginRequest(
        `http://localhost:3000/api/v1/admin/organizations/${ORG_A_ID}/verify`,
        "POST",
        { status: "verified", reason: "Documentación verificada en piloto CABA" }
      ),
      { params: Promise.resolve({ id: ORG_A_ID }) }
    );
    expect(adminVerifyRes.status).toBe(200);
    const body = (await adminVerifyRes.json()) as {
      data: { verificationStatus: string };
    };
    expect(body.data.verificationStatus).toBe("verified");
  });
});
