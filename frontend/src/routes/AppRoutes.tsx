import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { CustomerLayout } from "../layouts/CustomerLayout";
import { IntelligenceLayout } from "../layouts/IntelligenceLayout";
import { HomePage } from "../features/home/HomePage";
import { RestaurantsPage } from "../features/restaurants/RestaurantsPage";
import { RestaurantDetailPage } from "../features/restaurants/RestaurantDetailPage";
import { CheckoutPage } from "../features/checkout/CheckoutPage";
import { OrderConfirmationPage } from "../features/orders/OrderConfirmationPage";
import { MyOrdersPage } from "../features/orders/MyOrdersPage";
import { LiveTrackingPage } from "../features/tracking/LiveTrackingPage";
import { DeliveryReportPage } from "../features/reports/DeliveryReportPage";
import { AboutPage } from "../features/about/AboutPage";
import { DriverPortalPage } from "../features/driver/DriverPortalPage";
import { RestaurantOpsPage } from "../features/restaurant_ops/RestaurantOpsPage";
import { OverviewTab } from "../features/analytics/OverviewTab";
import { DatasetTab } from "../features/analytics/DatasetTab";
import { ModelPerformanceTab } from "../features/analytics/ModelPerformanceTab";
import { FeatureAnalysisTab } from "../features/analytics/FeatureAnalysisTab";
import { DeliveryInsightsTab } from "../features/analytics/DeliveryInsightsTab";
import { PredictionHistoryTab } from "../features/analytics/PredictionHistoryTab";

export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      {/* Customer Storefront Experience */}
      <Route element={<CustomerLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/restaurants" element={<RestaurantsPage />} />
        <Route path="/restaurants/:id" element={<RestaurantDetailPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/orders" element={<MyOrdersPage />} />
        <Route path="/orders/:id/confirmation" element={<OrderConfirmationPage />} />
        <Route path="/orders/:id/report" element={<DeliveryReportPage />} />
        <Route path="/track" element={<LiveTrackingPage />} />
        <Route path="/track/:id" element={<LiveTrackingPage />} />
        <Route path="/driver" element={<DriverPortalPage />} />
        <Route path="/restaurant-ops" element={<RestaurantOpsPage />} />
        <Route path="/about" element={<AboutPage />} />
      </Route>

      {/* Separate ML Intelligence & Analytics Dashboard */}
      <Route path="/intelligence" element={<IntelligenceLayout />}>
        <Route index element={<OverviewTab />} />
        <Route path="dataset" element={<DatasetTab />} />
        <Route path="performance" element={<ModelPerformanceTab />} />
        <Route path="features" element={<FeatureAnalysisTab />} />
        <Route path="insights" element={<DeliveryInsightsTab />} />
        <Route path="history" element={<PredictionHistoryTab />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};
