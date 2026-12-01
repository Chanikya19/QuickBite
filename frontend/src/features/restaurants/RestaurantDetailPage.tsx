import React, { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Star,
  Clock,
  MapPin,
  Plus,
  Minus,
  ShoppingBag,
  Leaf,
  MessageSquare,
  Search,
} from "lucide-react";
import { api } from "../../services/api";
import { useAppState } from "../../hooks/useAppState";
import { PageTransition } from "../../components/MotionPrimitives";

export const RestaurantDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const restaurantId = Number(id);
  const navigate = useNavigate();
  const { cart, addToCart, updateCartItem, setCartOpen } = useAppState();
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [dishSearch, setDishSearch] = useState<string>("");

  const { data: restaurant, isLoading, error } = useQuery({
    queryKey: ["restaurant", restaurantId],
    queryFn: () => api.getRestaurant(restaurantId),
    enabled: Number.isFinite(restaurantId),
  });

  const categories = useMemo(() => {
    if (!restaurant) return ["All"];
    const cats = Array.from(new Set(restaurant.menu.map((m) => m.category)));
    return ["All", ...cats];
  }, [restaurant]);

  const visibleMenu = useMemo(() => {
    if (!restaurant) return [];
    const byCat =
      selectedCategory === "All"
        ? restaurant.menu
        : restaurant.menu.filter((m) => m.category === selectedCategory);
    const q = dishSearch.trim().toLowerCase();
    if (!q) return byCat;
    return byCat.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
    );
  }, [restaurant, selectedCategory, dishSearch]);

  const cartItemByMenuId = useMemo(() => {
    const map = new Map<number, { cartItemId: number; qty: number }>();
    for (const ci of cart?.items || []) {
      map.set(ci.menu_item_id, { cartItemId: ci.id, qty: ci.quantity });
    }
    return map;
  }, [cart]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="h-64 animate-pulse rounded-3xl bg-white border border-[#EAE7E2]" />
      </div>
    );
  }

  if (error || !restaurant) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h2 className="text-xl font-bold">Restaurant not found</h2>
        <Link to="/restaurants" className="mt-4 inline-block text-sm font-semibold text-[#E85D3F]">
          ← Back to Restaurants
        </Link>
      </div>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <Link
        to="/restaurants"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#77736D] hover:text-[#20201E]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>All restaurants</span>
      </Link>

      {/* Cover & Header */}
      <div className="mt-4 overflow-hidden rounded-3xl border border-[#EAE7E2] bg-white shadow-card">
        <div className="relative h-56 w-full sm:h-72">
          <img
            src={restaurant.cover_image_url}
            alt={restaurant.name}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#20201E]/70 via-[#20201E]/20 to-transparent" />
          <div className="absolute bottom-5 left-6 right-6 flex flex-wrap items-end justify-between gap-4 text-white">
            <div>
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                {restaurant.cuisine} • {restaurant.price_tier}
              </span>
              <h1 className="mt-2 text-2xl font-extrabold sm:text-4xl">{restaurant.name}</h1>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-white/90 sm:text-sm">
                <MapPin className="h-3.5 w-3.5" />
                <span>{restaurant.address}</span>
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-white/95 px-4 py-2.5 text-[#20201E] shadow-sm">
              <div className="flex items-center gap-1 text-sm font-bold">
                <Star className="h-4 w-4 fill-[#D99A31] text-[#D99A31]" />
                <span>{restaurant.rating.toFixed(1)}</span>
                <span className="text-xs font-normal text-[#77736D]">({restaurant.review_count})</span>
              </div>
              <div className="h-4 w-px bg-[#EAE7E2]" />
              <div className="flex items-center gap-1 text-xs font-semibold">
                <Clock className="h-3.5 w-3.5 text-[#E85D3F]" />
                <span>{restaurant.estimated_delivery_min - 3}–{restaurant.estimated_delivery_min + 4} min</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-sm text-[#77736D]">
          <p className="max-w-2xl">{restaurant.description}</p>
          <div className="flex items-center gap-4 text-xs font-medium">
            <span>Avg prep: <strong className="text-[#20201E]">{restaurant.avg_prep_time_min} min</strong></span>
            <span>Delivery fee: <strong className="text-[#20201E]">${restaurant.delivery_fee.toFixed(2)}</strong></span>
            <span className="rounded-full bg-[#EAF6F0] px-2.5 py-1 font-semibold text-[#26845B]">
              {restaurant.is_open ? "Accepting orders" : "Closed"}
            </span>
          </div>
        </div>
      </div>

      {/* Menu Category Tabs & Dish Search */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition ${
                  selectedCategory === cat
                    ? "border-[#E85D3F] bg-[#FFF0EB] text-[#E85D3F]"
                    : "border-[#EAE7E2] bg-white text-[#77736D] hover:text-[#20201E]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#77736D]" />
            <input
              type="text"
              value={dishSearch}
              onChange={(e) => setDishSearch(e.target.value)}
              placeholder="Search dishes..."
              aria-label="Search dishes in menu"
              className="rounded-full border border-[#EAE7E2] bg-white py-1.5 pl-8 pr-3 text-xs text-[#20201E] focus:border-[#E85D3F] focus:outline-none"
            />
          </div>
        </div>

        {(cart?.item_count || 0) > 0 && (
          <button
            type="button"
            onClick={() => navigate("/checkout")}
            className="inline-flex items-center gap-2 rounded-full bg-[#E85D3F] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#D44D30]"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Checkout ({cart?.item_count}) • ${cart?.total.toFixed(2)}</span>
          </button>
        )}
      </div>

      {/* Main Grid: Menu + Reviews */}
      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
          {visibleMenu.map((item) => {
            const inCart = cartItemByMenuId.get(item.id);
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#EAE7E2] bg-white p-4 shadow-card sm:flex-row"
              >
                <div className="flex flex-1 flex-col">
                  <div className="flex items-center gap-2">
                    {item.is_vegetarian && (
                      <span
                        title="Vegetarian"
                        className="inline-flex items-center gap-1 rounded-full bg-[#EAF6F0] px-2 py-0.5 text-[10px] font-semibold text-[#26845B]"
                      >
                        <Leaf className="h-3 w-3" /> Veg
                      </span>
                    )}
                    {item.is_popular && (
                      <span className="rounded-full bg-[#FFF0EB] px-2 py-0.5 text-[10px] font-semibold text-[#E85D3F]">
                        Popular
                      </span>
                    )}
                  </div>

                  <h3 className="mt-1.5 text-base font-bold text-[#20201E]">{item.name}</h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#77736D]">
                    {item.description}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#9B958D] tabular-nums">
                    Est. prep ~{Math.round(restaurant.avg_prep_time_min * (0.7 + 0.15 * item.prep_complexity))}m • {item.calories} kcal
                  </p>

                  <div className="mt-auto flex items-center justify-between pt-3">
                    <span className="text-base font-bold text-[#20201E] tabular-nums">
                      ${item.price.toFixed(2)}
                    </span>

                    {inCart ? (
                      <div className="inline-flex items-center gap-2 rounded-full border border-[#E85D3F] bg-[#FFF0EB] px-2 py-1">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.name}`}
                          onClick={() => updateCartItem(inCart.cartItemId, inCart.qty - 1)}
                          className="rounded-full p-1 text-[#E85D3F] hover:bg-white"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[18px] text-center text-xs font-bold text-[#E85D3F] tabular-nums">
                          {inCart.qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.name}`}
                          onClick={() => updateCartItem(inCart.cartItemId, inCart.qty + 1)}
                          className="rounded-full p-1 text-[#E85D3F] hover:bg-white"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await addToCart(item.id, 1);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#20201E] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#E85D3F]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add to cart</span>
                      </button>
                    )}
                  </div>
                </div>

                <img
                  src={item.image_url}
                  alt={item.name}
                  className="h-28 w-full shrink-0 rounded-xl object-cover sm:h-28 sm:w-28"
                />
              </div>
            );
          })}
        </div>

        {/* Sidebar: Cart Quick View + Customer Reviews */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
            <h3 className="text-base font-bold text-[#20201E]">Order Basket</h3>
            {cart && cart.items.length > 0 ? (
              <div className="mt-3 space-y-3">
                <p className="text-xs font-medium text-[#77736D]">
                  From {cart.restaurant_name} ({cart.item_count} items)
                </p>
                <div className="space-y-2 border-y border-[#EAE7E2] py-3 text-sm">
                  {cart.items.map((ci) => (
                    <div key={ci.id} className="flex justify-between gap-2">
                      <span className="truncate text-[#20201E]">
                        {ci.quantity}x {ci.item_name}
                      </span>
                      <span className="font-medium tabular-nums">${ci.line_total.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-base font-bold">
                  <span>Total</span>
                  <span className="tabular-nums">${cart.total.toFixed(2)}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    className="flex-1 rounded-full border border-[#EAE7E2] py-2.5 text-xs font-semibold text-[#20201E] hover:bg-[#FAF9F6]"
                  >
                    Edit Cart
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/checkout")}
                    className="flex-1 rounded-full bg-[#E85D3F] py-2.5 text-xs font-semibold text-white hover:bg-[#D44D30]"
                  >
                    Checkout
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-[#77736D]">
                Select dishes from the menu to start building your order.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#E85D3F]" />
              <h3 className="text-base font-bold text-[#20201E]">Recent Diner Reviews</h3>
            </div>
            <div className="mt-4 space-y-4">
              {restaurant.reviews.map((rev, idx) => (
                <div key={idx} className="border-b border-[#EAE7E2] pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#20201E]">{rev.author}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#20201E]">
                      <Star className="h-3 w-3 fill-[#D99A31] text-[#D99A31]" />
                      {rev.rating.toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#77736D]">{rev.comment}</p>
                  <span className="mt-1 block text-[11px] text-[#77736D]/80">{rev.date}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </PageTransition>
  );
};
