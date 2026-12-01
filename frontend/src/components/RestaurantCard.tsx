import React from "react";
import { Link } from "react-router-dom";
import { Star, Clock, Bike } from "lucide-react";
import { motion } from "motion/react";
import type { Restaurant } from "../types";

export const RestaurantCard: React.FC<{ restaurant: Restaurant }> = ({ restaurant }) => {
  return (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ duration: 0.18 }}
      className="group overflow-hidden rounded-2xl border border-[#EAE7E2] bg-white shadow-card transition-shadow hover:shadow-soft"
    >
      <Link to={`/restaurants/${restaurant.id}`} className="block focus:outline-none">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F2EFEA]">
          <img
            src={restaurant.image_url}
            alt={restaurant.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <div className="absolute left-3 top-3 flex items-center gap-1.5">
            <span className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-[#20201E] shadow-sm backdrop-blur-sm">
              {restaurant.estimated_delivery_min - 3}–{restaurant.estimated_delivery_min + 4} min
            </span>
          </div>
          <div className="absolute right-3 top-3">
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-sm ${
                restaurant.is_open
                  ? "bg-[#EAF6F0] text-[#26845B]"
                  : "bg-[#F2EFEA] text-[#77736D]"
              }`}
            >
              {restaurant.is_open ? "Open" : "Closed"}
            </span>
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-base font-bold text-[#20201E] group-hover:text-[#E85D3F]">
              {restaurant.name}
            </h3>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FAF9F6] px-2 py-0.5 text-xs font-semibold text-[#20201E]">
              <Star className="h-3.5 w-3.5 fill-[#D99A31] text-[#D99A31]" />
              {restaurant.rating.toFixed(1)}
            </span>
          </div>

          <p className="mt-1 text-xs font-medium text-[#77736D]">
            {restaurant.cuisine} • {restaurant.price_tier} • {restaurant.neighborhood}
          </p>

          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#77736D]">
            {restaurant.description}
          </p>

          <div className="mt-3.5 flex items-center justify-between border-t border-[#EAE7E2] pt-3 text-xs text-[#77736D]">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {restaurant.avg_prep_time_min} min prep
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[#20201E]">
              <Bike className="h-3.5 w-3.5 text-[#E85D3F]" />
              ${restaurant.delivery_fee.toFixed(2)} delivery
            </span>
          </div>
        </div>
      </Link>
    </motion.div>
  );
};
