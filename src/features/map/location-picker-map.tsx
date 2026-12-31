"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import {
  CABA_NEIGHBORHOOD_PRESETS,
  DEFAULT_CABA_CENTER,
} from "@/lib/geo/geocoder";
import type { LatLon } from "@/lib/geo/public-grid";
import {
  DEFAULT_OPENFREEMAP_STYLE_URL,
  FALLBACK_LOCAL_STYLE,
} from "./maplibre-canvas";

interface LocationPickerMapProps {
  value: LatLon | null;
  onChange: (location: LatLon) => void;
}

function toLocation(lngLat: { lat: number; lng: number }): LatLon {
  return {
    lat: Number(lngLat.lat.toFixed(6)),
    lon: Number(lngLat.lng.toFixed(6)),
  };
}

export function LocationPickerMap({ value, onChange }: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  }, [value, onChange]);

  useEffect(() => {
    let cancelled = false;
    let fallbackTriggered = false;

    const initMap = async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        maplibregl.setWorkerUrl("/maplibre-gl-worker.js");
        const start = valueRef.current ?? DEFAULT_CABA_CENTER;
        const map = new maplibregl.Map({
          container: containerRef.current,
          style:
            process.env.NEXT_PUBLIC_MAP_STYLE_URL ||
            DEFAULT_OPENFREEMAP_STYLE_URL,
          center: [start.lon, start.lat],
          zoom: 13,
        });
        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          "top-right"
        );
        // La atribución arranca plegada (botón "i") para no tapar el mapa.
        map.once("load", () => {
          const credits = containerRef.current?.querySelector(
            ".maplibregl-ctrl-attrib"
          );
          credits?.classList.remove("maplibregl-compact-show");
          credits?.removeAttribute("open");
        });
        map.on("error", () => {
          if (!fallbackTriggered && !map.isStyleLoaded()) {
            fallbackTriggered = true;
            map.setStyle(FALLBACK_LOCAL_STYLE);
          }
        });

        const marker = new maplibregl.Marker({
          color: "#255C43",
          draggable: true,
        });
        marker.on("dragend", () => {
          onChangeRef.current(toLocation(marker.getLngLat()));
        });
        map.on("click", (e) => {
          onChangeRef.current(toLocation(e.lngLat));
        });

        mapRef.current = map;
        markerRef.current = marker;
        setReady(true);
      } catch {
        if (!cancelled) setMapError(true);
      }
    };

    void initMap();

    return () => {
      cancelled = true;
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!ready || !map || !marker) return;
    if (!value) {
      marker.remove();
      return;
    }
    marker.setLngLat([value.lon, value.lat]).addTo(map);
    if (!map.getBounds().contains([value.lon, value.lat])) {
      map.easeTo({ center: [value.lon, value.lat], duration: 350 });
    }
  }, [value, ready]);

  if (mapError) {
    return (
      <p
        role="status"
        className="rounded-xl border border-amber-300 bg-[var(--color-warning-soft)] p-3 text-sm text-[var(--color-warning-ink)]"
      >
        No pudimos iniciar el mapa. Cargá las coordenadas a mano.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <label className="block space-y-1 text-xs font-medium">
        <span>Acercar el mapa a un barrio</span>
        <select
          defaultValue=""
          onChange={(e) => {
            const preset = CABA_NEIGHBORHOOD_PRESETS.find(
              (item) => item.id === e.target.value
            );
            if (!preset) return;
            mapRef.current?.easeTo({
              center: [preset.location.lon, preset.location.lat],
              zoom: 15,
              duration: 350,
            });
          }}
          className="min-h-11 w-full rounded-xl border border-[var(--color-border-subtle)] bg-white px-3 text-sm"
        >
          <option value="">Elegí un barrio…</option>
          {CABA_NEIGHBORHOOD_PRESETS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <div
        ref={containerRef}
        aria-label="Mapa para marcar el punto de entrega"
        className="h-72 w-full overflow-hidden rounded-xl border border-[var(--color-sage-border)]"
      />
      <button
        type="button"
        onClick={() => {
          const map = mapRef.current;
          if (map) onChange(toLocation(map.getCenter()));
        }}
        className="inline-flex min-h-11 items-center rounded-xl border border-[var(--color-compost)] px-4 text-sm font-semibold text-[var(--color-compost)] hover:bg-[var(--color-sage-soft)]"
      >
        Marcar el centro del mapa
      </button>
    </div>
  );
}
