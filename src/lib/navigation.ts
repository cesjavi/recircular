export type NavIconKey = "home" | "map" | "publish" | "pickups" | "profile";

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: NavIconKey;
}

export interface SecondaryNavItem {
  href: string;
  label: string;
  description: string;
}

export const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Inicio", shortLabel: "Inicio", icon: "home" },
  { href: "/mapa", label: "Mapa", shortLabel: "Mapa", icon: "map" },
  { href: "/publicar", label: "Publicar", shortLabel: "Publicar", icon: "publish" },
  {
    href: "/mis-retiros",
    label: "Mis retiros",
    shortLabel: "Retiros",
    icon: "pickups",
  },
  { href: "/perfil", label: "Perfil", shortLabel: "Perfil", icon: "profile" },
] as const;

export const OPERATIONS_NAV_ITEMS: readonly SecondaryNavItem[] = [
  {
    href: "/composteras",
    label: "Composteras y cobertura",
    description: "Sitios receptores verificados, cupos y barrios en CABA",
  },
  {
    href: "/lotes",
    label: "Lotes y balance de masa",
    description: "Trazabilidad de pilas, mediciones y distribución",
  },
  {
    href: "/rutas",
    label: "Rutas y recurrencias",
    description: "Recorridos cooperativos y retiros periódicos",
  },
  {
    href: "/impacto",
    label: "Trazabilidad e impacto",
    description: "Indicadores verificables sin doble conteo",
  },
] as const;

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
