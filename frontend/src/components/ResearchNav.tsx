import React from "react";
import { Link, useLocation } from "react-router-dom";

const TABS = [
  { to: "/research/replay", label: "ETA replay" },
  { to: "/research/geospatial", label: "Geospatial analytics" },
  { to: "/research/restaurants", label: "Restaurant intelligence" },
  { to: "/research/deliveries", label: "Delivery & route" },
  { to: "/research/ml", label: "ML dashboard" },
];

export function ResearchNav() {
  const location = useLocation();
  return (
    <div className="mb-6 border-b border-border">
      <nav aria-label="Research dashboards" className="flex gap-1 overflow-x-auto">
        {TABS.map((t) => {
          const active = location.pathname === t.to;
          return (
            <Link
              key={t.to}
              to={t.to}
              className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium no-underline transition-colors ${
                active
                  ? "border-accent text-ink"
                  : "border-transparent text-secondary hover:text-ink"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
