import { z } from "zod";
import type {
  InvitationStatus,
  MemberStatus,
  OrganizationMemberRole,
  OrganizationType,
  PlatformRoleType,
  ProfileStatus,
  VerificationStatus,
} from "@/types";

export const uuidSchema = z.uuid("Identificador UUID inválido.");

export const organizationTypeSchema = z.enum([
  "cooperative",
  "business",
  "condo",
  "compost_operator",
  "community",
]);

export const organizationMemberRoleSchema = z.enum([
  "owner",
  "dispatcher",
  "collector",
  "operator",
  "member",
]);

export const memberStatusSchema = z.enum(["active", "inactive", "revoked"]);

export const adminVerificationStatusSchema = z.enum([
  "verified",
  "rejected",
  "suspended",
]);

const contactPublicSchema = z
  .object({
    website: z.url("URL inválida.").max(200).optional(),
    instagram: z.string().trim().min(1).max(80).optional(),
    publicChannel: z.string().trim().min(2).max(120).optional(),
    neighborhood: z.string().trim().min(2).max(80).optional(),
  })
  .strict();

export const updateMeSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, "El nombre debe tener al menos 2 caracteres.")
      .max(100, "El nombre no puede superar 100 caracteres.")
      .optional(),
    emailNotificationsOptIn: z.boolean().optional(),
    preferredTimezone: z
      .string()
      .trim()
      .regex(/^[A-Za-z_]+\/[A-Za-z0-9_/-]+$/, "Zona horaria IANA inválida.")
      .max(64)
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.displayName !== undefined ||
      data.emailNotificationsOptIn !== undefined ||
      data.preferredTimezone !== undefined,
    "Debe enviarse al menos un campo para actualizar."
  );

export const createOrganizationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "El nombre debe tener al menos 2 caracteres.")
      .max(140, "El nombre no puede superar 140 caracteres."),
    type: organizationTypeSchema,
    contactPublic: contactPublicSchema.optional(),
  })
  .strict();

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(140).optional(),
    contactPublic: contactPublicSchema.optional(),
  })
  .strict()
  .refine(
    (data) => data.name !== undefined || data.contactPublic !== undefined,
    "Debe enviarse al menos un campo para actualizar."
  );

export const inviteMemberSchema = z
  .object({
    email: z.email("Correo electrónico inválido.").max(254).transform((e) => e.toLowerCase()),
    role: organizationMemberRoleSchema,
    expiresInHours: z.number().int().min(1).max(168).optional().default(72),
  })
  .strict();

export const acceptInvitationSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(32, "Token de invitación inválido.")
      .max(256),
  })
  .strict();

export const updateMemberSchema = z
  .object({
    role: organizationMemberRoleSchema.optional(),
    status: memberStatusSchema.optional(),
  })
  .strict()
  .refine(
    (data) => data.role !== undefined || data.status !== undefined,
    "Debe indicarse rol o estado a modificar."
  );

export const adminVerifyOrganizationSchema = z
  .object({
    status: adminVerificationStatusSchema,
    reason: z
      .string()
      .trim()
      .min(3, "Ingresá un motivo auditable de al menos 3 caracteres.")
      .max(500, "El motivo no puede superar 500 caracteres."),
  })
  .strict();

// --- DTOs explícitos (separados de los registros SQL) ---

export interface MeMembershipDto {
  organizationId: string;
  organizationName: string;
  organizationType: OrganizationType;
  verificationStatus: VerificationStatus;
  role: OrganizationMemberRole;
  status: MemberStatus;
}

export interface MeDto {
  id: string;
  email: string | null;
  displayName: string;
  status: ProfileStatus;
  preferences: {
    emailNotificationsOptIn: boolean;
    preferredTimezone: string;
  };
  platformRoles: PlatformRoleType[];
  memberships: MeMembershipDto[];
}

export interface OrganizationPublicDto {
  id: string;
  name: string;
  type: OrganizationType;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  contactPublic: Record<string, unknown>;
  createdAt: string;
}

export interface OrganizationMemberDto {
  organizationId: string;
  userId: string;
  role: OrganizationMemberRole;
  status: MemberStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationInvitationDto {
  id: string;
  organizationId: string;
  email: string;
  role: OrganizationMemberRole;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
}
