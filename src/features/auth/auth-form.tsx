"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AuthMode = "signin" | "signup" | "recovery";

interface AuthFormProps {
  supabaseConfigured: boolean;
  initialError?: string;
}

export function AuthForm({ supabaseConfigured, initialError }: AuthFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ?? null
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (!supabaseConfigured) {
      setErrorMessage(
        "El proveedor de autenticación no está configurado en este entorno."
      );
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = `${window.location.origin}/auth/callback?next=/perfil`;

      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMessage(
            "No pudimos iniciar sesión. Verificá tu correo y contraseña."
          );
          return;
        }
        router.push("/perfil");
        router.refresh();
        return;
      }

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: callbackUrl,
            data: {
              display_name: displayName.trim(),
            },
          },
        });
        if (error) {
          setErrorMessage(
            "No pudimos crear la cuenta. Revisá los datos e intentá nuevamente."
          );
          return;
        }
        if (data.session) {
          router.push("/perfil");
          router.refresh();
          return;
        }
        setInfoMessage(
          "Cuenta creada. Si el proyecto tiene confirmación por correo habilitada, revisá tu bandeja de entrada para activar la sesión."
        );
        return;
      }

      // Recuperación: nunca enumerar si un correo existe o no.
      await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: callbackUrl,
      });
      setInfoMessage(
        "Si el correo está registrado y el envío de correos está activo, vas a recibir un enlace de recuperación."
      );
    } catch {
      setErrorMessage("Ocurrió un error inesperado al conectar con autenticación.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Modo de acceso"
        className="grid grid-cols-3 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-canvas)] p-1"
      >
        {(
          [
            { key: "signin", label: "Ingresar" },
            { key: "signup", label: "Crear cuenta" },
            { key: "recovery", label: "Recuperar" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={mode === tab.key}
            onClick={() => {
              setMode(tab.key);
              setErrorMessage(null);
              setInfoMessage(null);
            }}
            className={`min-h-11 rounded-lg px-2 text-xs font-semibold transition-colors sm:text-sm ${
              mode === tab.key
                ? "bg-[var(--color-compost)] text-white"
                : "text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!supabaseConfigured ? (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-[var(--color-warning-soft)] p-3.5 text-sm text-[var(--color-warning-ink)]"
        >
          Configurá <code>NEXT_PUBLIC_SUPABASE_URL</code> y{" "}
          <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> en <code>.env.local</code>{" "}
          para activar el inicio de sesión en este entorno.
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {mode === "signup" ? (
          <div className="space-y-1.5">
            <label
              htmlFor="auth-display-name"
              className="block text-sm font-medium text-[var(--color-ink)]"
            >
              Nombre visible
            </label>
            <input
              id="auth-display-name"
              name="displayName"
              type="text"
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ej. Ana Pérez"
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm text-[var(--color-ink)]"
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label
            htmlFor="auth-email"
            className="block text-sm font-medium text-[var(--color-ink)]"
          >
            Correo electrónico
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nombre@ejemplo.com"
            className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm text-[var(--color-ink)]"
          />
        </div>

        {mode !== "recovery" ? (
          <div className="space-y-1.5">
            <label
              htmlFor="auth-password"
              className="block text-sm font-medium text-[var(--color-ink)]"
            >
              Contraseña
            </label>
            <input
              id="auth-password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3.5 text-sm text-[var(--color-ink)]"
            />
          </div>
        ) : null}

        {errorMessage ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-[var(--color-terracotta-soft)] p-3 text-sm font-medium text-[var(--color-terracotta)]"
          >
            {errorMessage}
          </p>
        ) : null}

        {infoMessage ? (
          <p
            role="status"
            className="rounded-xl border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] p-3 text-sm font-medium text-[var(--color-compost)]"
          >
            {infoMessage}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting || !supabaseConfigured}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--color-compost)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-compost-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting
            ? "Procesando..."
            : mode === "signin"
              ? "Iniciar sesión"
              : mode === "signup"
                ? "Crear cuenta"
                : "Enviar enlace de recuperación"}
        </button>
      </form>
    </div>
  );
}
