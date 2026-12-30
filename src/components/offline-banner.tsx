"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WifiOffIcon } from "./icons";

export function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const syncStatus = () => {
      setIsOffline(typeof navigator !== "undefined" && !navigator.onLine);
    };

    syncStatus();
    window.addEventListener("online", syncStatus);
    window.addEventListener("offline", syncStatus);

    return () => {
      window.removeEventListener("online", syncStatus);
      window.removeEventListener("offline", syncStatus);
    };
  }, []);

  if (!isOffline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] px-4 py-2.5 text-sm text-[var(--color-warning-ink)]"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-medium">
          <WifiOffIcon className="h-4 w-4 shrink-0" />
          Sin conexión a internet. Las publicaciones, reservas y retiros requieren red activa.
        </span>
        <Link
          href="/offline"
          className="font-semibold underline underline-offset-2 hover:opacity-80"
        >
          Ver ayuda sin conexión
        </Link>
      </div>
    </div>
  );
}
