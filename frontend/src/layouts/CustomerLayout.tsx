import React from "react";
import { Link, Outlet } from "react-router-dom";
import { CustomerNavbar } from "../components/CustomerNavbar";
import { CartDrawer } from "../components/CartDrawer";

export const CustomerLayout: React.FC = () => {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#20201E]">
      <CustomerNavbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <CartDrawer />
      <footer className="mt-16 border-t border-[#EAE7E2] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <p className="text-sm font-bold text-[#20201E]">QuickBite</p>
            <p className="mt-1 text-xs text-[#77736D]">
              Intelligent food ordering backed by real-time routing, weather, and Quantile DNN ETA prediction.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#77736D]">
            <Link to="/restaurants" className="hover:text-[#20201E]">
              Restaurants
            </Link>
            <Link to="/orders" className="hover:text-[#20201E]">
              My Orders
            </Link>
            <Link to="/driver" className="hover:text-[#20201E]">
              Driver App
            </Link>
            <Link to="/restaurant-ops" className="hover:text-[#20201E]">
              Kitchen Ops
            </Link>
            <Link to="/about" className="hover:text-[#20201E]">
              About
            </Link>
            <Link to="/intelligence" className="font-semibold text-[#E85D3F] hover:underline">
              ML Intelligence →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
