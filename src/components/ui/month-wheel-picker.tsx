"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronDown, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/utils";

const ITEM_HEIGHT = 44;
const VISIBLE_ITEMS = 5;
const SPACER_HEIGHT = ITEM_HEIGHT * 2;

const EN_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

interface WheelColumnProps<T extends number> {
  items: T[];
  value: T;
  formatLabel: (val: T) => string;
  onChange: (val: T) => void;
  ariaLabel: string;
}

function WheelColumn<T extends number>({
  items,
  value,
  formatLabel,
  onChange,
  ariaLabel,
}: WheelColumnProps<T>) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const scrollTimeoutRef = useRef<number | null>(null);
  const programmaticRef = useRef(false);

  const selectedIndex = Math.max(0, items.indexOf(value));

  // Sync scroll position when opened or value changes programmatically (e.g., "This Month" button)
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const targetTop = selectedIndex * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      programmaticRef.current = true;
      el.scrollTo({ top: targetTop, behavior: "smooth" });
      window.setTimeout(() => {
        programmaticRef.current = false;
      }, 260);
    }
  }, [selectedIndex]);

  // Snap immediately on initial mount without visible jump
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTop = selectedIndex * ITEM_HEIGHT;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current !== null) {
        window.clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, []);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const rawIdx = Math.round(el.scrollTop / ITEM_HEIGHT);
    const clampedIdx = Math.min(items.length - 1, Math.max(0, rawIdx));
    const nextVal = items[clampedIdx];
    if (!programmaticRef.current && nextVal !== undefined && nextVal !== value) {
      onChange(nextVal);
    }

    if (scrollTimeoutRef.current !== null) {
      window.clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = window.setTimeout(() => {
      const currentEl = scrollerRef.current;
      if (!currentEl) return;
      const snapIdx = Math.min(
        items.length - 1,
        Math.max(0, Math.round(currentEl.scrollTop / ITEM_HEIGHT))
      );
      const targetTop = snapIdx * ITEM_HEIGHT;
      if (Math.abs(currentEl.scrollTop - targetTop) > 1) {
        currentEl.scrollTo({ top: targetTop, behavior: "smooth" });
      }
    }, 110);
  };

  const handleItemClick = (idx: number) => {
    const nextVal = items[idx];
    if (nextVal === undefined) return;
    onChange(nextVal);
    const el = scrollerRef.current;
    if (el) {
      programmaticRef.current = true;
      el.scrollTo({ top: idx * ITEM_HEIGHT, behavior: "smooth" });
      window.setTimeout(() => {
        programmaticRef.current = false;
      }, 260);
    }
  };

  return (
    <div
      ref={scrollerRef}
      onScroll={handleScroll}
      aria-label={ariaLabel}
      style={{ height: ITEM_HEIGHT * VISIBLE_ITEMS, touchAction: "pan-y" }}
      className="no-scrollbar relative flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain select-none"
    >
      <div style={{ height: SPACER_HEIGHT }} />
      {items.map((item, idx) => {
        const dist = Math.abs(idx - selectedIndex);
        return (
          <button
            key={item}
            type="button"
            onClick={() => handleItemClick(idx)}
            style={{ height: ITEM_HEIGHT }}
            className={cn(
              "flex w-full snap-center items-center justify-center text-base transition-all duration-150",
              dist === 0
                ? "scale-105 font-bold text-[var(--fl-text)]"
                : dist === 1
                  ? "text-sm font-medium text-[var(--fl-text-muted)] opacity-60"
                  : "text-xs font-normal text-[var(--fl-text-subtle)] opacity-35"
            )}
          >
            {formatLabel(item)}
          </button>
        );
      })}
      <div style={{ height: SPACER_HEIGHT }} />
    </div>
  );
}

interface MonthWheelPickerProps {
  value: string; // "all" or "YYYY-MM"
  onChange: (next: string) => void;
  minYear?: number;
  maxYear?: number;
}

export function MonthWheelPicker({
  value,
  onChange,
  minYear,
  maxYear,
}: MonthWheelPickerProps) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const years = useMemo(() => {
    const start = Math.min(currentYear - 10, minYear ?? currentYear - 10);
    const end = Math.max(currentYear + 15, maxYear ?? currentYear + 15);
    const arr: number[] = [];
    for (let y = start; y <= end; y++) arr.push(y);
    return arr;
  }, [currentYear, minYear, maxYear]);

  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => i + 1), []);

  const parseValue = (v: string): { y: number; m: number } => {
    const match = /^(\d{4})-(\d{2})$/.exec(v);
    if (match) {
      return { y: Number(match[1]), m: Number(match[2]) };
    }
    return { y: currentYear, m: currentMonth };
  };

  const [draftYear, setDraftYear] = useState<number>(() => parseValue(value).y);
  const [draftMonth, setDraftMonth] = useState<number>(() => parseValue(value).m);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Prevent background page scroll while picker modal is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const handleOpen = () => {
    const { y, m } = parseValue(value);
    setDraftYear(y);
    setDraftMonth(m);
    setOpen(true);
  };

  const formattedDraft = `${draftYear}-${String(draftMonth).padStart(2, "0")}`;

  const triggerLabel =
    value === "all"
      ? t.expense.periodAllTime
      : value;

  const modalContent =
    open && mounted
      ? createPortal(
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[380px] overflow-hidden rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
            >
              {/* Header */}
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-bold text-[var(--fl-text)]">
                  {t.expense.periodPickerTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-full p-1 text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Quick Action Chips */}
              <div className="mb-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onChange("all");
                    setOpen(false);
                  }}
                  className={cn(
                    "flex-1 rounded-[var(--fl-radius-full)] border py-1.5 text-xs font-semibold transition active:scale-95",
                    value === "all"
                      ? "border-[var(--fl-accent)] bg-[var(--fl-accent-soft)] text-[var(--fl-accent)]"
                      : "border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] text-[var(--fl-text-muted)]"
                  )}
                >
                  {t.expense.periodAllTime}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftYear(currentYear);
                    setDraftMonth(currentMonth);
                  }}
                  className="flex-1 rounded-[var(--fl-radius-full)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] py-1.5 text-xs font-semibold text-[var(--fl-text)] transition hover:border-[var(--fl-accent)]/50 active:scale-95"
                >
                  {t.expense.periodThisMonth} ({currentYear}-{String(currentMonth).padStart(2, "0")})
                </button>
              </div>

              {/* Dual Spin-Wheel Drum */}
              <div className="relative overflow-hidden rounded-[var(--fl-radius-md)] border border-[var(--fl-border)] bg-[var(--fl-bg)] px-2">
                {/* Center Selection Highlight Lens */}
                <div
                  style={{
                    top: SPACER_HEIGHT,
                    height: ITEM_HEIGHT,
                  }}
                  className="pointer-events-none absolute right-2 left-2 z-10 rounded-[var(--fl-radius-sm)] border border-[var(--fl-accent)]/30 bg-[var(--fl-accent-soft)]/55"
                />

                {/* Top & Bottom Fade Masks */}
                <div
                  style={{ height: SPACER_HEIGHT }}
                  className="pointer-events-none absolute top-0 right-0 left-0 z-20 bg-gradient-to-b from-[var(--fl-bg)] via-[var(--fl-bg)]/80 to-transparent"
                />
                <div
                  style={{ height: SPACER_HEIGHT }}
                  className="pointer-events-none absolute right-0 bottom-0 left-0 z-20 bg-gradient-to-t from-[var(--fl-bg)] via-[var(--fl-bg)]/80 to-transparent"
                />

                <div className="relative z-15 flex items-center divide-x divide-[var(--fl-border)]/50">
                  <WheelColumn
                    items={years}
                    value={draftYear}
                    onChange={setDraftYear}
                    ariaLabel={locale === "zh-TW" ? "年份" : "Year"}
                    formatLabel={(y) => (locale === "zh-TW" ? `${y} 年` : `${y}`)}
                  />
                  <WheelColumn
                    items={months}
                    value={draftMonth}
                    onChange={setDraftMonth}
                    ariaLabel={locale === "zh-TW" ? "月份" : "Month"}
                    formatLabel={(m) =>
                      locale === "zh-TW"
                        ? `${m} 月`
                        : `${String(m).padStart(2, "0")} · ${EN_MONTHS[m - 1]}`
                    }
                  />
                </div>
              </div>

              {/* Apply Button */}
              <button
                type="button"
                onClick={() => {
                  onChange(formattedDraft);
                  setOpen(false);
                }}
                className="mt-4 w-full rounded-[var(--fl-radius-sm)] bg-[var(--fl-accent)] py-2.5 text-sm font-semibold text-[var(--fl-accent-fg)] shadow-sm transition active:scale-[0.99]"
              >
                {t.expense.periodApply} {formattedDraft}
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 rounded-[var(--fl-radius-full)] border border-[var(--fl-border)] bg-[var(--fl-surface-subtle)] px-3 py-1 text-xs font-medium text-[var(--fl-text)] transition hover:border-[var(--fl-accent)]/50 active:scale-95"
      >
        <Calendar className="h-3.5 w-3.5 text-[var(--fl-accent)]" />
        <span>{triggerLabel}</span>
        <ChevronDown className="h-3.5 w-3.5 text-[var(--fl-text-muted)]" />
      </button>

      {modalContent}
    </>
  );
}
