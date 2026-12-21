"use client";

import { useEffect, useState } from "react";

/**
 * Keeps a modal/sheet mounted during its exit animation so pop-out windows
 * animate smoothly on both open AND close.
 */
export function useAnimatedPresence(open: boolean, exitMs: number = 220) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setVisible(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }

    setVisible(false);
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [open, exitMs]);

  return { rendered, visible };
}

/** Retains the last non-null value so a dialog's content stays intact while fading out. */
export function useLastNonNull<T>(value: T | null): T | null {
  const [last, setLast] = useState<T | null>(value);
  useEffect(() => {
    if (value !== null) setLast(value);
  }, [value]);
  return value ?? last;
}

export function getBackdropMotionClass(visible: boolean): string {
  return visible
    ? "opacity-100 transition-opacity duration-200 ease-out"
    : "pointer-events-none opacity-0 transition-opacity duration-180 ease-in";
}

export function getSheetMotionClass(visible: boolean): string {
  return visible
    ? "translate-y-0 scale-100 opacity-100 transition-[transform,opacity] duration-280 ease-[cubic-bezier(0.22,1.08,0.36,1)] will-change-transform"
    : "translate-y-7 scale-[0.98] opacity-0 transition-[transform,opacity] duration-200 ease-in will-change-transform";
}

export function getDialogMotionClass(visible: boolean): string {
  return visible
    ? "translate-y-0 scale-100 opacity-100 transition-[transform,opacity] duration-240 ease-[cubic-bezier(0.22,1.12,0.36,1)] will-change-transform"
    : "translate-y-2 scale-[0.93] opacity-0 transition-[transform,opacity] duration-170 ease-in will-change-transform";
}
