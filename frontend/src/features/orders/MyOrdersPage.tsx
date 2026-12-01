import React from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, ArrowRight, FileBarChart2, RotateCcw, MapPin } from "lucide-react";
import { api } from "../../services/api";
import { PageTransition } from "../../components/MotionPrimitives";

export const MyOrdersPage: React.FC = () => {
  const queryClient = useQueryClient();

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["orders"],
    queryFn: () => api.listOrders(),
  });

  const resetMutation = useMutation({
    mutationFn: () => api.resetDemoData(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });

  return (
    <PageTransition className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EAE7E2] pb-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#20201E]">My Orders</h1>
          <p className="mt-1 text-sm text-[#77736D]">
            Track active deliveries in real time or inspect post-delivery journey reports
          </p>
        </div>

        <button
          type="button"
          onClick={() => resetMutation.mutate()}
          disabled={resetMutation.isPending}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-white px-4 py-2 text-xs font-semibold text-[#20201E] transition hover:bg-[#FAF9F6]"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#E85D3F]" />
          <span>{resetMutation.isPending ? "Resetting..." : "Reset Demo Data"}</span>
        </button>
      </div>

      {isLoading ? (
        <div className="mt-6 space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl border border-[#EAE7E2] bg-white" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-[#EAE7E2] bg-white p-12 text-center shadow-card">
          <h2 className="text-xl font-bold text-[#20201E]">No orders yet</h2>
          <p className="mt-2 text-sm text-[#77736D]">
            Place your first order to experience live DNN ETA tracking.
          </p>
          <Link
            to="/restaurants"
            className="mt-6 inline-block rounded-full bg-[#E85D3F] px-6 py-3 text-sm font-semibold text-white"
          >
            Browse Restaurants
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {orders.map((order) => {
            const isDelivered = order.status === "Delivered";
            return (
              <div
                key={order.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-4">
                  <img
                    src={order.restaurant_image}
                    alt={order.restaurant_name}
                    className="h-20 w-20 shrink-0 rounded-2xl object-cover"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#77736D]">{order.order_code}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isDelivered
                            ? "bg-[#EAF6F0] text-[#26845B]"
                            : "bg-[#FFF0EB] text-[#E85D3F]"
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>

                    <h2 className="mt-1 text-lg font-bold text-[#20201E]">
                      {order.restaurant_name}
                    </h2>

                    <p className="mt-0.5 text-xs text-[#77736D]">
                      {order.items.map((i) => `${i.quantity}× ${i.item_name}`).join(", ")}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#77736D]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {order.neighborhood}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#20201E] tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-[#E85D3F]" />
                        {isDelivered
                          ? `Delivered in ${order.actual_delivery_min?.toFixed(1)} min (Est: ${Math.round(order.initial_eta_min)} min)`
                          : `${Math.round(order.current_remaining_eta_min)} min remaining`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                  <span className="text-base font-bold text-[#20201E] tabular-nums">
                    ${order.total_amount.toFixed(2)}
                  </span>

                  {isDelivered ? (
                    <Link
                      to={`/orders/${order.id}/report`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#20201E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#353532]"
                    >
                      <FileBarChart2 className="h-3.5 w-3.5" />
                      <span>Delivery Report</span>
                    </Link>
                  ) : (
                    <Link
                      to={`/track/${order.id}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#E85D3F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D44D30]"
                    >
                      <span>Track Live</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageTransition>
  );
};
