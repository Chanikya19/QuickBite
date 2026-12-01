import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  MapPin,
  ShoppingBag,
  Cpu,
  Menu,
  X,
  ChevronDown,
} from "lucide-react";
import { useAppState } from "../hooks/useAppState";
import { LocationPicker } from "./LocationSelectorModal";

const NAV_LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/restaurants", label: "Restaurants" },
  { to: "/orders", label: "My Orders" },
  { to: "/track", label: "Track Order" },
  { to: "/about", label: "About" },
];

export const CustomerNavbar: React.FC = () => {
  const {
    neighborhood,
    confirmedLocation,
    setConfirmedLocation,
    locationModalOpen,
    setLocationModalOpen,
    cart,
    setCartOpen,
  } = useAppState();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const itemCount = cart?.item_count || 0;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#EAE7E2] bg-[#FAF9F6]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Left: Brand + Location Selector */}
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-2.5 focus:outline-none">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E85D3F] text-white shadow-sm">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M12 3C7.03 3 3 7.03 3 12C3 16.97 7.03 21 12 21C14.7 21 17.12 19.81 18.77 17.92L15.85 15.38C14.9 16.46 13.53 17.14 12 17.14C9.16 17.14 6.86 14.84 6.86 12C6.86 9.16 9.16 6.86 12 6.86C14.84 6.86 17.14 9.16 17.14 12H21C21 7.03 16.97 3 12 3Z"
                    fill="currentColor"
                  />
                  <circle cx="17.5" cy="14.5" r="2.2" fill="currentColor" />
                </svg>
              </span>
              <span className="text-lg font-bold tracking-tight text-[#20201E]">
                QuickBite
              </span>
            </Link>

            <div className="hidden h-5 w-px bg-[#EAE7E2] md:block" />

            <button
              type="button"
              onClick={() => setLocationModalOpen(true)}
              aria-label="Select delivery location"
              className={`hidden max-w-[240px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition md:inline-flex ${
                confirmedLocation
                  ? "border-[#EAE7E2] bg-white text-[#20201E] hover:border-[#E85D3F]"
                  : "border-[#E85D3F]/60 bg-[#FFF0EB] text-[#C84327] hover:border-[#E85D3F]"
              }`}
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#E85D3F]" />
              <span className="truncate">
                {confirmedLocation ? neighborhood : "Set delivery location"}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#77736D]" />
            </button>
          </div>

          {/* Center: Primary Customer Nav */}
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Customer Navigation">
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-[#FFF0EB] text-[#E85D3F]"
                      : "text-[#77736D] hover:bg-[#F2EFEA] hover:text-[#20201E]"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Right: Intelligence Switcher + Cart */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate("/intelligence")}
              className="hidden items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#20201E] transition hover:border-[#20201E]/30 hover:bg-[#F5F3EE] sm:inline-flex"
            >
              <Cpu className="h-3.5 w-3.5 text-[#E85D3F]" />
              <span>ML Intelligence</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label="Open shopping cart"
              className="relative inline-flex items-center gap-2 rounded-full bg-[#20201E] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#353532]"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              {itemCount > 0 && (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#E85D3F] px-1.5 text-xs font-bold text-white tabular-nums">
                  {itemCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#EAE7E2] bg-white text-[#20201E] lg:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown */}
        {mobileOpen && (
          <div className="border-t border-[#EAE7E2] bg-white px-4 py-3 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setLocationModalOpen(true);
              }}
              className="mb-3 flex w-full items-center justify-between rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-[#20201E]"
            >
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-[#E85D3F]" />
                {confirmedLocation ? `Delivering to ${neighborhood}` : "Set your delivery location"}
              </span>
              <span className="text-[#E85D3F]">Change</span>
            </button>

            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive ? "bg-[#FFF0EB] text-[#E85D3F]" : "text-[#20201E] hover:bg-[#FAF9F6]"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  navigate("/intelligence");
                }}
                className="mt-1 flex items-center gap-2 rounded-lg border border-[#EAE7E2] px-3 py-2 text-left text-sm font-semibold text-[#20201E]"
              >
                <Cpu className="h-4 w-4 text-[#E85D3F]" />
                <span>Switch to ML Intelligence</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Location Selection Modal */}
      {locationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#20201E]/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-xl rounded-3xl border border-[#EAE7E2] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EAE7E2] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#20201E]">Select Delivery Location</h2>
                <p className="text-xs text-[#77736D]">
                  Use browser GPS or search and confirm your address pin on the map
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLocationModalOpen(false)}
                className="rounded-full p-2 text-[#77736D] hover:bg-[#FAF9F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4">
              <LocationPicker
                initialLocation={confirmedLocation}
                onConfirm={(loc) => setConfirmedLocation(loc)}
              />
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setLocationModalOpen(false)}
                className="rounded-full bg-[#E85D3F] px-5 py-2 text-xs font-semibold text-white hover:bg-[#D44D30]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
