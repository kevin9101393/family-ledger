"use client";

import React, { useEffect, useRef, useState } from "react";
import { MapPin, Trash2 } from "lucide-react";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import {
  formatPaymentMethodLabel,
  getPaymentMethodEmoji,
} from "@/lib/payment-methods";
import { UserAvatar } from "@/components/ui/user-avatar";
import type {
  Category,
  Expense,
  Ledger,
  Locale,
  PaymentMethodItem,
} from "@/types/ledger";

const ACTION_WIDTH = 84;
const OPEN_THRESHOLD = 40;

interface SwipeableExpenseRowProps {
  item: Expense;
  category: Category;
  sourceLedger?: Ledger;
  payerAvatarUrl?: string | null;
  paymentMethods: PaymentMethodItem[];
  baseCurrency: CurrencyCode;
  locale: Locale;
  deleteLabel: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (item: Expense) => void;
  onRequestDelete: (item: Expense) => void;
}

export function SwipeableExpenseRow({
  item,
  category,
  sourceLedger,
  payerAvatarUrl,
  paymentMethods,
  baseCurrency,
  locale,
  deleteLabel,
  isOpen,
  onOpenChange,
  onEdit,
  onRequestDelete,
}: SwipeableExpenseRowProps) {
  const [offsetX, setOffsetX] = useState(isOpen ? -ACTION_WIDTH : 0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startOffsetRef = useRef(0);
  const lockRef = useRef<"horizontal" | "vertical" | null>(null);
  const didSwipeRef = useRef(false);
  const pointerActiveRef = useRef(false);

  useEffect(() => {
    if (!dragging) {
      setOffsetX(isOpen ? -ACTION_WIDTH : 0);
    }
  }, [isOpen, dragging]);

  const handleStart = (clientX: number, clientY: number) => {
    startXRef.current = clientX;
    startYRef.current = clientY;
    startOffsetRef.current = isOpen ? -ACTION_WIDTH : 0;
    lockRef.current = null;
    didSwipeRef.current = false;
    pointerActiveRef.current = true;
  };

  const handleMove = (clientX: number, clientY: number) => {
    if (!pointerActiveRef.current) return;
    const dx = clientX - startXRef.current;
    const dy = clientY - startYRef.current;

    if (lockRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lockRef.current = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical";
      if (lockRef.current === "horizontal") {
        setDragging(true);
        didSwipeRef.current = true;
      }
    }

    if (lockRef.current !== "horizontal") return;

    const raw = startOffsetRef.current + dx;
    const clamped = Math.min(0, Math.max(-ACTION_WIDTH - 16, raw));
    setOffsetX(clamped);
  };

  const handleEnd = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;

    if (lockRef.current === "horizontal") {
      const shouldOpen = offsetX < -OPEN_THRESHOLD;
      setDragging(false);
      setOffsetX(shouldOpen ? -ACTION_WIDTH : 0);
      onOpenChange(shouldOpen);
    }
    lockRef.current = null;
  };

  const handleRowClick = () => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    if (isOpen) {
      onOpenChange(false);
      return;
    }
    onEdit(item);
  };

  const paymentEmoji = getPaymentMethodEmoji(item.paymentMethod, paymentMethods);
  const paymentLabel = formatPaymentMethodLabel(item.paymentMethod, locale);

  return (
    <div
      data-swipeable-row="true"
      data-swipe-open={isOpen ? "true" : "false"}
      className="relative overflow-hidden select-none"
    >
      {/* Revealed Red Delete Action Behind the Row */}
      <div
        className="absolute inset-y-0 right-0 flex items-stretch"
        style={{ width: ACTION_WIDTH }}
      >
        <button
          type="button"
          onClick={() => {
            onOpenChange(false);
            onRequestDelete(item);
          }}
          className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[var(--fl-danger)] text-xs font-semibold text-white transition active:brightness-90"
        >
          <Trash2 className="h-4 w-4" />
          <span>{deleteLabel}</span>
        </button>
      </div>

      {/* Foreground Sliding Row */}
      <div
        onTouchStart={(e) => handleStart(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={(e) => handleMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={handleEnd}
        onTouchCancel={handleEnd}
        onMouseDown={(e) => {
          if (e.button === 0) handleStart(e.clientX, e.clientY);
        }}
        onMouseMove={(e) => handleMove(e.clientX, e.clientY)}
        onMouseUp={handleEnd}
        onMouseLeave={handleEnd}
        onClick={handleRowClick}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "pan-y",
        }}
        className="relative z-10 flex cursor-pointer items-center justify-between gap-3 bg-[var(--fl-surface)] px-4 py-3.5 hover:bg-[var(--fl-surface-subtle)]/40"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg"
            style={{ backgroundColor: `${category.color}18` }}
          >
            {category.emoji}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-[var(--fl-text)]">
              {item.title}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--fl-text-muted)]">
              {sourceLedger && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fl-surface-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--fl-text)]">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: sourceLedger.accentColor }}
                  />
                  {locale === "zh-TW" ? sourceLedger.nameZh : sourceLedger.nameEn}
                </span>
              )}
              <span>{locale === "zh-TW" ? category.nameZh : category.nameEn}</span>
              <span>·</span>
              <span>
                {paymentEmoji} {paymentLabel}
              </span>
              {item.location && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5">
                    <MapPin className="h-3 w-3 shrink-0" />
                    {item.location}
                  </span>
                </>
              )}
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <UserAvatar name={item.paidBy} avatarUrl={payerAvatarUrl} size="xs" />
                <span>{item.paidBy}</span>
              </span>
            </div>
            {item.note && (
              <p className="mt-0.5 truncate text-[11px] text-[var(--fl-text-subtle)]">
                {item.note}
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold">
            -{formatMoney(item.baseAmount, baseCurrency, locale)}
          </p>
          {item.currency !== baseCurrency && (
            <p className="text-[11px] text-[var(--fl-text-muted)]">
              {formatMoney(item.amount, item.currency, locale)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
