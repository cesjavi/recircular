export type NavIconKey = "home" | "map" | "publish" | "pickups" | "profile";

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: NavIconKey;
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

export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
