import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  MapPin,
  Star,
  Clock,
  ArrowRight,
  SlidersHorizontal,
  LocateFixed,
  List,
  Map as MapIcon,
  ShieldCheck,
  Store,
  ExternalLink,
  Loader2,
  PlusCircle,
} from "lucide-react";
import { api } from "../../services/api";
import { useAppState } from "../../hooks/useAppState";
import { LocationPicker } from "../../components/LocationSelectorModal";
import { MapLibreView } from "../../components/MapLibreView";
import type { NearbyRestaurant } from "../../types";

const RADIUS_OPTIONS = [2, 5, 10, 15];

const VerifiedPartnerCard: React.FC<{ restaurant: NearbyRestaurant }> = ({ restaurant }) => (
  <Link
    to={`/restaurants/${restaurant.partner_id}`}
    className="group overflow-hidden rounded-2xl border border-[#EAE7E2] bg-white transition hover:-translate-y-0.5 hover:border-[#D5CFC6] hover:shadow-md"
  >
    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F2EFEA]">
      {restaurant.image_url ? (
        <img
          src={restaurant.image_url}
          alt={restaurant.name}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          loading="lazy"
        />
      ) : null}
      <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#26845B] shadow-sm">
        <ShieldCheck className="h-3 w-3" />
        <span>Verified Partner</span>
      </div>
      {restaurant.estimated_delivery_min !== null && (
        <div className="absolute bottom-3 right-3 rounded-full bg-[#20201E]/85 px-2.5 py-1 text-xs font-semibold text-white tabular-nums backdrop-blur-sm">
          ~{restaurant.estimated_delivery_min} min
        </div>
      )}
    </div>

    <div className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-[#20201E] group-hover:text-[#E85D3F]">
            {restaurant.name}
          </h3>
          <p className="text-xs text-[#77736D]">
            {restaurant.cuisine} • {restaurant.price_tier || "$$"} • {restaurant.distance_km.toFixed(2)} km away
          </p>
        </div>
        {restaurant.rating !== null && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-[#FFF8E6] px-2 py-1 text-xs font-bold text-[#20201E] tabular-nums">
            <Star className="h-3.5 w-3.5 fill-[#D99A31] text-[#D99A31]" />
            {restaurant.rating.toFixed(1)}
          </span>
        )}
      </div>

      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#77736D]">
        {restaurant.description}
      </p>

      <div className="mt-3 flex items-center justify-between border-t border-[#F2EFEA] pt-3 text-xs text-[#77736D]">
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Clock className="h-3.5 w-3.5" />
          Prep {restaurant.avg_prep_time_min ?? 15}m
        </span>
        <span className="tabular-nums">
          {restaurant.delivery_fee === 0
            ? "Free Delivery"
            : `$${(restaurant.delivery_fee ?? 0).toFixed(2)} delivery`}
        </span>
      </div>
    </div>
  </Link>
);

const DiscoveredVenueCard: React.FC<{ restaurant: NearbyRestaurant }> = ({ restaurant }) => (
  <div className="flex flex-col justify-between rounded-2xl border border-[#EAE7E2] bg-white p-4">
    <div>
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-[#F5F3EE] px-2.5 py-1 text-[11px] font-semibold text-[#5A6577]">
          <Store className="h-3 w-3" />
          OpenStreetMap • {restaurant.category_tag}
        </span>
        <span className="text-xs font-bold text-[#20201E] tabular-nums">
          {restaurant.distance_km.toFixed(2)} km
        </span>
      </div>

      <h3 className="mt-3 text-base font-bold text-[#20201E]">{restaurant.name}</h3>
      <p className="mt-0.5 text-xs font-medium text-[#77736D]">{restaurant.cuisine}</p>
      <p className="mt-2 text-xs text-[#77736D]">{restaurant.address}</p>
    </div>

    <div className="mt-4 flex items-center justify-between border-t border-[#F2EFEA] pt-3 text-[11px]">
      <span className="font-medium text-[#77736D]">Not a QuickBite partner • Ordering unavailable</span>
      {restaurant.website && (
        <a
          href={restaurant.website}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-[#E85D3F] hover:underline"
        >
          Site <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
  </div>
);

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    confirmedLocation,
    setConfirmedLocation,
    locationStatus,
    locationError,
    requestBrowserLocation,
    setLocationModalOpen,
    authToken,
  } = useAppState();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCuisine, setSelectedCuisine] = useState("All");
  const [radiusKm, setRadiusKm] = useState(5);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [seedingPartner, setSeedingPartner] = useState(false);

  const {
    data: discovery,
    isLoading: isLoadingNearby,
  } = useQuery({
    queryKey: [
      "nearby-restaurants",
      confirmedLocation?.latitude,
      confirmedLocation?.longitude,
      radiusKm,
      selectedCuisine,
      searchQuery,
    ],
    queryFn: () =>
      api.discoverNearbyRestaurants({
        lat: confirmedLocation!.latitude,
        lng: confirmedLocation!.longitude,
        radius_km: radiusKm,
        cuisine: selectedCuisine === "All" ? undefined : selectedCuisine,
        search: searchQuery.trim() || undefined,
        sort_by: "relevance",
        include_osm: true,
      }),
    enabled: Boolean(confirmedLocation),
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["orders"],
    queryFn: () => api.listOrders(),
  });

  const recentOrders = useMemo(() => orders.slice(0, 3), [orders]);
  const activeOrder = useMemo(() => orders.find((o) => o.status !== "Delivered"), [orders]);

  const partnerRestaurants = useMemo(
    () => (discovery?.restaurants || []).filter((r) => r.is_verified_partner),
    [discovery]
  );
  const osmRestaurants = useMemo(
    () => (discovery?.restaurants || []).filter((r) => !r.is_verified_partner),
    [discovery]
  );

  const handleSeedLocalPartner = async () => {
    if (!confirmedLocation) return;
    setSeedingPartner(true);
    try {
      await api.seedNearbyPartner(
        {
          latitude: confirmedLocation.latitude,
          longitude: confirmedLocation.longitude,
          name: `${confirmedLocation.neighborhood || "Local"} Hearth Kitchen`,
          cuisine: "Seasonal Kitchen",
          address: confirmedLocation.formatted_address,
        },
        authToken
      );
      await queryClient.invalidateQueries({ queryKey: ["nearby-restaurants"] });
    } finally {
      setSeedingPartner(false);
    }
  };

  const handleExploreSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/restaurants?search=${encodeURIComponent(searchQuery)}&radius=${radiusKm}`);
  };

  return (
    <div className="space-y-12 pb-16">
      {/* Hero Banner — Strictly Location-First & Restaurant-First */}
      <section className="border-b border-[#EAE7E2] bg-gradient-to-br from-[#FAF9F6] via-[#FFF6F2] to-[#FAF9F6] pt-8 pb-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-start gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#F2D5CA] bg-white px-3.5 py-1 text-xs font-medium text-[#20201E]">
                <span className="h-2 w-2 rounded-full bg-[#26845B]" />
                <span>Geospatial Discovery + Quantile Deep Neural Network ETA</span>
              </div>

              <h1 className="text-4xl font-bold tracking-tight text-[#20201E] sm:text-5xl">
                Nearby kitchens, guided by live street intelligence.
              </h1>

              <p className="max-w-2xl text-base leading-relaxed text-[#77736D]">
                Discover restaurants genuinely around your current address, explore full menus from verified partners, and watch live road distance, weather, and kitchen prep drive dynamic ETA windows.
              </p>

              {/* Current Location Status Bar */}
              {confirmedLocation ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAE7E2] bg-white p-3.5 shadow-sm">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#E85D3F]" />
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#77736D]">
                        Delivery Location ({confirmedLocation.selection_method === "gps" ? "Browser GPS" : "Confirmed Address"})
                      </p>
                      <p className="text-sm font-semibold text-[#20201E]">
                        {confirmedLocation.formatted_address}
                      </p>
                      <p className="text-[11px] text-[#77736D] tabular-nums">
                        {confirmedLocation.latitude.toFixed(4)}, {confirmedLocation.longitude.toFixed(4)}
                        {confirmedLocation.accuracy_m ? ` • ±${confirmedLocation.accuracy_m}m` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void requestBrowserLocation()}
                      className="inline-flex items-center gap-1 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                    >
                      <LocateFixed className="h-3.5 w-3.5 text-[#E85D3F]" />
                      <span>Re-detect GPS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocationModalOpen(true)}
                      className="rounded-full bg-[#20201E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#353532]"
                    >
                      Change
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#F2D5CA] bg-white p-4 shadow-sm">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#20201E]">
                    {locationStatus === "detecting" ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-[#E85D3F]" />
                        <span>Detecting your location via browser geolocation...</span>
                      </>
                    ) : (
                      <>
                        <MapPin className="h-4 w-4 text-[#E85D3F]" />
                        <span>Set your delivery location to discover nearby restaurants</span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#77736D]">
                    {locationError ||
                      "Nearby restaurant discovery requires your coordinates. QuickBite never shows unrelated restaurants from a random default city."}
                  </p>
                </div>
              )}

              {/* Search Bar (Active once location set) */}
              {confirmedLocation && (
                <form
                  onSubmit={handleExploreSubmit}
                  className="flex flex-col gap-2 rounded-2xl border border-[#EAE7E2] bg-white p-2 shadow-sm sm:flex-row sm:items-center"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#77736D]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter nearby restaurants or cuisines..."
                      aria-label="Filter nearby restaurants or cuisines"
                      className="w-full rounded-xl bg-transparent py-2.5 pl-10 pr-3 text-sm text-[#20201E] placeholder-[#9B958D] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Search radius"
                      value={radiusKm}
                      onChange={(e) => setRadiusKm(Number(e.target.value))}
                      className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-[#20201E]"
                    >
                      {RADIUS_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          Within {r} km
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E85D3F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#D44D30]"
                    >
                      <span>Explore Nearby</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Right Panel: Interactive Location Picker when unset OR Active Order / Live Map Summary */}
            <div className="lg:col-span-5">
              {!confirmedLocation ? (
                <div className="rounded-3xl border border-[#EAE7E2] bg-white p-5 shadow-sm">
                  <h2 className="text-base font-bold text-[#20201E]">Choose Delivery Location</h2>
                  <p className="mt-1 text-xs text-[#77736D]">
                    Search any street address worldwide, grant GPS, or click directly on the map.
                  </p>
                  <div className="mt-4">
                    <LocationPicker
                      initialLocation={null}
                      onConfirm={(loc) => setConfirmedLocation(loc)}
                      compact
                    />
                  </div>
                </div>
              ) : activeOrder ? (
                <div className="rounded-3xl border border-[#EAE7E2] bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#26845B]">
                    <span>Live Delivery Active</span>
                    <span className="tabular-nums">{activeOrder.order_code}</span>
                  </div>
                  <h2 className="mt-2 text-lg font-bold text-[#20201E]">
                    {activeOrder.restaurant_name}
                  </h2>
                  <p className="text-xs text-[#77736D]">Stage: {activeOrder.status}</p>
                  <div className="mt-4 flex items-baseline justify-between rounded-2xl bg-[#FAF9F6] p-4">
                    <div>
                      <p className="text-xs text-[#77736D]">Remaining P50 ETA</p>
                      <p className="text-3xl font-bold text-[#20201E] tabular-nums">
                        {Math.round(activeOrder.current_remaining_eta_min)} min
                      </p>
                      <p className="text-xs text-[#77736D] tabular-nums">
                        Band: {Math.round(activeOrder.current_p10_min)}–{Math.round(activeOrder.current_p90_min)} min
                      </p>
                    </div>
                    <Link
                      to={`/track/${activeOrder.id}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#E85D3F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D44D30]"
                    >
                      <span>Track Live</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl border border-[#EAE7E2] bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-[#20201E]">Delivery Radius Overview</h2>
                    <span className="text-xs font-semibold text-[#E85D3F] tabular-nums">
                      {radiusKm} km radius
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#77736D]">
                    {discovery
                      ? `${discovery.verified_partner_count} Verified Partners • ${discovery.discovered_osm_count} OpenStreetMap Venues`
                      : "Scanning nearby restaurants around your pin..."}
                  </p>
                  <div className="mt-3">
                    <MapLibreView
                      dropoff={{
                        lat: confirmedLocation.latitude,
                        lng: confirmedLocation.longitude,
                        address: confirmedLocation.formatted_address,
                      }}
                      nearbyRestaurants={discovery?.restaurants || []}
                      heightClass="h-52"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Nearby Restaurants Discovery Section (Only rendered once location is set) */}
      {confirmedLocation && (
        <div className="mx-auto max-w-7xl space-y-10 px-4 sm:px-6 lg:px-8">
          {/* Dynamic Cuisines + List/Map Switcher */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold text-[#20201E]">
                  Restaurants within {radiusKm} km
                </h2>
                <p className="text-sm text-[#77736D]">
                  Sorted strictly by location proximity around {confirmedLocation.neighborhood}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-full border border-[#EAE7E2] bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
                      viewMode === "list"
                        ? "bg-[#20201E] text-white"
                        : "text-[#77736D] hover:text-[#20201E]"
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                    <span>List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("map")}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
                      viewMode === "map"
                        ? "bg-[#20201E] text-white"
                        : "text-[#77736D] hover:text-[#20201E]"
                    }`}
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    <span>Map</span>
                  </button>
                </div>
                <Link
                  to="/restaurants"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#E85D3F] hover:underline"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  <span>Full Filters</span>
                </Link>
              </div>
            </div>

            {discovery && discovery.available_cuisines.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {["All", ...discovery.available_cuisines.slice(0, 12)].map((cuisine) => {
                  const active = selectedCuisine === cuisine;
                  return (
                    <button
                      key={cuisine}
                      type="button"
                      onClick={() => setSelectedCuisine(cuisine)}
                      className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "border-[#E85D3F] bg-[#E85D3F] text-white"
                          : "border-[#EAE7E2] bg-white text-[#20201E] hover:border-[#D5CFC6]"
                      }`}
                    >
                      {cuisine}
                    </button>
                  );
                })}
              </div>
            )}

            {isLoadingNearby ? (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="h-72 animate-pulse rounded-2xl bg-[#EFECE6]" />
                ))}
              </div>
            ) : viewMode === "map" ? (
              <MapLibreView
                dropoff={{
                  lat: confirmedLocation.latitude,
                  lng: confirmedLocation.longitude,
                  address: confirmedLocation.formatted_address,
                }}
                nearbyRestaurants={discovery?.restaurants || []}
                heightClass="h-96"
              />
            ) : (
              <div className="space-y-8">
                {/* Section A: Verified QuickBite Partners */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-[#20201E]">
                      Verified Partner Restaurants ({partnerRestaurants.length})
                    </h3>
                    <span className="text-xs text-[#77736D]">
                      Full digital menus, online ordering & live Quantile DNN ETA tracking enabled
                    </span>
                  </div>

                  {partnerRestaurants.length > 0 ? (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {partnerRestaurants.map((rest) => (
                        <VerifiedPartnerCard key={rest.id} restaurant={rest} />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6">
                      <p className="text-sm font-semibold text-[#20201E]">
                        No enrolled QuickBite Partner kitchens operate within {radiusKm} km of{" "}
                        {confirmedLocation.neighborhood}.
                      </p>
                      <p className="mt-1 text-xs text-[#77736D]">
                        QuickBite strictly filters out distant restaurants instead of showing unrelated cities.
                        {osmRestaurants.length > 0
                          ? ` ${osmRestaurants.length} real local dining venues were discovered via OpenStreetMap below.`
                          : " Try expanding your search radius or register a local test partner kitchen below."}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={handleSeedLocalPartner}
                          disabled={seedingPartner}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#20201E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#353532]"
                        >
                          {seedingPartner ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <PlusCircle className="h-3.5 w-3.5 text-[#E85D3F]" />
                          )}
                          <span>Onboard Local Partner Kitchen Near Here</span>
                        </button>
                        {radiusKm < 15 && (
                          <button
                            type="button"
                            onClick={() => setRadiusKm(15)}
                            className="rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-4 py-2 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                          >
                            Expand Radius to 15 km
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Section B: OpenStreetMap Real Nearby Restaurants */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-[#20201E]">
                      Nearby Restaurants via OpenStreetMap ({osmRestaurants.length})
                    </h3>
                    <span className="text-xs text-[#77736D]">
                      Overpass API status: {discovery?.osm_provider?.freshness_status || "unavailable"} • Real coordinates & tags
                    </span>
                  </div>

                  {osmRestaurants.length > 0 ? (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {osmRestaurants.slice(0, 9).map((rest) => (
                        <DiscoveredVenueCard key={rest.id} restaurant={rest} />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-[#EAE7E2] bg-white p-5 text-xs text-[#77736D]">
                      No additional OpenStreetMap restaurants returned within {radiusKm} km right now (or Overpass API is rate-limited/offline).
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Recent Orders */}
          {recentOrders.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-[#20201E]">Recent Orders</h2>
                  <p className="text-sm text-[#77736D]">
                    Jump directly back into live tracking or post-delivery ETA reports
                  </p>
                </div>
                <Link to="/orders" className="text-sm font-semibold text-[#E85D3F] hover:underline">
                  All Orders
                </Link>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {recentOrders.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#EAE7E2] bg-white p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-[#77736D]">
                          {order.order_code}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-semibold ${
                            order.status === "Delivered"
                              ? "bg-[#E9F6F0] text-[#26845B]"
                              : "bg-[#FFF0EB] text-[#E85D3F]"
                          }`}
                        >
                          {order.status}
                        </span>
                      </div>
                      <h3 className="mt-2 font-bold text-[#20201E]">{order.restaurant_name}</h3>
                      <p className="mt-0.5 text-xs text-[#77736D]">
                        {order.items.map((i) => `${i.quantity}x ${i.item_name}`).join(", ")}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#F2EFEA] pt-3">
                      <span className="text-xs font-semibold text-[#20201E] tabular-nums">
                        {order.status === "Delivered"
                          ? `Delivered in ${order.actual_delivery_min?.toFixed(0)}m`
                          : `ETA ~${order.current_remaining_eta_min.toFixed(0)}m`}
                      </span>
                      <Link
                        to={order.status === "Delivered" ? `/orders/${order.id}/report` : `/track/${order.id}`}
                        className="text-xs font-semibold text-[#E85D3F] hover:underline"
                      >
                        {order.status === "Delivered" ? "Delivery Report" : "Track Live"} →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
