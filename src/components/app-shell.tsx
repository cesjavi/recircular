"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PRIMARY_NAV_ITEMS, isNavItemActive } from "@/lib/navigation";
import { BrandMark, NavIcon } from "./icons";
import { OfflineBanner } from "./offline-banner";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--color-canvas)] text-[var(--color-ink)]">
      <a href="#main-content" className="skip-link">
        Saltar al contenido principal
      </a>

      <OfflineBanner />

      <header className="sticky top-0 z-40 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-lg pr-2 font-semibold tracking-tight text-[var(--color-ink)]"
          >
            <BrandMark className="h-8 w-8 shrink-0" />
            <span className="flex flex-col leading-tight">
              <span className="text-base font-bold">ReCircular</span>
              <span className="text-xs font-normal text-[var(--color-ink-muted)]">
                Compostaje urbano · CABA
              </span>
            </span>
          </Link>

          <nav aria-label="Navegación principal" className="hidden sm:block">
            <ul className="flex items-center gap-1">
              {PRIMARY_NAV_ITEMS.map((item) => {
                const active = isNavItemActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                        active
                          ? "bg-[var(--color-compost)] text-white"
                          : "text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
                      }`}
                    >
                      <NavIcon name={item.icon} className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <span className="inline-flex items-center rounded-full border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--color-compost)] sm:hidden">
            Piloto CABA
          </span>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-24 focus:outline-none sm:px-6 sm:pt-8 sm:pb-12"
      >
        {children}
      </main>

      <footer className="hidden border-t border-[var(--color-border-subtle)] bg-[var(--color-surface)] sm:block">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-5 text-xs text-[var(--color-ink-muted)]">
          <p>
            ReCircular — Piloto de orgánicos separados en origen (CABA). Sin domicilios exactos en
            vistas públicas ni estimaciones sin evidencia.
          </p>
          <div className="flex items-center gap-4">
            <Link href="/offline" className="underline underline-offset-2 hover:text-[var(--color-ink)]">
              Estado sin conexión
            </Link>
            <Link href="/perfil" className="underline underline-offset-2 hover:text-[var(--color-ink)]">
              Roles y privacidad
            </Link>
          </div>
        </div>
      </footer>

      <nav
        aria-label="Navegación móvil"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface)]/98 backdrop-blur-sm sm:hidden"
      >
        <ul className="grid grid-cols-5">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={item.label}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-[var(--color-sage-soft)] font-semibold text-[var(--color-compost)]"
                      : "text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                  }`}
                >
                  <NavIcon name={item.icon} className="h-5 w-5" />
                  <span className="truncate">{item.shortLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
