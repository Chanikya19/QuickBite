import React from "react";
import { motion } from "motion/react";
import { Store, Home, Navigation } from "lucide-react";

interface RouteProps {
  pickupName: string;
  dropoffAddress: string;
  driverName: string;
  progressPct: number;
  remainingDistanceKm: number;
  totalDistanceKm: number;
  trafficLevel: string;
  weatherCondition: string;
  label: string;
}

export const SimulatedRouteMap: React.FC<RouteProps> = ({
  pickupName,
  dropoffAddress,
  driverName,
  progressPct,
  remainingDistanceKm,
  totalDistanceKm,
  trafficLevel,
  weatherCondition,
  label,
}) => {
  const clamped = Math.max(0, Math.min(100, progressPct));
  const t = clamped / 100;

  // Quadratic Bezier curve interpolation from pickup (70, 175) -> control (280, 45) -> dropoff (530, 155)
  const p0 = { x: 70, y: 175 };
  const p1 = { x: 280, y: 45 };
  const p2 = { x: 530, y: 155 };

  const driverX = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * p1.x + t * t * p2.x;
  const driverY = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * p1.y + t * t * p2.y;

  const routeStroke =
    trafficLevel === "Severe" || trafficLevel === "High"
      ? "#E85D3F"
      : trafficLevel === "Moderate"
        ? "#D99A31"
        : "#26845B";

  return (
    <div className="overflow-hidden rounded-2xl border border-[#EAE7E2] bg-white shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE7E2] bg-[#FAF9F6] px-4 py-3">
        <div className="flex items-center gap-2">
          <Navigation className="h-4 w-4 text-[#E85D3F]" />
          <span className="text-xs font-bold text-[#20201E]">Delivery Journey Map</span>
        </div>
        <span className="rounded-full border border-[#EAE7E2] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#77736D]">
          {label}
        </span>
      </div>

      <div className="relative bg-[#F6F4EF] p-4">
        <svg viewBox="0 0 600 230" className="h-52 w-full rounded-xl bg-[#FAF9F6]" role="img" aria-label="Simulated delivery route map">
          {/* Subtle city block grid */}
          <defs>
            <pattern id="cityGrid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#EAE7E2" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="600" height="230" fill="url(#cityGrid)" />

          {/* Decorative neighborhood blocks */}
          <rect x="115" y="95" width="70" height="45" rx="8" fill="#EFECE5" />
          <rect x="240" y="130" width="85" height="50" rx="8" fill="#EFECE5" />
          <rect x="380" y="75" width="75" height="48" rx="8" fill="#EFECE5" />

          {/* Planned route dashed line */}
          <path
            d={`M ${p0.x} ${p0.y} Q ${p1.x} ${p1.y} ${p2.x} ${p2.y}`}
            fill="none"
            stroke="#D6D1C8"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray="8 8"
          />

          {/* Active route colored by simulated traffic */}
          <motion.path
            d={`M ${p0.x} ${p0.y} Q ${p1.x} ${p1.y} ${p2.x} ${p2.y}`}
            fill="none"
            stroke={routeStroke}
            strokeWidth="5"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1"
            initial={{ strokeDashoffset: 1 }}
            animate={{ strokeDashoffset: 1 - Math.max(0.06, t) }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />

          {/* Pickup marker */}
          <g transform={`translate(${p0.x}, ${p0.y})`}>
            <circle r="14" fill="#20201E" />
            <circle r="5" fill="#FFFFFF" />
          </g>
          <text x={p0.x} y={p0.y + 28} textAnchor="middle" fontSize="11" fontWeight="700" fill="#20201E">
            {pickupName}
          </text>

          {/* Dropoff marker */}
          <g transform={`translate(${p2.x}, ${p2.y})`}>
            <circle r="14" fill="#26845B" />
            <circle r="5" fill="#FFFFFF" />
          </g>
          <text x={p2.x} y={p2.y + 28} textAnchor="middle" fontSize="11" fontWeight="700" fill="#20201E">
            Customer Dropoff
          </text>

          {/* Simulated Driver Marker */}
          <motion.circle
            initial={false}
            animate={{ cx: driverX, cy: driverY }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
            r="18"
            fill="#E85D3F"
            fillOpacity="0.2"
          />
          <motion.circle
            initial={false}
            animate={{ cx: driverX, cy: driverY }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
            r="10"
            fill="#E85D3F"
            stroke="#FFFFFF"
            strokeWidth="2.5"
          />
        </svg>

        <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-xl border border-[#EAE7E2] bg-white px-3 py-2">
            <p className="text-[11px] text-[#77736D]">Route Distance</p>
            <p className="font-bold text-[#20201E] tabular-nums">
              {remainingDistanceKm.toFixed(1)} / {totalDistanceKm.toFixed(1)} km left
            </p>
          </div>
          <div className="rounded-xl border border-[#EAE7E2] bg-white px-3 py-2">
            <p className="text-[11px] text-[#77736D]">Journey Progress</p>
            <p className="font-bold text-[#20201E] tabular-nums">{clamped}% complete</p>
          </div>
          <div className="rounded-xl border border-[#EAE7E2] bg-white px-3 py-2">
            <p className="text-[11px] text-[#77736D]">Simulated Traffic</p>
            <p className="font-bold text-[#20201E]">{trafficLevel}</p>
          </div>
          <div className="rounded-xl border border-[#EAE7E2] bg-white px-3 py-2">
            <p className="text-[11px] text-[#77736D]">Simulated Weather</p>
            <p className="font-bold text-[#20201E]">{weatherCondition}</p>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#77736D]">
          <span className="inline-flex items-center gap-1">
            <Store className="h-3.5 w-3.5 text-[#20201E]" /> {pickupName}
          </span>
          <span>Courier: <strong className="text-[#20201E]">{driverName}</strong></span>
          <span className="inline-flex items-center gap-1">
            <Home className="h-3.5 w-3.5 text-[#26845B]" /> {dropoffAddress}
          </span>
        </div>
      </div>
    </div>
  );
};
