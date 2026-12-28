"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function OfflineRetryButton() {
  const router = useRouter();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleRetry = () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setStatusMessage("Seguís sin conexión. Revisá tus datos móviles o Wi-Fi e intentá de nuevo.");
      return;
    }
    router.push("/");
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={handleRetry}
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--color-compost)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-compost-hover)]"
      >
        Reintentar conexión
      </button>
      {statusMessage ? (
        <p role="status" className="text-sm font-medium text-[var(--color-warning-ink)]">
          {statusMessage}
        </p>
      ) : null}
    </div>
  );
}
