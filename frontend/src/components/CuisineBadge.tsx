import React from "react";
import {
  Pizza,
  Sandwich,
  Soup,
  UtensilsCrossed,
  Salad,
  CakeSlice,
  Utensils,
} from "lucide-react";

const CUISINE_ICON_MAP = {
  pizza: Pizza,
  burgers: Sandwich,
  biryani: Soup,
  noodles: UtensilsCrossed,
  salads: Salad,
  desserts: CakeSlice,
} as const;

export function CuisineIcon({
  cuisine,
  className = "h-4 w-4",
}: {
  cuisine: string;
  className?: string;
}) {
  const key = cuisine.toLowerCase() as keyof typeof CUISINE_ICON_MAP;
  const Icon = CUISINE_ICON_MAP[key] || Utensils;
  return <Icon className={className} strokeWidth={1.5} />;
}

export function RestaurantInitialBadge({
  name,
  cuisine,
}: {
  name: string;
  cuisine: string;
}) {
  const initial = name.trim().charAt(0).toUpperCase() || "Q";
  return (
    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-control border border-border bg-accent-tint text-accent-tint-text">
      <span className="text-sm font-medium leading-none">{initial}</span>
      <CuisineIcon cuisine={cuisine} className="mt-0.5 h-3.5 w-3.5" />
    </div>
  );
}
