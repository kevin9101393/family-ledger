"use client";

import React, { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const MAX_TOP_STRETCH = 68;
const MAX_BOTTOM_STRETCH = 48;
const REFRESH_THRESHOLD = 46;

interface RubberBandScrollProps {
  enabled: boolean;
  onRefresh?: () => Promise<void> | void;
  refreshing?: boolean;
  className?: string;
  children: React.ReactNode;
}

export function RubberBandScroll({
  enabled,
  onRefresh,
  refreshing = false,
  className,
  children,
}: RubberBandScrollProps) {
  const [stretchY, setStretchY] = useState(0);
  const [stretching, setStretching] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const anchorYRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const activeBoundaryRef = useRef<"top" | "bottom" | null>(null);
  const stretchYRef = useRef(0);
  const onRefreshRef = useRef(onRefresh);
  const refreshingRef = useRef(refreshing);
  const wheelResetTimerRef = useRef<number | null>(null);
  const wheelAccumRef = useRef(0);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    refreshingRef.current = refreshing;
  }, [refreshing]);

  useEffect(() => {
    if (!enabled) {
      stretchYRef.current = 0;
      setStretchY(0);
      setStretching(false);
    }
  }, [enabled]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !enabled) return;

    const isAtTop = () => window.scrollY <= 1;
    const isAtBottom = () =>
      window.scrollY + window.innerHeight >=
      document.documentElement.scrollHeight - 2;

    const isInsideNestedScroller = (target: EventTarget | null): boolean => {
      let node = target instanceof HTMLElement ? target : null;
      while (node && node !== el) {
        const style = window.getComputedStyle(node);
        const overflowY = style.overflowY;
        if (
          (overflowY === "auto" || overflowY === "scroll") &&
          node.scrollHeight > node.clientHeight + 1
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const ignoreTouchRef = { current: false };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      ignoreTouchRef.current = isInsideNestedScroller(e.target);
      if (ignoreTouchRef.current) return;
      startXRef.current = e.touches[0].clientX;
      startYRef.current = e.touches[0].clientY;
      anchorYRef.current = e.touches[0].clientY;
      lockRef.current = null;
      activeBoundaryRef.current = null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (ignoreTouchRef.current || e.touches.length !== 1) return;
      const clientX = e.touches[0].clientX;
      const clientY = e.touches[0].clientY;
      const dx = clientX - startXRef.current;
      const dy = clientY - startYRef.current;

      if (lockRef.current === null) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        lockRef.current = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
      }

      if (lockRef.current !== "vertical") return;

      if (activeBoundaryRef.current === null) {
        if (dy > 0 && isAtTop()) {
          activeBoundaryRef.current = "top";
          anchorYRef.current = clientY;
          if (e.cancelable) e.preventDefault();
          return;
        }
        if (dy < 0 && isAtBottom()) {
          activeBoundaryRef.current = "bottom";
          anchorYRef.current = clientY;
          if (e.cancelable) e.preventDefault();
          return;
        }
        return;
      }

      const pullDelta = clientY - anchorYRef.current;

      if (activeBoundaryRef.current === "top") {
        if (pullDelta < 0) {
          activeBoundaryRef.current = null;
          stretchYRef.current = 0;
          setStretching(false);
          setStretchY(0);
          return;
        }
        if (e.cancelable) e.preventDefault();
        const canRefresh = Boolean(onRefreshRef.current);
        const damped = canRefresh
          ? Math.min(MAX_TOP_STRETCH, Math.pow(pullDelta, 0.76) * 1.28)
          : Math.min(MAX_BOTTOM_STRETCH, Math.pow(pullDelta, 0.74) * 1.15);
        stretchYRef.current = damped;
        setStretching(true);
        setStretchY(damped);
      } else if (activeBoundaryRef.current === "bottom") {
        if (pullDelta > 0) {
          activeBoundaryRef.current = null;
          stretchYRef.current = 0;
          setStretching(false);
          setStretchY(0);
          return;
        }
        if (e.cancelable) e.preventDefault();
        const damped = Math.min(MAX_BOTTOM_STRETCH, Math.pow(-pullDelta, 0.74) * 1.15);
        stretchYRef.current = -damped;
        setStretching(true);
        setStretchY(-damped);
      }
    };

    const onTouchEnd = () => {
      ignoreTouchRef.current = false;
      const shouldRefresh =
        activeBoundaryRef.current === "top" &&
        stretchYRef.current >= REFRESH_THRESHOLD &&
        Boolean(onRefreshRef.current) &&
        !refreshingRef.current;

      if (activeBoundaryRef.current !== null) {
        activeBoundaryRef.current = null;
        stretchYRef.current = 0;
        setStretching(false);
        setStretchY(0);
      }
      lockRef.current = null;

      if (shouldRefresh) {
        void onRefreshRef.current?.();
      }
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
    };
  }, [enabled]);

  // Subtle stiff wheel/trackpad boundary bounce for desktop browsers
  const handleWheel = (e: React.WheelEvent) => {
    if (!enabled) return;
    const el = containerRef.current;
    let node = e.target instanceof HTMLElement ? e.target : null;
    while (node && node !== el) {
      const overflowY = window.getComputedStyle(node).overflowY;
      if (
        (overflowY === "auto" || overflowY === "scroll") &&
        node.scrollHeight > node.clientHeight + 1
      ) {
        return;
      }
      node = node.parentElement;
    }
    const atTop = window.scrollY <= 1;
    const atBottom =
      window.scrollY + window.innerHeight >=
      document.documentElement.scrollHeight - 2;
    const pullingTop = e.deltaY < 0 && atTop;
    const pullingBottom = e.deltaY > 0 && atBottom;
    if (!pullingTop && !pullingBottom) return;

    wheelAccumRef.current = Math.max(
      -100,
      Math.min(100, wheelAccumRef.current - e.deltaY * 0.35)
    );
    const mag = Math.abs(wheelAccumRef.current);
    const damped = Math.min(24, Math.pow(mag, 0.72) * 0.75);
    setStretching(true);
    setStretchY(Math.sign(wheelAccumRef.current) * damped);

    if (wheelResetTimerRef.current !== null) {
      window.clearTimeout(wheelResetTimerRef.current);
    }
    wheelResetTimerRef.current = window.setTimeout(() => {
      wheelAccumRef.current = 0;
      setStretching(false);
      setStretchY(0);
    }, 120);
  };

  const effectiveTopOffset = refreshing && stretchY === 0 ? 44 : stretchY;
  const pullProgress = Math.min(1, Math.max(0, stretchY / REFRESH_THRESHOLD));
  const readyToReload = stretchY >= REFRESH_THRESHOLD;
  const showPullIndicator = Boolean(onRefresh) && (stretchY > 8 || refreshing);
  const scaleY = 1 + Math.min(0.02, Math.abs(stretchY) * 0.0004);

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      className="relative flex min-h-[calc(100dvh-72px)] flex-1 flex-col"
    >
      {/* Pull-Down Reload Indicator */}
      {showPullIndicator && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-2.5 right-0 left-0 z-20 flex justify-center"
        >
          <div
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full border border-[var(--fl-border)] bg-[var(--fl-surface)] shadow-sm transition-colors",
              readyToReload || refreshing
                ? "border-[var(--fl-accent)]/50 text-[var(--fl-accent)]"
                : "text-[var(--fl-text-muted)]"
            )}
            style={{
              opacity: refreshing ? 1 : Math.min(1, pullProgress * 1.25),
            }}
          >
            <RefreshCw
              className={cn("h-4 w-4", refreshing ? "animate-spin" : "")}
              style={
                refreshing
                  ? undefined
                  : { transform: `rotate(${Math.round(pullProgress * 220)}deg)` }
              }
            />
          </div>
        </div>
      )}

      <main
        className={className}
        style={{
          transform:
            effectiveTopOffset !== 0
              ? `translate3d(0, ${effectiveTopOffset}px, 0) scaleY(${scaleY})`
              : undefined,
          transformOrigin: effectiveTopOffset >= 0 ? "top center" : "bottom center",
          transition: stretching
            ? "none"
            : "transform 260ms cubic-bezier(0.25, 1.08, 0.35, 1)",
          willChange: effectiveTopOffset !== 0 ? "transform" : "auto",
        }}
      >
        {children}
      </main>
    </div>
  );
}
