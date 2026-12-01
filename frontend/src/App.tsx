import React from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig } from "motion/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "./hooks/useTheme";
import { QuickBiteStateProvider } from "./hooks/useQuickBiteState";
import { Navbar } from "./components/Navbar";
import { CartDrawer } from "./components/CartDrawer";

import { HomeLocationPage } from "./pages/HomeLocationPage";
import { NearbyPage } from "./pages/NearbyPage";
import { RestaurantDetailPage } from "./pages/RestaurantDetailPage";
import { EtaEstimationPage } from "./pages/EtaEstimationPage";
import { CheckoutPaymentPage } from "./pages/CheckoutPaymentPage";
import { OrdersHistoryPage } from "./pages/OrdersHistoryPage";
import { OrderTrackingPage } from "./pages/OrderTrackingPage";
import { JourneyReportPage } from "./pages/JourneyReportPage";

import { EtaReplayPage } from "./pages/research/EtaReplayPage";
import { GeospatialAnalyticsPage } from "./pages/research/GeospatialAnalyticsPage";
import { RestaurantIntelligencePage } from "./pages/research/RestaurantIntelligencePage";
import { DeliveryAnalyticsPage } from "./pages/research/DeliveryAnalyticsPage";
import { MlDashboardPage } from "./pages/research/MlDashboardPage";

import { DataSourcesPage } from "./pages/DataSourcesPage";
import { AdminPage } from "./pages/AdminPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
    },
  },
});

function Shell() {
  const location = useLocation();
  return (
    <div className="min-h-screen bg-bg text-ink">
      <Navbar />
      <CartDrawer />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<HomeLocationPage />} />
            <Route path="/nearby" element={<NearbyPage />} />
            <Route path="/restaurants/:id" element={<RestaurantDetailPage />} />
            <Route path="/eta" element={<EtaEstimationPage />} />
            <Route path="/checkout" element={<CheckoutPaymentPage />} />
            <Route path="/orders" element={<OrdersHistoryPage />} />
            <Route path="/orders/:id/track" element={<OrderTrackingPage />} />
            <Route path="/orders/:id/report" element={<JourneyReportPage />} />

            <Route path="/research/replay" element={<EtaReplayPage />} />
            <Route path="/research/geospatial" element={<GeospatialAnalyticsPage />} />
            <Route path="/research/restaurants" element={<RestaurantIntelligencePage />} />
            <Route path="/research/deliveries" element={<DeliveryAnalyticsPage />} />
            <Route path="/research/ml" element={<MlDashboardPage />} />

            <Route path="/sources" element={<DataSourcesPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<HomeLocationPage />} />
          </Routes>
        </AnimatePresence>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <QuickBiteStateProvider>
          <MotionConfig reducedMotion="user">
            <BrowserRouter>
              <Shell />
            </BrowserRouter>
          </MotionConfig>
        </QuickBiteStateProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
