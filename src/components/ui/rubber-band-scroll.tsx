"use client";

import React, { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

const MAX_TOP_STRETCH = 76;
const MAX_BOTTOM_STRETCH = 68;
const PULL_REFRESH_THRESHOLD = 54;

interface RubberBandScrollProps {
  enabled: boolean;
  refreshing: boolean;
  pullHint: string;
  releaseHint: string;
  onPullRefresh: () => void;
  className?: string;
  children: React.ReactNode;
}

export function RubberBandScroll({
  enabled,
  refreshing,
  pullHint,
  releaseHint,
  onPullRefresh,
  className,
  children,
}: RubberBandScrollProps) {
  const [stretchY, setStretchY] = useState(0);
  const [stretching, setStretching] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const activeBoundaryRef = useRef<"top" | "bottom" | null>(null);
  const wheelResetTimerRef = useRef<number | null>(null);
  const wheelAccumRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setStretchY(0);
      setStretching(false);
    }
  }, [enabled]);

  useEffect(() => {
    return () => {
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
    };
  }, []);

  const isAtTop = () => window.scrollY <= 1;
  const isAtBottom = () =>
    window.scrollY + window.innerHeight >=
    document.documentElement.scrollHeight - 2;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!enabled || e.touches.length !== 1) return;
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
    lockRef.current = null;
    activeBoundaryRef.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!enabled || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - startXRef.current;
    const dy = e.touches[0].clientY - startYRef.current;

    if (lockRef.current === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      lockRef.current = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
    }

    if (lockRef.current !== "vertical") return;

    if (activeBoundaryRef.current === null) {
      if (dy > 0 && isAtTop()) {
        activeBoundaryRef.current = "top";
        startYRef.current = e.touches[0].clientY;
        return;
      }
      if (dy < 0 && isAtBottom()) {
        activeBoundaryRef.current = "bottom";
        startYRef.current = e.touches[0].clientY;
        return;
      }
      return;
    }

    const pullDelta = e.touches[0].clientY - startYRef.current;

    if (activeBoundaryRef.current === "top") {
      if (pullDelta <= 0) {
        activeBoundaryRef.current = null;
        setStretching(false);
        setStretchY(0);
        return;
      }
      const damped = Math.min(MAX_TOP_STRETCH, Math.pow(pullDelta, 0.8) * 1.45);
      setStretching(true);
      setStretchY(damped);
    } else if (activeBoundaryRef.current === "bottom") {
      if (pullDelta >= 0) {
        activeBoundaryRef.current = null;
        setStretching(false);
        setStretchY(0);
        return;
      }
      const damped = Math.min(MAX_BOTTOM_STRETCH, Math.pow(-pullDelta, 0.8) * 1.35);
      setStretching(true);
      setStretchY(-damped);
    }
  };

  const handleTouchEnd = () => {
    if (!enabled) return;
    const finalStretch = stretchY;
    activeBoundaryRef.current = null;
    lockRef.current = null;
    setStretching(false);
    setStretchY(0);

    if (finalStretch >= PULL_REFRESH_THRESHOLD && !refreshing) {
      onPullRefresh();
    }
  };

  // Subtle wheel/trackpad boundary bounce for desktop browsers
  const handleWheel = (e: React.WheelEvent) => {
    if (!enabled) return;
    const pullingTop = e.deltaY < 0 && isAtTop();
    const pullingBottom = e.deltaY > 0 && isAtBottom();
    if (!pullingTop && !pullingBottom) return;

    wheelAccumRef.current = Math.max(
      -120,
      Math.min(120, wheelAccumRef.current - e.deltaY * 0.45)
    );
    const mag = Math.abs(wheelAccumRef.current);
    const damped = Math.min(34, Math.pow(mag, 0.78) * 0.9);
    setStretching(true);
    setStretchY(Math.sign(wheelAccumRef.current) * damped);

    if (wheelResetTimerRef.current !== null) {
      window.clearTimeout(wheelResetTimerRef.current);
    }
    wheelResetTimerRef.current = window.setTimeout(() => {
      wheelAccumRef.current = 0;
      setStretching(false);
      setStretchY(0);
    }, 140);
  };

  const readyToRefresh = stretchY >= PULL_REFRESH_THRESHOLD;
  const scaleY = 1 + Math.min(0.025, Math.abs(stretchY) * 0.00035);

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onWheel={handleWheel}
      className="relative flex flex-1 flex-col"
    >
      {/* Pull-to-refresh hint revealed when stretching down at top */}
      {enabled && stretchY > 12 && (
        <div
          className="pointer-events-none flex items-center justify-center gap-1.5 text-xs font-medium text-[var(--fl-text-muted)]"
          style={{
            height: `${Math.min(40, stretchY * 0.65)}px`,
            opacity: Math.min(1, (stretchY - 12) / 36),
          }}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 transition-transform ${
              readyToRefresh ? "rotate-180 text-[var(--fl-accent)]" : ""
            }`}
          />
          <span className={readyToRefresh ? "text-[var(--fl-accent)]" : ""}>
            {readyToRefresh ? releaseHint : pullHint}
          </span>
        </div>
      )}

      <main
        className={className}
        style={{
          transform:
            stretchY !== 0
              ? `translate3d(0, ${stretchY}px, 0) scaleY(${scaleY})`
              : "translate3d(0, 0, 0) scaleY(1)",
          transformOrigin: stretchY >= 0 ? "top center" : "bottom center",
          transition: stretching
            ? "none"
            : "transform 380ms cubic-bezier(0.22, 1.18, 0.36, 1)",
          willChange: stretchY !== 0 ? "transform" : "auto",
        }}
      >
        {children}
      </main>
    </div>
  );
}
