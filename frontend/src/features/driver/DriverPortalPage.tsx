import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bike,
  CheckCircle2,
  LocateFixed,
  Navigation,
  PackageCheck,
  Play,
  Radio,
  Flag,
  Square,
  XCircle,
  ShieldCheck,
} from "lucide-react";
import { api } from "../../services/api";
import { useAppState } from "../../hooks/useAppState";
import { PageTransition } from "../../components/MotionPrimitives";

export const DriverPortalPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { currentUser, loginWithCredentials } = useAppState();
  const [selectedDriverId, setSelectedDriverId] = useState<number>(1);
  const [authenticated, setAuthenticated] = useState(true);
  const [gpsActiveOrderId, setGpsActiveOrderId] = useState<number | null>(null);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const watchRef = useRef<number | null>(null);

  const { data: drivers = [] } = useQuery({
    queryKey: ["drivers"],
    queryFn: () => api.listDrivers(),
  });

  const { data: trackingModeData } = useQuery({
    queryKey: ["tracking-mode"],
    queryFn: () => api.getTrackingMode(),
  });

  const { data: allOrders = [] } = useQuery({
    queryKey: ["orders"],
    queryFn: () => api.listOrders(),
  });

  const modeMutation = useMutation({
    mutationFn: (mode: "simulated" | "gps") => api.setTrackingMode(mode),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tracking-mode"] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });

  const actionMutation = useMutation({
    mutationFn: ({
      orderId,
      action,
    }: {
      orderId: number;
      action:
        | "accept"
        | "reject"
        | "arrived_restaurant"
        | "confirm_pickup"
        | "start_delivery"
        | "mark_arriving"
        | "complete_delivery";
    }) => api.driverOrderAction(orderId, selectedDriverId, action),
    onSuccess: (_, vars) => {
      if (vars.action === "complete_delivery") stopGpsSharing();
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-track", vars.orderId] });
    },
  });

  const stopGpsSharing = () => {
    if (watchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    setGpsActiveOrderId(null);
    setGpsMessage("GPS sharing stopped.");
  };

  useEffect(() => {
    return () => {
      if (watchRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
      }
    };
  }, []);

  const startGpsSharing = (orderId: number) => {
    if (!navigator.geolocation) {
      setGpsMessage("Browser Geolocation API is unavailable in this environment.");
      return;
    }
    setGpsActiveOrderId(orderId);
    setGpsMessage("Requesting explicit driver GPS permission...");
    let lastSent = 0;

    watchRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const now = Date.now();
        if (now - lastSent < 5000) return;
        lastSent = now;
        try {
          await api.postDriverLocation({
            driver_id: selectedDriverId,
            order_id: orderId,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy_m: Math.round(pos.coords.accuracy),
            tracking_mode: "gps",
          });
          setGpsMessage(
            `Live GPS sent: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)}m)`
          );
          queryClient.invalidateQueries({ queryKey: ["orders"] });
        } catch {
          setGpsMessage("Failed to upload GPS reading.");
        }
      },
      (err) => {
        setGpsMessage(`GPS permission declined (${err.message}).`);
        setGpsActiveOrderId(null);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  };

  const activeMode = trackingModeData?.mode || "simulated";
  const currentDriver = drivers.find((d) => d.id === selectedDriverId);
  const relevantOrders = allOrders.filter(
    (o) => o.driver_id === selectedDriverId || o.status !== "Delivered"
  );

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header & Admin Tracking Mode Control */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#EAE7E2] bg-white p-6 shadow-card">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0EB] px-3 py-1 text-xs font-semibold text-[#E85D3F]">
            <Bike className="h-3.5 w-3.5" />
            Driver Operations Console
          </span>
          <h1 className="mt-2 text-2xl font-extrabold text-[#20201E]">
            Courier Dispatch & Live GPS Sharing
          </h1>
          <p className="mt-1 text-xs text-[#77736D]">
            Separate driver portal for accepting orders, confirming pickups, and streaming GPS or route-interpolated telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-2 text-xs">
            <span className="px-2 font-semibold text-[#77736D]">Admin Tracking Mode:</span>
            <button
              type="button"
              onClick={() => modeMutation.mutate("simulated")}
              className={`rounded-full px-3 py-1 font-semibold transition ${
                activeMode === "simulated" ? "bg-[#20201E] text-white" : "text-[#77736D]"
              }`}
            >
              Simulated GPS
            </button>
            <button
              type="button"
              onClick={() => modeMutation.mutate("gps")}
              className={`rounded-full px-3 py-1 font-semibold transition ${
                activeMode === "gps" ? "bg-[#26845B] text-white" : "text-[#77736D]"
              }`}
            >
              Real GPS
            </button>
          </div>
        </div>
      </div>

      {/* Driver Authentication Bar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-[#77736D]">Signed-in Courier:</label>
          <select
            value={selectedDriverId}
            onChange={(e) => setSelectedDriverId(Number(e.target.value))}
            className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-2 text-sm font-semibold text-[#20201E]"
          >
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.vehicle_type} • {d.rating}★)
              </option>
            ))}
          </select>
          {currentDriver && (
            <span className="text-xs text-[#77736D]">
              Avg speed {currentDriver.avg_speed_kmh} km/h • On-time {Math.round(currentDriver.on_time_rate * 100)}%
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentUser ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF9F6] px-3 py-1 text-xs font-medium text-[#20201E]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#26845B]" />
              {currentUser.email} ({currentUser.role})
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void loginWithCredentials("driver@quickbite.demo", "demo123")}
              className="rounded-full border border-[#EAE7E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
            >
              Demo Courier Sign-In
            </button>
          )}
          <button
            type="button"
            onClick={() => setAuthenticated((a) => !a)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold ${
              authenticated ? "bg-[#EAF6F0] text-[#26845B]" : "bg-[#FFF0EB] text-[#E85D3F]"
            }`}
          >
            {authenticated ? "Courier Shift Active" : "Sign In to Shift"}
          </button>
        </div>
      </div>

      {gpsMessage && (
        <div className="mt-4 rounded-xl border border-[#EAE7E2] bg-white px-4 py-3 text-xs font-medium text-[#20201E]">
          {gpsMessage}
        </div>
      )}

      {/* Assigned & Active Orders */}
      <div className="mt-6 space-y-4">
        {relevantOrders.map((order) => {
          const isDelivered = order.status === "Delivered";
          const sharingThis = gpsActiveOrderId === order.id;

          return (
            <div
              key={order.id}
              className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#77736D]">{order.order_code}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isDelivered ? "bg-[#EAF6F0] text-[#26845B]" : "bg-[#FFF0EB] text-[#E85D3F]"
                      }`}
                    >
                      {order.status}
                    </span>
                    <span className="rounded-full border border-[#EAE7E2] px-2 py-0.5 text-[11px] font-medium text-[#77736D]">
                      Mode: {order.tracking_mode === "gps" ? "Real GPS" : "Simulated Route GPS"}
                    </span>
                  </div>
                  <h2 className="mt-1 text-lg font-bold text-[#20201E]">
                    {order.restaurant_name} → {order.delivery_address}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#77736D]">
                    Distance remaining: {order.remaining_distance_km.toFixed(1)} km • Current ETA:{" "}
                    {Math.round(order.current_remaining_eta_min)} min
                  </p>
                </div>

                <Link
                  to={`/track/${order.id}`}
                  className="text-xs font-semibold text-[#E85D3F] hover:underline"
                >
                  View Customer Tracking →
                </Link>
              </div>

              {!isDelivered && authenticated && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EAE7E2] pt-4">
                  <button
                    type="button"
                    onClick={() => actionMutation.mutate({ orderId: order.id, action: "accept" })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#26845B]" />
                    Accept Delivery
                  </button>
                  <button
                    type="button"
                    onClick={() => actionMutation.mutate({ orderId: order.id, action: "reject" })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#F2D5CA] bg-[#FFF8F5] px-3.5 py-1.5 text-xs font-semibold text-[#C84327] hover:border-[#E85D3F]"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject & Reassign
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      actionMutation.mutate({ orderId: order.id, action: "arrived_restaurant" })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Navigate / At Restaurant
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      actionMutation.mutate({ orderId: order.id, action: "confirm_pickup" })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                  >
                    <PackageCheck className="h-3.5 w-3.5 text-[#E85D3F]" />
                    Confirm Pickup
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      actionMutation.mutate({ orderId: order.id, action: "start_delivery" })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#20201E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#353532]"
                  >
                    <Play className="h-3.5 w-3.5 text-[#E85D3F]" />
                    Start Delivery
                  </button>

                  {sharingThis ? (
                    <button
                      type="button"
                      onClick={stopGpsSharing}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#26845B] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      <Square className="h-3 w-3" />
                      Stop GPS Stream
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startGpsSharing(order.id)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#26845B]/40 bg-[#EAF6F0] px-3.5 py-1.5 text-xs font-semibold text-[#26845B]"
                    >
                      <Radio className="h-3.5 w-3.5" />
                      Share Browser GPS
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      actionMutation.mutate({ orderId: order.id, action: "mark_arriving" })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] px-3.5 py-1.5 text-xs font-semibold text-[#20201E]"
                  >
                    <LocateFixed className="h-3.5 w-3.5 text-[#D99A31]" />
                    Mark Arriving
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      actionMutation.mutate({ orderId: order.id, action: "complete_delivery" })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#E85D3F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D44D30]"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Complete Delivery
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </PageTransition>
  );
};
