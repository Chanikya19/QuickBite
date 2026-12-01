import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Clock,
  Compass,
  History,
  LocateFixed,
  MapPin,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
} from "lucide-react";
import { api } from "../api/client";
import { useQuickBiteState } from "../hooks/useQuickBiteState";
import { PageTransition } from "../components/MotionPrimitives";
import { MapLibreMap } from "../components/MapLibreMap";
import { ProvenanceChip } from "../components/ProvenanceBadges";
import type { GeoSearchResult } from "../types";

const QUICK_SPOTS = [
  {
    label: "Soho, City of Westminster, London, United Kingdom",
    short_label: "Soho, London",
    latitude: 51.5141,
    longitude: -0.135,
    tag: "Partner kitchen",
  },
  {
    label: "Mill Road, Cambridge, United Kingdom",
    short_label: "Cambridge, UK",
    latitude: 52.2005,
    longitude: 0.1372,
    tag: "Partner biryani",
  },
  {
    label: "Times Square, Manhattan, New York, USA",
    short_label: "Midtown, NYC",
    latitude: 40.758,
    longitude: -73.9855,
    tag: "OSM discovery",
  },
  {
    label: "Shibuya Crossing, Tokyo, Japan",
    short_label: "Shibuya, Tokyo",
    latitude: 35.6595,
    longitude: 139.7004,
    tag: "OSM discovery",
  },
];

const FEATURED_PARTNERS = [
  {
    id: "partner-london-1",
    name: "Soho Hearth Kitchen (Demo Partner)",
    cuisine: "Wood-fired sourdough pizza & Italian",
    area: "18 Berwick Street, Soho, London",
    rating: 4.7,
    prepMin: 14,
    image: "/images/restaurants/cedar-pizza.png",
    lat: 51.5141,
    lon: -0.135,
    locLabel: "Soho, London",
  },
  {
    id: "partner-cambridge-1",
    name: "Cam Spice & Biryani (Demo Partner)",
    cuisine: "Hyderabadi dum biryani & Indian plates",
    area: "42 Mill Road, Cambridge",
    rating: 4.8,
    prepMin: 17,
    image: "/images/restaurants/saffron-ember.png",
    lat: 52.2005,
    lon: 0.1372,
    locLabel: "Cambridge, UK",
  },
];

export function HomeLocationPage() {
  const navigate = useNavigate();
  const { sessionId, location, lastSavedLocation, setLocation } = useQuickBiteState();

  const metaQuery = useQuery({ queryKey: ["meta"], queryFn: api.getMeta });

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<GeoSearchResult[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [mapPickBusy, setMapPickBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [geoPromptVisible, setGeoPromptVisible] = useState(false);

  const selectAndGo = async (
    lat: number,
    lon: number,
    label: string,
    shortLabel: string,
    source: "geolocation" | "manual_search" | "map_pick" | "last_location",
    targetPath = "/nearby"
  ) => {
    const locObj = { latitude: lat, longitude: lon, label, short_label: shortLabel, source };
    setLocation(locObj);
    try {
      await api.saveLocationHistory({ ...locObj, session_id: sessionId });
    } catch {
      // non-blocking history log
    }
    navigate(targetPath);
  };

  // Submit-only geocoding (never per-keystroke!)
  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setStatusError("Enter at least 2 characters to search an address or city.");
      return;
    }
    setSearchBusy(true);
    setStatusError(null);
    try {
      const res = await api.geoSearch(q);
      setSearchResults(res.results);
      if (res.results.length === 0) {
        setStatusError(res.error || `No matching places found for "${q}". Try another city or click the map.`);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Geocoding request failed.");
    } finally {
      setSearchBusy(false);
    }
  };

  const handleRequestGeolocation = () => {
    if (!navigator.geolocation) {
      setStatusError("Browser geolocation is unavailable. Search an address or click the map.");
      return;
    }
    setStatusError(null);
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        let label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
        let short = label;
        try {
          const rev = await api.geoReverse(lat, lon);
          label = rev.label;
          short = rev.short_label;
        } catch {
          // keep formatted coords
        } finally {
          setGeoBusy(false);
        }
        await selectAndGo(lat, lon, label, short, "geolocation");
      },
      (err) => {
        setGeoBusy(false);
        setGeoPromptVisible(false);
        const reason =
          err.code === 1
            ? "Location permission denied."
            : err.code === 3
              ? "Location request timed out."
              : "Could not determine current location.";
        setStatusError(`${reason} Search any address or pick a point directly on the map.`);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleMapPick = async (lat: number, lon: number) => {
    setStatusError(null);
    setMapPickBusy(true);
    let label = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    let short = label;
    try {
      const rev = await api.geoReverse(lat, lon);
      label = rev.label;
      short = rev.short_label;
    } catch {
      // fallback to coordinates
    } finally {
      setMapPickBusy(false);
    }
    await selectAndGo(lat, lon, label, short, "map_pick");
  };

  const styleUrl = metaQuery.data?.openfreemap_style_url || "https://tiles.openfreemap.org/styles/liberty";

  return (
    <PageTransition>
      <div className="space-y-10">
        {/* Hero */}
        <section className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-6 space-y-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1 text-xs font-medium text-accent-text">
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                Location-first · Real OSM Discovery · Quantile DNN ETA
              </span>
              <h1 className="mt-3 text-4xl font-medium tracking-tight text-ink">
                Find real nearby food places and neural ETA
              </h1>
              <p className="mt-2.5 text-base text-secondary leading-relaxed">
                Enter any address worldwide or pick a spot on the map. Order from verified partner kitchens with full cart & payment, or inspect real OpenStreetMap venues with live P10–P90 delivery time forecasts.
              </p>
            </div>

            {/* Geolocation consent explanation */}
            {!geoPromptVisible ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGeoPromptVisible(true)}
                  className="inline-flex items-center gap-2 rounded-control bg-accent px-4 py-2.5 text-sm font-medium text-accent-on hover:bg-accent-hover transition-colors"
                >
                  <LocateFixed className="h-4 w-4" strokeWidth={1.5} />
                  Use my location
                </button>
                {lastSavedLocation && (
                  <button
                    type="button"
                    onClick={() =>
                      selectAndGo(
                        lastSavedLocation.latitude,
                        lastSavedLocation.longitude,
                        lastSavedLocation.label,
                        lastSavedLocation.short_label,
                        "last_location"
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-2.5 text-sm font-medium text-ink hover:border-accent"
                  >
                    <History className="h-4 w-4 text-accent-text" strokeWidth={1.5} />
                    Use last location ({lastSavedLocation.short_label})
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-card border border-accent bg-accent-tint p-4 space-y-2.5">
                <div className="text-sm font-medium text-ink">Why we ask for your location</div>
                <p className="text-xs text-secondary">
                  Coordinates are the single source of truth for querying nearby OpenStreetMap businesses, Open-Meteo weather, and road routes. No city is ever preselected.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={geoBusy}
                    onClick={handleRequestGeolocation}
                    className="rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-accent-on disabled:opacity-60"
                  >
                    {geoBusy ? "Locating..." : "Allow browser location"}
                  </button>
                  <button
                    type="button"
                    disabled={geoBusy}
                    onClick={() => setGeoPromptVisible(false)}
                    className="rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-secondary"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Submit-only manual address search (no per-keystroke autocomplete) */}
            <form onSubmit={handleSearchSubmit} className="space-y-2">
              <label htmlFor="manual-location-input" className="block text-xs font-medium text-secondary">
                Search city, street, or landmark (geocodes on submit)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" strokeWidth={1.5} />
                  <input
                    id="manual-location-input"
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g. Soho, London or Mill Road, Cambridge"
                    className="w-full rounded-control border border-border bg-surface py-2.5 pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchBusy}
                  data-testid="location-search-submit"
                  className="rounded-control border border-border bg-surface px-4 py-2.5 text-sm font-medium text-ink hover:border-accent disabled:opacity-60"
                >
                  {searchBusy ? "Searching..." : "Search"}
                </button>
              </div>
            </form>

            {/* Optional quick-jump chips (never preselected) */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-muted">Quick jump to explore:</div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_SPOTS.map((spot) => (
                  <button
                    key={spot.short_label}
                    type="button"
                    onClick={() =>
                      selectAndGo(spot.latitude, spot.longitude, spot.label, spot.short_label, "manual_search")
                    }
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1 text-xs text-ink hover:border-accent transition-colors"
                  >
                    <Compass className="h-3 w-3 text-accent" strokeWidth={1.5} />
                    <span>{spot.short_label}</span>
                    <span className="text-[10px] text-muted">· {spot.tag}</span>
                  </button>
                ))}
              </div>
            </div>

            {statusError && (
              <div className="rounded-card border border-warning bg-warning-bg p-3 text-xs text-warning-text">
                {statusError}
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="rounded-card border border-border bg-surface divide-y divide-border">
                {searchResults.map((res, idx) => (
                  <button
                    key={`${res.latitude}-${res.longitude}-${idx}`}
                    type="button"
                    data-testid={`geo-result-${idx}`}
                    onClick={() =>
                      selectAndGo(res.latitude, res.longitude, res.label, res.short_label, "manual_search")
                    }
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-panel transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-ink">{res.short_label}</div>
                      <div className="truncate text-xs text-secondary">{res.label}</div>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-accent-text tabular-nums">
                      Select →
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* World-view click-to-pick MapLibre map */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex items-center justify-between text-xs text-secondary">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                <MapPin className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                Click anywhere on the map to pick coordinates
              </span>
              {location && (
                <span className="tabular-nums text-muted">
                  Current: {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
                </span>
              )}
            </div>
            <div className="relative">
              <MapLibreMap
                styleUrl={styleUrl}
                center={location ? [location.longitude, location.latitude] : null}
                zoom={location ? 13 : 1.4}
                onPickCoordinate={handleMapPick}
                heightClass="h-[400px]"
                ariaLabel="World map for choosing coordinates"
              />
              {mapPickBusy && (
                <div className="absolute inset-x-4 bottom-10 rounded-control border border-border bg-surface/95 px-3 py-2 text-xs font-medium text-ink shadow-md">
                  Resolving picked coordinates...
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Featured Verified Partner Kitchens */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-medium text-ink">Featured demo partner kitchens</h2>
              <p className="text-xs text-secondary">
                Verified menus with real dishes, cart & payment checkout, and simulated courier tracking.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {FEATURED_PARTNERS.map((p) => (
              <div
                key={p.id}
                className="group overflow-hidden rounded-card border border-border bg-surface grid sm:grid-cols-12 hover:border-accent transition-colors"
              >
                <div className="sm:col-span-5 h-44 sm:h-48 overflow-hidden bg-panel">
                  <img
                    src={p.image}
                    alt={p.name}
                    width={400}
                    height={300}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="sm:col-span-7 p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <ProvenanceChip provenance="partner" />
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-ink tabular-nums">
                        <Star className="h-3.5 w-3.5 fill-warning text-warning" />
                        {p.rating.toFixed(1)}
                      </span>
                    </div>
                    <h3 className="text-base font-medium text-ink">{p.name}</h3>
                    <p className="text-xs text-secondary">{p.cuisine}</p>
                    <p className="text-[11px] text-muted">{p.area}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                    <span className="inline-flex items-center gap-1 text-xs text-secondary tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                      {p.prepMin}m prep
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        selectAndGo(
                          p.lat,
                          p.lon,
                          p.area,
                          p.locLabel,
                          "manual_search",
                          `/restaurants/${encodeURIComponent(p.id)}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-accent-on hover:bg-accent-hover transition-colors"
                    >
                      <span>Order & ETA</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Three-step explanation */}
        <section className="grid gap-4 sm:grid-cols-3">
          {[
            {
              step: "1. Coordinates first",
              desc: "Share browser GPS, search an address on submit, or click the world map. No city is assumed.",
            },
            {
              step: "2. Honest local discovery",
              desc: "Overpass queries real restaurants, cafes, bakeries, and street food regardless of delivery support.",
            },
            {
              step: "3. Cart, checkout & DNN ETA",
              desc: "Order from demo partners with full cart & payment, or run hypothetical Mode B P10/P50/P90 forecasts.",
            },
          ].map((c) => (
            <div key={c.step} className="rounded-card border border-border bg-surface p-5">
              <div className="text-sm font-medium text-ink">{c.step}</div>
              <p className="mt-1.5 text-xs leading-relaxed text-secondary">{c.desc}</p>
            </div>
          ))}
        </section>

        {/* Honesty notes */}
        <section className="rounded-card border border-border bg-panel p-4 flex items-start gap-3">
          <ShieldAlert className="h-4 w-4 shrink-0 text-warning-text mt-0.5" strokeWidth={1.5} />
          <div className="text-xs text-secondary space-y-1">
            <div className="font-medium text-ink">Data provenance & research disclosure</div>
            <p>
              Nearby businesses come from OpenStreetMap (© OpenStreetMap contributors, ODbL) plus clearly tagged demo partners. Delivery times are predicted by a research Keras DNN trained on synthetic data (23,954 cleaned records) and are not validated against real commercial deliveries.
            </p>
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
