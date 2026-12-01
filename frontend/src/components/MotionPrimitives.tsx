import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { MOTION_TOKENS } from "../tokens";

export function PageTransition({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
      transition={{
        duration: reduced ? 0 : MOTION_TOKENS.durationBaseSec,
        ease: MOTION_TOKENS.ease,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function SectionTransition({
  direction,
  children,
  className = "",
}: {
  direction: 1 | -1;
  children: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? { opacity: 1 } : { opacity: 0, x: direction * 12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={reduced ? { opacity: 1 } : { opacity: 0, x: -direction * 12 }}
      transition={{
        duration: reduced ? 0 : MOTION_TOKENS.durationBaseSec,
        ease: MOTION_TOKENS.ease,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  index,
  children,
  className = "",
}: {
  index: number;
  children: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const cappedIndex = Math.min(index, MOTION_TOKENS.staggerMaxItems);
  return (
    <motion.div
      initial={reduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduced ? 0 : MOTION_TOKENS.durationBaseSec,
        delay: reduced ? 0 : cappedIndex * MOTION_TOKENS.staggerSec,
        ease: MOTION_TOKENS.ease,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedNumber({
  value,
  decimals = 0,
  durationMs = 600,
  className = "",
}: {
  value: number;
  decimals?: number;
  durationMs?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (reduced || durationMs <= 0) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }
    const startVal = prevRef.current;
    const delta = value - startVal;
    if (Math.abs(delta) < 1e-4) {
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(startVal + delta * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = value;
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, reduced]);

  return <span className={`tabular-nums ${className}`}>{display.toFixed(decimals)}</span>;
}

export function SkeletonBlock({ className = "h-16 w-full" }: { className?: string }) {
  return (
    <div
      className={`rounded-card border border-border bg-surface animate-pulse ${className}`}
      aria-hidden="true"
    />
  );
}
