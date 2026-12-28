// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  adminVerifyOrganizationSchema,
  createOrganizationSchema,
  inviteMemberSchema,
  updateMeSchema,
  updateOrganizationSchema,
} from "./auth-orgs";

describe("esquemas Zod de Auth y Organizaciones (P03)", () => {
  it("rechaza inyección de verificationStatus al crear o editar organización", () => {
    const createAttempt = createOrganizationSchema.safeParse({
      name: "Cooperativa Test",
      type: "cooperative",
      verificationStatus: "verified",
    });
    expect(createAttempt.success).toBe(false);

    const updateAttempt = updateOrganizationSchema.safeParse({
      name: "Cooperativa Test",
      verificationStatus: "verified",
    });
    expect(updateAttempt.success).toBe(false);
  });

  it("acepta creación de organización válida y normaliza email de invitación", () => {
    const org = createOrganizationSchema.safeParse({
      name: "Compostera Barrio Oeste",
      type: "compost_operator",
      contactPublic: { neighborhood: "Caballito" },
    });
    expect(org.success).toBe(true);

    const inv = inviteMemberSchema.safeParse({
      email: "Recuperador@Example.ORG",
      role: "collector",
    });
    expect(inv.success).toBe(true);
    if (inv.success) {
      expect(inv.data.email).toBe("recuperador@example.org");
      expect(inv.data.expiresInHours).toBe(72);
    }
  });

  it("exige motivo auditable en verificación administrativa", () => {
    expect(
      adminVerifyOrganizationSchema.safeParse({ status: "verified", reason: "ok" }).success
    ).toBe(false);

    expect(
      adminVerifyOrganizationSchema.safeParse({
        status: "verified",
        reason: "Documentación y capacidad operativa verificadas en entrevista.",
      }).success
    ).toBe(true);
  });

  it("valida actualización de perfil y rechaza payloads vacíos o campos ajenos", () => {
    expect(updateMeSchema.safeParse({}).success).toBe(false);
    expect(
      updateMeSchema.safeParse({ displayName: "Ana", platformRoles: ["admin"] }).success
    ).toBe(false);
    expect(
      updateMeSchema.safeParse({
        displayName: "Ana Compost",
        emailNotificationsOptIn: true,
        preferredTimezone: "America/Argentina/Buenos_Aires",
      }).success
    ).toBe(true);
  });
});
