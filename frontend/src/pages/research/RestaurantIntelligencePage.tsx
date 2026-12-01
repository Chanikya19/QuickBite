import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../../api/client";
import { useTheme } from "../../hooks/useTheme";
import { PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { ResearchNav } from "../../components/ResearchNav";

export function RestaurantIntelligencePage() {
  const { tokens } = useTheme();
  const q = useQuery({ queryKey: ["analytics-restaurants"], queryFn: api.getRestaurantAnalytics });

  if (q.isLoading || !q.data) {
    return (
      <div>
        <ResearchNav />
        <SkeletonBlock className="h-64 w-full" />
      </div>
    );
  }

  const d = q.data;
  return (
    <PageTransition>
      <div className="space-y-6">
        <ResearchNav />
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">Restaurant intelligence</h1>
          <p className="mt-1 text-sm text-secondary">
            Cuisine groups, data provenance mix, verified vs assumed prep times, and menu completeness across {d.total_businesses} businesses.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <div className="rounded-card border border-border bg-surface p-4">
            <div className="text-muted">Total businesses indexed</div>
            <div className="mt-1 text-2xl font-medium text-ink tabular-nums">{d.total_businesses}</div>
          </div>
          <div className="rounded-card border border-border bg-surface p-4">
            <div className="text-muted">Verified prep time avg</div>
            <div className="mt-1 text-2xl font-medium text-ink tabular-nums">
              {d.prep_stats.verified_avg_min ? `${d.prep_stats.verified_avg_min}m (${d.prep_stats.verified_count})` : "—"}
            </div>
          </div>
          <div className="rounded-card border border-border bg-surface p-4">
            <div className="text-muted">Assumed prep time avg</div>
            <div className="mt-1 text-2xl font-medium text-ink tabular-nums">
              {d.prep_stats.assumed_avg_min ? `${d.prep_stats.assumed_avg_min}m (${d.prep_stats.assumed_count})` : "—"}
            </div>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-base font-medium text-ink">Cuisine distribution (derived + partner)</h2>
            <div className="mt-3 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.cuisine_distribution}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="cuisine" stroke={tokens.muted} fontSize={11} />
                  <YAxis stroke={tokens.muted} fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text, fontSize: 12 }} />
                  <Bar dataKey="count" fill={tokens.accent} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-5 space-y-4">
            <h2 className="text-base font-medium text-ink">Delivery & menu provenance mix</h2>
            <div className="space-y-2 text-xs">
              {d.delivery_availability_mix.map((row) => (
                <div key={row.status} className="flex justify-between rounded-control border border-border bg-bg px-3 py-2">
                  <span className="text-ink">{row.status}</span>
                  <span className="font-medium tabular-nums text-secondary">{row.count}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2 text-xs border-t border-border pt-3">
              {d.menu_completeness_mix.map((row) => (
                <div key={row.menu_source} className="flex justify-between rounded-control border border-border bg-bg px-3 py-2">
                  <span className="text-ink">Menu: {row.menu_source}</span>
                  <span className="font-medium tabular-nums text-secondary">{row.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
