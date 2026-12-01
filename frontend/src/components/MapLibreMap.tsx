import React, { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import * as maplibregl from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useTheme } from "../hooks/useTheme";

export interface MapMarkerItem {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  isPartner: boolean;
  subtitle?: string;
}

interface MapLibreMapProps {
  styleUrl: string;
  center: [number, number] | null; // [lng, lat] or null for world view
  zoom?: number;
  markers?: MapMarkerItem[];
  selectedId?: string | null;
  hoveredId?: string | null;
  routeCoordinates?: number[][];
  animateRoute?: boolean;
  routeReplayKey?: number;
  heatmapPoints?: Array<{ latitude: number; longitude: number }>;
  onPickCoordinate?: (lat: number, lon: number) => void;
  onSelectMarker?: (id: string) => void;
  heightClass?: string;
  ariaLabel?: string;
}

function sliceLineByProgress(coords: number[][], t: number): { partial: number[][]; tip: number[] } {
  if (coords.length < 2) {
    return { partial: coords, tip: coords[0] || [0, 0] };
  }
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0) return { partial: [coords[0], coords[0]], tip: coords[0] };
  if (clamped >= 1) return { partial: coords, tip: coords[coords.length - 1] };

  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const dx = coords[i + 1][0] - coords[i][0];
    const dy = coords[i + 1][1] - coords[i][1];
    const len = Math.hypot(dx, dy);
    segLengths.push(len);
    total += len;
  }
  if (total <= 1e-9) return { partial: coords, tip: coords[coords.length - 1] };

  const target = clamped * total;
  let acc = 0;
  const partial: number[][] = [coords[0]];
  for (let i = 0; i < segLengths.length; i++) {
    const seg = segLengths[i];
    if (acc + seg >= target) {
      const localT = seg > 0 ? (target - acc) / seg : 1;
      const tip = [
        coords[i][0] + (coords[i + 1][0] - coords[i][0]) * localT,
        coords[i][1] + (coords[i + 1][1] - coords[i][1]) * localT,
      ];
      partial.push(tip);
      return { partial, tip };
    }
    acc += seg;
    partial.push(coords[i + 1]);
  }
  return { partial: coords, tip: coords[coords.length - 1] };
}

export function MapLibreMap({
  styleUrl,
  center,
  zoom = 13,
  markers = [],
  selectedId = null,
  hoveredId = null,
  routeCoordinates,
  animateRoute = false,
  routeReplayKey = 0,
  heatmapPoints,
  onPickCoordinate,
  onSelectMarker,
  heightClass = "h-[380px]",
  ariaLabel = "Interactive OpenFreeMap view",
}: MapLibreMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const centerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lastCenteredRef = useRef<string | null>(null);
  const lastSelectedFlyRef = useRef<string | null>(null);
  const [mapReadySeq, setMapReadySeq] = useState(0);
  const [mapError, setMapError] = useState<string | null>(null);
  const { tokens } = useTheme();
  const reducedMotion = useReducedMotion();

  // Initialize MapLibre once per styleUrl
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let map: maplibregl.Map;
    const validCenter =
      center && Number.isFinite(center[0]) && Number.isFinite(center[1]) ? center : null;
    try {
      if (typeof maplibregl.setWorkerUrl === "function") {
        maplibregl.setWorkerUrl(maplibreWorkerUrl);
      }
      map = new maplibregl.Map({
        container: containerRef.current,
        style: styleUrl,
        center: validCenter || [0, 20],
        zoom: validCenter ? zoom : 1.4,
        attributionControl: false,
      });
      if (validCenter) {
        lastCenteredRef.current = `${validCenter[0].toFixed(5)},${validCenter[1].toFixed(5)},${zoom}`;
      }
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(
        new maplibregl.AttributionControl({
          compact: true,
          customAttribution: "OpenFreeMap, OpenMapTiles, © OpenStreetMap contributors",
        }),
        "bottom-right"
      );
      map.once("load", () => {
        map.resize();
      });
      map.on("error", () => {
        // Ignore remote tile fetch errors in offline CI so UI stays graceful
      });
      mapRef.current = map;
      setMapReadySeq((s) => s + 1);
      setMapError(null);
    } catch (err) {
      setMapError(err instanceof Error ? err.message : "Interactive map unavailable in this browser.");
      return;
    }

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      if (centerMarkerRef.current) {
        centerMarkerRef.current.remove();
        centerMarkerRef.current = null;
      }
      lastCenteredRef.current = null;
      lastSelectedFlyRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [styleUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Click-to-pick listener
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onPickCoordinate) return;
    const handler = (e: maplibregl.MapMouseEvent) => {
      onPickCoordinate(e.lngLat.lat, e.lngLat.lng);
    };
    map.on("click", handler);
    return () => {
      map.off("click", handler);
    };
  }, [onPickCoordinate, mapReadySeq]);

  // Smooth flyTo & confirmed-location pin when center updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
      const key = `${center[0].toFixed(5)},${center[1].toFixed(5)},${zoom}`;
      if (lastCenteredRef.current !== key && (!routeCoordinates || routeCoordinates.length < 2)) {
        map.flyTo({ center, zoom, duration: 450, essential: true });
        lastCenteredRef.current = key;
      }
      const coordLabel = `Your location (${center[1].toFixed(4)}, ${center[0].toFixed(4)})`;
      if (!centerMarkerRef.current) {
        const el = document.createElement("div");
        el.setAttribute("aria-label", "Your confirmed location");
        el.title = coordLabel;
        el.style.width = "16px";
        el.style.height = "16px";
        el.style.borderRadius = "9999px";
        el.style.backgroundColor = tokens.text;
        el.style.border = `3px solid ${tokens.surface}`;
        el.style.boxShadow = "0 0 0 4px rgba(199, 67, 38, 0.25), 0 2px 6px rgba(0,0,0,0.35)";
        centerMarkerRef.current = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat(center)
          .setPopup(new maplibregl.Popup({ offset: 14 }).setText(coordLabel))
          .addTo(map);
      } else {
        centerMarkerRef.current.setLngLat(center);
        centerMarkerRef.current.getElement().title = coordLabel;
        const popup = centerMarkerRef.current.getPopup();
        if (popup) popup.setText(coordLabel);
      }
    } else if (centerMarkerRef.current) {
      centerMarkerRef.current.remove();
      centerMarkerRef.current = null;
    }
  }, [center, zoom, routeCoordinates, tokens.surface, tokens.text, mapReadySeq]);

  // Sync restaurant markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    markers.forEach((item) => {
      if (!Number.isFinite(item.longitude) || !Number.isFinite(item.latitude)) return;
      const isSelected = item.id === selectedId || item.id === hoveredId;
      const el = document.createElement("button");
      el.type = "button";
      el.setAttribute("aria-label", item.name);
      el.title = item.subtitle ? `${item.name} — ${item.subtitle}` : item.name;
      el.style.width = isSelected ? "18px" : "13px";
      el.style.height = isSelected ? "18px" : "13px";
      el.style.borderRadius = "9999px";
      el.style.border = `2px solid ${tokens.surface}`;
      el.style.backgroundColor = item.isPartner ? tokens.success : tokens.accent;
      el.style.boxShadow = "0 1px 4px rgba(0,0,0,0.28)";
      el.style.cursor = "pointer";
      el.style.transition = "transform 120ms ease";
      if (isSelected) el.style.transform = "scale(1.25)";

      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelectMarker?.(item.id);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([item.longitude, item.latitude]);

      if (item.subtitle) {
        marker.setPopup(new maplibregl.Popup({ offset: 14 }).setText(`${item.name} · ${item.subtitle}`));
      }

      marker.addTo(map);
      markersRef.current.push(marker);
    });
  }, [markers, selectedId, hoveredId, onSelectMarker, tokens.accent, tokens.success, tokens.surface, mapReadySeq]);

  // Fly to selected marker smoothly only when selectedId changes (and not showing a route)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId || (routeCoordinates && routeCoordinates.length >= 2)) return;
    if (lastSelectedFlyRef.current === selectedId) return;
    const target = markers.find((m) => m.id === selectedId);
    if (target) {
      lastSelectedFlyRef.current = selectedId;
      map.flyTo({ center: [target.longitude, target.latitude], zoom: Math.max(map.getZoom(), 14), duration: 400 });
    }
  }, [selectedId, markers, routeCoordinates, mapReadySeq]);

  // Route polyline layer (with optional progressive draw-in + moving signal beacon)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !routeCoordinates || routeCoordinates.length < 2) return;

    let rafId = 0;
    let cancelled = false;

    const applyRoute = () => {
      if (cancelled) return;
      try {
        const fullGeojson = {
          type: "Feature" as const,
          properties: {},
          geometry: { type: "LineString" as const, coordinates: routeCoordinates },
        };

        if (animateRoute) {
          const straightGeojson = {
            type: "Feature" as const,
            properties: {},
            geometry: {
              type: "LineString" as const,
              coordinates: [routeCoordinates[0], routeCoordinates[routeCoordinates.length - 1]],
            },
          };
          const straightSrc = map.getSource("qb-straight") as maplibregl.GeoJSONSource | undefined;
          if (straightSrc) {
            straightSrc.setData(straightGeojson);
          } else {
            map.addSource("qb-straight", { type: "geojson", data: straightGeojson });
            map.addLayer({
              id: "qb-straight-line",
              type: "line",
              source: "qb-straight",
              layout: { "line-cap": "round" },
              paint: {
                "line-color": tokens.muted,
                "line-width": 1.75,
                "line-dasharray": [2, 3],
                "line-opacity": 0.65,
              },
            });
          }

          const baseSrc = map.getSource("qb-route-base") as maplibregl.GeoJSONSource | undefined;
          if (baseSrc) {
            baseSrc.setData(fullGeojson);
          } else {
            map.addSource("qb-route-base", { type: "geojson", data: fullGeojson });
            map.addLayer({
              id: "qb-route-base-line",
              type: "line",
              source: "qb-route-base",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": tokens.accent,
                "line-width": 4,
                "line-opacity": 0.2,
              },
            });
          }
        }

        const existing = map.getSource("qb-route") as maplibregl.GeoJSONSource | undefined;
        if (!existing) {
          map.addSource("qb-route", { type: "geojson", data: fullGeojson });
          map.addLayer({
            id: "qb-route-line",
            type: "line",
            source: "qb-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": tokens.accent, "line-width": 4.5 },
          });
        } else if (!animateRoute || reducedMotion) {
          existing.setData(fullGeojson);
        }

        if (animateRoute) {
          const tipInit = routeCoordinates[reducedMotion ? routeCoordinates.length - 1 : 0];
          const beaconGeojson = {
            type: "Feature" as const,
            properties: {},
            geometry: { type: "Point" as const, coordinates: tipInit },
          };
          const beaconSrc = map.getSource("qb-route-beacon") as maplibregl.GeoJSONSource | undefined;
          if (!beaconSrc) {
            map.addSource("qb-route-beacon", { type: "geojson", data: beaconGeojson });
            map.addLayer({
              id: "qb-route-beacon-halo",
              type: "circle",
              source: "qb-route-beacon",
              paint: {
                "circle-radius": 11,
                "circle-color": tokens.accent,
                "circle-opacity": 0.25,
              },
            });
            map.addLayer({
              id: "qb-route-beacon-core",
              type: "circle",
              source: "qb-route-beacon",
              paint: {
                "circle-radius": 5,
                "circle-color": tokens.accent,
                "circle-stroke-width": 2,
                "circle-stroke-color": tokens.surface,
              },
            });
          } else if (reducedMotion) {
            beaconSrc.setData(beaconGeojson);
          }
        }

        const bounds = new maplibregl.LngLatBounds();
        routeCoordinates.forEach((c) => bounds.extend([c[0], c[1]]));
        map.fitBounds(bounds, { padding: 48, duration: 450 });

        if (animateRoute && !reducedMotion) {
          const durationMs = 1400;
          const start = performance.now();
          const tick = (now: number) => {
            if (cancelled) return;
            const rawT = Math.min(1, (now - start) / durationMs);
            const eased = 1 - Math.pow(1 - rawT, 2.4);
            const { partial, tip } = sliceLineByProgress(routeCoordinates, eased);
            const routeSrc = map.getSource("qb-route") as maplibregl.GeoJSONSource | undefined;
            const beaconSrc = map.getSource("qb-route-beacon") as maplibregl.GeoJSONSource | undefined;
            if (routeSrc) {
              routeSrc.setData({
                type: "Feature",
                properties: {},
                geometry: { type: "LineString", coordinates: partial },
              });
            }
            if (beaconSrc) {
              beaconSrc.setData({
                type: "Feature",
                properties: {},
                geometry: { type: "Point", coordinates: tip },
              });
            }
            if (rawT < 1) {
              rafId = requestAnimationFrame(tick);
            }
          };
          rafId = requestAnimationFrame(tick);
        }
      } catch {
        // Style may not be loaded in offline environments
      }
    };

    if (map.isStyleLoaded()) applyRoute();
    else map.once("load", applyRoute);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [routeCoordinates, animateRoute, routeReplayKey, reducedMotion, tokens.accent, tokens.muted, tokens.surface, mapReadySeq]);

  // Density heatmap layer for Geospatial Analytics
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !heatmapPoints || heatmapPoints.length === 0) return;

    const applyHeat = () => {
      try {
        const fc = {
          type: "FeatureCollection" as const,
          features: heatmapPoints.map((pt) => ({
            type: "Feature" as const,
            properties: { weight: 1 },
            geometry: { type: "Point" as const, coordinates: [pt.longitude, pt.latitude] },
          })),
        };
        const existing = map.getSource("qb-heatmap") as maplibregl.GeoJSONSource | undefined;
        if (existing) {
          existing.setData(fc);
        } else {
          map.addSource("qb-heatmap", { type: "geojson", data: fc });
          map.addLayer({
            id: "qb-heatmap-layer",
            type: "heatmap",
            source: "qb-heatmap",
            paint: {
              "heatmap-weight": 1,
              "heatmap-intensity": 1.2,
              "heatmap-radius": 24,
              "heatmap-opacity": 0.78,
              "heatmap-color": [
                "interpolate",
                ["linear"],
                ["heatmap-density"],
                0,
                "rgba(232,93,63,0)",
                0.4,
                tokens.warning,
                1,
                tokens.accent,
              ],
            },
          });
        }
        const bounds = new maplibregl.LngLatBounds();
        heatmapPoints.forEach((pt) => bounds.extend([pt.longitude, pt.latitude]));
        map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 400 });
      } catch {
        // Style may not be loaded in offline environments
      }
    };

    if (map.isStyleLoaded()) applyHeat();
    else map.once("load", applyHeat);
  }, [heatmapPoints, tokens.accent, tokens.warning, mapReadySeq]);

  return (
    <div className={`relative w-full overflow-hidden rounded-card border border-border bg-panel ${heightClass}`}>
      {mapError ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-6 text-center text-xs text-secondary">
          <div className="font-medium text-ink">Map preview unavailable</div>
          <div>{mapError}</div>
          {center && (
            <div className="tabular-nums text-muted">
              Coordinates: {center[1].toFixed(4)}, {center[0].toFixed(4)}
            </div>
          )}
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" aria-label={ariaLabel} />
      )}
    </div>
  );
}
