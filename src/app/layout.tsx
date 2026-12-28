import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ReCircular — Compostaje y recuperación urbana en CABA",
    template: "%s | ReCircular",
  },
  description:
    "Plataforma de recuperación urbana en CABA con prioridad en residuos orgánicos separados en origen, cooperativas verificadas y composteras con trazabilidad.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.svg", type: "image/svg+xml" },
      { url: "/icons/icon-512.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/icon-192.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#255C43",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-AR">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
