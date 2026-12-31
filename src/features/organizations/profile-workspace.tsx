"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { UiPermissionSummary } from "@/lib/permissions";
import type {
  MeDto,
  OrganizationInvitationDto,
  OrganizationMemberDto,
} from "@/lib/validation/auth-orgs";
import type { OrganizationMemberRole, OrganizationType } from "@/types";
import { requestJson } from "@/lib/client/api";
import { useApiAction } from "@/lib/client/use-api-action";
import { VERIFICATION_STATUS_META } from "@/components/ui/stream-styles";

interface ProfileWorkspaceProps {
  initialMe: MeDto;
  uiPermissions: UiPermissionSummary;
}

const ORG_TYPE_LABELS: Record<OrganizationType, string> = {
  cooperative: "Cooperativa de recuperadores",
  compost_operator: "Compostera / huerta receptora",
  business: "Comercio generador",
  condo: "Consorcio",
  community: "Organización comunitaria",
};

const ROLE_LABELS: Record<OrganizationMemberRole, string> = {
  owner: "Propietario",
  dispatcher: "Coordinador",
  collector: "Recuperador",
  operator: "Operador",
  member: "Miembro",
};

export function ProfileWorkspace({
  initialMe,
  uiPermissions,
}: ProfileWorkspaceProps) {
  const router = useRouter();
  const [me, setMe] = useState<MeDto>(initialMe);
  const [displayName, setDisplayName] = useState(initialMe.displayName);
  const [emailOptIn, setEmailOptIn] = useState(
    initialMe.preferences.emailNotificationsOptIn
  );
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  // Solicitud de nueva organización pendiente
  const [orgName, setOrgName] = useState("");
  const [orgType, setOrgType] = useState<OrganizationType>("business");
  const [orgNeighborhood, setOrgNeighborhood] = useState("");
  const [orgFeedback, setOrgFeedback] = useState<string | null>(null);

  // Aceptar invitación por token
  const [inviteTokenInput, setInviteTokenInput] = useState("");
  const [acceptFeedback, setAcceptFeedback] = useState<string | null>(null);

  // Gestión de miembros por organización seleccionada
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [orgMembers, setOrgMembers] = useState<OrganizationMemberDto[]>([]);
  const [orgInvitations, setOrgInvitations] = useState<OrganizationInvitationDto[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrganizationMemberRole>("collector");
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [memberFeedback, setMemberFeedback] = useState<string | null>(null);

  const profileAction = useApiAction({
    onStart: () => setProfileFeedback(null),
    onError: setProfileFeedback,
  });
  const orgAction = useApiAction({
    onStart: () => setOrgFeedback(null),
    onError: setOrgFeedback,
  });
  const inviteAction = useApiAction({
    onStart: () => setAcceptFeedback(null),
    onError: setAcceptFeedback,
  });
  const memberAction = useApiAction({
    onStart: () => setMemberFeedback(null),
    onError: setMemberFeedback,
  });
  const savingProfile = profileAction.busyId !== null;
  const creatingOrg = orgAction.busyId !== null;
  const acceptingInvite = inviteAction.busyId !== null;

  const reloadMe = async () => {
    const result = await requestJson<{ data?: MeDto }>("/api/v1/me", {}, "");
    if (result.ok && result.body.data) setMe(result.body.data);
    router.refresh();
  };

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const json = await profileAction.run<{ data: MeDto }>("profile", {
      url: "/api/v1/me",
      method: "PATCH",
      body: {
        displayName: displayName.trim(),
        emailNotificationsOptIn: emailOptIn,
      },
      fallbackError: "No pudimos actualizar tu perfil.",
    });
    if (!json) return;
    setMe(json.data);
    setProfileFeedback("Perfil actualizado.");
    router.refresh();
  };

  const handleCreateOrganization = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ok = await orgAction.run("org", {
      url: "/api/v1/organizations",
      body: {
        name: orgName.trim(),
        type: orgType,
        contactPublic: orgNeighborhood.trim()
          ? { neighborhood: orgNeighborhood.trim() }
          : {},
      },
      fallbackError: "No pudimos registrar la solicitud.",
    });
    if (!ok) return;
    setOrgName("");
    setOrgNeighborhood("");
    setOrgFeedback(
      "Organización creada en estado pendiente. Requiere verificación administrativa antes de operar retiros de orgánicos."
    );
    await reloadMe();
  };

  const handleAcceptInvitation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ok = await inviteAction.run("invite", {
      url: "/api/v1/organizations/invitations/accept",
      body: { token: inviteTokenInput.trim() },
      fallbackError: "No pudimos aceptar la invitación.",
    });
    if (!ok) return;
    setInviteTokenInput("");
    setAcceptFeedback("Invitación aceptada. Ya figurás en la organización.");
    await reloadMe();
  };

  const refreshMembers = async (organizationId: string) => {
    const fallback = "No pudimos cargar los miembros.";
    const result = await requestJson<{
      data?: {
        members: OrganizationMemberDto[];
        invitations: OrganizationInvitationDto[];
      };
    }>(`/api/v1/organizations/${organizationId}/members`, {}, fallback);
    if (!result.ok || !result.body.data) {
      setMemberFeedback(result.ok ? fallback : result.message);
      return;
    }
    setOrgMembers(result.body.data.members);
    setOrgInvitations(result.body.data.invitations);
  };

  const loadOrgMembers = async (organizationId: string) => {
    setSelectedOrgId(organizationId);
    setIssuedToken(null);
    setMemberFeedback(null);
    await refreshMembers(organizationId);
  };

  const handleInviteMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedOrgId) return;
    setIssuedToken(null);

    const json = await memberAction.run<{ data: { invitationToken: string } }>(
      "member",
      {
        url: `/api/v1/organizations/${selectedOrgId}/members`,
        body: { email: inviteEmail.trim(), role: inviteRole },
        fallbackError: "No pudimos crear la invitación.",
      }
    );
    if (!json) return;
    setInviteEmail("");
    setIssuedToken(json.data.invitationToken);
    setMemberFeedback(
      "Invitación emitida. Compartí el código solo con el correo invitado (solo se muestra una vez)."
    );
    // Sin borrar el código recién emitido, que solo se muestra una vez.
    await refreshMembers(selectedOrgId);
  };

  const selectedMembership = me.memberships.find(
    (m) => m.organizationId === selectedOrgId
  );

  return (
    <div className="space-y-6">
      <section className="card-surface rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Tu cuenta</h2>
            <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
              {me.email ?? "Sin correo público"} · Roles de plataforma:{" "}
              {me.platformRoles.length > 0 ? me.platformRoles.join(", ") : "usuario"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/composteras"
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
            >
              Composteras
            </Link>
            <Link
              href="/lotes"
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
            >
              Lotes
            </Link>
            <Link
              href="/rutas"
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
            >
              Rutas
            </Link>
            <Link
              href="/impacto"
              className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
            >
              Impacto
            </Link>
            {uiPermissions.canAccessAdminPanel ? (
              <>
                <Link
                  href="/admin/organizaciones"
                  className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-compost)] px-3 text-xs font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
                >
                  Verificación
                </Link>
                <Link
                  href="/admin/moderacion"
                  className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-terracotta)] px-3 text-xs font-semibold text-[var(--color-terracotta)] hover:bg-[var(--color-terracotta-soft)]"
                >
                  Moderación
                </Link>
              </>
            ) : null}
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="inline-flex min-h-10 items-center rounded-xl border border-[var(--color-border-subtle)] px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-soft)]"
              >
                Cerrar sesión
              </button>
            </form>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="profile-display-name"
              className="block text-sm font-medium"
            >
              Nombre visible
            </label>
            <input
              id="profile-display-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="min-h-11 w-full max-w-md rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
            />
          </div>

          <label className="flex min-h-11 items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={emailOptIn}
              onChange={(e) => setEmailOptIn(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-compost)]"
            />
            <span>
              Aceptar avisos por correo cuando se habilite el proveedor transaccional (opt-in)
            </span>
          </label>

          {profileFeedback ? (
            <p role="status" className="text-sm font-medium text-[var(--color-compost)]">
              {profileFeedback}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)] disabled:opacity-50"
          >
            {savingProfile ? "Guardando..." : "Guardar perfil"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6">
        <h2 className="text-lg font-bold">Mis organizaciones</h2>
        {me.memberships.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--color-ink-muted)]">
            Todavía no pertenecés a ninguna organización. Podés solicitar el alta de una
            organización pendiente o aceptar una invitación con código.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {me.memberships.map((m) => (
              <li
                key={m.organizationId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-[var(--color-ink)]">
                    {m.organizationName}
                  </p>
                  <p className="text-xs text-[var(--color-ink-muted)]">
                    {ORG_TYPE_LABELS[m.organizationType]} · Rol: {ROLE_LABELS[m.role]} · Estado:{" "}
                    <strong>
                      {VERIFICATION_STATUS_META[m.verificationStatus]?.label ??
                        m.verificationStatus}
                    </strong>
                  </p>
                </div>
                {m.status === "active" &&
                (m.role === "owner" || m.role === "dispatcher") ? (
                  <button
                    type="button"
                    onClick={() => void loadOrgMembers(m.organizationId)}
                    className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] px-3.5 text-xs font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
                  >
                    Gestionar equipo
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {selectedOrgId && selectedMembership ? (
          <div className="mt-5 space-y-4 rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)]/50 p-4">
            <h3 className="text-sm font-bold">
              Equipo de {selectedMembership.organizationName}
            </h3>

            <p className="text-xs text-[var(--color-ink-muted)]">
              Miembros registrados: {orgMembers.length} · Invitaciones emitidas:{" "}
              {orgInvitations.length}
            </p>

            {selectedMembership.role === "owner" ? (
              <form onSubmit={handleInviteMember} className="grid gap-3 sm:grid-cols-3">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="correo@organizacion.org"
                  aria-label="Correo del invitado"
                  className="min-h-11 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                />
                <select
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as OrganizationMemberRole)
                  }
                  aria-label="Rol a invitar"
                  className="min-h-11 rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
                >
                  <option value="dispatcher">Coordinador</option>
                  <option value="collector">Recuperador</option>
                  <option value="operator">Operador</option>
                  <option value="member">Miembro</option>
                </select>
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)]"
                >
                  Emitir invitación
                </button>
              </form>
            ) : null}

            {memberFeedback ? (
              <p role="status" className="text-xs font-medium text-[var(--color-compost)]">
                {memberFeedback}
              </p>
            ) : null}

            {issuedToken ? (
              <div className="rounded-xl border border-[var(--color-border-subtle)] bg-white p-3 text-xs">
                <p className="font-semibold">Código de invitación de un solo uso:</p>
                <code className="mt-1 block break-all text-[var(--color-ink)]">
                  {issuedToken}
                </code>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
          <h2 className="text-base font-bold">Solicitar alta de organización</h2>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            Toda organización comienza en estado <strong>pendiente</strong> hasta ser verificada por
            administración.
          </p>
          <form onSubmit={handleCreateOrganization} className="mt-4 space-y-3">
            <input
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="Nombre de la organización o comercio"
              aria-label="Nombre de la organización"
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
            />
            <select
              value={orgType}
              onChange={(e) => setOrgType(e.target.value as OrganizationType)}
              aria-label="Tipo de organización"
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
            >
              {Object.entries(ORG_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <input
              type="text"
              maxLength={80}
              value={orgNeighborhood}
              onChange={(e) => setOrgNeighborhood(e.target.value)}
              placeholder="Barrio de referencia en CABA (opcional, sin dirección)"
              aria-label="Barrio de referencia"
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
            />
            {orgFeedback ? (
              <p role="status" className="text-xs font-medium text-[var(--color-compost)]">
                {orgFeedback}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={creatingOrg}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-compost-hover)] disabled:opacity-50"
            >
              {creatingOrg ? "Enviando..." : "Crear solicitud pendiente"}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5">
          <h2 className="text-base font-bold">Aceptar invitación por código</h2>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
            El código solo funciona con el correo electrónico al que fue emitido y no otorga
            permisos administrativos globales.
          </p>
          <form onSubmit={handleAcceptInvitation} className="mt-4 space-y-3">
            <input
              type="text"
              required
              minLength={32}
              value={inviteTokenInput}
              onChange={(e) => setInviteTokenInput(e.target.value)}
              placeholder="Pegá el código de invitación"
              aria-label="Código de invitación"
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm"
            />
            {acceptFeedback ? (
              <p role="status" className="text-xs font-medium text-[var(--color-compost)]">
                {acceptFeedback}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={acceptingInvite}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[var(--color-compost)] px-4 text-sm font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)] disabled:opacity-50"
            >
              {acceptingInvite ? "Verificando..." : "Aceptar invitación"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
