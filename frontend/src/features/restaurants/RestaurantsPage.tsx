import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  Star,
  Clock,
  SlidersHorizontal,
  MapPin,
  ShieldCheck,
  Store,
  ExternalLink,
  List,
  Map as MapIcon,
  PlusCircle,
  Loader2,
} from "lucide-react";
import { api } from "../../services/api";
import { useAppState } from "../../hooks/useAppState";
import { LocationPicker } from "../../components/LocationSelectorModal";
import { MapLibreView } from "../../components/MapLibreView";
import type { NearbyRestaurant } from "../../types";

const RADIUS_OPTIONS = [2, 5, 10, 15];

export const RestaurantsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    confirmedLocation,
    setConfirmedLocation,
    locationStatus,
    locationError,
    setLocationModalOpen,
    authToken,
  } = useAppState();

  const [cuisine, setCuisine] = useState(searchParams.get("cuisine") || "All");
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [radiusKm, setRadiusKm] = useState(Number(searchParams.get("radius")) || 5);
  const [sortBy, setSortBy] = useState<"relevance" | "nearest" | "fastest" | "rating" | "delivery_fee">("relevance");
  const [minRating, setMinRating] = useState<number>(0);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [vegetarianOnly, setVegetarianOnly] = useState(false);
  const [viewMode, setViewMode] = useState<"split" | "list" | "map">("split");
  const [seedingPartner, setSeedingPartner] = useState(false);

  const { data: discovery, isLoading } = useQuery({
    queryKey: [
      "restaurants-nearby-directory",
      confirmedLocation?.latitude,
      confirmedLocation?.longitude,
      radiusKm,
      cuisine,
      search,
      sortBy,
      minRating,
      verifiedOnly,
      vegetarianOnly,
    ],
    queryFn: () =>
      api.discoverNearbyRestaurants({
        lat: confirmedLocation!.latitude,
        lng: confirmedLocation!.longitude,
        radius_km: radiusKm,
        cuisine: cuisine === "All" ? undefined : cuisine,
        search: search.trim() || undefined,
        sort_by: sortBy,
        min_rating: minRating || undefined,
        verified_only: verifiedOnly,
        vegetarian_only: vegetarianOnly,
        include_osm: true,
      }),
    enabled: Boolean(confirmedLocation),
  });

  const cuisines = useMemo(
    () => ["All", ...(discovery?.available_cuisines || [])],
    [discovery]
  );

  const restaurants: NearbyRestaurant[] = discovery?.restaurants || [];

  const handleCuisineChange = (next: string) => {
    setCuisine(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === "All") nextParams.delete("cuisine");
    else nextParams.set("cuisine", next);
    setSearchParams(nextParams);
  };

  const handleSeedPartner = async () => {
    if (!confirmedLocation) return;
    setSeedingPartner(true);
    try {
      await api.seedNearbyPartner(
        {
          latitude: confirmedLocation.latitude,
          longitude: confirmedLocation.longitude,
          name: `${confirmedLocation.neighborhood || "Neighborhood"} Partner Kitchen`,
          cuisine: "Craft Kitchen",
          address: confirmedLocation.formatted_address,
        },
        authToken
      );
      await queryClient.invalidateQueries({ queryKey: ["restaurants-nearby-directory"] });
      await queryClient.invalidateQueries({ queryKey: ["nearby-restaurants"] });
    } finally {
      setSeedingPartner(false);
    }
  };

  if (!confirmedLocation) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-[#EAE7E2] bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#E85D3F]">
            <MapPin className="h-4 w-4" />
            <span>Location Required</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-[#20201E]">
            Set your delivery location to explore nearby restaurants
          </h1>
          <p className="mt-2 text-sm text-[#77736D]">
            {locationStatus === "detecting"
              ? "Detecting browser GPS coordinates..."
              : locationError ||
                "QuickBite searches Verified Partners and OpenStreetMap restaurants within your chosen radius and never displays unrelated cities."}
          </p>
          <div className="mt-6">
            <LocationPicker initialLocation={null} onConfirm={(loc) => setConfirmedLocation(loc)} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header + Location Summary */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EAE7E2] pb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#E85D3F]">
            <MapPin className="h-3.5 w-3.5" />
            <span>{confirmedLocation.formatted_address}</span>
          </span>
          <h1 className="mt-1 text-3xl font-bold text-[#20201E]">Nearby Restaurants</h1>
          <p className="mt-1 text-sm text-[#77736D]">
            {discovery
              ? `${discovery.verified_partner_count} Verified Partners • ${discovery.discovered_osm_count} OpenStreetMap Venues within ${radiusKm} km`
              : "Searching restaurants around your confirmed coordinates..."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLocationModalOpen(true)}
            className="rounded-full border border-[#EAE7E2] bg-white px-4 py-2 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
          >
            Change Location
          </button>
          <div className="inline-flex rounded-full border border-[#EAE7E2] bg-white p-1">
            {(["split", "list", "map"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${
                  viewMode === m ? "bg-[#20201E] text-white" : "text-[#77736D] hover:text-[#20201E]"
                }`}
              >
                {m === "map" ? <MapIcon className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
                <span>{m}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filters & Radius Bar */}
      <div className="mt-6 space-y-4 rounded-2xl border border-[#EAE7E2] bg-white p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#77736D]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search restaurant or cuisine..."
              aria-label="Search nearby restaurants"
              className="w-full rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] py-2 pl-9 pr-3 text-sm text-[#20201E] focus:border-[#E85D3F] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 md:col-span-8">
            <div className="inline-flex items-center gap-1 rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-2.5 py-1.5 text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#77736D]" />
              <select
                aria-label="Radius in kilometers"
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                className="bg-transparent font-semibold text-[#20201E] focus:outline-none"
              >
                {RADIUS_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    Radius: {r} km
                  </option>
                ))}
              </select>
            </div>

            <select
              aria-label="Sort nearby restaurants"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#20201E]"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="nearest">Sort: Nearest</option>
              <option value="fastest">Sort: Fastest ETA</option>
              <option value="rating">Sort: Highest Rating</option>
              <option value="delivery_fee">Sort: Lowest Delivery Fee</option>
            </select>

            <select
              aria-label="Minimum Rating"
              value={minRating}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#20201E]"
            >
              <option value={0}>Any Rating</option>
              <option value={4.5}>4.5+ Stars</option>
              <option value={4.7}>4.7+ Stars</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#20201E]">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="accent-[#E85D3F]"
              />
              <span>Ordering Available Only</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#20201E]">
              <input
                type="checkbox"
                checked={vegetarianOnly}
                onChange={(e) => setVegetarianOnly(e.target.checked)}
                className="accent-[#26845B]"
              />
              <span>Vegetarian</span>
            </label>
          </div>
        </div>

        {/* Dynamic Cuisine Pills */}
        <div className="flex gap-2 overflow-x-auto pt-1">
          {cuisines.slice(0, 14).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => handleCuisineChange(c)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                cuisine === c
                  ? "bg-[#20201E] text-white"
                  : "bg-[#FAF9F6] text-[#77736D] hover:bg-[#EFECE6] hover:text-[#20201E]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Onboarding Banner when 0 verified partners exist within radius */}
      {!isLoading && discovery && discovery.verified_partner_count === 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#F2D5CA] bg-[#FFF8F5] p-4">
          <div>
            <p className="text-sm font-bold text-[#20201E]">
              Zero QuickBite Partner kitchens within {radiusKm} km of your selected coordinates.
            </p>
            <p className="text-xs text-[#77736D]">
              OpenStreetMap venues below show real nearby places (location metadata only). To test full ordering & DNN ETA prediction here, onboard a local partner kitchen or expand radius to 15 km.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeedPartner}
            disabled={seedingPartner}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E85D3F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D44D30]"
          >
            {seedingPartner ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlusCircle className="h-3.5 w-3.5" />}
            <span>Onboard Partner Kitchen Near Here</span>
          </button>
        </div>
      )}

      {/* Map + List Content */}
      <div className={`mt-8 grid gap-6 ${viewMode === "split" ? "lg:grid-cols-12" : ""}`}>
        {(viewMode === "map" || viewMode === "split") && (
          <div className={viewMode === "split" ? "lg:col-span-5 lg:sticky lg:top-20 lg:self-start" : ""}>
            <MapLibreView
              dropoff={{
                lat: confirmedLocation.latitude,
                lng: confirmedLocation.longitude,
                address: confirmedLocation.formatted_address,
              }}
              nearbyRestaurants={restaurants}
              heightClass={viewMode === "map" ? "h-[520px]" : "h-96"}
            />
          </div>
        )}

        {viewMode !== "map" && (
          <div className={viewMode === "split" ? "lg:col-span-7" : ""}>
            {isLoading ? (
              <div className="grid gap-5 sm:grid-cols-2">
                {[1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="h-72 animate-pulse rounded-2xl bg-[#EFECE6]" />
                ))}
              </div>
            ) : restaurants.length === 0 ? (
              <div className="rounded-3xl border border-[#EAE7E2] bg-white p-12 text-center">
                <p className="text-lg font-bold text-[#20201E]">
                  No restaurants match those filters within {radiusKm} km
                </p>
                <p className="mt-1 text-sm text-[#77736D]">
                  Try increasing your delivery radius or clearing cuisine filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCuisine("All");
                    setSearch("");
                    setMinRating(0);
                    setVerifiedOnly(false);
                    setVegetarianOnly(false);
                    setRadiusKm(15);
                  }}
                  className="mt-4 rounded-full bg-[#20201E] px-5 py-2 text-xs font-semibold text-white"
                >
                  Reset Filters & Expand to 15 km
                </button>
              </div>
            ) : (
              <div className={`grid gap-5 ${viewMode === "split" ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
                {restaurants.map((rest) =>
                  rest.is_verified_partner && rest.ordering_enabled ? (
                    <Link
                      key={rest.id}
                      to={`/restaurants/${rest.partner_id}`}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-[#EAE7E2] bg-white transition hover:-translate-y-0.5 hover:border-[#D5CFC6] hover:shadow-md"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F2EFEA]">
                        {rest.image_url && (
                          <img
                            src={rest.image_url}
                            alt={rest.name}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                            loading="lazy"
                          />
                        )}
                        <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#26845B] shadow-sm">
                          <ShieldCheck className="h-3 w-3" />
                          <span>Verified Partner</span>
                        </div>
                        {rest.estimated_delivery_min !== null && (
                          <div className="absolute bottom-3 right-3 rounded-full bg-[#20201E]/85 px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                            ~{rest.estimated_delivery_min} min
                          </div>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h2 className="text-base font-bold text-[#20201E] group-hover:text-[#E85D3F]">
                                {rest.name}
                              </h2>
                              <p className="text-xs text-[#77736D]">
                                {rest.cuisine} • {rest.price_tier || "$$"} • {rest.distance_km.toFixed(2)} km
                              </p>
                            </div>
                            {rest.rating !== null && (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-[#FFF8E6] px-2 py-1 text-xs font-bold text-[#20201E] tabular-nums">
                                <Star className="h-3.5 w-3.5 fill-[#D99A31] text-[#D99A31]" />
                                {rest.rating.toFixed(1)}
                              </span>
                            )}
                          </div>
                          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#77736D]">
                            {rest.description}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-[#F2EFEA] pt-3 text-xs text-[#77736D]">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3.5 w-3.5" />
                            Prep {rest.avg_prep_time_min ?? 15}m
                          </span>
                          <span className="font-semibold text-[#E85D3F]">View Menu →</span>
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <div
                      key={rest.id}
                      className="flex flex-col justify-between rounded-2xl border border-[#EAE7E2] bg-white p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F5F3EE] px-2.5 py-1 text-[11px] font-semibold text-[#5A6577]">
                            <Store className="h-3 w-3" />
                            OpenStreetMap • {rest.category_tag}
                          </span>
                          <span className="text-xs font-bold text-[#20201E] tabular-nums">
                            {rest.distance_km.toFixed(2)} km
                          </span>
                        </div>
                        <h2 className="mt-3 text-base font-bold text-[#20201E]">{rest.name}</h2>
                        <p className="text-xs text-[#77736D]">{rest.cuisine}</p>
                        <p className="mt-2 text-xs text-[#77736D]">{rest.address}</p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[#F2EFEA] pt-3 text-[11px]">
                        <span className="text-[#77736D]">Not a QuickBite partner • Ordering unavailable</span>
                        {rest.website && (
                          <a
                            href={rest.website}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#E85D3F] hover:underline"
                          >
                            Website <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
