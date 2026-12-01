import React, { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  ExternalLink,
  Globe,
  Info,
  Minus,
  Phone,
  Plus,
  ShoppingBag,
  Sparkles,
  Utensils,
} from "lucide-react";
import { api } from "../api/client";
import { formatMoney, useQuickBiteState } from "../hooks/useQuickBiteState";
import { PageTransition, SkeletonBlock } from "../components/MotionPrimitives";
import { MapLibreMap } from "../components/MapLibreMap";
import { ProvenanceChip } from "../components/ProvenanceBadges";
import { evaluateOpeningHours } from "../utils/openingHours";
import type { MenuItemDTO } from "../types";

function DishThumb({ src, name }: { src?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className="h-20 w-20 shrink-0 rounded-control object-cover border border-border bg-panel"
      />
    );
  }
  return (
    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-control border border-border bg-panel text-secondary">
      <Utensils className="h-5 w-5" strokeWidth={1.5} />
    </div>
  );
}

export function RestaurantDetailPage() {
  const { id } = useParams();
  const restaurantId = id || "";
  const navigate = useNavigate();

  const {
    location,
    scenarioRestaurantId,
    scenarioItems,
    addScenarioItem,
    removeScenarioItem,
    scenarioItemCount,
    scenarioSubtotal,
    scenarioCurrency,
    setCartOpen,
  } = useQuickBiteState();

  const [includeSample, setIncludeSample] = useState(false);
  const [selectedItem, setSelectedItem] = useState<MenuItemDTO | null>(null);
  const [scenarioQtyFallback, setScenarioQtyFallback] = useState(2);
  const [headerImgFailed, setHeaderImgFailed] = useState(false);

  const metaQuery = useQuery({ queryKey: ["meta"], queryFn: api.getMeta });
  const restQuery = useQuery({
    queryKey: ["restaurant", restaurantId],
    queryFn: () => api.getRestaurant(restaurantId),
    enabled: Boolean(restaurantId),
  });
  const menuQuery = useQuery({
    queryKey: ["restaurant-menu", restaurantId, includeSample],
    queryFn: () => api.getRestaurantMenu(restaurantId, includeSample),
    enabled: Boolean(restaurantId),
  });

  const groupedItems = useMemo(() => {
    const items = menuQuery.data?.items || [];
    const cats = menuQuery.data?.categories || [];
    const map = new Map<string, MenuItemDTO[]>();
    for (const c of cats) map.set(c, []);
    for (const it of items) {
      const list = map.get(it.category_name) || [];
      list.push(it);
      map.set(it.category_name, list);
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [menuQuery.data]);

  if (restQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-44 w-full" />
        <SkeletonBlock className="h-48 w-full" />
      </div>
    );
  }

  if (restQuery.isError || !restQuery.data) {
    return (
      <div className="rounded-card border border-border bg-surface p-6 text-sm text-secondary">
        Business not found.{" "}
        <Link to="/nearby" className="text-accent-text underline">
          Back to nearby
        </Link>
      </div>
    );
  }

  const rest = restQuery.data;
  const menu = menuQuery.data;
  const oh = evaluateOpeningHours(rest.opening_hours_raw, rest.latitude, rest.longitude);
  const styleUrl = metaQuery.data?.openfreemap_style_url || "https://tiles.openfreemap.org/styles/liberty";
  const hasCartForThis = scenarioRestaurantId === restaurantId && scenarioItems.length > 0;
  const activeCount = hasCartForThis ? scenarioItemCount : scenarioQtyFallback;

  const cartMeta = {
    isPartner: rest.is_partner,
    imageUrl: rest.image_url,
    distanceKm: rest.distance_km ?? null,
  };

  return (
    <PageTransition>
      <div className={`space-y-6 ${hasCartForThis ? "pb-24" : ""}`}>
        <Link to="/nearby" className="inline-flex items-center gap-1.5 text-sm text-secondary hover:text-ink no-underline">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Back to nearby places
        </Link>

        {/* Details header + Map */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-card border border-border bg-surface p-6 space-y-4">
            <div className="flex items-start gap-4">
              {rest.image_url && !headerImgFailed ? (
                <img
                  src={rest.image_url}
                  alt={rest.name}
                  onError={() => setHeaderImgFailed(true)}
                  className="h-20 w-20 shrink-0 rounded-control object-cover border border-border bg-panel"
                />
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-control border border-border bg-panel text-secondary">
                  <Utensils className="h-6 w-6" strokeWidth={1.5} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <ProvenanceChip provenance={rest.data_provenance} />
                  <span className="rounded-control border border-border bg-bg px-2 py-0.5 text-[11px] text-secondary">
                    {rest.verification_status}
                  </span>
                </div>
                <h1 className="mt-2 text-2xl font-medium tracking-tight text-ink">{rest.name}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-secondary">
                  <span className="capitalize">{rest.cuisine_group.replace(/_/g, " ")} (derived)</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{rest.category_tag.replace(/_/g, " ")}</span>
                  {rest.rating !== null && rest.rating !== undefined && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-ink">★ {rest.rating.toFixed(1)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {rest.image_attribution && (
              <div className="text-[11px] text-muted">Image attribution: {rest.image_attribution}</div>
            )}

            <div className="grid gap-2 border-t border-border pt-4 text-xs text-secondary sm:grid-cols-2">
              <div>
                <span className="text-muted">Address:</span>{" "}
                <span className="text-ink">{rest.address || `${rest.latitude.toFixed(4)}, ${rest.longitude.toFixed(4)}`}</span>
              </div>
              <div>
                <span className="text-muted">Opening status:</span>{" "}
                <span className="text-ink">{oh.label}</span>
              </div>
              <div>
                <span className="text-muted">Delivery status:</span>{" "}
                <span className="text-ink">{rest.delivery_status_label}</span>
              </div>
              <div>
                <span className="text-muted">Prep time:</span>{" "}
                <span className="text-ink tabular-nums">
                  {rest.base_prep_time_min
                    ? `${rest.base_prep_time_min} min (verified)`
                    : `${rest.assumed_prep_time_min} min (Assumed preparation time)`}
                </span>
              </div>
              {rest.phone && (
                <div className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-muted" strokeWidth={1.5} />
                  <span>{rest.phone}</span>
                </div>
              )}
              {(rest.official_menu_url || rest.website) && (
                <div>
                  <a
                    href={rest.official_menu_url || rest.website || "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
                  >
                    <Globe className="h-3.5 w-3.5" strokeWidth={1.5} />
                    View official menu / website
                    <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                  </a>
                </div>
              )}
            </div>

            {/* ETA & Checkout Action Panel */}
            <div className="rounded-control border border-border bg-panel p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-ink">
                  {rest.is_partner
                    ? "Mode A · Verified partner delivery workflow (simulated)"
                    : "Mode B · Hypothetical delivery ETA research scenario"}
                </div>
                <div className="mt-0.5 text-xs text-secondary tabular-nums">
                  Using {activeCount} {activeCount === 1 ? "item" : "items"} · coordinates {location ? `${location.short_label}` : "not set"}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="estimate-eta-btn"
                  disabled={!location}
                  onClick={() =>
                    navigate(`/eta?restaurantId=${encodeURIComponent(rest.id)}&items=${activeCount}`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:border-accent disabled:opacity-50"
                >
                  <Clock className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                  {rest.is_partner ? "Estimate Partner ETA" : "Estimate Hypothetical ETA"}
                </button>

                {rest.is_partner && hasCartForThis && (
                  <button
                    type="button"
                    data-testid="proceed-to-checkout-btn"
                    onClick={() => navigate("/checkout")}
                    className="inline-flex items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-medium text-accent-on hover:bg-accent-hover transition-colors"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Cart & Payment ({formatMoney(scenarioSubtotal, scenarioCurrency)})</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <MapLibreMap
              styleUrl={styleUrl}
              center={[rest.longitude, rest.latitude]}
              zoom={15}
              markers={[
                {
                  id: rest.id,
                  name: rest.name,
                  latitude: rest.latitude,
                  longitude: rest.longitude,
                  isPartner: rest.is_partner,
                  subtitle: rest.address || undefined,
                },
              ]}
              selectedId={rest.id}
              heightClass="h-[310px]"
            />
          </div>
        </div>

        {/* Menu section + Cart/Item sidebar */}
        <div className="grid gap-5 lg:grid-cols-12 items-start">
          <div className="lg:col-span-8 rounded-card border border-border bg-surface p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-medium text-ink">Menu</h2>
                <p className="text-xs text-secondary">
                  Source: {menu?.source_label || "Loading..."} · Verification: {menu?.verification_status || "unverified"}
                </p>
              </div>

              {menu && !menu.is_sample && !menu.menu_available && (
                <button
                  type="button"
                  data-testid="preview-sample-menu-btn"
                  onClick={() => setIncludeSample(true)}
                  className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
                >
                  <Sparkles className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                  Preview sample menu (unverified)
                </button>
              )}
            </div>

            {menu?.is_sample && (
              <div className="rounded-control border border-warning bg-warning-bg p-3 text-xs text-warning-text">
                <strong>Sample menu, not verified by restaurant.</strong> Item names and categories are generated for academic ETA testing only. No prices or live availability are claimed.
              </div>
            )}

            {menu && !menu.menu_available ? (
              <div className="rounded-card border border-border bg-bg p-6 space-y-3">
                <div className="text-sm font-medium text-ink">Menu information unavailable</div>
                <p className="text-xs text-secondary">{menu.message}</p>
                {menu.official_menu_url && (
                  <a
                    href={menu.official_menu_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-accent-text no-underline"
                  >
                    View official menu
                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </a>
                )}
                <div className="pt-2 border-t border-border flex items-center gap-3 text-xs">
                  <label htmlFor="fallback-items-count" className="text-secondary">
                    Hypothetical item count for ETA:
                  </label>
                  <input
                    id="fallback-items-count"
                    type="number"
                    min={1}
                    max={12}
                    value={scenarioQtyFallback}
                    onChange={(e) => setScenarioQtyFallback(Math.max(1, Number(e.target.value)))}
                    className="w-16 rounded-control border border-border bg-surface px-2 py-1 text-center tabular-nums text-ink"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {groupedItems.map(([categoryName, items]) => (
                  <div key={categoryName} className="space-y-2.5">
                    <h3 className="text-xs font-medium uppercase tracking-wider text-muted border-b border-border pb-1.5">
                      {categoryName}
                    </h3>
                    <div className="space-y-2.5">
                      {items.map((item) => {
                        const qty =
                          scenarioRestaurantId === restaurantId
                            ? scenarioItems.find((l) => l.item.id === item.id)?.quantity || 0
                            : 0;
                        return (
                          <div
                            key={item.id}
                            onClick={() => setSelectedItem(item)}
                            className={`flex items-center justify-between gap-3 rounded-card border p-3.5 cursor-pointer transition-colors ${
                              selectedItem?.id === item.id
                                ? "border-accent bg-accent-tint"
                                : "border-border bg-bg hover:border-accent"
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <DishThumb src={item.image_url} name={item.name} />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-medium text-ink">{item.name}</span>
                                  {item.is_vegetarian === true && (
                                    <span className="rounded bg-success-bg px-1.5 py-0.5 text-[11px] font-medium text-success">
                                      Veg
                                    </span>
                                  )}
                                  <ProvenanceChip provenance={item.data_provenance} />
                                </div>
                                {item.description && (
                                  <p className="mt-0.5 text-xs text-secondary line-clamp-2">{item.description}</p>
                                )}
                                <div className="mt-1.5 text-xs font-medium text-ink tabular-nums">
                                  {item.price_label}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                              {qty > 0 ? (
                                <div className="inline-flex items-center rounded-control border border-accent bg-surface">
                                  <button
                                    type="button"
                                    aria-label={`Remove one ${item.name}`}
                                    onClick={() => removeScenarioItem(item.id)}
                                    className="px-2 py-1.5 text-accent-text hover:bg-accent-tint rounded-l-control"
                                  >
                                    <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  </button>
                                  <span className="min-w-[26px] text-center text-xs font-medium text-ink tabular-nums">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    data-testid={`add-scenario-${item.id}`}
                                    aria-label={`Add one more ${item.name}`}
                                    onClick={() => addScenarioItem(rest.id, rest.name, item, cartMeta)}
                                    className="px-2 py-1.5 text-accent-text hover:bg-accent-tint rounded-r-control"
                                  >
                                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`add-scenario-${item.id}`}
                                  onClick={() => addScenarioItem(rest.id, rest.name, item, cartMeta)}
                                  className="inline-flex items-center gap-1 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
                                >
                                  <Plus className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
                                  {rest.is_partner ? "Add" : "Add to ETA"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right sidebar: Cart summary card (if items added) + Food item detail panel */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            {hasCartForThis && (
              <div className="rounded-card border border-accent bg-surface p-5 space-y-3" data-testid="inline-cart-card">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-medium text-ink">
                    <ShoppingBag className="h-4 w-4 text-accent" strokeWidth={1.75} />
                    <span>{rest.is_partner ? "Your Cart" : "ETA Scenario Basket"}</span>
                  </div>
                  <span className="rounded-full bg-accent-tint px-2 py-0.5 text-xs font-medium text-accent-text tabular-nums">
                    {scenarioItemCount} items
                  </span>
                </div>

                <div className="space-y-2 border-t border-border pt-2.5 text-xs">
                  {scenarioItems.map(({ item, quantity }) => (
                    <div key={item.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-secondary">
                        <strong className="text-ink tabular-nums">{quantity}×</strong> {item.name}
                      </span>
                      <span className="shrink-0 font-medium text-ink tabular-nums">
                        {typeof item.price === "number" ? formatMoney(item.price * quantity, item.currency) : "N/A"}
                      </span>
                    </div>
                  ))}
                </div>

                {rest.is_partner ? (
                  <div className="space-y-2 border-t border-border pt-3">
                    <div className="flex justify-between text-xs font-medium text-ink">
                      <span>Subtotal</span>
                      <span className="tabular-nums">{formatMoney(scenarioSubtotal, scenarioCurrency)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setCartOpen(true)}
                        className="rounded-control border border-border bg-bg px-3 py-2 text-xs font-medium text-ink hover:border-accent"
                      >
                        Edit Cart
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/checkout")}
                        className="rounded-control bg-accent px-3 py-2 text-xs font-medium text-accent-on hover:bg-accent-hover"
                      >
                        Checkout & Pay →
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!location}
                    onClick={() => navigate(`/eta?restaurantId=${encodeURIComponent(rest.id)}&items=${activeCount}`)}
                    className="w-full rounded-control bg-accent px-3 py-2 text-xs font-medium text-accent-on disabled:opacity-50"
                  >
                    Estimate Hypothetical ETA →
                  </button>
                )}
              </div>
            )}

            <div className="rounded-card border border-border bg-surface p-5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-secondary">
                <Info className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                Food item details
              </div>
              {!selectedItem ? (
                <p className="text-xs text-muted">
                  Click any menu item to inspect its provenance, verification status, dietary tags, and preparation details.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  <div className="text-base font-medium text-ink">{selectedItem.name}</div>
                  <div className="flex flex-wrap gap-1.5">
                    <ProvenanceChip provenance={selectedItem.data_provenance} />
                    <span className="rounded-control border border-border bg-bg px-2 py-0.5 text-secondary">
                      {selectedItem.verification_status}
                    </span>
                  </div>
                  {selectedItem.description && <p className="text-secondary">{selectedItem.description}</p>}
                  <dl className="space-y-1 border-t border-border pt-2.5">
                    <div className="flex justify-between">
                      <dt className="text-muted">Category</dt>
                      <dd className="text-ink">{selectedItem.category_name}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted">Price</dt>
                      <dd className="font-medium text-ink tabular-nums">{selectedItem.price_label}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted">Availability</dt>
                      <dd className="text-ink">
                        {selectedItem.is_available === true
                          ? "Available (verified)"
                          : selectedItem.is_available === false
                          ? "Unavailable"
                          : "Not verified"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted">Updated</dt>
                      <dd className="text-muted tabular-nums">{selectedItem.updated_at.slice(0, 10)}</dd>
                    </div>
                  </dl>
                  <div className="pt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => addScenarioItem(rest.id, rest.name, selectedItem, cartMeta)}
                      className="flex-1 rounded-control bg-accent px-3 py-2 text-xs font-medium text-accent-on"
                    >
                      {rest.is_partner ? "Add to Cart" : "Add to ETA scenario"}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeScenarioItem(selectedItem.id)}
                      className="rounded-control border border-border bg-bg px-3 py-2 text-xs text-secondary"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Sticky Floating Cart & Payment Bar */}
        {hasCartForThis && (
          <div className="fixed inset-x-0 bottom-4 z-30 mx-auto max-w-2xl px-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent bg-surface px-4 py-3 shadow-xl">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-control bg-accent-tint text-accent font-medium text-xs tabular-nums">
                  {scenarioItemCount}
                </span>
                <div>
                  <div className="text-xs font-medium text-ink">
                    {rest.is_partner ? `${rest.name} · ${formatMoney(scenarioSubtotal, scenarioCurrency)}` : `${scenarioItemCount} ETA scenario items`}
                  </div>
                  <div className="text-[11px] text-secondary">
                    {rest.is_partner ? "Ready for checkout & payment" : "Mode B hypothetical ETA scenario"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCartOpen(true)}
                  className="rounded-control border border-border bg-bg px-3 py-2 text-xs font-medium text-ink hover:border-accent"
                >
                  View Cart
                </button>
                {rest.is_partner ? (
                  <button
                    type="button"
                    onClick={() => navigate("/checkout")}
                    className="inline-flex items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-xs font-medium text-accent-on hover:bg-accent-hover"
                  >
                    <span>Checkout & Pay</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!location}
                    onClick={() => navigate(`/eta?restaurantId=${encodeURIComponent(rest.id)}&items=${activeCount}`)}
                    className="inline-flex items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-xs font-medium text-accent-on disabled:opacity-50"
                  >
                    <span>Estimate ETA</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
