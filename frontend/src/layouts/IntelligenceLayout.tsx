import React from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import {
  ArrowLeft,
  Cpu,
  Database,
  LineChart,
  Sliders,
  Compass,
  History,
  LayoutDashboard,
} from "lucide-react";

const TABS = [
  { to: "/intelligence", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/intelligence/dataset", label: "Dataset & Preprocessing", icon: Database },
  { to: "/intelligence/performance", label: "Model Performance", icon: LineChart },
  { to: "/intelligence/features", label: "Feature Analysis", icon: Sliders },
  { to: "/intelligence/insights", label: "Delivery Insights", icon: Compass },
  { to: "/intelligence/history", label: "Prediction History", icon: History },
];

export const IntelligenceLayout: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#20201E]">
      <header className="sticky top-0 z-40 border-b border-[#EAE7E2] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#20201E] text-white">
              <Cpu className="h-4 w-4 text-[#E85D3F]" />
            </span>
            <div>
              <p className="text-sm font-extrabold tracking-tight text-[#20201E]">
                QuickBite Intelligence
              </p>
              <p className="text-[11px] font-medium text-[#77736D]">
                ML Research, Quantile DNN & Dynamic ETA Telemetry
              </p>
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-4 py-1.5 text-xs font-semibold text-[#20201E] transition hover:border-[#E85D3F] hover:text-[#E85D3F]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Customer Storefront</span>
          </Link>
        </div>

        <nav
          aria-label="Intelligence Dashboard Navigation"
          className="mx-auto flex max-w-7xl gap-1 overflow-x-auto border-t border-[#EAE7E2] px-4 py-2 sm:px-6 lg:px-8"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? "bg-[#20201E] text-white"
                      : "text-[#77736D] hover:bg-[#FAF9F6] hover:text-[#20201E]"
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
};
