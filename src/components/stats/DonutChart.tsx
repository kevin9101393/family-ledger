"use client";

import React from "react";

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: string;
}

export function DonutChart({ slices, centerLabel, centerValue }: DonutChartProps) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const radius = 64;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <div className="relative mx-auto flex h-44 w-44 items-center justify-center">
      <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
        <circle
          cx="80"
          cy="80"
          r={radius}
          fill="none"
          stroke="var(--fl-surface-subtle)"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          slices.map((slice) => {
            const fraction = slice.value / total;
            const dashLength = Math.max(fraction * circumference - 2, 0);
            const dashOffset = -(cumulative * circumference);
            cumulative += fraction;

            return (
              <circle
                key={slice.id}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
              />
            );
          })}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
        <span className="text-[11px] font-medium text-[var(--fl-text-muted)]">
          {centerLabel}
        </span>
        <span className="mt-0.5 text-base font-bold tracking-tight text-[var(--fl-text)]">
          {centerValue}
        </span>
      </div>
    </div>
  );
}
