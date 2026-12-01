import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  CloudRain,
  AlertTriangle,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Play,
  Flag,
  Car,
  ChefHat,
  Route,
  FileBarChart2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Thermometer,
  Wifi,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { api } from "../../services/api";
import { MapLibreView } from "../../components/MapLibreView";
import { AnimatedNumber, PageTransition } from "../../components/MotionPrimitives";

type SimEventType =
  | "advance_stage"
  | "traffic_deterioration"
  | "rainfall_increase"
  | "prep_delay"
  | "driver_delay"
  | "traffic_improvement"
  | "complete_delivery";

export const LiveTrackingPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [simNote, setSimNote] = useState<string | null>(null);
  const [intelExpanded, setIntelExpanded] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);

  const { data: ordersList = [] } = useQuery({
    queryKey: ["orders"],
    queryFn: () => api.listOrders(),
    enabled: !id,
  });

  const resolvedOrderId = id
    ? Number(id)
    : ordersList.find((o) => o.status !== "Delivered")?.id || ordersList[0]?.id;

  const { data: track, isLoading } = useQuery({
    queryKey: ["order-track", resolvedOrderId],
    queryFn: () => api.trackOrder(resolvedOrderId!),
    enabled: Boolean(resolvedOrderId),
  });

  // WebSocket subscription for live driver GPS & dynamic ETA updates
  useEffect(() => {
    if (!resolvedOrderId) return;
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${window.location.host}/api/ws/orders/${resolvedOrderId}`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => setWsConnected(false);
      ws.onmessage = () => {
        queryClient.invalidateQueries({ queryKey: ["order-track", resolvedOrderId] });
      };
    } catch {
      setWsConnected(false);
    }
    return () => {
      if (ws && ws.readyState < 2) ws.close();
    };
  }, [resolvedOrderId, queryClient]);

  const refreshEtaMutation = useMutation({
    mutationFn: () => api.refreshOrderEta(resolvedOrderId!),
    onSuccess: (updated) => {
      queryClient.setQueryData(["order-track", resolvedOrderId], updated);
      setSimNote("Refreshed route, traffic, weather, and DNN ETA.");
    },
  });

  const simMutation = useMutation({
    mutationFn: (eventType: SimEventType) => api.simulateEvent(resolvedOrderId!, eventType),
    onSuccess: (updated, eventType) => {
      queryClient.setQueryData(["order-track", resolvedOrderId], updated);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      if (eventType === "complete_delivery" || updated.order.status === "Delivered") {
        setSimNote("Delivery completed! Delivery Journey Report is ready.");
      } else if (updated.latest_change) {
        const d = updated.latest_change.delta_min;
        setSimNote(
          `DNN recalculated ETA: ${d >= 0 ? "+" : ""}${d.toFixed(1)} min (${updated.latest_change.reason})`
        );
      }
    },
  });

  if (!resolvedOrderId && !isLoading) {
    return (
      <PageTransition className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-[#EAE7E2] bg-white p-10 shadow-card">
          <h1 className="text-2xl font-bold text-[#20201E]">No active orders to track</h1>
          <p className="mt-2 text-sm text-[#77736D]">
            Place an order first to watch live lifecycle stages and dynamic DNN ETA updates.
          </p>
          <Link
            to="/restaurants"
            className="mt-6 inline-block rounded-full bg-[#E85D3F] px-6 py-3 text-sm font-semibold text-white"
          >
            Order Food Now
          </Link>
        </div>
      </PageTransition>
    );
  }

  if (isLoading || !track) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="h-96 animate-pulse rounded-3xl border border-[#EAE7E2] bg-white" />
      </div>
    );
  }

  const { order, stages, latest_change, route, intelligence, events, eta_history } = track;
  const isDelivered = order.status === "Delivered";
  const currentTotalProjected = Math.round(order.elapsed_min + order.current_remaining_eta_min);

  const freshnessBadge = (entry?: { freshness_status?: string; provider?: string }) => {
    const status = entry?.freshness_status || "unavailable";
    if (status === "live") return "Live";
    if (status === "cached") return "Cached";
    if (status === "seeded_demo") return "Demo";
    return "Fallback";
  };

  return (
    <PageTransition className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Main Tracking Header */}
      <div className="rounded-3xl border border-[#EAE7E2] bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#FAF9F6] px-3 py-1 text-xs font-bold text-[#77736D]">
                Order {order.order_code}
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  isDelivered ? "bg-[#EAF6F0] text-[#26845B]" : "bg-[#FFF0EB] text-[#E85D3F]"
                }`}
              >
                {order.status}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#EAE7E2] px-2.5 py-0.5 text-[11px] font-medium text-[#77736D]">
                <Wifi className={`h-3 w-3 ${wsConnected ? "text-[#26845B]" : "text-[#77736D]"}`} />
                {wsConnected ? "Live WS" : "Synced"} • {route.is_simulated ? "Simulated GPS" : "Live GPS"}
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-extrabold text-[#20201E] sm:text-3xl">
              {isDelivered
                ? `Delivered in ${order.actual_delivery_min?.toFixed(1)} minutes`
                : `${order.restaurant_name} • Arriving in ${Math.round(order.current_remaining_eta_min)} minutes`}
            </h1>
            <p className="mt-1 text-sm text-[#77736D]">
              Delivering to {order.delivery_address} • Last updated{" "}
              {new Date(order.updated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>

          {/* Large Remaining ETA Card */}
          <div className="flex shrink-0 items-center gap-5 rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] px-6 py-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#77736D]">
                {isDelivered ? "Actual Total Time" : "Remaining ETA"}
              </p>
              <div className="flex items-baseline gap-1.5">
                <AnimatedNumber
                  value={isDelivered ? order.actual_delivery_min?.toFixed(1) || 0 : Math.round(order.current_remaining_eta_min)}
                  className="text-4xl font-extrabold text-[#20201E]"
                />
                <span className="text-sm font-semibold text-[#77736D]">min</span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-[#20201E]">
                {isDelivered
                  ? `Completed at ${order.expected_arrival_time}`
                  : `Arrival window: ${order.expected_arrival_window}`}
              </p>
            </div>

            <div className="h-12 w-px bg-[#EAE7E2]" />

            <div className="text-xs">
              <p className="text-[#77736D]">Initial Estimate</p>
              <p className="font-bold text-[#20201E] tabular-nums">{Math.round(order.initial_eta_min)} min</p>
              <p className="mt-1 text-[#77736D]">Projected Total</p>
              <p className="font-bold text-[#E85D3F] tabular-nums">
                {isDelivered ? `${order.actual_delivery_min?.toFixed(1)} min` : `${currentTotalProjected} min`}
              </p>
            </div>
          </div>
        </div>

        {/* 8-Stage Delivery Lifecycle */}
        <div className="mt-8 border-t border-[#EAE7E2] pt-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {stages.map((st) => (
              <div key={st.index} className="relative flex flex-col">
                <div className="flex items-center gap-2">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${
                      st.completed
                        ? "bg-[#26845B] text-white"
                        : st.current
                          ? "bg-[#E85D3F] text-white ring-4 ring-[#FFF0EB]"
                          : "border border-[#EAE7E2] bg-[#FAF9F6] text-[#77736D]"
                    }`}
                  >
                    {st.completed ? <CheckCircle2 className="h-4 w-4" /> : st.index + 1}
                  </div>
                  <div
                    className={`hidden h-0.5 flex-1 lg:block ${
                      st.completed ? "bg-[#26845B]" : "bg-[#EAE7E2]"
                    } ${st.index === 7 ? "!hidden" : ""}`}
                  />
                </div>
                <p
                  className={`mt-2 text-xs font-semibold ${
                    st.current || st.completed ? "text-[#20201E]" : "text-[#77736D]"
                  }`}
                >
                  {st.name}
                </p>
                {st.timestamp && (
                  <p className="text-[11px] text-[#77736D] tabular-nums">{st.timestamp}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Left 7 Columns: Interactive MapLibre Map, Dynamic ETA Panel, Delivery Intelligence, ETA History */}
        <div className="space-y-6 lg:col-span-7">
          {/* Interactive MapLibre GL JS Map */}
          <div className="rounded-2xl border border-[#EAE7E2] bg-white p-4 shadow-card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#20201E]">Live Route & Courier Map</h2>
                <p className="text-xs text-[#77736D]">
                  {route.label} • {intelligence.remaining_distance_km.toFixed(1)} / {intelligence.route_distance_km.toFixed(1)} km remaining ({route.progress_pct}%)
                </p>
              </div>
              {!isDelivered && (
                <button
                  type="button"
                  onClick={() => refreshEtaMutation.mutate()}
                  disabled={refreshEtaMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshEtaMutation.isPending ? "animate-spin" : ""}`} />
                  <span>Refresh ETA</span>
                </button>
              )}
            </div>

            <MapLibreView
              pickup={route.pickup}
              dropoff={route.dropoff}
              driver={route.driver}
              routeGeometry={route.geometry}
              trafficLevel={intelligence.traffic_level}
              heightClass="h-72 sm:h-80"
            />
          </div>

          {/* Dynamic ETA Update Panel */}
          <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#E85D3F]" />
                <h2 className="text-base font-bold text-[#20201E]">Dynamic ETA Update</h2>
              </div>
              <span className="text-xs text-[#77736D]">
                Elapsed: <strong className="text-[#20201E] tabular-nums">{order.elapsed_min.toFixed(1)} min</strong>
              </span>
            </div>

            {latest_change ? (
              <div className="mt-4 grid gap-4 rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-4 sm:grid-cols-4">
                <div>
                  <p className="text-[11px] text-[#77736D]">Previous ETA</p>
                  <p className="text-lg font-bold text-[#20201E] tabular-nums">
                    {latest_change.previous_eta_min.toFixed(1)} min
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#77736D]">Current ETA</p>
                  <p className="text-lg font-bold text-[#20201E] tabular-nums">
                    {latest_change.current_eta_min.toFixed(1)} min
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#77736D]">Change</p>
                  <p
                    className={`inline-flex items-center gap-1 text-lg font-bold tabular-nums ${
                      latest_change.delta_min > 0 ? "text-[#E85D3F]" : "text-[#26845B]"
                    }`}
                  >
                    {latest_change.delta_min > 0 ? (
                      <TrendingUp className="h-4 w-4" />
                    ) : (
                      <TrendingDown className="h-4 w-4" />
                    )}
                    {latest_change.delta_min >= 0 ? "+" : ""}
                    {latest_change.delta_min.toFixed(1)} min
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#77736D]">Updated Window</p>
                  <p className="text-xs font-bold text-[#20201E]">{order.expected_arrival_window}</p>
                </div>
                <div className="sm:col-span-4 border-t border-[#EAE7E2] pt-2.5 text-xs text-[#20201E]">
                  <strong className="text-[#77736D]">Reason: </strong>
                  {latest_change.reason}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-[#77736D]">
                Initial DNN estimate active using live route, traffic, and weather conditions.
              </p>
            )}
          </div>

          {/* Expandable Delivery Intelligence Panel */}
          <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
            <button
              type="button"
              onClick={() => setIntelExpanded((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <h2 className="text-base font-bold text-[#20201E]">Delivery Intelligence</h2>
                <p className="text-xs text-[#77736D]">
                  Real-world conditions & telemetry feeding the Quantile DNN
                </p>
              </div>
              {intelExpanded ? (
                <ChevronUp className="h-4 w-4 text-[#77736D]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#77736D]" />
              )}
            </button>

            {intelExpanded && (
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[#77736D]">Traffic</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#77736D]">
                      {freshnessBadge(intelligence.data_freshness?.traffic)}
                    </span>
                  </div>
                  <p className="mt-1 font-bold text-[#20201E]">{intelligence.traffic_level}</p>
                  <p className="text-[11px] text-[#77736D] tabular-nums">
                    {intelligence.average_speed_kmh} km/h • {intelligence.traffic_incident_count} incidents
                  </p>
                </div>

                <div className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[#77736D]">Weather</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#77736D]">
                      {freshnessBadge(intelligence.data_freshness?.weather)}
                    </span>
                  </div>
                  <p className="mt-1 font-bold text-[#20201E]">{intelligence.weather_condition}</p>
                  <p className="inline-flex items-center gap-1 text-[11px] text-[#77736D] tabular-nums">
                    <Thermometer className="h-3 w-3" /> {intelligence.temperature_c}°C • {intelligence.rainfall_mm}mm rain
                  </p>
                </div>

                <div className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[#77736D]">Route</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#77736D]">
                      {freshnessBadge(intelligence.data_freshness?.routing)}
                    </span>
                  </div>
                  <p className="mt-1 font-bold text-[#20201E] tabular-nums">
                    {intelligence.route_distance_km.toFixed(1)} km
                  </p>
                  <p className="text-[11px] text-[#77736D] tabular-nums">
                    Travel: {intelligence.travel_time_min.toFixed(1)} min
                  </p>
                </div>

                <div className="rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] p-3">
                  <span className="text-[#77736D]">Kitchen & Driver</span>
                  <p className="mt-1 font-bold text-[#20201E]">{intelligence.restaurant_status}</p>
                  <p className="text-[11px] text-[#77736D]">
                    Load {intelligence.kitchen_workload_pct}% • {intelligence.driver_status}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* ETA Evolution Chart */}
          <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-[#20201E]">ETA Prediction Evolution</h2>
            <p className="mt-0.5 text-xs text-[#77736D]">
              Projected total journey duration (minutes) recalculated across updates
            </p>
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={eta_history} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="etaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#E85D3F" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#E85D3F" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#77736D" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="projected_total_eta_min"
                    name="Projected Total ETA (min)"
                    stroke="#E85D3F"
                    strokeWidth={2.5}
                    fill="url(#etaGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right 5 Columns: Academic Condition Simulator + Event Timeline */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-[#20201E]">Live Condition Simulator</h2>
            <p className="mt-1 text-xs text-[#77736D]">
              Simulate stage transitions or external disruptions to test real-time DNN re-inference.
            </p>

            {simNote && (
              <div className="mt-3 rounded-xl border border-[#E85D3F]/30 bg-[#FFF0EB] px-3.5 py-2.5 text-xs font-medium text-[#20201E]">
                {simNote}
              </div>
            )}

            {isDelivered ? (
              <div className="mt-4 space-y-3">
                <p className="rounded-xl bg-[#EAF6F0] px-4 py-3 text-xs font-semibold text-[#26845B]">
                  Order delivered. View the full Prediction-vs-Actual Delivery Journey Report.
                </p>
                <button
                  type="button"
                  onClick={() => navigate(`/orders/${order.id}/report`)}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#20201E] px-5 py-3 text-sm font-semibold text-white hover:bg-[#353532]"
                >
                  <FileBarChart2 className="h-4 w-4" />
                  <span>Open Delivery Journey Report</span>
                </button>
              </div>
            ) : (
              <div className="mt-4 grid gap-2.5">
                <button
                  type="button"
                  disabled={simMutation.isPending}
                  onClick={() => simMutation.mutate("advance_stage")}
                  className="flex items-center justify-between rounded-xl bg-[#20201E] px-4 py-3 text-left text-xs font-semibold text-white transition hover:bg-[#353532] disabled:opacity-50"
                >
                  <span className="inline-flex items-center gap-2">
                    <Play className="h-4 w-4 text-[#E85D3F]" />
                    Advance to Next Stage
                  </span>
                  <span className="text-[11px] text-white/75">Lifecycle</span>
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={simMutation.isPending}
                    onClick={() => simMutation.mutate("traffic_deterioration")}
                    className="flex items-center gap-2 rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2.5 text-left text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                  >
                    <Car className="h-4 w-4 shrink-0 text-[#E85D3F]" />
                    <span>Traffic Surge</span>
                  </button>

                  <button
                    type="button"
                    disabled={simMutation.isPending}
                    onClick={() => simMutation.mutate("rainfall_increase")}
                    className="flex items-center gap-2 rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2.5 text-left text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                  >
                    <CloudRain className="h-4 w-4 shrink-0 text-[#D99A31]" />
                    <span>Heavy Rain</span>
                  </button>

                  <button
                    type="button"
                    disabled={simMutation.isPending}
                    onClick={() => simMutation.mutate("prep_delay")}
                    className="flex items-center gap-2 rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2.5 text-left text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                  >
                    <ChefHat className="h-4 w-4 shrink-0 text-[#D99A31]" />
                    <span>Kitchen Delay</span>
                  </button>

                  <button
                    type="button"
                    disabled={simMutation.isPending}
                    onClick={() => simMutation.mutate("driver_delay")}
                    className="flex items-center gap-2 rounded-xl border border-[#EAE7E2] bg-[#FAF9F6] px-3 py-2.5 text-left text-xs font-semibold text-[#20201E] hover:border-[#E85D3F]"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#E85D3F]" />
                    <span>Driver Detour</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={simMutation.isPending}
                  onClick={() => simMutation.mutate("traffic_improvement")}
                  className="flex items-center justify-between rounded-xl border border-[#26845B]/30 bg-[#EAF6F0] px-4 py-2.5 text-left text-xs font-semibold text-[#26845B] hover:bg-[#ddf0e6]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Route className="h-4 w-4" />
                    Express Lane Cleared (Traffic Improves)
                  </span>
                  <span>-ETA</span>
                </button>

                <button
                  type="button"
                  disabled={simMutation.isPending}
                  onClick={() => simMutation.mutate("complete_delivery")}
                  className="mt-1 flex items-center justify-center gap-2 rounded-full bg-[#E85D3F] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#D44D30]"
                >
                  <Flag className="h-4 w-4" />
                  <span>Complete Simulated Delivery & View Report</span>
                </button>
              </div>
            )}
          </div>

          {/* Order Event Timeline */}
          <div className="rounded-2xl border border-[#EAE7E2] bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-[#20201E]">Order Event Timeline</h2>
            <div className="mt-4 space-y-4">
              {[...events].reverse().map((ev) => (
                <div key={ev.id} className="relative border-l-2 border-[#EAE7E2] pl-4">
                  <span className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-[#E85D3F]" />
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#20201E]">{ev.description}</span>
                    <span className="shrink-0 text-[#77736D] tabular-nums">{ev.event_time_label}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#77736D]">{ev.reason}</p>
                  <div className="mt-1.5 flex items-center gap-3 text-[11px] font-medium tabular-nums">
                    <span className="text-[#77736D]">
                      {ev.previous_eta_min.toFixed(1)}m → {ev.new_eta_min.toFixed(1)}m
                    </span>
                    {ev.delta_min !== 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          ev.delta_min > 0
                            ? "bg-[#FFF0EB] text-[#E85D3F]"
                            : "bg-[#EAF6F0] text-[#26845B]"
                        }`}
                      >
                        {ev.delta_min > 0 ? `+${ev.delta_min.toFixed(1)}` : ev.delta_min.toFixed(1)} min
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
};
