import React from "react";
import { cn } from "@/lib/utils";

type Variant = "accent" | "success" | "muted";

const STYLES: Record<Variant, string> = {
  accent: "bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]",
  success: "bg-[var(--fl-success-soft)] text-[var(--fl-success)]",
  muted: "bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)]",
};

export function Badge({
  variant = "muted",
  className,
  children,
}: {
  variant?: Variant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[var(--fl-radius-full)] px-2.5 py-0.5 text-xs font-medium",
        STYLES[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
