import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Sparkles,
  Timer,
  Bike,
  ChefHat,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  BarChart,
  Bar,
  Cell,
} from "recharts";
import { api } from "../../services/api";
import { PageTransition } from "../../components/MotionPrimitives";

export const DeliveryReportPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const orderId = Number(id);

  const { data: report, isLoading, error } = useQuery({
    queryKey: ["order-report", orderId],
    queryFn: () => api.getOrderReport(orderId),
    enabled: Number.isFinite(orderId),
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="h-96 animate-pulse rounded-3xl border border-[#EAE7E2] bg-white" />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-[#EAE7E2] bg-white p-10 shadow-card">
          <h1 className="text-xl font-bold text-[#20201E]">Report not yet available</h1>
          <p className="mt-2 text-sm text-[#77736D]">
            Complete the simulated delivery on the tracking page to generate the full journey report.
          </p>
          <Link
            to={`/track/${orderId}`}
            className="mt-6 inline-block rounded-full bg-[#E85D3F] px-6 py-2.5 text-sm font-semibold text-white"
          >
            Back to Live Tracking
          </Link>
        </div>
      </div>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to="/orders"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#77736D] hover:text-[#20201E]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to My Orders</span>
      </Link>

      {/* Report Header */}
      <div className="mt-4 rounded-3xl border border-[#EAE7E2] bg-white p-6 shadow-card sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF6F0] px-3 py-1 text-xs font-semibold text-[#26845B]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Completed Delivery Journey • {report.order_code}
            </span>
            <h1 className="mt-3 text-2xl font-extrabold text-[#20201E] sm:text-3xl">
              {report.restaurant_name} → {report.delivery_address}
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#77736D]">
              {report.summary_text}
            </p>
          </div>
          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] px-5 py-3 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#77736D]">
              Initial Confidence Check
            </p>
            <p
              className={`mt-1 text-sm font-bold ${
                report.within_initial_interval ? "text-[#26845B]" : "text-[#D99A31]"
              }`}
            >
              {report.within_initial_interval
                ? "Arrived within P10–P90 window"
                : "Shifted outside initial window due to events"}
            </p>
            <p className="text-xs text-[#77736D]">Initial range: {report.initial_window_label}</p>
          </div>
        </div>

        {/* Key Metric Cards */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-4">
            <p className="text-xs font-medium text-[#77736D]">Initial Predicted ETA</p>
            <p className="mt-1 text-2xl font-extrabold text-[#20201E] tabular-nums">
              {report.initial_predicted_eta_min.toFixed(1)} min
            </p>
            <p className="mt-0.5 text-[11px] text-[#77736D]">Window: {report.initial_window_label}</p>
          </div>

          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-4">
            <p className="text-xs font-medium text-[#77736D]">Final Predicted ETA</p>
            <p className="mt-1 text-2xl font-extrabold text-[#20201E] tabular-nums">
              {report.final_predicted_eta_min.toFixed(1)} min
            </p>
            <p className="mt-0.5 text-[11px] text-[#77736D]">Window: {report.final_window_label}</p>
          </div>

          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-4">
            <p className="text-xs font-medium text-[#77736D]">Actual Delivery Time</p>
            <p className="mt-1 text-2xl font-extrabold text-[#26845B] tabular-nums">
              {report.actual_delivery_time_min.toFixed(1)} min
            </p>
            <p className="mt-0.5 text-[11px] text-[#77736D]">Courier: {report.driver_name}</p>
          </div>

          <div className="rounded-2xl border border-[#EAE7E2] bg-[#FAF9F6] p-4">
            <p className="text-xs font-medium text-[#77736D]">Initial Prediction Error</p>
            <p className="mt-1 text-2xl font-extrabold text-[#E85D3F] tabular-nums">
              {report.prediction_error_min >= 0 ? "+" : ""}
              {report.prediction_error_min.toFixed(1)} min
            </p>
            <p className="mt-0.5 text-[11px] text-[#77736D]">
              Absolute error: {report.abs_error_min.toFixed(1)} min
            </p>
          </div>
        </div>

        {/* Phase Breakdown */}
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-3 rounded-2xl border border-[#EAE7E2] px-4 py-3">
            <ChefHat className="h-5 w-5 text-[#E85D3F]" />
            <div>
              <p className="text-xs text-[#77736D]">Preparation Duration</p>
              <p className="text-sm font-bold text-[#20201E] tabular-nums">
                {report.prep_duration_min.toFixed(1)} min
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-[#EAE7E2] px-4 py-3">
            <Bike className="h-5 w-5 text-[#26845B]" />
            <div>
              <p className="text-xs text-[#77736D]">Transit & Delivery Duration</p>
              <p className="text-sm font-bold text-[#20201E] tabular-nums">
                {report.delivery_duration_min.toFixed(1)} min
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-[#EAE7E2] px-4 py-3">
            <Timer className="h-5 w-5 text-[#20201E]" />
            <div>
              <p className="text-xs text-[#77736D]">Total Journey Duration</p>
              <p className="text-sm font-bold text-[#20201E] tabular-nums">
                {report.total_journey_duration_min.toFixed(1)} min
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row: Prediction Evolution + SHAP Feature Explanations */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card lg:col-span-7">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#E85D3F]" />
            <h2 className="text-base font-bold text-[#20201E]">Prediction Evolution Timeline</h2>
          </div>
          <p className="mt-1 text-xs text-[#77736D]">
            How the DNN prediction evolved across events compared to actual completion ({report.actual_delivery_time_min.toFixed(1)} min)
          </p>

          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={report.eta_evolution} margin={{ top: 12, right: 20, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#77736D" }} />
                <YAxis tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#EAE7E2",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <ReferenceLine
                  y={report.actual_delivery_time_min}
                  stroke="#26845B"
                  strokeDasharray="4 4"
                  label={{
                    value: `Actual (${report.actual_delivery_time_min.toFixed(1)}m)`,
                    position: "insideTopRight",
                    fill: "#26845B",
                    fontSize: 11,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="projected_total_eta_min"
                  name="Predicted Total ETA (min)"
                  stroke="#E85D3F"
                  strokeWidth={3}
                  dot={{ r: 4, fill: "#E85D3F" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card lg:col-span-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#E85D3F]" />
            <h2 className="text-base font-bold text-[#20201E]">What Affected This Delivery?</h2>
          </div>
          <p className="mt-1 text-xs text-[#77736D]">
            SHAP runtime feature contributions in minutes relative to baseline average
          </p>

          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={report.factor_contributions}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EAE7E2" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#77736D" }} unit="m" />
                <YAxis
                  dataKey="factor"
                  type="category"
                  width={130}
                  tick={{ fontSize: 11, fill: "#20201E" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#EAE7E2",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <ReferenceLine x={0} stroke="#77736D" />
                <Bar dataKey="impact_min" name="ETA Impact (min)" radius={[4, 4, 4, 4]}>
                  {report.factor_contributions.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.impact_min >= 0 ? "#E85D3F" : "#26845B"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Full Event Log */}
      <div className="mt-6 rounded-2xl border border-[#EAE7E2] bg-white p-6 shadow-card">
        <h2 className="text-base font-bold text-[#20201E]">Journey Checkpoint Log</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#EAE7E2] text-[#77736D]">
                <th className="py-2 pr-4 font-semibold">Time</th>
                <th className="py-2 pr-4 font-semibold">Stage</th>
                <th className="py-2 pr-4 font-semibold">Event</th>
                <th className="py-2 pr-4 font-semibold">Reason</th>
                <th className="py-2 text-right font-semibold">ETA Shift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE7E2]">
              {report.events.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2.5 pr-4 font-medium tabular-nums">{ev.event_time_label}</td>
                  <td className="py-2.5 pr-4 font-semibold text-[#20201E]">{ev.stage_name}</td>
                  <td className="py-2.5 pr-4">{ev.description}</td>
                  <td className="py-2.5 pr-4 text-[#77736D]">{ev.reason}</td>
                  <td className="py-2.5 text-right font-semibold tabular-nums">
                    {ev.previous_eta_min.toFixed(1)}m → {ev.new_eta_min.toFixed(1)}m
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </PageTransition>
  );
};
