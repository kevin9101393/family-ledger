"use client";

import React, { useEffect, useRef, useState } from "react";

const MAX_TOP_STRETCH = 48;
const MAX_BOTTOM_STRETCH = 48;
const MAX_EDGE_X = 32;
const SWIPE_TAB_THRESHOLD = 62;
const FLICK_TAB_THRESHOLD = 36;
const FLICK_MAX_MS = 260;

interface RubberBandScrollProps {
  enabled: boolean;
  canSwipeLeft?: boolean;
  canSwipeRight?: boolean;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  className?: string;
  children: React.ReactNode;
}

export function RubberBandScroll({
  enabled,
  canSwipeLeft = false,
  canSwipeRight = false,
  onSwipeLeft,
  onSwipeRight,
  className,
  children,
}: RubberBandScrollProps) {
  const [stretchY, setStretchY] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const anchorYRef = useRef(0);
  const touchStartTimeRef = useRef(0);
  const startedOnSwipeRowRef = useRef(false);
  const startedOnInputRef = useRef(false);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const activeBoundaryRef = useRef<"top" | "bottom" | null>(null);
  const dragXRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const wheelAccumRef = useRef(0);

  const callbacksRef = useRef({
    canSwipeLeft,
    canSwipeRight,
    onSwipeLeft,
    onSwipeRight,
  });
  callbacksRef.current = { canSwipeLeft, canSwipeRight, onSwipeLeft, onSwipeRight };

  useEffect(() => {
    if (!enabled) {
      setStretchY(0);
      setDragX(0);
      setDragging(false);
    }
  }, [enabled]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !enabled) return;

    const isAtTop = () => window.scrollY <= 1;
    const isAtBottom = () =>
      window.scrollY + window.innerHeight >=
      document.documentElement.scrollHeight - 2;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      startedOnSwipeRowRef.current = Boolean(target?.closest('[data-swipeable-row="true"]'));
      startedOnInputRef.current = Boolean(
        target?.closest("input, textarea, select, [role='switch']")
      );
      startXRef.current = e.touches[0].clientX;
      startYRef.current = e.touches[0].clientY;
      anchorYRef.current = e.touches[0].clientY;
      touchStartTimeRef.current = Date.now();
      lockRef.current = null;
      activeBoundaryRef.current = null;
      dragXRef.current = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const clientX = e.touches[0].clientX;
      const clientY = e.touches[0].clientY;
      const dx = clientX - startXRef.current;
      const dy = clientY - startYRef.current;

      if (lockRef.current === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        lockRef.current = Math.abs(dx) > Math.abs(dy) * 1.15 ? "horizontal" : "vertical";
      }

      // Horizontal Tab Switching
      if (lockRef.current === "horizontal") {
        if (startedOnInputRef.current) return;
        // Let swipeable rows handle their own left-swipe delete gesture
        if (startedOnSwipeRowRef.current && dx < 0) return;
        // Don't switch tabs while any swipeable delete action is currently open
        if (el.querySelector('[data-swipe-open="true"]')) return;

        const { canSwipeLeft: canLeft, canSwipeRight: canRight } = callbacksRef.current;
        if (e.cancelable) e.preventDefault();

        let visualX: number;
        if (dx < 0) {
          // Swiping left -> next tab on the right
          visualX = canLeft
            ? Math.max(-110, dx * 0.55)
            : -Math.min(MAX_EDGE_X, Math.pow(-dx, 0.68) * 0.85);
        } else {
          // Swiping right -> previous tab on the left
          visualX = canRight
            ? Math.min(110, dx * 0.55)
            : Math.min(MAX_EDGE_X, Math.pow(dx, 0.68) * 0.85);
        }

        dragXRef.current = dx;
        setDragging(true);
        setDragX(visualX);
        return;
      }

      // Vertical Rubber-Band Stretch at Upper / Lower Boundaries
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
          setDragging(false);
          setStretchY(0);
          return;
        }
        if (e.cancelable) e.preventDefault();
        const damped = Math.min(MAX_TOP_STRETCH, Math.pow(pullDelta, 0.74) * 1.15);
        setDragging(true);
        setStretchY(damped);
      } else if (activeBoundaryRef.current === "bottom") {
        if (pullDelta > 0) {
          activeBoundaryRef.current = null;
          setDragging(false);
          setStretchY(0);
          return;
        }
        if (e.cancelable) e.preventDefault();
        const damped = Math.min(MAX_BOTTOM_STRETCH, Math.pow(-pullDelta, 0.74) * 1.15);
        setDragging(true);
        setStretchY(-damped);
      }
    };

    const onTouchEnd = () => {
      if (lockRef.current === "horizontal" && dragXRef.current !== 0) {
        const dx = dragXRef.current;
        const elapsed = Date.now() - touchStartTimeRef.current;
        const threshold = elapsed <= FLICK_MAX_MS ? FLICK_TAB_THRESHOLD : SWIPE_TAB_THRESHOLD;
        const { canSwipeLeft: canLeft, canSwipeRight: canRight, onSwipeLeft: goNext, onSwipeRight: goPrev } =
          callbacksRef.current;

        dragXRef.current = 0;
        setDragging(false);
        setDragX(0);

        if (dx <= -threshold && canLeft && goNext) {
          goNext();
        } else if (dx >= threshold && canRight && goPrev) {
          goPrev();
        }
      }

      if (activeBoundaryRef.current !== null) {
        activeBoundaryRef.current = null;
        setDragging(false);
        setStretchY(0);
      }
      lockRef.current = null;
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
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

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
    setDragging(true);
    setStretchY(Math.sign(wheelAccumRef.current) * damped);

    if (wheelResetTimerRef.current !== null) {
      window.clearTimeout(wheelResetTimerRef.current);
    }
    wheelResetTimerRef.current = window.setTimeout(() => {
      wheelAccumRef.current = 0;
      setDragging(false);
      setStretchY(0);
    }, 120);
  };

  const scaleY = 1 + Math.min(0.02, Math.abs(stretchY) * 0.0004);
  const hasTransform = stretchY !== 0 || dragX !== 0;

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      className="relative flex min-h-[calc(100dvh-72px)] flex-1 flex-col overflow-x-hidden"
    >
      <main
        className={className}
        style={{
          transform: hasTransform
            ? `translate3d(${dragX}px, ${stretchY}px, 0) scaleY(${scaleY})`
            : "translate3d(0, 0, 0) scaleY(1)",
          transformOrigin: stretchY >= 0 ? "top center" : "bottom center",
          transition: dragging
            ? "none"
            : "transform 260ms cubic-bezier(0.25, 1.08, 0.35, 1)",
          willChange: hasTransform ? "transform" : "auto",
        }}
      >
        {children}
      </main>
    </div>
  );
}
