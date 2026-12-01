import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowUpDown, Clock, MapPin, Search, Sparkles, Utensils } from "lucide-react";
import { api } from "../api/client";
import { useQuickBiteState } from "../hooks/useQuickBiteState";
import { PageTransition, SkeletonBlock, StaggerItem } from "../components/MotionPrimitives";
import { MapLibreMap } from "../components/MapLibreMap";
import { ProvenanceChip } from "../components/ProvenanceBadges";
import { evaluateOpeningHours } from "../utils/openingHours";

function RestaurantThumb({ imageUrl, name, cuisineGroup }: { imageUrl?: string | null; name: string; cuisineGroup: string }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        onError={() => setImgFailed(true)}
        className="h-16 w-16 shrink-0 rounded-control object-cover border border-border bg-panel"
      />
    );
  }

  return (
    <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-control border border-border bg-panel text-secondary">
      <Utensils className="h-4 w-4 text-accent" strokeWidth={1.5} />
      <span className="mt-1 text-[9px] font-medium uppercase tracking-wider text-muted px-1 truncate max-w-full">
        {cuisineGroup.replace(/_/g, " ").slice(0, 8)}
      </span>
    </div>
  );
}

export function NearbyPage() {
  const { location, radiusKm, setRadiusKm } = useQuickBiteState();
  const [search, setSearch] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [category, setCategory] = useState("");
  const [partnersOnly, setPartnersOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"nearest" | "eta">("nearest");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const metaQuery = useQuery({ queryKey: ["meta"], queryFn: api.getMeta });

  const nearbyQuery = useQuery({
    queryKey: ["discover-nearby", location?.latitude, location?.longitude, radiusKm, cuisine, category, search],
    queryFn: () =>
      api.discoverNearby({
        lat: location!.latitude,
        lon: location!.longitude,
        radius_km: radiusKm,
        cuisine: cuisine || undefined,
        category: category || undefined,
        search: search.trim() || undefined,
      }),
    enabled: Boolean(location),
  });

  const sortedRestaurants = useMemo(() => {
    let list = [...(nearbyQuery.data?.restaurants || [])];
    if (partnersOnly) {
      list = list.filter((r) => r.is_partner);
    }
    if (sortBy === "eta") {
      list.sort((a, b) => a.distance_km * 2.3 + a.assumed_prep_time_min - (b.distance_km * 2.3 + b.assumed_prep_time_min));
    } else {
      list.sort((a, b) => {
        if (a.is_partner !== b.is_partner) return a.is_partner ? -1 : 1;
        return a.distance_km - b.distance_km;
      });
    }
    return list;
  }, [nearbyQuery.data, sortBy, partnersOnly]);

  const selectedRestaurant = useMemo(
    () => sortedRestaurants.find((r) => r.id === selectedId) || null,
    [sortedRestaurants, selectedId]
  );

  if (!location) {
    return (
      <PageTransition>
        <div className="rounded-card border border-border bg-surface p-8 text-center">
          <h1 className="text-xl font-medium text-ink">No location selected yet</h1>
          <p className="mt-2 text-sm text-secondary">
            Pick coordinates or search an address first — QuickBite never assumes a hardcoded city.
          </p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-control bg-accent px-4 py-2 text-sm font-medium text-accent-on no-underline"
          >
            Choose location
          </Link>
        </div>
      </PageTransition>
    );
  }

  const data = nearbyQuery.data;
  const styleUrl = metaQuery.data?.openfreemap_style_url || "https://tiles.openfreemap.org/styles/liberty";
  const radiusOptions = metaQuery.data?.radius_options_km || [2, 5, 10, 15, 20];
  const cuisineOptions = metaQuery.data?.cuisine_groups || [];
  const hasPartnerNearby = (nearbyQuery.data?.restaurants || []).some((r) => r.is_partner);

  return (
    <PageTransition>
      <div className="space-y-5">
        {/* Top location & controls header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-secondary">
              <MapPin className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
              <span>{location.label}</span>
              <Link to="/" className="ml-2 font-medium text-accent-text underline">
                Change
              </Link>
            </div>
            <h1 className="mt-1 text-2xl font-medium tracking-tight text-ink">
              Nearby food businesses{" "}
              <span data-testid="nearby-count" className="text-secondary text-lg tabular-nums">
                ({sortedRestaurants.length})
              </span>
            </h1>
            <p className="text-xs text-muted">
              Showing all discovered places regardless of delivery availability. Partner kitchens appear first when in range.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {/* Radius selector */}
            <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-control border border-border bg-surface p-1 text-xs">
              <span className="px-2 text-muted shrink-0">Radius</span>
              {radiusOptions.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRadiusKm(r)}
                  data-testid={`radius-${r}`}
                  className={`shrink-0 rounded-[6px] px-2.5 py-1 font-medium tabular-nums ${
                    radiusKm === r ? "bg-accent text-accent-on" : "text-secondary hover:text-ink"
                  }`}
                >
                  {r} km
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSortBy((s) => (s === "nearest" ? "eta" : "nearest"))}
              className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-secondary" strokeWidth={1.5} />
              Sort: {sortBy === "nearest" ? "Relevance / Nearest" : "Est. time"}
            </button>
          </div>
        </div>

        {/* Filter bar + Quick pills */}
        <div className="space-y-2.5">
          <div className="grid gap-2.5 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" strokeWidth={1.5} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by name or cuisine..."
                className="w-full rounded-control border border-border bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-muted"
              />
            </div>
            <select
              aria-label="Filter by cuisine group"
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="sm:col-span-3 rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink"
            >
              <option value="">All cuisines</option>
              {cuisineOptions.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, " ")}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by OSM category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="sm:col-span-3 rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink"
            >
              <option value="">All place types</option>
              <option value="restaurant">Restaurant</option>
              <option value="fast_food">Fast food</option>
              <option value="cafe">Cafe</option>
              <option value="bakery">Bakery</option>
              <option value="ice_cream">Ice cream</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {hasPartnerNearby && (
              <button
                type="button"
                onClick={() => setPartnersOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-control border px-2.5 py-1 font-medium transition-colors ${
                  partnersOnly
                    ? "border-success bg-success-bg text-success"
                    : "border-border bg-surface text-secondary hover:text-ink"
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Orderable partners only
              </button>
            )}
            {(search || cuisine || category || partnersOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setCuisine("");
                  setCategory("");
                  setPartnersOnly(false);
                }}
                className="rounded-control px-2 py-1 text-accent-text hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>

        {data?.error && (
          <div className="rounded-card border border-warning bg-warning-bg p-3 text-xs text-warning-text">
            {data.error}
          </div>
        )}

        {/* Synced list + MapLibre split */}
        <div className="grid gap-5 lg:grid-cols-12 items-start">
          {/* Business list */}
          <div className="lg:col-span-6 space-y-3 min-w-0">
            {nearbyQuery.isLoading ? (
              <>
                <SkeletonBlock className="h-28 w-full" />
                <SkeletonBlock className="h-28 w-full" />
                <SkeletonBlock className="h-28 w-full" />
              </>
            ) : sortedRestaurants.length === 0 ? (
              <div className="rounded-card border border-border bg-surface p-6 text-center space-y-3">
                <div className="text-sm font-medium text-ink">
                  No food businesses found within {radiusKm} km
                </div>
                {data?.suggest_larger_radius && data.next_radius_km && (
                  <button
                    type="button"
                    onClick={() => setRadiusKm(data.next_radius_km!)}
                    className="rounded-control bg-accent px-4 py-2 text-xs font-medium text-accent-on"
                  >
                    Expand radius to {data.next_radius_km} km
                  </button>
                )}
              </div>
            ) : (
              sortedRestaurants.map((rest, idx) => {
                const oh = evaluateOpeningHours(rest.opening_hours_raw, rest.latitude, rest.longitude);
                const approxJourneyMin = Math.round(rest.distance_km * 2.3 + rest.assumed_prep_time_min + 3);
                return (
                  <StaggerItem key={rest.id} index={idx}>
                    <div
                      onMouseEnter={() => setHoveredId(rest.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={() => setSelectedId(rest.id)}
                      className={`rounded-card border p-4 transition-colors cursor-pointer ${
                        selectedId === rest.id
                          ? "border-accent bg-surface ring-1 ring-accent/30"
                          : "border-border bg-surface hover:border-accent"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <RestaurantThumb
                            imageUrl={rest.image_url}
                            name={rest.name}
                            cuisineGroup={rest.cuisine_group}
                          />
                          <div className="min-w-0 flex-1">
                            <Link
                              to={`/restaurants/${encodeURIComponent(rest.id)}`}
                              data-testid={`nearby-rest-${rest.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="block truncate text-base font-medium text-ink no-underline hover:underline"
                            >
                              {rest.name}
                            </Link>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-secondary">
                              <span className="capitalize">{rest.cuisine_group.replace(/_/g, " ")}</span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{rest.category_tag.replace(/_/g, " ")}</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{rest.distance_km.toFixed(2)} km</span>
                              {rest.rating !== null && rest.rating !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-ink tabular-nums">★ {rest.rating.toFixed(1)}</span>
                                </>
                              )}
                            </div>
                            {rest.address && (
                              <div className="mt-1 truncate text-xs text-muted">{rest.address}</div>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <span className="inline-flex items-center gap-1 rounded-control bg-panel px-2 py-1 text-xs font-medium text-ink tabular-nums">
                            <Clock className="h-3 w-3 text-accent" strokeWidth={1.5} />
                            ~{approxJourneyMin}m est.
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <ProvenanceChip provenance={rest.data_provenance} />
                          <span className="rounded-control border border-border bg-bg px-2 py-0.5 text-[11px] text-secondary break-words max-w-full">
                            {rest.delivery_status_label}
                          </span>
                          <span className="rounded-control border border-border bg-bg px-2 py-0.5 text-[11px] text-muted">
                            {oh.label}
                          </span>
                        </div>
                        <Link
                          to={`/restaurants/${encodeURIComponent(rest.id)}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-accent-text no-underline hover:underline"
                        >
                          {rest.is_partner ? "Order & ETA" : "Details & ETA"}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  </StaggerItem>
                );
              })
            )}
          </div>

          {/* Interactive synced MapLibre map */}
          <div className="lg:col-span-6 lg:sticky lg:top-20 space-y-2.5 min-w-0">
            <MapLibreMap
              styleUrl={styleUrl}
              center={[location.longitude, location.latitude]}
              zoom={radiusKm <= 2 ? 14 : radiusKm <= 5 ? 13 : 11}
              markers={sortedRestaurants.map((r) => ({
                id: r.id,
                name: r.name,
                latitude: r.latitude,
                longitude: r.longitude,
                isPartner: r.is_partner,
                subtitle: `${r.distance_km.toFixed(2)} km · ${r.cuisine_group.replace(/_/g, " ")}`,
              }))}
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelectMarker={(id) => setSelectedId(id)}
              heightClass="h-[520px]"
              ariaLabel="Map of nearby food businesses"
            />
            <div className="flex items-center justify-between text-[11px] text-muted">
              <span>Source: {data?.provider || "—"} · {data?.attribution || "© OpenStreetMap contributors"}</span>
              <span>Dark dot = your location · Green = verified partner · Coral = OSM place</span>
            </div>

            {selectedRestaurant && (
              <div className="rounded-card border border-accent bg-surface p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-ink">{selectedRestaurant.name}</div>
                  <div className="text-xs text-secondary tabular-nums">
                    {selectedRestaurant.distance_km.toFixed(2)} km · {selectedRestaurant.delivery_status_label}
                  </div>
                </div>
                <Link
                  to={`/restaurants/${encodeURIComponent(selectedRestaurant.id)}`}
                  className="shrink-0 rounded-control bg-accent px-3 py-1.5 text-xs font-medium text-accent-on no-underline hover:bg-accent-hover"
                >
                  Open →
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
