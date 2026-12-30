"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  OPERATIONS_NAV_ITEMS,
  PRIMARY_NAV_ITEMS,
  isNavItemActive,
} from "@/lib/navigation";
import { BrandMark, ChevronDownIcon, NavIcon } from "./icons";
import { OfflineBanner } from "./offline-banner";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const [opsOpen, setOpsOpen] = useState(false);
  const opsRef = useRef<HTMLDivElement | null>(null);

  const isOpsActive = OPERATIONS_NAV_ITEMS.some((item) =>
    isNavItemActive(pathname, item.href)
  );

  useEffect(() => {
    if (!opsOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (opsRef.current && !opsRef.current.contains(event.target as Node)) {
        setOpsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpsOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [opsOpen]);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--color-canvas)] text-[var(--color-ink)]">
      <a href="#main-content" className="skip-link">
        Saltar al contenido principal
      </a>

      <OfflineBanner />

      <header className="sticky top-0 z-40 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface)]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-xl pr-2 font-semibold tracking-tight text-[var(--color-ink)] transition-opacity hover:opacity-90"
          >
            <BrandMark className="h-9 w-9 shrink-0 shadow-xs" />
            <span className="flex flex-col leading-tight">
              <span className="font-display text-base font-bold tracking-tight">
                ReCircular
              </span>
              <span className="text-[11px] font-medium text-[var(--color-ink-muted)]">
                Compostaje urbano · CABA
              </span>
            </span>
          </Link>

          <div className="hidden items-center gap-1 sm:flex">
            <nav aria-label="Navegación principal">
              <ul className="flex items-center gap-1">
                {PRIMARY_NAV_ITEMS.map((item) => {
                  const active = isNavItemActive(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                          active
                            ? "bg-[var(--color-compost)] text-white shadow-xs"
                            : "text-[var(--color-ink)] hover:bg-[var(--color-sage-soft)]"
                        }`}
                      >
                        <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div ref={opsRef} className="relative ml-1 pl-2 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-px before:bg-[var(--color-border-subtle)]">
              <button
                type="button"
                aria-expanded={opsOpen}
                aria-haspopup="true"
                onClick={() => setOpsOpen((open) => !open)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                  isOpsActive || opsOpen
                    ? "border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] text-[var(--color-compost)]"
                    : "border-transparent text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-soft)] hover:text-[var(--color-ink)]"
                }`}
              >
                <span>Red y trazabilidad</span>
                <ChevronDownIcon
                  className={`h-4 w-4 transition-transform ${
                    opsOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {opsOpen ? (
                <div
                  role="menu"
                  aria-label="Módulos de red y trazabilidad"
                  className="absolute right-0 mt-2 w-72 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-2 shadow-[var(--shadow-elevated)]"
                >
                  {OPERATIONS_NAV_ITEMS.map((item) => {
                    const active = isNavItemActive(pathname, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        role="menuitem"
                        onClick={() => setOpsOpen(false)}
                        className={`block rounded-xl px-3 py-2.5 transition-colors ${
                          active
                            ? "bg-[var(--color-sage-soft)] text-[var(--color-compost)]"
                            : "hover:bg-[var(--color-canvas)]"
                        }`}
                      >
                        <p className="text-sm font-semibold">{item.label}</p>
                        <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                          {item.description}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--color-compost)] sm:hidden">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[var(--color-compost)]"
            />
            Piloto CABA
          </span>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 focus:outline-none sm:px-6 sm:pt-8 sm:pb-14"
      >
        {children}
      </main>

      <footer className="hidden border-t border-[var(--color-border-subtle)] bg-[var(--color-surface)] sm:block">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5 text-xs text-[var(--color-ink-muted)]">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-6 w-6 shrink-0" />
            <p>
              <strong className="font-semibold text-[var(--color-ink)]">ReCircular</strong>{" "}
              — Orgánicos separados en origen (CABA). Sin domicilios exactos en vistas públicas ni
              estimaciones sin evidencia.
            </p>
          </div>
          <nav aria-label="Enlaces del pie de página" className="flex flex-wrap items-center gap-4">
            <Link href="/composteras" className="hover:text-[var(--color-ink)] hover:underline underline-offset-2">
              Composteras
            </Link>
            <Link href="/lotes" className="hover:text-[var(--color-ink)] hover:underline underline-offset-2">
              Lotes
            </Link>
            <Link href="/rutas" className="hover:text-[var(--color-ink)] hover:underline underline-offset-2">
              Rutas
            </Link>
            <Link href="/impacto" className="hover:text-[var(--color-ink)] hover:underline underline-offset-2">
              Impacto
            </Link>
            <Link href="/offline" className="hover:text-[var(--color-ink)] hover:underline underline-offset-2">
              Sin conexión
            </Link>
          </nav>
        </div>
      </footer>

      <nav
        aria-label="Navegación móvil"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface)]/98 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden"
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
                  className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "font-semibold text-[var(--color-compost)]"
                      : "text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                  }`}
                >
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 h-0.5 w-8 rounded-b-full bg-[var(--color-compost)]"
                    />
                  ) : null}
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
