"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface CollapsibleCardProps {
  icon: React.ReactNode;
  title: string;
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

export function CollapsibleCard({
  icon,
  title,
  summary,
  defaultOpen = false,
  children,
}: CollapsibleCardProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="group flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-[var(--fl-surface-subtle)]/50 active:bg-[var(--fl-surface-subtle)]"
      >
        <div className="flex min-w-0 items-center gap-2.5 text-sm font-semibold">
          <span
            className={cn(
              "shrink-0 transition-transform duration-300 ease-out",
              open ? "scale-110" : "group-active:scale-95"
            )}
          >
            {icon}
          </span>
          <span className="truncate">{title}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {summary}
          <ChevronDown
            className={cn(
              "h-4 w-4 text-[var(--fl-text-muted)] transition-transform duration-300 ease-[cubic-bezier(0.34,1.35,0.64,1)]",
              open ? "rotate-180 text-[var(--fl-accent)]" : ""
            )}
          />
        </div>
      </button>

      {/* Smooth CSS Grid accordion slide-down / slide-up */}
      <div
        aria-hidden={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="overflow-hidden">
          <div
            className={cn(
              "border-t border-[var(--fl-border)] px-4 pt-3.5 pb-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
              open ? "translate-y-0" : "-translate-y-1.5"
            )}
          >
            {children}
          </div>
        </div>
      </div>
    </Card>
  );
}
