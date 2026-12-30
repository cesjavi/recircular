import Link from "next/link";
import type { ReactNode } from "react";

export type BadgeTone =
  | "success"
  | "info"
  | "warning"
  | "danger"
  | "neutral";

const BADGE_TONE_CLASSES: Record<BadgeTone, string> = {
  success:
    "border border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] text-[var(--color-compost)]",
  info: "border border-[var(--color-dry-border)] bg-[var(--color-dry-soft)] text-[var(--color-dry)]",
  warning:
    "border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]",
  danger:
    "border border-[var(--color-terracotta-border)] bg-[var(--color-terracotta-soft)] text-[var(--color-terracotta)]",
  neutral:
    "border border-[var(--color-border-subtle)] bg-[var(--color-surface-soft)] text-[var(--color-ink-muted)]",
};

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${BADGE_TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function AlertBanner({
  tone = "info",
  children,
  action,
}: {
  tone?: "success" | "danger" | "warning" | "info";
  children: ReactNode;
  action?: ReactNode;
}) {
  const role = tone === "danger" ? "alert" : "status";
  const styles: Record<"success" | "danger" | "warning" | "info", string> = {
    success:
      "border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] text-[var(--color-compost)]",
    danger:
      "border-[var(--color-terracotta-border)] bg-[var(--color-terracotta-soft)] text-[var(--color-terracotta)]",
    warning:
      "border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]",
    info: "border-[var(--color-dry-border)] bg-[var(--color-dry-soft)] text-[var(--color-dry)]",
  };

  return (
    <div
      role={role}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium ${styles[tone]}`}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export interface SectionTabItem {
  href: string;
  label: string;
  active: boolean;
}

export function SectionSubNav({
  label,
  items,
}: {
  label: string;
  items: readonly SectionTabItem[];
}) {
  return (
    <nav
      aria-label={label}
      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-1 shadow-2xs"
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={`inline-flex min-h-10 items-center rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
            item.active
              ? "bg-[var(--color-compost)] text-white"
              : "text-[var(--color-ink-muted)] hover:bg-[var(--color-sage-soft)] hover:text-[var(--color-ink)]"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export interface StepItem {
  id: string;
  label: string;
}

export function StatusStepper({
  steps,
  currentIndex,
  isException = false,
  isCancelled = false,
}: {
  steps: readonly StepItem[];
  currentIndex: number;
  isException?: boolean;
  isCancelled?: boolean;
}) {
  return (
    <ol
      aria-label="Progreso de estado"
      className="grid gap-2"
      style={{
        gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`,
      }}
    >
      {steps.map((step, idx) => {
        const done = !isCancelled && idx < currentIndex;
        const active = !isCancelled && idx === currentIndex;
        const barColor = isCancelled
          ? "bg-[var(--color-border-subtle)]"
          : isException && active
            ? "bg-[var(--color-terracotta)]"
            : done || active
              ? "bg-[var(--color-compost)]"
              : "bg-[var(--color-surface-soft)]";

        return (
          <li key={step.id} className="min-w-0 space-y-1">
            <div className={`h-1.5 w-full rounded-full ${barColor}`} />
            <p
              className={`truncate text-[11px] leading-tight ${
                active
                  ? isException
                    ? "font-bold text-[var(--color-terracotta)]"
                    : "font-bold text-[var(--color-compost)]"
                  : done
                    ? "font-medium text-[var(--color-ink)]"
                    : "text-[var(--color-ink-muted)]"
              }`}
            >
              {step.label}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div
      aria-hidden="true"
      className="space-y-3 rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-4 motion-safe:animate-pulse"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="h-5 w-28 rounded-full bg-[var(--color-surface-soft)]" />
        <div className="h-4 w-16 rounded-md bg-[var(--color-surface-soft)]" />
      </div>
      <div className="h-5 w-3/4 rounded-md bg-[var(--color-surface-soft)]" />
      {Array.from({ length: Math.max(1, lines - 1) }).map((_, i) => (
        <div
          key={i}
          className={`h-3.5 rounded-md bg-[var(--color-surface-soft)] ${
            i % 2 === 0 ? "w-full" : "w-2/3"
          }`}
        />
      ))}
    </div>
  );
}
