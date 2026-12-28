"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { LatLon } from "@/lib/geo/public-grid";
import type { ListingPublicDto } from "@/lib/validation/listings";

interface MapLibreCanvasProps {
  center: LatLon;
  items: ListingPublicDto[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  styleUrl?: string;
}

const FALLBACK_LOCAL_STYLE: StyleSpecification = {
  version: 8,
  name: "ReCircular CABA Local Canvas",
  sources: {},
  layers: [
    {
      id: "background",
      type: "background",
      paint: {
        "background-color": "#EFECE4",
      },
    },
  ],
};

function buildGeoJson(items: ListingPublicDto[]) {
  return {
    type: "FeatureCollection" as const,
    features: items
      .filter((item) => item.publicLocation !== null)
      .map((item) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [item.publicLocation!.lon, item.publicLocation!.lat],
        },
        properties: {
          id: item.id,
          title: item.title,
          stream: item.stream,
          materialLabel: item.materialLabel,
        },
      })),
  };
}

export function MapLibreCanvas({
  center,
  items,
  selectedId,
  onSelect,
  styleUrl,
}: MapLibreCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;

    const initMap = async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: styleUrl || FALLBACK_LOCAL_STYLE,
          center: [center.lon, center.lat],
          zoom: 12.5,
          attributionControl: false,
        });

        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          "top-right"
        );
        map.addControl(
          new maplibregl.AttributionControl({
            compact: false,
            customAttribution: styleUrl
              ? "MapLibre GL JS · Proveedor configurado · Grilla pública 500 m"
              : "MapLibre GL JS · Lienzo local CABA (sin tiles comunitarios) · Grilla pública 500 m",
          }),
          "bottom-right"
        );

        map.on("load", () => {
          if (cancelled) return;

          map.addSource("listings", {
            type: "geojson",
            data: buildGeoJson(items),
            cluster: true,
            clusterMaxZoom: 14,
            clusterRadius: 48,
          });

          map.addLayer({
            id: "clusters",
            type: "circle",
            source: "listings",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": "#255C43",
              "circle-radius": [
                "step",
                ["get", "point_count"],
                18,
                10,
                22,
                30,
                28,
              ],
              "circle-stroke-width": 2,
              "circle-stroke-color": "#FAF7F2",
            },
          });

          map.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: "listings",
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-size": 12,
            },
            paint: {
              "text-color": "#FFFFFF",
            },
          });

          map.addLayer({
            id: "unclustered-point",
            type: "circle",
            source: "listings",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": [
                "match",
                ["get", "stream"],
                "organic",
                "#255C43",
                "dry",
                "#3B6E8C",
                "#A94E30",
              ],
              "circle-radius": 9,
              "circle-stroke-width": 2,
              "circle-stroke-color": "#FFFFFF",
            },
          });

          map.on("click", "clusters", async (e) => {
            const features = map.queryRenderedFeatures(e.point, {
              layers: ["clusters"],
            });
            const clusterId = features[0]?.properties?.cluster_id as
              | number
              | undefined;
            const source = map.getSource("listings") as
              | {
                  getClusterExpansionZoom?: (
                    id: number
                  ) => Promise<number>;
                }
              | undefined;
            if (clusterId === undefined || !source?.getClusterExpansionZoom) {
              return;
            }
            const zoom = await source.getClusterExpansionZoom(clusterId);
            const coords = (features[0]?.geometry as { coordinates?: [number, number] })
              ?.coordinates;
            if (coords) {
              map.easeTo({ center: coords, zoom });
            }
          });

          map.on("click", "unclustered-point", (e) => {
            const id = e.features?.[0]?.properties?.id as string | undefined;
            if (id) {
              onSelect(id);
            }
          });
        });

        map.on("error", () => {
          // Mantener interacción disponible incluso si un estilo externo falla.
        });

        mapRef.current = map;
      } catch {
        if (!cancelled) {
          setMapError(
            "Tu navegador o dispositivo no pudo iniciar el mapa interactivo (WebGL). Usá la vista de Lista accesible."
          );
        }
      }
    };

    void initMap();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Inicializa una vez por estilo; las actualizaciones de centro/items usan efectos dedicados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ center: [center.lon, center.lat], duration: 350 });
  }, [center.lat, center.lon]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const source = map.getSource("listings") as
      | { setData?: (data: ReturnType<typeof buildGeoJson>) => void }
      | undefined;
    source?.setData?.(buildGeoJson(items));
  }, [items, selectedId]);

  if (mapError) {
    return (
      <div
        role="status"
        className="rounded-xl border border-amber-300 bg-[var(--color-warning-soft)] p-5 text-sm text-[var(--color-warning-ink)]"
      >
        {mapError}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        aria-label="Mapa interactivo con ubicaciones aproximadas en grilla de 500 metros"
        className="h-80 w-full overflow-hidden rounded-xl border border-[var(--color-sage-border)] sm:h-96"
      />
      <p className="text-xs text-[var(--color-ink-muted)]">
        Atribución: MapLibre GL JS ·{" "}
        {styleUrl
          ? "Estilo de proveedor autorizado configurado."
          : "Lienzo base local CABA (sin servidores comunitarios gratuitos)."}{" "}
        Marcadores agrupados sobre grilla pública de 500 m.
      </p>
    </div>
  );
}
