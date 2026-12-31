"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { STREAM_ICON_PATHS, StreamIcon } from "@/components/icons";
import { CABA_BARRIO_POLYGONS } from "@/lib/geo/caba-barrios";
import type { LatLon } from "@/lib/geo/public-grid";
import type { ListingPublicDto } from "@/lib/validation/listings";
import { STREAM_VISUALS } from "@/components/ui/stream-styles";
import { EARTH_MEAN_RADIUS_M } from "@/lib/geo/public-grid";

interface MapLibreCanvasProps {
  center: LatLon;
  radiusM?: number;
  items: ListingPublicDto[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  styleUrl?: string;
  /** Contenido superpuesto al pie del mapa (p. ej. la publicación elegida). */
  overlay?: ReactNode;
}

export const DEFAULT_OPENFREEMAP_STYLE_URL =
  "https://tiles.openfreemap.org/styles/liberty";

function buildBarriosFallbackGeoJson() {
  return {
    type: "FeatureCollection" as const,
    features: CABA_BARRIO_POLYGONS.map((barrio) => ({
      type: "Feature" as const,
      geometry: {
        type: "Polygon" as const,
        coordinates: [barrio.ring],
      },
      properties: {
        id: barrio.id,
        label: barrio.label,
        commune: barrio.commune,
      },
    })),
  };
}

export const FALLBACK_LOCAL_STYLE: StyleSpecification = {
  version: 8,
  name: "ReCircular CABA Fallback Canvas",
  sources: {
    "caba-barrios": {
      type: "geojson",
      data: buildBarriosFallbackGeoJson(),
    },
  },
  layers: [
    {
      id: "background",
      type: "background",
      paint: {
        "background-color": "#EFECE4",
      },
    },
    {
      id: "caba-barrios-fill",
      type: "fill",
      source: "caba-barrios",
      paint: {
        "fill-color": "#E2E9E1",
        "fill-opacity": 0.7,
      },
    },
    {
      id: "caba-barrios-outline",
      type: "line",
      source: "caba-barrios",
      paint: {
        "line-color": "#7B9988",
        "line-width": 1.25,
      },
    },
  ],
};

function buildRadiusCircleGeoJson(center: LatLon, radiusM: number) {
  const steps = 64;
  const latRad = (center.lat * Math.PI) / 180;
  const dLat = (radiusM / EARTH_MEAN_RADIUS_M) * (180 / Math.PI);
  const dLon = dLat / Math.max(Math.cos(latRad), 0.01);

  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * 2 * Math.PI;
    const lon = center.lon + dLon * Math.cos(angle);
    const lat = center.lat + dLat * Math.sin(angle);
    ring.push([Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
  }

  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        geometry: {
          type: "Polygon" as const,
          coordinates: [ring],
        },
        properties: { radiusM },
      },
    ],
  };
}

function buildCenterPointGeoJson(center: LatLon) {
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [center.lon, center.lat],
        },
        properties: {},
      },
    ],
  };
}

function buildListingsGeoJson(
  items: ListingPublicDto[],
  selectedId: string | null
) {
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
          selected: item.id === selectedId ? 1 : 0,
        },
      })),
  };
}

/** Dibuja en canvas los mismos íconos del listado para usarlos como marcadores. */
function addStreamImages(map: MapLibreMap) {
  const size = 48;
  for (const [stream, paths] of Object.entries(STREAM_ICON_PATHS)) {
    const id = `stream-${stream}`;
    if (map.hasImage(id)) continue;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const path of paths) ctx.stroke(new Path2D(path));
    // pixelRatio 3: 48 px de imagen se ven como 16 px en el mapa.
    map.addImage(id, ctx.getImageData(0, 0, size, size), { pixelRatio: 3 });
  }
}

function zoomForRadius(radiusM: number): number {
  if (radiusM <= 500) return 14.4;
  if (radiusM <= 1000) return 13.5;
  if (radiusM <= 3000) return 12.2;
  if (radiusM <= 5000) return 11.4;
  return 10.6;
}

export function MapLibreCanvas({
  center,
  radiusM = 3000,
  items,
  selectedId,
  onSelect,
  styleUrl,
  overlay,
}: MapLibreCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const latestDataRef = useRef({ center, radiusM, items, selectedId });

  useEffect(() => {
    latestDataRef.current = { center, radiusM, items, selectedId };
  }, [center, radiusM, items, selectedId]);

  const [mapError, setMapError] = useState<string | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);

  const effectiveStyleUrl = styleUrl || DEFAULT_OPENFREEMAP_STYLE_URL;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let fallbackTriggered = false;
    let interactiveBound = false;

    const attachOverlayLayers = (map: MapLibreMap) => {
      if (cancelled) return;
      const {
        center: curCenter,
        radiusM: curRadius,
        items: curItems,
        selectedId: curSelectedId,
      } = latestDataRef.current;

      if (!map.getSource("search-radius")) {
        map.addSource("search-radius", {
          type: "geojson",
          data: buildRadiusCircleGeoJson(curCenter, curRadius),
        });
      }

      if (!map.getLayer("search-radius-fill")) {
        map.addLayer({
          id: "search-radius-fill",
          type: "fill",
          source: "search-radius",
          paint: {
            "fill-color": "#255C43",
            "fill-opacity": 0.08,
          },
        });
      }

      if (!map.getLayer("search-radius-line")) {
        map.addLayer({
          id: "search-radius-line",
          type: "line",
          source: "search-radius",
          paint: {
            "line-color": "#255C43",
            "line-width": 1.75,
            "line-dasharray": [3, 2],
            "line-opacity": 0.7,
          },
        });
      }

      if (!map.getSource("search-center")) {
        map.addSource("search-center", {
          type: "geojson",
          data: buildCenterPointGeoJson(curCenter),
        });
      }

      if (!map.getLayer("search-center-dot")) {
        map.addLayer({
          id: "search-center-dot",
          type: "circle",
          source: "search-center",
          paint: {
            "circle-color": "#255C43",
            "circle-radius": 6,
            "circle-stroke-width": 2.5,
            "circle-stroke-color": "#FFFFFF",
          },
        });
      }

      if (!map.getSource("listings")) {
        map.addSource("listings", {
          type: "geojson",
          data: buildListingsGeoJson(curItems, curSelectedId),
          cluster: true,
          clusterMaxZoom: 14,
          clusterRadius: 48,
        });
      }

      if (!map.getLayer("clusters")) {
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
      }

      if (!map.getLayer("cluster-count")) {
        map.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: "listings",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            // Fuente disponible en el servidor de glifos de OpenFreeMap.
            "text-font": ["Noto Sans Regular"],
            "text-size": 12,
          },
          paint: {
            "text-color": "#FFFFFF",
          },
        });
      }

      if (!map.getLayer("unclustered-point")) {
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
              STREAM_VISUALS.organic.hex,
              "dry",
              STREAM_VISUALS.dry.hex,
              STREAM_VISUALS.reuse.hex,
            ],
            "circle-radius": ["case", ["==", ["get", "selected"], 1], 17, 14],
            "circle-stroke-width": 2.5,
            "circle-stroke-color": "#FFFFFF",
          },
        });
      }

      addStreamImages(map);

      if (!map.getLayer("unclustered-icon")) {
        map.addLayer({
          id: "unclustered-icon",
          type: "symbol",
          source: "listings",
          filter: ["!", ["has", "point_count"]],
          layout: {
            "icon-image": ["concat", "stream-", ["get", "stream"]],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
      }

      if (!interactiveBound) {
        interactiveBound = true;

        map.on("click", "clusters", async (e) => {
          const features = map.queryRenderedFeatures(e.point, {
            layers: ["clusters"],
          });
          const clusterId = features[0]?.properties?.cluster_id as
            | number
            | undefined;
          const source = map.getSource("listings") as
            | {
                getClusterExpansionZoom?: (id: number) => Promise<number>;
              }
            | undefined;
          if (clusterId === undefined || !source?.getClusterExpansionZoom) {
            return;
          }
          const zoom = await source.getClusterExpansionZoom(clusterId);
          const coords = (
            features[0]?.geometry as { coordinates?: [number, number] }
          )?.coordinates;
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

        map.on("mouseenter", "clusters", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "clusters", () => {
          map.getCanvas().style.cursor = "";
        });
        map.on("mouseenter", "unclustered-point", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "unclustered-point", () => {
          map.getCanvas().style.cursor = "";
        });
      }
    };

    const initMap = async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        // MapLibre v6 resuelve el worker relativo a import.meta.url, lo cual falla con chunks
        // hasheados de Next.js Turbopack; apuntamos explícitamente al worker servido en /public.
        maplibregl.setWorkerUrl("/maplibre-gl-worker.js");

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: effectiveStyleUrl,
          center: [
            latestDataRef.current.center.lon,
            latestDataRef.current.center.lat,
          ],
          zoom: zoomForRadius(latestDataRef.current.radiusM),
          attributionControl: false,
        });

        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          "top-right"
        );
        // Con OpenFreeMap la atribución va una sola vez, debajo del mapa. Un
        // proveedor configurado conserva además la suya dentro del mapa.
        if (styleUrl) {
          map.addControl(
            new maplibregl.AttributionControl({ compact: true }),
            "bottom-right"
          );
        }

        map.on("style.load", () => {
          attachOverlayLayers(map);
        });

        map.on("error", () => {
          if (!fallbackTriggered && !map.isStyleLoaded()) {
            fallbackTriggered = true;
            if (!cancelled) {
              setUsingFallback(true);
            }
            map.setStyle(FALLBACK_LOCAL_STYLE);
          }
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
    // Inicializa una vez por estilo; centro, radio e items se actualizan en efectos dedicados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveStyleUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      center: [center.lon, center.lat],
      zoom: zoomForRadius(radiusM),
      duration: 350,
    });
    // Las fuentes solo existen tras `style.load`; `isStyleLoaded()` además es
    // falso mientras cargan teselas y descartaba la actualización.
    const radiusSrc = map.getSource("search-radius") as
      | { setData?: (data: ReturnType<typeof buildRadiusCircleGeoJson>) => void }
      | undefined;
    radiusSrc?.setData?.(buildRadiusCircleGeoJson(center, radiusM));

    const centerSrc = map.getSource("search-center") as
      | { setData?: (data: ReturnType<typeof buildCenterPointGeoJson>) => void }
      | undefined;
    centerSrc?.setData?.(buildCenterPointGeoJson(center));
  }, [center, radiusM]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource("listings") as
      | { setData?: (data: ReturnType<typeof buildListingsGeoJson>) => void }
      | undefined;
    source?.setData?.(buildListingsGeoJson(items, selectedId));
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
      <div className="relative">
        <div
          ref={containerRef}
          aria-label="Mapa interactivo con ubicaciones aproximadas en grilla de 500 metros"
          className="h-80 w-full overflow-hidden rounded-xl border border-[var(--color-sage-border)] sm:h-96"
        />
        {overlay ? (
          <div className="absolute inset-x-2 bottom-2 z-10 sm:right-auto sm:w-80">{overlay}</div>
        ) : null}
      </div>
      <ul aria-label="Referencias del mapa" className="flex flex-wrap gap-3 text-xs">
        {(["organic", "dry", "reuse"] as const).map((stream) => (
          <li key={stream} className="inline-flex items-center gap-1.5">
            <span
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-white"
              style={{ backgroundColor: STREAM_VISUALS[stream].hex }}
            >
              <StreamIcon stream={stream} className="h-4 w-4" />
            </span>
            {stream === "organic" ? "Orgánicos" : STREAM_VISUALS[stream].label}
          </li>
        ))}
      </ul>
      <p className="text-[11px] leading-relaxed text-[var(--color-ink-muted)]">
        El círculo marca el radio de búsqueda; las ubicaciones son aproximadas (500 m).
        <br />
        Atribución: MapLibre GL JS ·{" "}
        {usingFallback ? (
          "Plano local de barrios de CABA (sin conexión al servidor de mapas)."
        ) : styleUrl ? (
          "Proveedor de mapas configurado."
        ) : (
          <>
            <a href="https://openfreemap.org" className="underline">OpenFreeMap</a> ·{" "}
            <a href="https://openmaptiles.org" className="underline">© OpenMapTiles</a> ·{" "}
            <a href="https://www.openstreetmap.org/copyright" className="underline">
              © OpenStreetMap
            </a>
          </>
        )}
      </p>
    </div>
  );
}
