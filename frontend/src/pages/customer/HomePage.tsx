import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Clock, MapPin, ReceiptText, Search, Star } from "lucide-react";
import { api } from "../../api/client";
import { useQuickBiteState } from "../../hooks/useQuickBiteState";
import { PageTransition, SkeletonBlock, StaggerItem } from "../../components/MotionPrimitives";
import { RestaurantInitialBadge } from "../../components/CuisineBadge";

export function HomePage() {
  const { conditions, setConditions } = useQuickBiteState();
  const [search, setSearch] = useState("");
  const [cuisine, setCuisine] = useState<string>("");

  const metaQuery = useQuery({
    queryKey: ["meta"],
    queryFn: api.getMeta,
  });

  const restaurantsQuery = useQuery({
    queryKey: [
      "restaurants",
      conditions.zone,
      conditions.traffic_level,
      conditions.weather_condition,
      conditions.hour,
      conditions.kitchen_load,
      conditions.driver_id,
      cuisine,
      search,
    ],
    queryFn: () =>
      api.getRestaurants({
        zone: conditions.zone,
        traffic_level: conditions.traffic_level,
        weather_condition: conditions.weather_condition,
        hour: conditions.hour,
        kitchen_load: conditions.kitchen_load,
        driver_id: conditions.driver_id,
        cuisine: cuisine || undefined,
        search: search.trim() || undefined,
      }),
  });

  const ordersQuery = useQuery({
    queryKey: ["orders"],
    queryFn: api.listOrders,
  });

  const activeOrder = useMemo(
    () => (ordersQuery.data || []).find((o) => o.stage !== "Delivered") || null,
    [ordersQuery.data]
  );

  const zones = metaQuery.data?.zones || [
    "Maple District",
    "Harbor Quarter",
    "Cedar Heights",
    "Riverfront",
    "Oakwood Park",
    "Station Square",
  ];
  const cuisines = metaQuery.data?.cuisines || [
    "pizza",
    "burgers",
    "biryani",
    "noodles",
    "salads",
    "desserts",
  ];

  return (
    <PageTransition>
      <div className="space-y-6">
        {/* Top bar: Zone picker + My orders link */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-accent" strokeWidth={1.5} />
            <label htmlFor="zone-picker" className="sr-only">
              Delivery zone
            </label>
            <select
              id="zone-picker"
              value={conditions.zone}
              onChange={(e) => setConditions((c) => ({ ...c, zone: e.target.value }))}
              className="rounded-control border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </div>
          <Link
            to="/orders"
            className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent transition-colors"
          >
            <ReceiptText className="h-3.5 w-3.5 text-secondary" strokeWidth={1.5} />
            My orders
          </Link>
        </div>

        {/* Heading + condition summary */}
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">
            Order food with neural ETA
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Live arrival ranges for {conditions.zone} · {conditions.traffic_level.toLowerCase()} traffic ·{" "}
            {conditions.weather_condition.toLowerCase()} · {conditions.hour}:00
          </p>
        </div>

        {/* Active order banner */}
        {activeOrder && (
          <Link
            to={`/order/${activeOrder.id}/track`}
            className="flex items-center justify-between rounded-card border border-accent bg-accent-tint px-4 py-3 no-underline"
          >
            <div>
              <div className="text-xs font-medium text-accent-tint-text">
                Active order · {activeOrder.stage}
              </div>
              <div className="text-sm font-medium text-ink">
                {activeOrder.restaurant_name} · {activeOrder.eta_label}
              </div>
            </div>
            <span className="text-xs font-medium text-accent-tint-text">Track →</span>
          </Link>
        )}

        {/* Search input */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            strokeWidth={1.5}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search restaurants or cuisines"
            aria-label="Search restaurants or cuisines"
            className="w-full rounded-control border border-border bg-surface py-2.5 pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </div>

        {/* Cuisine chips */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by cuisine">
          <button
            type="button"
            onClick={() => setCuisine("")}
            className={`rounded-control border px-3 py-1.5 text-xs font-medium transition-colors ${
              cuisine === ""
                ? "border-accent bg-accent-tint text-accent-tint-text"
                : "border-border bg-surface text-secondary hover:text-ink"
            }`}
          >
            All
          </button>
          {cuisines.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCuisine(cuisine === c ? "" : c)}
              className={`rounded-control border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                cuisine === c
                  ? "border-accent bg-accent-tint text-accent-tint-text"
                  : "border-border bg-surface text-secondary hover:text-ink"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {/* Restaurant cards */}
        <div className="space-y-3">
          {restaurantsQuery.isLoading ? (
            <>
              <SkeletonBlock className="h-24 w-full" />
              <SkeletonBlock className="h-24 w-full" />
              <SkeletonBlock className="h-24 w-full" />
            </>
          ) : restaurantsQuery.isError ? (
            <div className="rounded-card border border-border bg-danger-bg p-4 text-sm text-danger-text">
              Could not load restaurants. Make sure the API server is running on port 8000.
            </div>
          ) : (restaurantsQuery.data || []).length === 0 ? (
            <div className="rounded-card border border-border bg-surface p-6 text-center text-sm text-secondary">
              No restaurants match "{search || cuisine}".
            </div>
          ) : (
            (restaurantsQuery.data || []).map((rest, idx) => (
              <StaggerItem key={rest.id} index={idx}>
                <Link
                  to={`/restaurant/${rest.id}`}
                  data-testid={`restaurant-card-${rest.id}`}
                  className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 no-underline hover:border-accent transition-colors"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <RestaurantInitialBadge name={rest.name} cuisine={rest.cuisine} />
                    <div className="min-w-0">
                      <div className="truncate text-base font-medium text-ink">
                        {rest.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-secondary">
                        <span className="capitalize">{rest.cuisine}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          <Star className="h-3 w-3 text-accent" strokeWidth={1.5} />
                          {rest.rating.toFixed(1)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{rest.price_level}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{rest.route_distance_km.toFixed(1)} km</span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <span className="inline-flex items-center gap-1 rounded-control border border-border bg-accent-tint px-2.5 py-1 text-xs font-medium text-accent-tint-text tabular-nums">
                      <Clock className="h-3 w-3" strokeWidth={1.5} />
                      {rest.eta_label}
                    </span>
                  </div>
                </Link>
              </StaggerItem>
            ))
          )}
        </div>
      </div>
    </PageTransition>
  );
}
