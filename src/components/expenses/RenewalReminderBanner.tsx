"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BellRing, Check, XCircle } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import type { DueRenewalReminder } from "@/lib/recurring";
import type { Category, Expense } from "@/types/ledger";

export interface RenewalReminderItem {
  expense: Expense;
  category: Category;
  reminder: DueRenewalReminder;
}

interface RenewalReminderBannerProps {
  items: RenewalReminderItem[];
  baseCurrency: CurrencyCode;
  onKeepRenew: (expense: Expense, nextBillingDate: string) => Promise<void> | void;
  onCancelSubscription: (expense: Expense, nextBillingDate: string) => Promise<void> | void;
}

export function RenewalReminderBanner({
  items,
  baseCurrency,
  onKeepRenew,
  onCancelSubscription,
}: RenewalReminderBannerProps) {
  const { locale, t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [pendingCancel, setPendingCancel] = useState<RenewalReminderItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (items.length === 0) return null;

  const formatCountdown = (daysUntil: number) => {
    if (locale === "zh-TW") {
      if (daysUntil === 0) return "今天扣款";
      if (daysUntil === 1) return "明天扣款";
      return `${daysUntil} 天後扣款`;
    }
    if (daysUntil === 0) return "Bills today";
    if (daysUntil === 1) return "Bills tomorrow";
    return `In ${daysUntil} days`;
  };

  return (
    <>
      <div className="space-y-2">
        {items.map((item) => {
          const { expense, category, reminder } = item;
          const isBusy = busyId === expense.id;
          return (
            <div
              key={`${expense.id}-${reminder.nextBillingDate}`}
              className="rounded-[var(--fl-radius-md)] border border-[var(--fl-warning)]/40 bg-[var(--fl-warning-soft)] p-3.5 shadow-[var(--fl-shadow-card)]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--fl-warning)]">
                    <BellRing className="h-3.5 w-3.5" />
                    <span>
                      {t.expense.renewalBannerTitle} · {formatCountdown(reminder.daysUntil)}
                    </span>
                  </p>
                  <p className="mt-1 truncate text-sm font-bold text-[var(--fl-text)]">
                    {category.emoji} {expense.title} —{" "}
                    {formatMoney(expense.amount, expense.currency || baseCurrency, locale)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--fl-text-muted)]">
                    {t.expense.recurringNextBill}: {reminder.nextBillingDate}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    setBusyId(expense.id);
                    try {
                      await onKeepRenew(expense, reminder.nextBillingDate);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-[var(--fl-radius-sm)] bg-[var(--fl-success)] py-2 text-xs font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{t.expense.renewalKeepBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setPendingCancel(item)}
                  className="inline-flex items-center justify-center gap-1 rounded-[var(--fl-radius-sm)] border border-[var(--fl-danger)]/40 bg-[var(--fl-surface)] py-2 text-xs font-semibold text-[var(--fl-danger)] transition active:scale-[0.98] disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>{t.expense.renewalCancelBtn}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {mounted &&
        pendingCancel &&
        createPortal(
          <div
            onClick={() => !busyId && setPendingCancel(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[360px] rounded-[var(--fl-radius-lg)] border border-[var(--fl-border)] bg-[var(--fl-surface)] p-5 shadow-[var(--fl-shadow-float)]"
            >
              <h2 className="text-base font-bold text-[var(--fl-text)]">
                {t.expense.renewalCancelTitle}
              </h2>
              <div className="mt-2.5 rounded-[var(--fl-radius-sm)] bg-[var(--fl-surface-subtle)] px-3.5 py-2.5 text-sm">
                <p className="font-semibold text-[var(--fl-text)]">
                  {pendingCancel.category.emoji} {pendingCancel.expense.title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--fl-text-muted)]">
                  {formatMoney(
                    pendingCancel.expense.amount,
                    pendingCancel.expense.currency || baseCurrency,
                    locale
                  )}{" "}
                  · {t.expense.recurringNextBill}: {pendingCancel.reminder.nextBillingDate}
                </p>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--fl-text-muted)]">
                {t.expense.renewalCancelDesc}
              </p>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => setPendingCancel(null)}
                  className="rounded-[var(--fl-radius-sm)] border border-[var(--fl-border)] px-4 py-2 text-xs font-medium text-[var(--fl-text-muted)] hover:bg-[var(--fl-surface-subtle)]"
                >
                  {t.ai.cancel}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={async () => {
                    const target = pendingCancel;
                    setBusyId(target.expense.id);
                    try {
                      await onCancelSubscription(
                        target.expense,
                        target.reminder.nextBillingDate
                      );
                      setPendingCancel(null);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="rounded-[var(--fl-radius-sm)] bg-[var(--fl-danger)] px-4 py-2 text-xs font-semibold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
                >
                  {busyId ? "..." : t.expense.renewalCancelConfirm}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
