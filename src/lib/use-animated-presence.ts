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
  return visible ? "fl-backdrop fl-backdrop-open" : "fl-backdrop";
}

export function getSheetMotionClass(visible: boolean): string {
  return visible ? "fl-sheet fl-sheet-open" : "fl-sheet";
}

export function getDialogMotionClass(visible: boolean): string {
  return visible ? "fl-dialog fl-dialog-open" : "fl-dialog";
}
