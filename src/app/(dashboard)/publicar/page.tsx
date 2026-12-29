import type { Metadata } from "next";
import Link from "next/link";
import { PublishListingForm } from "@/features/listings/publish-listing-form";
import { parsePublicEnv } from "@/lib/env/public";
import { getRequestAuthContext } from "@/lib/http/auth";
import { toMaterialDto } from "@/lib/http/listing-mappers";
import type { MaterialDto } from "@/lib/validation/listings";

export const metadata: Metadata = {
  title: "Publicar",
  description:
    "Publicación de orgánicos separados en origen en CABA con control de privacidad, grilla de 500 m y reglas de higiene.",
};

export const dynamic = "force-dynamic";

const FALLBACK_MATERIALS: MaterialDto[] = [
  {
    id: "fallback-coffee",
    code: "coffee_grounds",
    stream: "organic",
    label: "Borra de café",
    description: "Borra de café separada en origen.",
    riskLevel: "low",
    enabled: true,
  },
  {
    id: "fallback-veg",
    code: "vegetable_scraps",
    stream: "organic",
    label: "Restos vegetales crudos",
    description: "Restos limpios de frutas y verduras.",
    riskLevel: "low",
    enabled: true,
  },
  {
    id: "fallback-yerba",
    code: "yerba_mate",
    stream: "organic",
    label: "Yerba mate usada",
    description: "Yerba mate escurrida y limpia.",
    riskLevel: "low",
    enabled: true,
  },
];

export default async function PublishPage() {
  const ctx = await getRequestAuthContext();
  let materials: MaterialDto[] = FALLBACK_MATERIALS;

  if (ctx) {
    const { data } = await ctx.supabase
      .from("materials")
      .select("id, code, stream, label, description, risk_level, enabled")
      .eq("enabled", true)
      .order("stream", { ascending: true })
      .order("label", { ascending: true });

    if (data && data.length > 0) {
      materials = data.map(toMaterialDto);
    }
  }

  const isAuthenticated = Boolean(ctx?.user);
  const aiAssistEnabled = parsePublicEnv().NEXT_PUBLIC_AI_ASSIST_ENABLED;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Publicar material
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Creá un borrador y publicalo cuando esté listo. El servidor deriva una ubicación pública
          en grilla de 500 m y resguarda tu dirección exacta y notas privadas bajo RLS.
        </p>
      </header>

      {!isAuthenticated ? (
        <aside className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4 text-sm">
          <p className="text-[var(--color-ink-muted)]">
            Iniciá sesión para guardar borradores, adjuntar fotos sin EXIF y publicar materiales.
          </p>
          <Link
            href="/ingresar"
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--color-compost)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-compost-hover)]"
          >
            Ingresar o crear cuenta
          </Link>
        </aside>
      ) : null}

      <PublishListingForm
        materials={materials}
        isAuthenticated={isAuthenticated}
        aiAssistEnabled={aiAssistEnabled}
      />
    </div>
  );
}
