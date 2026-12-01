import React from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { MOTION_TOKENS } from "../tokens";

const SUB_TABS = [
  { to: "/behind-the-scenes", label: "Order replay" },
  { to: "/behind-the-scenes/training", label: "How the model was trained" },
  { to: "/behind-the-scenes/results", label: "Results" },
  { to: "/behind-the-scenes/architecture", label: "System architecture" },
  { to: "/behind-the-scenes/about", label: "About & objectives" },
];

export function BehindTheScenesNav({ orderId }: { orderId: string | null }) {
  const location = useLocation();
  const reduced = useReducedMotion();

  return (
    <div className="mb-6 border-b border-border">
      <nav
        aria-label="Behind the scenes pages"
        className="flex gap-1 overflow-x-auto pb-0"
      >
        {SUB_TABS.map((tab) => {
          const isActive = location.pathname === tab.to;
          const href =
            tab.to === "/behind-the-scenes" && orderId
              ? `${tab.to}?orderId=${encodeURIComponent(orderId)}`
              : tab.to;
          return (
            <Link
              key={tab.to}
              to={href}
              className={`relative whitespace-nowrap px-3 py-2.5 text-sm font-medium no-underline transition-colors ${
                isActive ? "text-ink" : "text-secondary hover:text-ink"
              }`}
            >
              {tab.label}
              {isActive && (
                <motion.span
                  layoutId="behind-subnav-underline"
                  transition={{
                    duration: reduced ? 0 : MOTION_TOKENS.durationBaseSec,
                    ease: MOTION_TOKENS.ease,
                  }}
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent"
                />
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
