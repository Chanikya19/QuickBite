import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChefHat, CheckCircle2, Flame, PackageCheck, Handshake, PlusCircle, Loader2 } from "lucide-react";
import { api } from "../../services/api";
import { useAppState } from "../../hooks/useAppState";
import { PageTransition } from "../../components/MotionPrimitives";

export const RestaurantOpsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { confirmedLocation, authToken } = useAppState();
  const [selectedRestId, setSelectedRestId] = useState<string>("all");
  const [workloadMap, setWorkloadMap] = useState<Record<number, number>>({});
  const [prepPctMap, setPrepPctMap] = useState<Record<number, number>>({});

  const [showRegister, setShowRegister] = useState(false);
  const [partnerName, setPartnerName] = useState("");
  const [partnerCuisine, setPartnerCuisine] = useState("Seasonal Kitchen");
  const [partnerAddress, setPartnerAddress] = useState("");
  const [registerMsg, setRegisterMsg] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);

  const { data: restaurants = [] } = useQuery({
    queryKey: ["restaurants"],
    queryFn: () => api.listRestaurants(),
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["orders"],
    queryFn: () => api.listOrders(),
  });

  const actionMutation = useMutation({
    mutationFn: ({
      orderId,
      action,
      prep_progress_pct,
      kitchen_workload,
    }: {
      orderId: number;
      action: "accepted" | "preparing" | "food_ready" | "handed_to_driver";
      prep_progress_pct?: number;
      kitchen_workload?: number;
    }) =>
      api.restaurantOrderAction(orderId, {
        action,
        prep_progress_pct,
        kitchen_workload,
      }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-track", vars.orderId] });
    },
  });

  const handleRegisterPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerName.trim()) return;
    setRegistering(true);
    setRegisterMsg(null);
    try {
      let lat = confirmedLocation?.latitude;
      let lng = confirmedLocation?.longitude;
      let addr = partnerAddress.trim() || confirmedLocation?.formatted_address || "";

      if (partnerAddress.trim()) {
        const geo = await api.geocode(partnerAddress.trim());
        if (geo.results.length > 0) {
          lat = geo.results[0].latitude;
          lng = geo.results[0].longitude;
          addr = geo.results[0].formatted_address;
        }
      }

      if (lat === undefined || lng === undefined) {
        setRegisterMsg("Please provide a valid street address or confirm your delivery location first.");
        return;
      }

      const created = await api.seedNearbyPartner(
        {
          name: partnerName.trim(),
          cuisine: partnerCuisine.trim() || "Local Kitchen",
          address: addr,
          latitude: lat,
          longitude: lng,
        },
        authToken
      );
      setRegisterMsg(`Partner "${created.name}" onboarded at (${lat.toFixed(4)}, ${lng.toFixed(4)}).`);
      setPartnerName("");
      setPartnerAddress("");
      await queryClient.invalidateQueries({ queryKey: ["restaurants"] });
      await queryClient.invalidateQueries({ queryKey: ["nearby-restaurants"] });
    } catch (err) {
      setRegisterMsg(err instanceof Error ? err.message : "Could not onboard partner.");
    } finally {
      setRegistering(false);
    }
  };

  const filteredOrders = orders.filter(
    (o) => selectedRestId === "all" || o.restaurant_id === Number(selectedRestId)
  );

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#EAE7E2] bg-white p-6 shadow-card">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] px-3 py-1 text-xs font-semibold text-[#E85D3F]">
            <ChefHat className="h-3.5 w-3.5" />
            Restaurant Kitchen Operations
          </span>
          <h1 className="mt-2 text-2xl font-extrabold text-[#20201E]">
            Preparation & Kitchen Queue Management
          </h1>
          <p className="mt-1 text-xs text-[#77736D]">
            Update acceptance, preparation progress, kitchen workload, and courier handoff to dynamically recalibrate customer ETAs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowRegister((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-4 py-2 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
          >
            <PlusCircle className="h-3.5 w-3.5 text-[#E85D3F]" />
            <span>{showRegister ? "Hide Partner Registration" : "Onboard New Partner"}</span>
          </button>

          <select
            value={selectedRestId}
            onChange={(e) => setSelectedRestId(e.target.value)}
            className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-4 py-2 text-sm font-semibold text-[#20201E]"
          >
            <option value="all">All Kitchens</option>
            {restaurants.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {showRegister && (
        <form
          onSubmit={handleRegisterPartner}
          className="mt-6 rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card"
        >
          <h2 className="text-base font-bold text-[#20201E]">Register Verified Partner Kitchen</h2>
          <p className="mt-0.5 text-xs text-[#77736D]">
            Creates a verified partner restaurant with sample menu items and delivery radius around the specified address (or your current confirmed location).
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              placeholder="Kitchen Name (e.g. Copper Kettle Bistro)"
              className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#20201E] focus:border-[#E85D3F] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={partnerCuisine}
              onChange={(e) => setPartnerCuisine(e.target.value)}
              placeholder="Cuisine (e.g. Modern European)"
              className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#20201E] focus:border-[#E85D3F] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={partnerAddress}
              onChange={(e) => setPartnerAddress(e.target.value)}
              placeholder={
                confirmedLocation
                  ? `Address (blank = near ${confirmedLocation.neighborhood})`
                  : "Street address & city (required if GPS unset)"
              }
              className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-2 text-sm text-[#20201E] focus:border-[#E85D3F] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {registerMsg && <span className="text-xs font-semibold text-[#26845B]">{registerMsg}</span>}
            <button
              type="submit"
              disabled={registering}
              className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[#20201E] px-5 py-2 text-xs font-semibold text-white hover:bg-[#353532]"
            >
              {registering && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Register Verified Kitchen</span>
            </button>
          </div>
        </form>
      )}

      <div className="mt-6 space-y-4">
        {filteredOrders.map((order) => {
          const isDelivered = order.status === "Delivered";
          const wl = workloadMap[order.id] ?? Math.round(order.kitchen_workload * 100);
          const pct = prepPctMap[order.id] ?? order.prep_progress_pct;

          return (
            <div key={order.id} className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#77736D]">{order.order_code}</span>
                    <span className="rounded-full bg-[#FFF0EB] px-2.5 py-0.5 text-[11px] font-semibold text-[#E85D3F]">
                      {order.status}
                    </span>
                  </div>
                  <h2 className="mt-1 text-lg font-bold text-[#20201E]">{order.restaurant_name}</h2>
                  <p className="text-xs text-[#77736D]">
                    {order.items.map((i) => `${i.quantity}× ${i.item_name}`).join(", ")}
                  </p>
                  {order.order_notes && (
                    <p className="mt-1 text-xs font-medium text-[#E85D3F]">Note: {order.order_notes}</p>
                  )}
                </div>

                <Link
                  to={`/track/${order.id}`}
                  className="text-xs font-semibold text-[#E85D3F] hover:underline"
                >
                  Open Live Tracking →
                </Link>
              </div>

              {!isDelivered && (
                <div className="mt-4 space-y-4 border-t border-[#EAE7E2] pt-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#77736D]">
                        Kitchen Workload ({wl}%)
                      </label>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={5}
                        value={wl}
                        onChange={(e) =>
                          setWorkloadMap((prev) => ({ ...prev, [order.id]: Number(e.target.value) }))
                        }
                        className="mt-1 w-full accent-[#E85D3F]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#77736D]">
                        Preparation Progress ({pct}%)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={10}
                        value={pct}
                        onChange={(e) =>
                          setPrepPctMap((prev) => ({ ...prev, [order.id]: Number(e.target.value) }))
                        }
                        className="mt-1 w-full accent-[#26845B]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        actionMutation.mutate({
                          orderId: order.id,
                          action: "accepted",
                          kitchen_workload: wl / 100,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#26845B]" />
                      Order Accepted
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        actionMutation.mutate({
                          orderId: order.id,
                          action: "preparing",
                          prep_progress_pct: pct || 50,
                          kitchen_workload: wl / 100,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                    >
                      <Flame className="h-3.5 w-3.5 text-[#E85D3F]" />
                      Update Preparing
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        actionMutation.mutate({
                          orderId: order.id,
                          action: "food_ready",
                          prep_progress_pct: 100,
                          kitchen_workload: wl / 100,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#26845B] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      Food Ready
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        actionMutation.mutate({
                          orderId: order.id,
                          action: "handed_to_driver",
                          prep_progress_pct: 100,
                          kitchen_workload: wl / 100,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#20201E] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <Handshake className="h-3.5 w-3.5 text-[#E85D3F]" />
                      Handed to Driver
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </PageTransition>
  );
};
