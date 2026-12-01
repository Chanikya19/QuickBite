import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Compass, Cpu, Database, MapPin, Moon, Monitor, Receipt, Shield, ShoppingBag, Sun } from "lucide-react";
import { useTheme } from "../hooks/useTheme";
import { formatMoney, useQuickBiteState } from "../hooks/useQuickBiteState";

const NAV_ITEMS = [
  { to: "/", match: ["/", "/nearby", "/restaurants", "/eta", "/checkout"], label: "Discover & ETA", icon: Compass },
  { to: "/orders", match: ["/orders"], label: "Orders", icon: Receipt },
  { to: "/research/replay", match: ["/research"], label: "Research & ML", icon: Cpu },
  { to: "/sources", match: ["/sources"], label: "Data sources", icon: Database },
  { to: "/admin", match: ["/admin"], label: "Admin", icon: Shield },
];

function isNavActive(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => (prefix === "/" ? pathname === "/" : pathname.startsWith(prefix)));
}

export function Navbar() {
  const location = useLocation();
  const { preference, cycleTheme } = useTheme();
  const {
    location: chosenLoc,
    scenarioItemCount,
    scenarioSubtotal,
    scenarioCurrency,
    scenarioRestaurantIsPartner,
    setCartOpen,
    activeOrderId,
  } = useQuickBiteState();

  const ThemeIcon = preference === "light" ? Sun : preference === "dark" ? Moon : Monitor;
  const themeLabel = preference === "light" ? "Light" : preference === "dark" ? "Dark" : "Auto";

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-4">
          <Link to="/" className="flex items-center gap-2 text-ink no-underline">
            <span className="flex h-8 w-8 items-center justify-center rounded-control bg-accent text-accent-on text-sm font-medium shadow-sm">
              QB
            </span>
            <span className="text-base font-medium tracking-tight">QuickBite ETA</span>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(location.pathname, item.match);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-medium no-underline transition-colors ${
                    active ? "bg-accent-tint text-accent-text" : "text-secondary hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {item.label}
                  {item.to === "/orders" && activeOrderId && (
                    <span className="h-1.5 w-1.5 rounded-full bg-success" title="Active order" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-ink no-underline hover:border-accent"
          >
            <MapPin className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
            <span className="max-w-[140px] truncate">
              {chosenLoc ? chosenLoc.short_label : "Set location"}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            data-testid="navbar-cart-btn"
            aria-label={`Open cart (${scenarioItemCount} items)`}
            className={`inline-flex items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              scenarioItemCount > 0
                ? "border-accent bg-accent text-accent-on hover:bg-accent-hover"
                : "border-border bg-bg text-ink hover:border-accent"
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="tabular-nums">
              {scenarioItemCount > 0
                ? scenarioRestaurantIsPartner && scenarioSubtotal > 0
                  ? `${scenarioItemCount} · ${formatMoney(scenarioSubtotal, scenarioCurrency)}`
                  : `${scenarioItemCount}`
                : "Cart"}
            </span>
          </button>

          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Theme: ${themeLabel}`}
            className="inline-flex items-center gap-1.5 rounded-control border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-secondary hover:text-ink"
          >
            <ThemeIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">{themeLabel}</span>
          </button>
        </div>
      </div>

      {/* Mobile secondary nav strip */}
      <nav aria-label="Mobile sections" className="flex md:hidden border-t border-border px-3 py-1.5 gap-1 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(location.pathname, item.match);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`whitespace-nowrap rounded-control px-2.5 py-1 text-xs font-medium no-underline ${
                active ? "bg-accent-tint text-accent-text" : "text-secondary"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
