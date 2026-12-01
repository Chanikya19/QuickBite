import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  MapPin,
  ArrowRight,
  Receipt,
  Sparkles,
} from "lucide-react";
import { api } from "../../services/api";
import { PageTransition } from "../../components/MotionPrimitives";

export const OrderConfirmationPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const orderId = Number(id);

  const { data: order, isLoading } = useQuery({
    queryKey: ["order", orderId],
    queryFn: () => api.getOrder(orderId),
    enabled: Number.isFinite(orderId),
  });

  if (isLoading || !order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="h-80 animate-pulse rounded-3xl border border-[#EAE7E2] bg-white" />
      </div>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="overflow-hidden rounded-3xl border border-[#EAE7E2] bg-white shadow-card">
        {/* Top Confirmation Banner */}
        <div className="border-b border-[#EAE7E2] bg-[#EAF6F0]/60 px-6 py-6 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#26845B] text-white">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#26845B]">
                Order Confirmed • {order.order_code}
              </p>
              <h1 className="text-2xl font-extrabold text-[#20201E]">
                Your order from {order.restaurant_name} is confirmed
              </h1>
            </div>
          </div>
        </div>

        {/* Prominent DNN ETA Hero */}
        <div className="border-b border-[#EAE7E2] bg-[#FAF9F6] px-6 py-8 text-center sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77736D]">
            Estimated Delivery
          </p>
          <div className="mt-2 flex items-baseline justify-center gap-2">
            <span className="text-5xl font-extrabold tracking-tight text-[#20201E] tabular-nums sm:text-6xl">
              {Math.round(order.initial_eta_min)}
            </span>
            <span className="text-xl font-bold text-[#77736D]">minutes</span>
          </div>

          <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-[#EAE7E2] bg-white px-4 py-1.5 text-sm">
            <Clock className="h-4 w-4 text-[#E85D3F]" />
            <span className="font-semibold text-[#20201E]">
              Expected arrival: {order.expected_arrival_window}
            </span>
            <span className="text-xs text-[#77736D]">
              (P10–P90: {Math.round(order.initial_p10_min)}–{Math.round(order.initial_p90_min)} min)
            </span>
          </div>

          <p className="mx-auto mt-4 flex max-w-lg items-center justify-center gap-1.5 text-xs leading-relaxed text-[#77736D]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#E85D3F]" />
            <span>
              Your delivery estimate is calculated using restaurant preparation time, route
              distance, traffic, weather and driver performance.
            </span>
          </p>
        </div>

        {/* Details & Items */}
        <div className="space-y-6 px-6 py-6 sm:px-8">
          <div className="grid gap-4 rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold text-[#77736D]">Delivery Address</p>
              <p className="mt-1 flex items-start gap-1.5 text-sm font-medium text-[#20201E]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#E85D3F]" />
                <span>
                  {order.delivery_address}, {order.neighborhood}
                </span>
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#77736D]">Current Status & Courier</p>
              <p className="mt-1 text-sm font-bold text-[#20201E]">{order.status}</p>
              <p className="text-xs text-[#77736D]">
                Assigned: {order.driver_name} ({order.driver_vehicle})
              </p>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#20201E]">
              <Receipt className="h-4 w-4 text-[#E85D3F]" />
              <span>Ordered Items</span>
            </div>
            <div className="mt-3 divide-y divide-[#EAE7E2] rounded-2xl border border-[#EAE7E2] px-4">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-3 text-sm">
                  <span className="text-[#20201E]">
                    {item.quantity} × {item.item_name}
                  </span>
                  <span className="font-semibold tabular-nums">${item.line_total.toFixed(2)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between py-3 text-sm font-bold text-[#20201E]">
                <span>Total Paid ({order.payment_method})</span>
                <span className="tabular-nums">${order.total_amount.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <Link
              to={`/track/${order.id}`}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#E85D3F] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#D44D30]"
            >
              <span>Track Order Live</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/orders"
              className="flex items-center justify-center rounded-full border border-[#EAE7E2] px-6 py-3.5 text-sm font-semibold text-[#20201E] hover:bg-[#FAF9F6]"
            >
              View All Orders
            </Link>
          </div>
        </div>
      </div>
    </PageTransition>
  );
};
