"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  getBackdropMotionClass,
  getDialogMotionClass,
  useAnimatedPresence,
} from "@/lib/use-animated-presence";
import { cn } from "@/lib/utils";

interface AnimatedDialogProps {
  open: boolean;
  onClose: () => void;
  backdropClassName?: string;
  panelClassName?: string;
  children: React.ReactNode;
}

export function AnimatedDialog({
  open,
  onClose,
  backdropClassName,
  panelClassName,
  children,
}: AnimatedDialogProps) {
  const [mounted, setMounted] = useState(false);
  const { rendered, visible } = useAnimatedPresence(open, 190);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !rendered) return null;

  return createPortal(
    <div
      onClick={onClose}
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]",
        getBackdropMotionClass(visible),
        backdropClassName
      )}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]",
          getDialogMotionClass(visible),
          panelClassName
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
