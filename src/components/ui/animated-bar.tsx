"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface AnimatedBarProps {
  /** Target width percentage (0..100) */
  percent: number;
  /** Optional stagger delay in ms when entering the page */
  delayMs?: number;
  /** Optional explicit background color */
  color?: string;
  /** Additional classes for the fill bar */
  className?: string;
}

export function AnimatedBar({
  percent,
  delayMs = 0,
  color,
  className,
}: AnimatedBarProps) {
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setEntered(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, []);

  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));

  return (
    <div
      className={cn("fl-progress-fill h-full", className)}
      style={{
        width: entered ? `${clamped}%` : "0%",
        backgroundColor: color,
        transitionDelay: entered && delayMs > 0 ? `${delayMs}ms` : "0ms",
      }}
    />
  );
}
