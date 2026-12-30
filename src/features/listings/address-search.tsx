"use client";

import { useState } from "react";
import type { AddressCandidate } from "@/lib/geo/georef";
import type { LatLon } from "@/lib/geo/public-grid";

interface AddressSearchProps {
  address: string;
  onSelect: (location: LatLon) => void;
}

interface SearchResult {
  address: string;
  candidates: AddressCandidate[];
  message: string;
}

export function AddressSearch({ address, onSelect }: AddressSearchProps) {
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  // Los resultados de una dirección anterior dejan de mostrarse al editarla.
  const current = result?.address === address ? result : null;

  const search = async () => {
    setSearching(true);
    let candidates: AddressCandidate[] = [];
    let message = "No pudimos buscar la dirección. Marcá el punto en el mapa.";
    try {
      const response = await fetch("/api/v1/geo/address", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: address.trim() }),
      });
      const json = (await response.json()) as {
        data?: AddressCandidate[];
        error?: { message: string };
      };
      if (response.ok && json.data) {
        candidates = json.data;
        const [only] = candidates;
        if (!only) {
          message =
            "No encontramos esa dirección en CABA. Probá con calle y altura, o marcá el punto en el mapa.";
        } else if (candidates.length === 1) {
          onSelect(only.location);
          message = `Marcamos ${only.label}. Revisá el punto en el mapa.`;
        } else {
          message = "Elegí una de las coincidencias:";
        }
      } else if (json.error) {
        message = json.error.message;
      }
    } catch {
      // Se mantiene el mensaje por defecto.
    } finally {
      setSearching(false);
    }
    setResult({ address, candidates, message });
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={searching || address.trim().length < 4}
        onClick={() => void search()}
        className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] px-4 text-sm font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {searching ? "Buscando..." : "Buscar dirección en el mapa"}
      </button>
      <p className="text-xs text-[var(--color-ink-muted)]">
        Al buscar, la dirección se envía a Georef (servicio público del Estado argentino).
      </p>
      <p role="status" className="text-xs font-medium">
        {current?.message}
      </p>
      {current && current.candidates.length > 1 ? (
        <ul className="space-y-1">
          {current.candidates.map((candidate) => (
            <li key={candidate.label}>
              <button
                type="button"
                onClick={() => onSelect(candidate.location)}
                className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 py-2 text-left text-xs hover:bg-[var(--color-sage-soft)]"
              >
                {candidate.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
