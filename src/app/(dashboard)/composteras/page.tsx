import type { Metadata } from "next";
import { SectionSubNav } from "@/components/ui/primitives";
import { CompostSitesWorkspace } from "@/features/compost/compost-sites-workspace";
import { getRequestAuthContext } from "@/lib/http/auth";
import {
  toCompostSitePublicDto,
  type CompostSitePublicDto,
} from "@/lib/validation/compost-sites";

export const metadata: Metadata = {
  title: "Composteras y cobertura",
  description:
    "Directorio público de composteras verificadas, reglas de recepción, capacidad y zonas de cobertura en CABA.",
};

export const dynamic = "force-dynamic";

export default async function CompostSitesPage() {
  const ctx = await getRequestAuthContext();
  let initialSites: CompostSitePublicDto[] = [];

  if (ctx) {
    const { data } = await ctx.supabase
      .from("compost_sites")
      .select(
        "id, org_id, name, verification_status, active, restrictions, operating_hours, timezone, public_location, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(50);

    initialSites = (data ?? []).map(toCompostSitePublicDto);
  }

  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Composteras y red de cooperativas
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
            Sitios receptores verificados, capacidad disponible en kg y zonas de cobertura acordadas
            en CABA.
          </p>
        </div>

        <SectionSubNav
          label="Secciones de compostaje"
          items={[
            { href: "/composteras", label: "Composteras y cobertura", active: true },
            { href: "/lotes", label: "Lotes y balance de masa", active: false },
          ]}
        />
      </header>

      <CompostSitesWorkspace
        initialSites={initialSites}
        memberships={ctx?.memberships ?? []}
      />
    </div>
  );
}
