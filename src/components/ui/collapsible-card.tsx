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
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-[var(--fl-surface-subtle)]/50 active:bg-[var(--fl-surface-subtle)]"
      >
        <div className="flex min-w-0 items-center gap-2.5 text-sm font-semibold">
          <span className="shrink-0">{icon}</span>
          <span className="truncate">{title}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {summary}
          <ChevronDown
            className={cn(
              "h-4 w-4 text-[var(--fl-text-muted)] transition-transform duration-200",
              open ? "rotate-180" : ""
            )}
          />
        </div>
      </button>

      {open && (
        <div className="border-t border-[var(--fl-border)] px-4 pt-3.5 pb-4">
          {children}
        </div>
      )}
    </Card>
  );
}
