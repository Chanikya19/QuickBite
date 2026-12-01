import React from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { Sun, Moon, Monitor, SlidersHorizontal, Columns2, Utensils } from "lucide-react";
import { useTheme } from "../hooks/useTheme";
import { MOTION_TOKENS } from "../tokens";

interface AppHeaderProps {
  section: "customer" | "behind";
  selectedOrderId: string | null;
  dockOpen: boolean;
  onToggleDock: () => void;
  onOpenDemoControls: () => void;
}

export function AppHeader({
  section,
  selectedOrderId,
  dockOpen,
  onToggleDock,
  onOpenDemoControls,
}: AppHeaderProps) {
  const { preference, cycleTheme } = useTheme();
  const reduced = useReducedMotion();

  const behindUrl = selectedOrderId
    ? `/behind-the-scenes?orderId=${encodeURIComponent(selectedOrderId)}`
    : "/behind-the-scenes";

  const ThemeIcon = preference === "light" ? Sun : preference === "dark" ? Moon : Monitor;
  const themeLabel =
    preference === "light" ? "Light" : preference === "dark" ? "Dark" : "Auto";

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:flex-nowrap sm:gap-3 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2 text-ink no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-control"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-control bg-accent text-accent-on">
            <Utensils className="h-4 w-4" strokeWidth={1.5} />
          </span>
          <span className="text-base font-medium tracking-tight">QuickBite</span>
        </Link>

        {/* Segmented control: Customer app | Behind the scenes */}
        <nav
          aria-label="Section switcher"
          className="order-3 flex w-full items-center justify-center rounded-control border border-border bg-bg p-1 sm:order-none sm:w-auto"
        >
          <Link
            to="/"
            className={`relative z-10 flex-1 whitespace-nowrap rounded-[6px] px-3 py-1.5 text-center text-xs font-medium no-underline transition-colors sm:flex-none sm:text-sm ${
              section === "customer" ? "text-ink" : "text-secondary hover:text-ink"
            }`}
          >
            {section === "customer" && (
              <motion.span
                layoutId="section-segmented-pill"
                transition={{
                  duration: reduced ? 0 : MOTION_TOKENS.durationBaseSec,
                  ease: MOTION_TOKENS.ease,
                }}
                className="absolute inset-0 -z-10 rounded-[6px] border border-border bg-surface"
              />
            )}
            Customer app
          </Link>
          <Link
            to={behindUrl}
            className={`relative z-10 flex-1 whitespace-nowrap rounded-[6px] px-3 py-1.5 text-center text-xs font-medium no-underline transition-colors sm:flex-none sm:text-sm ${
              section === "behind" ? "text-ink" : "text-secondary hover:text-ink"
            }`}
          >
            {section === "behind" && (
              <motion.span
                layoutId="section-segmented-pill"
                transition={{
                  duration: reduced ? 0 : MOTION_TOKENS.durationBaseSec,
                  ease: MOTION_TOKENS.ease,
                }}
                className="absolute inset-0 -z-10 rounded-[6px] border border-border bg-surface"
              />
            )}
            Behind the scenes
          </Link>
        </nav>

        {/* Utility actions */}
        <div className="flex items-center gap-2">
          {section === "customer" && (
            <button
              type="button"
              onClick={onToggleDock}
              aria-pressed={dockOpen}
              className={`hidden xl:inline-flex items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                dockOpen
                  ? "border-accent bg-accent-tint text-accent-tint-text"
                  : "border-border bg-surface text-secondary hover:text-ink"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Show beside the app</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenDemoControls}
            aria-label="Demo controls (simulated)"
            title="Demo controls (simulated)"
            className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-secondary hover:text-ink transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Demo controls</span>
          </button>

          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Theme: ${themeLabel}`}
            title={`Theme: ${themeLabel} (click to switch)`}
            className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-secondary hover:text-ink transition-colors"
          >
            <ThemeIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden md:inline">{themeLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
