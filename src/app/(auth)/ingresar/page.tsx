import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/features/auth/auth-form";
import { getRequestAuthContext } from "@/lib/http/auth";
import { getPublicSupabaseCredentials } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Ingresar",
  description:
    "Inicio de sesión, registro y recuperación de cuenta en ReCircular con Supabase Auth SSR.",
};

export const dynamic = "force-dynamic";

interface SignInPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const supabaseConfigured = Boolean(getPublicSupabaseCredentials());
  const ctx = await getRequestAuthContext();

  if (ctx?.user) {
    redirect("/perfil");
  }

  const params = await searchParams;
  const initialError =
    params.error === "auth_callback_failed"
      ? "El enlace de autenticación expiró o ya fue utilizado. Solicitá uno nuevo."
      : params.error === "auth_callback_invalid"
        ? "Enlace de autenticación incompleto o inválido."
        : undefined;

  return (
    <div className="mx-auto max-w-lg space-y-5 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-5 sm:p-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight">Acceso a ReCircular</h1>
        <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
          Tu correo nunca se expone públicamente. Los permisos operativos de cooperativas y
          composteras se verifican siempre en servidor y base de datos.
        </p>
      </header>

      <AuthForm
        supabaseConfigured={supabaseConfigured}
        initialError={initialError}
      />
    </div>
  );
}
