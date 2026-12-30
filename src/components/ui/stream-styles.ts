import type { MaterialStream, OrganizationType } from "@/types";

export interface StreamVisualStyle {
  label: string;
  shortLabel: string;
  hex: string;
  badgeClass: string;
  accentBorderClass: string;
  activeChipClass: string;
  calloutClass: string;
}

export const STREAM_VISUALS: Record<MaterialStream, StreamVisualStyle> = {
  organic: {
    label: "Orgánicos (prioritario)",
    shortLabel: "Orgánicos",
    hex: "#255C43",
    badgeClass:
      "bg-[var(--color-sage-soft)] text-[var(--color-compost)] border border-[var(--color-sage-border)]",
    accentBorderClass: "border-l-4 border-l-[var(--color-compost)]",
    activeChipClass:
      "border-[var(--color-compost)] bg-[var(--color-compost)] text-white shadow-xs",
    calloutClass:
      "border-[var(--color-sage-border)] bg-[var(--color-sage-soft)] text-[var(--color-compost)]",
  },
  dry: {
    label: "Reciclables secos",
    shortLabel: "Secos",
    hex: "#2C5E7A",
    badgeClass:
      "bg-[var(--color-dry-soft)] text-[var(--color-dry)] border border-[var(--color-dry-border)]",
    accentBorderClass: "border-l-4 border-l-[var(--color-dry)]",
    activeChipClass:
      "border-[var(--color-dry)] bg-[var(--color-dry)] text-white shadow-xs",
    calloutClass:
      "border-[var(--color-dry-border)] bg-[var(--color-dry-soft)] text-[var(--color-dry)]",
  },
  reuse: {
    label: "Objetos reutilizables",
    shortLabel: "Reutilizables",
    hex: "#A94E30",
    badgeClass:
      "bg-[var(--color-terracotta-soft)] text-[var(--color-terracotta)] border border-[var(--color-terracotta-border)]",
    accentBorderClass: "border-l-4 border-l-[var(--color-terracotta)]",
    activeChipClass:
      "border-[var(--color-terracotta)] bg-[var(--color-terracotta)] text-white shadow-xs",
    calloutClass:
      "border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]",
  },
};

export const VERIFICATION_STATUS_META: Record<
  string,
  { label: string; tone: "success" | "warning" | "danger" | "neutral" }
> = {
  verified: { label: "Verificada", tone: "success" },
  pending: { label: "Pendiente de verificación", tone: "warning" },
  rejected: { label: "Rechazada", tone: "danger" },
  suspended: { label: "Suspendida", tone: "danger" },
};

export const ORG_TYPE_ES: Record<OrganizationType | string, string> = {
  cooperative: "Cooperativa de recuperadores",
  compost_operator: "Compostera / huerta receptora",
  business: "Comercio generador",
  condo: "Consorcio",
  community: "Organización comunitaria",
};
