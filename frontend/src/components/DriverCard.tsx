import React from "react";
import { Bike, Car, Star, UserCheck } from "lucide-react";
import type { Driver } from "../types";

export function DriverCard({ driver }: { driver: Driver }) {
  const VehicleIcon = driver.vehicle_type === "car" ? Car : Bike;
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-control border border-border bg-accent-tint text-accent-tint-text">
            <UserCheck className="h-4 w-4" strokeWidth={1.5} />
          </div>
          <div>
            <div className="text-sm font-medium text-ink">{driver.name}</div>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-secondary">
              <span className="inline-flex items-center gap-1 capitalize">
                <VehicleIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
                {driver.vehicle_type}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{driver.experience_months} mo exp</span>
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="inline-flex items-center gap-1 rounded-control border border-border bg-bg px-2 py-1 text-xs font-medium text-ink tabular-nums">
            <Star className="h-3 w-3 text-accent" strokeWidth={1.5} />
            {driver.rating.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-muted tabular-nums">
            {Math.round(driver.on_time_rate * 100)}% on time
          </div>
        </div>
      </div>
    </div>
  );
}
