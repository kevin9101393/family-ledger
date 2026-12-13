import React from "react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-surface)] shadow-[var(--fl-shadow-card)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
