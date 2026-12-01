import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../../api/client";
import { useTheme } from "../../hooks/useTheme";
import { PageTransition, SkeletonBlock } from "../../components/MotionPrimitives";
import { ResearchNav } from "../../components/ResearchNav";
import { MapLibreMap } from "../../components/MapLibreMap";

export function GeospatialAnalyticsPage() {
  const { tokens } = useTheme();
  const metaQuery = useQuery({ queryKey: ["meta"], queryFn: api.getMeta });
  const geoQuery = useQuery({ queryKey: ["analytics-geo"], queryFn: api.getGeospatialAnalytics });

  if (geoQuery.isLoading || !geoQuery.data) {
    return (
      <div>
        <ResearchNav />
        <SkeletonBlock className="h-80 w-full" />
      </div>
    );
  }

  const data = geoQuery.data;
  const styleUrl = metaQuery.data?.openfreemap_style_url || "https://tiles.openfreemap.org/styles/liberty";
  const firstPt = data.points[0];

  return (
    <PageTransition>
      <div className="space-y-6">
        <ResearchNav />
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">Geospatial analytics</h1>
          <p className="mt-1 text-sm text-secondary">
            Discovered business density heatmap ({data.total_discovered_businesses} places) and road vs straight-line detour ratios.
          </p>
        </div>

        <MapLibreMap
          styleUrl={styleUrl}
          center={firstPt ? [firstPt.longitude, firstPt.latitude] : null}
          zoom={12}
          heatmapPoints={data.points}
          heightClass="h-[400px]"
          ariaLabel="Restaurant density heatmap"
        />

        <div className="rounded-card border border-border bg-surface p-5 space-y-3">
          <h2 className="text-base font-medium text-ink">Road distance vs straight-line distance</h2>
          {data.route_vs_straight.length === 0 ? (
            <p className="text-xs text-secondary">Run an ETA estimate to populate road-vs-haversine detour ratios.</p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.route_vs_straight.slice(0, 12)}>
                  <CartesianGrid stroke={tokens.border} strokeDasharray="3 3" />
                  <XAxis dataKey="restaurant_name" stroke={tokens.muted} fontSize={11} />
                  <YAxis stroke={tokens.muted} fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text, fontSize: 12 }} />
                  <Bar dataKey="straight_line_km" name="Straight-line (km)" fill={tokens.secondary} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="road_distance_km" name="Road distance (km)" fill={tokens.accent} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
