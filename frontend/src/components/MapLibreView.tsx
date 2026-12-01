import React, { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useQuery } from "@tanstack/react-query";
import { api } from "../services/api";
import type { NearbyRestaurant } from "../types";

interface MapLibreViewProps {
  pickup?: { lat: number; lng: number; name: string };
  dropoff?: { lat: number; lng: number; address?: string };
  driver?: { lat: number; lng: number; name?: string };
  routeGeometry?: [number, number][];
  trafficLevel?: string;
  interactivePicker?: boolean;
  onLocationChange?: (lat: number, lng: number) => void;
  nearbyRestaurants?: NearbyRestaurant[];
  activeDeliveries?: Array<{
    order_id: number;
    order_code: string;
    restaurant_name: string;
    driver_lat: number;
    driver_lng: number;
    status: string;
    current_remaining_eta_min: number;
  }>;
  heightClass?: string;
}

export const MapLibreView: React.FC<MapLibreViewProps> = ({
  pickup,
  dropoff,
  driver,
  routeGeometry = [],
  trafficLevel = "Moderate",
  interactivePicker = false,
  onLocationChange,
  nearbyRestaurants,
  activeDeliveries,
  heightClass = "h-72 sm:h-80",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const driverMarkerRef = useRef<maplibregl.Marker | null>(null);
  const dropoffMarkerRef = useRef<maplibregl.Marker | null>(null);
  const extraMarkersRef = useRef<maplibregl.Marker[]>([]);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const { data: mapConfig } = useQuery({
    queryKey: ["map-config"],
    queryFn: () => api.getMapConfig(),
    staleTime: 300_000,
  });

  useEffect(() => {
    if (!containerRef.current || !mapConfig || mapRef.current) return;

    try {
      if (typeof maplibregl.setWorkerUrl === "function") {
        maplibregl.setWorkerUrl(maplibreWorkerUrl);
      }
      const tileTemplate = mapConfig.tile_url.startsWith("/")
        ? `${window.location.origin}${mapConfig.tile_url}`
        : mapConfig.tile_url;

      const sources: Record<string, maplibregl.SourceSpecification> = {
        "basemap-tiles": {
          type: "raster",
          tiles: [tileTemplate],
          tileSize: 256,
          attribution: mapConfig.attribution,
        },
      };

      const layers: maplibregl.LayerSpecification[] = [
        {
          id: "basemap-layer",
          type: "raster",
          source: "basemap-tiles",
          minzoom: 0,
          maxzoom: 19,
        },
      ];

      if (mapConfig.traffic_tile_url) {
        const trafficUrl = mapConfig.traffic_tile_url.startsWith("/")
          ? `${window.location.origin}${mapConfig.traffic_tile_url}`
          : mapConfig.traffic_tile_url;
        sources["traffic-tiles"] = {
          type: "raster",
          tiles: [trafficUrl],
          tileSize: 256,
        };
        layers.push({
          id: "traffic-overlay",
          type: "raster",
          source: "traffic-tiles",
          paint: { "raster-opacity": 0.65 },
        });
      }

      const initialCenter: [number, number] = dropoff
        ? [dropoff.lng, dropoff.lat]
        : activeDeliveries && activeDeliveries.length > 0
          ? [activeDeliveries[0].driver_lng, activeDeliveries[0].driver_lat]
          : [0, 20];

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: {
          version: 8,
          sources,
          layers,
        },
        center: initialCenter,
        zoom: dropoff ? (interactivePicker ? 14 : 13) : 1.6,
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

      map.on("error", () => {
        // Ignore non-fatal tile errors when offline
      });

      map.on("load", () => {
        if (routeGeometry.length >= 2) {
          const routeColor =
            trafficLevel === "Severe" || trafficLevel === "High"
              ? "#E85D3F"
              : trafficLevel === "Moderate"
                ? "#D99A31"
                : "#26845B";

          map.addSource("delivery-route", {
            type: "geojson",
            data: {
              type: "Feature",
              properties: {},
              geometry: {
                type: "LineString",
                coordinates: routeGeometry,
              },
            },
          });

          map.addLayer({
            id: "delivery-route-casing",
            type: "line",
            source: "delivery-route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": "#FFFFFF", "line-width": 8 },
          });

          map.addLayer({
            id: "delivery-route-line",
            type: "line",
            source: "delivery-route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": routeColor, "line-width": 4.5 },
          });
        }

        if (pickup) {
          const el = document.createElement("div");
          el.className =
            "flex h-7 w-7 items-center justify-center rounded-full bg-[#20201E] text-[10px] font-bold text-white ring-2 ring-white shadow";
          el.textContent = "R";
          new maplibregl.Marker({ element: el })
            .setLngLat([pickup.lng, pickup.lat])
            .setPopup(new maplibregl.Popup({ offset: 16 }).setText(pickup.name))
            .addTo(map);
        }

        if (dropoff || interactivePicker) {
          const dropEl = document.createElement("div");
          dropEl.className =
            "flex h-7 w-7 items-center justify-center rounded-full bg-[#26845B] text-[10px] font-bold text-white ring-2 ring-white shadow";
          dropEl.textContent = "C";
          const dropMarker = new maplibregl.Marker({
            element: dropEl,
            draggable: interactivePicker,
          });
          if (dropoff) {
            dropMarker.setLngLat([dropoff.lng, dropoff.lat]).addTo(map);
          }

          if (interactivePicker && onLocationChange) {
            dropMarker.on("dragend", () => {
              const pos = dropMarker.getLngLat();
              onLocationChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
            });
            map.on("click", (ev: maplibregl.MapMouseEvent) => {
              dropMarker.setLngLat(ev.lngLat).addTo(map);
              onLocationChange(Number(ev.lngLat.lat.toFixed(6)), Number(ev.lngLat.lng.toFixed(6)));
            });
          }
          dropoffMarkerRef.current = dropMarker;
        }

        if (driver) {
          const drvEl = document.createElement("div");
          drvEl.className =
            "flex h-8 w-8 items-center justify-center rounded-full bg-[#E85D3F] text-[10px] font-bold text-white ring-4 ring-[#FFF0EB] shadow-md";
          drvEl.textContent = "D";
          driverMarkerRef.current = new maplibregl.Marker({ element: drvEl })
            .setLngLat([driver.lng, driver.lat])
            .setPopup(new maplibregl.Popup({ offset: 16 }).setText(driver.name || "Driver"))
            .addTo(map);
        }

        if (pickup && dropoff) {
          const bounds = new maplibregl.LngLatBounds();
          bounds.extend([pickup.lng, pickup.lat]);
          bounds.extend([dropoff.lng, dropoff.lat]);
          if (driver) bounds.extend([driver.lng, driver.lat]);
          for (const pt of routeGeometry) bounds.extend(pt);
          map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 400 });
        }

        setMapLoaded(true);
      });

      mapRef.current = map;
    } catch (err) {
      setMapError(err instanceof Error ? err.message : "Map rendering unavailable in this browser.");
    }

    return () => {
      for (const m of extraMarkersRef.current) m.remove();
      extraMarkersRef.current = [];
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setMapLoaded(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapConfig]);

  // Update dropoff, driver & route dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (driver && driverMarkerRef.current) {
      driverMarkerRef.current.setLngLat([driver.lng, driver.lat]);
    }
    if (dropoff && dropoffMarkerRef.current) {
      dropoffMarkerRef.current.setLngLat([dropoff.lng, dropoff.lat]).addTo(map);
      if (interactivePicker) {
        map.flyTo({ center: [dropoff.lng, dropoff.lat], zoom: Math.max(map.getZoom(), 13.5), duration: 350 });
      }
    }
    const src = map.getSource("delivery-route") as maplibregl.GeoJSONSource | undefined;
    if (src && routeGeometry.length >= 2) {
      src.setData({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: routeGeometry },
      });
    }
  }, [driver?.lat, driver?.lng, dropoff?.lat, dropoff?.lng, routeGeometry, interactivePicker]);

  // Render nearby restaurant pins or active live delivery pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    for (const m of extraMarkersRef.current) m.remove();
    extraMarkersRef.current = [];

    const bounds = new maplibregl.LngLatBounds();
    let hasBounds = false;

    if (dropoff) {
      bounds.extend([dropoff.lng, dropoff.lat]);
      hasBounds = true;
    }

    if (nearbyRestaurants && nearbyRestaurants.length > 0) {
      nearbyRestaurants.slice(0, 30).forEach((rest) => {
        const el = document.createElement("div");
        el.className = rest.is_verified_partner
          ? "flex h-6 w-6 items-center justify-center rounded-full bg-[#E85D3F] text-[10px] font-bold text-white ring-2 ring-white shadow cursor-pointer"
          : "flex h-5 w-5 items-center justify-center rounded-full bg-[#4B5563] text-[9px] font-semibold text-white ring-2 ring-white shadow cursor-pointer";
        el.textContent = rest.is_verified_partner ? "P" : "•";
        const label = rest.is_verified_partner
          ? `${rest.name} (Verified Partner • ${rest.distance_km} km • ~${rest.estimated_delivery_min ?? "?"} min)`
          : `${rest.name} (OpenStreetMap • ${rest.distance_km} km • Ordering unavailable)`;
        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([rest.longitude, rest.latitude])
          .setPopup(new maplibregl.Popup({ offset: 12 }).setText(label))
          .addTo(map);
        extraMarkersRef.current.push(marker);
        bounds.extend([rest.longitude, rest.latitude]);
        hasBounds = true;
      });
    }

    if (activeDeliveries && activeDeliveries.length > 0) {
      activeDeliveries.forEach((del) => {
        const el = document.createElement("div");
        el.className =
          "flex h-7 w-7 items-center justify-center rounded-full bg-[#E85D3F] text-[10px] font-bold text-white ring-2 ring-white shadow cursor-pointer";
        el.textContent = "D";
        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([del.driver_lng, del.driver_lat])
          .setPopup(
            new maplibregl.Popup({ offset: 14 }).setText(
              `${del.order_code} • ${del.restaurant_name} (${del.status}, ${Math.round(del.current_remaining_eta_min)}m)`
            )
          )
          .addTo(map);
        extraMarkersRef.current.push(marker);
        bounds.extend([del.driver_lng, del.driver_lat]);
        hasBounds = true;
      });
    }

    if (hasBounds && !pickup && !interactivePicker) {
      map.fitBounds(bounds, { padding: 48, maxZoom: 14.5, duration: 400 });
    }
  }, [mapLoaded, nearbyRestaurants, activeDeliveries, dropoff?.lat, dropoff?.lng, pickup, interactivePicker]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6]">
      {mapError ? (
        <div className={`flex ${heightClass} items-center justify-center p-6 text-center text-xs text-[#77736D]`}>
          MapLibre preview unavailable ({mapError}).
          {dropoff ? ` Coordinates: ${dropoff.lat.toFixed(4)}, ${dropoff.lng.toFixed(4)}` : ""}
        </div>
      ) : (
        <div ref={containerRef} className={`w-full ${heightClass}`} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE7E2] bg-white px-3.5 py-2 text-[11px] text-[#77736D]">
        <div className="flex flex-wrap items-center gap-3">
          {pickup && (
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#20201E]" /> Restaurant
            </span>
          )}
          {(driver || (activeDeliveries && activeDeliveries.length > 0)) && (
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#E85D3F]" /> Driver
            </span>
          )}
          {dropoff && (
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#26845B]" /> Your Location
            </span>
          )}
          {nearbyRestaurants && (
            <>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#E85D3F]" /> Verified Partner
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#4B5563]" /> OSM Venue
              </span>
            </>
          )}
        </div>
        <span>
          {mapConfig?.provider === "tomtom"
            ? "TomTom Maps & Traffic"
            : "OpenStreetMap Tiles (Non-Commercial)"}
        </span>
      </div>
    </div>
  );
};
